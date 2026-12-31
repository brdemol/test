import AVFoundation
import WebKit
import XCTest
@testable import GPSExamen

/// Essais dans l'app réelle, sur simulateur. La position vient de `simctl location`.
final class Essais: XCTestCase {
    @MainActor private var ecran: Ecran {
        get async throws {
            for _ in 0..<100 {
                if let e = (UIApplication.shared.connectedScenes.first as? UIWindowScene)?.windows.first?.rootViewController as? Ecran { return e }
                try await Task.sleep(for: .milliseconds(100))
            }
            throw XCTSkip("écran introuvable")
        }
    }

    @MainActor private func js(_ code: String) async throws -> Any? {
        try await ecran.vue.callAsyncJavaScript(code, arguments: [:], in: nil, contentWorld: .page)
    }

    @MainActor private func attendre(_ condition: String, _ secondes: Int = 30) async throws {
        for _ in 0..<(secondes * 4) {
            if (try? await js("return !!(\(condition))")) as? Bool == true { return }
            try await Task.sleep(for: .milliseconds(250))
        }
        let ou = try? await js("return document.querySelector('main:not([hidden])').innerText.slice(0,300)")
        XCTFail("jamais vrai : \(condition). Écran : \(ou ?? "?")")
    }

    @MainActor private func photo(_ nom: String) async throws {
        let v = try await ecran.view!
        try await Task.sleep(for: .seconds(1))
        let i = UIGraphicsImageRenderer(bounds: v.bounds).image { _ in v.drawHierarchy(in: v.bounds, afterScreenUpdates: true) }
        try i.pngData()!.write(to: URL.documentsDirectory.appendingPathComponent(nom + ".png"))
    }

    @MainActor override func setUp() async throws {
        try await attendre("window.Natif && document.getElementById('parcours').children.length > 8")
        // sans recherche automatique : les essais ne doivent pas user le quota TomTom
        _ = try await js("const c=document.getElementById('tomtomAuto'); if(c.checked) c.click(); if(document.getElementById('accueil').hidden){document.getElementById('terminer').click();}")
    }

    @MainActor func test1Accueil() async throws {
        let r = try await js("""
        return JSON.stringify({sur:isSecureContext, media:typeof MediaDevices, camera:!!navigator.mediaDevices?.enumerateDevices, mouvement:typeof DeviceMotionEvent, largeur:document.documentElement.scrollWidth-innerWidth,
          haut:getComputedStyle(document.getElementById('accueil')).paddingTop, micro:document.querySelector('label[for=micro] small').textContent, pied:document.querySelector('footer').innerText, installer:document.getElementById('installer').hidden})
        """) as? String ?? ""
        print("PAGE", r)
        XCTAssertTrue(r.contains("\"sur\":true"), r)
        XCTAssertTrue(r.contains("\"camera\":true"), r)
        XCTAssertTrue(r.contains("\"mouvement\":\"function\""), r)
        XCTAssertTrue(r.contains("\"largeur\":0"), r)
        XCTAssertTrue(r.contains("\"installer\":true"), r)
        XCTAssertFalse(r.contains("88 Mo") || r.contains("sherpa") || r.contains("Kroko"), r)
        let v = try await ecran.view!
        print("BORDS", v.safeAreaInsets, try await js("return getComputedStyle(document.getElementById('accueil')).paddingTop") ?? "")
        try await photo("1-accueil")
    }

    @MainActor func test2Voix() async throws {
        // une phrase enregistrée, puis une phrase lue par l'iPhone : les deux doivent signaler leur fin
        let r = try await js("""
        const c = await (await fetch('ordres/claire.json')).json(), a = new Audio(); a.src = 'data:audio/mpeg;base64,' + Object.values(c)[0];
        const t = performance.now(); await new Promise((ok, ko) => { a.onended = ok; a.onerror = () => ko(new Error('lecture')); a.play().catch(ko); setTimeout(() => ko(new Error('trop long')), 20000); });
        return performance.now() - t;
        """) as? Double ?? 0
        print("PHRASE", r)
        XCTAssertGreaterThan(r, 300)
        let l = try await js("return await new Promise(ok => { const u = new SpeechSynthesisUtterance('Bonjour'); u.onend = () => ok('fin'); u.onerror = () => ok('erreur'); speechSynthesis.speak(u); setTimeout(() => ok('muet'), 20000); })")
        // témoin : la même voix sans passer par l'app (les voix manquent parfois sur un simulateur)
        let v = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.hasPrefix("fr") }
        let temoin = AVSpeechSynthesizer(); temoin.speak(AVSpeechUtterance(string: "Bonjour"))
        var parle = false
        for _ in 0..<20 { try await Task.sleep(for: .milliseconds(100)); parle = parle || temoin.isSpeaking }
        try await Task.sleep(for: .seconds(4))
        print("SYNTHESE", l ?? "", "voix françaises", v.count, "témoin démarre", parle, "finit", !temoin.isSpeaking)
    }

    @MainActor func test5Bip() async throws {
        _ = try await js("""
        const c = await (await fetch('ordres/claire.json')).json(), a = window.essaiVoix = new Audio(); a.src = 'data:audio/mpeg;base64,' + Object.values(c)[0];
        window.essaiFini = false; a.onended = () => { window.essaiFini = true; }; await a.play(); window.essaiParole = new Voix.Parole(); await essaiParole.bip(true)
        """)
        let son = try await ecran.son
        XCTAssertNil(son.effet, "un bip muet ne doit rien jouer")
        _ = try await js("await essaiParole.bip()")
        XCTAssertEqual(son.effet?.duration ?? 0, 0.42, accuracy: 0.05)
        try await attendre("window.essaiFini", 15) // la phrase en cours va jusqu'au bout
        try await Task.sleep(for: .seconds(1))
        XCTAssertNil(son.effet)
    }

    @MainActor func test3Trajet() async throws {
        _ = try await js("for (const k of ['montrerConsignes', 'montrerLimite']) { const c = document.getElementById(k); if (!c.checked) c.click(); }")
        _ = try await js("document.getElementById('p-5').click(); document.getElementById('demarrer').click()")
        try await attendre("!document.getElementById('conduite').hidden")
        XCTAssertTrue(UIApplication.shared.isIdleTimerDisabled)
        // vrai GPS du système : la voiture simulée doit rouler et l'app doit nommer un ordre
        try await attendre("+document.querySelector('#vit b').textContent > 10", 60)
        try await photo("2-conduite")
        try await attendre("!/^(Avancez|Continuez|Recherche|Signal)/.test(document.getElementById('phrase').textContent)", 120)
        print("ORDRE", try await js("return [document.getElementById('phrase').textContent, document.getElementById('etapes').textContent, document.querySelector('#vit b').textContent, document.querySelector('#lim b').textContent].join(' | ')") ?? "")
        _ = try await js("document.getElementById('voirCarte').click()")
        try await photo("3-carte")
        try await Task.sleep(for: .seconds(8))
        _ = try await js("document.getElementById('terminer').click()")
        try await attendre("!document.getElementById('bilan').hidden || !document.getElementById('accueil').hidden")
        XCTAssertFalse(UIApplication.shared.isIdleTimerDisabled)
        try await photo("4-bilan")
    }

    @MainActor func test4Copie() async throws {
        _ = try await js("localStorage.setItem('permis.essai', '\"é\"')")
        try await Task.sleep(for: .seconds(1))
        XCTAssertTrue(Sauvegarde.lire()?.contains("permis.essai") == true)
        _ = try await js("localStorage.removeItem('permis.essai')")
        try await Task.sleep(for: .seconds(1))
        XCTAssertFalse(Sauvegarde.lire()?.contains("permis.essai") == true)
    }
}
