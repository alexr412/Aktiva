# Profil und Aktivitätenansicht

`ProfileOverview` stellt Identität, die drei Profilzahlen und den kompakten
Fortschritt dar. Daten, Bewertungen und die bestehenden Aktionen kommen weiterhin
aus der Profilseite. Bio, Avatar, Titel/Rahmen und die XP-Erklärung bleiben erreichbar.
Der Einladungslink verwendet unverändert `shareOrCopyReferralLink`.

Die Freunde-Vorschau zeigt bis zu vier Profile ohne horizontale Kartenleiste.
Die vollständige Liste sowie Kontakt- und Suchdialog bleiben über die Kopfzeile
erreichbar. Der Suchdialog wird auch bei einer leeren Freundesliste gerendert.

Die Aktivitätenansicht verwendet die flache App-Kopfzeile, ruhigere Filter-Chips
und einen kleineren Leerzustand. `CategoryFilters.appearance="quiet"` verändert
nur die Darstellung; Kategorien, Filterzustand und Abfragen bleiben identisch.
Die kompakte leere Radar-Karte ist auf diese Ansicht begrenzt. Einwilligung,
Standortfreigabe und Radar-Berechtigungen werden dadurch nicht verändert.

## Explore-Wischkarten und globale Statusanzeige

Explore behält den Kartenstapel mit Links-/Rechts-Wischen und den bisherigen
Aktionen. `ExploreCardContent` kapselt nur die Darstellung: vorhandene Fotos,
ansonsten die gemeinsamen Illustrationen, Termin, Ort und Teilnehmer.
Die gemeinsame App-Kopfzeile steht über der Desktop-Komposition. Auf kurzen
Bildschirmen kann der Inhalt scrollen, sodass Karten und Aktionen erreichbar bleiben.

`StatusBorder` verwendet die dezente Premium-Plakette der Startseite auf allen
Routen. Die zusätzliche leuchtende obere Leiste entfällt. Premium-Erkennung,
Status-Priorität und Admin-/Support-Ansichtswechsel bleiben unverändert.
