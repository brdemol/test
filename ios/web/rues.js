/* Fiche de chaque rue : vitesse, sens uniques, accès, virages interdits, stops… d'après la carte. */
(function (racine) {
'use strict';
const LIB = { t: v => `Interdit aux plus de ${v} t`, h: v => `Hauteur limitée à ${v} m`, l: v => `Largeur limitée à ${v} m` };
const nb = s => s.replace('.', ',');
function relever(g, rayon, limite = () => 0) {
  const R = g.R, [cx, cy] = R.centre, parNom = new Map();
  g.t.forEach((e, i) => { if (e.nom && e.genre !== 2 && Math.hypot(e.p[0][0] - cx, e.p[0][1] - cy) <= rayon) (parNom.get(e.nom) || parNom.set(e.nom, []).get(e.nom)).push(i); });
  const pres = (P, L) => P.filter(([x, y]) => L.some(i => g.projeter(i, x, y)[0] < 3)).length, F = [];
  // un même nom peut exister dans deux villages : on sépare les morceaux éloignés de plus de 500 m
  for (const [nom, L] of parNom) {
    const reste = new Set(L);
    while (reste.size) {
      const G = [], pile = [reste.values().next().value]; reste.delete(pile[0]);
      while (pile.length) { const i = pile.pop(), a = g.t[i]; G.push(i); for (const j of [...reste]) { const b = g.t[j]; if ([a.p[0], a.p.at(-1)].some(p => [b.p[0], b.p.at(-1)].some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 500))) { reste.delete(j); pile.push(j); } } }
      F.push(fiche(g, nom, G, limite, pres));
    }
  }
  return F.sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.dist - b.dist);
}
function fiche(g, nom, G, limite, pres) {
  const R = g.R, [cx, cy] = R.centre, E = G.map(i => g.t[i]), tot = E.reduce((a, e) => a + e.len, 0), part = f => G.reduce((a, i) => a + (f(g.t[i], i) ? g.t[i].len : 0), 0) / tot;
  const m = E.reduce((a, e) => e.len > a.len ? e : a), c = m.p[m.p.length >> 1], lieu = R.lieux.reduce((a, l) => { const d = Math.hypot(l[1] - c[0], l[2] - c[1]); return d < a[0] ? [d, l[0]] : a; }, [Infinity, ''])[1];
  const V = new Map(); let inconnu = 0, tomtom = false;
  G.forEach(i => { const e = g.t[i], v = e.vmax || limite(2 * i); if (!v) inconnu += e.len; else { V.set(v, (V.get(v) || 0) + e.len); if (!e.vmax) tomtom = true; } });
  const N = [], regles = new Map(), ajoute = (t, r) => { const x = regles.get(t) || 0; regles.set(t, x + r); };
  const uni = part((e) => !e.rond && e.legal[0] !== e.legal[1]); if (uni > .01) N.push({ t: uni > .93 ? 'Sens unique' : 'Sens unique sur une partie', g: 'sens' });
  if (part(e => !e.legal[0] && !e.legal[1] || e.classe === 'pedestrian') > .01) N.push({ t: part(e => !e.legal[0] && !e.legal[1] || e.classe === 'pedestrian') > .93 ? 'Interdite aux voitures' : 'Partie interdite aux voitures', g: 'acces' });
  G.forEach(i => { for (const x of R.regles[i] || []) ajoute(x, g.t[i].len / tot); });
  const dit = (r, a) => r > .93 ? a : a + ' (une partie)';
  for (const [x, r] of regles) if (x === 'L') N.push({ t: dit(r, 'Circulation locale seulement'), g: 'acces' }); else if (x === 'P') N.push({ t: dit(r, 'Accès privé'), g: 'acces' }); else if (LIB[x[0]]) N.push({ t: dit(r, LIB[x[0]](nb(x.slice(1)))), g: 'gabarit' });
  const S = new Set(G), vir = new Set();
  for (const [a, b] of R.interdits) if (S.has(a >> 1)) { const o = g.t[b >> 1], an = g.angle(a, b), q = an > 35 ? 'à droite' : an < -35 ? 'à gauche' : 'tout droit'; vir.add(`Interdit d'aller ${q}${o.nom && o.nom !== nom ? ' vers ' + o.nom : ''}`); }
  for (const t of vir) N.push({ t, g: 'virage' });
  const st = pres(R.stops, G), cp = pres(R.cedez, G), fx = pres(R.feux, G); if (st) N.push({ t: 'Stop', g: 'signal' }); if (cp) N.push({ t: 'Cédez le passage', g: 'signal' }); if (fx) N.push({ t: 'Feux', g: 'signal' });
  if (E.some(e => e.rond)) N.push({ t: 'Rond-point', g: 'signal' });
  return { nom, lieu, dist: Math.hypot(c[0] - cx, c[1] - cy), G, vitesses: [...V.keys()].sort((a, b) => a - b), inconnu: inconnu / tot, tomtom, regles: N };
}
// Retrouve une rue dans une adresse écrite librement, sans rien envoyer sur internet : le milieu de chaque rue trouvée
const simple = s => ' ' + s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
function chercher(g, adresse) {
  const A = simple(adresse), noms = new Set(g.t.filter(e => e.nom && e.genre !== 2).map(e => e.nom).filter(n => simple(n).trim().length > 3 && A.includes(simple(n)))); if (!noms.size) return [];
  const max = Math.max(...[...noms].map(n => simple(n).length)), L = []; // « Rue de Mons » ne doit pas cacher « Rue de Mons à Tubize »
  for (const nom of noms) { if (simple(nom).length < max) continue;
    const T = g.t.filter(e => e.nom === nom && e.genre !== 2), vus = new Set();
    for (const t of T) { if (vus.has(t)) continue; const G = [t], pile = [t]; vus.add(t); while (pile.length) { const a = pile.pop(); for (const b of T) if (!vus.has(b) && Math.hypot(a.p[0][0] - b.p[0][0], a.p[0][1] - b.p[0][1]) < 800) { vus.add(b); G.push(b); pile.push(b); } }
      const P = G.flatMap(e => e.p), mx = P.reduce((a, p) => a + p[0], 0) / P.length, my = P.reduce((a, p) => a + p[1], 0) / P.length, [x, y] = P.reduce((a, p) => Math.hypot(p[0] - mx, p[1] - my) < Math.hypot(a[0] - mx, a[1] - my) ? p : a);
      const V = g.R.lieux.map(l => [Math.hypot(l[1] - x, l[2] - y), l[0]]).sort((a, b) => a[0] - b[0]); const c = V.slice(0, 4).find(v => v[0] < 5000 && A.includes(simple(v[1]))); L.push({ nom, lieu: (c || V[0])[1], x: Math.round(x), y: Math.round(y), cite: !!c }); } }
  const C = L.filter(l => l.cite); return C.length ? C : L;
}
if (typeof module !== 'undefined') module.exports = { relever, chercher }; else racine.Rues = { relever, chercher };
})(typeof self !== 'undefined' ? self : this);
