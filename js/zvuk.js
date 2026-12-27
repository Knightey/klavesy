'use strict';
/*
 * Mikrofon a přehrávání. Pravidlo: když aplikace hraje, neposlouchá.
 *
 *   Zvuk.naTon    = u => {}      nový rozpoznaný úder
 *   Zvuk.naZmenu  = stav => {}   'vypnuto' | 'posloucham' | 'hraju' | 'chyba'
 *   await Zvuk.zapni()           volat z klepnutí
 *   await Zvuk.zahraj([[midi, delka], …], { vypnoutMikrofon })
 */
const Zvuk = {
  naTon: null,
  naZmenu: null,
  stav: 'vypnuto',
  ozvena: true,           // s potlačením ozvěny hraje iPhone nahlas, bez něj potichu (zkouška 2b)
  ctx: null,
  proud: null,
  detektor: null,
  bloku: 0,               // kolik kousků zvuku dorazilo od zapnutí
  posledniBlok: 0,        // kdy dorazil poslední nenulový kousek
  hluchoDo: 0,            // do kdy ignorovat mikrofon, než dozní vlastní zvuk
  uroven: 0,
  chyba: '',

  _nastav(stav) {
    this.stav = stav;
    if (this.naZmenu) this.naZmenu(stav);
  },

  zapni() {
    // Souběžná volání (návrat do aplikace a klepnutí) čekají na jedno zapnutí.
    if (!this._zapinani) {
      this._zapinani = this._zapni().finally(() => { this._zapinani = null; });
    }
    return this._zapinani;
  },

  async _zapni() {
    this.chyba = '';
    try {
      this._vypniMikrofon();
      const proud = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: this.ozvena, noiseSuppression: false, autoGainControl: false }
      });
      this.proud = proud;
      proud.getAudioTracks()[0].addEventListener('ended', () => {
        if (this.proud === proud) { this._vypniMikrofon(); this._nastav('vypnuto'); }
      });
      await this._kontext();
      await this._pripoj();
      this._nastav('posloucham');
      return true;
    } catch (e) {
      this._vypniMikrofon();
      this.chyba = (e && e.name) || String(e);
      this._nastav('chyba');
      return false;
    }
  },

  async _kontext() {
    // Kontext musí mít stejnou vzorkovací frekvenci jako mikrofon. iPhone 7 ji jinak
    // nepřepočítá a všechny tóny vyjdou asi o půldruhého půltónu výš.
    const f = this._frekvenceMikrofonu();
    if (this.ctx && f && this.ctx.sampleRate !== f) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    if (!this.ctx || this.ctx.state === 'closed') {
      const K = window.AudioContext || window.webkitAudioContext;
      try { this.ctx = f ? new K({ sampleRate: f }) : new K(); } catch (e) { this.ctx = new K(); }
      this._workletPro = null;
    }
    if (this.ctx.state !== 'running') {
      await Promise.race([this.ctx.resume(), new Promise(r => setTimeout(r, 1500))]);
      if (this.ctx.state !== 'running') throw new Error('zvuk-ceka-na-klepnuti');
    }
  },

  _frekvenceMikrofonu() {
    const t = this.proud && this.proud.getAudioTracks()[0];
    return (t && t.getSettings && t.getSettings().sampleRate) || 0;
  },

  async _pripoj() {
    const ctx = this.ctx;
    this.detektor = new Detektor(ctx.sampleRate);
    this.bloku = 0;
    this.zdroj = ctx.createMediaStreamSource(this.proud);
    this.nula = ctx.createGain();
    this.nula.gain.value = 0;
    if (ctx.audioWorklet) {
      if (this._workletPro !== ctx) {
        await ctx.audioWorklet.addModule('js/mikrofon-worklet.js');
        this._workletPro = ctx;
      }
      this.uzel = new AudioWorkletNode(ctx, 'mikrofon', { numberOfInputs: 1, numberOfOutputs: 1 });
      this.uzel.port.onmessage = e => this._blok(e.data);
    } else {
      this.uzel = ctx.createScriptProcessor(1024, 1, 1);
      this.uzel.onaudioprocess = e => this._blok(e.inputBuffer.getChannelData(0));
    }
    // Safari zpracovává jen to, co vede až do výstupu, proto ztišené připojení.
    this.zdroj.connect(this.uzel);
    this.uzel.connect(this.nula);
    this.nula.connect(ctx.destination);
  },

  _vypniMikrofon() {
    if (this.uzel) {
      if (this.uzel.port) this.uzel.port.onmessage = null;
      this.uzel.onaudioprocess = null;
      this.uzel.disconnect();
    }
    if (this.zdroj) this.zdroj.disconnect();
    if (this.nula) this.nula.disconnect();
    this.uzel = this.zdroj = this.nula = null;
    const p = this.proud;
    this.proud = null;
    if (p) p.getTracks().forEach(t => t.stop());
  },

  _blok(data) {
    let max = 0;
    for (let i = 0; i < data.length; i += 8) max = Math.max(max, Math.abs(data[i]));
    if (max > 0) { this.bloku++; this.posledniBlok = performance.now(); }
    if (this.stav !== 'posloucham' || performance.now() < this.hluchoDo) return;
    const udery = this.detektor.zpracuj(data);
    this.uroven = this.detektor.uroven;
    if (this.naTon) udery.forEach(u => this.naTon(u));
  },

  // Přehraje tóny a vrátí se k poslechu. Vrací dobu v ms, než mikrofon zase slyší, nebo -1.
  async zahraj(noty, volby) {
    const v = Object.assign({ vypnoutMikrofon: false }, volby);
    this._nastav('hraju');
    if (v.vypnoutMikrofon) this._vypniMikrofon();
    try { await this._kontext(); } catch (e) { this.chyba = e.message; this._nastav('chyba'); return -1; }
    const ctx = this.ctx;
    let t = ctx.currentTime + 0.12;
    for (const [midi, delka] of noty) { this._ton(midi, t, delka); t += delka; }
    await new Promise(r => setTimeout(r, (t - ctx.currentTime + 0.25) * 1000));

    const konec = performance.now();
    if (v.vypnoutMikrofon || !this.proud) {
      if (!await this.zapni()) return -1;
    } else {
      this.detektor.reset();
      this._nastav('posloucham');
    }
    while (this.posledniBlok < konec) {
      if (performance.now() - konec > 5000) return -1;
      await new Promise(r => setTimeout(r, 20));
    }
    return Math.round(performance.now() - konec);
  },

  _ton(midi, kdy, delka) {
    const ctx = this.ctx, f = 440 * Math.pow(2, (midi - 69) / 12), g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, kdy);
    g.gain.exponentialRampToValueAtTime(0.5, kdy + 0.01);
    g.gain.exponentialRampToValueAtTime(0.12, kdy + delka * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, kdy + delka);
    g.connect(ctx.destination);
    [[1, 0.6], [2, 0.3], [3, 0.12]].forEach(([nasobek, sila]) => {
      const o = ctx.createOscillator(), h = ctx.createGain();
      o.frequency.value = f * nasobek;
      h.gain.value = sila;
      o.connect(h); h.connect(g);
      o.start(kdy); o.stop(kdy + delka + 0.05);
    });
  },

  // Technické údaje do výsledku zkoušky.
  popis() {
    const t = this.proud && this.proud.getAudioTracks()[0], s = t && t.getSettings ? t.getSettings() : {};
    return [
      'frekvence ' + (this.ctx ? this.ctx.sampleRate : '?') + ' Hz',
      'mikrofon ' + (s.sampleRate || '?') + ' Hz',
      'ozvěna ' + s.echoCancellation, 'šum ' + s.noiseSuppression, 'zesílení ' + s.autoGainControl,
      this.ctx && this.ctx.audioWorklet ? 'worklet' : 'náhradní zpracování',
      'audioSession ' + ('audioSession' in navigator)
    ].join(', ');
  }
};
