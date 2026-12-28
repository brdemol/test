// Regroupe le son du micro par paquets d'environ un quart de seconde
registerProcessor('micro', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(Math.round(sampleRate / 4)); this.n = 0; }
  process([e]) {
    const x = e && e[0]; if (x) for (let i = 0; i < x.length; i++) { this.b[this.n++] = x[i]; if (this.n === this.b.length) { const c = this.b.slice(); this.port.postMessage(c, [c.buffer]); this.n = 0; } }
    return true;
  }
});
