/* La voix de l'app : phrases enregistrées à l'avance, une à la fois. Le téléphone ne lit lui-même que ce qui n'est pas enregistré. */
(function (racine) {
'use strict';
const VOIX = [['claire', 'Claire'], ['alice', 'Alice'], ['emma', 'Emma'], ['louis', 'Louis'], ['hugo', 'Hugo'], ['marc', 'Marc'], ['telephone', 'iPhone']];
const SILENCE = 'data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YaAAAACA' + 'gICA'.repeat(53);
class Parole {
  constructor() {
    this.son = new Audio(); this.son.preload = 'auto'; this.file = []; this.encours = null; this.clips = {}; this.nom = 'telephone'; this.tour = 0;
    this.synth = racine.speechSynthesis || null; const choisir = () => { const V = this.synth ? this.synth.getVoices().filter(v => /^fr/i.test(v.lang)) : []; this.v = V.find(v => /BE/.test(v.lang)) || V.find(v => /FR/.test(v.lang) && v.localService) || V[0] || null; };
    choisir(); this.synth?.addEventListener?.('voiceschanged', choisir);
  }
  async choisir(nom) {
    const n = ++this.tour; if (nom === 'telephone') { this.clips = {}; this.nom = nom; return true; }
    try { const r = await fetch(`ordres/${nom}.json`); if (!r.ok) throw 0; const c = await r.json(); if (n === this.tour) { this.clips = c; this.nom = nom; } return true; } catch { return false; }
  }
  get parle() { return !!this.encours && Date.now() < this.encours.fin; }
  // L'iPhone n'autorise le son qu'après un toucher : à appeler pendant ce toucher
  debloquer() { if (this.pretSon) return; this.pretSon = true; if (!this.encours) { this.son.src = SILENCE; this.son.play().catch(() => { this.pretSon = false; }); } }
  dire(t, urgent) {
    if (!t) return; if (urgent) this.taire(); if (this.encours && !this.parle) this.suivant(this.encours); // voix restée bloquée
    this.file.push(t); if (!this.encours) this.suivant();
  }
  suivant(fini) {
    if (fini && fini !== this.encours) return; const t = this.file.shift(); this.encours = null; if (t === undefined) return;
    const e = this.encours = { fin: Date.now() + 2500 + t.length * 110 }, ok = () => this.suivant(e); clearTimeout(this.garde); this.garde = setTimeout(ok, e.fin - Date.now());
    const c = this.clips[t]; if (!c) return this.lire(t, ok);
    this.son.onended = ok; this.son.onerror = () => { if (this.encours === e) this.lire(t, ok); }; this.son.src = 'data:audio/mpeg;base64,' + c;
    this.son.play().catch(x => { if (this.encours === e && x.name !== 'AbortError') this.lire(t, ok); });
  }
  lire(t, ok) {
    if (!this.synth) return ok(); const u = this.u = new SpeechSynthesisUtterance(t); u.lang = this.v ? this.v.lang : 'fr-FR'; if (this.v) u.voice = this.v; u.rate = .98; u.onend = u.onerror = ok; this.synth.speak(u);
  }
  taire() { this.file = []; clearTimeout(this.garde); this.encours = null; this.son.onended = this.son.onerror = null; this.son.pause(); this.synth?.cancel(); }
}
racine.Voix = { VOIX, Parole };
})(self);
