/* Vitesse affichée : le GPS donne la valeur juste, mais une fois par seconde et avec retard ; le détecteur de mouvement suit les changements entre deux mesures. */
(function (racine) {
'use strict';
const RETARDS = [0, .25, .5, .75, 1, 1.25, 1.5, 1.75, 2]; // secondes ; le bon est appris en roulant
class Vitesse {
  constructor() { this.Q = []; this.q = 0; this.G = []; this.err = RETARDS.map(() => 0); this.nb = 0; this.base = null; this.fiable = false; this.vu = 0; }
  // a : accélération dans le sens de la marche (m/s²), ou null si le téléphone ne la connaît pas encore ; t en ms
  mouvement(a, t) {
    const p = this.Q.at(-1); if (a == null || !isFinite(a)) { this.fiable = false; return; }
    if (!this.fiable || !p || t - p.t > 400) { this.Q = [{ t, q: this.q }]; this.fiable = true; this.depuis = t; this.base = null; return; }
    if (t <= p.t) return; this.q += Math.max(-9, Math.min(6, a)) * (t - p.t) / 1000;
    this.Q.push({ t, q: this.q }); if (this.Q.length > 900) this.Q.splice(0, 300);
  }
  cumul(t) { const Q = this.Q; if (!Q.length || t < Q[0].t) return null; let i = 0, j = Q.length - 1; while (i < j) { const m = i + j + 1 >> 1; Q[m].t <= t ? i = m : j = m - 1; } const a = Q[i], b = Q[i + 1]; return b ? a.q + (b.q - a.q) * (t - a.t) / (b.t - a.t) : a.q; }
  get retard() { return this.nb < 12 ? .75 : RETARDS[this.err.indexOf(Math.min(...this.err))]; }
  // v : vitesse GPS (m/s) reçue à l'instant t
  gps(v, t) {
    const d = this.G.at(-1); if (d && t - d.t > 4000) { this.G = []; this.base = null; } const p = this.G.at(-1);
    if (p && this.fiable && Math.abs(v - p.v) > .3) { const E = RETARDS.map(r => { const a = this.cumul(t - r * 1000), b = this.cumul(p.t - r * 1000); return a == null || b == null ? null : (v - p.v - a + b) ** 2; }); if (E.every(e => e != null)) { this.err = this.err.map((e, i) => e * .96 + E[i]); this.nb++; } }
    this.G.push({ v, t }); if (this.G.length > 6) this.G.shift();
    const q = this.fiable ? this.cumul(t - this.retard * 1000) : null;
    if (q == null) this.base = null; else { const b = v - q; this.base = this.base == null || Math.abs(b - this.base) > 3 ? b : this.base + (b - this.base) * .5; }
  }
  // Meilleure estimation à l'instant t, en m/s
  lire(t) { const v = this.estimer(t); return v < .9 && (this.G.at(-1)?.v ?? 0) <= (this.G.at(-2)?.v ?? 0) + .3 ? 0 : v; } // sous 3 km/h en ralentissant : à l'arrêt
  estimer(t) {
    const g = this.G.at(-1); if (!g) return 0; const age = (t - g.t) / 1000; if (g.v < .4 && (this.G.at(-2)?.v ?? 0) < 1.2 && !(this.base != null && this.q + this.base > 1.5)) return 0;
    if (age > 5) return g.v;
    if (this.base != null && this.fiable && age < 3) return Math.max(0, Math.min(g.v + 9, Math.max(g.v - 12, this.q + this.base)));
    const p = this.G.at(-2); if (!p || age > 2.5) return g.v; const a = (g.v - p.v) / Math.max(.5, (g.t - p.t) / 1000); // sans détecteur : prolonger la tendance
    return Math.abs(a) < .5 ? g.v : Math.max(0, g.v + Math.max(-4, Math.min(2.5, a)) * Math.min(1.2, .5 + age) * .8);
  }
  // Nombre affiché : sans clignoter entre deux valeurs
  kmh(t) { const k = this.lire(t) * 3.6; if (Math.abs(k - this.vu) > .65 || k < .5) this.vu = Math.round(k); return this.vu; }
}
if (typeof module !== 'undefined') module.exports = { Vitesse }; else racine.Vitesse = Vitesse;
})(typeof self !== 'undefined' ? self : this);
