# Statistik: wann Skripte laufen und Fehler haben

Der Eintrag **Ausführungen der Skripte** im Menü des Skript-Editors (drei Punkte) zeigt eine Heatmap: eine Zeile pro
Wochentag, eine Spalte pro Stunde. Je dunkler ein Feld ist (im dunklen Design: je heller), desto mehr Ausführungen oder
Fehler gab es. Das beantwortet Fragen wie „Was ist um 3 Uhr nachts so viel los?“ oder „Welches Skript hat oft Fehler?“.

- Filtern lässt sich nach Zeitraum (7, 14 oder 28 Tage), Instanz und Name des Skripts.
- Ein Klick auf ein Feld zeigt die Skripte dieser Stunde, sortiert nach Ausführungen oder Fehlern. Ein Klick auf ein Skript
  öffnet es.
- **Tabelle** zeigt dieselben Zahlen als Text.
- Ein schraffiertes Feld heißt **nicht aufgezeichnet**: Die Instanz lief zu dieser Zeit nicht oder hat noch nicht
  aufgezeichnet. Ein leeres Feld heißt, dass aufgezeichnet wurde, aber nichts lief.

## Was zählt

- **Ausführung**: ein Aufruf durch einen Trigger. Trigger sind Ereignisse (Datenpunkte, Dateien, Objekte, Nachrichten,
  Log-Einträge) und Zeitpläne (Cron, Astro, Assistent, `scheduleById`).
- **Keine Ausführung**: der Start eines Skripts, Timer (`setTimeout`, `setInterval`) und das Schreiben von Datenpunkten.
- **Fehler**: Ausnahmen in Callbacks, auch die von Timern und asynchronen Funktionen. Ein Skript kann also mehr Fehler als
  Ausführungen haben. Fehler beim Start eines Skripts zählen nicht, diese meldet die Systemgesundheit des Admins.
- **Verstrichene Zeit**: vom Beginn eines Aufrufs bis zu seinem Ende. Enthalten ist auch die Zeit, in der ein asynchroner
  Aufruf nur wartet; es ist also nicht die CPU-Zeit.

Die Stunden gelten in der Zeit des Hosts der Instanz. Die Stunde, die es am Ende der Sommerzeit zweimal gibt, ist ein Feld
mit den Ausführungen beider Stunden. Ein umbenanntes Skript beginnt von vorn; der alte Name wird als gelöscht angezeigt.

Ein Benutzer sieht nur die Skripte, die er lesen darf, auch in den Summen. Gelöschte Skripte sieht nur der Administrator.
Dafür muss der js-controller dem Adapter mitteilen, wer fragt.

## Speicherung

Jede Instanz zählt für sich, pro UTC-Stunde und Skript. Gespeichert werden nur die Zahlen, keine Werte und keine Nachrichten.
Sie liegen im Arbeitsspeicher und werden alle 15 Minuten sowie beim Beenden der Instanz an eine Datei im Ordner
`javascript.<Instanz>/statistics` der ioBroker-Daten angehängt. Stürzt der Prozess ab, gehen höchstens 15 Minuten verloren.

**Statistik der Ausführungen: Tage aufbewahren** in den Einstellungen der Instanz legt die Zahl der Tage fest (Standard 30,
höchstens 90). `0` zeichnet nichts auf und löscht die aufgezeichneten Daten.

## Für andere Adapter

Die Nachricht `getRunStatistics` mit `{ days }` liefert
`{ enabled, keepDays, days, recorded, scripts: { <id>: { <Feld>: [Ereignisse, Zeitpläne, Fehler, beendet, verstricheneMs] } } }`.
Ein Feld ist `Wochentag * 24 + Stunde` mit Sonntag als 0. `recorded` enthält die aufgezeichneten Millisekunden pro Feld; 0
heißt, dass nichts aufgezeichnet wurde.
