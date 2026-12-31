/* Compte rendu d'examen. La grille est celle de l'examen pratique B en Région wallonne (annexe 5, arrêté du 24 mai 2018) :
   dix rubriques croisées avec quatre aspects, cotées bon / à améliorer / non acquis.
   L'app ne propose une cote que pour un défaut mesuré ; elle ne met jamais « bon » d'elle-même. Les seuils sont ceux de l'app. */
(function (racine) {
'use strict';
const RUBRIQUES = ['Démarrage', 'Routes droites', 'Virages', 'Carrefours et ronds-points', 'Changer de direction ou de bande', "S'engager dans une voie ou en sortir", 'Dépasser et croiser', 'Usagers faibles', 'Contrôles préalables', 'Manœuvres'];
const ASPECTS = ['Maîtrise du véhicule', 'Règles de circulation', 'Technique du regard', 'Conduite défensive, sociale et écologique'];
const COTES = ['', 'Bon', 'À améliorer', 'Non acquis'];
const RAPIDE = 8.3, DEG = 180 / Math.PI; // 30 km/h
const ecart = (a, b) => ((a - b) % 360 + 540) % 360 - 180;

/* Observe la conduite position après position. noter(fait) reçoit chaque défaut mesuré. */
class Observateur {
  constructor(g, noter, { appris = [], apprendre = () => {} } = {}) { // appris : stops lus par la caméra lors de trajets précédents
    this.apprendre = apprendre; this.cam = null; this.dernierStop = null; this.sens = null; this.sensLus = 0;
    this.g = g; this.noter = noter; this.V = []; this.stop = null; this.stops = { vus: 0, marques: 0 }; this.ronds = { vus: 0, vite: 0 }; this.accel = 0; this.virage = null; this.lateral = 0; this.dansRond = null;
    // Un stop concerne le sens de marche dont le carrefour le plus proche est devant
    this.panneaux = new Map();
    for (const [x, y] of g.R.stops.concat(appris)) {
      const C = g.proches(x, y, 4).filter(c => !g.t[c.i].genre).sort((a, b) => a.q - b.q), c = C[0]; if (!c || C[1] && C[1].q - c.q < 1) continue; // panneau placé sur le carrefour : rue concernée inconnue
      const e = g.t[c.i], d = 2 * c.i + (c.s > e.len / 2 ? 0 : 1), s = d & 1 ? e.len - c.s : c.s; if (!g.legal(d) || e.len - s > 40) continue;
      (this.panneaux.get(d) || this.panneaux.set(d, []).get(d)).push({ x, y, s });
    }
  }
  // Ce qui se trouve devant la voiture, pour situer un freinage
  devant(ex) {
    const g = this.g, m = ex.cur; if (!m) return ''; const e = g.e(m.d), reste = e.len - m.s;
    if ((this.panneaux.get(m.d) || []).some(p => p.s - m.s > -8 && p.s - m.s < 70)) return 'stop';
    if (ex.feuVu && ex.feuVu.av < 70) return 'feu';
    if (e.rond) return 'rond-point';
    if (reste < 70) { const B = g.branches(m.d); if (B.some(b => g.e(b.o).rond)) return 'rond-point'; if (B.length > 1) return 'carrefour'; }
    return this.lateral >= 1.5 ? 'virage' : '';
  }
  // La caméra vient de lire un panneau stop : on surveille la vitesse jusqu'au carrefour suivant
  stopVu(m, t) {
    if (this.cam || this.stop || this.dernierStop && t - this.dernierStop < 15000 || this.g.e(m.d).rond) return;
    if ((this.panneaux.get(m.d) || []).some(q => q.s > m.s - 5)) return; // déjà connu
    this.cam = { d: m.d, min: m.vitesse, dist: 0, lieu: null, passe: null };
  }
  // La caméra vient de lire un sens interdit. dist : distance estimée en m ; cote : écart en m avec l'axe de la voiture
  sensVu(m, t, dist, cote) {
    if (!(this.sensLuT && t - this.sensLuT < 12000)) this.sensLus++; this.sensLuT = t;
    if (dist < 28 && Math.abs(cote) < 4.5) this.sens = { t, reste: dist + 12, vire: 0, rue: this.g.e(m.d).nom }; // devant la voiture, pas dans une rue latérale
  }
  // Panneau dépassé sans tourner : la voiture est probablement entrée dans la rue
  suivreSens(v, dt, t, lieu) {
    const s = this.sens, a = this.V.at(-1).cap, b = this.V.at(-2)?.cap; s.reste -= v * dt; if (a != null && b != null) s.vire += ecart(a, b);
    if (Math.abs(s.vire) > 30 || t - s.t > 60000) this.sens = null;
    else if (s.reste <= 0) { this.sens = null; this.noter({ g: 'sensCam', t: 'Panneau sens interdit dépassé, à vérifier', d: `${lieu.rue || s.rue || 'Rue sans nom'}, panneau lu par la caméra`, xy: lieu.xy, quand: t }); }
  }
  suivreCam(m, v, dt) {
    const c = this.cam, g = this.g; c.dist += v * dt; c.min = Math.min(c.min, v);
    if (!c.passe && m.d !== c.d) {
      if (g.debut(m.d) === g.fin(c.d) && g.sortants[g.fin(c.d)].length > 2) { const L = g.e(c.d).len, q = g.point(c.d, Math.max(L * .75, L - 6)); c.passe = c.dist; c.xy = q.map(Math.round); c.rue = g.e(c.d).nom; }
      c.d = m.d;
    }
    if (c.passe != null && c.dist - c.passe > 10) { this.cam = null; this.apprendre(c.xy); this.juger(c.min, c.rue, c.xy, true); } else if (c.dist > 200) this.cam = null; // panneau d'une autre rue
  }
  juger(min, rue, xy, camera) {
    const k = Math.round(min * 3.6); this.stops.vus++; this.dernierStop = this.V.at(-1).t; if (k <= 4) { this.stops.marques++; return; }
    this.noter({ g: 'stop', grave: k > 10 && !camera, t: k > 10 ? 'Stop probablement non marqué' : 'Stop : arrêt complet à vérifier', d: `${rue || 'Rue sans nom'}, passage à ${k} km/h au plus bas${camera ? ', panneau lu par la caméra' : ''}`, xy });
  }
  position(m, p, ex) { // m : position calée sur la rue ; p : position GPS brute
    const g = this.g, e = g.e(m.d), [x, y] = g.xy(p.lat, p.lon), v = m.vitesse, t = p.t, D = this.V.at(-1), lieu = { rue: e.nom, xy: [Math.round(x), Math.round(y)] };
    if (D && t <= D.t) return; if (D && t - D.t > 4000) { this.V = []; this.virage = null; this.stop = null; this.cam = null; this.sens = null; }
    this.V.push({ v, t, cap: p.cap >= 0 && p.cap != null ? p.cap : null, d: m.d }); while (t - this.V[0].t > 6000) this.V.shift();
    // Stop : vitesse la plus basse à moins de 25 m du panneau
    if (!this.stop) for (const q of this.panneaux.get(m.d) || []) if (m.s < q.s + 3 && Math.hypot(q.x - x, q.y - y) < 25) this.stop = { ...q, min: v, t, lieu };
    if (this.stop) {
      const s = this.stop;
      if (Math.hypot(s.x - x, s.y - y) < 25) s.min = Math.min(s.min, v);
      else { this.stop = null; this.juger(s.min, s.lieu.rue, s.lieu.xy); }
    }
    if (this.sens) this.suivreSens(v, D ? (t - D.t) / 1000 : 0, t, lieu);
    if (this.cam) this.suivreCam(m, v, D ? (t - D.t) / 1000 : 0);
    // Rond-point : vitesse à l'entrée
    if (e.rond && !this.dansRond && ex.nbc >= 2) { this.dansRond = { t }; this.ronds.vus++; if (v * 3.6 > 35) { this.ronds.vite++; this.noter({ g: 'rond', t: 'Rond-point abordé vite', d: `Environ ${Math.round(v * 3.6)} km/h à l'entrée`, xy: lieu.xy }); } }
    else if (!e.rond && this.dansRond && ex.nbc >= 2) this.dansRond = null;
    // Virage : accélération latérale = vitesse × rotation du cap, hors changements de rue
    const a = this.V.at(-1), b = this.V.at(-2), c = this.V.at(-3); this.lateral = 0;
    if (b && a.cap != null && b.cap != null && a.v >= RAPIDE && b.v >= RAPIDE) this.lateral = (a.v + b.v) / 2 * Math.abs(ecart(a.cap, b.cap)) / DEG / ((a.t - b.t) / 1000);
    if (this.lateral >= 3 && this.avantLat >= 3 && !e.rond && !(this.virage && t - this.virage < 8000)) { this.virage = t; this.noter({ g: 'virage', t: 'Virage pris vite', d: `${lieu.rue || 'Rue sans nom'}, à ${Math.round(v * 3.6)} km/h`, xy: lieu.xy }); }
    this.avantLat = this.lateral;
    // Accélération forte et soutenue
    if (c && (a.v - c.v) / ((a.t - c.t) / 1000) > 2.8 && !(t - this.tAcc < 8000)) { this.tAcc = t; this.accel++; }
  }
}

const AVANT = { stop: 'avant un stop', feu: 'avant un feu', 'rond-point': 'à un rond-point', carrefour: 'avant un carrefour', virage: 'dans un virage', '': '' };
const nb = (n, m) => `${n} ${m}${n > 1 ? 's' : ''}`;

/* Transforme les défauts mesurés en cotes proposées et en conseils. */
function evaluer({ faits, freinages = [], ronds = { vus: 0, vite: 0 }, accel = 0 }) {
  const cotes = {}, raisons = {}, conseils = [];
  const coter = (r, a, c, pourquoi) => { const k = r + '-' + a; cotes[k] = Math.max(cotes[k] || 0, c); (raisons[k] ||= []).push(pourquoi); };
  const de = g => faits.filter(f => f.g === g), conseil = (poids, t, d) => conseils.push({ poids, t, d });
  const S = de('sens'), F = de('feu'), P = de('stop'), X = de('vitesse'), V = de('virage'), R = de('rond');
  if (S.length) { coter(4, 1, 3, S.map(f => f.t).join(', ')); conseil(10, 'Repérer les sens interdits', "Cherche le panneau avant de mettre le clignotant. Si la rue est interdite, continue et signale-le calmement."); }
  else { const Q = de('sensCam'); if (Q.length) { coter(4, 1, 2, 'panneau sens interdit dépassé selon la caméra, à vérifier'); conseil(8, 'Repérer les sens interdits', "Cherche le panneau avant de t'engager. Si la rue est interdite, continue et signale-le calmement."); } }
  if (F.length) { const rouge = F.some(f => /rouge/.test(f.t)); coter(3, 1, rouge ? 3 : 2, F.map(f => f.t).join(', ')); conseil(rouge ? 9 : 6, 'Anticiper les feux', "Lève le pied dès que tu vois un feu, même vert, et prépare-toi à t'arrêter. L'orange impose l'arrêt, sauf si tu ne peux plus t'arrêter en sécurité."); }
  if (P.length) { coter(3, 1, P.some(f => f.grave) ? 3 : 2, nb(P.length, 'stop') + ' à revoir'); conseil(8, 'Marquer les stops', "Les roues doivent s'immobiliser complètement, même quand la voie est libre."); }
  if (X.length) { const m = Math.max(...X.map(f => f.plus || 0)); coter(1, 1, m >= 20 ? 3 : 2, `${nb(X.length, 'dépassement')} de la limite, jusqu'à ${Math.round(m)} km/h de trop`); conseil(m >= 20 ? 9 : 5 + Math.min(3, X.length), 'Tenir la limite', "Regarde ton compteur après chaque panneau et à chaque entrée d'agglomération."); }
  if (V.length) { coter(2, 0, 2, nb(V.length, 'virage') + ' pris vite'); conseil(5, 'Ralentir avant le virage', "Termine ton freinage roues droites, garde une vitesse constante dans la courbe, puis accélère en sortant."); }
  if (R.length) { coter(3, 3, 2, `${nb(R.length, 'rond-point').replace('rond-points', 'ronds-points')} abordé${R.length > 1 ? 's' : ''} vite`); conseil(4, 'Aborder les ronds-points plus lentement', "Ralentis assez tôt pour regarder à gauche et pouvoir t'arrêter si quelqu'un arrive."); }
  const B = freinages.filter(f => f.niveau === 'brusque'), O = freinages.filter(f => f.niveau === 'fort'), T = freinages.filter(f => f.tard), C = freinages.filter(f => f.courbe);
  const durs = [...B, ...O], aux = durs.filter(f => ['stop', 'feu', 'rond-point', 'carrefour'].includes(f.lieu?.ctx)), hors = durs.filter(f => !aux.includes(f)), insister = L => L.some(f => f.niveau === 'brusque') || L.length >= 3;
  if (insister(aux)) coter(3, 3, 2, nb(aux.length, 'freinage') + ' fort ou brusque à un carrefour, un feu ou un rond-point');
  if (insister(hors)) coter(1, 3, 2, nb(hors.length, 'freinage') + ' fort ou brusque en ligne');
  if (C.length) { coter(2, 0, 2, nb(C.length, 'freinage') + ' appuyé dans un virage'); conseil(5, 'Freiner avant le virage', "Un freinage appuyé dans la courbe peut faire perdre l'adhérence. Freine tant que la voiture va encore tout droit."); }
  if (T.length >= 2) conseil(5 + Math.min(3, T.length), 'Freiner plus tôt', "Tu gardes l'essentiel de l'effort pour la fin. Lève le pied dès que tu vois l'obstacle, puis appuie progressivement.");
  else if (insister(durs)) conseil(B.length ? 6 : 4, 'Freiner plus doucement', "Relâche d'abord l'accélérateur, laisse le moteur ralentir la voiture, puis appuie progressivement sur le frein.");
  const L = freinages.filter(f => f.leve != null), leve = L.filter(f => f.leve).length;
  if (L.length >= 5 && leve / L.length < .5) conseil(3, 'Lever le pied avant de freiner', `Tu l'as fait pour ${leve} freinages sur ${L.length}. Cela prévient aussi la voiture qui te suit.`);
  if (accel >= 3) { coter(1, 3, 2, nb(accel, 'accélération') + ' forte' + (accel > 1 ? 's' : '')); conseil(2, 'Accélérer plus en douceur', "La conduite écologique fait partie de la cotation : monte tranquillement en vitesse et change de rapport tôt."); }
  return { cotes, raisons, conseils: conseils.sort((a, b) => b.poids - a.poids).slice(0, 3).map(({ t, d }) => ({ t, d })) };
}
// Règle wallonne : un seul élément « non acquis » suffit pour être ajourné
function verdict(cotes) {
  const v = Object.values(cotes).filter(Boolean), n = c => v.filter(x => x === c).length;
  return { cotes: v.length, total: RUBRIQUES.length * ASPECTS.length, bon: n(1), ameliorer: n(2), non: n(3) };
}
const api = { RUBRIQUES, ASPECTS, COTES, AVANT, Observateur, evaluer, verdict };
if (typeof module !== 'undefined') module.exports = api; else racine.Examen = api;
})(typeof self !== 'undefined' ? self : this);
