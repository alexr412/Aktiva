# Feed und Spot-Moderation

## Standard-Feed

Im ungefilterten Modus „Empfohlen“ wiederholt sich je acht Spots die Mischung:
sechs Aktivitäten, ein Natur-/Kulturziel und ein Gastronomieangebot. Explizite
Kategorien, weitere Filter, ausgeblendete Kategorien, Textsuche oder die Sortierung
nach Entfernung schalten diese Mischung ab. Der gewählte Radius gilt immer.
Fehlende Gruppen werden mit verfügbaren Orten aufgefüllt; es entstehen keine Duplikate.
Allgemeine Sporthallen, Stadien, einzelne Sportplätze und Spielplätze füllen diese
bevorzugten Plätze nicht auf, solange Freizeitangebote, Natur-/Kulturziele oder
Gastronomie verfügbar sind. In einer ausdrücklich gewählten Kategorie bleiben
sie unverändert auffindbar.
Unterschiedlich benannte Freizeit-, Gastronomie- und Kulturangebote werden nicht
allein wegen derselben Adresse zusammengelegt. Zum Beispiel bleiben Minigolf,
Trampolinpark und Restaurant eines Freizeitkomplexes eigenständige Ziele.

Veröffentlichte Stadtkataloge werden standardmäßig verwendet; nur der explizite
Wert `NEXT_PUBLIC_SPOT_CATALOGS_ENABLED=false` schaltet sie ab. Fehlt ein passender
Katalog oder ist er nicht lesbar, bleibt die Anbieterabfrage verfügbar. Im
Standardfeed gelangt der vollständige bereits heruntergeladene Ortsbestand in
die Sortierung. Die Begrenzung auf sichtbare Karten erfolgt danach; entfernte
Freizeitangebote werden nicht mehr vorab durch die nächsten 50 Orte verdrängt.

Alle relevanten Tags werden unabhängig von ihrer Reihenfolge ausgewertet.
Konkrete Aktivitäten haben Vorrang vor ergänzenden Restaurant- oder Park-Tags.
Innerhalb der Aktivitäten rotieren vergleichbar geeignete Angebotsarten. Die
Abwechslung zieht stark abgelehnte Orte nicht allein wegen ihrer seltenen Kategorie vor.

Die sechs Bremerhaven-Empfehlungen durchlaufen Filter, Stimmengewichtung und
Ranking. Es gibt keine nachträglich fest vorangestellte Gastronomieliste mehr.
Manuelle Empfehlungen erhalten einen begrenzten Bonus und das Label „Activa-Tipp“.
Ein explizites Entfernen des Tipps durch einen Admin überschreibt auch die Vorgabe.

## Qualität, Namen und Feedback

Namenlose Flächen, Platzhalternamen und reine Verwaltungseinträge werden verworfen.
Explizit stillgelegte/abgerissene und privat gesperrte Orte werden auch bei
veralteten Freizeit-Tags verworfen. Bezahlangebote mit Zugang für Kunden bleiben erhalten.
Eindeutig belegte Einrichtungen können aus Ortsart und Straße einen verständlichen
Titel erhalten. Spielplätze und Sportplätze zeigen ihre Ortsart im Titel; vorhandene
Eigennamen bleiben Bestandteil des Titels. IDs werden dadurch nicht geändert.

Community-Stimmen verwenden die tatsächlichen Like-/Dislike-Zahlen, unabhängig
von früheren Admin-Stimmengewichten. Der geglättete Multiplikator reicht von
0,4 bis 1,2: starke Ablehnung kann den Wert um knapp 60 % reduzieren, Zustimmung
um knapp 20 % erhöhen. Die Community kann weder den Qualitätsfilter noch eine
globale Sperre überschreiben.

## Admin-Prüfung und globale Sperren

- Ab mindestens 20 Stimmen und mindestens 80 % Dislikes wird ein Spot zur Prüfung
  vorgemerkt. Der Fall 1 Like / 1.000 Dislikes wird erfasst. Stimmen allein sperren
  keinen Spot automatisch.
- Ein Firestore-Trigger aktualisiert die Prüfliste. Die Admin-Seite überprüft auch
  bereits vorhandene kritische Bewertungen in fortsetzbaren Gruppen von 100.
- Unter `/admin/spots` kann ein aktiver Admin oder Superadmin einen Spot behalten,
  mit Begründung global sperren oder wieder freigeben. Nach „behalten“ wird der
  Fall bei weiterhin kritischem Verhältnis ab zehn zusätzlichen Dislikes erneut geöffnet.
- Im Spot-Menü gibt es für Admins „Spot verwalten“, einschließlich Sperre und
  manueller Empfehlung, auch für bisher unbewertete Spots.
- Entscheidungen laufen ausschließlich über eine serverseitig geprüfte Callable
  und werden atomar mit Audit-Eintrag gespeichert. Direkte Client-Schreibzugriffe
  auf `place_feed_policies` und `place_moderation_reviews` sind gesperrt.
- Die öffentliche Policy enthält nur Ortsmetadaten und Sichtbarkeits-/Tipp-Flags.
  Interne Begründungen und Entscheider stehen ausschließlich in Admin-Dokumenten.
- Eine gemeinsame Echtzeit-Abfrage filtert auch lokale Caches, Kataloge, Favoriten,
  Karte und öffentliche Aktivitätsvorschläge. Neben IDs werden gleichnamige Orte
  derselben Art innerhalb von 100 Metern abgeglichen. Eigene Chatverläufe und
  historische Aktivitäten werden dadurch nicht gelöscht.
- Vor einer frischen Serverbestätigung der Policy werden keine Spots angezeigt.

## Auslieferung und Prüfungen

Zuerst die Firestore-Regeln sowie `onPlaceFeedbackWritten`, `adminModeratePlace`
und `adminListPlaceModeration` bereitstellen, anschließend die Website.

`npm run test:feed-policy`, die bestehenden Ranking-/Feed-Tests und
`npm run test:release` prüfen Auswahl, Namen, Feedback und serverseitige Entscheidungen.
`npm run test:security-regression` prüft zusätzlich mit synthetischen Daten im lokalen
Firestore-Emulator echte Regeln, Transaktionen und die verweigerte Rechteausweitung.
