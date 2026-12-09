# Geoapify-Schlüsselrotation

Stand: 9. Dezember 2026. Hier stehen ausschließlich Konfigurationsnamen und
Prüfergebnisse, keine Schlüsselwerte.

## Code und Firebase

- Web-Gateway und Katalog-Importscripte lesen ausschließlich `GEOAPIFY_API_KEY`.
  `NEXT_PUBLIC_GEOAPIFY_API_KEY` wird nicht mehr als Ersatz verwendet.
- Der historische Schlüssel wurde aus `docs/blueprint.md` entfernt. Er bleibt
  in älteren Git-Ständen enthalten und muss deshalb beim Anbieter gesperrt werden.
- Ein ausdrücklich freigegebener Geocoding-Test für Bremerhaven mit dem neu
  hinterlegten Secret war erfolgreich (HTTP 200). Der Wert wurde weder ausgegeben
  noch in einer Datei gespeichert.
- Google Cloud: Projekt `activa-444220`, Secret `GEOAPIFY_API_KEY`, Version **2**
  ist aktiv. Die Funktion `secureCreateActivity` in `us-central1` wurde gezielt
  neu bereitgestellt; ihre Laufzeitkonfiguration verweist nachweislich auf Version 2.
- Die fünf Tests der Schlüsselkonfiguration sind Teil von `npm run test:release`.
  Fehlende oder leere private Werte dürfen die öffentliche Variable nicht nutzen.

## Vercel und abschließende Prüfung

Projekt: `aktiva`. Hauptadresse: `https://www.activa-app.com/`.

1. `GEOAPIFY_API_KEY` als **Secret** in Production und Preview speichern.
   Production und Preview sind vom Betreiber als gespeichert bestätigt.
2. Beide Umgebungen neu bereitstellen. Bereits laufende Deployments übernehmen
   geänderte Umgebungsvariablen nicht automatisch.
3. Angemeldet eine bisher nicht verwendete Stadt suchen und Spots laden. Auch
   Preview prüfen: Bereits gespeicherte Antworten allein belegen keinen gültigen
   Provider-Schlüssel. Nicht angemeldete Gateway-Anfragen müssen abgewiesen werden.
4. `NEXT_PUBLIC_GEOAPIFY_API_KEY` aus den Vercel-Umgebungen entfernen und neu
   bereitstellen. Den privaten Wert niemals unter dem öffentlichen Namen speichern.
   Die Entfernung aus allen Umgebungen ist vom Betreiber bestätigt. Die danach
   neu gestarteten Deployments und die angemeldete Suche sind noch zu prüfen.
5. Wenn alle Verbraucher geprüft sind, die alten Geoapify-Schlüssel beim Anbieter
   entfernen. Ein zweiter alter Schlüssel darf erst entfernt werden, wenn seine
   bisherige Verwendung geklärt ist. Allein eine Codeänderung widerruft keinen Schlüssel.

Die vorherige Secret-Version bleibt während der Umstellung erhalten. Hierfür
keine automatischen Secret-Bereinigungsbefehle ausführen. Lokale Katalog-Importe
benötigen bei ihrem nächsten Lauf ebenfalls die private Umgebungsvariable;
Schlüssel nicht in Befehlsargumenten oder versionierten Dateien hinterlegen.

Referenzen: [Vercel-Umgebungsvariablen](https://vercel.com/docs/environment-variables/managing-environment-variables),
[Firebase-Secrets](https://firebase.google.com/docs/functions/config-env?gen=2nd#managing_secrets),
[Geoapify-Schlüsselverwaltung](https://myprojects.geoapify.com/help/api-keys/).
