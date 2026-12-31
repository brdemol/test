/* Lecture expérimentale de l'image : feux tricolores et panneaux de limitation (zone rouge ronde).
   1) repérage de taches de couleur  2) petit réseau de neurones qui trie chaque candidat. Tout se passe sur le téléphone. */
(function (racine) {
'use strict';
// Classe de couleur d'un pixel : 1 rouge, 2 orange, 3 vert
function couleur(r, g, b) {
  const M = Math.max(r, g, b), m = Math.min(r, g, b); if (M < 70 || M - m < 45) return 0;
  if (r === M) {
    const s = (r - m) / r, h = (g - b) / (r - m); // teinte : -1..1 (0 = rouge pur, 1 = jaune)
    if (s < .42) return 0; if (h < .33 && h > -.45) return 1; if (h < .85 && r > 150) return 2; return 0;
  }
  if (g === M && g > 95) { const h = (b - r) / (g - m); return h > .05 && h < .98 && (g - m) / g > .3 ? 3 : 0; }
  if (b === M && g > 110 && g > .88 * b && b - r > 60) return 3; // LED vert-bleuté
  return 0;
}
// px : RGBA, largeur W, hauteur H → composantes connexes par couleur
function candidats(px, W, H) {
  const N = W * H, C = new Uint8Array(N), pile = new Int32Array(N), F = [], P = [];
  for (let i = 0, j = 0; i < N; i++, j += 4) C[i] = couleur(px[j], px[j + 1], px[j + 2]);
  for (let i = 0; i < N; i++) {
    const c = C[i]; if (!c || c > 3) continue;
    let n = 0, sp = 0, x0 = W, x1 = 0, y0 = H, y1 = 0; pile[sp++] = i; C[i] = c + 10;
    while (sp) {
      const k = pile[--sp], x = k % W, y = (k - x) / W; n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const q = Y * W + X; if (C[q] === c) { C[q] = c + 10; pile[sp++] = q; }
      }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, r = w / h, plein = n / (w * h), t = Math.max(w, h);
    if (t >= 3 && t <= 70 && r > .5 && r < 1.9 && plein > .42) F.push({ c, x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2, t, n });
    if (c === 1 && t >= 13 && t <= 220 && r > .68 && r < 1.4 && plein > .1 && plein < .92) P.push({ c, x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2, w, h, t, n });
  }
  F.sort((a, b) => b.n - a.n); P.sort((a, b) => b.n - a.n);
  return { feux: F, panneaux: P };
}
// Vignette 32 × 32 (moyenne par surface), normalisée
function vignette(px, W, H, cx, cy, w, h) {
  const S = 32, o = new Float32Array(S * S * 3), sx = w / S, sy = h / S, x0 = cx - w / 2, y0 = cy - h / 2;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const xa = Math.floor(x0 + i * sx), ya = Math.floor(y0 + j * sy), xb = Math.max(xa + 1, Math.floor(x0 + (i + 1) * sx)), yb = Math.max(ya + 1, Math.floor(y0 + (j + 1) * sy));
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = ya; y < yb; y++) { const Y = Math.max(0, Math.min(H - 1, y)); for (let x = xa; x < xb; x++) { const k = (Y * W + Math.max(0, Math.min(W - 1, x))) * 4; r += px[k]; g += px[k + 1]; b += px[k + 2]; n++; } }
    const q = (j * S + i) * 3; o[q] = r / n; o[q + 1] = g / n; o[q + 2] = b / n;
  }
  return o;
}
function normer(o) {
  let m = 0, v = 0; const n = o.length; for (let i = 0; i < n; i++) m += o[i]; m /= n; for (let i = 0; i < n; i++) v += (o[i] - m) ** 2;
  const s = Math.max(12, Math.sqrt(v / n)), r = new Float32Array(n); for (let i = 0; i < n; i++) r[i] = (o[i] - m) / s; return r;
}
const cadreFeu = f => [f.x, f.y, Math.max(12, f.t * 5), Math.max(12, f.t * 5)];
const cadrePanneau = p => [p.x, p.y, p.w * 1.18, p.h * 1.18];

// Réseau : (conv 3×3 + relu + max 2×2) × 3, dense relu, dense. Poids en Float32, ordre HWC.
class Reseau {
  constructor(def, poids) { this.classes = def.classes; this.couches = def.couches.map(c => ({ ...c, k: poids.subarray(c.k[0], c.k[1]), b: poids.subarray(c.b[0], c.b[1]) })); }
  predire(vig) {
    let x = normer(vig), S = 32;
    for (const c of this.couches) {
      if (c.type === 'conv') {
        const { ci, co, k, b } = c, y = new Float32Array(S * S * co), T = S >> 1, z = new Float32Array(T * T * co).fill(-Infinity);
        for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
          const q = (j * S + i) * co; for (let o = 0; o < co; o++) y[q + o] = b[o];
          for (let dy = 0; dy < 3; dy++) { const Y = j + dy - 1; if (Y < 0 || Y >= S) continue;
            for (let dx = 0; dx < 3; dx++) { const X = i + dx - 1; if (X < 0 || X >= S) continue;
              const p = (Y * S + X) * ci; let w = (dy * 3 + dx) * ci * co;
              for (let a = 0; a < ci; a++, w += co) { const v = x[p + a]; if (v !== 0) for (let o = 0; o < co; o++) y[q + o] += v * k[w + o]; } } }
        }
        for (let j = 0; j < T * 2; j++) for (let i = 0; i < T * 2; i++) { const q = (j * S + i) * co, p = ((j >> 1) * T + (i >> 1)) * co; for (let o = 0; o < co; o++) { const v = y[q + o] > 0 ? y[q + o] : 0; if (v > z[p + o]) z[p + o] = v; } }
        x = z; S = T;
      } else {
        const { ci, co, k, b, relu } = c, y = Float32Array.from(b);
        for (let a = 0; a < ci; a++) { const v = x[a]; if (v) for (let o = 0; o < co; o++) y[o] += v * k[a * co + o]; }
        if (relu) for (let o = 0; o < co; o++) if (y[o] < 0) y[o] = 0; x = y;
      }
    }
    let M = -Infinity; for (const v of x) M = Math.max(M, v); let s = 0; const p = Array.from(x, v => { const e = Math.exp(v - M); s += e; return e; }).map(v => v / s);
    const i = p.indexOf(Math.max(...p)); return { classe: this.classes[i], p: p[i] };
  }
}
class Vision {
  constructor(modele) {
    const bin = typeof atob === 'function' ? Uint8Array.from(atob(modele.poids), c => c.charCodeAt(0)) : new Uint8Array(Buffer.from(modele.poids, 'base64')), q = new Int8Array(bin.buffer), f = new Float32Array(q.length);
    for (const [a, b, e] of modele.echelles) for (let i = a; i < b; i++) f[i] = q[i] * e;
    this.feu = new Reseau(modele.feu, f); this.panneau = new Reseau(modele.panneau, f);
  }
  analyser(px, W, H, { max = 14, seuilFeu = .9, seuilPanneau = .95 } = {}) {
    const C = candidats(px, W, H), feux = [], panneaux = [];
    for (const f of C.feux.slice(0, max)) { const r = this.feu.predire(vignette(px, W, H, ...cadreFeu(f))); if (r.classe !== 'rien' && r.p >= seuilFeu) feux.push({ ...f, ...r }); }
    for (const p of C.panneaux.slice(0, 12)) { const r = this.panneau.predire(vignette(px, W, H, ...cadrePanneau(p))); if (r.classe !== 'rien' && r.p >= seuilPanneau) panneaux.push({ ...p, ...r }); }
    return { feux, panneaux };
  }
}
const api = { candidats, vignette, normer, cadreFeu, cadrePanneau, Reseau, Vision };
if (typeof module !== 'undefined') module.exports = api; else racine.Voir = api;
})(typeof self !== 'undefined' ? self : this);
