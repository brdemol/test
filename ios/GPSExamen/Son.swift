import AVFoundation

/// Les ordres à voix haute : phrases enregistrées, ou voix de l'iPhone pour le reste. La musique baisse pendant l'ordre.
final class Son: NSObject, AVAudioPlayerDelegate, AVSpeechSynthesizerDelegate {
    var fini: (Int, Bool) -> Void = { _, _ in }
    private var lecteur: AVAudioPlayer?
    private(set) var effet: AVAudioPlayer? // bip d'excès de vitesse, joué par-dessus la voix
    private let synthese = AVSpeechSynthesizer()
    private var phrase: AVSpeechUtterance?
    private var numero = 0
    private var repos: DispatchWorkItem?
    private var avecMicro = false
    private lazy var voix = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.hasPrefix("fr") }
        .max { ($0.quality.rawValue, $0.language == "fr-BE" ? 1 : 0) < ($1.quality.rawValue, $1.language == "fr-BE" ? 1 : 0) }

    override init() { super.init(); synthese.delegate = self }

    /// Avec le micro, le son doit rester en enregistrement et lecture pendant tout le trajet.
    func micro(_ oui: Bool) throws {
        avecMicro = oui
        try reglerSession()
        if oui { repos?.cancel(); try AVAudioSession.sharedInstance().setActive(true) } else { rendreLeSon() }
        if let l = lecteur, !l.isPlaying { l.play() } // changer de mode peut couper une phrase en cours
    }

    private func reglerSession() throws {
        let s = AVAudioSession.sharedInstance()
        if avecMicro { try s.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothA2DP, .mixWithOthers]) }
        else { try s.setCategory(.playback, mode: .voicePrompt, options: [.duckOthers, .interruptSpokenAudioAndMixWithOthers]) }
    }

    private func prendreLeSon() {
        repos?.cancel()
        try? reglerSession()
        try? AVAudioSession.sharedInstance().setActive(true)
    }

    // Attendre un peu : une seconde phrase suit souvent la première
    private func rendreLeSon() {
        repos?.cancel()
        guard !avecMicro else { return }
        let r = DispatchWorkItem { [weak self] in
            guard let self, !avecMicro, lecteur == nil, phrase == nil, effet == nil else { return }
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
        repos = r
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8, execute: r)
    }

    func jouer(_ id: Int, _ donnees: Data) -> Bool {
        couper(); prendreLeSon()
        guard let l = try? AVAudioPlayer(data: donnees) else { return false }
        l.delegate = self; lecteur = l; numero = id
        if !l.play() { lecteur = nil; rendreLeSon(); return false }
        return true
    }

    func bruit(_ donnees: Data) -> Bool {
        prendreLeSon()
        guard let l = try? AVAudioPlayer(data: donnees) else { rendreLeSon(); return false }
        l.delegate = self; effet = l
        if !l.play() { effet = nil; rendreLeSon(); return false }
        return true
    }

    func lire(_ id: Int, _ texte: String) {
        couper(); prendreLeSon()
        let u = AVSpeechUtterance(string: texte)
        u.voice = voix ?? AVSpeechSynthesisVoice(language: "fr-FR")
        phrase = u; numero = id
        synthese.speak(u)
    }

    func taire() { couper(); rendreLeSon() }

    private func couper() {
        lecteur?.delegate = nil; lecteur?.stop(); lecteur = nil
        if phrase != nil { phrase = nil; synthese.stopSpeaking(at: .immediate) }
    }

    func audioPlayerDidFinishPlaying(_ l: AVAudioPlayer, successfully ok: Bool) {
        if l === effet { effet = nil; return rendreLeSon() }
        guard l === lecteur else { return }
        lecteur = nil; rendreLeSon(); fini(numero, ok)
    }

    func audioPlayerDecodeErrorDidOccur(_ l: AVAudioPlayer, error: Error?) { audioPlayerDidFinishPlaying(l, successfully: false) }

    func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) {
        DispatchQueue.main.async { [self] in
            guard u === phrase else { return }
            phrase = nil; rendreLeSon(); fini(numero, true)
        }
    }
}
