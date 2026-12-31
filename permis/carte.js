/* Carte de conduite : les rues autour de la voiture, dans le sens de la marche. Ni itinéraire, ni sens unique, ni piège n'y sont dessinés. */
(function (racine) {
'use strict';
const LARGEUR = { motorway: 13, trunk: 13, primary: 11, secondary: 10, tertiary: 9, service: 4, pedestrian: 4 }; // mètres ; 7 pour les autres
const ORDRE = ['pedestrian', 'service', 'living_street', 'residential', 'unclassified', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'];
const ecart = a => ((a + 540) % 360 + 360) % 360 - 180;
class Carte {
  constructor(toile, g, couleurs) {
    this.c = toile; this.g = g; this.couleurs = couleurs; this.but = this.vue = null; this.fond = null; this.zoom = 1.05; this.marche = false;
    if (racine.ResizeObserver) new ResizeObserver(() => this.taille()).observe(toile);
  }
  taille() { const k = Math.min(2, racine.devicePixelRatio || 1), W = this.c.clientWidth, H = this.c.clientHeight; if (!W || !H) return; this.k = k; this.W = W; this.H = H; this.c.width = W * k; this.c.height = H * k; this.fond = null; this.sale = true; }
  demarrer() { this.vue = this.but && { x: this.but.x, y: this.but.y, cap: this.but.cap }; this.marche = true; this.taille(); this.c.getContext('2d').clearRect(0, 0, this.c.width, this.c.height); this.tour ||= requestAnimationFrame(t => this.image(t)); }
  arreter() { this.marche = false; }
  // vitesse en m/s ; rythme : secondes de trajet par seconde réelle (essai accéléré)
  placer(x, y, cap, vitesse, rythme = 1) { this.but = { x, y, cap: cap ?? this.but?.cap ?? 0, v: vitesse * rythme, t: performance.now() }; if (!this.vue || Math.hypot(this.vue.x - x, this.vue.y - y) > 250) this.vue = { x, y, cap: this.but.cap }; }
  image(t) {
    this.tour = this.marche ? requestAnimationFrame(t => this.image(t)) : 0; if (!this.marche || !this.but || document.hidden || !this.W || t - (this.avant || 0) < 60) return;
    const dt = Math.min(.5, (t - (this.avant || t)) / 1000), b = this.but, v = this.vue, a = Math.min(1.1, Math.max(0, (performance.now() - b.t) / 1000)) * b.v, r = b.cap * Math.PI / 180; this.avant = t;
    const x = b.x + Math.sin(r) * a, y = b.y + Math.cos(r) * a, f = 1 - Math.exp(-dt * 5), dc = ecart(b.cap - v.cap), z = b.v > 17 ? .62 : b.v > 11 ? .82 : 1.05;
    if (!this.sale && Math.hypot(x - v.x, y - v.y) < .15 && Math.abs(dc) < .3 && Math.abs(z - this.zoom) < .01) return;
    v.x += (x - v.x) * f; v.y += (y - v.y) * f; v.cap += dc * (1 - Math.exp(-dt * 3)); this.zoom += (z - this.zoom) * (1 - Math.exp(-dt)); this.sale = false; this.dessiner();
  }
  // Rues proches, regroupées par largeur ; refait seulement quand la voiture s'est éloignée
  preparer() {
    const v = this.vue, R = Math.hypot(this.W, this.H) / Math.min(this.zoom, .8) + 130; if (this.fond && Math.hypot(v.x - this.fond.x, v.y - this.fond.y) < 120) return;
    const S = new Set(), n = Math.ceil(R / 100), g = this.g; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const k of g.grille.get(g.constructor.cle(v.x + i * 100, v.y + j * 100)) || []) S.add(k);
    const T = new Map(), noms = []; for (const k of S) { const e = g.t[k]; let P = T.get(e.classe); if (!P) T.set(e.classe, P = new Path2D()); e.p.forEach(([x, y], q) => q ? P.lineTo(x, y) : P.moveTo(x, y)); if (e.nom && !e.rond && e.classe !== 'service' && e.len > 40) noms.push(e); }
    this.fond = { x: v.x, y: v.y, noms, T: [...T].sort((a, b) => ORDRE.indexOf(a[0]) - ORDRE.indexOf(b[0])) };
  }
  dessiner() {
    this.preparer(); const x = this.c.getContext('2d'), v = this.vue, z = this.zoom, C = this.couleurs(), X = this.W / 2, Y = this.H * .66, r = v.cap * Math.PI / 180, k = this.k;
    x.setTransform(k, 0, 0, k, 0, 0); x.fillStyle = C.fond; x.fillRect(0, 0, this.W, this.H); x.lineCap = x.lineJoin = 'round';
    x.save(); x.translate(X, Y); x.rotate(-r); x.scale(z, -z); x.translate(-v.x, -v.y);
    for (const bord of [1, 0]) for (const [cl, P] of this.fond.T) { x.lineWidth = Math.max((LARGEUR[cl] || 7) * 1.35, 4 / z) + (bord ? 3 / z : 0); x.strokeStyle = bord ? C.bord : cl === 'service' || cl === 'pedestrian' ? C.petite : C.rue; x.stroke(P); }
    x.restore(); this.ecrire(x, X, Y, r, z, C);
    x.save(); x.translate(X, Y); x.beginPath(); x.arc(0, 0, 23, 0, 7); x.fillStyle = C.halo; x.fill(); x.beginPath(); x.moveTo(0, -16); x.lineTo(12, 13); x.lineTo(0, 7); x.lineTo(-12, 13); x.closePath(); x.fillStyle = C.voiture; x.fill(); x.restore();
    x.font = '500 10px system-ui'; x.textAlign = 'right'; x.textBaseline = 'alphabetic'; x.fillStyle = C.texte; x.globalAlpha = .75; x.fillText('© OpenStreetMap', this.W - 12, this.H - (this.W > this.H && innerWidth > innerHeight ? 10 : 56)); x.globalAlpha = 1;
  }
  ecrire(x, X, Y, r, z, C) {
    const v = this.vue, co = Math.cos(r), si = Math.sin(r), ecran = ([a, b]) => { const p = a - v.x, q = b - v.y; return [X + (p * co - q * si) * z, Y - (p * si + q * co) * z]; }, L = [];
    x.font = '600 13px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 4; x.strokeStyle = C.rue; x.fillStyle = C.texte;
    for (const e of this.fond.noms) for (let i = 1; i < e.p.length; i++) { if ((e.cum[i] - e.cum[i - 1]) * z < 45) continue; const a = ecran(e.p[i - 1]), b = ecran(e.p[i]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (m[0] > 20 && m[0] < this.W - 20 && m[1] > 16 && m[1] < this.H - 20) L.push({ nom: e.nom, m, l: Math.hypot(b[0] - a[0], b[1] - a[1]), an: Math.atan2(b[1] - a[1], b[0] - a[0]) }); }
    const mis = [], vus = new Set(); L.sort((a, b) => (b.nom === this.dernier?.get(b.nom)) - (a.nom === this.dernier?.get(a.nom)) || b.l - a.l);
    for (const e of L) { if (vus.has(e.nom) || mis.length > 9) continue; const w = x.measureText(e.nom).width / 2 + 6; if (w * 2 > e.l * 1.5) continue; const [a, b] = e.m, dx = Math.abs(Math.cos(e.an)) * w + 8, dy = Math.abs(Math.sin(e.an)) * w + 8;
      if (a - dx < 0 || a + dx > this.W || b - dy < 0 || b + dy > this.H || Math.abs(a - X) < dx + 20 && Math.abs(b - Y) < dy + 20 || mis.some(o => Math.abs(o[0] - a) < o[2] + dx && Math.abs(o[1] - b) < o[3] + dy)) continue;
      mis.push([a, b, dx, dy]); vus.add(e.nom); let an = e.an; if (an > Math.PI / 2) an -= Math.PI; if (an <= -Math.PI / 2) an += Math.PI; x.save(); x.translate(a, b); x.rotate(an); x.strokeText(e.nom, 0, 0); x.fillText(e.nom, 0, 0); x.restore(); }
    this.dernier = new Map([...vus].map(n => [n, n]));
  }
}
racine.Carte = Carte;
})(self);
