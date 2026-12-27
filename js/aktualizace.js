'use strict';
/*
 * Stahování hry do telefonu, i přes pomalou a vypadávající síť.
 *  - Seznam souborů a jejich otisků je ve verze.json.
 *  - Stahuje se po jednom, každý hotový soubor zůstane uložený. Po výpadku se pokračuje dalším.
 *  - Stahuje se jen to, co se změnilo.
 *  - Nová verze začne platit, až když je celá (zápis "aktivni"). Soubory pak vydává sw.js.
 */
const Aktualizace = {
  SOUBORY: 'klavesy-soubory',
  STAV: 'klavesy-stav',

  _klic(cesta, otisk) { return new URL(cesta + '?h=' + otisk, document.baseURI).href; },

  async _aktivni() {
    const r = await (await caches.open(this.STAV)).match('aktivni');
    return r ? r.json() : null;
  },

  async _stahni(url, limit) {
    const konec = new AbortController(), cas = setTimeout(() => konec.abort(), limit);
    try {
      const r = await fetch(url, { cache: 'no-store', signal: konec.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return { data: await r.arrayBuffer(), typ: r.headers.get('content-type') || 'application/octet-stream' };
    } finally { clearTimeout(cas); }
  },

  async _otisk(data) {
    const o = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
    return Array.from(o.slice(0, 8), x => x.toString(16).padStart(2, '0')).join('');
  },

  // naStav({ faze: 'stahuju' | 'hotovo' | 'nova' | 'offline' | 'chyba', hotovo, celkem, verze })
  async spust(naStav) {
    if (!('serviceWorker' in navigator) || !('caches' in window)) {
      naStav({ faze: 'chyba', text: 'Otevři stránku přímo v Safari, ne v jiné aplikaci.' });
      return;
    }
    let aktivni = null;
    try {
      await navigator.serviceWorker.register('sw.js').catch(() => { /* bez internetu běží uložená verze */ });
      aktivni = await this._aktivni();
      let nova;
      try {
        nova = JSON.parse(new TextDecoder().decode((await this._stahni('verze.json?t=' + Date.now(), 30000)).data));
      } catch (e) {
        naStav(aktivni ? { faze: 'offline', verze: aktivni.verze } : { faze: 'chyba', text: 'Nejde stáhnout seznam souborů.' });
        return;
      }
      const uloziste = await caches.open(this.SOUBORY);
      const seznam = Object.entries(nova.soubory);
      let hotovo = 0;
      for (const [cesta, otisk] of seznam) {
        const klic = this._klic(cesta, otisk);
        if (!await uloziste.match(klic)) {
          naStav({ faze: 'stahuju', hotovo, celkem: seznam.length, verze: nova.verze });
          await this._stahniSoubor(uloziste, klic, otisk);
        }
        hotovo++;
      }
      const jina = !aktivni || JSON.stringify(aktivni.soubory) !== JSON.stringify(nova.soubory);
      if (jina) {
        await (await caches.open(this.STAV)).put('aktivni',
          new Response(JSON.stringify(nova), { headers: { 'Content-Type': 'application/json' } }));
      }
      // Úklid starých souborů. Právě běžící starší verze je ještě může potřebovat, proto až příště.
      if (!jina) {
        const platne = new Set(seznam.map(([c, o]) => this._klic(c, o)));
        for (const r of await uloziste.keys()) if (!platne.has(r.url)) await uloziste.delete(r);
      }
      await navigator.serviceWorker.ready;
      naStav({ faze: jina && aktivni ? 'nova' : 'hotovo', verze: nova.verze });
    } catch (e) {
      naStav({ faze: 'chyba', verze: aktivni && aktivni.verze, text: 'Stahování se přerušilo. Zkus to znovu, bude pokračovat.' });
    }
  },

  async _stahniSoubor(uloziste, klic, otisk) {
    for (let pokus = 1; ; pokus++) {
      try {
        const { data, typ } = await this._stahni(klic, 60000);
        if (await this._otisk(data) !== otisk) throw new Error('poškozený nebo starý soubor');
        await uloziste.put(klic, new Response(data, { headers: { 'Content-Type': typ } }));
        return;
      } catch (e) {
        if (pokus >= 5) throw e;
        await new Promise(r => setTimeout(r, pokus * 1500));
      }
    }
  }
};
