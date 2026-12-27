'use strict';
/*
 * Brání zhasnutí displeje. Novější iPhone má Wake Lock, iOS 15 ne:
 * tam se zkouší náhrada, neviditelné běžící video z malého plátna.
 * Zapnout z klepnutí: Displej.nezhasinej()
 */
const Displej = {
  zpusob: 'nic',
  chce: false,

  async nezhasinej() {
    this.chce = true;
    if ('wakeLock' in navigator) {
      try {
        if (!this.zamek || this.zamek.released) this.zamek = await navigator.wakeLock.request('screen');
        this.zpusob = 'wake lock';
        return;
      } catch (e) { /* zkusí se náhrada */ }
    }
    try {
      if (!this.video) {
        const platno = document.createElement('canvas');
        platno.width = platno.height = 16;
        const kresli = platno.getContext('2d');
        let n = 0;
        kresli.fillRect(0, 0, 16, 16);
        setInterval(() => { kresli.fillStyle = n++ % 2 ? '#000' : '#010101'; kresli.fillRect(0, 0, 16, 16); }, 500);
        const v = document.createElement('video');
        v.muted = true;
        v.setAttribute('muted', '');
        v.setAttribute('playsinline', '');
        v.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none';
        v.srcObject = platno.captureStream(2);
        document.body.appendChild(v);
        this.video = v;
      }
      await this.video.play();
      this.zpusob = 'náhradní video';
    } catch (e) {
      this.zpusob = 'nejde (' + ((e && e.name) || e) + ')';
    }
  }
};
document.addEventListener('visibilitychange', () => {
  if (Displej.chce && document.visibilityState === 'visible') Displej.nezhasinej();
});
