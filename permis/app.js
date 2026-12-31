'use strict';
{
const $ = id => document.getElementById(id), { Graphe, Examinateur, Simulateur, CIRCUITS, CENTRE_EXAMEN, TRAJETS, TUBIZE } = Moteur;
const G = new Graphe(RESEAU);
const lire = (k, d) => { try { return JSON.parse(localStorage.getItem('permis.' + k)) ?? d; } catch { return d; } };
const ecrire = (k, v) => { try { localStorage.setItem('permis.' + k, JSON.stringify(v)); } catch {} };

/* ---------- Accueil ---------- */
const joli = s => s.replace('Rue Émile Heuchon', "Rue É. Heuchon (pont l'Incluse)");
const PARCOURS = [
  ...CIRCUITS.map((c, i) => ({ v: String(i + 1), t: String(i + 1), nom: 'Circuit ' + (i + 1), s: c.map(e => joli(e.join(' / '))).join(', puis ') + '.' })),
  { v: 'hasard', t: 'Au hasard', nom: 'Circuit au hasard', s: "Un des 8 circuits, tiré au sort comme à l'examen." },
  { v: 'libre', t: 'Balade libre', nom: 'Balade libre', s: 'Des rues au hasard, pendant la durée choisie.' },
  { v: 'tubize', t: 'De Tubize à Braine-le-Comte', nom: 'De Tubize à Braine-le-Comte', s: "Départ de Tubize, arrivée au centre d'examen. Les 6 villages : Hennuyères, Virginal, Ronquières, Arquennes, Feluy et Henripont. Si tu démarres ailleurs, l'app te guide d'abord vers Tubize." },
];
const reg = { parcours: 'hasard', parCentre: false, itineraire: 'villages', depart: 'tubize', rayon: '5000', duree: '30', pieges: '0.5', alerteVitesse: true, bipVitesse: true, montrerLimite: false, montrerFleches: false, montrerConsignes: false, micro: false, camera: false, voix: 'claire', theme: 'auto', couleur: 'orange', tomtomAuto: true, objectif: 'auto', definition: 'auto', ...lire('reglages', {}) };
if (!lire('limiteEnOption', false)) { reg.montrerLimite = false; ecrire('limiteEnOption', true); } // depuis la version 22, la limite n'est affichée que si on le demande
$('parcours').innerHTML = PARCOURS.map(p => `<label${p.t.length > 20 ? ' class="mot long"' : p.t.length > 1 ? ' class="mot"' : ''}><input type="radio" name="parcours" id="p-${p.v}" value="${p.v}" aria-label="${p.nom}"><span>${p.t}</span></label>`).join('');
($('p-' + reg.parcours) || $('p-hasard')).checked = true;
for (const k of ['itineraire', 'depart', 'rayon', 'duree', 'pieges']) $(k).value = reg[k];
for (const k of ['parCentre', 'bipVitesse', 'alerteVitesse', 'montrerLimite', 'montrerConsignes', 'montrerFleches', 'micro', 'camera', 'tomtomAuto']) $(k).checked = reg[k];
const majReglages = () => {
  reg.parcours = document.querySelector('[name=parcours]:checked').value;
  for (const k of ['itineraire', 'depart', 'rayon', 'duree', 'pieges']) reg[k] = $(k).value;
  for (const k of ['parCentre', 'bipVitesse', 'alerteVitesse', 'montrerLimite', 'montrerConsignes', 'montrerFleches', 'micro', 'camera', 'tomtomAuto']) reg[k] = $(k).checked;
  $('libre').hidden = reg.parcours !== 'libre'; $('tubize').hidden = reg.parcours !== 'tubize'; $('blocDomicile').hidden = reg.depart !== 'domicile'; $('blocCentre').hidden = ['libre', 'tubize'].includes(reg.parcours); $('detail').textContent = PARCOURS.find(p => p.v === reg.parcours).s; ecrire('reglages', reg);
};
$('accueil').addEventListener('change', majReglages); majReglages();
$('bipVitesse').addEventListener('change', e => { if (e.target.checked) bouche.bip(); });
const montrer = id => { for (const m of ['accueil', 'rues', 'calibrage', 'conduite', 'bilan']) $(m).hidden = m !== id; scrollTo(0, 0); };
const erreur = t => { $('erreur').textContent = t; $('erreur').hidden = !t; if (t) $('erreur').scrollIntoView({ block: 'center' }); };
const hist = () => { const H = lire('trajets', []); $('historique').hidden = !H.length; $('historique').querySelector('ul').replaceChildren(...H.slice(0, 10).map(h => { const li = el('li'), R = h.id && lire('rapports', []).find(r => r.id === h.id), c = R ? el('button', h.titre) : li; if (R) { c.onclick = () => montrerBilan(R, true); li.append(c); } else li.textContent = h.titre; c.append(el('small', h.detail)); return li; })); };
hist();
if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) $('installer').hidden = true;

/* ---------- Thème ---------- */
const COULEURS = { orange: ['Orange', '#ee4c25', '#e2451f', '#c93812', '#ff8a68'], bleu: ['Bleu', '#1f5fe0', '#2b66e2', '#1d55c9', '#8ab0ff'], vert: ['Vert', '#12804a', '#14844d', '#0f6e40', '#5fd39a'], violet: ['Violet', '#7a3ff2', '#7a45ea', '#6a30dc', '#b79bff'], rose: ['Rose', '#d42a78', '#cf2a75', '#b81f66', '#ff8fbd'], ardoise: ['Ardoise', '#3c4654', '#526078', '#3c4654', '#b4c2d9'] };
const estSombre = () => reg.theme === 'sombre' || reg.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches;
const teinte = () => COULEURS[reg.couleur][estSombre() ? 4 : 1]; // trait sur les plans
function theme() {
  if (!COULEURS[reg.couleur]) reg.couleur = 'orange'; if (!['auto', 'clair', 'sombre'].includes(reg.theme)) reg.theme = 'auto';
  const [, a, b, c, d] = COULEURS[reg.couleur], css = `color-scheme:${{ auto: 'light dark', clair: 'light', sombre: 'dark' }[reg.theme]};--accent:light-dark(${a},${b});--lien:light-dark(${c},${d})`;
  document.documentElement.style.cssText = css; ecrire('style', css); document.querySelector('meta[name=theme-color]').content = estSombre() ? b : a;
  document.querySelectorAll('#theme button').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === reg.theme)); document.querySelectorAll('#couleurs button').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === reg.couleur));
}
const pastille = (v, t, f) => { const b = el('button', t); b.type = 'button'; b.dataset.v = v; b.onclick = () => { f(v); ecrire('reglages', reg); theme(); }; return b; };
$('theme').append(...[['auto', 'Auto'], ['clair', 'Clair'], ['sombre', 'Sombre']].map(([v, t]) => pastille(v, t, x => { reg.theme = x; })));
$('couleurs').append(...Object.entries(COULEURS).map(([v, C]) => { const b = pastille(v, '', x => { reg.couleur = x; }); b.setAttribute('aria-label', C[0]); b.title = C[0]; b.style.background = C[1]; return b; }));
theme(); matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', theme);

/* ---------- Voix du conducteur ---------- */
let voixPrete = false;
const etatVoix = t => { $('etatVoix').textContent = t; $('etatVoix').hidden = !t; };
Micro.installe().then(x => { voixPrete = x; if (reg.micro && !x) { reg.micro = false; $('micro').checked = false; ecrire('reglages', reg); } }).catch(() => {});
$('micro').addEventListener('change', async () => {
  if (!$('micro').checked || voixPrete) { etatVoix(''); return; }
  const m = $('micro'); m.disabled = true;
  try { await Micro.telecharger(p => etatVoix(`Téléchargement : ${Math.round(p * 100)} %. Garde l'app ouverte.`)); voixPrete = true; etatVoix('Prêt. Fonctionne sans connexion.'); }
  catch { m.checked = false; majReglages(); etatVoix("Le téléchargement n'a pas abouti. Vérifie la connexion et la place libre, puis réessaie."); }
  m.disabled = false;
});

/* ---------- TomTom ---------- */
const mois = () => new Date().toISOString().slice(0, 7);
const compteur = { lire: () => { const c = lire('tomtom', {}); return c.m === mois() ? c.n : 0; }, plus() { ecrire('tomtom', { m: mois(), n: this.lire() + 1 }); } };
const CLE_INTEGREE = 'sLWNOblXa1zTrrlIhRcjU9HbskuGjCBL'; // clé gratuite de Tony, rendue publique à sa demande
const cleSaisie = () => { const c = lire('cle', ''); return typeof c === 'string' ? c : ''; }, cle = () => cleSaisie() || CLE_INTEGREE;
$('cleTomtom').value = cleSaisie();
$('cleTomtom').addEventListener('change', () => { ecrire('cle', $('cleTomtom').value.trim()); $('etatCle').textContent = ''; });
$('verifCle').onclick = async () => {
  const k = $('cleTomtom').value.trim(), e = $('etatCle'); ecrire('cle', k);
  e.textContent = 'Vérification…'; $('verifCle').disabled = true;
  try {
    // quelques rues de Braine-le-Comte dont la carte ne connaît pas la limite, plus des rues connues pour comparer
    const [cx, cy] = RESEAU.centre, T = new LimitesTomTom(G, cle(), { compteur }), prends = f => G.t.map((t, i) => [t, i]).filter(([t]) => !t.genre && !t.rond && t.coeur[0] && t.len > 90 && Math.hypot(t.p[0][0] - cx, t.p[0][1] - cy) < 1800 && f(t)).filter((_, i, a) => i % Math.ceil(a.length / 6) === 0).map(([, i]) => 2 * i);
    const souffler = () => new Promise(r => setTimeout(r, 250)); // TomTom limite à 5 demandes par seconde
    let lues = 0, n = 0, pareil = 0, m = 0;
    for (const d of prends(t => !t.vmax)) { await souffler(); const v = (await T.interroger([d])).get(d); n++; if (v) lues++; }
    for (const d of prends(t => t.vmax)) { await souffler(); const v = (await T.interroger([d])).get(d); if (v) { m++; if (v === G.e(d).vmax) pareil++; } }
    e.textContent = `Clé valide. TomTom connaît la limite de ${lues} rues testées sur ${n} que la carte ignorait` + (m ? `, et donne la même valeur que la carte pour ${pareil} rues sur ${m}.` : '.');
  } catch (x) { e.textContent = x.code === 401 || x.code === 403 ? "Clé refusée par TomTom. Vérifie que tu l'as copiée en entier." : x.code === 429 ? 'Trop de demandes à la suite, réessaie dans une minute.' : 'TomTom ne répond pas' + (x.code ? ` (erreur ${x.code})` : ', vérifie ta connexion') + '.'; }
  $('verifCle').disabled = false;
};

/* ---------- Restrictions des rues ---------- */
const limitesTT = new Map(); // limites TomTom, gardées seulement tant que l'app est ouverte
const FILTRES = [['tout', 'Toutes', () => true], ['sens', 'Sens unique', f => f.regles.some(r => r.g === 'sens')], ['lent', '30 ou moins', f => f.vitesses[0] <= 30], ['vite', '70 et plus', f => f.vitesses.at(-1) >= 70],
  ['virage', 'Virage interdit', f => f.regles.some(r => r.g === 'virage')], ['acces', 'Accès limité', f => f.regles.some(r => r.g === 'acces')], ['gabarit', 'Poids ou gabarit', f => f.regles.some(r => r.g === 'gabarit')], ['signal', 'Stop, cédez ou feux', f => f.regles.some(r => r.g === 'signal' && r.t !== 'Rond-point')], ['inconnu', 'Limite inconnue', f => f.inconnu > .02]];
let RU = { fiches: [], filtre: 'tout', max: 60, balaye: null };
/* ---------- Domicile : gardé seulement sur le téléphone ---------- */
const domicile = () => { const d = lire('domicile', null); return d && isFinite(d.x) && isFinite(d.y) ? d : null; };
function majDomicile(t = '') {
  const d = domicile(); $('saisieDomicile').hidden = !!d; $('oublier').hidden = !d; $('trouvees').replaceChildren(); $('etatDomicile').textContent = t || (d ? `Départ enregistré : ${d.nom}` : 'Écris ton adresse une fois, ou enregistre ta position quand tu es chez toi.');
}
const retenirDomicile = d => { ecrire('domicile', d); $('adresse').value = ''; majDomicile(); };
$('trouver').onclick = () => {
  const t = $('adresse').value.trim(), L = t ? Rues.chercher(G, t) : []; $('trouvees').replaceChildren(); if (!t) return majDomicile('Écris d\'abord le nom de ta rue.');
  const fixer = l => retenirDomicile({ nom: `${l.nom}, ${l.lieu}`, x: l.x, y: l.y }); if (L.length === 1) return fixer(L[0]);
  if (!L.length) return majDomicile("Rue introuvable sur la carte. Vérifie l'orthographe, ou touche « Je suis chez moi » quand tu y es.");
  majDomicile('Plusieurs rues portent ce nom. Laquelle\u00a0?'); $('trouvees').replaceChildren(...L.slice(0, 6).map(l => { const b = el('button', l.lieu); b.type = 'button'; b.onclick = () => fixer(l); return b; }));
};
$('adresse').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('trouver').click(); } };
$('ici').onclick = () => {
  if (!navigator.geolocation) return majDomicile("Ce navigateur ne donne pas accès au GPS."); majDomicile('Recherche de ta position…'); $('ici').disabled = true;
  navigator.geolocation.getCurrentPosition(p => { $('ici').disabled = false; const [x, y] = G.xy(p.coords.latitude, p.coords.longitude); if (p.coords.accuracy > 150) return majDomicile('Position trop imprécise, réessaie près d\'une fenêtre.'); if (!G.proches(x, y, 400).length) return majDomicile("Tu es en dehors de la carte de l'application."); retenirDomicile({ nom: 'ta position enregistrée', x: Math.round(x), y: Math.round(y) }); },
    () => { $('ici').disabled = false; majDomicile("Position indisponible. Autorise la localisation, ou écris ton adresse."); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
};
majDomicile();
$('oublier').onclick = () => { try { localStorage.removeItem('permis.domicile'); } catch {} majDomicile(); $('adresse').focus(); };
const plat = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const nombre = (n, m) => `${n} ${m}${n > 1 ? 's' : ''}`;
function releverRues() { RU.fiches = Rues.relever(G, +$('zoneRues').value, d => limitesTT.get(d) || 0); RU.max = 60; listerRues(); }
function listerRues() {
  const q = plat($('cherche').value.trim()), T = RU.fiches.filter(f => !q || plat(f.nom + ' ' + f.lieu).includes(q)), f = FILTRES.find(x => x[0] === RU.filtre)[2], L = T.filter(f);
  $('filtres').replaceChildren(...FILTRES.map(([k, t, g]) => { const b = document.createElement('button'); b.textContent = `${t} ${T.filter(g).length}`; b.setAttribute('aria-pressed', k === RU.filtre); b.onclick = () => { RU.filtre = k; RU.max = 60; listerRues(); }; return b; }));
  const inc = RU.fiches.filter(f => f.inconnu > .02).length;
  $('bilanRues').textContent = `${nombre(RU.fiches.length, 'rue')} dans la zone, dont ${RU.fiches.filter(f => f.regles.some(r => r.g === 'sens')).length} à sens unique, au moins en partie.`;
  if (!RU.balaye) { $('etatBalayage').textContent = !inc ? 'Toutes les limites de vitesse de cette zone sont connues.' : cle() ? `La limite de vitesse manque sur ${nombre(inc, 'rue')}, en tout ou en partie. TomTom peut en trouver une bonne part, sans que tu roules.` : `La limite de vitesse manque sur ${nombre(inc, 'rue')}, en tout ou en partie. Ajoute ta clé TomTom à l'accueil pour les chercher.`; $('balayer').hidden = !inc || !cle(); }
  if (!RU.balaye && inc && !manquants(RU.fiches).length) { $('etatBalayage').textContent = `Recherche faite. TomTom ne connaît pas non plus la limite de ${nombre(inc, 'rue')}, en tout ou en partie.`; $('balayer').hidden = true; }
  $('listeRues').replaceChildren(...L.slice(0, RU.max).map(ligneRue)); $('plusRues').hidden = L.length <= RU.max;
  if (!L.length) { const li = document.createElement('li'); li.style.padding = '16px'; li.textContent = 'Aucune rue ne correspond.'; $('listeRues').append(li); }
}
function el(t, x, c) { const e = document.createElement(t); if (x != null) e.textContent = x; if (c) e.className = c; return e; }
function ligneRue(f) {
  const li = el('li'), d = el('details'), s = el('summary'), a = el('span', f.nom), v = el('span', null, 'v');
  a.append(el('small', [f.lieu, ...f.regles.map(r => r.t)].join(' · ')));
  for (const x of f.vitesses) v.append(el('b', x)); if (f.inconnu > .02) v.append(el('b', '?', 'q')); s.append(a, v); d.append(s); li.append(d);
  d.ontoggle = () => {
    if (!d.open || d.children.length > 1) return; const b = el('div', null, 'd'), c = el('canvas'), u = el('ul'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Plan de ' + f.nom); b.append(c, u); d.append(b);
    const V = f.vitesses.length ? 'Vitesse : ' + f.vitesses.map(x => x + ' km/h').join(', ') + (f.vitesses.length > 1 ? ' selon la partie de la rue' : '') + (f.inconnu > .02 ? ', inconnue sur le reste' : '') + (f.tomtom ? ' (en partie selon TomTom)' : '') : 'Vitesse : limite inconnue';
    u.append(el('li', V), ...(f.regles.length ? f.regles.map(r => el('li', r.t)) : [el('li', 'Aucune autre restriction connue')])); planRue(c, f);
  };
  return li;
}
// Plan de la rue avec les flèches des sens uniques
function planRue(c, f) {
  const k = devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight, x = c.getContext('2d'); c.width = W * k; c.height = H * k; x.scale(k, k);
  const P = f.G.flatMap(i => G.t[i].p), xs = P.map(p => p[0]), ys = P.map(p => p[1]), a = Math.min(...xs), b = Math.max(...xs), m = Math.min(...ys), n = Math.max(...ys), e = Math.min((W - 50) / Math.max(150, b - a), (H - 50) / Math.max(120, n - m));
  const X = p => W / 2 + (p[0] - (a + b) / 2) * e, Y = p => H / 2 - (p[1] - (m + n) / 2) * e, S = new Set(f.G), sombre = estSombre(), trace = i => G.t[i].p.forEach((p, j) => j ? x.lineTo(X(p), Y(p)) : x.moveTo(X(p), Y(p)));
  x.lineCap = x.lineJoin = 'round'; x.lineWidth = Math.min(7, Math.max(2, 7 * e)); x.strokeStyle = sombre ? '#55555c' : '#c9c9d1'; x.beginPath(); G.t.forEach((t, i) => { if (!S.has(i) && Math.abs(X(t.p[0]) - W / 2) < W && Math.abs(Y(t.p[0]) - H / 2) < H * 1.5) trace(i); }); x.stroke();
  x.lineWidth = 7; x.strokeStyle = teinte(); x.beginPath(); f.G.forEach(trace); x.stroke();
  for (const i of f.G) { const t = G.t[i]; if (t.legal[0] === t.legal[1] || t.len * e < 16) continue; const d = 2 * i + (t.legal[0] ? 0 : 1), q = G.point(d, t.len / 2), w = G.cap(d, t.len * .4, t.len * .6) / 180 * Math.PI; x.save(); x.translate(X(q), Y(q)); x.rotate(w); x.beginPath(); x.moveTo(0, -10); x.lineTo(8, 7); x.lineTo(0, 3); x.lineTo(-8, 7); x.closePath(); x.fillStyle = sombre ? '#fff' : '#17171a'; x.fill(); x.lineWidth = 2; x.strokeStyle = sombre ? '#17171a' : '#fff'; x.stroke(); x.restore(); }
}
$('ouvrirRues').onclick = () => { montrer('rues'); if (RU.balaye) RU.balaye.suite = true; ouvrirZone(); };
$('fermerRues').onclick = () => montrer('accueil');
$('zoneRues').onchange = () => { if (RU.balaye) RU.balaye.stop = RU.balaye.suite = true; ouvrirZone(); }; $('cherche').oninput = () => { RU.max = 60; listerRues(); }; $('plusRues').onclick = () => { RU.max += 100; listerRues(); };
$('balayer').onclick = () => { if (RU.balaye) RU.balaye.stop = true; else chercherLimites(); };
// Recherche automatique : 90 demandes par jour et 1 800 par mois au plus, le reste est gardé pour la conduite
const jour = () => new Date().toISOString().slice(0, 10);
const autoFait = () => { const c = lire('tomtomJour', {}); return c.j === jour() ? c.n : 0; };
function autoPermis(I) { const n = Math.ceil(I.length / 15); return reg.tomtomAuto && n > 0 && navigator.onLine !== false && autoFait() + n <= 90 && compteur.lire() + n <= 1800; }
const manquants = F => [...new Set(F.flatMap(f => f.G))].filter(i => !G.t[i].vmax && !limitesTT.has(2 * i));
async function chercherLimites(auto = false, F = RU.fiches) {
  const I = manquants(F); if (RU.balaye || auto && !autoPermis(I)) return;
  const moi = RU.balaye = { stop: false, manuel: !auto }, e = $('etatBalayage'), cpt = auto ? { lire: compteur.lire, plus() { compteur.plus(); ecrire('tomtomJour', { j: jour(), n: autoFait() + 1 }); } } : compteur, T = new LimitesTomTom(G, cle(), { compteur: cpt, connues: limitesTT });
  $('balayer').hidden = false; $('balayer').textContent = 'Arrêter'; $('avance').hidden = false; $('avance').value = 0; if (!auto) veille(); let pb = '';
  try { await T.parcourir(I, (n, t) => { $('avance').value = t ? n / t : 1; e.textContent = `${auto ? 'Recherche automatique' : 'Parcours virtuel'} : ${n} tronçons de rue sur ${t}`; }, () => !moi.stop); }
  catch (x) { pb = x.code === 'quota' ? ' Quota gratuit du mois atteint.' : x.code === 401 || x.code === 403 ? ' TomTom refuse la clé.' : x.code === 429 ? ' TomTom demande une pause, réessaie dans une minute.' : ' Interrompu' + (x.code ? ` (erreur ${x.code}).` : ', vérifie ta connexion.'); }
  RU.balaye = null; $('avance').hidden = true; $('balayer').textContent = 'Chercher avec TomTom'; if (!auto && $('conduite').hidden) try { verrou?.release(); } catch {}
  if ($('rues').hidden) return;
  if (moi.suite) return ouvrirZone(); // la zone a changé pendant la recherche
  const max = RU.max; releverRues(); RU.max = max; listerRues(); const ap = RU.fiches.filter(f => f.inconnu > .02).length;
  e.textContent = `${moi.stop ? 'Recherche arrêtée' : pb ? 'Recherche incomplète' : 'Recherche terminée'} : ${ap ? `il reste ${nombre(ap, 'rue')} sans limite complète` : 'toutes les limites sont connues'}.${pb}`; $('balayer').hidden = !manquants(RU.fiches).length;
}
function ouvrirZone() { releverRues(); if (!RU.balaye) chercherLimites(true); }
// Au lancement : la ville de Braine-le-Comte, une fois l'app affichée
setTimeout(() => { if (!document.hidden && !RU.balaye) chercherLimites(true, Rues.relever(G, 2500, d => limitesTT.get(d) || 0)); }, 3000);

/* ---------- Voix ---------- */
const bouche = new Voix.Parole(); let dernier = '';
const parler = (t, urgent) => bouche.dire(t, urgent);
if (!Voix.VOIX.some(v => v[0] === reg.voix)) reg.voix = 'claire';
bouche.choisir(reg.voix);
$('voix').append(...Voix.VOIX.map(([k, t]) => {
  const b = el('button', t); b.type = 'button'; b.setAttribute('aria-pressed', reg.voix === k);
  b.onclick = async () => {
    bouche.taire(); bouche.debloquer(); $('voix').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); reg.voix = k; ecrire('reglages', reg);
    const ok = await bouche.choisir(k); if (reg.voix !== k) return; $('etatParole').textContent = ok ? '' : "Cette voix n'a pas pu être chargée. Vérifie ta connexion."; if (ok) parler('Au rond-point, prenez la deuxième sortie.', true);
  };
  return b;
}));

/* ---------- Flèches ---------- */
const FL = {
  D: '<path d="M62 180V104q0-34 34-34h60M122 30l42 40-42 40"/>',
  G: '<path d="M138 180V104q0-34-34-34H44M78 30L36 70l42 40"/>',
  T: '<path d="M100 182V34M56 74l44-44 44 44"/>',
  U: '<path d="M54 180V86q0-46 44-46t44 46v68M106 122l36 36 36-36"/>',
  X: '<circle cx="100" cy="100" r="80"/><path d="M58 100h84"/>',
};
const rond = n => `<circle cx="100" cy="88" r="66"/><path d="M100 154v32"/><text x="100" y="110" font-size="62" font-weight="800" text-anchor="middle">${n}</text>`;

/* ---------- Trajet ---------- */
let S = null;
const carte = new Carte($('carteGps'), G, () => estSombre() ? { fond: '#1b1d22', bord: '#101115', rue: '#4a4e58', petite: '#33363d', texte: '#e8e9ee', voiture: teinte(), halo: '#ffffffd9' } : { fond: '#e9ebe6', bord: '#c9ccc6', rue: '#ffffff', petite: '#f6f6f2', texte: '#3a3c42', voiture: teinte(), halo: '#ffffffe6' });
// Seconde page du trajet : la carte, ouverte et fermée avec le même bouton
$('voirCarte').onclick = () => { const o = $('conduite').classList.toggle('aveccarte'); $('voirCarte').textContent = o ? 'Masquer la carte' : 'Afficher la carte'; if (o) carte.demarrer(); else carte.arreter(); scrollTo(0, 0); };
async function demarrer(simu, flux) {
  erreur(''); majReglages(); bouche.debloquer(); if (reg.bipVitesse) bouche.bip(true);
  if (!simu && !navigator.geolocation) return flux?.getTracks().forEach(t => t.stop()), montrer('accueil'), erreur("Ce navigateur ne donne pas accès au GPS. Ouvre l'application dans Safari.");
  const tz = reg.parcours !== 'tubize' ? '' : TRAJETS[reg.itineraire] ? reg.itineraire : 'villages', libre = reg.parcours === 'libre', c = libre || tz ? 0 : reg.parcours === 'hasard' ? 1 + Math.floor(Math.random() * 8) : +reg.parcours;
  const dom = tz && reg.depart === 'domicile' ? domicile() : null; if (tz && reg.depart === 'domicile' && !dom) { flux?.getTracks().forEach(t => t.stop()); montrer('accueil'); majDomicile('Enregistre d\'abord ton adresse.'); $('adresse').focus(); return; }
  S = { simu, c, tz, dom, chezMoi: domicile(), nom: dom ? 'De mon domicile à Braine-le-Comte' : tz ? 'De Tubize à Braine-le-Comte' : c ? 'Circuit ' + c : 'Balade libre', hasard: reg.parcours === 'hasard', faits: [], t0: null, derniereVit: 0, exces: null, couleurs: [], limCam: null, votes: [], positions: 0, feuxVus: 0 };
  S.obs = new Examen.Observateur(G, f => { if (S) S.faits.push(f); }, { appris: lire('stops', []).filter(q => q.n >= 2).map(q => [q.x, q.y]), apprendre: retenirStop });
  S.ex = new Examinateur(G, { circuit: c, trajet: tz, domicile: dom && { x: dom.x, y: dom.y }, centre: reg.parCentre, rayon: +reg.rayon, duree: +reg.duree, pieges: +reg.pieges }, evenement);
  if (!simu && reg.micro && voixPrete) { const moi = S; S.micro = new Micro.Ecoute({ quand: () => { if (S === moi) refuser(); }, redire: () => { if (S === moi && !S.ex.fini) repeter(); }, parle: () => bouche.parle, etat: e => { if (S === moi) etatMicro(e); } }); S.micro.ouvrir(); }
  else etatMicro('');
  if (cle()) S.tomtom = new LimitesTomTom(G, cle(), { compteur, connues: limitesTT, etat: x => { if (S) S.etatTT = x; } });
  if (!simu) { // détecteur de mouvement : l'iPhone demande l'autorisation au moment du toucher
    S.frein = new Freinage(f => { if (f.niveau !== 'doux' && S && !S.ex.fini) { const t = f.niveau === 'brusque' ? 'Freinage brusque' : 'Freinage un peu fort'; $('info').textContent = t; setTimeout(() => { if ($('info').textContent === t) $('info').textContent = ''; }, 5000); } });
    const D = window.DeviceMotionEvent; S.ecoute = e => { if (!S?.frein) return; const t = performance.now(); S.frein.mouvement(e.acceleration, e.accelerationIncludingGravity, S.temps ? t + S.temps : 0); S.vit.mouvement(S.frein.avance, t); };
    S.vit = new Vitesse(); S.affVit = setInterval(() => { if (!S?.vit || !S.positions) return; const k = S.vit.kmh(performance.now()); $('vit').firstElementChild.textContent = k; bipVitesse(k); }, 200);
    if (D) (D.requestPermission ? D.requestPermission() : Promise.resolve('granted')).then(x => { if (x === 'granted' && S?.ecoute) addEventListener('devicemotion', S.ecoute); }).catch(() => {});
  }
  montrer('conduite'); $('conduite').className = ''; carte.but = null; $('voirCarte').textContent = 'Afficher la carte'; dernier = ''; afficher(null, simu ? "Trajet d'essai" : 'Recherche du GPS…', ''); $('cam').hidden = true; majBande(0); $('etapes').textContent = ''; $('chrono').textContent = '';
  parler("Je vous donnerai les directions. Sans indication, continuez tout droit.", true);
  veille();
  if (simu) {
    const [x, y] = dom ? [dom.x, dom.y] : tz ? [TUBIZE.x, TUBIZE.y] : c ? CENTRE_EXAMEN : RESEAU.centre; S.sim = new Simulateur(G, { x, y });
    S.minuterie = setInterval(() => { if (!S || S.ex.fini || bouche.parle && S.attendVoix > Date.now()) return; recevoir(S.sim.avancer(1)); }, 300);
  } else {
    S.garde = navigator.geolocation.watchPosition(p => recevoir({ lat: p.coords.latitude, lon: p.coords.longitude, precision: p.coords.accuracy, vitesse: p.coords.speed, cap: p.coords.heading, t: p.timestamp || Date.now() }),
      e => { if (e.code === 1) { arreter(); montrer('accueil'); erreur("L'accès à la position est refusé. Autorise-le dans Réglages, Confidentialité, Service de localisation, puis relance."); } else afficher(null, 'Signal GPS perdu', 'Continuez prudemment.'); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    if (flux) lancerCamera(flux);
  }
}
// Stops lus par la caméra : gardés sur le téléphone, utilisés même sans caméra dès qu'ils ont été vus lors de deux passages
function retenirStop([x, y]) {
  const L = lire('stops', []), q = L.find(q => Math.hypot(q.x - x, q.y - y) < 15); if (q) q.n++; else L.push({ x, y, n: 1 }); ecrire('stops', L.slice(-500));
}
function recevoir(p) {
  if (!S || S.ex.fini) return;
  if (S.t0 == null) S.t0 = p.t; S.t = p.t; S.positions++;
  if (p.precision > 80) { afficher(null, 'Signal GPS trop imprécis', 'Placez le téléphone près du pare-brise.'); return; }
  if (S.positions === 1 || $('phrase').textContent.startsWith('Signal') || $('phrase').textContent.startsWith('Recherche')) afficher(null, 'Avancez tout droit', '');
  const cur = S.ex.position(p); if (!S || S.ex.fini) return;
  if (cur) S.obs.position(cur, p, S.ex);
  if (S.frein) { S.temps = p.t - performance.now(); S.frein.vitesse(cur ? cur.vitesse : Math.max(0, p.vitesse || 0), p.t, p.precision, { rue: S.ex.rue, xy: S.ex.trace.at(-1), ctx: S.obs.devant(S.ex), courbe: S.obs.lateral >= 2 }); }
  if (cur && S.tomtom && S.ex.nbc >= 2 && !(S.chezMoi && Math.hypot(S.ex.trace.at(-1)[0] - S.chezMoi.x, S.ex.trace.at(-1)[1] - S.chezMoi.y) < 400)) S.tomtom.suivre(cur.d); // rien n'est demandé à TomTom près du domicile
  const v = cur ? cur.vitesse : Math.max(0, p.vitesse || 0); S.v = v; vitesse(v, p); S.vit?.gps(v, performance.now()); majBande(v);
  { if (cur) { const [x, y] = G.point(cur.d, cur.s); carte.placer(x, y, G.cap(cur.d, Math.max(0, cur.s - 4), cur.s + 8), v, S.simu ? 3.3 : 1); } else { const [x, y] = G.xy(p.lat, p.lon); carte.placer(x, y, p.cap, v); } }
  const m = Math.floor((p.t - S.t0) / 60000); $('chrono').textContent = m + ' min';
  $('etapes').textContent = S.tz ? S.ex.approche ? S.dom ? 'Vers ton domicile' : 'Vers Tubize' : 'Vers Braine-le-Comte' : S.ex.retour ? (S.c ? "Retour au centre d'examen" : 'Retour au départ') : S.ex.approche ? "Vers le centre d'examen" : S.c ? `Point ${S.ex.etape + 1} sur 3` : 'Balade libre';
  if (S.simu) $('info').textContent = S.ex.rue || '';
}
let enchaine = ['', '']; // [ordre, second virage annoncé avec lui]
function evenement(ev) {
  const el = $('conduite'), puis = ev.puis ? `Puis tout de suite ${ev.puis === 'D' ? 'à droite' : 'à gauche'}.` : '';
  if (ev.genre === 'ordre' || ev.genre === 'rappel') {
    if (ev.genre === 'ordre') { dernier = ev.texte; el.classList.remove('danger'); afficher(ev.fleche === 'R' ? rond(ev.n) : FL[ev.fleche], ev.texte + (puis && ' ' + puis), ''); enchaine = [ev.texte, puis]; el.classList.toggle('deux', !!puis && reg.montrerConsignes); }
    parler(ev.texte); if (puis) parler(puis); S.attendVoix = Date.now() + 6000; if (ev.genre === 'ordre') attendreRefus(true); // après chaque ordre, quel qu'il soit : ni le bouton ni le micro ne doivent trahir les pièges
  } else if (ev.genre === 'reponse') { dernier = ev.texte; afficher(null, ev.texte, ''); parler(ev.texte, true); }
  else if (ev.genre === 'approche' || ev.genre === 'centre') { if (!S.ex.ordre) { dernier = ev.texte; afficher(null, ev.texte, ''); } parler(ev.texte); }
  else if (ev.genre === 'demi') { dernier = ev.texte; afficher(FL.U, ev.texte, ''); parler(ev.texte); }
  else if (ev.genre === 'impasse') { dernier = ev.texte; afficher(null, ev.texte, ''); parler(ev.texte); }
  else if (ev.genre === 'danger') { el.classList.add('danger'); afficher(FL.X, ev.texte, ''); parler(ev.texte, true); setTimeout(() => el.classList.remove('danger'), 9000); }
  else if (ev.genre === 'resolu') { attendreRefus(false); if (ev.resultat !== 'tombe') { dernier = ''; afficher(null, 'Continuez', ''); } }
  else if (ev.genre === 'hors') { afficher(null, 'Route inconnue', "L'application couvre Braine-le-Comte, Tubize, Feluy, Arquennes et leurs environs."); parler('Vous êtes en dehors de la zone.'); }
  else if (ev.genre === 'dedans') afficher(null, 'Continuez', '');
  else if (ev.genre === 'feu') franchirFeu(ev);
  else if (ev.genre === 'fin') { parler(ev.texte); setTimeout(finir, 50); }
  if (S && S.sim) S.sim.recevoir(ev);
}
// « Je ne peux pas, c'est interdit » : dit au micro ou touché à l'écran
function refuser(touche) {
  if (!S || S.ex.fini || S.t == null) return; const vu = !!S.obs.sensLuT && S.t - S.obs.sensLuT < 15000, r = S.ex.justifier(S.t, vu);
  if (r && !r.juste && !r.insiste) S.faits.push({ g: 'refus', t: 'Ordre refusé, rue autorisée selon la carte', d: `${r.rue || 'Rue sans nom'}, à vérifier sur place`, xy: r.xy });
  if (!r && touche) { $('info').textContent = "Pas d'ordre à refuser pour l'instant"; clearTimeout(S.finInfo); const moi = S; S.finInfo = setTimeout(() => { if (S === moi && $('info').textContent.startsWith("Pas d'ordre")) $('info').textContent = ''; }, 4000); }
}
function etatMicro(e) { $('micEtat').textContent = e === 'ecoute' ? 'Je vous écoute' : e === 'charge' ? 'Le micro se prépare…' : e === 'bloque' ? 'Micro indisponible, utilisez le bouton' : ''; }
function attendreRefus(oui) { clearTimeout(S?.finEcoute); if (oui) S.micro?.ecouter(); else if (S) S.finEcoute = setTimeout(() => S?.micro?.arreter(), 8000); }
$('interdit').onclick = () => refuser(true); // toujours actif et identique : un bouton grisé dirait que la rue est permise
const SANS_VOIX = /^(Signal|Recherche|Route inconnue|Trajet d'essai|Attention)/; // états et dangers : toujours écrits
function afficher(fl, phrase, info) { if (!reg.montrerConsignes && !SANS_VOIX.test(phrase)) phrase = 'Écoutez la consigne'; // toujours le même texte : il ne trahit rien
  if (!reg.montrerFleches && fl !== FL.X) fl = null; $('fleche').innerHTML = fl || ''; $('fleche').style.display = fl ? '' : 'none'; $('phrase').textContent = phrase; $('info').textContent = info; }

/* ---------- Vitesse ---------- */
function limite() {
  const carte = S.ex.limite, rue = S.ex.rue, k = S.limCam;
  if (k && (k.rue !== rue || S.ex.stats.distance - k.dist > 1200)) S.limCam = null;
  return S.limCam ? { v: S.limCam.v, source: 'un panneau lu par la caméra' } : carte ? { v: carte, source: 'la carte' } : { v: S.tomtom && S.ex.cur ? S.tomtom.limite(S.ex.cur.d) : 0, source: 'TomTom' };
}
function vitesse(v, p) {
  const kmh = v * 3.6, l = limite(), trop = l.v && kmh > l.v + 5 && S.ex.cur && S.ex.nbc >= 3 && S.t - (S.ex.depuis || 0) > 3000;
  $('conduite').classList.toggle('vite', !!trop && reg.montrerLimite); // limite masquée : le rouge immédiat la ferait deviner
  if (trop) {
    if (!S.exces) S.exces = { t: S.t, max: 0, lim: l.v, source: l.source, rue: S.ex.rue, xy: S.ex.trace.at(-1), dit: false };
    S.exces.max = Math.max(S.exces.max, kmh);
    if (!S.exces.dit && S.t - S.exces.t >= 3000) { S.exces.dit = true; if (reg.alerteVitesse && S.t - S.derniereVit > 15000) { S.derniereVit = S.t; parler(reg.montrerLimite ? `Attention, ${l.v}.` : 'Attention à votre vitesse.'); } }
  } else if (S.exces) cloreExces();
}
// Un bruit dès que la vitesse affichée passe au-dessus de la limite, une fois par dépassement
function bipVitesse(k) {
  const l = S.ex.cur && S.ex.nbc >= 3 && !S.ex.fini ? limite().v : 0, t = performance.now(), b = S.bip ||= { l: 0, depuis: t, arme: true, sous: t };
  if (l !== b.l) { b.l = l; b.depuis = t; b.arme = true; } // la limite doit tenir 1,5 s : la carte hésite parfois à un carrefour
  if (!l || k <= l) { if (k <= l - 3 || t - b.sous > 3000) b.arme = true; return; }
  b.sous = t; if (b.arme && t - b.depuis > 1500) { b.arme = false; if (reg.bipVitesse) bouche.bip(); }
}
function cloreExces() { const e = S.exces; S.exces = null; if (e && S.t - e.t >= 3000) S.faits.push({ g: 'vitesse', t: `${Math.round(e.max)} km/h pour ${e.lim}`, d: `${e.rue || 'Rue sans nom'}, limite selon ${e.source}`, xy: e.xy, plus: e.max - e.lim, tt: e.source === 'TomTom' }); }
function majBande(v) { $('carteLim').hidden = !reg.montrerLimite; $('vit').firstElementChild.textContent = S?.vit?.G.length ? S.vit.kmh(performance.now()) : Math.round(v * 3.6); const l = S && S.ex.cur ? limite().v : 0; $('lim').firstElementChild.textContent = l || '?'; $('lim').classList.toggle('inconnue', !l); }

/* ---------- Caméra ---------- */
const COUL = { rouge: '#ff2a2a', orange: '#ffab1a', vert: '#21e08a' };
const vision = typeof MODELE === 'undefined' ? null : new Voir.Vision(MODELE);
const toile = document.createElement('canvas'), pinceau = toile.getContext('2d', { willReadFrequently: true });
// Objectifs arrière du téléphone. k : grossissement par rapport à l'objectif normal (3 est une moyenne pour les téléobjectifs)
const OBJECTIFS = { large: { nom: 'Grand angle', k: .5 }, normal: { nom: 'Normal', k: 1 }, tele: { nom: 'Télé', k: 3 } };
const DEFINITIONS = { standard: ['Standard', 1920], haute: ['Haute', 3840] };
const CAM = { type: 'normal', def: 'standard', ids: {}, defaut: {}, reel: {} }; // defaut : objectifs vus sombres ou flous pendant la comparaison ; reel : définition vraiment obtenue
// Les caméras « double » ou « triple » changent d'objectif toutes seules : on les laisse de côté
function genreObjectif(nom) {
  const n = plat(nom); if (/front|avant|facetime|user|desk|bureau/.test(n)) return null; if (/dual|triple|double/.test(n)) return 'multiple';
  return /ultra/.test(n) ? 'large' : /tele/.test(n) ? 'tele' : 'normal';
}
async function listerObjectifs() {
  const ids = {}; for (const d of await navigator.mediaDevices.enumerateDevices()) { if (d.kind !== 'videoinput' || !d.deviceId) continue; const g = genreObjectif(d.label); if (g && g !== 'multiple') ids[g] ||= d.deviceId; } CAM.ids = ids;
}
const ouvrirCamera = (id, def = 'standard') => { const l = DEFINITIONS[def][1]; return navigator.mediaDevices.getUserMedia({ audio: false, video: { ...(id ? { deviceId: { exact: id } } : { facingMode: { ideal: 'environment' } }), width: { ideal: l }, height: { ideal: l * 9 / 16 } } }); };
const focale = (long, type) => long / 1.27 * OBJECTIFS[type].k; // en pixels, champ horizontal d'environ 65° pour l'objectif normal
// Distance de lecture d'un panneau de 65 cm (28 pixels à l'analyse) et distance où il sort de l'image, à 4 m sur la droite
function portee(type, def, o) {
  const long = CAM.reel[type + def] || DEFINITIONS[def][1], W = o === 'paysage' ? long : long * 9 / 16, q = zone(W, o === 'paysage' ? long * 9 / 16 : long, type), f = focale(long, type);
  return { loin: .65 * f * Math.min(1, 1300 / (W * q.w)) / 28, pres: 4 * f / Math.max(1, (q.x + q.w - .5) * W) };
}
// Réglage conseillé : le plus loin possible, sans perdre le panneau trop tôt ; à moins de 10 % d'écart, le plus simple
function conseiller(o) {
  let m = null; const T = ['normal', 'large', 'tele'].filter(t => CAM.ids[t] || t === 'normal' && !Object.keys(CAM.ids).length), bons = T.filter(t => !CAM.defaut[t]);
  for (const type of bons.length ? bons : T) for (const def of ['standard', 'haute']) { const p = portee(type, def, o); if (p.pres <= 14 && (!m || p.loin > m.loin * 1.1)) m = { type, def, ...p }; }
  return m || { type: T[0] || 'normal', def: 'standard', ...portee(T[0] || 'normal', 'standard', o) };
}
// Zone analysée, en fractions de l'image : centre x, bas du cadre y, zoom. Un réglage par orientation du téléphone.
const ZONES = { paysage: { x: .56, y: .66, z: 1 }, portrait: { x: .5, y: .62, z: 1 } };
const sensImage = (W, H) => W > H ? 'paysage' : 'portrait';
const cleZone = (o, type = CAM.type) => 'camera.' + o + (type === 'normal' ? '' : '.' + type);
function zone(W, H, type) {
  const o = sensImage(W, H), c = { ...ZONES[o], ...lire(cleZone(o, type), {}) }, w = (o === 'paysage' ? .76 : 1) / c.z, h = (o === 'paysage' ? .6 : .4) / c.z;
  return { x: Math.max(0, Math.min(1 - w, c.x - w / 2)), y: Math.max(0, Math.min(1 - h, c.y - h)), w, h, o, c };
}
function analyserImage(vid) {
  const W = vid.videoWidth, H = vid.videoHeight, q = zone(W, H), e = Math.min(1, 1300 / (W * q.w));
  toile.width = Math.round(W * q.w * e); toile.height = Math.round(H * q.h * e); pinceau.drawImage(vid, W * q.x, H * q.y, W * q.w, H * q.h, 0, 0, toile.width, toile.height);
  const px = pinceau.getImageData(0, 0, toile.width, toile.height).data; return { px, L: toile.width, l: toile.height, q, r: vision.analyser(px, toile.width, toile.height) };
}
async function lancerCamera(flux) {
  const moi = S, vid = $('cam').querySelector('video'), pt = $('cam').querySelector('i');
  S.flux = flux; $('cam').hidden = false; vid.srcObject = flux;
  try { await vid.play(); if (!vision) throw 0; S.camera = true; } catch { if (S === moi) { $('cam').hidden = true; $('info').textContent = 'Caméra indisponible, le trajet continue sans elle.'; } return; }
  const boucle = () => {
    if (S !== moi || S.ex.fini) return; const t0 = performance.now();
    if (vid.videoWidth && !document.hidden) { const a = analyserImage(vid); voir(a.r, a.L, pt, a.q); }
    setTimeout(boucle, Math.max(120, 330 - (performance.now() - t0)));
  };
  boucle();
}

/* ---------- Calibrage ---------- */
let K = null;
async function calibrer() {
  erreur(''); majReglages(); let flux; $('demarrer').disabled = true;
  try { if (!vision) throw 0; flux = await ouvrirCamera(); } catch { reg.camera = false; $('camera').checked = false; ecrire('reglages', reg); erreur("La caméra n'est pas accessible. Autorise-la dans Réglages, Safari, Appareil photo, ou démarre sans elle."); return; } finally { $('demarrer').disabled = false; }
  const moi = K = { flux, vus: 0 }, vid = $('vue').querySelector('video'); CAM.type = 'normal'; CAM.def = 'standard'; CAM.defaut = {}; CAM.reel = {}; montrer('calibrage'); $('conseil').textContent = ''; vid.srcObject = flux; veille(); await vid.play().catch(() => {});
  await listerObjectifs().catch(() => {}); if (K !== moi) return; await reglerCamera(); if (K !== moi) return; placer();
  const boucle = () => {
    if (K !== moi) return;
    if (vid.videoWidth && !document.hidden) { const q = placer(), sens = q.o + q.c.z + CAM.type; controler(analyserImage(vid)); if (!moi.occupe && moi.sens !== sens) { moi.sens = sens; optionsCamera(); } }
    setTimeout(boucle, 300);
  };
  boucle();
}
// Applique l'objectif et la définition choisis, ou conseillés en mode automatique
async function reglerCamera() {
  const moi = K, vid = $('vue').querySelector('video'); if (!moi || moi.occupe) return; moi.occupe = true;
  for (let i = 0; i < 3; i++) { // on recommence si l'objectif refuse la définition demandée ou ne s'ouvre pas
    const o = sensImage(vid.videoWidth || innerWidth, vid.videoHeight || innerHeight), c = conseiller(o), type = CAM.ids[reg.objectif] && CAM.defaut[reg.objectif] !== 'indisponible' ? reg.objectif : c.type, def = reg.definition === 'auto' ? type === c.type ? c.def : portee(type, 'haute', o).loin > portee(type, 'standard', o).loin * 1.1 ? 'haute' : 'standard' : reg.definition;
    if (CAM.type === type && CAM.def === def && i) break; if (await basculer(type, def)) continue; if (K !== moi) return; CAM.defaut[type] = 'indisponible';
  }
  moi.occupe = false; if (K === moi) optionsCamera();
}
async function basculer(type, def) {
  const moi = K, vid = $('vue').querySelector('video'), id = CAM.ids[type], actuel = moi.flux.getVideoTracks()[0]; if (actuel?.readyState === 'live' && (!id || actuel.getSettings?.().deviceId === id) && CAM.def === def) { CAM.type = type; return true; }
  moi.flux.getTracks().forEach(t => t.stop()); let f, ok = true; // un seul objectif à la fois sur iPhone
  try { f = await ouvrirCamera(id, def); CAM.type = type; CAM.def = def; } catch { ok = false; try { f = await ouvrirCamera(); CAM.type = 'normal'; CAM.def = 'standard'; } catch { if (K === moi) { quitterCalibrage(false); montrer('accueil'); erreur("La caméra s'est arrêtée. Relance le trajet, ou coupe la caméra."); } return false; } }
  if (K !== moi) { f.getTracks().forEach(t => t.stop()); return false; } moi.flux = f; vid.srcObject = f; await vid.play().catch(() => {}); if (ok && vid.videoWidth) CAM.reel[type + def] = Math.max(vid.videoWidth, vid.videoHeight); return ok;
}
function optionsCamera() {
  const v = $('vue').querySelector('video'), o = sensImage(v.videoWidth || innerWidth, v.videoHeight || innerHeight), c = conseiller(o), T = ['large', 'normal', 'tele'].filter(t => CAM.ids[t]), m = x => Math.round(x), libre = !K?.occupe;
  const groupe = (id, L) => $(id).replaceChildren(...L.map(([t, on, bon, f]) => { const b = el('button', t); b.type = 'button'; b.disabled = !libre; b.setAttribute('aria-pressed', on); if (bon) b.append(el('small', 'Conseillé')); b.onclick = f; return b; }));
  const choix = (k, x) => () => { reg[k] = x; ecrire('reglages', reg); reglerCamera(); };
  $('blocObjectif').hidden = T.length < 2; groupe('objectif', T.map(t => [OBJECTIFS[t].nom, CAM.type === t, c.type === t, choix('objectif', t)]));
  groupe('definition', Object.entries(DEFINITIONS).map(([d, D]) => [D[0], CAM.def === d, c.type === CAM.type && c.def === d, choix('definition', d)]));
  const p = portee(CAM.type, CAM.def, o), ici = CAM.type === c.type && CAM.def === c.def, L = [];
  if (ici) L.push(`Ce réglage convient le mieux : un panneau devrait être lisible à environ ${m(p.loin)} m.`);
  else if (p.pres > 14) L.push(`Ce téléobjectif voit loin, mais il perd les panneaux de côté environ ${m(p.pres)} m avant toi. Mieux vaut : ${OBJECTIFS[c.type].nom.toLowerCase()}, définition ${DEFINITIONS[c.def][0].toLowerCase()}.`);
  else L.push(`Ici, un panneau devrait être lisible à environ ${m(p.loin)} m, contre ${m(c.loin)} m avec le réglage conseillé : ${OBJECTIFS[c.type].nom.toLowerCase()}, définition ${DEFINITIONS[c.def][0].toLowerCase()}.`);
  if (ici && CAM.ids.large && !CAM.defaut.large && c.type !== 'large') L.push(`En grand angle, ce serait environ ${m(portee('large', CAM.def, o).loin)} m.`);
  for (const t of T) if (CAM.defaut[t]) L.push(`${OBJECTIFS[t].nom} : ${CAM.defaut[t]}.`);
  if (T.length < 2) L.push("Ton téléphone ne propose qu'un objectif à l'app."); if (CAM.def === 'haute' && CAM.reel[CAM.type + 'haute'] <= 1920) L.push('Cet objectif ne donne pas la haute définition.'); else if (CAM.def === 'haute') L.push('La haute définition chauffe et vide plus vite la batterie.');
  $('conseil').textContent = L.join(' '); $('calConseil').hidden = ici; $('comparer').hidden = T.length < 2; $('comparer').disabled = $('calConseil').disabled = $('calOk').disabled = !libre;
}
$('calConseil').onclick = () => { reg.objectif = reg.definition = 'auto'; ecrire('reglages', reg); reglerCamera(); };
// Essaie chaque objectif quelques instants : la voiture ou le support peut en cacher un
$('comparer').onclick = async () => {
  const moi = K, vid = $('vue').querySelector('video'); if (!moi || moi.occupe) return; moi.occupe = true; CAM.defaut = {}; optionsCamera(); const D = {};
  for (const t of ['large', 'normal', 'tele']) {
    if (!CAM.ids[t]) continue; $('conseil').textContent = `Essai : ${OBJECTIFS[t].nom.toLowerCase()}…`; const ok = await basculer(t, 'standard'); if (K !== moi) return; if (!ok) { D[t] = 'indisponible'; continue; }
    let e = ''; for (let i = 0; i < 4; i++) { await new Promise(r => setTimeout(r, 450)); if (K !== moi) return; if (vid.videoWidth) { const a = analyserImage(vid), x = qualite(a.px, a.L, a.l); e = x.sombre ? 'image trop sombre' : x.eblouie ? 'image éblouie' : x.floue ? 'image floue' : ''; } } // la dernière mesure compte, le temps de faire le point
    if (e) D[t] = e;
  }
  CAM.defaut = D; reg.objectif = reg.definition = 'auto'; ecrire('reglages', reg); moi.occupe = false; await reglerCamera();
};
function placer() {
  const v = $('vue').querySelector('video'); if (!v.videoWidth) return; const q = zone(v.videoWidth, v.videoHeight), s = $('cadre').style;
  s.left = q.x * 100 + '%'; s.top = q.y * 100 + '%'; s.width = q.w * 100 + '%'; s.height = q.h * 100 + '%'; if (document.activeElement !== $('zoom')) $('zoom').value = q.c.z; return q;
}
function regler(f) {
  const v = $('vue').querySelector('video'); if (!v.videoWidth) return; const q = zone(v.videoWidth, v.videoHeight), c = f({ x: q.x + q.w / 2, y: q.y + q.h, z: q.c.z });
  ecrire(cleZone(q.o), c); placer();
}
function dire(nom, etat, texte) { const l = document.querySelector(`[data-c=${nom}]`); l.className = etat; if (l.textContent !== texte) l.textContent = texte; }
// Luminosité moyenne et netteté (écarts entre pixels voisins)
function qualite(px, L, l) {
  let m = 0, d = 0, n = 0, brule = 0;
  for (let y = 2; y < l - 2; y += 4) for (let x = 2; x < L - 2; x += 4) { const k = (y * L + x) * 4, g = px[k + 1]; m += g; if (g > 250) brule++; const e = 4 * g - px[k - 3] - px[k + 5] - px[k - L * 4 + 1] - px[k + L * 4 + 1]; d += e * e; n++; }
  m /= n; d /= n; return { sombre: m < 35, eblouie: m > 215 || brule / n > .45, floue: d < 12 };
}
function controler({ px, L, l, q, r }) {
  const x = qualite(px, L, l);
  if (x.sombre) dire('lum', 'non', 'Image trop sombre'); else if (x.eblouie) dire('lum', 'non', 'Image éblouie, change un peu l\'angle'); else dire('lum', 'ok', 'Bonne luminosité');
  if (x.floue) dire('net', 'non', 'Image floue, nettoie l\'objectif ou le pare-brise'); else dire('net', 'ok', 'Image nette');
  const T = [...r.feux.map(f => ({ ...f, w: f.t * 2, h: f.t * 2, nom: 'Feu ' + f.classe })), ...r.panneaux.map(p => ({ ...p, nom: p.classe === 'stop' ? 'Stop' : p.classe === 'sens' ? 'Sens interdit' : p.classe + ' km/h' }))];
  $('reperes').replaceChildren(...T.map(f => { const b = document.createElement('b'), s = document.createElement('span'); b.style.cssText = `left:${(q.x + (f.x - f.w / 2) / L * q.w) * 100}%;top:${(q.y + (f.y - f.h / 2) / l * q.h) * 100}%;width:${f.w / L * q.w * 100}%;height:${f.h / l * q.h * 100}%`; s.textContent = f.nom; b.append(s); return b; }));
  if (T.length) K.vu = { t: Date.now(), nom: T[0].nom };
  if (K.vu && Date.now() - K.vu.t < 4000) dire('vu', 'ok', 'Reconnu : ' + K.vu.nom); else dire('vu', '', 'Vise un feu, un stop, un sens interdit ou un panneau de vitesse pour tester (facultatif)');
}
{
  const c = $('cadre'); let g = null;
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); g = { x: e.clientX, y: e.clientY }; };
  c.onpointermove = e => { if (!g) return; const B = $('vue').getBoundingClientRect(), dx = (e.clientX - g.x) / B.width, dy = (e.clientY - g.y) / B.height; g = { x: e.clientX, y: e.clientY }; regler(p => ({ ...p, x: p.x + dx, y: p.y + dy })); };
  c.onpointerup = c.onpointercancel = () => { g = null; };
  c.onkeydown = e => { const d = { ArrowLeft: [-.02, 0], ArrowRight: [.02, 0], ArrowUp: [0, -.02], ArrowDown: [0, .02] }[e.key]; if (d) { e.preventDefault(); regler(p => ({ ...p, x: p.x + d[0], y: p.y + d[1] })); } };
}
// le zoom garde le centre du cadre en place
$('zoom').oninput = () => regler(p => { const z = +$('zoom').value, v = $('vue').querySelector('video'), h = sensImage(v.videoWidth, v.videoHeight) === 'paysage' ? .6 : .4; return { x: p.x, y: p.y - h / p.z / 2 + h / z / 2, z }; });
$('calReset').onclick = () => { const v = $('vue').querySelector('video'); if (v.videoWidth) { const o = sensImage(v.videoWidth, v.videoHeight); ecrire(cleZone(o), ZONES[o]); $('zoom').blur(); placer(); } };
const quitterCalibrage = garder => { const f = K?.flux; K = null; $('vue').querySelector('video').srcObject = null; if (!garder) f?.getTracks().forEach(t => t.stop()); return garder ? f : null; };
$('calOk').onclick = () => demarrer(false, quitterCalibrage(true));
$('calSans').onclick = () => { quitterCalibrage(false); demarrer(false); };

function voir(r, W, pt, q) {
  const t = Date.now();
  // Feu : le plus grand, le plus proche du centre ; il doit être vu deux fois de suite
  const f = r.feux.map(f => ({ ...f, s: f.t * (1 - Math.abs(f.x / W - .42)) })).sort((a, b) => b.s - a.s)[0];
  S.couleurs.push({ t, c: f ? f.classe : null }); S.couleurs = S.couleurs.filter(x => t - x.t < 5000);
  const n = S.couleurs.length, a = S.couleurs[n - 1], b = S.couleurs[n - 2] || {}, d = S.couleurs[n - 3] || {};
  if (a.c && (a.c === b.c || a.c === d.c)) S.feu = { c: a.c, t };
  pt.style.background = S.feu && t - S.feu.t < 1200 ? COUL[S.feu.c] : '#333';
  // Panneau : même valeur lue au moins deux fois en deux secondes
  const V = r.panneaux.filter(p => p.classe > 0), I = r.panneaux.filter(p => p.classe === 'sens'); if (r.panneaux.some(p => p.classe === 'stop')) { if (S.stopVu && t - S.stopVu < 2000 && S.ex.cur && S.t) S.obs.stopVu(S.ex.cur, S.t); S.stopVu = t; }
  if (I.length) { // distance d'après la taille (panneau d'environ 65 cm), écart d'après la place dans l'image
    if (S.sensVu && t - S.sensVu < 2000 && S.ex.cur && S.t) { const f = W / (q.w * (q.o === 'paysage' ? 1.27 : .73)) * OBJECTIFS[CAM.type].k, axe = (.5 - q.x) / q.w * W, L = I.map(p => ({ dist: .65 * f / p.t, cote: .65 * (p.x - axe) / p.t })).sort((a, b) => Math.abs(a.cote) - Math.abs(b.cote))[0]; S.obs.sensVu(S.ex.cur, S.t, L.dist, L.cote); }
    S.sensVu = t;
  }
  for (const p of V) S.votes.push({ t, v: +p.classe }); S.votes = S.votes.filter(x => t - x.t < 2000);
  for (const p of V) if (S.votes.filter(x => x.v === +p.classe).length >= 2 && S.ex.cur) S.limCam = { v: +p.classe, rue: S.ex.rue, dist: S.ex.stats.distance };
}
function franchirFeu(ev) {
  if (!S.camera) return; const f = S.feu; if (!f || Date.now() - f.t > 3000 || ev.vitesse < 2) return;
  if (S.dernierFeu && S.t - S.dernierFeu.t < 15000 && Math.hypot(ev.x - S.dernierFeu.x, ev.y - S.dernierFeu.y) < 60) return; // plusieurs feux d'un même carrefour
  S.dernierFeu = { t: S.t, x: ev.x, y: ev.y }; S.feuxVus++; if (f.c === 'vert') return;
  S.faits.push({ g: 'feu', t: f.c === 'rouge' ? 'Feu probablement rouge au passage' : 'Feu probablement orange au passage', d: `${S.ex.rue || 'Carrefour'}, selon la caméra, à confirmer avec ton guide`, xy: [ev.x, ev.y] });
}

/* ---------- Écran allumé ---------- */
let verrou = null;
async function veille() { try { verrou = await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (!document.hidden && (K || RU.balaye?.manuel || S && !S.ex.fini)) veille(); });
function arreter() {
  if (!S) return; clearInterval(S.minuterie); if (S.garde != null) navigator.geolocation.clearWatch(S.garde);
  carte.arreter(); clearInterval(S.affVit); S.micro?.fermer(); clearTimeout(S.finEcoute); etatMicro('');
  if (S.ecoute) removeEventListener('devicemotion', S.ecoute);
  S.flux?.getTracks().forEach(t => t.stop()); try { verrou?.release(); } catch {} verrou = null;
}

/* ---------- Bilan ---------- */
function finir() {
  if (!S || S.clos) return; S.clos = true; S.ex.fini = true; if (S.exces) cloreExces(); arreter();
  const st = S.ex.stats, km = (st.distance / 1000).toFixed(1).replace('.', ','), min = S.t0 == null ? 0 : Math.round((S.t - S.t0) / 60000), P = S.ex.points, B = S.frein?.bilan, O = S.obs;
  const F = [...P.filter(p => p.genre !== 'evite').map(p => ({ t: p.genre === 'contresens' ? 'Contresens probable' : p.virage ? 'Virage interdit effectué' : 'Entrée en sens interdit', d: p.rue || 'Rue sans nom', xy: [p.x, p.y], g: 'sens' })), ...S.faits.filter(f => f.g !== 'sensCam' || !P.some(p => p.genre !== 'evite' && Math.hypot(p.x - f.xy[0], p.y - f.xy[1]) < 80))];
  const freins = (S.frein?.liste || []).map(f => ({ niveau: f.niveau, de: f.de, a: f.a, leve: f.leve, tard: f.tard, courbe: f.courbe, lieu: f.lieu }));
  const E = Examen.evaluer({ faits: F, freinages: freins, ronds: O.ronds, accel: O.accel });
  const C = [['Pièges évités', `${st.evites}/${st.evites + st.tombes}`], ['Excès de vitesse', F.filter(f => f.g === 'vitesse').length]];
  if (B) C.push(['Freinages doux', B.total ? `${B.doux}/${B.total}` : '0']);
  if (st.justifies) C.push(['Refus justifiés', st.justifies]);
  if (O.stops.vus) C.push(['Stops marqués', `${O.stops.marques}/${O.stops.vus}`]);
  if (O.ronds.vus) C.push(['Ronds-points', O.ronds.vus]);
  if (S.camera) C.push(['Feux lus au passage', S.feuxVus], ['Sens interdits lus', O.sensLus]);
  const ev = [...new Set(P.filter(p => p.genre === 'evite').map(p => p.rue).filter(Boolean))], pas = Math.max(1, Math.ceil(S.ex.trace.length / 500));
  const titre = `${S.nom}, ${km} km`;
  const R = { id: Date.now(), titre, date: new Date().toLocaleDateString('fr-BE', { day: 'numeric', month: 'long' }), min, essai: !!S.simu,
    resume: `${S.nom}${S.simu ? ' (essai)' : ''}, ${km} km en ${min} min.` + (S.c && S.ex.etape < 3 ? ` ${nombre(S.ex.etape, 'point')} de passage sur 3.` : ''),
    chiffres: C, faits: F, freins, frein: B || null, conseils: E.conseils, cotes: E.cotes, proposees: { ...E.cotes }, raisons: E.raisons,
    trace: S.ex.trace.filter((_, i, a) => i % pas === 0 || i === a.length - 1), evites: P.filter(p => p.genre === 'evite').map(p => [p.x, p.y]),
    note: (ev.length ? `Pièges évités : ${ev.join(', ')}. ` : '') + (B?.total ? `Freinages mesurés ${S.frein.capteur ? 'avec le GPS et le détecteur de mouvement' : 'avec le GPS seul'}. Un freinage d'urgence peut être justifié. ` : '') + 'Vitesse mesurée par le GPS. Les limites viennent de la carte' + (S.tomtom ? ', de TomTom' : '') + ' ou de la caméra et peuvent être fausses.' + (S.etatTT === 'cle' ? ' TomTom a refusé ta clé pendant ce trajet.' : S.etatTT === 'quota' ? ' Le quota gratuit TomTom du mois est atteint.' : '') };
  if (!S.simu && st.distance > 200) { const H = lire('trajets', []); H.unshift({ id: R.id, titre, detail: `${R.date}, ${min} min, pièges évités ${st.evites}/${st.evites + st.tombes}, ${nombre(F.length, 'faute')} à revoir` }); ecrire('trajets', H.slice(0, 30)); garder(R); hist(); }
  montrerBilan(R);
}
// Les 10 derniers comptes rendus restent sur le téléphone, sans les limites reçues de TomTom
function garder(R) {
  const L = lire('rapports', []).filter(r => r.id !== R.id); L.push({ ...R, faits: R.faits.map(f => f.tt ? { ...f, t: 'Au-dessus de la limite', d: f.d.split(', limite')[0] } : f) });
  ecrire('rapports', L.sort((a, b) => b.id - a.id).slice(0, 10));
}
let BI = null;
function montrerBilan(R, relu) {
  BI = R; $('retour').textContent = relu ? 'Accueil' : 'Nouveau trajet'; $('resume').textContent = (relu ? R.date + '. ' : '') + R.resume;
  $('chiffres').replaceChildren(...R.chiffres.map(([a, b]) => { const d = el('div'); d.append(el('dt', a), el('dd', b)); return d; }));
  const ligne = f => { const li = el('li', f.t); if (f.d) li.append(el('small', f.d)); return li; };
  $('conseils').replaceChildren(...(R.conseils.length ? R.conseils : [{ t: 'Rien de mesuré à corriger', d: 'Demande à ton guide de coter ce que le téléphone ne voit pas.' }]).map(ligne));
  const GR = {}, POIDS = ['sens', 'sensCam', 'feu', 'stop', 'vitesse', 'virage', 'rond', 'refus'], groupe = f => f.g === 'vitesse' ? 'Au-dessus de la limite' : f.t; // une ligne par sorte de faute
  for (const f of R.faits) (GR[groupe(f)] ||= []).push(f);
  const FA = Object.entries(GR).sort((x, y) => POIDS.indexOf(x[1][0].g) - POIDS.indexOf(y[1][0].g)).map(([t, L]) => { const li = el('li', L.length > 1 ? `${t}, ${L.length} fois` : L[0].t); li.append(...L.slice(0, 4).map(f => el('small', L.length > 1 && f.t !== t ? `${f.t}, ${f.d}` : f.d))); if (L.length > 4) li.append(el('small', `et ${L.length - 4} autre${L.length > 5 ? 's' : ''}, sur le plan`)); return li; });
  $('faits').replaceChildren(...(FA.length ? FA : [ligne({ t: "Aucune faute relevée par l'app" })]));
  const B = R.frein; $('partFreins').hidden = !B;
  if (B) {
    const T = [['doux', B.doux, 'doux'], ['fort', B.forts, B.forts > 1 ? 'forts' : 'fort'], ['brusque', B.brusques, B.brusques > 1 ? 'brusques' : 'brusque']];
    $('barreFreins').hidden = !B.total; $('barreFreins').replaceChildren(...T.filter(x => x[1]).map(([c, n]) => { const s = el('span', null, c); s.style.flexGrow = n; return s; }));
    $('legendeFreins').replaceChildren(...(B.total ? T.map(([c, n, t]) => el('span', `${n} ${t}`, c)) : [el('span', 'Aucun freinage mesuré pendant ce trajet.')]));
    const A = []; if (B.juges) A.push({ t: `Pied levé avant de freiner : ${B.leves} fois sur ${B.juges}`, d: 'La voiture ralentissait déjà un peu avant que tu freines.' });
    if (B.total) A.push({ t: B.tards ? `Freinages tardifs : ${B.tards}` : 'Aucun freinage tardif', d: "Freinage appuyé, avec l'essentiel de l'effort à la fin." }, { t: B.courbes ? `Freinages appuyés en virage : ${B.courbes}` : 'Aucun freinage appuyé en virage', d: 'Le freinage doit être terminé avant la courbe.' });
    const durs = R.freins.filter(f => f.niveau !== 'doux').sort((a, b) => (b.niveau === 'brusque') - (a.niveau === 'brusque'));
    $('listeFreins').replaceChildren(...A.map(ligne), ...durs.slice(0, 6).map(f => ligne({ t: f.niveau === 'brusque' ? 'Freinage brusque' : 'Freinage un peu fort', d: [f.lieu?.rue || 'Rue sans nom', Examen.AVANT[f.lieu?.ctx || ''], `de ${f.de} à ${f.a} km/h`, f.tard && 'tardif'].filter(Boolean).join(', ') })));
  }
  grille(); $('note').textContent = R.note; montrer('bilan');
  dessiner(R.trace, [...R.faits, ...R.freins.filter(f => f.niveau !== 'doux').map(f => ({ xy: f.lieu?.xy }))], R.evites.map(([x, y]) => ({ x, y })));
}
const SIGNES = ['·', '✓', '~', '✕'];
function grille() {
  const { RUBRIQUES, ASPECTS, COTES } = Examen, R = BI;
  const etat = (b, c) => { b.className = 'c' + c; b.textContent = SIGNES[c]; };
  $('grille').replaceChildren(...RUBRIQUES.map((r, i) => {
    const d = el('details'), s = el('summary'), P = el('span', null, 'pastilles'), pst = ASPECTS.map((_, j) => { const b = el('i'); etat(b, R.cotes[i + '-' + j] || 0); return b; });
    const lire1 = () => P.setAttribute('aria-label', ASPECTS.map((a, j) => `${a} : ${COTES[R.cotes[i + '-' + j] || 0] || 'non coté'}`).join(', '));
    P.setAttribute('role', 'img'); lire1(); P.append(...pst); s.append(el('span', r), P); d.append(s);
    ASPECTS.forEach((a, j) => {
      const k = i + '-' + j, f = el('fieldset'), g = el('div'); f.append(el('legend', a)); if (R.raisons[k]) f.append(el('small', `Proposé par l'app : ${R.raisons[k].join(' ; ')}`));
      const B = [1, 2, 3].map(c => { const b = el('button', COTES[c], 'c' + c); b.type = 'button'; b.setAttribute('aria-pressed', R.cotes[k] === c); b.onclick = () => { const n = R.cotes[k] === c ? 0 : c; if (n) R.cotes[k] = n; else delete R.cotes[k]; B.forEach((x, q) => x.setAttribute('aria-pressed', q + 1 === n)); etat(pst[j], n); lire1(); conclure(); if (!R.essai && lire('rapports', []).some(x => x.id === R.id)) garder(R); }; return b; });
      g.append(...B); f.append(g); d.append(f);
    });
    return d;
  })); conclure();
}
function conclure() {
  const v = Examen.verdict(BI.cotes), e = $('verdict'); e.className = 'carte ' + (v.non ? 'non' : '');
  e.replaceChildren(el('b', v.non ? `${nombre(v.non, 'élément')} « non acquis »` : v.cotes === v.total ? "Aucun « non acquis »" : v.ameliorer ? `${nombre(v.ameliorer, 'élément')} à améliorer` : 'Aucune faute mesurée'),
    el('span', v.non ? "À l'examen, un seul suffit pour être ajourné. Vérifie avec ton guide." : v.cotes === v.total ? "Tout est coté : selon cette grille, tu ne serais pas ajourné." : "Ce n'est pas encore un résultat : ton guide doit coter le reste."), el('small', `${v.cotes} éléments cotés sur ${v.total}`));
}
function dessiner(T, L, E) {
  const c = $('plan'), k = devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight, x = c.getContext('2d'); c.width = W * k; c.height = H * k; x.scale(k, k); if (!T.length) return;
  const xs = T.map(p => p[0]), ys = T.map(p => p[1]), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
  const e = Math.min((W - 40) / Math.max(400, Math.max(...xs) - Math.min(...xs)), (H - 40) / Math.max(300, Math.max(...ys) - Math.min(...ys))), X = p => W / 2 + (p[0] - mx) * e, Y = p => H / 2 - (p[1] - my) * e;
  const sombre = estSombre();
  const ligne = P => { P.forEach((p, i) => i ? x.lineTo(X(p), Y(p)) : x.moveTo(X(p), Y(p))); };
  x.lineJoin = x.lineCap = 'round'; x.strokeStyle = sombre ? '#4a4a50' : '#d5d5dc'; x.lineWidth = Math.max(1.5, 7 * e); x.beginPath();
  for (const t of G.t) if (t.genre === 0 && X(t.p[0]) > -200 && X(t.p[0]) < W + 200 && Y(t.p[0]) > -200 && Y(t.p[0]) < H + 200) ligne(t.p); x.stroke();
  x.strokeStyle = teinte(); x.lineWidth = 4; x.beginPath(); ligne(T); x.stroke();
  const pt = (p, f, r) => { x.beginPath(); x.arc(X(p), Y(p), r, 0, 7); x.fillStyle = f; x.fill(); x.lineWidth = 2; x.strokeStyle = '#fff'; x.stroke(); };
  E.forEach(p => pt([p.x, p.y], teinte(), 6)); L.forEach(f => f.xy && pt(f.xy, sombre ? '#fff' : '#17171a', 7));
}
$('demarrer').onclick = () => reg.parcours === 'tubize' && reg.depart === 'domicile' && !domicile() ? demarrer(false) : $('camera').checked ? calibrer() : demarrer(false); $('essai').onclick = () => demarrer(true);
// Touché à l'écran ou demandé à voix haute
function repeter() {
  const r = S?.ex?.redire?.(); if (!r) return parler(dernier || "Continuez tout droit.", true);
  parler(r.texte, true); if (r.puis) parler(`Puis tout de suite ${r.puis === 'D' ? 'à droite' : 'à gauche'}.`); S.attendVoix = Date.now() + 6000;
}
$('repeter').onclick = repeter;
$('terminer').onclick = () => { bouche.taire(); finir(); };
$('retour').onclick = () => { S = null; montrer('accueil'); };
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
