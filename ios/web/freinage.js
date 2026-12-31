/* Douceur des freinages. Le GPS dit quand la voiture ralentit ; le détecteur de mouvement affine l'intensité.
   Le sens de la marche est appris en roulant, donc la position du téléphone sur son support n'a pas d'importance. */
(function (racine) {
'use strict';
const FORT = 2, BRUSQUE = 3; // m/s² : 3 m/s² correspond à environ 0,3 g
const pdt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norme = a => Math.sqrt(pdt(a, a));
// Freinage tardif : l'essentiel de la vitesse est perdu dans la seconde moitié du ralentissement
function tardif(S) {
  if (S.length < 5) return false; const a = S[0], b = S.at(-1), m = (a.t + b.t) / 2, i = S.findIndex(p => p.t >= m), p = S[i - 1], q = S[i];
  const vm = p.v + (q.v - p.v) * (m - p.t) / (q.t - p.t); return (vm - b.v) / Math.max(.1, a.v - b.v) > .64;
}
class Freinage {
  constructor(quand = () => {}) { this.quand = quand; this.V = []; this.M = []; this.liste = []; this.ep = null; this.oublier(); this.lisse = null; this.grav = null; this.tm = 0; }
  oublier() { this.axe = [0, 0, 0]; this.poids = 0; }
  get capteur() { return this.poids > 6 && norme(this.axe) / this.poids > .45; } // axe appris et cohérent
  // acc : accélération sans la gravité ; tot : avec la gravité (repère du téléphone), t en ms
  mouvement(acc, tot, t) {
    if (!acc || !tot || acc.x == null || tot.x == null) return;
    const a = [acc.x, acc.y, acc.z], g = [tot.x - acc.x, tot.y - acc.y, tot.z - acc.z], n = norme(g); if (n < 5) return;
    const u = g.map(v => v / n);
    if (!this.grav) this.grav = u;
    if (pdt(this.grav, u) / norme(this.grav) < .94) { this.grav = u; this.oublier(); this.M = []; this.lisse = null; } // téléphone bougé de plus de 20°
    else this.grav = this.grav.map((v, i) => v * .995 + u[i] * .005);
    this.avance = null; const k = pdt(a, u), h = a.map((v, i) => v - k * u[i]), dt = Math.min(.2, Math.max(.005, (t - this.tm) / 1000)), f = 1 - Math.exp(-dt / .3); this.tm = t;
    const na = norme(this.axe); if (this.poids > 6 && na / this.poids > .7) this.avance = pdt(h, this.axe) / na; // accélération dans le sens de la marche
    this.lisse = this.lisse ? this.lisse.map((v, i) => v + (h[i] - v) * f) : h; // filtre les vibrations
    if (!this.M.length || t - this.M.at(-1).t >= 90) { this.M.push({ t, a: this.lisse }); while (t - this.M[0].t > 15000) this.M.shift(); }
  }
  // v en m/s ; precision en m ; lieu : ce qu'on veut retrouver dans le bilan
  vitesse(v, t, precision = 10, lieu = null) {
    const D = this.V.at(-1); if (D && t <= D.t) return;
    if (D && t - D.t > 4000) { this.V = []; this.ep = null; }
    if (precision > 35) return; this.V.push({ v, t }); while (t - this.V[0].t > 6000) this.V.shift();
    const ref = this.V.filter(p => t - p.t >= 900 && t - p.t <= 2600).at(-1); if (!ref) return;
    const dv = (v - ref.v) / ((t - ref.t) / 1000), W = this.M.filter(m => m.t > ref.t - 700 && m.t <= t - 300);
    // apprentissage : où pointe l'accélération quand la vitesse change
    if (Math.abs(dv) > .5 && W.length > 3) { const m = [0, 1, 2].map(i => W.reduce((s, x) => s + x.a[i], 0) / W.length), n = norme(m); if (n > .25) { const p = Math.min(2, Math.abs(dv)); this.axe = this.axe.map((x, i) => x * .97 + m[i] / n * Math.sign(dv) * p); this.poids = this.poids * .97 + p; } }
    if (dv < -.7 && !this.ep) {
      const av = this.V.filter(p => ref.t - p.t >= 1800).at(0); // vitesse 2 à 4 s avant le freinage
      this.ep = { t0: ref.t, v0: ref.v, gps: 0, lieu, courbe: false, leve: av ? (av.v - ref.v) / ((ref.t - av.t) / 1000) > .2 : null, S: this.V.filter(p => p.t >= ref.t && p.t < t) };
    }
    if (this.ep) {
      this.ep.S.push({ v, t }); if (lieu?.courbe && -dv >= FORT) this.ep.courbe = true;
      this.ep.gps = Math.max(this.ep.gps, -dv); if (lieu && -dv >= this.ep.gps) this.ep.lieu = lieu;
      if (dv > -.3 || v < .4) this.clore(v, t);
    }
  }
  clore(v, t) {
    const e = this.ep; this.ep = null; const chute = (e.v0 - v) * 3.6; if (chute < 8) return;
    let f = e.gps, source = 'gps';
    if (this.capteur) { const n = norme(this.axe), u = this.axe.map(x => x / n), P = this.M.filter(m => m.t > e.t0 - 1500 && m.t <= t).map(m => -pdt(m.a, u)); if (P.length > 8) { f = Math.min(Math.max(...P), e.gps + 3); f = Math.max(f, e.gps * .8); source = 'capteur'; } }
    const r = { force: f, source, de: Math.round(e.v0 * 3.6), a: Math.round(v * 3.6), niveau: f >= BRUSQUE ? 'brusque' : f >= FORT ? 'fort' : 'doux', lieu: e.lieu, leve: e.leve, tard: f >= FORT && tardif(e.S), courbe: e.courbe && f >= FORT, t }; this.liste.push(r); this.quand(r);
  }
  get bilan() { const L = this.liste, n = k => L.filter(f => f.niveau === k).length; return { total: L.length, doux: n('doux'), forts: n('fort'), brusques: n('brusque'), leves: L.filter(f => f.leve).length, juges: L.filter(f => f.leve != null).length, tards: L.filter(f => f.tard).length, courbes: L.filter(f => f.courbe).length }; }
}
if (typeof module !== 'undefined') module.exports = { Freinage }; else racine.Freinage = Freinage;
})(typeof self !== 'undefined' ? self : this);
