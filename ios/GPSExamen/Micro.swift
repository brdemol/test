import AVFoundation
import Speech

/// Écoute du conducteur (« répète », « c'est un sens unique »…), uniquement avec la reconnaissance faite sur l'iPhone.
final class Micro {
    var texte: (Int, String) -> Void = { _, _ in }
    var panne: (String) -> Void = { _ in }
    private let son: Son
    private let moteur = AVAudioEngine()
    private let reconnaisseur = Micro.trouver()
    private let verrou = NSLock()
    private var demande: SFSpeechAudioBufferRecognitionRequest? // partagée avec le fil audio : toujours sous verrou
    private var tache: SFSpeechRecognitionTask?
    private var numero = 0
    private var ouvert = false
    private var observateurs: [NSObjectProtocol] = []

    init(son: Son) { self.son = son }

    /// La reconnaissance doit pouvoir se faire sur l'appareil : la voix n'est jamais envoyée à Apple.
    private static func trouver() -> SFSpeechRecognizer? {
        ["fr-BE", "fr-FR"].lazy.compactMap { SFSpeechRecognizer(locale: Locale(identifier: $0)) }.first { $0.supportsOnDeviceRecognition }
    }

    static var pret: Bool {
        SFSpeechRecognizer.authorizationStatus() == .authorized && AVAudioApplication.shared.recordPermission == .granted && trouver() != nil
    }

    /// Répond « ok », « refus » ou « absent » (français hors ligne pas installé sur l'iPhone)
    static func autoriser(_ suite: @escaping (String) -> Void) {
        SFSpeechRecognizer.requestAuthorization { a in
            AVAudioApplication.requestRecordPermission { m in
                DispatchQueue.main.async { suite(a != .authorized || !m ? "refus" : trouver() == nil ? "absent" : "ok") }
            }
        }
    }

    func ouvrir(_ suite: @escaping (String?) -> Void) {
        guard Micro.pret, reconnaisseur != nil else { return suite("micro non autorisé") }
        guard !ouvert else { return suite(nil) }
        do {
            try son.micro(true)
            ouvert = true
            try brancher()
            let c = NotificationCenter.default
            // Bluetooth connecté, appel terminé… : on rebranche le micro
            observateurs = [
                c.addObserver(forName: .AVAudioEngineConfigurationChange, object: moteur, queue: .main) { [weak self] _ in self?.rebrancher() },
                c.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in
                    if n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.ended.rawValue { self?.rebrancher() }
                },
            ]
            suite(nil)
        } catch { fermer(); suite(error.localizedDescription) }
    }

    private func brancher() throws {
        let entree = moteur.inputNode, format = entree.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { throw NSError(domain: "Micro", code: 1, userInfo: [NSLocalizedDescriptionKey: "aucun micro"]) }
        entree.removeTap(onBus: 0)
        entree.installTap(onBus: 0, bufferSize: 2048, format: format) { [weak self] b, _ in
            guard let self else { return }
            verrou.lock(); demande?.append(b); verrou.unlock()
        }
        moteur.prepare()
        try moteur.start()
    }

    private func rebrancher() {
        guard ouvert else { return }
        moteur.stop()
        do { try son.micro(true); try brancher(); if tache != nil { debut(numero) } } catch { let e = error.localizedDescription; fermer(); panne(e) }
    }

    func debut(_ n: Int) {
        couper()
        guard ouvert, let r = reconnaisseur else { return }
        let q = SFSpeechAudioBufferRecognitionRequest()
        q.requiresOnDeviceRecognition = true
        q.shouldReportPartialResults = true
        q.contextualStrings = ["répète", "tu peux répéter", "c'est interdit", "sens interdit", "sens unique", "c'est un sens unique", "je ne peux pas"]
        numero = n
        verrou.lock(); demande = q; verrou.unlock()
        tache = r.recognitionTask(with: q) { [weak self] resultat, erreur in
            let t = resultat?.bestTranscription.formattedString, clos = erreur != nil || resultat?.isFinal == true
            DispatchQueue.main.async {
                guard let self, self.ouvert, self.estCourante(q) else { return }
                if let t, !t.isEmpty { self.texte(n, t) }
                // Un long silence met fin à la reconnaissance : on la relance
                if clos { DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { if self.ouvert, self.estCourante(q) { self.debut(n) } } }
            }
        }
    }

    private func estCourante(_ q: SFSpeechAudioBufferRecognitionRequest) -> Bool { verrou.lock(); defer { verrou.unlock() }; return demande === q }

    func fin() { couper() }

    private func couper() {
        verrou.lock(); let q = demande; demande = nil; verrou.unlock()
        q?.endAudio(); tache?.cancel(); tache = nil
    }

    func fermer() {
        guard ouvert else { return }
        ouvert = false; couper()
        observateurs.forEach(NotificationCenter.default.removeObserver); observateurs = []
        moteur.inputNode.removeTap(onBus: 0); moteur.stop()
        try? son.micro(false)
    }
}
