import CoreLocation

/// GPS de l'iPhone, réglé pour la conduite. Il ne tourne que pendant un trajet.
final class Position: NSObject, CLLocationManagerDelegate {
    var recue: ([String: Any]) -> Void = { _ in }
    /// 1 : accès refusé, 2 : position indisponible (mêmes codes que dans un navigateur)
    var erreur: (Int) -> Void = { _ in }
    private let gestion = CLLocationManager()
    private var actif = false

    override init() {
        super.init()
        gestion.delegate = self
        gestion.desiredAccuracy = kCLLocationAccuracyBestForNavigation
        gestion.activityType = .automotiveNavigation
        gestion.distanceFilter = kCLDistanceFilterNone
        gestion.pausesLocationUpdatesAutomatically = false
    }

    func demarrer() { actif = true; essayer() }
    func arreter() { actif = false; gestion.stopUpdatingLocation() }

    private func essayer() {
        guard actif else { return }
        switch gestion.authorizationStatus {
        case .notDetermined: gestion.requestWhenInUseAuthorization()
        case .denied, .restricted: actif = false; erreur(1)
        default: gestion.startUpdatingLocation()
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) { essayer() }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations positions: [CLLocation]) {
        guard actif else { return }
        for p in positions where p.horizontalAccuracy >= 0 && -p.timestamp.timeIntervalSinceNow < 5 {
            recue(["lat": p.coordinate.latitude, "lon": p.coordinate.longitude, "precision": p.horizontalAccuracy,
                   "vitesse": p.speed >= 0 ? p.speed as Any : NSNull(), "cap": p.course >= 0 ? p.course as Any : NSNull(),
                   "t": (p.timestamp.timeIntervalSince1970 * 1000).rounded()])
        }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError e: Error) {
        guard actif else { return }
        // Un refus arrive aussi par locationManagerDidChangeAuthorization ; « position inconnue » est passager, le GPS continue de chercher.
        if (e as? CLError)?.code != .denied { erreur(2) }
    }
}
