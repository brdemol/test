/* Écoute du conducteur après un ordre. Tout se fait sur le téléphone : la dictée du navigateur est refusée aux apps de l'écran d'accueil de l'iPhone. */
(function (racine) {
'use strict';
const plat = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'\-]/g, ' ').toLowerCase();
// « non je ne peux pas y aller », « c'est un sens unique », « c'est interdit »…
const refuse = s => /\binterdit|\bsens (unique|inverse)|\bcontre ?sens|\b(peux|peut|pourrai?s?) pas\b|\bpas (le droit|autorise|possible|permis)|\bimpossible\b/.test(plat(s));
const CACHE = 'gps-voix-1', FICHIERS = [['voix/encoder.onnx', 70092599], ['voix/sherpa.wasm', 16553660], ['voix/decoder.onnx', 617488], ['voix/joiner.onnx', 336817], ['voix/tokens.txt', 5415]];
const url = f => new URL(f, racine.location.href).href;
async function installe() { if (!racine.caches) return false; const c = await caches.open(CACHE); for (const [f] of FICHIERS) if (!await c.match(url(f))) return false; return true; }
async function telecharger(avance) {
  const c = await caches.open(CACHE), total = FICHIERS.reduce((a, f) => a + f[1], 0); let fait = 0;
  for (const [f, n] of FICHIERS) {
    if (!await c.match(url(f))) {
      const r = await fetch(url(f)); if (!r.ok) throw new Error('réseau'); const P = [], L = r.body.getReader(); let recu = 0;
      for (;;) { const { done, value } = await L.read(); if (done) break; P.push(value); recu += value.length; avance((fait + Math.min(n, recu)) / total); }
      if (recu !== n) throw new Error('fichier incomplet'); await c.put(url(f), new Response(new Blob(P)));
    }
    fait += n; avance(fait / total);
  }
}
async function effacer() { await caches.delete(CACHE); }
/* quand(phrase) : un refus a été compris ; parle() : l'app est en train de parler, on n'écoute pas */
class Ecoute {
  constructor({ quand, etat = () => {}, parle = () => false, entendu = () => {} }) { Object.assign(this, { quand, etat, parle, entendu }); this.veut = this.pret = this.ouvert = false; this.tour = 0; this.finVoix = 0; }
  // À appeler pendant un toucher : le téléphone demande alors l'autorisation du micro
  async ouvrir() {
    try {
      const C = racine.AudioContext || racine.webkitAudioContext; this.ctx = new C(); this.ctx.resume?.(); // dans le toucher
      try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch {}
      this.flux = await navigator.mediaDevices.getUserMedia({ video: false, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (this.ferme) return this.fermer(); await this.ctx.audioWorklet.addModule('voix/micro.js'); if (this.ferme) return this.fermer();
      const n = this.noeud = new AudioWorkletNode(this.ctx, 'micro', { numberOfOutputs: 1 }), z = this.ctx.createGain(); z.gain.value = 0;
      this.ctx.createMediaStreamSource(this.flux).connect(n); n.connect(z); z.connect(this.ctx.destination); n.port.onmessage = e => this.son(e.data);
      const o = this.ouvrier = new Worker('voix/ouvrier.js'); o.onerror = e => this.panne(e); o.onmessage = ({ data: d }) => {
        if (d.type === 'pret') { this.pret = true; this.dire(); } else if (d.type === 'erreur') this.panne(d);
        else if (d.type === 'texte' && this.veut && d.tour === this.tour) { this.entendu(d.texte); if (refuse(d.texte)) { // on laisse finir la phrase avant de répondre
            const t = Date.now(); this.debutRefus ||= t; clearTimeout(this.minuterie); this.minuterie = setTimeout(() => { this.debutRefus = 0; if (this.veut) { this.arreter(); this.quand(d.texte); } }, Math.max(0, Math.min(800, this.debutRefus + 2500 - t))); } }
      };
      o.postMessage({ type: 'charger', cache: CACHE }); this.dire();
    } catch (e) { this.panne(e); }
  }
  panne(e) { this.cause = String(e?.message || e || ''); this.hs = true; this.liberer(); this.dire(); }
  dire() { this.etat(this.ferme ? '' : this.hs ? 'bloque' : !this.pret ? 'charge' : this.ouvert ? 'ecoute' : ''); }
  son(x) {
    if (!this.pret || this.hs) return; if (this.parle()) this.finVoix = Date.now();
    const oui = this.veut && Date.now() - this.finVoix > 350;
    if (oui !== this.ouvert) { this.ouvert = oui; if (oui) this.tour++; this.ouvrier.postMessage({ type: oui ? 'debut' : 'fin' }); this.dire(); }
    if (oui) this.ouvrier.postMessage({ type: 'son', son: x, freq: this.ctx.sampleRate, tour: this.tour }, [x.buffer]);
  }
  ecouter() { clearTimeout(this.minuterie); this.debutRefus = 0; this.veut = true; if (this.ctx && !/running|closed/.test(this.ctx.state)) this.ctx.resume?.()?.catch?.(() => {}); }
  arreter() { this.veut = false; }
  liberer() { this.flux?.getTracks().forEach(t => t.stop()); this.ouvrier?.terminate(); this.ouvrier = null; this.ctx?.close?.().catch(() => {}); try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch {} }
  fermer() { if (!this.ferme || this.flux) { this.ferme = true; this.veut = false; this.liberer(); this.flux = null; } }
}
const api = { Ecoute, refuse, installe, telecharger, effacer, taille: FICHIERS.reduce((a, f) => a + f[1], 0) };
if (typeof module !== 'undefined') module.exports = api; else racine.Micro = api;
})(typeof self !== 'undefined' ? self : this);
