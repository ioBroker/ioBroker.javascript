![Logo](admin/javascript.png)
# JavaScript Script Engine

![Number of Installations](http://iobroker.live/badges/javascript-installed.svg)
![Number of Installations](http://iobroker.live/badges/javascript-stable.svg)
[![NPM version](http://img.shields.io/npm/v/iobroker.javascript.svg)](https://www.npmjs.com/package/iobroker.javascript)

![Test and Release](https://github.com/ioBroker/ioBroker.javascript/workflows/Test%20and%20Release/badge.svg)
[![Translation status](https://weblate.iobroker.net/widgets/adapters/-/javascript/svg-badge.svg)](https://weblate.iobroker.net/engage/adapters/?utm_source=widget)
[![Downloads](https://img.shields.io/npm/dm/iobroker.javascript.svg)](https://www.npmjs.com/package/iobroker.javascript)
**This adapter uses Sentry libraries to automatically report exceptions and code errors to the developers.** For more details and for information on how to disable the error reporting see [Sentry-Plugin Documentation](https://github.com/ioBroker/plugin-sentry#plugin-sentry)! Sentry reporting is used starting with js-controller 3.0.

Runs JavaScript, TypeScript, Blockly, Rules and function block diagram scripts in ioBroker.

## Documentation

- 🇺🇸 [Function documentation](docs/en/javascript.md)
- 🇺🇸 [Upgrade guide](docs/en/upgrade-guide.md)
- 🇩🇪 [Funktionsdokumentation](docs/de/javascript.md)
- 🇩🇪 [Benutzung](docs/de/usage.md)
- 🇺🇸 [Function block diagrams](docs/en/fbd.md)
- 🇩🇪 [Funktionspläne](docs/de/fbd.md)
- 🇺🇸 [Recipes: ready-made automations](docs/en/recipes.md)
- 🇩🇪 [Rezepte: fertige Automationen](docs/de/recipes.md)
- 🇺🇸 [Statistics: when scripts run and fail](docs/en/statistics.md)
- 🇩🇪 [Statistik: wann Skripte laufen und Fehler haben](docs/de/statistics.md)
- Blockly
  - 🇺🇸 Here you can find the description of [blockly](docs/en/blockly.md). 
  - 🇩🇪 Hier kann man die Beschreibung von [Blockly](docs/de/blockly.md) finden. 
  - 🇷🇺 Описание по [blockly](docs/ru/blockly.md) можно найти [здесь](docs/ru/blockly.md).

## System Health references

Explicit state API calls such as `getState("some.0.id")` and `setState("some.0.id", value)` report the expected object type to compatible Admin versions. If the ID now identifies a channel, rather than a state, Admin can report a type conflict. Generic object APIs and computed IDs do not assert an object type. Older Admin versions continue to receive the same usages.

## Messages for scripts and AI agents

`sendTo('javascript.0', 'help', {})` answers with a description of the messages (`toScript`, `execute`, `calcAstro`, script versions, ...) for AI agents (e.g. pi-agent) and script authors; the answer lists all commands with `write` (whether a command changes something).

<!--
  ### **WORK IN PROGRESS**
-->

## Changelog
### **WORK IN PROGRESS**
* (@Apollon77) Revised all texts and the translations
* (@GermanBluefox) The script mirror warns if only the generated code of a Blockly, Rules or function block script was changed in its file, but not its blocks: the editor still shows the old blocks (#1959)
* (@GermanBluefox) Redundant pair of js-controller: supports the mode `warm`. The instance already runs on the second host and takes over within a few seconds. The npm packages for the scripts are already installed there, no script runs before that

### 10.12.0 (2026-12-31)
* (@Claniel) Fixed: schedules of the wizard with "every N days", "every N weeks", "every N months" or "every N years" ran on every possible day or never. The interval is now counted from the start date (#1081)
* (@GermanBluefox) Fixed: the editor reported an error for `on()` and other functions if the handler returned a value, e.g. `on(id, () => myFunction())` (#2567)
* (@GermanBluefox) Updated `@iobroker/adapter-core` to 4.0.0
* (@GermanBluefox) Fixed: a start condition with an instance that is started by a schedule, e.g. `dwd.0`, was met only while the instance was running, or never. Now it is enough that such an instance is enabled
* (@Brainbug01) The system health of admin reports scripts that contain a password, token or key in plain text, with the lines but never the value (#2547)
* (@GermanBluefox) The code editor marks passwords, tokens and keys in plain text and offers to replace them with the matching credential from `SECRETS` (#2547)
* (@Brainbug01, @GermanBluefox) The Blockly editor marks blocks with passwords, tokens and keys in plain text, and both editors name the credential if the same value is already stored there (#2547)
* (@1RB) Fixed: the script mirror restarted unchanged scripts at the start if only the time of their file was newer (#2638)

### 10.11.1 (2026-12-30)
* (@Voodoo2man) Reported the expected object type of explicit state references to Admin Health.
* (@GermanBluefox) Fixed: one unreadable entry in the mirror directory, e.g. a broken link, let the script mirror overwrite changed files of the same folder with the old scripts at the start

### 10.11.0 (2026-12-29)
* (@GermanBluefox) Added: `getForecast`, `getForecastEnergy` and `findForecastWindow` read forecasts (state role `json.forecast`), e.g. of the PV power, and calculate with them
* (@GermanBluefox) Fixed: the lower end of the schedule wizard (validity) was cut off in low windows
* (@GermanBluefox) Fixed: TypeScript scripts can use `await` everywhere at the top level, e.g. `const state = await getStateAsync(id)`
* (@GermanBluefox) Fixed: global TypeScript scripts with an `async function`, `abstract class`, `const enum` or `declare` could not be compiled
* (@GermanBluefox) Fixed: the mirror does not take over files that contain null characters, e.g. while they are still being copied via SMB, but reads them again later. A script that already consists of null characters is restored from its intact file at the start (#2620)

### 10.10.1 (2026-12-29)
* (@GermanBluefox) Fixed: schedules of an older execution could continue to run after a script was restarted or disabled (#2618)

### 10.10.0 (2026-12-29)
* (@GermanBluefox) Node.js 22.22.2 or newer is required
* (@Voodoo2man) Added: a Blockly context-menu action to convert existing comments to statement comments
* (@GermanBluefox) Fixed: the Blockly block "replace" for texts inserts a replacement text with `$&` or `$1` unchanged (Blockly 13.5.1)
* (@GermanBluefox) Fixed: the icons in the menu of the script list have the same size and distance to the text
* (@GermanBluefox) Fixed: "Apply" in the dialog of the start condition is active only after a change

## Older changes
- [CHANGELOG_OLD.md](CHANGELOG_OLD.md)

## License
The MIT License (MIT)

Copyright (c) 2014-2027 bluefox <dogafox@gmail.com>  
Copyright (c) 2014 hobbyquaker

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
