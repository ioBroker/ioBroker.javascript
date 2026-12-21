# Funktionspläne (FBD)

Ein Funktionsplan ist Logik aus Bausteinen, so wie eine SPS in CFC programmiert wird: Timer, Flipflops, Vergleiche
und Arithmetik, verbunden mit ioBroker-Datenpunkten. Er ist für Logik gedacht, die dauerhaft läuft - Verzögerungen,
Selbsthaltungen, Schwellwerte - und für Nutzer, die diese Art aus der SPS-Welt kennen. Wer auf ein einzelnes Ereignis
reagieren will, ist mit Blockly oder Rules meist einfacher unterwegs.

Beim Speichern wird der Plan in JavaScript übersetzt und läuft wie jedes andere Skript dieses Adapters.

## Einen Plan anlegen

Ein neues Skript hinzufügen und **Funktionsplan** wählen. Der Editor hat drei Bereiche:

- **Palette** (links), mit einer Suche und drei Reitern:
  - **Blöcke**: die Bausteine nach Kategorien - auf die Fläche ziehen oder anklicken. Eine Kategorie klappt mit
    einem Klick auf ihren Namen auf und zu.
  - **Variablen**: die Datenpunkte, die der Plan liest und schreibt; ein Klick zeigt den Baustein.
  - **Favoriten**: die Bausteine, die mit dem Stern markiert sind - er erscheint, wenn die Maus über einem Baustein
    steht.
- **Fläche**: einen Ausgang (rechts am Baustein) mit einem Eingang (links) verbinden. Nur passende Typen lassen
  sich verbinden - die Farbe eines Anschlusses zeigt seinen Typ; wird eine Verbindung auf einem unpassenden
  Anschluss losgelassen, steht oben, warum. Ein Eingang nimmt genau eine Verbindung. `Entf` löscht das Ausgewählte.
- **Eigenschaften** (rechts): **Eigenschaften** zeigt die Einstellungen des gewählten Bausteins in Abschnitten, die
  auf- und zuklappen - Allgemein (Instanzname, Typ, ein Kommentar), Parameter, Eingänge und bei Timern, Flipflops,
  Flanken und Regelungsbausteinen eine **Vorschau**: ein Zeitdiagramm des Bausteins mit seinen Werten, bei
  `CHARCURVE` die Kennlinie.
  **Dokumentation** beschreibt den Baustein und seine Anschlüsse. Ist nichts gewählt: die Einstellungen des Plans
  und die Tastenkürzel.

Ein Baustein zeigt das Wichtige direkt in sich: den Datenpunkt, den er liest oder schreibt, den Wert eines `CONST`
und die Werte der Eingänge, die nicht verbunden sind - sie lassen sich gleich dort ändern: Ein Klick schaltet ein
BOOL um, alles andere wird eingetippt und mit `Enter` übernommen. Im Kopf eines Bausteins zeigt das Zahnrad seine
Eigenschaften, das Menü `⋮` dupliziert oder löscht ihn (online auch: Haltepunkt; bei einem eigenen Baustein:
Innenansicht). Die Pin-Nadel links vom Zahnrad (unter der Maus oder am ausgewählten Baustein) fixiert ihn, siehe
**Automatisch anordnen**.

Probleme stehen unten auf der Fläche; ein Klick wählt den Baustein aus. Ein Plan mit Fehlern lässt sich speichern,
sein Skript läuft aber nicht, sondern meldet die Fehler im Protokoll.

Der Knopf **FBD → JS** zeigt den erzeugten Code.

Bearbeiten geht wie gewohnt: `Strg+Z` / `Strg+Y` (oder die Knöpfe der Werkzeugleiste) machen rückgängig und
wiederholen, `Strg+C`, `Strg+X` und `Strg+V` kopieren, schneiden aus und fügen die ausgewählten Bausteine samt der
Verbindungen zwischen ihnen ein - auch in einen anderen Plan. Eingefügte Bausteine bekommen neue IDs und, wo der
alte Name vergeben ist, neue Namen.

**Verbindung umhängen**: Eine Verbindung lässt sich an ihrem Eingang anfassen - am verbundenen Eingang selbst oder
kurz davor - und auf einen anderen Eingang ziehen. Sie behält ihren Ausgang, ihre Verbindungsmarke und ihren Namen, und
es gelten dieselben Prüfungen wie für eine neue Verbindung (eine CONST nimmt den Typ des neuen Eingangs an). Wird sie
dort losgelassen, wo kein Eingang ist, wird sie gelöscht; ein bloßer Klick auf sie löscht nichts. Beides ist ein
Schritt für `Strg+Z`.

Die Leiste über der Fläche zeigt den Plan (und den Pfad in eine Instanz hinein) und hat die Werkzeuge:

- den Zoom: kleiner, der Zoom (ein Klick: 100 %), größer
- **Automatisch anordnen** stellt die Bausteine in Spalten entlang des Datenflusses auf: Eingänge links, Ausgänge
  rechts, jeder Baustein auf der Höhe der Bausteine, mit denen er verbunden ist. Kommentare bleiben, wo sie sind.
  `Strg+Z` nimmt es zurück. **Fixierte** Bausteine bleiben, wo sie sind: Ihre Spalte richtet sich nach ihnen, die
  anderen Bausteine stellen sich auf ihre Höhe, aber nie auf sie. So lässt sich ein Plan einmal anordnen, von Hand
  lesbar zurechtrücken und fixieren; später hinzugekommene Bausteine kommen dann um die fixierten herum. Fixiert wird
  mit der Pin-Nadel im Kopf des Bausteins, im Menü `⋮` oder in den Eigenschaften; sind mehrere Bausteine ausgewählt,
  fixiert oder löst die Nadel alle. Von Hand lässt sich ein fixierter Baustein weiter verschieben, und Kopien sind
  nicht fixiert.
- **Im Plan suchen** (`Strg+F`) findet Bausteine nach Instanzname, Typ, Datenpunkt oder anderem Parameter, Kommentare
  nach ihrem Text. `Enter` geht zum nächsten Treffer, `Umschalt+Enter` zum vorigen, `Esc` schließt die Suche.
- **Raster** an oder aus (mit Raster rasten die Bausteine ein), und Verbindungen als Kurven oder rechtwinklig wie in
  CFC - beides merkt sich der Browser, nicht der Plan
- rechts die Onlineansicht, siehe unten

**Verbindungsmarken**: Eine Verbindung quer durch den Plan lässt sich statt als Linie als Marke an beiden Enden
zeigen - Verbindung auswählen und in ihren Eigenschaften **Als Verbindungsmarke zeigen** einschalten. Beide Marken
zeigen den Namen des Bausteins, von dem die Verbindung kommt, oder einen eigenen. Ein Doppelklick auf eine Marke
springt zum anderen Ende. Nur die Darstellung ändert sich, die Verbindung wirkt wie zuvor.

## Onlineansicht

**Online** (rechts in der Leiste über der Fläche) zeigt die Werte des laufenden Plans: an jedem Ausgang,
BOOL-Leitungen grün (`TRUE`) oder grau (`FALSE`), andere Leitungen mit ihrem Wert am Eingang, zu dem sie führen. Neben oder unter dem
Knopf stehen:

- der Zykluszähler - er bleibt stehen, wenn der Plan nicht mehr rechnet
- eine Warnung, wenn keine Daten kommen (das Skript läuft nicht, oder seine Instanz ist gestoppt)
- ein Hinweis, wenn der Plan nach dem Speichern geändert wurde: Die Werte gehören zur gespeicherten Fassung
- ein Hinweis, wenn Datenpunkte von `STATE_OUT`-Bausteinen einen anderen Wert haben, als der Plan geschrieben hat -
  jemand anderes hat sie geändert. Diese Bausteine sind orange umrandet und zeigen den Wert des Datenpunkts neben
  seiner ID; der Tooltip erklärt es

Schlägt ein Zyklus fehl, wird der Baustein, dessen Code fehlschlug, rot umrandet und der Fehler unten links
aufgeführt; auch das Protokoll nennt den Baustein (`Error in the function block diagram in block b7: ...`).

Die Werte fließen nur, solange ein Editor den Plan online zeigt: Der Editor fragt alle 10 s beim Adapter an, nach
30 s ohne Anfrage hört der Plan auf zu senden. Es kommen höchstens vier Aktualisierungen pro Sekunde, jede nur mit den
geänderten Werten. Ein Plan, der vor dieser Version gespeichert wurde, zeigt den Zykluszähler, aber keine Werte -
einmal speichern.

### In eine Instanz hinein

Ein Doppelklick auf eine Instanz eines eigenen Bausteins (oder **Innenansicht** in ihren Eigenschaften) zeigt den
Plan des Bausteins - so, wie dieser Plan ihn mitführt, nur lesbar - und online mit den Werten genau dieser Instanz.
Eine Instanz darin öffnet sich genauso; der Pfad oben links führt zurück, ebenso `Esc`. Werte im Inneren lassen sich
erzwingen; Haltepunkte werden im Plan selbst gesetzt. Die Werte im Inneren brauchen einen Plan, der mit dieser
Version gespeichert wurde.

### Werte erzwingen, Haltepunkte, Einzelschritte

Solange der Plan online gezeigt wird, lässt er sich steuern:

- **Erzwingen**: einen Baustein (oder eine Verbindung) auswählen - die Eigenschaften zeigen seine Ausgänge mit ihren
  Werten. **TRUE** / **FALSE** oder ein Wert und **Erzwingen** halten den Ausgang auf diesem Wert, gleich was der
  Baustein rechnet; die Bausteine dahinter und die Datenpunkte, die der Plan schreibt, bekommen den erzwungenen Wert.
  Ein erzwungener Wert ist orange umrandet; **Freigeben** lässt ihn los.
- **Haltepunkte**: der Punkt oben links an einem Baustein, `F9` oder **Haltepunkt** in seinen Eigenschaften. Der
  Plan hält vor diesem Baustein an; der Baustein, der als nächster läuft, ist gelb umrandet, und die Werte zeigen, wie
  weit der Zyklus kam.
- Die Knöpfe links von **Online**: **Anhalten** / **Fortsetzen** (`F8`), **Ein Zyklus** und **Ein Baustein** (`F10`).
  Solange der Plan wartet, warten auch die Änderungen seiner Eingänge. Ein Zyklus von Hand rechnet mit einer
  Zykluszeit als vergangener Zeit - Timer verhalten sich so, wie sie es täten, egal wie lange der Plan wartete.

Das alles endet mit der Onlineansicht: Schaltet der Editor sie aus, wird er geschlossen oder verschwindet er (30 s
ohne Anfrage), gibt die Laufzeit die erzwungenen Werte frei, entfernt die Haltepunkte und läuft weiter - und
protokolliert das. Beim Speichern des Plans bleiben erzwungene Werte und Haltepunkte erhalten, solange die
Onlineansicht offen ist. Haltepunkte und Einzelschritte brauchen einen Plan, der mit dieser Version gespeichert
wurde; ein älterer lässt sich schon erzwingen und anhalten.

**Vorsicht:** Ein erzwungener Wert wirkt auf echte Geräte - der Plan schreibt seine Datenpunkte damit.

## Bausteine

| Kategorie  | Bausteine                                                        |
|------------|------------------------------------------------------------------|
| ioBroker   | `STATE_IN`, `STATE_OUT`, `CONST`                                 |
| Logik      | `AND`, `OR`, `XOR`, `NOT`                                        |
| Speicher   | `RS`, `SR`, `R_TRIG`, `F_TRIG`                                   |
| Zeit       | `TON`, `TOF`, `TP`, `BLINK`                                      |
| Zähler     | `CTU`, `CTD`, `CTUD`                                             |
| Vergleich  | `GT`, `GE`, `LT`, `LE`, `EQ`, `NE`                               |
| Auswahl    | `SEL`, `MUX`, `LIMIT`                                            |
| Arithmetik | `ADD`, `SUB`, `MUL`, `DIV`, `MIN`, `MAX`, `AVG`, `PLAUS`, `ROUND` |
| Umwandlung | `TO_BOOL`, `TO_INT`, `TO_REAL`, `TO_TIME`, `TO_STRING`, `CONCAT` |
| Regelung   | `HYST`, `RAMP`, `PT1`, `PID`, `CHARCURVE`                        |
| Kalender   | `CLOCK`, `TIMEWINDOW`, `SCHEDULE`, `ASTRO`                       |
| Meldungen  | `LOG`, `NOTIFY`, `SENDTO`                                         |
| Experte    | `JS`                                                             |

Namen und Verhalten folgen IEC 61131-3. `AND`, `OR`, `XOR`, `ADD`, `MUL`, `MIN`, `MAX`, `AVG`, `PLAUS` und `CONCAT`
haben 2 bis 16 Eingänge. Zeiten werden wie `500ms`, `2s`, `1m30s` oder `T#2s` eingegeben, Uhrzeiten wie `08:30`.

Mittelwert und Plausibilitätsprüfung:

- `AVG` - `OUT` ist der arithmetische Mittelwert der Eingänge.
- `PLAUS` - Plausibilitätsprüfung, z. B. für mehrere Temperaturfühler, von denen einer einen Drahtbruch haben kann:
  Die Ausgänge `MIN`, `MAX` und `AVG` werden nur aus den Eingängen gebildet, die weniger als `DELTA` von mindestens
  einem anderen Eingang abweichen. Trifft das auf keinen Eingang zu, werden alle genommen und `ERR` ist `TRUE`. Ein
  `DELTA` von `0` nimmt alle Eingänge.

| `IN1` | `IN2` | `IN3` | `DELTA` | verwendet   | `MIN` | `MAX` | `AVG` | `ERR`   |
|-------|-------|-------|---------|-------------|-------|-------|-------|---------|
| -1.4  | 2.8   | 2.2   | 5       | alle        | -1.4  | 2.8   | 1.2   | `FALSE` |
| -1.4  | 2.8   | 2.2   | 3       | `IN2`,`IN3` | 2.2   | 2.8   | 2.5   | `FALSE` |
| -5    | 5     | 15    | 5       | alle        | -5    | 15    | 5     | `TRUE`  |

Bei 2 Eingängen, die `DELTA` oder mehr auseinander liegen, werden beide verwendet und `ERR` ist `TRUE`.

Die Auswahlbausteine:

- `SEL` - binäre Auswahl: `OUT` ist `IN0`, solange `G` falsch ist, und `IN1`, solange `G` wahr ist.
- `MUX` - Multiplexer: `OUT` ist der Eingang Nummer `K`, gezählt ab `IN0`; 2 bis 16 Eingänge. Ein `K` unter 0
  nimmt `IN0`, eines über dem letzten Eingang den letzten.
- `LIMIT` - `OUT` ist `IN`, aber nicht unter `MN` und nicht über `MX`.

`SEL` und `MUX` arbeiten mit jedem Typ - er wird in den Eigenschaften gewählt (zuerst `REAL`).

Die Regelungsbausteine:

- `HYST` - Zweipunktschalter: `Q` geht an, wenn `IN` über `HIGH` steigt, und aus, wenn `IN` unter `LOW` fällt;
  dazwischen bleibt `Q`, wie es ist. Eine Heizung, die unter `LOW` einschaltet, nimmt `Q` invertiert (`NOT` oder
  ein invertierter Eingang).
- `RAMP` - `OUT` folgt `IN`, ändert sich aber um höchstens `UP` pro Sekunde aufwärts und `DOWN` pro Sekunde abwärts;
  `0` begrenzt nicht. Sie beginnt bei `IN`.
- `PT1` - Tiefpass erster Ordnung: `OUT` folgt `IN` mit der Zeitkonstante `T` (nach `T` sind 63 % eines Sprungs
  erreicht). Glättet einen unruhigen Wert; er beginnt bei `IN`.
- `PID` - PID-Regler: Sollwert `SP`, Istwert `PV`, Stellgröße `Y` zwischen `YMIN` und `YMAX`. `KP` ist die
  Verstärkung, `TN` die Nachstellzeit des I-Anteils, `TV` die Vorhaltzeit; `TN` oder `TV` gleich `0` lässt den Anteil
  weg. Der I-Anteil wird in jedem Zyklus so begrenzt, dass P + I + D zwischen `YMIN` und `YMAX` bleibt (Anti-Windup):
  Kehrt sich die Regelabweichung um, verlässt `Y` die Grenze sofort. Der D-Anteil wird aus `PV` gebildet,
  ein neuer Sollwert gibt also keinen Stoß. `RST` setzt den Regler zurück: Solange es `TRUE` ist, ist `Y` gleich `0`
  (bzw. die nächste Grenze, wenn `0` nicht zwischen `YMIN` und `YMAX` liegt); danach beginnt der I-Anteil wieder bei
  `0`. Beim Start und nach `RST` beginnt der Regler an der Grenze: Mit `YMIN` > `0` regelt er also direkt ab `YMIN`
  und nicht erst von einem internen Wert `0` bis `YMIN` hoch.
  - `INV` kehrt den Wirksinn um (e = `PV` - `SP`): `Y` steigt, solange `PV` über `SP` liegt, wie bei einer Kühlung.
  - `HOLD` hält `Y` fest, etwa während einer Umschaltung, auf die der Regler nicht reagieren soll.
  - `DB` ist eine Totzone: Solange `PV` höchstens `DB` von `SP` entfernt ist, bleibt `Y`, wie es ist. `0` schaltet
    sie ab.
  - `MAN` gibt stattdessen `YMAN` aus (Handbetrieb).
  - Mit `START_Y0` beginnt `Y` beim Start des Skripts bei `Y0` (begrenzt auf `YMIN`..`YMAX`) statt bei `0` bzw.
    `YMIN`, und der Regler macht von dort aus weiter - z. B. nach einem Neustart, weil ein Baustein verschoben wurde.
    Dazu ein `STATE_IN` des Datenpunkts, auf den `Y` geschrieben wird, mit `Y0` verbinden: Die Eingänge werden vor
    dem ersten Zyklus gelesen, `Y0` ist also der letzte Wert des Reglers. Ein Datenpunkt ohne Wert ergibt `0`. Das
    braucht einen I-Anteil; mit `TN` 0 ist `Y` der P-Anteil. Auch bei `HOLD` oder in der Totzone beginnt `Y` beim
    Start bei `Y0` und bleibt dort. `MAN` und `RST` gehen vor.
  - Der Ausgang `RUN` ist `TRUE`, solange der Regler arbeitet, also weder `MAN`, `RST` noch `HOLD` aktiv ist; in der
    Totzone bleibt `RUN` `TRUE`.
  - Der Ausgang `QMIN` ist `TRUE`, solange `Y` bei `YMIN` steht, `QMAX`, solange `Y` bei `YMAX` steht, z. B. um eine
    zweite Heizung zuzuschalten, wenn eine nicht reicht. Sie folgen `Y` in jeder Betriebsart, auch bei `MAN` und
    `RST`; ob der Regler `Y` dorthin gebracht hat, zeigt `RUN`.

  Solange `Y` gehalten oder vorgegeben wird, zieht der I-Anteil mit; der Regler macht danach ohne Sprung von dort
  aus weiter - ohne I-Anteil (`TN` 0) springt `Y` auf den P-Anteil. `MAN` geht vor `RST`, `RST` vor `HOLD` und der
  Totzone.
- `CHARCURVE` - Kennlinie, z. B. eine Heizkurve: `OUT` liegt auf den Geraden durch die Stützpunkte `X1`/`Y1` bis
  `Xn`/`Yn` (2 bis 10 Punkte). Vor dem ersten und hinter dem letzten Punkt bleibt `OUT` bei deren `Y`, daher
  reichen zwei Punkte: `X1 = -10, Y1 = 70, X2 = 20, Y2 = 30` ergibt 70 unter -10, 30 über 20 und 50 bei 5. Die
  Reihenfolge der Punkte ist egal; zwei Punkte mit gleichem `X` ergeben eine Stufe. Die Punkte sind Eingänge: In
  den Eigenschaften eintragen oder verbinden, z. B. um die Kurve über einen Datenpunkt zu verschieben. Die
  Eigenschaften zeigen die Kurve; ein neuer Punkt kommt hinter den letzten und ändert die Kurve erst, wenn er
  verschoben wird.

`RAMP`, `PT1` und `PID` hängen von der Zeit ab: Ein Plan mit ihnen läuft zyklisch.

Blinker und Zähler:

- `BLINK` - solange `EN` wahr ist, ist `Q` für `TH` wahr und für `TL` falsch, beginnend mit wahr.
- `CTU` zählt die steigenden Flanken an `CU`; `R` setzt `CV` auf 0 zurück, `Q` ist wahr, sobald `CV` `PV` erreicht
  hat. `CTD` zählt bei `CD` herunter, `LD` lädt `PV`, `Q` ist bei 0 und darunter wahr. `CTUD` kann beides; `R` geht
  vor `LD`, und Flanken an `CU` und `CD` im selben Zyklus heben sich auf. Ein Eingang, der beim Start des Skripts
  schon wahr ist, ist keine Flanke. Der Zählerstand bleibt über einen Neustart des Skripts nicht erhalten.

Umwandlung: `TO_BOOL`, `TO_INT`, `TO_REAL`, `TO_TIME` und `TO_STRING` nehmen jeden Typ. `TO_INT` rundet, ein
Dezimalkomma gilt als Punkt, und was keine Zahl ist, ergibt 0; `TO_TIME` liest eine Zahl als ms und einen Text wie
`2s` oder `08:30`. `CONCAT` fügt seine Eingänge zu einem Text zusammen - Zahlen so, wie sie sind, also vorher mit
`ROUND` runden (`DIGITS` Nachkommastellen, 0 bis 10).

Der Kalender:

- `CLOCK` - die Ortszeit: `TOD` (Uhrzeit), `HOUR`, `MIN`, `WDAY` (1 Montag ... 7 Sonntag), `DAY`, `MONTH`, `YEAR`.
- `TIMEWINDOW` - `Q` ist von `START` bis `END` an den gewählten Tagen wahr (jeden Tag, Montag bis Freitag, Samstag
  und Sonntag). Ein Fenster über Mitternacht wie `22:00` bis `06:00` gehört zu dem Tag, an dem es beginnt: Bei
  Montag bis Freitag reicht es von Freitagnacht bis Samstagmorgen, aber nicht von Sonntagnacht in den Montag.
- `SCHEDULE` - `Q` ist einen Zyklus lang wahr, wenn die Zeit des Cron-Musters kommt, etwa `0 8 * * 1-5` für 8:00 von
  Montag bis Freitag, oder mit Sekunden vorne `*/5 * * * * *` für alle 5 Sekunden. Der Knopf neben dem Feld öffnet den Dialog für das Muster.
- `ASTRO` - `Q` ist von einem Sonnenereignis bis zu einem anderen wahr, etwa von `sunset` bis `sunrise`, jeweils mit
  einem Versatz in Minuten. `START` und `END` sind die Zeiten der beiden Ereignisse heute. Die Position ist die aus den
  Einstellungen des Adapters; ohne sie gibt es keine Zeiten, und `Q` bleibt falsch.

`CLOCK`, `TIMEWINDOW` und `ASTRO` lassen einen Plan zyklisch laufen. `SCHEDULE` nicht: Wenn seine Zeit kommt, läuft
der Plan sofort, und gleich danach noch einmal, um den Impuls zu beenden.

- `STATE_IN` liest einen Datenpunkt und wandelt ihn in den gewählten Typ (`BOOL`, `INT`, `REAL`, `STRING`). Ein
  Wert, der sich nicht wandeln lässt, wird einmal im Protokoll gemeldet und als 0 gelesen. Ändert sich die ID des
  Datenpunkts - im Dialog gewählt oder eingetippt -, wird der Typ aus seinem Objekt übernommen, und ein Baustein,
  der noch seinen ersten Namen hat, bekommt den Namen des Datenpunkts. Den Typ kann man danach anders setzen; neu
  übernommen wird er erst mit der nächsten ID.
- `STATE_OUT` schreibt einen Datenpunkt nur, wenn sich der Wert ändert. `Mindestzeit zwischen zwei
  Schreibvorgängen` begrenzt, wie oft er schreibt; der letzte Wert wird geschrieben, wenn die Zeit um ist. Ändert
  jemand anderes den Datenpunkt (VIS, ein anderes Skript, von Hand), bleibt er so, bis sich der Wert im Plan ändert -
  die Onlineansicht zeigt das an. Mit `Wert zurückschreiben` schreibt der Baustein seinen Wert dann gleich zurück,
  höchstens einmal pro Sekunde, wie eine SPS, die ihre Ausgänge in jedem Zyklus schreibt - aber nur, wenn wirklich
  etwas abweicht. Ein Schloss im Baustein zeigt die Einstellung. Nicht für Datenpunkte, die ein Adapter selbst
  anpasst (ein Dimmer, der 100 % als 99 % bestätigt): Plan und Adapter würden den Wert abwechselnd schreiben; nach
  zehn Korrekturen in einer Minute steht eine Warnung im Protokoll.
- `CONST` ist ein Wert des gewählten Typs. Mit einem Eingang anderen Typs verbunden, übernimmt er dessen Typ und
  behält seinen Wert, soweit es geht (`"0"` wird für eine `TIME` zu 0 ms) - außer er speist schon andere Eingänge,
  die den neuen Typ nicht nehmen.

Die Meldungen:

- `LOG` schreibt eine Zeile ins ioBroker-Protokoll, mit der gewählten Stufe (`info`, `warn`, `error`, `debug`):
  bei steigender Flanke an `TRIG` oder wann immer sich `IN` ändert. `%s` im Text ist der Wert von `IN`. Höchstens
  20 Zeilen pro Minute - ein Plan, der alle 200 ms läuft, würde das Protokoll sonst fluten; die 20. Zeile sagt das.
- `NOTIFY` sendet den Text als ioBroker-Benachrichtigung - als Meldung oder als Alarm -, `SENDTO` an einen Adapter
  wie `telegram.0`, `pushover.0` oder `email.0`, als `{ text, message, title, subject }` mit dem gewählten Befehl
  (`send`). Beide senden, wenn `LOG` schreiben würde, höchstens 5-mal pro Minute; das Protokoll sagt, wenn mehr
  ausgelassen wurden.

Der Expertenbaustein `JS` führt eigenen Code aus. Der Code ist der Rumpf einer Funktion, die die Eingänge `IN1` ...
`INn` (0 bis 8, beliebiger Typ) bekommt, dazu `dt` (ms seit dem letzten Zyklus), `firstScan` und `state` - ein Objekt,
das von einem Zyklus zum nächsten erhalten bleibt. Er gibt den Wert von `OUT1` zurück oder ein Feld
`[OUT1, OUT2, ...]` für mehr Ausgänge (1 bis 8); wo er `undefined` liefert, behält ein Ausgang seinen Wert. Die
Ausgänge dürfen an Eingänge jedes Typs, der Code muss also liefern, was diese erwarten.

```js
// zählt, wie oft IN1 über IN2 gestiegen ist
if (IN1 > IN2 && !state.above) {
    state.count = (state.count || 0) + 1;
}
state.above = IN1 > IN2;
return state.count || 0;
```

Der Code läuft im Skript des Plans, er kann also Funktionen der Skripte wie `log()` aufrufen - er sollte aber auf
nichts warten: Der nächste Baustein braucht seine Ausgänge sofort. Ein Syntaxfehler wird schon vor dem Speichern
angezeigt, ein Fehler beim Ausführen am Baustein.

Signaltypen: `BOOL`, `INT`, `REAL`, `TIME`, `STRING`. Ein `INT` darf an einen `REAL`-Eingang; andere Umwandlungen
geschehen nicht von selbst.

## Eigene Bausteine

Ein Plan kann selbst ein Baustein sein, den andere Pläne beliebig oft einsetzen - wie ein Funktionsbaustein in der
SPS. Dazu in den Einstellungen des Plans **Dieser Plan ist ein Baustein** einschalten und dem Baustein einen Namen
und eine Beschreibung geben.

- Die Eingänge des Bausteins sind `FB_IN`-Bausteine, seine Ausgänge `FB_OUT`-Bausteine (Kategorie **Schnittstelle**,
  nur im Plan eines Bausteins angeboten). Der Anschlussname ist der Name des Ein- oder Ausgangs am Baustein; `FB_IN`
  hat außerdem einen Typ und den Wert, den der Eingang hat, wenn er nicht verbunden ist.
- Ein Baustein greift nicht auf Datenpunkte zu: `STATE_IN` und `STATE_OUT` sind in ihm nicht erlaubt, `CONST`
  schon. Er darf andere eigene Bausteine verwenden, aber nicht sich selbst.
- Jede Instanz hat ihren eigenen Zustand - zwei Instanzen eines Bausteins mit einem Timer laufen unabhängig.
- Das Skript eines Bausteins tut nichts, wenn es läuft; der Baustein arbeitet nur in den Plänen, die ihn einsetzen.

Die Bausteine aller Pläne stehen in der Palette unter **Eigene Bausteine**. Der Plan, der einen Baustein einsetzt,
speichert eine Kopie davon und damit die Version: Jede gespeicherte Änderung eines Bausteins ist eine neue Version.
Pläne mit einer älteren arbeiten mit ihr weiter und zeigen einen Hinweis - **Aktualisieren** in den Eigenschaften
einer Instanz übernimmt die neue Version in den Plan, **Baustein öffnen** öffnet den Plan des Bausteins.
Verbindungen zu Ein- oder Ausgängen, die es nicht mehr gibt, entfernt das Aktualisieren.

Weil die Kopie im Plan steht, läuft ein Plan weiter, wenn der Baustein gelöscht wird, und lässt sich allein
exportieren und importieren. Beim Kopieren von Instanzen in einen anderen Plan kommt der Baustein mit.

Ein Fehler in einem Baustein wird an der Instanz gemeldet, die ihn ausgeführt hat, im Editor und im Protokoll.

## Ausführung

Die Bausteine laufen in der Reihenfolge des Datenflusses; die Zahl in der Ecke jedes Bausteins ist seine Position.
Was gleichzeitig laufen könnte, läuft von links nach rechts, dann von oben nach unten.

- **Ereignisgesteuert**: Hängt kein Baustein von der Zeit ab, läuft der Plan, sobald sich ein Eingang ändert.
  Änderungen innerhalb von 20 ms laufen gemeinsam in einem Zyklus.
- **Zyklisch**: Sobald der Plan einen Timer enthält, läuft er alle 200 ms (50 ms bis 10 s, siehe Einstellungen des
  Plans) und zusätzlich direkt nach der Änderung eines Eingangs.

Die Betriebsart wird automatisch gewählt oder in den Einstellungen des Plans festgelegt.

Eine Rückkopplung ist nur über einen speichernden Baustein erlaubt (Timer, Zähler, Flipflop, Flanke, Regelungsbaustein,
`JS`, eigener Baustein): Die zurückführende
Verbindung liest, was dieser Baustein im vorigen Zyklus ausgegeben hat, und wird als Doppelstrich gezeichnet. Eine
Rückkopplung ohne einen solchen Baustein ist ein Fehler.

Ein Timer zählt ab dem Zyklus, in dem er die Änderung seines Eingangs sieht. Er läuft also nie vor seiner Zeit ab,
höchstens einen Zyklus später.

## Grenzen

- Nicht für sicherheitsgerichtete Funktionen. Ein Plan läuft in einem ioBroker-Skript, ohne Echtzeitgarantien.
- Der Zustand der Bausteine bleibt über einen Neustart des Skripts nicht erhalten.
- Noch nicht vorhanden: Haltepunkte in einem eigenen Baustein, eine manuelle Ausführungsreihenfolge, Verbindungen,
  die um Bausteine herum geführt werden.

## Ablage

Der Plan steht im Skript selbst, als letzte Zeile von `common.source` (`//#fbd:{...}`); darüber steht der erzeugte
Code. Der Plan enthält die Kopien der eigenen Bausteine, die er einsetzt. Die Bausteine der Bibliothek sind im Modul `@iobroker/fb-runtime` umgesetzt, das mit dem Adapter kommt, und werden nicht in
jedes Skript kopiert.
