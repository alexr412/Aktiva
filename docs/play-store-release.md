# Activa Android – erster Release

Stand: 9. Dezember 2026. Diese Datei dokumentiert den vorbereiteten Testbuild;
sie ist keine Bestätigung, dass die öffentliche Play-Veröffentlichung freigegeben ist.

## Aktueller Prüfstand

- Die Hauptversion unter `https://aktiva-six.vercel.app/` wurde auf den neueren
  Stand der Testversion gebracht. Angemeldeter Spot-Abruf und gültige App-Check-
  Nachweise wurden dort geprüft; die öffentlichen Pflichtseiten sind erreichbar.
- Die 71 Backend-Funktionen und die geprüften Firestore-Regeln sind veröffentlicht.
  Anonyme Einzel- und Listenabrufe privater Aktivitäten werden abgewiesen.
- Am 1. Dezember wurde die neu gemeldete Windows-Sicherheitslücke in `cross-spawn`
  durch das gezielte Update von 7.0.6 auf 7.1.2 behoben. Beide Produktions-Audits
  (Web und Backend) melden danach null bekannte Sicherheitslücken. Die 33
  Release-Tests und die vollständige Typprüfung bestehen.
- Die sichtbaren App-Texte und die Android-Paketkennung sind auf **Activa** bzw.
  `app.activa.social` umgestellt. Das AAB und APK wurden mit der neuen Kennung
  signiert gebaut und geprüft. `https://www.activa-app.com/` ist veröffentlicht;
  HTTPS, Pflichtseiten, Einladungslinks samt Vorschaubildern und Android-Zuordnung
  wurden geprüft. Die bisherige Vercel-Adresse bleibt erreichbar.
- Die DNS-Zone bei Checkdomain enthält die von Vercel geforderte IPv4-Adresse
  und den `www`-CNAME. Nach der vom Betreiber bestätigten Kontaktvalidierung am
  5. Dezember zeigen die Registrierungsdaten wieder auf Checkdomain; einzelne
  Resolver lieferten bei der ersten Prüfung noch die vorherige Verifizierungsseite.
  Firebase-Anmeldung und App Check erlauben bereits `activa-app.com` und
  `www.activa-app.com`; die bestehenden Domains bleiben erhalten.
- Der Betreiber bestätigt die Erreichbarkeit und Google-Anmeldung am Handy im
  Browser. Mit der bisherigen Browserinstallation erschien bei der Übergabe
  hingegen ein weißer Bildschirm. Google-Popup-Rückleitungen verwenden deshalb
  die Firebase-Anmeldedomain außerhalb der App-Link-Bereiche; bisherige
  App-Domains in der Build-Konfiguration werden dorthin aufgelöst. Die erneute
  Prüfung mit installierter PWA und Android-App steht noch aus.
- Am 4. Dezember wurde außerdem `websocket-driver` in beiden Lockdateien gezielt
  auf 0.8.3 aktualisiert (GHSA-j7r2-xppq-m353). Die anschließenden Produktions-Audits
  für Web und Backend melden jeweils null bekannte Sicherheitslücken; Backend-Tests
  und Typprüfung bestehen.
- Die Play-App **Activa** ist angelegt und ein interner Release-Entwurf geöffnet.
  Der erste AAB-Upload wurde wegen Mindestversion API 23 abgewiesen. Der korrigierte
  Build 2 mit API 24 besteht Build, Lint, Bundletool-Prüfung und Signaturprüfung;
  Paketkennung, SDK-Versionen und Versionscode wurden direkt im fertigen AAB geprüft.
  Build 2 ist in der Play Console verarbeitet. Die Testerliste ist laut Bestätigung
  des Betreibers hinzugefügt und gespeichert. Die Veröffentlichung des internen
  Releases und die Prüfung auf einem echten Android-Gerät sind noch nicht bestätigt.
- Geoapify: Der neu hinterlegte Schlüssel besteht den freigegebenen Geocoding-Test
  (HTTP 200). `secureCreateActivity` wurde gezielt neu bereitgestellt und verwendet
  die aktive Secret-Version 2. Die Website und Importscripte lesen ausschließlich
  `GEOAPIFY_API_KEY`; der Rückgriff auf die öffentliche Variable wurde entfernt.
  Die Rotation ist erst nach Prüfung der neuen Web-Deployments und Sperrung der
  alten Anbieterschlüssel abgeschlossen; siehe [Rotationsablauf](geoapify-key-rotation.md).

## Festgelegte Version

- Mindestalter: **16 Jahre**. Das Geburtsdatum wird bei Registrierung, Onboarding
  und fehlenden Angaben bestehender Konten abgefragt. Dies ist eine Selbstauskunft.
- Kostenloser Start. Premium-Käufe liefern keinen erfolgreichen Kauf zurück;
  im Upgrade-Dialog werden keine kostenpflichtigen Angebote angezeigt.
- Neuer Web-Ursprung: `https://www.activa-app.com/` (`activa-app.com` leitet dorthin).
- Bisheriger Web-Ursprung während der Umstellung: `https://aktiva-six.vercel.app/`.
- Android-Paket: `app.activa.social`, Version `1.0.0`, Versionscode `2`.
- Android API 36, Mindestversion API 24 (Android 7.0). Trusted Web Activity mit Chrome/Custom Tabs.
  Der automatische Google-Play-Schutz hat den ersten Upload mit Mindestversion
  API 23 abgewiesen; Build 2 erfüllt dessen Anforderung von mindestens API 24.
- Die Paketkennung vor dem ersten Play-Upload prüfen: Nach Veröffentlichung kann
  sie für dieselbe Play-App nicht mehr geändert werden.

## Android-Build und Signierung

```powershell
# Nur beim ersten Mal; ersetzt niemals einen vorhandenen Schlüssel.
.\scripts\build-android-release.ps1 -InitializeUploadKey
# Alle weiteren Builds:
.\scripts\build-android-release.ps1
```

Voraussetzungen: JDK 17 oder neuer, Android SDK, `android/local.properties` mit
lokalem SDK-Pfad. Gradle-Wrapper und dessen Prüfsumme sind im Repository enthalten.

Ergebnisse:

- Play-Upload: `android/app/build/outputs/bundle/release/app-release.aab`
- Direkter Gerätetest: `android/app/build/outputs/apk/release/app-release.apk`
- Lint: `android/app/build/reports/lint-results-release.html`

`/.release-secrets/` enthält den Uploadschlüssel und die zugehörigen Kennwörter.
Beide Dateien zusammen sicher außerhalb des Rechners sichern. Sie sind aus Git
ausgeschlossen und dürfen weder in ein Ticket noch in den Store hochgeladen werden.

`public/.well-known/assetlinks.json` enthält die öffentlichen Fingerabdrücke des
Uploadzertifikats und des von Google Play bereitgestellten App-Signaturzertifikats.
Der zusätzliche Play-Fingerabdruck wurde am 7. Dezember aus dem Digital-Asset-Links-
Snippet der Play Console für `app.activa.social` übernommen. Der Uploadschlüssel
allein reicht für die aus dem Store installierte App nicht aus. Die Zuordnung
muss außerdem mit einer tatsächlich aus Play installierten App geprüft werden.

## Entwurf für den Store-Eintrag

Name: **Activa**

Kurzbeschreibung:

> Entdecke Orte, plane gemeinsame Aktivitäten und lerne neue Leute kennen.

Beschreibung:

> Etwas unternehmen macht zusammen mehr Spaß. Mit Activa entdeckst du Orte in
> deiner Umgebung und findest Ideen für gemeinsame Freizeitaktivitäten.
>
> Suche nach Cafés, Parks und Freizeitangeboten. Plane ein Treffen mit Ort und
> Termin oder schließe dich einer vorhandenen Aktivität an. Im gemeinsamen Chat
> könnt ihr die Details besprechen. Lieblingsorte kannst du speichern und in
> persönlichen Listen sammeln.
>
> Der erste kuratierte Stadtkatalog startet in Bremerhaven. Die Verfügbarkeit und
> Qualität von Ortsdaten kann je nach Region variieren. Illustrationen zeigen
> beispielhafte Aktivitäten und sind keine Fotos der konkreten Orte.
>
> Activa ist ab 16 Jahren verfügbar und startet kostenlos. Standortzugriff ist
> für Vorschläge in deiner Nähe vorgesehen; du kannst auch eine Stadt auswählen.
> Triff neue Personen zunächst an einem öffentlichen Ort.

Kategorie-Vorschlag: Soziale Netzwerke. Die endgültige Auswahl und sämtliche
Play-Erklärungen müssen zum tatsächlich ausgelieferten Funktionsumfang passen.

## Öffentliche Pflichtinformationen

- Datenschutz: `https://www.activa-app.com/privacy`
- Konto-/Datenlöschung: `https://www.activa-app.com/privacy?view=delete-account#konto-loeschen`
- Kinderschutzstandards: `https://www.activa-app.com/terms?view=child-safety#kinderschutz`
- Nutzungsbedingungen: `https://www.activa-app.com/terms`
- Support: `roetzbusiness@gmail.com`

Die Texte benötigen die abschließende Prüfung des Betreibers. Insbesondere
Aufbewahrungsfristen, internationale Verarbeitung, Auskunft/Löschung und der
praktische Ablauf von Missbrauchs-/Kinderschutzmeldungen müssen stimmen.
Gemeinsame Chatverläufe und historische Aktivitätsaufzeichnungen werden noch
nicht vollständig automatisch gelöscht; die öffentliche Löschinformation nennt
deshalb zusätzlich den Kontakt zur Prüfung zugehöriger Daten.

## Vor dem öffentlichen Release noch erforderlich

1. Auf einem echten Android-Gerät prüfen: Google-Anmeldung, Altersabfrage,
   Standortfreigabe und manuelle Stadtwahl, Spots/Filter, Treffen erstellen und
   beitreten, Chat, Melden/Blockieren, Speichern/Listen, Abmelden und Kontolöschung
   mit einem ausdrücklich dafür angelegten Testkonto.
2. Signiertes AAB zuerst in den internen Play-Test hochladen und den
   Pre-Launch-Bericht auswerten. Die ergänzte Play-App-Signatur in `assetlinks.json`
   auf dem echten Gerät überprüfen.
3. Play-Eintrag vervollständigen: echtes App-Icon, Feature-Grafik, aktuelle
   Smartphone-Screenshots, Kontakt, Länder und kostenloser Preis.
4. Zielgruppe 16–17 und Erwachsene sowie IARC-Fragebogen, Datensicherheit,
   App-Zugriff und Kinderschutzangaben anhand des Codes und der tatsächlichen
   Betriebsabläufe prüfen. Die Inhaltsbewertung wird vom Fragebogen bestimmt;
   das Mindestalter allein ist keine IARC/PEGI-Einstufung.
5. Die Play Console verlangt für dieses persönliche Entwicklerkonto einen
   geschlossenen Test mit mindestens 12 angemeldeten Testern über 14 ununterbrochene
   Tage. Anschließend den Produktionszugang beantragen.
6. Die [begonnene Geoapify-Rotation](geoapify-key-rotation.md) abschließen: neue
   Web-Deployments mit serverseitigem Schlüssel prüfen, die alte öffentliche
   Vercel-Variable entfernen und nicht mehr benötigte Anbieterschlüssel sperren.
7. App Check nach Prüfung echter Web-/Android-Anfragen von Beobachtung auf
   Durchsetzung umstellen. Preview und öffentliche Einladungslinks getrennt prüfen.

## Serveridentität

`scripts/configure-vercel-firebase-identity.cjs` zeigt ohne `--apply` einen Plan.
Die freigegebene OIDC-Anbindung erlaubt ausschließlich Vercel-Projekt `aktiva`
in Production und Preview den Zugriff als `activa-vercel-api`. Die benutzerdefinierte
Rolle umfasst Firestore Lesen/Anlegen/Ändern und `firebaseauth.users.get` für
Widerrufsprüfungen. Es gibt keine privaten Service-Account-Schlüssel und keine
Lösch-, Benutzerverwaltungs- oder IAM-Verwaltungsrechte dieser Serveridentität.

Vercel-Konfiguration: `FIREBASE_WIF_AUDIENCE` und
`FIREBASE_WIF_SERVICE_ACCOUNT`; beide enthalten öffentliche Identitätsmetadaten.
API-Routen prüfen zusätzlich die Anmeldung und verteilen Zugriffslimits über
Firestore. Bei einem Ausfall wird der kostenpflichtige Providerzugriff abgewiesen.

## Nachweise

- Web-Produktionsabhängigkeiten: `npm audit --omit=dev`.
- Backend-Abhängigkeiten: frisches `npm ci` im isolierten Paket und Audit.
- `npm run test:release`, OIDC- und Kontolöschtests, App-Check-, Discovery- und
  Backend-Tests; Sicherheitsregressionen im Firestore-Emulator.
- Next-Produktionsbuild und Android `bundleRelease assembleRelease lintRelease`.
- APK-Signatur mit `apksigner verify`, Bundle-Signatur mit `jarsigner -verify`.

Quellen für die noch zu prüfenden Store-Vorgaben:

- https://support.google.com/googleplay/android-developer/answer/14151465
- https://support.google.com/googleplay/android-developer/answer/13327111
- https://support.google.com/googleplay/android-developer/answer/14747720
- https://developer.android.com/google/play/requirements/target-sdk
