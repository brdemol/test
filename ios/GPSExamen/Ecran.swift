import UIKit
import WebKit

/// L'écran unique de l'app : il affiche l'interface embarquée (dossier `web`) et la relie au GPS, au son et au micro de l'iPhone.
final class Ecran: UIViewController, WKScriptMessageHandlerWithReply, WKUIDelegate, WKNavigationDelegate {
    static let accueil = URL(string: "gpsexamen://app/index.html")!
    private(set) var vue: WKWebView!
    let son = Son()
    private let position = Position()
    private lazy var micro = Micro(son: son)
    private var barreClaire = false

    override func loadView() {
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(Fichiers(), forURLScheme: "gpsexamen")
        c.allowsInlineMediaPlayback = true
        c.mediaTypesRequiringUserActionForPlayback = []
        c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "natif")
        // iOS peut vider le stockage de la page quand la place manque : on remet alors la copie de l'app.
        if let copie = Sauvegarde.lire() {
            c.userContentController.addUserScript(WKUserScript(source: "{const c=\(copie);if(!Object.keys(localStorage).some(k=>k.startsWith('permis.')))for(const k in c)localStorage.setItem(k,c[k])}", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        vue = WKWebView(frame: .zero, configuration: c)
        vue.uiDelegate = self
        vue.navigationDelegate = self
        vue.isOpaque = false
        vue.backgroundColor = UIColor(named: "Lancement")
        vue.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        vue.isInspectable = true
        #endif
        view = vue
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        son.fini = { [weak self] id, ok in self?.envoyer("son", ["id": id, "ok": ok]) }
        position.recue = { [weak self] in self?.envoyer("position", $0) }
        position.erreur = { [weak self] in self?.envoyer("gpsErreur", ["code": $0]) }
        micro.texte = { [weak self] n, t in self?.envoyer("texte", ["n": n, "texte": t]) }
        micro.panne = { [weak self] in self?.envoyer("panne", ["message": $0]) }
        vue.load(URLRequest(url: Self.accueil))
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { barreClaire ? .lightContent : .darkContent }

    private func envoyer(_ type: String, _ donnees: [String: Any]) {
        vue.callAsyncJavaScript("window.Natif?.recevoir(type, donnees)", arguments: ["type": type, "donnees": donnees], in: nil, in: .page, completionHandler: nil)
    }

    // MARK: Demandes venant de l'interface

    func userContentController(_ controleur: WKUserContentController, didReceive message: WKScriptMessage, replyHandler repondre: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, let d = message.body as? [String: Any], let m = d["m"] as? String else { return repondre(nil, "message inconnu") }
        switch m {
        case "gps": d["oui"] as? Bool == true ? position.demarrer() : position.arreter()
        case "veille": UIApplication.shared.isIdleTimerDisabled = d["oui"] as? Bool == true
        case "jouer":
            guard let id = d["id"] as? Int, let b = d["son"] as? String, let x = Data(base64Encoded: b), son.jouer(id, x) else { return repondre(nil, "son illisible") }
        case "bruit":
            guard let b = d["son"] as? String, let x = Data(base64Encoded: b), son.bruit(x) else { return repondre(nil, "son illisible") }
        case "lire": son.lire(d["id"] as? Int ?? 0, d["texte"] as? String ?? "")
        case "taire": son.taire()
        case "microEtat": return repondre(Micro.pret, nil)
        case "microAutoriser": return Micro.autoriser { repondre($0, nil) }
        case "microOuvrir": return micro.ouvrir { e in e == nil ? repondre(true, nil) : repondre(nil, e) }
        case "microFermer": micro.fermer()
        case "microDebut": micro.debut(d["n"] as? Int ?? 0)
        case "microFin": micro.fin()
        case "sauver": if let t = d["json"] as? String { Sauvegarde.ecrire(t) }
        case "barre":
            barreClaire = d["claire"] as? Bool == true
            setNeedsStatusBarAppearanceUpdate()
        default: return repondre(nil, "message inconnu")
        }
        repondre(true, nil)
    }

    // MARK: Autorisations et navigation

    // iOS pose déjà sa propre question pour la caméra ; inutile d'en poser une seconde.
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.protocol == "gpsexamen" ? .grant : .deny)
    }

    func webView(_ webView: WKWebView, requestDeviceOrientationAndMotionPermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.protocol == "gpsexamen" ? .grant : .deny)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = action.request.url, u.scheme != "gpsexamen" else { return decisionHandler(.allow) }
        decisionHandler(.cancel)
        if u.scheme == "https" { UIApplication.shared.open(u) }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        position.arreter(); micro.fermer(); son.taire()
        UIApplication.shared.isIdleTimerDisabled = false
        webView.load(URLRequest(url: Self.accueil))
    }
}
