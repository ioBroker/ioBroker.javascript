# Rezepte

Rezepte sind fertige Automationen aus dem Katalog [ioBroker.recipes](https://github.com/ioBroker/ioBroker.recipes):
ein Skript mit Platzhaltern für die eigenen Geräte, in Blockly, JavaScript oder TypeScript. Man wählt ein Rezept,
ordnet die Geräte zu, und der Editor legt daraus ein gewöhnliches Skript derselben Art an. In der Liste steht neben
jedem Rezept, in welcher Sprache es geschrieben ist.

Rezepte in JavaScript und TypeScript gibt es ab Version 10.7.0 des javascript-Adapters; ältere Versionen blenden sie
aus. Im Code wird jeder Platzhalter zu einem vollständigen Wert: eine ID zu einem Text mit Anführungszeichen
(`"hm-rpc.0.ABC.1.STATE"`), eine Zahl zu einer Zahl, ein Schalter zu `true` oder `false`.

## Ein Rezept anwenden

1. Ein neues Skript hinzufügen und oben **Rezepte ansehen** wählen.
2. **Rezept wählen**: Suche und Tags filtern die Liste. Rechts stehen die Beschreibung, die Eingaben und eine Vorschau
   der Blöcke oder des Codes.

    ![Rezept wählen](img/recipes_browser.png)

    ![Ein Rezept in TypeScript](img/recipes_code.png)

3. **Geräte zuordnen**: Für eine Geräte-Eingabe bietet die Liste die passenden Geräte der Installation an, nach Räumen
   gruppiert. Erkannt werden sie mit dem Type-Detector, wie in den Gerätelisten von ioBroker. Für eine
   Datenpunkt-Eingabe öffnet sich die Objektauswahl, gefiltert nach passender Rolle und passendem Typ.

    ![Geräte zuordnen](img/recipes_devices.png)

4. **Prüfen** zeigt die Blöcke und das JavaScript so, wie sie angelegt werden, bei einem Rezept in JavaScript oder
   TypeScript den fertigen Code. **Anlegen** speichert das Skript im Ordner `Rezepte` und startet es auf Wunsch gleich.

    ![Prüfen](img/recipes_check.png)

Das Skript lässt sich danach wie jedes andere bearbeiten. In `common.recipe` merkt es sich, aus welchem Rezept und
welcher Version es stammt, die gewählten Geräte (nur ihre IDs) und Werte und einen Hash (SHA-256) des erzeugten Codes:
bei Blockly des JavaScripts ohne die letzte Zeile mit den Blöcken, bei JavaScript und TypeScript des ganzen Skripts.

## Updates

Hat der Katalog eine neuere Version des Rezepts, zeigt der Editor über dem Skript einen Hinweis mit **Aktualisieren**.

![Update verfügbar](img/recipes_update_available.png)

Das Update erzeugt das Skript mit den gespeicherten Einstellungen neu:

- Eingaben, die die neue Version zusätzlich braucht, werden abgefragt;
- vor dem Speichern zeigt ein Vergleich, was sich ändert;
- wurde das Skript geändert, nachdem es aus dem Rezept erzeugt wurde (der Hash passt nicht mehr), warnt der Dialog,
  dass diese Änderungen verloren gehen.

![Update mit Warnung und Vergleich](img/recipes_update.png)

**Abkoppeln** löst das Skript vom Rezept: Es bleibt, wie es ist, bekommt aber keine Updates mehr.

## Ein Skript als Rezept exportieren

Das Symbol **Als Rezept exportieren** in der Werkzeugleiste eines Blockly-, JavaScript- oder TypeScript-Skripts listet
die Datenpunkte des Skripts. Für jeden wählt man, ob er zu einer Eingabe wird. Gehört er zu einem erkannten Gerät,
schlägt der Dialog das Gerät mit seinem Typ vor; sonst wird er eine Datenpunkt-Eingabe. Mit Titel und Beschreibung auf
Englisch und Deutsch und dem GitHub-Benutzernamen wird das Rezept als JSON-Datei heruntergeladen. Um es zu teilen, im
Katalog einen Pull Request öffnen, wie in
[CONTRIBUTING.md](https://github.com/ioBroker/ioBroker.recipes/blob/main/CONTRIBUTING.md) beschrieben.

![Als Rezept exportieren](img/recipes_export.png)

Im Code findet der Export die IDs in Texten in Anführungszeichen (`'...'` oder `"..."`), nicht in Kommentaren. Ein
gewählter Text wird samt Anführungszeichen durch den Platzhalter ersetzt. Ein Rezept in JavaScript oder TypeScript
besteht aus zwei Dateien, die einzeln heruntergeladen werden: `<id>.json` mit Texten und Eingaben und `<id>.js` oder
`<id>.ts` mit dem Code. Beide gehören in den Ordner `recipes/` des Katalogs.

![Ein TypeScript-Skript als Rezept exportieren](img/recipes_export_code.png)

## Einstellungen

Die Adresse des Katalogs steht in den Einstellungen der Instanz unter **Katalog der Rezepte**; leer heißt: der
offizielle Katalog. Der Adapter hält den Katalog eine Stunde im Speicher und speichert die zuletzt geladene Fassung.
Ist der Katalog nicht erreichbar, zeigt der Editor diese Fassung. Rezepte, die eine neuere Version des
javascript-Adapters brauchen, werden ausgeblendet.
