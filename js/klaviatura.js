'use strict';
/*
 * Klaviatura podle skutečných kláves, část c¹ až c².
 *   const k = new Klaviatura(prvek);
 *   k.rozsvit(midi)   krátce rozsvítí slyšenou klávesu
 *   k.ukaz(midi)      označí klávesu, kterou má dítě zahrát (null = žádnou)
 */
class Klaviatura {
  constructor(prvek) {
    this.prvek = prvek;
    this.klavesy = {};
    prvek.classList.add('klaviatura');
    const telo = document.createElement('div');
    telo.className = 'telo';
    const rada = document.createElement('div');
    rada.className = 'rada';
    // [tón, písmeno na nálepce, horní číslo, číslo, barva při rozsvícení]
    [[60, 'c', 1, 1, '#ff6b6b'], [62, 'd', 1, 2, '#ff9f43'], [64, 'e', 1, 3, '#ffd93b'], [65, 'f', 1, 4, '#6fd66f'],
     [67, 'g', 1, 5, '#4fc3f7'], [69, 'a', 1, 6, '#7c8cff'], [71, 'b', 1, 7, '#d77bff'], [72, 'c', 2, 1, '#ff8fc0']
    ].forEach(([midi, pismeno, horni, cislo, barva]) => {
      const k = document.createElement('div');
      k.className = 'bila';
      k.style.setProperty('--barva', barva);
      k.innerHTML = '<div class="nalepka"><span class="pismeno' + (midi === 60 ? ' prvni' : '') + '">' + pismeno +
        '</span><sup>' + horni + '</sup><span class="tecka">' + (midi === 72 ? '•' : '') + '</span><span class="cislo">' + cislo + '</span></div>';
      rada.appendChild(k);
      this.klavesy[midi] = k;
    });
    // Fialové klávesy: střed v násobcích šířky bílé klávesy, změřeno z fotky.
    [[61, 0.95], [63, 2.1], [66, 3.85], [68, 4.95], [70, 6.1]].forEach(([midi, stred]) => {
      const k = document.createElement('div');
      k.className = 'fialova';
      k.style.left = (stred - 0.24) / 8 * 100 + '%';
      rada.appendChild(k);
      this.klavesy[midi] = k;
    });
    prvek.append(telo, rada);
    const rozmer = () => prvek.style.setProperty('--k', prvek.clientWidth / 8 + 'px');
    rozmer();
    if ('ResizeObserver' in window) new ResizeObserver(rozmer).observe(prvek);
    else addEventListener('resize', rozmer);
  }

  rozsvit(midi) {
    const k = this.klavesy[midi];
    if (!k) return false;
    k.classList.remove('sviti');
    void k.offsetWidth; // znovu spustí animaci i u stejného tónu
    k.classList.add('sviti');
    clearTimeout(k._cas);
    k._cas = setTimeout(() => k.classList.remove('sviti'), 450);
    return true;
  }

  ukaz(midi) {
    Object.keys(this.klavesy).forEach(m => this.klavesy[m].classList.toggle('cil', Number(m) === midi));
  }
}
