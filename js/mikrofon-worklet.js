'use strict';
// Sbírá zvuk z mikrofonu po malých kouscích a předává ho stránce. Nic neukládá.
class Mikrofon extends AudioWorkletProcessor {
  constructor() {
    super();
    this.blok = new Float32Array(512);
    this.i = 0;
  }
  process(vstupy) {
    const v = vstupy[0] && vstupy[0][0];
    if (v) {
      for (let j = 0; j < v.length; j++) {
        this.blok[this.i++] = v[j];
        if (this.i === 512) {
          this.port.postMessage(this.blok, [this.blok.buffer]);
          this.blok = new Float32Array(512);
          this.i = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('mikrofon', Mikrofon);
