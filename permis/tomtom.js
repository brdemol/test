/* Limites de vitesse manquantes, demandées à TomTom (Snap to Roads) avec la clé personnelle de l'utilisateur.
   Rien n'est conservé après le trajet : les réponses restent en mémoire. */
(function (racine) {
'use strict';
const URL_API = 'https://api.tomtom.com/snapToRoads/1';
const CHAMPS = '{projectedPoints{type,geometry{type,coordinates},properties{routeIndex,snapResult}},route{type,geometry{type,coordinates},properties{id,speedLimits{value,unit,type}}}}';
const PAR_MOIS = 2400; // offre gratuite : 2 500 requêtes par mois

class LimitesTomTom {
  constructor(g, cle, { fetch: f = (...a) => fetch(...a), compteur, etat = () => {} } = {}) {
    this.g = g; this.cle = cle; this.f = f; this.compteur = compteur; this.etat = etat;
    this.connues = new Map(); this.enCours = false; this.pause = 0; this.arret = null;
  }
  limite(d) { return this.connues.get(d) || 0; }
  // Tronçons sans limite connue, à partir d'ici et en suivant la route sur environ 800 m
  devant(d) {
    const g = this.g, L = []; let c = d, l = 0;
    while (c != null && l < 800 && !L.includes(c) && L.length < 40) { L.push(c); l += g.e(c).len; const s = g.suite(c, g.branches(c)); c = s ? s.o : null; }
    while (L.length > 1 && (g.e(L.at(-1)).vmax || this.connues.has(L.at(-1)))) L.pop();
    return L;
  }
  points(L) {
    const P = [], de = [];
    L.forEach(d => { const l = this.g.e(d).len; for (const r of l > 120 ? [.15, .5, .85] : [.5]) { const [lat, lon] = this.g.latlon(...this.g.point(d, l * r)); P.push(lon.toFixed(6) + ',' + lat.toFixed(6)); de.push(r === .5 ? d : null); } });
    if (P.length < 2) { const d = L[0], l = this.g.e(d).len, [lat, lon] = this.g.latlon(...this.g.point(d, l)); P.push(lon.toFixed(6) + ',' + lat.toFixed(6)); de.push(null); }
    return { P, de };
  }
  async interroger(L) {
    const { P, de } = this.points(L);
    const q = new URLSearchParams({ key: this.cle, points: P.join(';'), fields: CHAMPS, measurementSystem: 'metric' });
    const c = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(8000) } : {};
    this.compteur?.plus(); const r = await this.f(URL_API + '?' + q, c);
    if (!r.ok) { const e = new Error('TomTom ' + r.status); e.code = r.status; throw e; }
    const j = await r.json(), R = new Map();
    de.forEach((d, i) => {
      if (d == null) return; const p = j.projectedPoints?.[i]?.properties, k = p && p.snapResult === 'Matched' ? p.routeIndex : null, s = k == null ? null : j.route?.[k]?.properties?.speedLimits;
      const m = [].concat(s || []).find(x => x.type !== 'Recommended'), v = m ? Math.round(m.unit === 'mph' ? m.value * 1.609 : m.value) : 0;
      R.set(d, v >= 5 && v <= 130 ? v : 0);
    });
    return R;
  }
  // À appeler à chaque position ; ne demande que ce qui manque
  async suivre(d, t = Date.now()) {
    if (this.arret || this.enCours || t < this.pause || this.g.e(d).vmax || this.connues.has(d)) return;
    if (this.compteur && this.compteur.lire() >= PAR_MOIS) { this.arret = 'quota'; this.etat('quota'); return; }
    this.enCours = true;
    try { for (const [k, v] of await this.interroger(this.devant(d))) this.connues.set(k, v); this.pause = t + 3000; this.etat('ok'); }
    catch (e) {
      if (e.code === 401 || e.code === 403) { this.arret = 'cle'; this.etat('cle'); }
      else if (e.code === 400) { this.connues.set(d, 0); this.pause = t + 3000; }
      else this.pause = t + (e.code === 429 ? 60000 : 15000); // réseau absent ou service saturé
    } finally { this.enCours = false; }
  }
}
if (typeof module !== 'undefined') module.exports = { LimitesTomTom }; else racine.LimitesTomTom = LimitesTomTom;
})(typeof self !== 'undefined' ? self : this);
