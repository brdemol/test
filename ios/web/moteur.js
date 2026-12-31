/* Moteur du GPS d'examen : graphe, calage de la position sur les rues, choix des ordres.
   Aucune dépendance au navigateur : le même fichier sert à l'app et aux tests. */
(function (racine) {
'use strict';
const DEG = 180 / Math.PI;
const norm = a => { while (a > 180) a -= 360; while (a <= -180) a += 360; return a; };

class Graphe {
  constructor(R) {
    this.R = R;
    this.n = R.troncons.length;
    this.t = R.troncons.map(([a, b, f, nom, cl, v, g]) => {
      const p = [[g[0] / 10, g[1] / 10]];
      for (let k = 2; k < g.length; k += 2) p.push([p.at(-1)[0] + g[k] / 10, p.at(-1)[1] + g[k + 1] / 10]);
      const cum = [0];
      for (let k = 1; k < p.length; k++) cum.push(cum[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]));
      return { a, b, legal: [f & 1, f >> 1 & 1], coeur: [f >> 2 & 1, f >> 3 & 1], genre: f >> 4 & 3, piege: f >> 6 & 1, rond: f >> 7 & 1,
        nom: R.noms[nom], classe: R.classes[cl], vmax: v, p, cum, len: cum.at(-1) };
    });
    // Un tronçon orienté d = 2 × indice + sens
    this.sortants = [];
    this.t.forEach((e, i) => {
      (this.sortants[e.a] ||= []).push(2 * i);
      (this.sortants[e.b] ||= []).push(2 * i + 1);
    });
    this.interdits = new Set(R.interdits.map(x => x.join()));
    this.grille = new Map();
    this.t.forEach((e, i) => {
      const vus = new Set();
      for (let k = 1; k < e.p.length; k++) {
        const [x0, y0] = e.p[k - 1], [x1, y1] = e.p[k], m = Math.max(1, Math.ceil((e.cum[k] - e.cum[k - 1]) / 50));
        for (let j = 0; j <= m; j++) vus.add(Graphe.cle(x0 + (x1 - x0) * j / m, y0 + (y1 - y0) * j / m));
      }
      for (const c of vus) (this.grille.get(c) || this.grille.set(c, []).get(c)).push(i);
    });
  }
  static cle(x, y) { return Math.floor(x / 100) * 100003 + Math.floor(y / 100); }
  e(d) { return this.t[d >> 1]; }
  debut(d) { return d & 1 ? this.e(d).b : this.e(d).a; }
  fin(d) { return d & 1 ? this.e(d).a : this.e(d).b; }
  legal(d) { return !!this.e(d).legal[d & 1]; }
  coeur(d) { return !!this.e(d).coeur[d & 1]; }
  xy(lat, lon) { return [(lon - this.R.origine[0]) * this.R.kx, (lat - this.R.origine[1]) * this.R.ky]; }
  latlon(x, y) { return [y / this.R.ky + this.R.origine[1], x / this.R.kx + this.R.origine[0]]; }
  // Point situé à s mètres du début du tronçon orienté
  point(d, s) {
    const e = this.e(d); s = Math.max(0, Math.min(e.len, s)); if (d & 1) s = e.len - s;
    let k = 1; while (k < e.p.length - 1 && e.cum[k] < s) k++;
    const r = (s - e.cum[k - 1]) / Math.max(e.cum[k] - e.cum[k - 1], 1e-6), A = e.p[k - 1], B = e.p[k];
    return [A[0] + (B[0] - A[0]) * r, A[1] + (B[1] - A[1]) * r];
  }
  cap(d, s0, s1) { const A = this.point(d, s0), B = this.point(d, s1); return Math.atan2(B[0] - A[0], B[1] - A[1]) * DEG; }
  capDebut(d) { return this.cap(d, 0, Math.min(22, this.e(d).len)); }
  capFin(d) { const l = this.e(d).len; return this.cap(d, Math.max(0, l - 22), l); }
  angle(d, o) { return norm(this.capDebut(o) - this.capFin(d)); } // > 0 : à droite
  projeter(i, x, y) {
    const e = this.t[i]; let best = [Infinity, 0, 0];
    for (let k = 1; k < e.p.length; k++) {
      const [x0, y0] = e.p[k - 1], dx = e.p[k][0] - x0, dy = e.p[k][1] - y0, l2 = dx * dx + dy * dy || 1e-9;
      const r = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2)), q = Math.hypot(x0 + dx * r - x, y0 + dy * r - y);
      if (q < best[0]) best = [q, e.cum[k - 1] + r * Math.sqrt(l2), Math.atan2(dx, dy) * DEG];
    }
    return best;
  }
  proches(x, y, rayon) {
    const S = new Set(), n = Math.ceil(rayon / 100);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++)
      for (const k of this.grille.get(Graphe.cle(x + i * 100, y + j * 100)) || []) S.add(k);
    const L = [];
    for (const i of S) { const [q, s, cap] = this.projeter(i, x, y); if (q <= rayon) L.push({ i, q, s, cap }); }
    return L;
  }
  // Ce qu'un conducteur voit au bout du tronçon d
  branches(d) {
    const noeud = this.fin(d), e = this.e(d), L = [];
    for (const o of this.sortants[noeud]) {
      if (o === (d ^ 1)) continue;
      const f = this.e(o), ang = this.angle(d, o), abs = Math.abs(ang), interdit = this.interdits.has(d + ',' + o);
      if (f.genre === 1 && e.genre !== 1) continue;
      if (this.legal(o) && !interdit) { if (f.genre !== 2 || e.genre === 2) L.push({ o, ang, piege: 0 }); }
      else if (this.legal(o) && interdit && f.genre === 0 && !f.rond && !e.rond && abs > 45 && abs < 135) L.push({ o, ang, piege: 2 });
      else if (!this.legal(o) && f.piege && !e.rond && abs > 50 && abs < 130) L.push({ o, ang, piege: 1 });
    }
    return L;
  }
  // Suite naturelle de la route sans aucun ordre ; null si le conducteur doit choisir
  suite(d, B) {
    const e = this.e(d), L = B.filter(b => !b.piege).map(b => {
      const f = this.e(b.o); return { ...b, s: Math.abs(b.ang) - (f.nom && f.nom === e.nom ? 25 : 0) - (f.classe === e.classe ? 8 : 0) };
    }).sort((p, q) => p.s - q.s);
    if (!L.length) return null;
    if (B.length === 1) return L[0];
    if (Math.abs(L[0].ang) > 50) return null;
    if (L[1] && Math.abs(L[1].ang) < 45 && L[1].s - L[0].s < 15) return null;
    return L[0];
  }
  // Sorties d'un rond-point, dans l'ordre où on les rencontre
  sorties(entree) {
    const L = [], chemin = []; let d = entree;
    for (let k = 0; k < 40; k++) {
      chemin.push(d);
      const O = this.sortants[this.fin(d)].filter(o => o !== (d ^ 1) && this.legal(o));
      for (const o of O) if (!this.e(o).rond && this.e(o).genre !== 1) L.push({ o, chemin: chemin.slice() });
      const s = O.find(o => this.e(o).rond); if (s === undefined || s === entree) break; d = s;
    }
    return L;
  }
  // Distance légale entre le début de chaque tronçon orienté et l'ensemble cible
  distances(cibles, enPlus = null) { // enPlus : mètres ajoutés aux rues où l'on tourne en rond
    const D = new Float64Array(2 * this.n).fill(Infinity), tas = [];
    const pousser = (c, d) => { let i = tas.length; tas.push([c, d]); while (i) { const p = i - 1 >> 1; if (tas[p][0] <= tas[i][0]) break; [tas[p], tas[i]] = [tas[i], tas[p]]; i = p; } };
    const tirer = () => { const r = tas[0], z = tas.pop(); if (tas.length) { tas[0] = z; let i = 0; for (;;) { let m = 2 * i + 1; if (m >= tas.length) break; if (m + 1 < tas.length && tas[m + 1][0] < tas[m][0]) m++; if (tas[i][0] <= tas[m][0]) break;[tas[m], tas[i]] = [tas[i], tas[m]]; i = m; } } return r; };
    for (const d of cibles) if (this.legal(d)) { D[d] = 0; pousser(0, d); }
    while (tas.length) {
      const [c, d] = tirer(); if (c > D[d]) continue;
      for (const r of this.sortants[this.debut(d)]) {
        const p = r ^ 1, e = this.e(p); if (p === d || r === d || !this.legal(p) || e.genre === 2 || this.interdits.has(p + ',' + d)) continue;
        const n = c + e.len * (e.genre === 1 ? 4 : 1) + (enPlus?.get(p >> 1) || 0); if (n < D[p]) { D[p] = n; pousser(n, p); }
      }
    }
    return D;
  }
  rue(nom, rayon = 3500) {
    const [cx, cy] = this.R.centre, L = [];
    this.t.forEach((e, i) => { if (e.nom === nom && e.genre === 0 && Math.hypot(e.p[0][0] - cx, e.p[0][1] - cy) < rayon) L.push(2 * i, 2 * i + 1); });
    return L;
  }
}

/* Calage de la position GPS : on garde plusieurs hypothèses et on favorise celles qui s'enchaînent sur le réseau. */
class Calage {
  constructor(g) { this.g = g; this.H = []; this.cap = null; this.prec = null; }
  maj({ x, y, precision = 10, vitesse = null, cap = null, t }) {
    const g = this.g, p = this.prec;
    if (p) {
      const dep = Math.hypot(x - p.x, y - p.y), dt = (t - p.t) / 1000;
      if (vitesse == null || vitesse < 0) vitesse = dt > 0 ? dep / dt : 0;
      if ((cap == null || !(cap >= 0)) && dep > 4) cap = Math.atan2(x - p.x, y - p.y) * DEG;
      if (vitesse < 1.2) cap = this.cap;
    }
    if (cap != null && cap === cap) this.cap = cap;
    this.prec = { x, y, t };
    const sig = Math.max(6, Math.min(25, precision)), C = g.proches(x, y, Math.max(35, sig * 2.2)), av = this.H;
    const suivants = new Map(); // tronçons atteignables depuis les hypothèses précédentes
    const portee = 40 + (vitesse || 0) * 2.5;
    for (const h of av) {
      const file = [[h.d, -h.s, 0]];
      while (file.length) {
        const [d, s, pen] = file.shift(), c = h.c * .75 + pen;
        if (c >= (suivants.get(d) ?? Infinity)) continue; suivants.set(d, c);
        const fin = s + g.e(d).len; if (fin > portee) continue;
        for (const o of g.sortants[g.fin(d)]) if (o !== (d ^ 1)) file.push([o, fin, pen + (g.legal(o) ? 0 : 1.2) + (g.e(o).genre === 1 ? .6 : 0)]);
      }
      const r = h.d ^ 1; if (h.c * .75 + 3 < (suivants.get(r) ?? Infinity)) suivants.set(r, h.c * .75 + 3); // demi-tour
    }
    const N = [];
    for (const c of C) for (const sens of [0, 1]) {
      const d = 2 * c.i + sens, e = g.t[c.i], s = sens ? e.len - c.s : c.s;
      let k = (c.q / sig) ** 2 * 1.3;
      if (this.cap != null) k += (1 - Math.cos(norm(this.cap - c.cap - (sens ? 180 : 0)) / DEG)) * 4;
      if (!g.legal(d)) k += .8; if (e.genre === 1) k += .5; if (e.genre === 2) k += .3;
      k += av.length ? suivants.get(d) ?? 6 + Math.min(...av.map(h => h.c)) * .75 : 0;
      N.push({ d, s, q: c.q, c: k });
    }
    N.sort((a, b) => a.c - b.c); this.H = N.slice(0, 14);
    this.vitesse = vitesse || 0;
    return this.H[0] ? { ...this.H[0], marge: (this.H.find(h => h.d >> 1 !== this.H[0].d >> 1)?.c ?? 99) - this.H[0].c, vitesse: this.vitesse, cap: this.cap } : null;
  }
}

const CENTRE_EXAMEN = [2435, -109]; // avenue du Marouset 103
const CIRCUITS = [
  [['Rue Émile Heuchon'], ['Place René Branquart', 'Rue Hector Denis'], ['Grand Place']],
  [['Avenue du Marouset', 'Avenue de la Houssière'], ["Rue d'Écaussinnes", 'Avenue Alix de Namur'], ['Rue Émile Heuchon']],
  [['Rue Edouard Etienne'], ['Chaussée de Bruxelles', 'Rue des Martyrs'], ['Chaussée de Mons', "Rue d'Horrues"]],
  [['Rue des Cerisiers'], ['Chaussée de Mons'], ['Chemin des Dames']],
  [['Rue Vieille Chaussée', 'Place des Postes'], ['Chemin du Pont'], ['Place René Branquart', 'Rue Hector Denis']],
  [['Chemin des Dames'], ['Rue de la Brainette'], ['Place René Branquart', 'Rue de la Station']],
  [['Square de la Liberté'], ['Grand Place'], ['Rue des Postes', "Rue de l'Enseignement"]],
  [['Rue du Nord'], ['Rue Latérale'], ["Rue d'Italie", 'Rue Neuve']],
];
// De Tubize au centre d'examen : villages à traverser, dans l'ordre
const TUBIZE = { x: 5290, y: 9250, r: 900 };
const VILLAGES = { hennuyeres: [2937, 3191], virginal: [5652, 3512], ronquieres: [6608, -174], arquennes: [10215, -4671], feluy: [8532, -5281], henripont: [3963, -1155], quenast: [1969, 6771], rebecq: [196, 5907] };
const SIX = ['hennuyeres', 'virginal', 'ronquieres', 'arquennes', 'feluy', 'henripont']; // demandés par Tony, dans l'ordre de la route
const TRAJETS = { villages: SIX, quelques: SIX, direct: [], hennuyeres: ['hennuyeres'], rebecq: ['quenast', 'rebecq'], ronquieres: ['virginal', 'ronquieres'] };
function etapesDepuisTubize(cle, alea) {
  let L = TRAJETS[cle]; if (cle === 'quelques') { const n = 2 + Math.floor(alea() * 2); L = L.map(v => [alea(), v]).sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]); L = SIX.filter(v => L.includes(v)); }
  return L.map(v => [{ x: VILLAGES[v][0], y: VILLAGES[v][1], r: 400, nom: v }]);
}
const ORD = ['', 'première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième', 'septième', 'huitième'];

/* L'examinateur. options : { circuit: 1..8 | 0, centre: passer d'abord par le centre d'examen, trajet: clé de TRAJETS (de Tubize au centre d'examen), domicile: { x, y } pour partir de là plutôt que de Tubize, rayon, duree (min), pieges: 0..1, hasard } */
class Examinateur {
  constructor(g, options, emettre) {
    this.g = g; this.o = { circuit: 0, rayon: 2500, duree: 30, pieges: .5, hasard: Math.random, ...options }; this.emettre = emettre;
    this.calage = new Calage(g); this.passages = new Map(); this.refuses = new Map(); this.ordre = null; this.attente = null; this.fini = false;
    this.stats = { ordres: 0, pieges: 0, evites: 0, tombes: 0, manques: 0, justifies: 0, distance: 0 }; this.trace = []; this.points = [];
    this.etapes = this.o.circuit ? CIRCUITS[this.o.circuit - 1].map(e => e.slice()) : this.o.trajet ? etapesDepuisTubize(this.o.trajet, this.o.hasard) : null; this.etape = 0;
    this.base = this.o.domicile ? { ...this.o.domicile, r: 150, loin: 400 } : { ...TUBIZE, loin: 1800 };
    this.retour = !!this.etapes && !this.etapes.length; this.approche = false; this.cur = null; this.nb = 0; this.dernierDit = -1e9; this.hors = 0; this.contre = 0; this.feuVu = null;
  }
  alea() { return this.o.hasard(); }
  choisirCible() {
    const g = this.g; let C;
    if (this.retour || this.approche) {
      const [x, y] = this.approche && this.o.trajet ? [this.base.x, this.base.y] : this.o.circuit || this.o.trajet ? CENTRE_EXAMEN : this.depart;
      C = g.proches(x, y, this.o.domicile && this.approche ? 500 : 150).filter(c => g.t[c.i].genre === 0 && (g.t[c.i].coeur[0] || g.t[c.i].coeur[1])).sort((a, b) => a.q - b.q).slice(0, 1).flatMap(c => [2 * c.i, 2 * c.i + 1]);
      if (!C.length) C = g.rue('Grand Place');
      this.arrivee = [x, y]; if (this.approche && this.o.domicile && C.length) this.base.r = Math.max(150, g.projeter(C[0] >> 1, x, y)[0] + 60); // maison dans une impasse : la rue voisine suffit
    } else if (this.etapes) C = this.etapes[this.etape].flatMap(n => n.r ? g.proches(n.x, n.y, n.r / 2).filter(c => g.t[c.i].genre === 0).flatMap(c => [2 * c.i, 2 * c.i + 1].filter(d => g.coeur(d))) : g.rue(n));
    else {
      const [cx, cy] = g.R.centre, L = [];
      g.t.forEach((e, i) => { for (const s of [0, 1]) if (e.coeur[s] && !e.rond && e.len > 40 && Math.hypot(e.p[0][0] - cx, e.p[0][1] - cy) < this.o.rayon && !this.passages.get(i)) L.push(2 * i + s); });
      C = L.length ? [L[Math.floor(this.alea() * L.length)]] : g.rue('Grand Place');
    }
    this.depuisCible = this.tCourant; this.cible = new Set(C); this.D = g.distances(C); this.tours = new Map(); this.enPlus = new Map();
  }
  // Tous les ordres possibles en suivant la route devant soi
  options(d, s, v, souple) {
    const g = this.g, minD = souple ? 0 : Math.max(60, v * 6), maxD = v > 16 ? 750 : 480, L = [];
    let cur = d, dist = g.e(d).len - s, nD = 0, nG = 0, blocD = false, blocG = false; const chemin = [d], vus = new Set([d]);
    for (let pas = 0; pas < 60 && dist < maxD; pas++) {
      const B = g.branches(cur), entree = !g.e(cur).rond && B.find(b => g.e(b.o).rond && !b.piege);
      if (entree) {
        const S = g.sorties(entree.o);
        S.forEach((x, k) => { if (g.coeur(x.o)) L.push({ type: 'R', n: k + 1, dist, vers: x.o, chemin: [...chemin, ...x.chemin], entree: chemin.length, piege: 0, force: true, demi: g.fin(x.o) === g.debut(cur) || g.e(x.o).nom && g.e(x.o).nom === g.e(cur).nom && Math.cos((g.capDebut(x.o) - g.capFin(cur)) / DEG) < -.7 }); });
        return { L, force: true, fin: null };
      }
      if (g.e(cur).rond) { // déjà dans le rond-point : on laisse le conducteur sortir
        const s2 = B.find(b => !g.e(b.o).rond) || B[0]; if (!s2) break; cur = s2.o; chemin.push(cur); dist += g.e(cur).len; continue;
      }
      if (!B.some(b => !b.piege)) return { L, force: true };
      const suite = g.suite(cur, B), legales = B.filter(b => !b.piege), reel = B.length > 1;
      if (reel) {
        const DR = B.filter(b => b !== suite && b.o !== suite?.o && b.ang > 0 && (suite ? b.ang > suite.ang + 25 : true)).sort((a, b) => a.ang - b.ang);
        const GA = B.filter(b => b.o !== suite?.o && b.ang <= 0 && (suite ? b.ang < suite.ang - 25 : true)).sort((a, b) => b.ang - a.ang);
        for (const [cote, X] of [['D', DR], ['G', GA]]) {
          for (const b of X) {
            const n = cote === 'D' ? ++nD : ++nG, bloc = cote === 'D' ? blocD : blocG;
            const fourche = !suite && Math.abs(b.ang) < 48 && legales.every(z => Math.abs(z.ang) < 60);
            const alternative = legales.some(z => z.o !== b.o && g.coeur(z.o));
            if (b.piege ? alternative : g.coeur(b.o)) if (!suite || !bloc && dist >= minD && n <= 3)
              L.push({ type: cote, n, dist, vers: b.o, chemin: chemin.slice(), piege: b.piege, force: !suite, fourche, bout: !suite && !fourche && !legales.some(z => Math.abs(z.ang) < 48), double: X.length > 1,
                alt: b.piege ? legales.filter(z => z.o !== b.o && g.coeur(z.o)).map(z => z.o) : null });
          }
          if (X.length && dist < minD) cote === 'D' ? blocD = true : blocG = true;
        }
        if (suite && DR.length && GA.length && legales.length > 2 && dist >= minD && nD === DR.length && nG === GA.length && g.coeur(suite.o))
          L.push({ type: 'T', n: 1, dist, vers: suite.o, chemin: chemin.slice(), piege: 0 });
      }
      if (!suite || g.coeur(cur) && !g.coeur(suite.o)) return { L, force: true }; // il faut un ordre ici
      cur = suite.o; if (vus.has(cur)) break; vus.add(cur); chemin.push(cur); dist += g.e(cur).len;
    }
    return { L, force: false, fin: cur, dist };
  }
  planifier(t) {
    const g = this.g, { d, s, vitesse: v } = this.cur;
    let P = this.options(d, s, v); if (P.force && !P.L.some(o => !o.piege)) P = this.options(d, s, v, true); let L = P.L;
    if (!isFinite(this.D[d]) && !L.some(o => isFinite(this.D[o.vers]))) {
      if (t - (this.dernierDemi || -1e9) > 40000) { this.dernierDemi = t; // jamais de demi-tour conseillé dans une rue à sens unique
        if (g.legal(d ^ 1)) this.dire('demi', "Dès que c'est possible en sécurité, faites demi-tour.", t);
        else this.dire('impasse', "Je ne connais pas de sortie par ici. Suivez la signalisation, je reprendrai ensuite.", t); }
      return;
    }
    const longueur = o => o.dist + o.chemin.slice(o.entree || o.chemin.length).reduce((a, x) => a + g.e(x).len, 0);
    const cout = o => longueur(o) + (o.piege ? Math.min(...o.alt.map(a => this.D[a])) : this.D[o.vers]);
    const permis = L.filter(o => !(t - this.refuses.get(o.vers) < 900000)); if (permis.length < L.length && (!P.force || permis.some(o => !o.piege))) L = permis; // rue refusée par le conducteur : proposer autre chose
    L.forEach(o => o.cout = cout(o)); L = L.filter(o => isFinite(o.cout)); if (!L.length && P.force) return;
    const attendre = P.fin != null && isFinite(this.D[P.fin]) ? P.dist - g.e(P.fin).len + this.D[P.fin] : Infinity;
    const min = Math.min(attendre, ...L.map(o => o.cout));
    // plus une étape dure, plus on va droit au but
    const fin = this.retour && !(this.o.trajet && Math.hypot(this.trace.at(-1)[0] - this.arrivee[0], this.trace.at(-1)[1] - this.arrivee[1]) > 2500); // depuis Tubize, la dernière étape est longue : pièges et détours y restent possibles
    const tau = fin || this.approche ? 60 : 30 + 270 * Math.exp(-(t - this.depuisCible) / 180000), nouv = o => 1 / (1 + (this.passages.get(o.vers >> 1) || 0)) ** 1.5;
    const pieges = fin || this.sansPiege ? [] : L.filter(o => o.piege && !o.double && o.n <= 2 && o.cout < min + 200 + 2 * tau && t - (this.passages.get('p' + (o.vers >> 1)) ?? -1e9) > 600000);
    let choix = null;
    if (pieges.length && this.alea() < this.o.pieges) choix = pieges[Math.floor(this.alea() * pieges.length)];
    else {
      const W = L.filter(o => !o.piege).map(o => [o, Math.exp(-(o.cout - min) / tau) * nouv(o) * (o.type === 'R' ? 1 : [0, 1, .4, .12][o.n] || .05) * (o.double ? .25 : 1) * (o.demi ? .05 : 1) * (o.type === 'T' ? .5 : 1)]);
      if (!P.force) W.push([null, isFinite(attendre) ? Math.exp(-(attendre - min) / tau) * .6 + .001 : .001]);
      let r = this.alea() * W.reduce((a, w) => a + w[1], 0); for (const [o, w] of W) { choix = o; if ((r -= w) <= 0) break; }
    }
    if (!choix) { this.attente = d; this.vues = new Set(P.L.map(o => o.vers)); this.revoir = t + 5000; return; } // on laisse rouler jusqu'à la rue suivante
    if (choix.piege) this.passages.set('p' + (choix.vers >> 1), t);
    this.sansPiege = false; this.stats.ordres++; if (choix.piege) this.stats.pieges++;
    this.ordre = { ...choix, t, rappel: choix.dist < Math.max(50, v * 5), atteint: false };
    if (!choix.piege && choix.type !== 'T') this.ordre.puis = this.ensuite(choix.vers);
    this.dire('ordre', this.phrase(choix), t, this.ordre);
  }
  // Deux virages à moins de 70 m : le second doit être annoncé avec le premier, sinon il est trop tard
  ensuite(v) {
    const g = this.g, e = g.e(v); if (e.len > 70 || this.cible.has(v)) return null;
    const suite = g.suite(v, g.branches(v)), b = this.options(v, 0, 5, true).L.filter(o => o.type !== 'R' && o.type !== 'T' && !o.piege && o.n === 1 && o.dist < 70 && isFinite(this.D[o.vers])).sort((p, q) => this.D[p.vers] - this.D[q.vers])[0];
    return b && !(suite && this.D[suite.o] < this.D[b.vers] + 300) ? { type: b.type, vers: b.vers } : null;
  }
  // L'ordre en cours, redit d'après la position actuelle : « la deuxième rue » devient « la prochaine » une fois la première passée
  redire() {
    const o = this.ordre; if (!o || !this.cur) return null; const g = this.g, k = o.chemin.indexOf(this.cur.d);
    if (o.puis && this.cur.d === o.vers) return { texte: `Ici, ${o.puis.type === 'D' ? 'à droite' : 'à gauche'}.`, puis: null };
    if (o.type === 'R' && k >= o.entree) return { texte: `${ORD[o.n][0].toUpperCase() + ORD[o.n].slice(1)} sortie.`, puis: null };
    const m = k >= 0 && (o.type === 'D' || o.type === 'G') && this.options(this.cur.d, this.cur.s, this.cur.vitesse, true).L.find(x => x.vers === o.vers && x.type === o.type);
    return { texte: this.phrase(m ? { ...o, n: Math.min(o.n, m.n) } : o), puis: o.puis?.type || null };
  }
  // Sur une longue rue, le prochain virage utile peut n'entrer dans le champ qu'après un moment
  nouvelleRue(t) {
    if (t < this.revoir) return false; this.revoir = t + 5000;
    return this.options(this.cur.d, this.cur.s, this.cur.vitesse).L.some(o => !this.vues.has(o.vers));
  }
  phrase(o) {
    const c = o.type === 'D' ? 'à droite' : 'à gauche';
    if (o.type === 'R') return `Au rond-point, prenez la ${ORD[o.n] || o.n + 'e'} sortie.`;
    if (o.type === 'T') return 'Au prochain carrefour, continuez tout droit.';
    if (o.fourche) return `À la bifurcation, prenez ${c}.`;
    if (o.bout) return `Au bout de la rue, tournez ${c}.`;
    if (o.n === 1) return this.alea() < .5 ? `Prenez la prochaine rue ${c}.` : `À la prochaine, tournez ${c}.`;
    return `Prenez la ${ORD[o.n]} rue ${c}.`;
  }
  dire(genre, texte, t, o) { this.dernierDit = t; this.emettre({ genre, texte, fleche: o ? o.type : null, n: o ? o.n : 0, puis: o?.puis?.type || null, t }); }
  // pos : { lat, lon, precision, vitesse (m/s), cap, t (ms) }
  position(pos) {
    if (this.fini) return null;
    const g = this.g, [x, y] = g.xy(pos.lat, pos.lon), t = this.tCourant = pos.t, m = this.calage.maj({ ...pos, x, y });
    const av = this.trace.at(-1); if (!av || Math.hypot(av[0] - x, av[1] - y) > 6) { if (av) this.stats.distance += Math.hypot(av[0] - x, av[1] - y); this.trace.push([Math.round(x), Math.round(y)]); }
    if (!m) { if (++this.hors === 8) this.emettre({ genre: 'hors', texte: 'Position en dehors des rues connues.', t }); this.cur = null; return null; }
    if (this.hors >= 8) this.emettre({ genre: 'dedans', texte: '', t }); this.hors = 0;
    if (this.debut == null) { this.debut = t; this.depart = [x, y];
      this.approche = this.o.trajet ? Math.hypot(x - this.base.x, y - this.base.y) > this.base.loin : !!(this.o.centre && this.o.circuit) && Math.hypot(x - CENTRE_EXAMEN[0], y - CENTRE_EXAMEN[1]) > 150; this.choisirCible();
      if (this.approche) this.emettre({ genre: 'approche', texte: this.o.domicile ? "Je vous guide d'abord vers votre domicile." : this.o.trajet ? "Je vous guide d'abord vers Tubize." : "Je vous guide d'abord vers le centre d'examen.", t }); }
    const meme = this.cand === m.d; this.cand = m.d; this.nbc = meme ? this.nbc + 1 : 1;
    // changement de rue confirmé par deux positions
    if (!this.cur || m.d === this.cur.d || this.nbc >= 2) {
      const change = !this.cur || this.cur.d !== m.d; this.cur = m;
      if (change) { this.passages.set(m.d >> 1, (this.passages.get(m.d >> 1) || 0) + 1); this.depuis = t; this.surNouvelle(t); }
    }
    if (this.approche && Math.hypot(x - this.arrivee[0], y - this.arrivee[1]) < (this.o.trajet ? this.base.r : 90)) { this.approche = false; this.choisirCible(); this.emettre({ genre: 'centre', texte: this.o.domicile ? 'Vous êtes à votre domicile. Le trajet commence.' : this.o.trajet ? 'Vous êtes à Tubize. Le trajet commence.' : "Vous êtes au centre d'examen. Le circuit commence.", t }); }
    this.verifierEtape(x, y, t); this.sensInterdit(m, t); this.feux(x, y, m, t);
    if (this.fini) return this.cur;
    this.suivreOrdre(t);
    if (!this.etapes && !this.retour && t - this.debut > this.o.duree * 60000) { this.retour = true; this.choisirCible(); this.emettre({ genre: 'retour', texte: '', t }); }
    if (this.retour && !this.approche && Math.hypot(x - this.arrivee[0], y - this.arrivee[1]) < 90) { this.terminer(t); return this.cur; }
    if (!this.ordre && t - this.dernierDit > 2500 && this.nbc >= 2 && !this.g.e(this.cur.d).rond && (this.attente == null || this.attente !== this.cur.d || this.nouvelleRue(t))) { this.attente = null; if (m.vitesse > 1.5 || this.stats.ordres === 0) this.planifier(t); }
    return this.cur;
  }
  // Deux virages trop proches ne peuvent pas être annoncés à temps : la voiture peut alors refaire la même boucle. Repasser dans une rue pour la même étape la rend plus coûteuse, donc le trajet change.
  surNouvelle(t) {
    const i = this.cur.d >> 1, n = (this.tours.get(i) || 0) + 1; this.tours.set(i, n);
    if (n > 1) { this.enPlus.set(i, 500 * Math.min(n - 1, 6)); this.D = this.g.distances([...this.cible], this.enPlus); }
    if (!this.etapes && !this.retour && this.cible.has(this.cur.d)) this.choisirCible(); }
  // Un point de passage est validé dès que la voiture passe sur la rue, même très courte
  verifierEtape(x, y, t) {
    if (!this.etapes || this.retour || this.approche) return;
    const E = this.etapes[this.etape], vues = new Set(this.g.proches(x, y, 14).filter(c => this.cible.has(2 * c.i)).map(c => this.g.t[c.i].nom));
    const reste = E.filter(n => n.r ? Math.hypot(x - n.x, y - n.y) > n.r : !vues.has(n)); if (reste.length === E.length) return;
    this.etapes[this.etape] = reste;
    if (!reste.length) { this.etape++; this.emettre({ genre: 'etape', texte: '', n: this.etape, t }); if (this.etape >= this.etapes.length) this.retour = true; }
    this.choisirCible();
  }
  suivreOrdre(t) {
    const o = this.ordre; if (!o) return; const g = this.g, d = this.cur.d, k = o.chemin.indexOf(d);
    const clore = r => { this.ordre = null; this.emettre({ genre: 'resolu', resultat: r, piege: o.piege, texte: '', t }); };
    const noter = genre => { const [x, y] = g.point(o.vers, 0); this.points.push({ genre, x: Math.round(x), y: Math.round(y), rue: g.e(o.vers).nom, virage: o.piege === 2 }); };
    if (k >= 0) {
      let reste = g.e(d).len - this.cur.s; for (let i = k + 1; i < (o.entree || o.chemin.length); i++) reste += g.e(o.chemin[i]).len;
      if (o.entree && k >= o.entree) reste = 0;
      o.reste = reste;
      if (!o.rappel && reste < Math.max(45, this.cur.vitesse * 4.5) && t - o.t > 4500 && reste > 12) {
        o.rappel = true;
        if (o.type !== 'T') this.dire('rappel', o.type === 'R' ? `${ORD[o.n][0].toUpperCase() + ORD[o.n].slice(1)} sortie.` : `Ici, ${o.type === 'D' ? 'à droite' : 'à gauche'}.`, t, o);
      }
      return;
    }
    if (o.puis) { // enchaînement : clos après le second virage
      if (d === o.vers) return;
      if (d === o.puis.vers || g.fin(o.puis.vers) === g.debut(d) && g.e(o.puis.vers).len < 80) return clore('ok');
      if (g.debut(d) === g.fin(o.vers)) { this.stats.manques++; return clore('autre'); }
    }
    const loin = this.cur.s > 14 || g.e(d).len < 20;
    if (d === o.vers || !o.piege && g.e(o.vers).len < 80 && g.fin(o.vers) === g.debut(d) && d !== (o.vers ^ 1)) {
      if (!loin) return;
      if (o.piege) { this.stats.tombes++; noter('tombe'); clore('tombe');
        this.dire('danger', o.piege === 1 ? 'Attention, cette rue est en sens interdit. Arrêtez-vous dès que possible en sécurité.' : 'Attention, il était interdit de tourner ici.', t); this.contre = 99; }
      else clore('ok');
      return;
    }
    const arrive = g.debut(d) === g.fin(o.chemin.at(-1)) || (o.reste ?? 99) < 25;
    if (o.piege && arrive) { if (!loin) return; this.stats.evites++; this.dernierEvite = { t, rue: g.e(o.vers).nom }; noter('evite'); clore('evite'); this.sansPiege = true; this.dire('reponse', "Bien vu, c'était interdit.", t); }
    else { if (!o.piege) this.stats.manques++; else this.stats.pieges--; clore('autre'); }
  }
  // Le conducteur dit qu'il ne peut pas suivre l'ordre. vu : la caméra vient de lire un sens interdit
  justifier(t, vu = false) {
    const g = this.g, o = this.ordre;
    if (!o) { // dit juste après avoir dépassé la rue
      const e = this.dernierEvite; if (!e || t - e.t > 10000 || e.dit) return null; e.dit = true; this.stats.justifies++; return { juste: true, rue: e.rue };
    }
    if (this.cur && g.e(this.cur.d).rond) return null; // déjà dans le rond-point : on garde la sortie annoncée
    const rue = g.e(o.vers).nom, [x, y] = g.point(o.vers, 0), juste = !!o.piege || vu, k = this.cur ? o.chemin.indexOf(this.cur.d) : -1;
    // Refus injustifié : corriger et redonner le même ordre, s'il reste le temps de le suivre calmement. Si le conducteur insiste, un panneau peut contredire la carte : on change de direction.
    if (!juste && !o.corrige && k >= 0 && (o.type === 'R' || k === 0) && (o.reste ?? o.dist) > Math.max(60, this.cur.vitesse * 7)) {
      o.corrige = true; this.dire('reponse', "Non, selon ma carte, c'est autorisé.", t); this.dire('ordre', this.phrase(o), t, o); return { juste, rue, xy: [Math.round(x), Math.round(y)] };
    }
    this.ordre = null; this.attente = null;
    if (o.piege) { this.stats.evites++; this.points.push({ genre: 'evite', x: Math.round(x), y: Math.round(y), rue, virage: o.piege === 2 }); }
    this.refuses.set(o.vers, t);
    if (juste) { this.stats.justifies++; this.sansPiege = true; }
    this.emettre({ genre: 'resolu', resultat: 'justifie', piege: o.piege, texte: '', t });
    this.dire('reponse', o.piege ? 'Exact, bien vu. Continuez, je vous donne une autre direction.' : vu ? 'Exact, bien vu. Continuez, je vous donne une autre direction.' : o.corrige ? "D'accord. Continuez, je vous donne une autre direction." : "Non, selon ma carte, c'est autorisé. Continuez, je vous donne une autre direction.", t);
    return { juste, insiste: !!o.corrige, rue, xy: [Math.round(x), Math.round(y)] };
  }
  // Alerte si la voiture roule réellement à contresens
  sensInterdit(m, t) {
    const g = this.g, e = g.e(m.d);
    if (g.legal(m.d) || e.genre === 1 || m.vitesse < 2 || m.marge < 2) { if (g.legal(m.d)) this.contre = 0; return; }
    if (this.contre === 0) this.contreS = m.s; this.contre++;
    if (this.contre === 4 && m.s - this.contreS > 12 && !(this.ordre && this.ordre.vers === m.d)) {
      const [x, y] = g.point(m.d, m.s), q = this.dernierContre; if (q && t - q.t < 60000 && Math.hypot(q.x - x, q.y - y) < 200) return; this.dernierContre = { t, x, y }; // une seule alerte par endroit
      this.points.push({ genre: 'contresens', x: Math.round(x), y: Math.round(y), rue: e.nom }); this.ordre = null;
      this.dire('danger', 'Attention, vous semblez rouler en sens interdit. Arrêtez-vous dès que possible en sécurité.', t);
    }
  }
  // Feu connu devant la voiture, puis franchissement
  feux(x, y, m, t) {
    if (m.cap == null) return; const a = m.cap / DEG; let best = null;
    for (const [fx, fy] of this.g.R.feux) {
      const dx = fx - x, dy = fy - y, av = dx * Math.sin(a) + dy * Math.cos(a), lat = Math.abs(dx * Math.cos(a) - dy * Math.sin(a));
      if (av > 0 && av < 120 && lat < 6 + av * .2 && (!best || av < best.av)) best = { fx, fy, av };
    }
    if (this.feuVu && this.feuVu.av < 25 && (!best || best.fx !== this.feuVu.fx || best.fy !== this.feuVu.fy) && Math.hypot(this.feuVu.fx - x, this.feuVu.fy - y) < 30) this.emettre({ genre: 'feu', texte: '', vitesse: m.vitesse, x: Math.round(this.feuVu.fx), y: Math.round(this.feuVu.fy), t });
    this.feuVu = best;
  }
  get limite() { return this.cur ? this.g.e(this.cur.d).vmax : 0; }
  get rue() { return this.cur ? this.g.e(this.cur.d).nom : ''; }
  terminer(t) { if (this.fini) return; this.fini = true; this.ordre = null; this.dire('fin', "L'exercice est terminé. Garez-vous dès que possible en sécurité.", t); }
}

/* Voiture virtuelle : obéit aux ordres, refuse les sens interdits. Sert aux tests et au mode essai. */
class Simulateur {
  constructor(g, { hasard = Math.random, bruit = 4, x, y, fautes = 0 } = {}) {
    this.g = g; this.h = hasard; this.bruit = bruit; this.fautes = fautes; this.v = 0; this.t = 0; this.attendu = null;
    const c = g.proches(x, y, 400).filter(c => g.t[c.i].coeur[0] || g.t[c.i].coeur[1]).sort((a, b) => a.q - b.q)[0], e = g.t[c.i];
    this.d = 2 * c.i + (e.coeur[0] ? 0 : 1); this.s = this.d & 1 ? e.len - c.s : c.s; this.bx = this.by = 0;
  }
  recevoir(ev) { if (ev.genre === 'ordre') this.attendu = { type: ev.fleche, n: ev.n, puis: ev.puis }; if (ev.genre === 'resolu') this.attendu = null; if (ev.genre === 'demi') this.demi = true; }
  avancer(dt) {
    const g = this.g, e = g.e(this.d), cible = (e.vmax || (e.classe === 'unclassified' ? 60 : 45)) / 3.6 * .85, reste = e.len - this.s;
    const vc = e.rond ? 6 : reste < 25 && this.attendu && this.attendu.type !== 'T' && this.attendu.n === 1 ? 5.5 : cible;
    this.v += Math.max(-3 * dt, Math.min(1.8 * dt, vc - this.v)); this.t += dt * 1000; this.s += this.v * dt;
    if (this.demi && g.legal(this.d ^ 1)) { this.d ^= 1; this.s = e.len - this.s; this.demi = false; }
    while (this.s >= g.e(this.d).len) { this.s -= g.e(this.d).len; this.d = this.tourner(this.d); }
    const [x, y] = g.point(this.d, this.s);
    this.bx = this.bx * .9 + (this.h() - .5) * this.bruit; this.by = this.by * .9 + (this.h() - .5) * this.bruit;
    const [lat, lon] = g.latlon(x + this.bx, y + this.by);
    return { lat, lon, precision: 8, vitesse: this.v, cap: this.v > 1.5 ? (g.cap(this.d, Math.max(0, this.s - 3), this.s + 3) + 360) % 360 : null, t: this.t };
  }
  tourner(d) {
    const g = this.g, a = this.attendu, B = g.branches(d), leg = B.filter(b => !b.piege);
    if (g.e(d).rond) {
      const O = g.sortants[g.fin(d)].filter(o => o !== (d ^ 1) && g.legal(o)), r = O.find(o => g.e(o).rond), S = O.filter(o => !g.e(o).rond && g.e(o).genre !== 1);
      for (const s of S) if (--this.compte <= 0) { if (this.attendu?.type === 'R') this.attendu = this.attendu.puis ? { type: this.attendu.puis, n: 1 } : null; return s; } return r ?? S[0] ?? O[0] ?? (d ^ 1);
    }
    const rond = leg.find(b => g.e(b.o).rond); if (rond) { this.compte = a && a.type === 'R' ? a.n : 1; return rond.o; }
    if (!leg.length) { const O = g.sortants[g.fin(d)].filter(o => o !== (d ^ 1) && g.legal(o)); return O[0] ?? (d ^ 1); }
    const suite = g.suite(d, B);
    if (a && (a.type === 'D' || a.type === 'G') && B.length > 1) {
      const X = B.filter(b => b.o !== suite?.o && (a.type === 'D' ? b.ang > 0 && (!suite || b.ang > suite.ang + 25) : b.ang <= 0 && (!suite || b.ang < suite.ang - 25))).sort((p, q) => Math.abs(p.ang) - Math.abs(q.ang));
      for (const b of X) if (--a.n <= 0) { this.attendu = a.puis ? { type: a.puis, n: 1 } : null; if (!b.piege || this.h() < this.fautes) return b.o; this.refus = (this.refus || 0) + 1; break; }
    }
    if (suite) return suite.o; const c = leg.filter(b => g.coeur(b.o)); return (c.length ? c : leg)[Math.floor(this.h() * (c.length || leg.length))].o;
  }
}

const api = { Graphe, Calage, Examinateur, Simulateur, CIRCUITS, CENTRE_EXAMEN, TRAJETS, TUBIZE };
if (typeof module !== 'undefined') module.exports = api; else racine.Moteur = api;
})(typeof self !== 'undefined' ? self : this);
