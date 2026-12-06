![Logo](admin/javascript.png)
# JavaScript Script Engine

![Number of Installations](http://iobroker.live/badges/javascript-installed.svg)
![Number of Installations](http://iobroker.live/badges/javascript-stable.svg)
[![NPM version](http://img.shields.io/npm/v/iobroker.javascript.svg)](https://www.npmjs.com/package/iobroker.javascript)

![Test and Release](https://github.com/ioBroker/ioBroker.javascript/workflows/Test%20and%20Release/badge.svg)
[![Translation status](https://weblate.iobroker.net/widgets/adapters/-/javascript/svg-badge.svg)](https://weblate.iobroker.net/engage/adapters/?utm_source=widget)
[![Downloads](https://img.shields.io/npm/dm/iobroker.javascript.svg)](https://www.npmjs.com/package/iobroker.javascript)
**This adapter uses Sentry libraries to automatically report exceptions and code errors to the developers.** For more details and for information how to disable the error reporting see [Sentry-Plugin Documentation](https://github.com/ioBroker/plugin-sentry#plugin-sentry)! Sentry reporting is used starting with js-controller 3.0.

Executes JavaScript, TypeScript Scripts.

## Documentation

- 🇺🇸 [Function documentation](docs/en/javascript.md)
- 🇺🇸 [Upgrade guide](docs/en/upgrade-guide.md)
- 🇩🇪 [Funktionsdokumentation](docs/de/javascript.md)
- 🇩🇪 [Benutzung](docs/de/usage.md)
- 🇺🇸 [Function block diagrams](docs/en/fbd.md)
- 🇩🇪 [Funktionspläne](docs/de/fbd.md)
- 🇺🇸 [Recipes: ready-made automations](docs/en/recipes.md)
- 🇩🇪 [Rezepte: fertige Automationen](docs/de/recipes.md)
- Blockly
  - 🇺🇸 Here you can find the description of [blockly](docs/en/blockly.md). 
  - 🇩🇪 Hier kann man die Beschreibung von [Blockly](docs/de/blockly.md) finden. 
  - 🇷🇺 Описание по [blockly](docs/ru/blockly.md) можно найти [здесь](docs/ru/blockly.md).

## Messages for scripts and AI agents

`sendTo('javascript.0', 'help', {})` answers with a description of the messages (`toScript`, `execute`, `calcAstro`, script versions, ...) for AI agents (e.g. pi-agent) and script authors; the answer lists all commands with `write` (whether a command changes something).

<!--
  ### **WORK IN PROGRESS**
-->

## Changelog
### **WORK IN PROGRESS**
* (@GermanBluefox) Fixed: `getState()` returned the cached state itself. Sorting the array of `getState(id).val` sorted the cached value, and every later `getState()` returned it sorted until the instance restarted. Now every call returns a copy. This also fixes `setStateChanged()` writing an unchanged array or object again (#1758)
* (@GermanBluefox) Fixed: `getState()` with the short ID of an array or object state (without `javascript.0.`) mostly returned its JSON text; now it returns the array or object, as with the full ID
* (@GermanBluefox) Fixed: the Rules block "Operate two states" swapped the two states, so "A - B" stored B - A and "A / B" stored B / A. A rule takes the fix when it is saved again in the editor; a rule built around the swapped order then has to swap its states back (#1291)
* (@GermanBluefox) Fixed: only `javascript.0` mirrored the scripts to the file system, whatever "Instance, that do mirroring" selected. Now the selected instance mirrors; an instance that has a mirror directory but is not the selected one says so in the log (#902)
* (@GermanBluefox) Fixed: the mirror directory kept the `.ts` file of a TypeScript script that was deleted, renamed or moved; a script that changes between JavaScript and TypeScript now gets a file with the matching extension
* (@GermanBluefox) FBD: blocks AVG and PLAUS (#2523)
* (@GermanBluefox) Fixed: the Blockly block "create state" with the type "json" created a state of the type `json`, which does not exist. It now creates a string with the role `json` (#2129)
* (@GermanBluefox) Fixed findings of the repository checker: translations and sizes in the instance settings, an entry in `common.news` for the unpublished version 10.6.0 (#2393)
* (@GermanBluefox) Fixed: an object ID added with the gear of the Blockly block "Trigger on" showed no text but only the "=" of the value display, so a click often toggled it instead of opening the ID dialog. The "=" is now shown only for the ID of an existing object

### 10.7.0 (2026-12-04)
* (@GermanBluefox) Recipes in JavaScript and TypeScript: the editor applies, updates and exports them like Blockly recipes; a placeholder in code becomes a complete value, e.g. `"hm-rpc.0.ABC.1.STATE"` ([docs](docs/en/recipes.md))
* (@GermanBluefox) Fixed: "Export as recipe" named a state input after the device, when a state was chosen instead of its device

### 10.6.4 (2026-12-04)
* (@GermanBluefox) Updated packages

### 10.6.3 (2026-12-03)
* (@GermanBluefox) Fixed: the AI chat stopped with "toLowerCase is not a function" when an object in the installation has a name or role that is not a text (e.g. a number)

### 10.6.2 (2026-11-30)
* (@GermanBluefox) Fixed: the editor asked "Some blocks were updated. Reload admin?" whenever an instance was started or stopped (#2469)
* (@GermanBluefox) FBD: PID starts at YMIN and its integral part does not run beyond YMIN/YMAX (#2470)
* (@GermanBluefox) FBD: PID has the outputs QMIN and QMAX, true while Y is at YMIN or YMAX, e.g. to switch on a second stage. At a limit it puts out the limit itself instead of a value a rounding error off it (#2470)
* (@GermanBluefox) Fixed multiple script restarts when a mirrored file is saved (#2467)
* (@GermanBluefox) Fixed: a mirrored file saved by an editor through a temporary file no longer deletes its script
* (@GermanBluefox) Fixed the translations of the AI credential settings: the names Anthropic and Gemini were translated (e.g. "anthropological qualification", "twins"), and "Manual" became "handbook" in Russian, Polish and Ukrainian

### 10.6.1 (2026-11-28)
* (@GermanBluefox) Fixed `setStateChanged()` writing a real change with `lc` from the time of the call and `ts` from the time of the write, which differed by up to seconds under load, so e.g. influxdb with `changesOnly` did not store the value. Now `lc` = `ts` on a real change, as with `setState()` (#2503)
* (@GermanBluefox) Version 10.6.0 was not published on npm, this release contains its changes
* (@GermanBluefox) Editor: recipes, ready-made automations from the catalog ioBroker.recipes: apply one with your own devices, update it to a new version with a comparison and a warning about local changes, detach it, or export a Blockly script as a recipe ([docs](docs/en/recipes.md))
* (@GermanBluefox) Fixed: a variable in the time field of the Blockly blocks "pause", "timeout" and "interval" became `NaN` since 10.1.0. The adapter warns about scripts saved that way (#2471)

## Older changes
- [CHANGELOG_OLD.md](CHANGELOG_OLD.md)

## License
The MIT License (MIT)

Copyright (c) 2014-2026 bluefox <dogafox@gmail.com>  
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
