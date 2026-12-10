# Gemeinsame Treffen-Info

Der Chat-Kopf mit Name und Info-Symbol öffnet den mittigen `RoomInfoDialog`.
Die zusätzliche Drei-Punkte-Schaltfläche im Chat-Kopf entfällt.
Die vorher getrennten Komponenten `ChatInfoSheet` und `RoomInfoSheet` entfallen.
Ort, Termin, Beitrittsregeln, Mitglieder und Aktionen werden einmal dargestellt.
Auf kleinen Bildschirmen scrollt der Inhalt innerhalb des Fensters; die Aktionen
bleiben am unteren Fensterrand erreichbar.

Die Mitgliedschaft richtet sich nach `chat.participantIds`. Profildaten aus Chat
und Aktivität ergänzen diese IDs, bestimmen aber nicht die Anzahl. Fehlende
Host-Details können aus der Aktivität und das eigene Profil aus dem Auth-Kontext
ergänzt werden. Ausgetretene Mitglieder werden nicht aus alten Detailobjekten
wiederhergestellt. Fehlende Bewertungen werden über die bestehende, authentifizierte
`getPublicProfile`-Schnittstelle gelesen, die Profilsperren berücksichtigt;
ohne belegte Bewertung wird kein Fünf-Sterne-Wert erfunden.

Die bestehenden Serverfunktionen für Verlassen, Entfernen, Bestätigen und
Abschließen bleiben unverändert. Nur der aktuelle Host bekommt die Abschlussaktion
für ein begonnenes, noch aktives Treffen. Vergangene Termine können damit weiterhin
abgeschlossen werden. Abgesagte, gesperrte und abgeschlossene Treffen erhalten
keine Einladung oder erneute Abschlussaktion.

`npm run test:room-activity` prüft Zeitstatus, Mitgliedschaft, Host-Fallback,
Beitrittsregeln und die verfügbaren Aktionen.
