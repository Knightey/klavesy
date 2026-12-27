'use strict';
// Průvodce zkouškou 2b. Ve hře pak nebude.
(function () {
  const $ = id => document.getElementById(id);
  const klaviatura = new Klaviatura($('klaviatura'));
  const KLIC = 'klavesy-zkouska-2b';
  const KLAVESY = [60, 62, 64, 65, 67, 69, 71, 72];
  const jmeno = Detektor.nazev;
  let vysledky = {};
  try { vysledky = JSON.parse(localStorage.getItem(KLIC)) || {}; } catch (e) { /* začne se znovu */ }
  function uloz(klic, hodnota) {
    vysledky[klic] = hodnota;
    try { localStorage.setItem(KLIC, JSON.stringify(vysledky)); } catch (e) { /* výsledek zůstane aspoň na obrazovce */ }
  }

  let naUder = null;     // co dělat s tónem na právě otevřené obrazovce
  let obrazovka = 0;     // zvýší se při každé změně obrazovky, zastaví staré smyčky
  let stahovani = '⏳ Kontroluju…';
  const cekej = ms => new Promise(r => setTimeout(r, ms));

  function ukaz(html, tlacitka, sKlaviaturou) {
    obrazovka++;
    naUder = null;
    klaviatura.ukaz(null);
    $('panel').innerHTML = html;
    $('panel').scrollTop = 0;
    $('klaviatura').hidden = !sKlaviaturou;
    const rada = document.createElement('div');
    rada.className = 'tlacitka';
    (tlacitka || []).forEach(([text, akce, vedlejsi]) => {
      const b = document.createElement('button');
      b.textContent = text;
      if (vedlejsi) b.className = 'vedlejsi';
      b.addEventListener('click', akce);
      rada.appendChild(b);
    });
    $('panel').appendChild(rada);
    return obrazovka;
  }
  function pis(id, text) { if ($(id)) $(id).textContent = text; }

  // ---------- mikrofon ----------
  Zvuk.naZmenu = stav => {
    $('mikrofon').className = stav;
    $('mikrofon').textContent = { vypnuto: '🎤 vypnutý', posloucham: '🎤 poslouchá', hraju: '🔊 hraje', chyba: '🎤 chyba' }[stav];
  };
  Zvuk.naTon = u => {
    klaviatura.rozsvit(u.midi);
    $('slysim').textContent = 'Slyším: ' + jmeno(u.midi);
    if (naUder) naUder(u);
  };
  setInterval(() => {
    const h = Zvuk.stav === 'posloucham' ? Math.min(1, Math.sqrt(Zvuk.uroven * 6)) : 0;
    $('hladina').firstElementChild.style.transform = 'scaleX(' + h.toFixed(2) + ')';
  }, 100);
  // Po zamčení, hovoru nebo přepnutí aplikace mikrofon znovu rozběhnout.
  let bylZapnuty = false;
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'hidden') { bylZapnuty = bylZapnuty || Zvuk.stav !== 'vypnuto'; return; }
    if (!bylZapnuty || Zvuk.stav === 'hraju') return;
    await cekej(300);
    const ok = await Zvuk.zapni();
    uloz('navrat', ((vysledky.navrat || '') + (ok ? 'ano ' : 'ne(' + Zvuk.chyba + ') ')).slice(-60));
    if (!ok) $('slysim').textContent = 'Klepni sem a mikrofon se znovu zapne';
  });
  $('listek').addEventListener('click', () => { if (Zvuk.stav === 'vypnuto' || Zvuk.stav === 'chyba') zapniMikrofon(); });

  async function zapniMikrofon() {
    Displej.nezhasinej();
    const ok = await Zvuk.zapni();
    bylZapnuty = true;
    if (ok) {
      $('slysim').textContent = 'Zahraj něco na klávesách';
      uloz('technika', Zvuk.popis());
    } else {
      $('slysim').textContent = Zvuk.chyba === 'NotAllowedError' ? 'Mikrofon není povolený' : 'Mikrofon nejde: ' + Zvuk.chyba;
    }
    return ok;
  }

  // ---------- úvod a nabídka ----------
  function uvod() {
    ukaz('<h1>🎹 Zkouška 2b: mikrofon a zvuk</h1><p id="stazeno"></p>' +
      '<p>Klávesy zapni na střední hlasitost, telefon postav na stojánek a zvuk telefonu dej nahlas. Celé to zabere asi 10 minut.</p>',
    [['Zapnout mikrofon', async function () {
      this.disabled = true;
      if (await zapniMikrofon()) nabidka();
      else {
        this.disabled = false;
        pis('stazeno', '❌ Mikrofon se nezapnul (' + Zvuk.chyba + '). Klepni znovu a zvol Povolit.');
      }
    }], ['Výsledky', vysledek, true]]);
    pis('stazeno', stahovani);
  }

  function nabidka() {
    const hotovo = k => vysledky[k] ? '✅ ' : '';
    ukaz('<h1>Vyber zkoušku</h1><p>Jdi postupně od první. Hraj klidně, klávesu vždy pusť.</p>', [
      [hotovo('klavesy') + '1. Klávesy', () => zkouskaKlaves(0, [])],
      [hotovo('gge') + '2. G G E', zkouskaGGE],
      [hotovo('rec') + '3. Řeč a displej', zkouskaReci],
      [hotovo('zvuk') + '4. Zvuk telefonu', () => zkouskaZvuku(0, [])],
      [hotovo('vypinac') + '5. Vypnutí kláves', zkouskaVypinace],
      ['📋 Výsledky', vysledek, true]
    ]);
  }

  // ---------- 1. každá klávesa desetkrát ----------
  function zkouskaKlaves(i, dosud) {
    if (i === KLAVESY.length) {
      uloz('klavesy', dosud);
      const dobre = dosud.reduce((s, x) => s + x.dobre, 0);
      ukaz('<h1>1. Klávesy</h1><p class="velke">' + (dobre >= 76 ? '✅' : '⚠️') + ' Správně ' + dobre + ' z 80</p>', [['Další zkouška', zkouskaGGE], ['Nabídka', nabidka, true]], true);
      return;
    }
    const cil = KLAVESY[i];
    let pocet = 0; const jine = [];
    ukaz('<h1>1. Klávesy (' + (i + 1) + ' z 8)</h1><p class="velke">Zahraj <b>' + jmeno(cil) + '</b> přesně 10×. Slyším: <span id="pocet">0</span></p><p id="jine"></p>', [
      ['Mám zahráno 10×', () => zkouskaKlaves(i + 1, dosud.concat({ ton: jmeno(cil), dobre: Math.min(pocet, 10), navic: Math.max(0, pocet - 10), jine }))],
      ['Znovu', () => zkouskaKlaves(i, dosud), true], ['Nabídka', nabidka, true]
    ], true);
    klaviatura.ukaz(cil);
    naUder = u => {
      if (u.midi === cil) pocet++; else jine.push(jmeno(u.midi));
      pis('pocet', pocet);
      if (jine.length) pis('jine', 'Jiné tóny: ' + jine.join(', '));
    };
  }

  // ---------- 2. opakovaný tón ----------
  // Kolik oprav dělí slyšené tóny od zahraných (chybějící, přebývající, zaměněné).
  function rozdil(a, b) {
    let r = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const n = [i];
      for (let j = 1; j <= b.length; j++) n[j] = Math.min(r[j] + 1, n[j - 1] + 1, r[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      r = n;
    }
    return r[b.length];
  }
  function zkouskaGGE() {
    const slyseno = [];
    ukaz('<h1>2. Stejný tón dvakrát</h1><p class="velke">Zahraj <b>G G E</b> desetkrát za sebou.</p><p id="slyseno">Hraj plynule, jako písničku.</p>', [
      ['Mám zahráno 10×', () => {
        const mely = []; for (let i = 0; i < 10; i++) mely.push(67, 67, 64);
        const chyb = rozdil(mely, slyseno);
        uloz('gge', { chyb, slyseno: slyseno.map(jmeno).join(' ') });
        ukaz('<h1>2. Stejný tón dvakrát</h1><p class="velke">' + (chyb === 0 ? '✅ Všech 30 tónů správně' : '⚠️ Rozdílů: ' + chyb + ' z 30') + '</p>', [['Další zkouška', zkouskaReci], ['Znovu', zkouskaGGE, true], ['Nabídka', nabidka, true]], true);
      }], ['Znovu', zkouskaGGE, true], ['Nabídka', nabidka, true]
    ], true);
    klaviatura.ukaz(67);
    naUder = u => { slyseno.push(u.midi); klaviatura.ukaz(slyseno.length % 3 === 2 ? 64 : 67); pis('slyseno', slyseno.length + ' tónů: ' + slyseno.map(jmeno).join(' ')); };
  }

  // ---------- 3. řeč a zhasínání displeje ----------
  function zkouskaReci() {
    ukaz('<h1>3. Řeč a displej</h1><p>1. V telefonu nastav <b>Nastavení → Displej a jas → Automatický zámek → 30 sekund</b> a vrať se sem.<br>' +
      '2. Klepni na Spustit, telefon polož a <b>75 vteřin si u něj normálně povídejte</b>. Nehrajte a nedotýkejte se displeje.</p>', [
      ['Spustit', async () => {
        const falesne = []; let zhaslo = false;
        const moje = ukaz('<h1>3. Řeč a displej</h1><p class="velke">Povídejte si, nesahejte na telefon… <span id="zbyva">75</span></p><p id="falesne">Falešné tóny: 0</p>', [['Přerušit', nabidka, true]], true);
        const hlidej = () => { if (document.visibilityState === 'hidden') zhaslo = true; };
        document.addEventListener('visibilitychange', hlidej);
        await Zvuk.zapni();
        await Displej.nezhasinej();
        naUder = u => {
          if (u.midi >= 60 && u.midi <= 72) falesne.push(jmeno(u.midi));
          pis('falesne', 'Falešné tóny: ' + falesne.length + ' ' + falesne.join(' '));
        };
        const konec = Date.now() + 75000; let minule = Date.now();
        while (Date.now() < konec && moje === obrazovka) {
          await cekej(500);
          if (Date.now() - minule > 4000) zhaslo = true;
          minule = Date.now();
          pis('zbyva', Math.max(0, Math.ceil((konec - Date.now()) / 1000)));
        }
        document.removeEventListener('visibilitychange', hlidej);
        if (moje !== obrazovka) return;
        uloz('rec', { falesnych: falesne.length, tony: falesne.join(' '), displej: zhaslo ? 'zhasl' : 'svítil', zpusob: Displej.zpusob });
        ukaz('<h1>3. Řeč a displej</h1><p>Falešných tónů za 75 s: <b>' + falesne.length + '</b><br>Displej: <b>' +
          (zhaslo ? '⚠️ zhasl' : '✅ celou dobu svítil') + '</b> (' + Displej.zpusob + ')</p><p>Automatický zámek teď můžeš vrátit, jak byl.</p>',
        [['Další zkouška', () => zkouskaZvuku(0, [])], ['Znovu', zkouskaReci, true], ['Nabídka', nabidka, true]], true);
      }], ['Nabídka', nabidka, true]
    ], true);
  }

  // ---------- 4. hlasitost a návrat k poslechu ----------
  const MELODIE = [[60, .3], [64, .3], [67, .3], [72, .6]];
  const ZPUSOBY = [
    { nazev: 'A', ozvena: false, vypnoutMikrofon: false },
    { nazev: 'B', ozvena: false, vypnoutMikrofon: true },
    { nazev: 'C', ozvena: true, vypnoutMikrofon: false }
  ];
  async function nastavZpusob(z) {
    if (Zvuk.ozvena !== z.ozvena || Zvuk.stav !== 'posloucham') { Zvuk.ozvena = z.ozvena; return Zvuk.zapni(); }
    return true;
  }
  function zkouskaZvuku(i, dosud) {
    if (i === ZPUSOBY.length) { cykly(dosud); return; }
    const z = ZPUSOBY[i];
    const hodnot = text => () => zkouskaZvuku(i + 1, dosud.concat({ zpusob: z.nazev, hodnoceni: text }));
    ukaz('<h1>4. Zvuk telefonu, způsob ' + z.nazev + ' (' + (i + 1) + ' ze 3)</h1><p id="navod">Klepni na Přehrát a poslouchej, jak hraje telefon. Klidně vícekrát.</p>', [
      ['▶️ Přehrát', async function () {
        this.disabled = true;
        await nastavZpusob(z);
        const ms = await Zvuk.zahraj(MELODIE, z);
        this.disabled = false;
        pis('navod', ms < 0 ? '⚠️ Mikrofon se po přehrání nevrátil. Jaký byl zvuk?' : 'Jaký byl zvuk?');
      }],
      ['Nahlas a čistě', hodnot('nahlas')], ['Potichu', hodnot('potichu'), true],
      ['Praská', hodnot('praská'), true], ['Nic neslyším', hodnot('nic'), true]
    ]);
  }
  async function cykly(hodnoceni) {
    const dobry = hodnoceni.find(h => h.hodnoceni === 'nahlas') || hodnoceni[1];
    const z = ZPUSOBY.find(x => x.nazev === dobry.zpusob);
    const casy = []; let nepovedlo = 0, hotovo = null;
    const moje = ukaz('<h1>4. Návrat k poslechu, způsob ' + z.nazev + '</h1><p class="velke" id="co">Poslouchej…</p><p id="kolik"></p>', [
      ['Hraju, ale neslyší mě', () => { if (hotovo) hotovo(false); }, true], ['Přerušit', nabidka, true]
    ], true);
    await nastavZpusob(z);
    for (let k = 0; k < 10; k++) {
      if (moje !== obrazovka) return;
      pis('kolik', (k + 1) + '. z 10'); pis('co', '🔊 Poslouchej…');
      klaviatura.ukaz(null);
      const ms = await Zvuk.zahraj([[60, .3], [64, .3]], z);
      if (moje !== obrazovka) return;
      pis('co', '🎹 Teď zahraj C'); klaviatura.ukaz(60);
      const slysel = await new Promise(r => {
        hotovo = r;
        naUder = u => { if (u.midi === 60) r(true); };
        setTimeout(() => r(false), 20000);
      });
      hotovo = null; naUder = null;
      if (slysel && ms >= 0) casy.push(ms); else nepovedlo++;
      await cekej(500);
    }
    if (moje !== obrazovka) return;
    uloz('zvuk', { hodnoceni, cykly: { zpusob: z.nazev, povedlo: 10 - nepovedlo, casy, technika: Zvuk.popis() } });
    ukaz('<h1>4. Zvuk telefonu</h1><p class="velke">' + (nepovedlo ? '⚠️' : '✅') + ' Mikrofon se vrátil ' + (10 - nepovedlo) + '× z 10</p>',
      [['Další zkouška', zkouskaVypinace], ['Nabídka', nabidka, true]], true);
  }

  // ---------- 5. pomačkané klávesy ----------
  function zkouskaVypinace() {
    const pred = [];
    ukaz('<h1>5. Pomačkané klávesy</h1><p>Na klávesách pomačkej pár tlačítek, určitě i <b>双键盘</b> (vpravo dole). Potom zahraj <b>C E G</b>.</p><p class="velke" id="zni">Slyším: –</p>',
      [['Zahráno, dál', () => {
        const po = [];
        const dal = zvuk => () => {
          const ok = po.slice(-3).join() === '60,64,67';
          uloz('vypinac', { pred: pred.map(jmeno).join(' ') || 'nic', po: po.map(jmeno).join(' ') || 'nic', sedi: ok, zvuk });
          ukaz('<h1>5. Pomačkané klávesy</h1><p class="velke">' + (ok ? '✅ Po zapnutí sedí C E G' : '⚠️ Po zapnutí neslyším přesně C E G') + '</p>', [['Výsledky', vysledek], ['Znovu', zkouskaVypinace, true]], true);
        };
        ukaz('<h1>5. Vypnout a zapnout</h1><p>Vypínačem vzadu klávesy vypni a zapni. Počkej, až světýlka doběhnou a svítí 001. Pak zahraj <b>C E G</b>. Zní to jako klavír?</p><p class="velke" id="zni">Slyším: –</p>',
          [['Zní jako klavír', dal('klavír')], ['Zní jinak', dal('jiný'), true]], true);
        naUder = u => { po.push(u.midi); pis('zni', 'Slyším: ' + po.map(jmeno).join(' ')); };
      }], ['Nabídka', nabidka, true]], true);
    naUder = u => { pred.push(u.midi); pis('zni', 'Slyším: ' + pred.map(jmeno).join(' ')); };
  }

  // ---------- výsledek ----------
  function zprava() {
    const v = vysledky, r = [];
    r.push('Zkouška 2b, verze ' + (document.documentElement.dataset.verze || '?'));
    r.push('Displej ' + screen.width + '×' + screen.height + ', ' + (navigator.standalone ? 'z plochy' : 'v prohlížeči'));
    r.push('Prohlížeč: ' + ((navigator.userAgent.match(/(iPhone OS [\d_]+|Version\/[\d.]+|Edg\/[\d.]+)/g) || []).join(', ') || '?'));
    r.push('Technika: ' + (v.technika || '–') + ', displej: ' + Displej.zpusob);
    r.push('1 Klávesy: ' + (v.klavesy ? v.klavesy.reduce((s, x) => s + x.dobre, 0) + '/80; ' + v.klavesy.map(x => x.ton + ' ' + x.dobre +
      (x.navic ? ' navíc ' + x.navic : '') + (x.jine.length ? ' jiné: ' + x.jine.join(' ') : '')).join('; ') : '–'));
    r.push('2 GGE: ' + (v.gge ? 'rozdílů ' + v.gge.chyb + ' z 30; ' + v.gge.slyseno : '–'));
    r.push('3 Řeč: ' + (v.rec ? v.rec.falesnych + ' falešných za 75 s ' + v.rec.tony + '; displej ' + v.rec.displej + ' (' + v.rec.zpusob + ')' : '–'));
    r.push('4 Zvuk: ' + (v.zvuk ? v.zvuk.hodnoceni.map(h => h.zpusob + ' ' + h.hodnoceni).join(', ') + '; návrat ' + v.zvuk.cykly.povedlo +
      '/10 způsobem ' + v.zvuk.cykly.zpusob + ', ms: ' + v.zvuk.cykly.casy.join(' ') + '; ' + v.zvuk.cykly.technika : '–'));
    r.push('5 Vypínač: ' + (v.vypinac ? 'pomačkané ' + v.vypinac.pred + '; po zapnutí ' + v.vypinac.po + ' (' + (v.vypinac.sedi ? 'sedí' : 'nesedí') + '), zvuk ' + v.vypinac.zvuk : '–'));
    r.push('Návrat po zamčení: ' + (v.navrat || '–'));
    return r.join('\n');
  }
  function vysledek() {
    const text = zprava();
    ukaz('<h1>📋 Výsledky</h1><p id="kopie">Pošli tenhle text z každého telefonu zvlášť.</p><textarea readonly id="text"></textarea>', [
      ['Zkopírovat', async () => {
        try { await navigator.clipboard.writeText(text); pis('kopie', '✅ Zkopírováno. Vlož to do zprávy.'); }
        catch (e) { $('text').select(); pis('kopie', 'Text je označený, zvol Kopírovat. Nebo udělej snímek obrazovky.'); }
      }],
      ['Sdílet', async () => {
        try { await navigator.share({ text }); } catch (e) { if (e.name !== 'AbortError') pis('kopie', 'Sdílení tu nejde, použij Zkopírovat.'); }
      }, true],
      ['Zpět', () => (Zvuk.stav === 'vypnuto' ? uvod() : nabidka()), true]
    ]);
    $('text').value = text;
  }

  // ---------- start ----------
  function stahuj() {
    Aktualizace.spust(s => {
      // Do výsledku patří verze, která právě běží, ne ta čerstvě stažená.
      if (s.faze === 'hotovo' || s.faze === 'offline') document.documentElement.dataset.verze = s.verze;
      stahovani = {
        stahuju: '⏳ Stahuju ' + (s.hotovo + 1) + ' z ' + s.celkem + '…',
        hotovo: '✅ Staženo, funguje i bez internetu.',
        offline: '✅ Bez internetu, běží stažená verze.',
        nova: '🆕 Nová verze je stažená. Zavři aplikaci a otevři ji znovu.',
        chyba: '⚠️ ' + s.text
      }[s.faze];
      pis('stazeno', stahovani);
      // Po výpadku zkusit znovu samo, hotové soubory zůstávají.
      if (s.faze === 'chyba' && 'serviceWorker' in navigator) setTimeout(stahuj, 15000);
    });
  }
  uvod();
  stahuj();
})();
