'use strict';
/*
 * Rozpoznávání jednoho tónu z mikrofonu. Nezávisí na prohlížeči, jde testovat na uměle vytvořeném zvuku.
 *
 *   const d = new Detektor(vzorkovaciFrekvence);
 *   d.zpracuj(vzorky)  ->  [{ midi, presne, cas, uroven, mereni }]   (jeden záznam = jeden úder)
 *
 * Výšku hledá metodou YIN. Nový úder pozná podle prudkého nárůstu hlasitosti,
 * takže dva stejné tóny po sobě jsou dva údery.
 */
class Detektor {
  constructor(sr, nastaveni) {
    this.sr = sr;
    this.n = Object.assign({
      minHz: 110, maxHz: 1200,   // širší než hrací část, aby šla poznat jiná oktáva a mužský hlas
      krok: 512,                 // asi 11 ms
      ticho: 0.0012,             // pod tuto hlasitost nic neposuzuje
      nadSumem: 2.5,             // kolikrát musí být tón hlasitější než šum okolí
      oktava: 0.03,              // od jaké neperiodičnosti se kontroluje záměna o oktávu
      cistota: 0.2,              // největší povolená neperiodičnost (YIN)
      ustaleni: 5,               // kolik kroků musí tón držet výšku
      rozptyl: 0.05,             // povolené kolísání čistého tónu v půltónech
      rozptylSum: 1,             // o kolik víc smí kolísat tón zašuměný (násobek neperiodičnosti)
      delkaOkna: 0.0213,         // délka porovnávaného úseku v sekundách
      odladeni: 0.33,            // největší vzdálenost od čistého půltónu
      uder: 1.5, uderVysky: 1.7, // nárůst hlasitosti, který znamená nový úder
      stejnyTon: 6,              // kroků od úderu, než se uzná opakovaný stejný tón
      spornyTon: 12,             // totéž, když není jisté, o kterou oktávu jde
      navazany: 9                // kroků ustálení u tónu bez zřetelného úderu
    }, nastaveni);
    this.okno = Math.round(sr * this.n.delkaOkna);
    this.tauMin = Math.max(2, Math.floor(sr / this.n.maxHz));
    this.tauMax = Math.ceil(sr / this.n.minHz);
    this.ram = new Float32Array(this.okno + this.tauMax);
    this.cekaji = new Float32Array(this.n.krok);
    this.rozdil = new Float32Array(this.tauMax + 1);
    this.alfa = Math.exp(-2 * Math.PI * 80 / sr); // odstraní stejnosměrnou složku a dunění
    this.reset();
  }

  reset() {
    this.ram.fill(0);
    this.pocetCeka = 0;
    this.kroku = 0;
    this.hpX = 0; this.hpY = 0;
    this.vysky = [];    // posledních pár změřených výšek
    this.necistoty = []; // a jejich neperiodičnost
    this.hlas = [];     // posledních pár hlasitostí
    this.hlasHF = [];
    this.minE = 0; this.minHF = 0; this.posledni = 0;
    this.sum = 0.0005;
    this.uderKrok = -1e9; this.uderCeka = false; this.predUderem = 0;
    this.ton = null;
    this.uroven = 0;
  }

  zpracuj(vzorky) {
    const udalosti = [];
    for (let i = 0; i < vzorky.length; i++) {
      const x = vzorky[i];
      this.hpY = this.alfa * (this.hpY + x - this.hpX);
      this.hpX = x;
      this.cekaji[this.pocetCeka++] = this.hpY;
      if (this.pocetCeka === this.n.krok) {
        this.pocetCeka = 0;
        const u = this._krok();
        if (u) udalosti.push(u);
      }
    }
    return udalosti;
  }

  _krok() {
    const n = this.n, k = n.krok;
    this.kroku++;
    this.ram.copyWithin(0, k);
    this.ram.set(this.cekaji, this.ram.length - k);

    // Hlasitost celku a vysokých složek, průměr přes dva kroky.
    let e = 0, hf = 0, p = this.posledni;
    for (let i = 0; i < k; i++) {
      const x = this.cekaji[i], d = x - p;
      e += x * x; hf += d * d; p = x;
    }
    this.posledni = p;
    const A = Math.sqrt((e + this.minE) / (2 * k)), H = Math.sqrt((hf + this.minHF) / (2 * k));
    this.minE = e; this.minHF = hf;
    this.uroven = A;

    // Nový úder: teď je hlasitěji než před chvílí.
    const drive = this.hlas.length ? Math.min.apply(null, this.hlas.slice(0, -1)) : 0;
    const driveHF = this.hlasHF.length ? Math.min.apply(null, this.hlasHF.slice(0, -1)) : 0;
    this.hlas.push(A); this.hlasHF.push(H);
    if (this.hlas.length > 9) { this.hlas.shift(); this.hlasHF.shift(); }

    const prah = Math.max(n.ticho, this.sum * n.nadSumem);
    const nahlas = A > prah;
    if (nahlas && this.kroku - this.uderKrok > 10 &&
        (A > drive * n.uder || H > driveHF * n.uderVysky)) {
      this.uderKrok = this.kroku;
      this.uderCeka = true;
      this.predUderem = drive;
    }

    const vyska = nahlas ? this._yin() : NaN;
    this.vysky.push(vyska); this.necistoty.push(this.necistota);
    if (this.vysky.length > n.navazany) { this.vysky.shift(); this.necistoty.shift(); }

    // Šum okolí se učí jen tehdy, když nezní tón.
    if (A < this.sum) this.sum += (A - this.sum) * 0.2;
    else if (isNaN(vyska)) this.sum = Math.min(this.sum * 1.004, 0.05);

    if (isNaN(vyska)) return null;

    const odUderu = this.kroku - this.uderKrok;
    let ton = this._ustaleny(n.ustaleni);
    if (this.uderCeka && odUderu <= 35) {
      if (ton === null) return null;
      const m = Math.round(ton);
      if (m === this.ton) {
        // Stejný tón znovu: počkat, až dozní předchozí, a ověřit, že opravdu zesílil.
        // Doznívající nižší oktáva může přehlušit nový vyšší tón, tam počkat déle.
        if (odUderu < (this.opravenaOktava ? n.spornyTon : n.stejnyTon)) return null;
        if (A < this.predUderem * 1.12) { this.uderCeka = false; return null; }
      } else if (odUderu < n.ustaleni - 1) return null;
      return this._uznej(m, ton, A);
    }
    // Navázaný tón: předchozí klávesa se pustila později, úder zanikl.
    ton = this._ustaleny(n.navazany);
    if (ton !== null && Math.round(ton) !== this.ton && odUderu <= 90) {
      return this._uznej(Math.round(ton), ton, A);
    }
    return null;
  }

  _uznej(m, ton, uroven) {
    this.uderCeka = false;
    this.ton = m;
    return { midi: m, presne: ton, cas: this.kroku * this.n.krok / this.sr, uroven: uroven, mereni: this.mereni };
  }

  // Průměrná výška posledních kroků, nebo null, když kolísá nebo leží mezi klávesami.
  _ustaleny(pocet) {
    const v = this.vysky;
    if (v.length < pocet) return null;
    let min = Infinity, max = -Infinity, s = 0, necistota = 0;
    for (let i = v.length - pocet; i < v.length; i++) {
      if (isNaN(v[i])) return null;
      if (v[i] < min) min = v[i];
      if (v[i] > max) max = v[i];
      s += v[i];
      necistota += this.necistoty[i];
    }
    if (max - min > this.n.rozptyl + this.n.rozptylSum * necistota / pocet) return null;
    s /= pocet;
    return Math.abs(s - Math.round(s)) <= this.n.odladeni ? s : null;
  }

  // Výška tónu jako číslo klávesy (C4 = 60), nebo NaN.
  _yin() {
    const x = this.ram, W = this.okno, d = this.rozdil, max = this.tauMax;
    let soucet = 0, nejmensi = Infinity, tau0 = -1, nej = -1;
    d[0] = 1;
    for (let tau = 1; tau <= max; tau++) {
      let s = 0;
      for (let j = 0; j < W; j++) {
        const r = x[j] - x[j + tau];
        s += r * r;
      }
      soucet += s;
      d[tau] = soucet > 0 ? s * tau / soucet : 1;
    }
    for (let tau = this.tauMin; tau < max; tau++) {
      if (d[tau] < nejmensi) { nejmensi = d[tau]; nej = tau; }
      if (d[tau] < 0.13) {
        while (tau + 1 < max && d[tau + 1] < d[tau]) tau++;
        tau0 = tau;
        break;
      }
    }
    if (tau0 < 0) {
      if (nejmensi > this.n.cistota) return NaN;
      tau0 = nej;
    }
    // Některé klávesy mají druhou alikvótu mnohem silnější než základ a vypadají o oktávu výš.
    // Když dvojnásobná perioda sedí výrazně lépe, je správně ta.
    const prvni = d[tau0], kraj = Math.max(2, Math.round(tau0 * 0.03));
    let dvoj = -1;
    for (let tau = 2 * tau0 - kraj; tau <= 2 * tau0 + kraj && tau < max - 1; tau++) {
      if (dvoj < 0 || d[tau] < d[dvoj]) dvoj = tau;
    }
    this.mereni = [prvni, dvoj < 0 ? 1 : d[dvoj]];
    this.opravenaOktava = dvoj > 0 && prvni > this.n.oktava && d[dvoj] < prvni * 0.5;
    if (this.opravenaOktava) tau0 = dvoj;
    if (tau0 <= this.tauMin || tau0 >= max - 1) return NaN;
    this.necistota = d[tau0];
    const a = d[tau0 - 1], b = d[tau0], c = d[tau0 + 1], jm = a - 2 * b + c;
    const posun = jm > 0 ? 0.5 * (a - c) / jm : 0;
    return 69 + 12 * Math.log2(this.sr / (tau0 + posun) / 440);
  }
}

// Český název tónu. V hrací části (C4 až C5) bez čísla oktávy.
Detektor.nazev = function (midi) {
  const jm = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B', 'H'][((midi % 12) + 12) % 12];
  if (midi >= 60 && midi <= 71) return jm;
  if (midi === 72) return 'vyšší C';
  return jm + ' (oktáva ' + (Math.floor(midi / 12) - 1) + ')';
};
