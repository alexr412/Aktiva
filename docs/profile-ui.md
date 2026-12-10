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
