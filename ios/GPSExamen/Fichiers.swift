import Foundation
import WebKit

/// Sert à l'interface les fichiers embarqués dans l'app, sans passer par Internet.
final class Fichiers: NSObject, WKURLSchemeHandler {
    private static let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "json": "application/json", "png": "image/png", "webmanifest": "application/manifest+json"]
    private let racine = Bundle.main.bundleURL.appendingPathComponent("web", isDirectory: true).standardizedFileURL

    func webView(_ webView: WKWebView, start tache: WKURLSchemeTask) {
        guard let url = tache.request.url else { return tache.didFailWithError(URLError(.badURL)) }
        let f = racine.appendingPathComponent(url.path).standardizedFileURL
        let donnees = f.path.hasPrefix(racine.path + "/") ? try? Data(contentsOf: f) : nil
        let entetes = ["Content-Type": Self.types[f.pathExtension] ?? "application/octet-stream", "Content-Length": String(donnees?.count ?? 0), "Cache-Control": "no-store"]
        tache.didReceive(HTTPURLResponse(url: url, statusCode: donnees == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: entetes)!)
        tache.didReceive(donnees ?? Data())
        tache.didFinish()
    }

    func webView(_ webView: WKWebView, stop tache: WKURLSchemeTask) {}
}

/// Copie des réglages et des comptes rendus, gardée sur l'iPhone dans le dossier privé de l'app.
enum Sauvegarde {
    private static let fichier = URL.applicationSupportDirectory.appendingPathComponent("reglages.json")

    static func lire() -> String? {
        guard let d = try? Data(contentsOf: fichier), let o = try? JSONSerialization.jsonObject(with: d) as? [String: String], !o.isEmpty else { return nil }
        return (try? JSONSerialization.data(withJSONObject: o)).flatMap { String(data: $0, encoding: .utf8) }
    }

    static func ecrire(_ json: String) {
        try? FileManager.default.createDirectory(at: .applicationSupportDirectory, withIntermediateDirectories: true)
        try? Data(json.utf8).write(to: fichier, options: .atomic)
    }
}
