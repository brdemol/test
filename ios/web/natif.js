/* Relie l'interface à l'iPhone : GPS, son, micro et écran allumé passent par l'app et non par le navigateur.
   Chargé juste avant app.js ; les autres fichiers sont ceux de la version web, sans modification. */
(() => {
'use strict';
const $ = id => document.getElementById(id), demander = (m, d = {}) => webkit.messageHandlers.natif.postMessage({ m, ...d });
const dire = (m, d) => { demander(m, d).catch(() => {}); };
const poser = (o, k, value) => Object.defineProperty(o, k, { value, configurable: true });
const recus = {};
window.Natif = { recevoir: (t, d) => recus[t]?.(d) };
poser(navigator, 'standalone', true); // masque « Installer sur l'iPhone »

/* GPS */
const suivis = new Map(); let nSuivi = 0;
const suivre = (ok, ko) => { suivis.set(++nSuivi, { ok, ko }); dire('gps', { oui: true }); return nSuivi; };
const lacher = n => { if (suivis.delete(n) && !suivis.size) dire('gps', { oui: false }); };
recus.position = p => { const q = { coords: { latitude: p.lat, longitude: p.lon, accuracy: p.precision, speed: p.vitesse, heading: p.cap }, timestamp: p.t }; for (const s of [...suivis.values()]) s.ok(q); };
recus.gpsErreur = e => { for (const s of [...suivis.values()]) s.ko?.(e); };
poser(navigator, 'geolocation', {
  watchPosition: suivre, clearWatch: lacher,
  // garde la meilleure position des premières secondes, le temps que le GPS se précise
  getCurrentPosition(ok, ko, { timeout = 20000 } = {}) {
    let mieux = null, court = 0; const finir = e => { clearTimeout(long); clearTimeout(court); lacher(n); mieux ? ok(mieux) : ko?.(e || { code: 3 }); }, long = setTimeout(finir, timeout);
    const n = suivre(p => { if (!mieux || p.coords.accuracy < mieux.coords.accuracy) mieux = p; if (mieux.coords.accuracy <= 15) finir(); else court ||= setTimeout(finir, 6000); }, e => { if (e.code === 1) finir(e); });
  },
});

/* Écran allumé */
poser(navigator, 'wakeLock', { request: async () => { dire('veille', { oui: true }); return { release: async () => dire('veille', { oui: false }) }; } });

/* Son : phrases enregistrées et voix de l'iPhone */
const sons = new Map(); let nSon = 0;
recus.son = ({ id, ok }) => { const f = sons.get(id); sons.clear(); f?.(ok); };
window.Audio = class {
  constructor(src = '') { this.src = src; this.effet = !!src; } // un son donné d'avance est un bruitage : il ne coupe pas la voix
  async play() {
    if (this.effet) { if (!this.muted) await demander('bruit', { son: this.src.split(',')[1] }); return; }
    const [, type, b] = /^data:audio\/(\w+);base64,(.*)$/s.exec(this.src) || []; if (type === 'wav') return; // silence de déblocage, inutile ici
    const id = ++nSon; sons.clear(); sons.set(id, ok => ok ? this.onended?.() : this.onerror?.()); await demander('jouer', { id, son: b });
  }
  pause() { if (this.effet) return; sons.clear(); dire('taire'); }
};
window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
poser(window, 'speechSynthesis', {
  getVoices: () => [], addEventListener() {}, cancel() {},
  speak(u) { const id = ++nSon; sons.clear(); sons.set(id, () => u.onend?.()); demander('lire', { id, texte: u.text }).catch(() => u.onerror?.()); },
});

/* Micro : ecoute.js garde sa logique, l'iPhone fait la reconnaissance à la place du modèle de 88 Mo */
let ouvrier = null, nPhrase = 0, tour = 0;
recus.texte = ({ n, texte }) => { if (n === nPhrase) ouvrier?.onmessage?.({ data: { type: 'texte', texte, tour } }); };
recus.panne = ({ message }) => ouvrier?.onmessage?.({ data: { type: 'erreur', message } });
window.Worker = class {
  constructor() { ouvrier = this; }
  postMessage(d) {
    if (d.type === 'charger') setTimeout(() => this.onmessage?.({ data: { type: 'pret' } }));
    else if (d.type === 'debut') dire('microDebut', { n: ++nPhrase });
    else if (d.type === 'fin') { nPhrase++; dire('microFin'); }
    else if (d.type === 'son') tour = d.tour;
  }
  terminate() { if (ouvrier === this) ouvrier = null; }
};
window.AudioContext = class {
  constructor() { this.state = 'running'; this.sampleRate = 16000; this.audioWorklet = { addModule: async () => {} }; this.destination = {}; }
  async resume() {} async close() { this.state = 'closed'; clearInterval(battement); }
  createMediaStreamSource() { return { connect() {} }; } createGain() { return { gain: {}, connect() {} }; }
};
let battement = 0;
window.AudioWorkletNode = class { constructor() { this.port = {}; clearInterval(battement); battement = setInterval(() => this.port.onmessage?.({ data: new Float32Array(0) }), 250); } connect() {} };
const media = navigator.mediaDevices, origine = media?.getUserMedia?.bind(media);
const ouvrirMedia = async c => {
  if (c.audio && !c.video) { await demander('microOuvrir'); return { getTracks: () => [{ stop: () => dire('microFermer') }] }; }
  if (!origine) throw new Error('caméra indisponible'); return origine(c);
};
if (media) poser(media, 'getUserMedia', ouvrirMedia); else poser(navigator, 'mediaDevices', { getUserMedia: ouvrirMedia, enumerateDevices: async () => [] });
const REFUS = { refus: "Autorise le micro et la reconnaissance vocale dans Réglages, Apps, GPS examen, puis réessaie.", absent: "Ton iPhone n'a pas encore le français hors ligne. Active la dictée en français dans Réglages, Général, Clavier, attends quelques minutes en Wi-Fi, puis réessaie." };
Object.assign(Micro, {
  installe: () => demander('microEtat').catch(() => false),
  async telecharger() { const r = await demander('microAutoriser'); if (r !== 'ok') { setTimeout(() => { $('etatVoix').textContent = REFUS[r] || REFUS.refus; }, 50); throw new Error(r); } },
  effacer: async () => {},
});

/* Textes propres à l'app */
document.querySelector('label[for=micro] small').textContent = "Dis « répète » pour réentendre l'ordre, ou « je ne peux pas, c'est un sens unique » pour une autre direction. Rien à télécharger : ta voix est reconnue sur l'iPhone.";
for (const n of document.querySelector('footer').childNodes) if (n.nodeType === 3) n.data = n.data.replace(/Voix : sherpa-onnx et modèle\s*$/, '').replace(/^\s*\(CC BY-SA\)\.\s*/, ' ');
document.querySelector('footer a[href*=Kroko]')?.remove();

/* Copie des réglages dans l'app, au cas où iOS viderait le stockage de la page */
let attente = 0;
const copier = () => { clearTimeout(attente); attente = 0; const c = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('permis.')) c[k] = localStorage.getItem(k); } dire('sauver', { json: JSON.stringify(c) }); };
for (const f of ['setItem', 'removeItem']) { const o = Storage.prototype[f]; Storage.prototype[f] = function (...a) { o.apply(this, a); if (this === localStorage) attente ||= setTimeout(copier, 300); }; }
document.addEventListener('visibilitychange', () => { if (document.hidden && attente) copier(); });

/* Heure et batterie lisibles : en blanc sur l'écran de conduite ou un fond sombre */
let barre = null;
const majBarre = () => { const c = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) || [255], claire = !$('conduite').hidden || +c[0] < 128; if (claire !== barre) dire('barre', { claire: barre = claire }); };
new MutationObserver(majBarre).observe($('conduite'), { attributes: true, attributeFilter: ['hidden'] });
new MutationObserver(majBarre).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => setTimeout(majBarre)); setTimeout(majBarre);
})();
