The newest change log is in README.md
## 10.9.1 (2026-12-27)
* (@GermanBluefox) Contains the changes of 10.9.0, which was not published

## 10.9.0 (2026-12-27)
* (GermanBluefox) Fixed: a script that was started while the instance was still loading its scripts was loaded twice (#2561)
* (@Voodoo2man) Added: Blockly comment wrappers for value blocks and statement sequences
* (@GermanBluefox) Added: recipes and the AI chat know the new device types and states of the type-detector 6.4, e.g. presence sensors
* (@Voodoo2man) Added: a Blockly comment wrapper for statements can be resized with a handle at its bottom or with the arrow keys
* (@Voodoo2man) Fixed: the system health of admin reports missing states that Blockly triggers use
* (@GermanBluefox) Added: a script can have a start condition: it starts only when the given instances are connected and the given states have a fresh value. The script list shows what a waiting script waits for (#2568)
* (@GermanBluefox) Added: the function `waitForReady()` and the Blockly block "Wait until ready" wait for the same conditions within a script (#2568)
* (@GermanBluefox) Added: a script can be paused for a time or until states have the wanted values: in the editor, with `pauseScript()`/`resumeScript()` or with Blockly. The pause survives a restart of the instance, and the script stays enabled (#2569)
* (@GermanBluefox) Added: the function `waitUntil()` lets a single flow of a script wait for a condition (#2569)
* (@GermanBluefox) Added: a heatmap in the menu of the script editor shows by weekday and hour how often the scripts run and fail (#2570)
* (@GermanBluefox) Fixed: after a script with `onObject('*')` was stopped, the instance did not notice changes of objects any more until its restart: `getObject()` returned old objects

## 10.8.0 (2026-12-21)
* (@GermanBluefox) Fixed: the states `scriptEnabled.*` and `scriptProblem.*` get folder objects above them, empty ones are deleted
* (@GermanBluefox) FBD: PID can start with a given value Y0 (START_Y0) after the script restarts (#2548)
* (@GermanBluefox) Added: the usages of states and objects that admin shows also contain the states that a script reads or writes with an ID it computes at runtime, marked as seen at runtime. They are known since the start of the instance
* (@GermanBluefox) Docs: mentioned that the `global` folder is only visible in the expert mode of the script editor (#2539)
* (@GermanBluefox) Fixed: imported Blockly blocks come to the place that their `x` and `y` name and are shown, instead of somewhere below all other blocks (#1933)
* (@GermanBluefox) Fixed: "Create call" in the context menu of a Blockly "JS function" created a call block without a name (#1635)
* (@GermanBluefox) Fixed: the Blockly block "convert to date/time" can be used in math blocks, as it gives a number (#1957)
* (@GermanBluefox) Fixed: the script mirror watched the folder `.git` as soon as something changed in it (#1685)
* (@GermanBluefox) Fixed: `messageTo` takes the instance also as a number without a type error, and as `"0"` (#1760)
* (@GermanBluefox) Fixed: the line numbers of errors and warnings in the log were one too high for JavaScript, Blockly, Rules and FBD scripts
* (@GermanBluefox) Reports to the system health of admin 8.4: scripts that do not run (and why), global scripts with errors, npm modules that failed, mirror problems
* (@GermanBluefox) Docs: warned that `setObject` on an adapter instance can delete its passwords and tokens

## 10.7.5 (2026-12-18)
* (@GermanBluefox) Added: message `checkScript` checks a JavaScript or TypeScript without running it (syntax, errors of the TypeScript compiler with the declarations of the global scripts) and names the line and column of each problem in the source as written

## 10.7.4 (2026-12-11)
* (@GermanBluefox) Contains the changes of 10.7.3, which was not published

## 10.7.3 (2026-12-11)
* (@GermanBluefox) Added: admin shows which scripts use a state or object (message `getStateUsages`); its link opens the script at the line

## 10.7.2 (2026-12-09)
* (@GermanBluefox) Fixed: a callback that was still running when its script was stopped or restarted (e.g. waiting in an `await` for a slow request) could start timers, intervals, schedules and subscriptions afterwards, which ran until the instance restarted. They are now released as well, and code of a stopped script cannot start new ones; the log says so once (#1756)
* (@GermanBluefox) Fixed: `fs.promises.readdir(dir)` and `require('fs/promises').readdir(dir)` in a script returned `Dirent` objects instead of the file names, unlike Node.js
* (@agross) Fixed: a TypeScript script that imports from both `rxjs` and `rxjs/operators` did not compile, because the declarations of the package were loaded twice under different paths (#2532)

## 10.7.1 (2026-12-06)
* (@GermanBluefox) Fixed: `getState()` returned the cached state itself. Sorting the array of `getState(id).val` sorted the cached value, and every later `getState()` returned it sorted until the instance restarted. Now every call returns a copy. This also fixes `setStateChanged()` writing an unchanged array or object again (#1758)
* (@GermanBluefox) Fixed: `getState()` with the short ID of an array or object state (without `javascript.0.`) mostly returned its JSON text; now it returns the array or object, as with the full ID
* (@GermanBluefox) Fixed: the Rules block "Operate two states" swapped the two states, so "A - B" stored B - A and "A / B" stored B / A. A rule takes the fix when it is saved again in the editor; a rule built around the swapped order then has to swap its states back (#1291)
* (@GermanBluefox) Fixed: only `javascript.0` mirrored the scripts to the file system, whatever "Instance, that do mirroring" selected. Now the selected instance mirrors; an instance that has a mirror directory but is not the selected one says so in the log (#902)
* (@GermanBluefox) Fixed: the mirror directory kept the `.ts` file of a TypeScript script that was deleted, renamed or moved; a script that changes between JavaScript and TypeScript now gets a file with the matching extension
* (@GermanBluefox) FBD: blocks AVG and PLAUS (#2523)
* (@GermanBluefox) Fixed: the Blockly block "create state" with the type "json" created a state of the type `json`, which does not exist. It now creates a string with the role `json` (#2129)
* (@GermanBluefox) Fixed findings of the repository checker: translations and sizes in the instance settings, an entry in `common.news` for the unpublished version 10.6.0 (#2393)
* (@GermanBluefox) Fixed: an object ID added with the gear of the Blockly block "Trigger on" showed no text but only the "=" of the value display, so a click often toggled it instead of opening the ID dialog. The "=" is now shown only for the ID of an existing object

## 10.7.0 (2026-12-04)
* (@GermanBluefox) Recipes in JavaScript and TypeScript: the editor applies, updates and exports them like Blockly recipes; a placeholder in code becomes a complete value, e.g. `"hm-rpc.0.ABC.1.STATE"` ([docs](docs/en/recipes.md))
* (@GermanBluefox) Fixed: "Export as recipe" named a state input after the device, when a state was chosen instead of its device

## 10.6.4 (2026-12-04)
* (@GermanBluefox) Updated packages

## 10.6.3 (2026-12-03)
* (@GermanBluefox) Fixed: the AI chat stopped with "toLowerCase is not a function" when an object in the installation has a name or role that is not a text (e.g. a number)

## 10.6.2 (2026-11-30)
* (@GermanBluefox) Fixed: the editor asked "Some blocks were updated. Reload admin?" whenever an instance was started or stopped (#2469)
* (@GermanBluefox) FBD: PID starts at YMIN and its integral part does not run beyond YMIN/YMAX (#2470)
* (@GermanBluefox) FBD: PID has the outputs QMIN and QMAX, true while Y is at YMIN or YMAX, e.g. to switch on a second stage. At a limit it puts out the limit itself instead of a value a rounding error off it (#2470)
* (@GermanBluefox) Fixed multiple script restarts when a mirrored file is saved (#2467)
* (@GermanBluefox) Fixed: a mirrored file saved by an editor through a temporary file no longer deletes its script
* (@GermanBluefox) Fixed the translations of the AI credential settings: the names Anthropic and Gemini were translated (e.g. "anthropological qualification", "twins"), and "Manual" became "handbook" in Russian, Polish and Ukrainian

## 10.6.1 (2026-11-28)
* (@GermanBluefox) Fixed `setStateChanged()` writing a real change with `lc` from the time of the call and `ts` from the time of the write, which differed by up to seconds under load, so e.g. influxdb with `changesOnly` did not store the value. Now `lc` = `ts` on a real change, as with `setState()` (#2503)
* (@GermanBluefox) Version 10.6.0 was not published on npm, this release contains its changes
* (@GermanBluefox) Editor: recipes, ready-made automations from the catalog ioBroker.recipes: apply one with your own devices, update it to a new version with a comparison and a warning about local changes, detach it, or export a Blockly script as a recipe ([docs](docs/en/recipes.md))
* (@GermanBluefox) Fixed: a variable in the time field of the Blockly blocks "pause", "timeout" and "interval" became `NaN` since 10.1.0. The adapter warns about scripts saved that way (#2471)

## 10.6.0 (2026-11-19)
* (@GermanBluefox) Added the message "help": a description of all messages for AI agents (e.g. pi-agent), and common.supportedMessages.help

## 10.5.5 (2026-11-17)
* (@GermanBluefox) Editor: log lines are kept when the script list or the log is hidden/shown (#2462)

## 10.5.4 (2026-11-15)
* (@GermanBluefox) Function block diagrams: a STATE_OUT is no longer shown as deviating when the state holds the value with float precision only (#2461)

## 10.5.3 (2026-11-11)
* (@GermanBluefox) Fixed: the cursor of the script editor jumped to the start of the script after the first typed character (when nothing else had updated the editor since the script was opened) and after saving

## 10.5.2 (2026-11-11)
* (@GermanBluefox) Added: function block diagrams - the online view marks a `STATE_OUT` block whose state somebody else changed (VIS, another script, by hand) and shows the value the state holds; the new option "Write the value back" of `STATE_OUT` writes the value of the diagram back then, at most once a second (#2442)
* (@Voodoo2man) Added: Blockly category selection for member IDs and change/ack filters to the enum trigger (#1960)

## 10.5.1 (2026-11-10)
* (@GermanBluefox) Added: function block diagrams - blocks can be pinned (pin button on the block, its menu or the properties): "Arrange automatically" leaves them where they are and arranges the other blocks around them (#2443)
* (@GermanBluefox) Added: function block diagrams - a link can be moved to another input by dragging its connected input; let go where no input is, it is deleted - a mere click on it keeps it (#2438)
* (@GermanBluefox) Added: function block diagrams - the `PID` block has the output `RUN`: `TRUE` while the controller works, i.e. none of `MAN`, `RST` and `HOLD` is active (#2440)
* (@GermanBluefox) Changed: function block diagrams - the online view shows the value of a link that is not BOOL at the input of the target block instead of in the middle of the link (#2444)

## 10.5.0 (2026-11-07)
* (@GermanBluefox) Added: script functions `readDir`, `fileExists`, `chmodFile` and `chownFile` for files in the DB, and `chmodObject` and `chownObject` to change the access rights and the owner of objects and states (only with the option "Enable command setObject"), each with an `...Async` variant
* (@GermanBluefox) Added: function block diagrams - block `CHARCURVE` (characteristic curve, e.g. a heating curve): `OUT` on the straight lines through 2 to 10 points `X1`/`Y1` ... `Xn`/`Yn`, kept at the Y of the outer points beyond them; the points are inputs, so they can be connected too, and the properties show the curve (#2433)

## 10.4.10 (2026-11-04)
* (@GermanBluefox) Fixed: the unsaved changes of the open scripts were lost, when the list of scripts or the log was hidden or shown again (#1739)
* (@GermanBluefox) Added: animated icons in the editor (`@iobroker/gui-components` 10.3.16) - start/stop morphs between play and pause and shows a ring until the instance confirmed it, the restart button turns until the script is restarted, folders open with an animation, animated delete, menu arrow and expert mode symbols, a check mark after saving and copying
* (@GermanBluefox) Added: more animations in the editor - the rows of a folder grow and shrink when it is opened and closed, new scripts light up, the colors of the start/stop buttons fade, the Save/Diff/Cancel buttons and new tabs grow to their width, closed tabs shrink, new log lines slide in, the side menu and the log slide in when they are opened, badges jump when their number grows
* (@GermanBluefox) Added: the log shows the number of new lines, while it does not follow them
* (@GermanBluefox) Added: the history dialog can be maximized (button or double click on its title); the width of the version list and the border between the two sides of the diff can be dragged; buttons jump from change to change; "Take over into the editor" is disabled for a version that is the same as the editor
* (@GermanBluefox) Changed: the diffs (history, unsaved changes, AI suggestions) scroll to the first change and show changed indentation too
* (@GermanBluefox) Updated packages

## 10.4.9 (2026-11-02)
* (@GermanBluefox) Fixed: the restart button of the editor did nothing for a running script since 10.4.7 (#2423)
* (@GermanBluefox) Added: OpenRouter, if it is chosen in the system-wide AI settings of admin (`@iobroker/ai-core` 0.0.6, `@iobroker/ai-gui` 0.0.5)
* (@GermanBluefox) Added: function block diagrams - selection blocks `SEL`, `MUX` and `LIMIT`; the `PID` block got `HOLD`, a dead band `DB`, a manual mode (`MAN`, `YMAN`) and `INV` to reverse its direction
* (@GermanBluefox) Changed: function block diagrams - `RST` of the `PID` block puts out `Y` = 0 (or the limit nearest to it) instead of the P part (#2426)

## 10.4.8 (2026-10-27)
* (@GermanBluefox) Fixed: setting scriptEnabled to true restarts an already running script again (#2417)
* (@GermanBluefox) Fixed: a script that stopped itself with `stopScript()` (or was restarted with `runScript()`) kept running and `scriptEnabled` stayed `true`
* (@GermanBluefox) Added: the AI uses the AI settings of the system that are set up once in admin (System settings → AI) - for new instances and for instances without own keys
* (@GermanBluefox) Fixed: a script started via the `execute` message wrote `scriptEnabled.__execute_<n>` without object, when the instance stopped or the setState limit stopped the script before the output was collected

## 10.4.7 (2026-10-23)
* (@GermanBluefox) Fixed: the AI chat did not see the open script when it was a Blockly script, and an outdated version of it after unsaved edits; the open script is now always the context when no other script is mentioned
* (@GermanBluefox) Fixed: the code mode of the AI chat ignored the open script and wrote an unrelated new script for a request like "turn on the logs in the script"

## 10.4.6 (2026-10-19)
* (@GermanBluefox) Fixed: false "Cannot redeclare block-scoped variable" (TS2451) warnings for `const`s that are declared in several scripts
* (@GermanBluefox) Fixed: `subscribeObject()`/`onObject()` and the rule trigger "On object change" never fired for a pattern with `*`
* (@GermanBluefox) Fixed: a change of a TypeScript script could be ignored after its compilation result could not be stored

## 10.4.5 (2026-10-18)
* (@GermanBluefox) Fixed: a script that did not handle a rejected `setStateAsync` (e.g. of a missing state) or another asynchronous function terminated the adapter
* (@agross) Fixed: TypeScript scripts that import the same module as a global script failed with "Identifier has already been declared"
* (@GermanBluefox) Fixed: the @-mention list of the AI chat showed only the first 13 scripts
* (@GermanBluefox) Fixed: selection of state if predefined

## 10.4.4 (2026-10-16)
* (@GermanBluefox) Fixed: a script that did not handle a rejected `setStateAsync` (e.g. of a missing state) or another asynchronous function terminated the adapter
* (@GermanBluefox) Fixed: instances of different versions
* (@GermanBluefox) Fixed: the AI chat stopped with "m.default is not a constructor"

## 10.4.1 (2026-10-09)
* (@GermanBluefox) Changed: the AI assistant uses the shared libraries `@iobroker/ai-core` and `@iobroker/ai-gui`
* (@GermanBluefox) Fixed: the AI push session is bound to the user who opened it, and testing the values of the AI settings form needs the "execute" right

## 10.4.0 (2026-10-08)
* (@GermanBluefox) The endpoint of an AI request comes out of the configuration and no longer out of the request. An address in the message used to win over the stored one, which was the comfortable way to put a proxy in front of OpenAI - and at the same time the way to have this instance carry the stored key, as the `Authorization` of that request, to an address of somebody else's choosing. Whoever may send a message to this instance could do that. A proxy belongs in the configuration now, where it is entered once by whoever may configure the adapter. The editor never sent an address, so nothing changes for it; the Test buttons of the settings dialog keep trying what stands in the form, with one limit: an address out of the form counts only together with a key out of the form - one's own key to one's own endpoint gives nothing away. In the credential-store mode the saved address is used, so an endpoint of one's own has to be saved before it can be tested there
* (@GermanBluefox) Only an entry that was stored as an AI credential is read from the central credential store. The store holds the secrets of the whole system - a database password, the login of a camera - and a request for "the key of this provider" could name any one of them
* (@GermanBluefox) The `execute` message - which runs a script here, with the whole ioBroker API behind it - checks who asked for it. A message never said on whose behalf it came, so there was nothing to check, and everyone who may send one to this instance could have code executed. Where the js-controller names the user (7.2.5 and newer, which put the user of a socket connection into the message), that user needs the right that a command on the host needs. Where it does not name one - an older controller, a script, an adapter - nothing changes
* (@GermanBluefox) The question before a debug session ("The script will be stopped and must be activated manually after debugging") started the debugging even when it was answered with "Cancel" (#2382)
* (@GermanBluefox) Stopping a debug session could end the debugged process with "uncaught exception: write EPIPE": the inspector process exited at once, although the process it debugs writes its whole log through its pipes and was still shutting down. The inspector now stops that process first and waits till it is really gone, a broken pipe cannot end a debugged script anymore, and the reset of the connection to the debugged process is not reported as an internal error of the inspector (#2382)
* (@GermanBluefox) The AI chat stayed empty when a request took longer than 30 seconds: the answer is pushed as an instance message now instead of waiting for the socket callback
* (@GermanBluefox) An AI answer without content now says why (stop reason, token counts) instead of leaving an empty chat bubble, and every failed request is logged
* (@GermanBluefox) An answer cut off at the output limit is marked as incomplete
* (@GermanBluefox) Sorted the scripts in the `@` list of the AI chat by their path
* (@GermanBluefox) The AI chat can be maximized to the whole editor area (#2389)
* (@GermanBluefox) The AI chat shows a spinner for the whole request, not only until the first tool call
* (@GermanBluefox) Fixed an accepted AI suggestion not reaching the visible editor
* (@GermanBluefox) Fixed the splitters jumping back to their previous width while being dragged
* (@GermanBluefox) Blockly: fixed a parameter of a "JavaScript function" with its default name making the script unsavable
* (@GermanBluefox) Added a script history: saved versions can be listed, compared and restored in the editor. "Saved versions per script" (30 by default, 0 switches it off)
* (@GermanBluefox) Added a "Script history" tab with the used storage per script and buttons to delete single, orphaned or all histories
* (@GermanBluefox) Moved the credentials table to its own tab
* (@GermanBluefox) Mirror: a changed file no longer resets `enabled` and `engine` of the script (#2396)

## 10.3.0 (2026-09-20)
* (@GermanBluefox) The code editor (Monaco), Blockly and the Rules blocks are loaded only when a script of that kind is opened, so the editor starts faster
* (@GermanBluefox) Added function block diagrams (FBD, in the style of CFC): timers, counters, flip-flops, edges, comparison, arithmetic, conversions, control, calendar (cron, sun events), log and messages, and a block with own JavaScript - wired to ioBroker states. See [the description](docs/en/fbd.md)

## 10.2.5 (2026-09-17)
* (@GermanBluefox) Added the functions help dialog in editor

## 10.2.4 (2026-09-14)
* (@GermanBluefox) Rules: selection of state fixed
* (@GermanBluefox) Fixed debugger

## 10.2.0 (2026-09-11)
* (@GermanBluefox) Rules: an empty "and" band folds down to its heading. A rule without conditions runs its actions on every trigger, but that band was still the tallest thing in the rule - a drop area with a 64px floor, the "just check" selector and an "or" row per group, 292px for nothing. It is 41px now and says "without condition", clicking the heading opens it again, dragging a condition over it opens it by itself, and a band that has conditions in it never folds
* (@GermanBluefox) Rules: the block palette takes half the room it did. An entry carried 24px of padding around a 30px icon, which left 66px of sidebar for one line of text - so four blocks filled the whole height and everything else was behind a scrollbar. Entries are 31px apart now, the icon-only tabs above them no longer reserve the height of a label they do not have, and the sidebar is 168px instead of 200px wide. A name too long for that gets the full text as its tooltip. The button that folds the palette away also sits on the palette's line now instead of one pixel to the left of it, where it hung over the edge of the window once the palette was folded away
* (@GermanBluefox) Rules: picking the state of a trigger took the editor down with "n.replace is not a function" when a condition on a string state had no value entered yet. Choosing a state compiles the whole rule again, and the empty value arrived at the comparison as the boolean `false`. A condition without a value now compares against an empty text, and a number entered for a state that is a string is used as its text
* (@GermanBluefox) The script editor now tells the adapter every 10 seconds that it is open, and the adapter keeps the type definitions and the compiler hot while that is the case, so saving a script does not wait for them to be built again. 30 seconds after the last sign of life the GUI counts as gone and everything is given back - about 100 MB. A tab in the background does not count as open, so a forgotten browser tab cannot keep the memory alive for days (#2373)
* (@GermanBluefox) The type definitions of Node.js, ioBroker and the configured libraries were read at every start, whether anything wanted them or not. Only two things do - compiling a TypeScript script and the built-in editor - and they add about 90 MB to the compiler, so they are now read when one of those actually asks. An instance that runs plain JavaScript and is edited elsewhere (mirror directory, external editor) never reads them; the declarations of global JavaScripts are generated without them and come out the same. They can also be switched off for good ("Load type definitions", TypeScript tab) - the editor then loses its autocompletion and TypeScript scripts no longer compile, which the adapter warns about in the log (#2373)
* (@GermanBluefox) Every instance kept two TypeScript language services alive whether it needed them or not, and each one held on to about 95 MB once it had compiled anything. They are now built on the first compilation only, and the declarations of global JavaScripts are stored on the script object the same way compiled TypeScript sources already were - so a restart no longer regenerates them. What a language service does end up building is released again a minute after the last compilation and rebuilt on demand. On a test system this took an instance from 241 MB to 127 MB heap (352 MB to 233 MB RSS) (#2373)
* (@GermanBluefox) The helpers that the script editor draws on its own - the "Explain / Refactor / Test" row above every function, the tooltips for object IDs and CRON expressions, and the inline code suggestions - can be switched off. The instance setting "Show AI helpers in the script editor" (AI settings) does it; it is on by default, so nothing changes for anyone who is happy with them. `Alt+I` still shows the value of the object ID under the cursor when they are off
* (@GermanBluefox) The reasoning of an OpenAI-compatible endpoint was switched off unconditionally: `reasoning_effort: "none"` went out with every request as soon as a custom base URL was configured. That is right for a small local model and wrong for everything else - behind a proxy it turns off the reasoning of the very model one is paying for, or is rejected. It is a setting now ("Reasoning effort"), and the default leaves the parameter out and lets the endpoint decide
* (@GermanBluefox) The AI editor told the adapter how long it was willing to wait, and the adapter never read it: a stuck inline completion held its slot for the full ten minutes instead of the fifteen seconds it asked for
* (@GermanBluefox) The inline completion took the model chosen in the AI chat but picked the provider itself, so a model of one provider could be requested with the credentials and at the endpoint of another. Model and provider are now remembered and used together
* (@GermanBluefox) When two providers offer a model of the same name - a proxy and the vendor behind it, for instance - which of them served it was decided by whichever answered first, and could change from one reload to the next. The provider configured first wins now, so the direct route is preferred over a proxy

## 10.1.4 (2026-09-03)
* (@GermanBluefox) Rules: the text of an action can round the trigger value with `%.1s` - any number of digits after the decimal point, also `%.2old` for the old value - formatted with the decimal separator of the system, so `Kühlschrank zu warm (%.1s°C)` gives `29,4°C` where `%s` gave `29.400000000000002°C`
* (@GermanBluefox) Corrected the function block in blockly
* (@GermanBluefox) A custom OpenAI-compatible AI endpoint answered "Invalid API key" in the inline completion and while loading the model list, although the test button in the settings said "ok": both asked the adapter for the provider `openai`, and the adapter picks the key by that name, so they used the "OpenAI API key" instead of the "Custom API key". The custom endpoint is now addressed as what it is, everywhere (#2369)
* (@GermanBluefox) A configured "Custom API Base URL" also redirected every request meant for OpenAI itself to that address - with the OpenAI key attached and no way to switch it off. The base URL now belongs to the custom endpoint alone, so both can be used side by side. If the key of your custom endpoint is in the "OpenAI API key" field, move it to the "Custom API key" field; the adapter writes a warning in the log if it finds such a setup (#2369)
* (@GermanBluefox) A folded "or"/"else" section of a rule still occupied the 64px every section reserves as a drop target, and showed the top 64px of the very cards it was supposed to hide - clipped, and out of reach of the scrollbar. Being the last thing in the rule, that looked like a rule that could not be scrolled to its end
* (@GermanBluefox) The 1px line between the script tabs and the toolbar stopped 10px short of the left edge and 40px short of the right one: the tab row carried a margin and a `calc(100% - 50px)` width to leave room for the "close all but current" button. Both are padding on the tab strip now, so the line reaches the edges of the pane
* (@GermanBluefox) Blockly was grey in every dark theme - workspace, toolbox and flyout were hard-coded colours, which left a grey block sitting in the middle of, for instance, the navy "modernDark" admin. They follow the colours of the active ioBroker theme now, in light themes as well. The blocks themselves keep the colour of their category

## 10.1.3 (2026-08-30)
* (@GermanBluefox) The plain text export named its files after the script ID instead of the script name, so every dot of a name came out as an underscore - `HK-Balkontuer_v0.1` was exported as `HK-Balkontuer_v0_1.js`, and importing it back renamed the script to that. The files are now named after the script (#2364)
* (@GermanBluefox) Importing a plain text export treated a dot inside a file name as a folder level, so `PW-TV-Control_v0.6.js` created a folder `PW-TV-Control_v0` containing a script named `6`. Only the directories of the ZIP are folders now (#2364)
* (@GermanBluefox) The folder icons in the script tree were drawn at less than half the size of the script icons next to them: they spaced themselves with a padding, and since `CssBaseline` sets `box-sizing: border-box` that padding was subtracted from their 20px instead of being added to them. They use a margin now, like the script icons always did (#2360)
* (@GermanBluefox) The log below the editor could not be resized while a script was open: the editor area guessed its height from the height the tabs and the toolbar were expected to have, hung over the bottom edge of its pane and covered the 8px splitter with the horizontal scrollbar of the editor, which swallowed the mouse click. The three parts now share the height as a flex column (#2351)
* (@GermanBluefox) The script list cut off long names, although there was still free space next to them: the space for the buttons at the end of a row was a fixed 185px, which is more than the three buttons occupy, and it did not account for the icon column
* (@GermanBluefox) Fixed the Blockly comment block: the text was written in white on the yellow block and could not be read, the editor opened somewhere else on the page instead of over the block, and on a smartphone or tablet it did not open at all and left the whole workspace unusable until the page was reloaded (#2348)
* (@GermanBluefox) Fixed the script mirror for folder names containing regular expression characters: a folder called e.g. `Lampen (Flur` aborted the synchronization with a `SyntaxError`, a folder called e.g. `[ab]` silently synchronized the scripts of another folder (#2239)
* (@GermanBluefox) The Blockly block "http (POST)" got a "content type" selector, so an API that insists on `Content-Type: application/json` no longer needs an `exec` block. "automatic" is the default and behaves exactly as before, "own" allows any other type (#1983)
* (@GermanBluefox) `getSchedules()` returned the schedules of the time wizard of **all** scripts, even without the argument `true`. Now only the schedules of the own script are returned (#2164)
* (@GermanBluefox) `clearSchedule()` did not accept the objects that `getSchedules()` returns for schedules of the time wizard, so such a schedule stayed in the script and in the schedule counter (#2164)
* (@GermanBluefox) `clearSchedule()` can now clear the CRON jobs of other scripts too, as documented for `getSchedules(true)` (#2164)
* (@GermanBluefox) `getSchedules()` no longer lists the already canceled schedules of the own script in an `onStop` callback (#2164)

## 10.1.2 (2026-08-24)
* (@GermanBluefox) Added new rule blocks
* (@krobipd) Fixed saving of Blockly scripts under Blockly 13: a script containing a named timeout, interval or schedule could not be saved anymore - the save button did not appear (#2349)
* (@krobipd) Fixed saving of Blockly scripts containing a function with a return value and no statements (#1958)
* (@krobipd) The Blockly regression tests now also cover saving: every block is serialized the way the editor does it and reloaded to the same code
* (@krobipd) When a block fails while the script is regenerated after a change, the editor now shows the error instead of silently never offering the save button; a failing export shows its error too

## 10.1.1 (2026-08-24)
* (@GermanBluefox) The credentials of the central storage (Basic settings -> Credentials) are available in the scripts as `SECRETS`, e.g. `SECRETS.CameraPassword.key`. The values are decrypted, read-only and are updated live when a credential is edited in the admin UI
* (@GermanBluefox) The editor knows the credentials that exist: after `SECRETS.` it offers their names, and after the next dot exactly the fields the selected credential has
* (@GermanBluefox) Added the Blockly block "credential", which reads one field of the central credential storage
* (@GermanBluefox) The instance settings list the available credentials with their fields and the expression a script uses for them

## 10.1.0 (2026-08-16)
* (@GermanBluefox) Turned `strict` off again for the scripts, as TypeScript 6 enables it by default
* (@GermanBluefox) Added the tab "TypeScript" to the settings, where the compiler options for the scripts can be configured
* (@GermanBluefox) Added snapshot tests for the Blockly code generation (`npm run test:blockly`)
* (@GermanBluefox) Removed two leftover `.only` markers that had disabled almost the whole test suite
* (@GermanBluefox) Pinned the line endings of transformed TypeScript sources to LF, so a compiler update cannot rewrite every script
* (@GermanBluefox) Moved the micro benchmarks into `npm run test:performance`, as they measure relative speed against timeouts and cannot block a build
* (@GermanBluefox) Updated Blockly from 11.1.1 to 13.2.1. The generated code is unchanged
* (@GermanBluefox) `updateBlockly.js` now copies from the installed npm package instead of cloning the git master branch, so the shipped Blockly version is reproducible
* (@GermanBluefox) Blockly is now bundled from the npm package instead of being loaded as vendored script tags. Custom blocks of other adapters keep working unchanged
* (@GermanBluefox) Removed 828 kB of vendored Blockly code from the repository
* (@GermanBluefox) Converted all block definitions from JavaScript to TypeScript. The generated code is unchanged
* (@GermanBluefox) Fixed the object blocks under Blockly 13: the attribute rows were no longer right-aligned, and editing the attributes of an "object" block threw
* (@GermanBluefox) Dropped the dead field editor code of the CRON and script fields, which had been written against Blockly 1.x
* (@GermanBluefox) Fixed the multi-and/multi-or blocks under Blockly 13, which threw when their conditions were edited
* (@GermanBluefox) Removed a phantom block type "Convert" that a stray assignment in the conversion blocks had registered
* (@GermanBluefox) Added `BLOCKLY_TS.md` for adapter developers: what Blockly 13 changed for custom blocks and how to write them in TypeScript
* (@GermanBluefox) Moved the Blockly translations into `words.json` and typed the lookup helpers
* (@GermanBluefox) Redesign of Rules
* (@GermanBluefox) Added a wizard to the rule editor that builds a rule step by step - trigger, condition and action are configured in place, and the last step shows the finished rule
* (@GermanBluefox) The wizard opens by itself for a newly created rule - once, and not for a duplicated one. Afterwards it stays available in the block palette
* (@GermanBluefox) Fixed the type declarations of 3rd party libraries: they were placed under the name the library has on disk while their `package.json` went to the name the scripts import, so TypeScript never connected the two and everything imported from such a library was `any` (#2341)
* (@GermanBluefox) Stopped wrapping a library's declarations in `declare module`, which cut a barrel file off from what it re-exports. Declarations that are not a module themselves are still wrapped
* (@GermanBluefox) Fixed following the imports inside a declaration file: only the first import of a file was followed, and only if it was on the first line. For rxjs 6 that loaded 6 of its ~800 declaration files
* (@GermanBluefox) Side effect imports (`import "./x";`) inside a declaration file are now followed as well. `@iobroker/types` consists of nothing else, so the `ioBroker.*` types were missing in scripts and in the editor
* (@GermanBluefox) A definition file that cannot be read no longer discards all type declarations of its package
* (@GermanBluefox) Added regression tests for the type declarations of 3rd party libraries, which compile against them and insist that wrong code is rejected
* (@GermanBluefox) `createState` now stringifies `common.def` of an object, json or array state, as js-controller expects it and as `setState` already does with the value. Creating such a state with an initial value no longer warns "Default value has to be stringified" (#2307)
* (@GermanBluefox) Documented that an object in the second position of `createState` is always the `common`, and how to give a state a non-primitive initial value
* (@GermanBluefox) Restored the check of the mirror path in the instance configuration. It was lost when the admin configuration moved to `jsonConfig.json`, so a forbidden path was accepted without a word and only refused later in the log (#2296)
* (@GermanBluefox) The mirror path field now explains what the directory has to be, and suggests one
* (@GermanBluefox) Scripts are no longer deleted from the database when the mirror directory as a whole becomes unreachable, e.g. because a share is not mounted
* (@GermanBluefox) Libraries that name their declarations through an `exports` map are typed now. Their legacy `types` field is often a stub pointing at a file that does not exist - rxjs 7 is one - which left everything imported from them as `any` (#928)
* (@GermanBluefox) The declarations of a library are laid out around its entry point, so `moduleResolution: node10` finds it even when they live in a subdirectory
* (@GermanBluefox) The manifest handed to TypeScript describes that layout instead of the one on disk. An `exports` map pointing at paths that do not exist there made TypeScript refuse the library altogether
* (@GermanBluefox) The package.json of a library is read from disk instead of through Node, which refuses it when the library does not export it
* (@GermanBluefox) Fixed the mirror tests on macOS. They asserted on the first event a watcher reported, while `fs.watch` there works at directory granularity and sends an event for the watched directory before the one for the file. They now wait for the change they are about, and say what arrived instead if it never comes
* (@GermanBluefox) Made the mirror tests independent of how long a watch takes to arm. The change under test is repeated while waiting, so it cannot be made before the watcher is listening - the same commit produced a green and a red macOS job over that
* (@GermanBluefox) Added a wizard to the rule editor that builds a rule step by step - trigger, condition and action are configured in place, and the last step shows the finished rule

## 10.0.0 (2026-08-04)
* (@GermanBluefox) TypeScript 6 support
* (@GermanBluefox) GUI was migrated to React 19 and MUI 9
* (@GermanBluefox) Showed the host name in the instance selection dialog

## 9.3.1 (2026-06-18)
* (@GermanBluefox) Added the possibility to execute one-way scripts without saving it

## 9.3.0 (2026-06-17)
* (@GermanBluefox) Implemented the support for credentials manager in the configuration

## 9.2.4 (2026-06-08)
* (arteck) Performance optimizations part 2
* (arteck) fix filter in tab scripts
* (@GermanBluefox) Fixed a subscription leak on script stop for RegExp-notation string ids (dispatch index)
* (@GermanBluefox) `extendObject` no longer throws into the script when the object contains non-clonable values (e.g. functions)

## 9.2.3 (2026-05-27)
* (arteck) Performance optimizations done
* (@GermanBluefox) Added on mouse over the value of the state

## 9.2.2 (2026-05-07)
* (Eistee82) Fix: AI chat mode tooltip no longer covers the dropdown options (issue #2201) — moved tooltip to the left of the selector
* (Eistee82) Clarified the AI chat mode descriptions in the tooltip: Agent is for larger models with tool support and handles both analysis and script creation, Code is for smaller models without tool support (uses two-step plan-then-code) — translations updated in all 11 languages
* (@GermanBluefox) Added the "is state exists" block to blockly

## 9.2.1 (2026-04-30)
* (@GermanBluefox) See previous changelog entries

## 9.2.0 (2026-04-30)
* (@GermanBluefox) Agent keys are encrypted now. You must enter your keys anew!
* (Eistee82) AI API keys are now stored encrypted and only used server-side (`encryptedNative` + `protectedNative`); the frontend never sees them
* (Eistee82) Code Lens above every top-level function/class/arrow with `💡 Explain | 🔧 Refactor | ✅ Tests` actions
* (Eistee82) Inline Chat Widget (Ctrl+Alt+I) directly in the editor with response preview and Apply button
* (Eistee82) Inline diff for AI "Show diff": only the targeted lines change as red/green, the rest of the script stays untouched; Accept replaces just those lines
* (Eistee82) Six VS-Code-like AI actions in the Monaco editor (right-click menu, Ctrl+Alt+I/E/R/C/F shortcuts, and `/explain`, `/refactor`, `/comment`, `/fix`, `/tests`, `/ask` slash commands with German aliases)
* (Eistee82) Hover over an ioBroker object ID in any string literal to see a rich tooltip with object metadata and the current live state — works without AI
* (Eistee82) Anthropic agent mode (native `tool_use`/`tool_result` blocks) and 10 new Monaco editor tools so the AI agent can read/navigate/edit the live editor
* (Eistee82) `search_datapoints` covers every object type (channels, devices, folders, enums, …) and matches on role; `get_object_info` lists children for containers — fixes finding aliases/motion-sensors modeled as channels
* (Eistee82) Non-chat model filter expanded (embeddings, image/audio/video/TTS, transcription, moderation, web-search, Ollama single-task models, …)

## 9.2.0 (2026-04-11)
* (Eistee82) AI Chat panel with multi-provider support, tool calling, inline completions, and smart-apply
* (Eistee82) Fix: prevent duplicate 'Stopping script' log when script is not running
* (Eistee82) Fix: only restart scripts on the instance that owns them
* (Eistee82) Added OID display mode toggle for Blockly editor: 4 display modes (Name, Name path, State ID, Full ID) with toolbar dropdown, context menu, optional object icons, and translations in 11 languages
* (Eistee82) Node 25 compatibility: replaced deprecated rmdirSync with rmSync in build tasks
* (@GermanBluefox) Added support for plain import/export
* (@GermanBluefox) Correcting error in configuration
* (@GermanBluefox) disallow writing into node_modules folder by scripts
* (@GermanBluefox) Correcting start of the script more than one time if restart is triggered
* (@GermanBluefox) All delayed writings are stopped by the script stop
* (@GermanBluefox) Added check if a script has been modified by another user/window
* (@GermanBluefox) Make the instance number more prominent

## 9.1.1 (2026-03-19)
* (GermanBluefox) Small GUI optimizations
* Added support for custom OpenAI-compatible API endpoints (e.g. Ollama, LM Studio, Google Gemini, DeepSeek, OpenRouter)
* Added configurable base URL in adapter settings
* Models are now fetched dynamically from the configured API endpoint
* Added the "Test API connection" button in adapter settings
* Added error handling with user-friendly messages for unreachable providers
* Added retry functionality for failed model loading
* All API calls (models + chat) are proxied server-side to avoid CORS issues with local providers
* Strip LLM thinking artifacts from responses (for local models like Ollama)

## 9.0.18 (2026-01-11)
* (@GermanBluefox) Corrected an error message with `lastSync`
* (@klein0r) Corrected JavaScript filter

[Older changelogs can be found there](CHANGELOG_OLD.md)

## 9.0.17 (2025-12-14)
* (@GermanBluefox) Added possibility to encrypt scripts with password (only for vendors)

## 9.0.11 (2025-07-29)
* (@GermanBluefox) Corrected the rule editor if the condition is empty
* (@GermanBluefox) Corrected types for TypeScript

## 9.0.10 (2025-07-27)
* (@klein0r) Added Blockly block to format a numeric value
* (@GermanBluefox) Fixing some blocks in blockly: cron, time
* (@GermanBluefox) Added a new block: "unconditional return"
* (@GermanBluefox) Type definitions for TypeScript were updated
* (@GermanBluefox) Corrected bug with deleting of sub-folders

## 9.0.7 (2025-06-29)
* (@GermanBluefox) Fixing some blocks in blockly: time, function

## 9.0.6 (2025-06-18)
* (@GermanBluefox) Speed-up loading of GUI
* (@GermanBluefox) Migrating old blocks to new format

## 9.0.4 (2025-06-16)
* (@GermanBluefox) Corrected script editor for Polish language
* (@GermanBluefox) Corrected import of Blockly blocks
* (@GermanBluefox) Corrected editing of Blockly

## 9.0.3 (2025-06-12)

* (@GermanBluefox) Corrected the rule editor
* (@GermanBluefox) Removed the unused JS files

## 9.0.2 (2025-06-04)

* (@klein0r) Added possibility to escape chars in formatTimeDiff
* (@GermanBluefox) Back-end was migrated to TypeScript
* (@GermanBluefox) Breaking change: removed "request" module
* (@GermanBluefox) Added prettier for scripts

## 8.9.2 (2025-04-27)

* (@GermanBluefox) Updated packages for GUI
* (@GermanBluefox) Used TypeScript for an admin component

## 8.9.1 (2025-01-26)

* (@GermanBluefox) Corrected blockly function editor
* (@GermanBluefox) Corrected creation of folders

## 8.9.0 (2025-01-22)
* (@GermanBluefox) Migrated GUI to TypeScript
* (@klein0r) Added count attribute to getHistory in blockly

## 8.8.3 (2024-09-05)
* (bluefox) Fixed object selector in rules

## 8.8.2 (2024-08-07)
* (bluefox) updated dependencies

## 8.8.0 (2024-08-05)
* (@klein0r) Added option to register notifications via scripts
* (@klein0r) Fixed sendTo block with an empty name list

## 8.7.7 (2024-08-04)
* (@klein0r) Fixed import scripts dialog
* (@klein0r) Allowed removing all custom packages (empty list)

## 8.7.6 (2024-07-28)
* (foxriver76) fix error with subpath imports in scripts

## 8.7.5 (2024-07-27)
* (@klein0r) Fixed right aligned script names when using multiple instances
* (foxriver76) added fallback for all require calls in scripts

## 8.7.4 (2024-07-27)
* (foxriver76) added fallback to require the adapters `request` module if no own installed

## 8.7.3 (2024-07-25)
* (@klein0r) Fixed script deletion (icon was missing)
* (@klein0r) Fixed some translations and Blockly definitions

## 8.7.2 (2024-07-23)
* (foxriver76) fixed subpath imports with controller v6 (needs js-controller v6.0.9)

## 8.7.1 (2024-07-22)
* (foxriver76) load the correct typings for TypeScript scripts with js-controller v6 (needs js-controller v6.0.9)

## 8.7.0 (2024-07-18)
* (klein0r) Escape all field inputs correctly when using single quotes
* (klein0r) Added sandbox function to subscribe to all enum members
* (klein0r) Added Blockly block to subscribe to all enum members
* (klein0r) Added sandbox functions to start/restart/stop an instance
* (klein0r) Added Blockly block to start/restart/stop an instance
* (klein0r) Added Blockly block to start/stop a script
* (klein0r) Added Blockly result blocks for script messages
* (klein0r) Fixed onLog / onLogUnregister return types
* (foxriver76) fixed issue in importing additional node modules for packages which do not provide a default export (e.g. `mathjs`)
* (bluefox) Removed `withStyles` from GUI

## 8.6.0 (2024-06-14)

* (foxriver76) fixed issue with additional node modules which are installed from GitHub (controller v6)
* (klein0r) Added new Blockly block to save http response into a temp file
* (klein0r) Escape single quotes in all object Blockly blocks
* (klein0r) Grouped Blockly blocks / changed order of blocks
* (klein0r) Allow multi line comments

## 8.5.2 (2024-06-11)

* (foxriver76) fixed issue with additional node modules when using js-controller version 6
* (klein0r) Added Blockly block to check if a text includes another text
* (klein0r) Fixed onFile error when file has been deleted

## 8.5.1 (2024-06-10)

* (klein0r) Added Blockly dark theme
* (klein0r) Fixed sendTo custom parameters with special chars

## 8.5.0 (2024-06-07)

* (klein0r) Ack flag on state object has priority (in setState/setStateDelayed)
* (klein0r) Fixed all blockly declarations (to avoid warnings in logs)
* (klein0r) Updated Blockly Core to 10.4.3

## 8.4.3 (2024-06-04)

* (klein0r) Added response time to httpGet and httpPost result
* (klein0r) Added trigger block to ack new values
* (bluefox) Allowed selecting different ChatGPT models for AI code generator

## 8.4.2 (2024-05-28)

* (klein0r) Fixed createState (removed redundant native attributes)
* (winnyschuster) Fixed astro custom component

## 8.4.1 (2024-05-26)

* (klein0r) Fixed httpPost block
* (klein0r) Just raise deprecated warnings once per script start/usage

## 8.4.0 (2024-05-25)

* (klein0r) Added checks/warnings for more incorrect blockly connections
* (klein0r) Added option to disable certificate validation in httpGet
* (klein0r) Added expire option to Blockly block
* (klein0r) Fixed variables.astro times when date is not available
* (klein0r) Fixed jsonConfig for libraries and library typings
* (klein0r) Implemented new js-controller 6.x functions for package handling
* (klein0r) Updated to ChatGPT-4o

## 8.3.1 (2024-05-13)

* (paul53) Allow negative values in formatTimeDiff
* (klein0r) Updated tests and fixed Blockly translations

## 8.3.0 (2024-05-09)

* (klein0r) Added createTempFile to sandbox
* (klein0r) Fixed log message on script start
* (klein0r) Added instance/from to a log window (like in admin)

## 8.2.0 (2024-05-07)

* (PeterVoronov) Added toArray to a result object of $-selector
* (klein0r) Added Blockly block for onLog

## 8.1.1 (2024-05-03)

* (klein0r) Updated Blockly/JS and Rules/JS image (as svg)

## 8.1.0 (2024-05-03)

* (bluefox) Updated admin config to jsonConfig (dropped materialize)

## 8.0.3 (2024-04-11)

* (klein0r) Updates dependencies (latest adapter-react-v5 framework)

## 8.0.2 (2024-04-08)

* (klein0r) Forced downgrade of a socket-client (object change issues)

## 8.0.1 (2024-04-08)

* (klein0r) Fixed some missing translations (uk)
* (klein0r) Raised supported ecmaVersion from es2021 to es2022 (node18)

## 8.0.0 (2024-04-05)

NodeJS >= 18.x and js-controller >= 5 are required

* (klein0r) Breaking change: Removed support for binary states (deprecated since v6.2.0)
* (klein0r) Breaking change: Protected filesystem (iobroker-data/files) to prevent a direct file writes
* (klein0r) Breaking change: request property has been removed from the sandbox (require the module if still needed)
* (klein0r) Added blockly block for global variables (e.g. script name)
* (klein0r) Added missing functions to protectFS
* (klein0r) Fixed httpPost (missing data)
* (klein0r) Fixed hasAttribute blockly block
* (klein0r) Fixed parenthesis insertion in blockly for multi and/or
* (PeterVoronov) Added setStateChanged / setStateChangedAsync

## 7.11.1 (2024-03-28)

* (klein0r) Added exec result blockly block
* (klein0r) Protect iobroker-data/files to avoid direct writes with node:fs
* (klein0r) Escape single quotes in blockly obj attributes

## 7.11.0 (2024-03-26)

* (klein0r) Added blockly block for a read and write file
* (klein0r) Allow selecting other object types than state in some blocks
* (klein0r) Improved translations
* (klein0r) Removed 'type' from dropdown (is always 'state')
* (klein0r) Use highlight in search (instead of select)
* (klein0r) Added option for httpGet to receive arraybuffer (download files)

## 7.10.2 (2024-03-25)

* (klein0r) Fixed httpGet/httpPost issue when using without options
* (klein0r) Updated integration testing
* (klein0r) Protect JSONl file access

## 7.10.1 (2024-03-22)

* (klein0r) Fixed cron trigger

## 7.10.0 (2024-03-21)

* (klein0r) Added warning icon if state value is connected to trigger block (instead of object id)
* (klein0r) Copy date object in getAstroDate
* (klein0r) Added object id as tooltip

## 7.9.4 (2024-03-20)

* (klein0r) Fixed urlencoding for basic auth in url (user:pass)
* (klein0r) Added warning icon if trigger is positioned inside of another trigger or loop

## 7.9.3 (2024-03-19)

Removed request (deprecated since 4+ years from sandbox defaults)

* (klein0r) Added timeout option for http blocks
* (klein0r) Added option for basic auth in url (user:pass)

## 7.9.2 (2024-03-18)

* (klein0r) Added new block for http response

## 7.9.1 (2024-03-15)

* (klein0r) Configurable trigger warning limit (default: 100 per script)
* (klein0r) Allow using objects in create state blocks for common
* (klein0r) Added warning if latitude or longitude is not configured correctly

## 7.9.0 (2024-03-13)

* (klein0r) Added block to create new objects
* (klein0r) Added HTTP get and post function
* (klein0r) Dropped support of coffeescript (deprecated since version 6.0.0)
* (klein0r) Raise warning if more than 100 triggers have been registered (per script)
* (klein0r) Fixed astro state calculation (and display server time in dialog)

## 7.8.0 (2024-01-29)

* (klein0r) Added block for multiple `or` conditions
* (klein0r) Raised supported ecmaVersion from es2018 to es2021
* (klein0r) Fixed getIdByName (returned the same id as an array)

## 7.7.0 (2024-01-14)

* (klein0r) Added block for multiple `and` conditions

## 7.6.3 (2024-01-11)

* (klein0r) Fixed bug in formatTimeDiff Blockly

## 7.6.2 (2024-01-02)

* (klein0r) Added missing console.info()
* (klein0r) Added missing type hints
* (klein0r) Creation of astro states is now optional
* (klein0r) Fixed logging of objects/sets

## 7.6.0 (2023-12-26)

* (klein0r) Added schedules by state value (scheduleById)

## 7.5.1 (2023-12-18)

* (klein0r) Added option for calendar week to Blockly
* (klein0r) Fixed unpaired round brackets of getMinutes (Blockly)

## 7.5.0 (2023-12-15)

* (klein0r) Blockly: Day of week as number always returns 1 (monday) to 7 (sunday)
* (klein0r) Fixed layout of script type selection
* (klein0r) Fixed sendto with multiple instances (for callback / timeout handling)

## 7.4.0 (2023-12-08)

* (klein0r) Download script as XML file (export)
* (klein0r) Import script as file (upload)
* (klein0r) Hide global folder if expert mode is disabled

## 7.3.0 (2023-12-07)

* (klein0r) Updated blockly logo
* (klein0r) Always set variables like isDaylightSaving
* (klein0r) Added astro times as states
* (klein0r) Fixed copied time blocks

## 7.2.0 (2023-12-04)
NodeJS 16.x is required

* (klein0r) Added function to format time difference `formatTimeDiff`
* (klein0r) Added blockly blocks for `formatTimeDiff`
* (klein0r) messageToAsync was not working without options
* (klein0r) Added timeout and custom options for sendToAsync
* (klein0r) Fixed valid switch statement expressions
* (klein0r) Added text replacement, cound and reverse blocks
* (klein0r) Added list reverse block

## 7.1.6 (2023-10-24)
* (bluefox) Fixed pushover rules block

## 7.1.5 (2023-10-09)
* (bluefox) Added play-ground for ChatGPT (API key required)

## 7.1.4 (2023-08-09)
* (bluefox) Added version to the side menu
* (klein0r) Added blockly blocks for `getHistory` and calculated times

## 7.1.1 (2023-06-20)
* (bluefox) corrected the script export

## 7.1.0 (2023-06-13)
* (klein0r) Added new blocks: new line, random number, value between min and max, if empty
* (klein0r) Updated blockly core to v9.3.3
* (bluefox) corrected blockly

## 7.0.8 (2023-06-12)
* (klein0r) Corrected trigger block
* (klein0r) Corrected typescript V5
* (bluefox) coffescript was degraded to the previous version
* (bluefox) tried to correct vscode font
* (bluefox) reverted blockly to the previous version

## 7.0.5 (2023-06-06)
* (klein0r) reset timeouts in blockly
* (klein0r) added additional blockly blocks

## 7.0.4 (2023-06-06)
* (bluefox) packages updated
* (bluefox) Files are used for export of scripts

## 7.0.3 (2023-03-16)
* (bluefox) made the editor visible in full height
* (paul53) small fixes on blockly and translations are made

## 7.0.2 (2023-03-13)
* (bluefox) Breaking change: all usages of `jsonata` must be rewritten to use promises.
* (bluefox) Breaking change: all blockly scripts with `jsonata` blocks must be changed (just move some blocks) and saved anew.
* (bluefox) Extended `createState` command with possibility to create aliases. 
* (bluefox) Corrected CRON card in rules 
* (bluefox) Added additional options to show the attributes of object in blockly
* (bluefox) Corrected `existsStateAsync` function
* (bluefox) Added `isDaylightSaving` state to indicate day-saving time
* (AlCalzone) Pinned `@types/node` to v14
* (bluefox) Added list of astrological events in GUI

## 6.2.0 (2023-02-17)
* (Apollon77) Prevented duplicate schedule triggering with inaccurate RTC clocks
* (Apollon77) Fixed sendToAsync and sendToHostAsync
* (Apollon77) Added rename/renameFile(Async) methods
* (Apollon77) Deprecated get/setBinaryState(Async) methods and log a message on usage. Use Files instead!
* (Apollon77) Deprecated usage of own states in javascript.X.scriptEnabled/Problem and log a message on usage. Use own states in 0_userdata.0 instead!
* (bluefox) added axios to pre-installed modules. `request` will be removed in the future

## 6.1.4 (2022-11-14)
* (bluefox) Corrected small error in rules
* (bluefox) Tried to fix debug mode

## 6.1.3 (2022-11-03)
* (Apollon77) Prevent the adapter crash when some script could not be compiled

## 6.1.2 (2022-11-03)
* (bluefox) Added ukrainian translation

## 6.1.0 (2022-11-03)
* (Apollon77) Add a configurable check for the number of setStates per Minute to prevent scripts from taking down ioBroker. Default is 1000 setState per minute. Only stops if the number is reached 2 minutes in a row!
* (Apollon77) Add createAlias method to create aliases for states
* (Apollon77) Add setStateDelayed to selector
* (Apollon77) Add options to exec command
* (Apollon77) Fix issues with cancelling schedules when stopping scripts
* (bluefox) Corrected debug mode

## 6.0.3 (2022-09-14)
* (AlCalzone) Downgrade Typescript to prevent errors with global typescript scripts

## 6.0.1 (2022-08-19)
* (bluefox) Fixed the wizard schedule
* (bluefox) Done small fixes on GUI

## 6.0.0 (2022-07-18)
* (bluefox) Removed support of coffeescript
* (bluefox) All coffee-scripts will be compiled to javascript permanently

## 5.8.10 (2022-07-15)
* (klein0r) Added variable timeout block
* (klein0r) Added `getInterval` and `getTimeout` blocks
* (klein0r) Added `sendTo` for scripts and message trigger blocks
* (bluefox) Corrected the syntax highlighting

## 5.8.8 (2022-07-13)
* (bluefox) Corrected error by start of GUI

## 5.8.7 (2022-07-12)
* (klein0r) Fixed function edit dialog (cursor jumps to first position)
* (klein0r) Added error message when using number or boolean as trigger id

## 5.8.5 (2022-07-07)
* (bluefox) Added preparations for cloud

## 5.8.3 (2022-06-27)
* (bluefox) Updated the object select dialog

## 5.8.2 (2022-06-22)
* (bluefox) Updated some packages 
* (bluefox) Made it work with ioBroker cloud

## 5.8.1 (2022-06-09)
* (bluefox) Allowed using javascript behind reverse proxy
* (bluefox) If adapter parameter set to null in `writeFile/readFile`, it will be used `0_userdata.0`

## 5.8.0 (2022-06-01)
* (bluefox) Implemented onFile and offFile functions (available with js-controller 4.1+)
* (Apollon77) Add sendToAsync und sendToHostAsync methods
* (bluefox) Added support of the custom rule plugins (actually only telegram)

## 5.7.0 (2022-05-08)
* (Apollon77) Allows sending of messages to the scripts also from adapters and CLI by sending "toScript" message (see [onMessage Documentation](https://github.com/ioBroker/ioBroker.javascript/blob/master/docs/en/javascript.md#onmessage))
* (Apollon77) Lists returned by $-selector are now unified and do not contain double entries 
* (Apollon77) Fix subscribe multiple object ID lists in blockly

## 5.6.1 (2022-05-03)
* (Apollon77) Allow subscribing multiple object ID lists in blockly
* (Apollon77) Make sure lists returned by $-selector do not contain duplicates

## 5.5.4 (2022-04-03)
* (bluefox) Tried to solve the problem with the font

## 5.5.3 (2022-03-25)
* (bluefox) Fixed getObjectAsync function if object does not exist

## 5.5.2 (2022-03-23)
* (bluefox) Added new rules action block: sum two states (or minus)

## 5.5.0 (2022-03-22)
* (Apollon77) Prevent Mirror directory being set to central ioBroker directories because can produce various issues
* (Apollon77) Fixed existsState and existsObject
* (bluefox) Fixed translations

## 5.4.5 (2022-03-20)
* (Apollon77) Fix existsState and existsObject

## 5.4.3 (2022-03-17)
* (Apollon77) Fix handling of month schedules with given date list
* (Apollon77) Optimize scheduling to make sure to not miss triggers if callbacks would need too long

## 5.4.2 (2022-03-15)
* (Apollon77) Fix automatic start of Rules scripts when starting adapter

## 5.4.1 (2022-03-15)
* (Apollon77) Fix blockly subscribes broken in 5.4.0

## 5.4.0 (2022-03-13)
* (Apollon77) Automatically create missing folder objects when states are created using createState
* (Apollon77) Fix special characters in blockly subscribe logic
* (Apollon77) Fix timing issue where state updates could not be current on startup
* (Apollon77) Fix state name handing
* (Apollon77) Fix potential crash cases reported by Sentry

## 5.3.3 (2022-03-06)
* (bluefox) Added async functions: createStateAsync, deleteStateAsync

## 5.3.2 (2022-03-06)
* (Apollon77) fix problem that scripts were not starting when scriptsEnabled State was triggered (or startScript was used)
* (Apollon77) Make sure callbacks on startScript/stopScript work and Async variants also resolve
* (Apollon77) Make sure startScriptAsync, stopScriptAsync and runScriptAsync resolve in debug mode too

## 5.3.1 (2022-03-03)
* (Apollon77) Add missing callback check in setObject

## 5.3.0 (2022-03-02)
* (Apollon77) Prevent some crash cases reported by Sentry (IOBROKER-JAVASCRIPT-A3)
* (Apollon77) Fix Enum Updates
* (Apollon77) Optimize making sure data are current for synchronous return of states/objects even for asynchronous action cases before
* (Apollon77) Make sure admin files is cleaned up on update
* (Apollon77) update channel/device structures for $ selector on object updates
* (Apollon77) Adjustments for js-controller 4.0

## 5.2.21 (2022-01-16)
* (bluefox) Fixed build process

## 5.2.19 (2022-01-10)
* (AlCalzone) Fixed broken dependency

## 5.2.18 (2021-12-14)
* (klein0r) Fixed some german translations
* (winnyschuster) Fixed astro schedules

## 5.2.16 (2021-11-19)
* (bluefox) Fixed the font in the editor

## 5.2.15 (2021-11-18)
* (agross) Added the monitoring of symlinks my mirroring
* (Apollon77) Fix two crash cases reported by Sentry

## 5.2.14 (2021-11-17)
* (AlCalzone) Typings improvement
* (winnyschuster) added "Solar noon" to astro-list
* (agross) Allow to define different states for reading and writing alias values

## 5.2.13 (2021-09-13)
* (AlCalzone) Fixed the loading of Node.js typings

## 5.2.12 (2021-09-12)
* (bluefox) Fixed the font in the editor

## 5.2.10 (2021-09-08)
* (bluefox) Parse variables to floats for mathematical operations
* (bluefox) Names with the dot at the end are not allowed anymore
* (bluefox) The blockly sounds are disabled

## 5.2.9 (2021-09-02)
* (Apollon77) Make sure day of weeks is an array (Sentry IOBROKER-JAVASCRIPT-7Y)
* (bluefox) Report to sentry is disabled in GUI if sentry is deactivated
* (bluefox) Fixed many GitHub issues

## 5.2.8 (2021-07-22)
* (bluefox) Fixed the debug of scripts

## 5.2.7 (2021-07-17)
* (bluefox) Fixed error in rules

## 5.2.6 (2021-07-16)
* (bluefox) Added fallback for admin4

## 5.2.3 (2021-07-08)
* (agross) Fix imports like "rxjs/operators" for versioned npm modules

## 5.2.2 (2021-07-06)
* (Apollon77) Add support to install npm packages as defined version (name@version)

## 5.2.1 (2021-07-05)
* (Apollon77) Adjust logging for "array"/"object" type handling

## 5.2.0 (2021-07-04)
* IMPORTANT: Admin 5.1.9 is now required for this JavaScript version!
* (Apollon77) BREAKING: Convert state values for object types "array"/"object" to stringified  as required by js-controller 3.3. This means such objects should not be "JSON.parsed" after reading!
* (foxriver76) add adapter to tier 1 for js-controller 3.3 (this means will be started first!)
* (bluefox) Implemented the change of theme and the expert mode via admin
* (bluefox) fixed the error with the simulation
* (Xyolyp) Blockly: Allow Value read from datapoint as switch input
* (ThomasPohl) Blockly: add text_multiline block
* (Apollon77) Prevent crash case(Sentry IOBROKER-JAVASCRIPT-70)

## 5.1.3 (2021-03-23)
* (bluefox) fixed the error in the debugging

## 5.1.2 (2021-03-22)
* (bluefox) Showed the runtime information for the rules

## 5.1.1 (2021-03-21)
* (bluefox) Implemented the debug of the instances from javascript adapter

## 5.1.0 (2021-03-19)
* (bluefox) Implemented the debug of scripts possibility

## 5.0.15 (2021-03-13)
* (bluefox) Rules: added "use trigger value" for the "set action" blocks

## 5.0.14 (2021-03-11)
* (bluefox) fixed the font for the editor

## 5.0.12 (2021-03-07)
* (bluefox) fixed error in blockly

## 5.0.11 (2021-03-07)
* (bluefox) added date to the time condition

## 5.0.10 (2021-03-07)
* (bluefox) added date to the time condition

## 5.0.9 (2021-03-04)
* (bluefox) fixed the error if no condition

## 5.0.8 (2021-03-03)
* (bluefox) Translations
* (bluefox) Added the "set state with delay" block

## 5.0.7 (2021-03-02)
* (bluefox) Added the pushsafer block

## 5.0.6 (2021-03-01)
* (bluefox) Implemented the hysteresis

## 5.0.5 (2021-02-28)
* (bluefox) Implemented the toggle functionality

## 5.0.4 (2021-02-28)
* (bluefox) Fixed errors in rules

## 5.0.3 (2021-02-28)
* (bluefox) Implemented the memory for condition

## 5.0.2 (2021-02-27)
* (bluefox) Fixed error in the rules

## 5.0.0 (2021-02-27) [Birthday edition]
* (bluefox) added the rules engine

## 4.11.0 (2021-02-16)
* (Apollon77) Add some additional checks for getSchedules
* (Garfonso) make sure promisified methods reject with Error instead of string so that async errors can be catched correctly
* (Huseriato) update some german blockly translations

## 4.10.15 (2021-01-31)
* (Apollon77) Handle more cases with invalid script names/state-ids (Sentry IOBROKER-JAVASCRIPT-5W)

## 4.10.14 (2021-01-25)
* (Apollon77) Handle more cases with invalid script names/state-ids (Sentry IOBROKER-JAVASCRIPT-5R)

## 4.10.13 (2021-01-24)
* (Apollon77) Handle more cases with invalid script names/state-ids (Sentry IOBROKER-JAVASCRIPT-4B)

## 4.10.11 (2021-01-22)
* (Apollon77) Optimize error handling in createState and file mirror again

## 4.10.10 (2021-01-22)
* (Apollon77) Do not try to set a state value if object creation was not successful (Sentry IOBROKER-JAVASCRIPT-5G)
* (Apollon77) Make sure no incorrect states are trying to be set (Sentry IOBROKER-JAVASCRIPT-5F, IOBROKER-JAVASCRIPT-5A)

## 4.10.9 (2021-01-13)
* (Apollon77) Make sure to end all Timeouts
* (Apollon77) Prevent crash case (Sentry IOBROKER-JAVASCRIPT-51)

## 4.10.8 (2020-12-07)
* (paul53) Corrected `variables.isDayTime`
* (AlCalzone) catch errors during virtual-tsc compile calls
* (Apollon77) Prevent crash case (Sentry)

## 4.10.7 (2020-12-03)
* (Apollon77) Prevent crash case (Sentry IOBROKER-JAVASCRIPT-4Q)
* (paul53) Corrected `variables.isDayTime`

## 4.10.6 (2020-12-01)
* (AlCalzone) TypeScripts which augment the global scope are now correctly compiled
* (AlCalzone) If no type declarations are found for an installed package, `require` will no longer show the error "module not found"
* (AlCalzone) Removed the `--prefix` argument in `npm install`, so package installations on Windows no longer mess up the install directory
* (bluefox) Corrected the set of the binary state

## 4.10.5 (2020-11-15)
* (bluefox) null timeouts are checked now

## 4.10.4 (2020-11-09)
* (bluefox) null timeouts are checked now
* (AlCalzone) Correction for the typescript with async functions

## 4.10.3 (2020-11-08)
* (bluefox) Corrected search in scripts

## 4.10.1 (2020-11-04)
* (AlCalzone) In global TypeScripts, `import` can now be used
* (AlCalzone) Iteration of `$(...)` query results in TypeScript no longer causes compilation to fail
* (AlCalzone) Already-compiled TypeScripts are now recompiled after an update of the adapter to benefit of potential fixes
* (bluefox) Corrected schedule on date object
* (bluefox) Corrected the moving of scripts
* (bluefox) Corrected search tab
* (bluefox) Corrected the calculation of isDayTime variable
* (bluefox) Corrected `trim()` issue by CRON builder  
* (bluefox) Corrected functions call in blockly
* (bluefox) Corrected CRON name in blockly

## 4.9.8 (2020-11-01)
* (bluefox) Corrected search in blockly

## 4.9.7 (2020-10-28)
* (Apollon77) Fix possible crash case (Sentry IOBROKER-JAVASCRIPT-47, IOBROKER-JAVASCRIPT-44)
* (AlCalzone) pass ID as the result, not the error to the callback of createState
* (AlCalzone) update the editor's type declarations when switching scripts
* (AlCalzone) The corrections for typescript were added

## 4.9.4 (2020-10-19)
* (AlCalzone) corrected the crash IOBROKER-JAVASCRIPT-40
* (AlCalzone) corrected typescript for async/await

## 4.9.3 (2020-10-12)
* (bluefox) Corrected the function calls.
* (AlCalzone) Optimized the typescript compilation

## 4.9.0 (2020-10-09)
* (bluefox) All scripts support now `await` calls. THIS COULD HAVE SOME SIDE-EFFECT (unknown yet). 
* (AlCalzone) Matched the exact ID if the $ selector contains no wildcard
* (bluefox) Added new block in blockly: "pause" 
* (bluefox) Changed the order of folders and scripts to "folders first".
* (bluefox) Extend the documentation.
* (bluefox) Corrected the error with blockly and "day of week" conversion.

## 4.8.4 (2020-09-21)
* (bluefox) Make the mirroring instance adjustable
* (bluefox) Correct the dark mode for blockly
* (bluefox) Corrected the special variables: isDayTime and dayTime

## 4.8.2 (2020-09-20)
* (Bluefox) Added the settings for columns in the state selection dialog

## 4.8.0 (2020-09-17)
* (AlCalzone) add xyzAsync methods and wait/sleep
* (Apollon77) Prevent a crash case (Sentry IOBROKER-JAVASCRIPT-3N)

## 4.7.4 (2020-09-10)
* (Bluefox) Fixed JS editor in blockly

## 4.7.3 (2020-09-06)
* (Bluefox) Fixed the select ID dialog

## 4.7.2 (2020-09-05)
* (Bluefox) Fixed blockly problem

## 4.7.1 (2020-09-04)
* (Bluefox) Fixed styling

## 4.7.0 (2020-09-03)
* (AlCalzone) Allowed async functions whenever a callback is accepted
* (AlCalzone) Allowed `true` as 2nd parameter in getObject
* (AlCalzone) Forced TypeScript to treat each script as a separate module
* (Bluefox) Replaced the Select-ID dialog

## 4.6.26 (2020-08-24)
* (Apollon77) Catch error case when npm installation fails (Sentry IOBROKER-JAVASCRIPT-3K)
* (Apollon77) Prevent crash case in mirroring (Sentry IOBROKER-JAVASCRIPT-3M)

## 4.6.25 (2020-08-24)
* (bluefox) Fixed the loading of page

## 4.6.23 (2020-08-19)
* (AlCalzone) fix type resolution for rxjs in TypeScripts

## 4.6.22 (2020-07-30)
* (Apollon77) caught some more file errors in mirror logic

## 4.6.21 (2020-07-28)
* (Apollon77) caught some more file errors in mirror logic (Sentry IOBROKER-JAVASCRIPT-2X, IOBROKER-JAVASCRIPT-3C)

### 4.6.20 (2020-07-26)
* (Apollon77) make sure 0_userdata.0 objects/states are not overwritten on createState 

### 4.6.19 (2020-07-26)
* (Apollon77) Prevent wrong errors when setting "null" values for states
* (Apollon77) Prevent potential crash when no typings could be found (Sentry IOBROKER-JAVASCRIPT-2T)
* (Apollon77) catch an error in mirroring functionality( Sentry IOBROKER-JAVASCRIPT-2V)
* (Apollon77) make sure names are handled correctly if they are not strings (Sentry IOBROKER-JAVASCRIPT-2Y) 
* (Apollon77) make sure invalid schedules can not crash adapter (Sentry IOBROKER-JAVASCRIPT-31)
* (Apollon77/paul53) Allow "deleteState" with full javascript.X object Id again (from same instance only)
* (bluefox) Revert changes for sync getState, because "on change" detection is broken 
* (AlCalzone) Several issues with Typescript, Typings and virtual-tsc optimized and fixed
* (bluefox) Store JS in browser cache by enabling serviceWorkers
* (Apollon77) prevent multiple script restarts on fast file content change for mirroring or fast object changes

### 4.6.17 (2020-05-25)
* (bluefox) Fixed error with warnings collapsed blocks
* (Apollon77) optimize Sentry error reporting to prevent false positives

### 4.6.16 (2020-05-24)
* (bluefox) Corrected sendTo and clear delay blocks. 

### 4.6.15 (2020-05-23)
* (bluefox) BREAKING: Please check "stopTimeout" blocks in your blockly scripts that the correct timeout name is listed there and correct after the update!
* (paul53) fix "control" blockly node with "delete delay if running"
* (foxriver76) change dependencies with Admin

### 4.6.14 (2020-05-19)
* (bluefox) Names for scripts can not have dots anymore. They will be replaced by "_"
* (bluefox) "schedule" name is not allowed for CRON
* (bluefox) Convert strings to Date by formatDate

### 4.6.13 (2020-05-19)
* (bluefox) Fixed blockly blocks because of deprecated functions
* (bluefox) Corrected schedule wizard
* (AlCazone) Update monaco editor

### 4.6.8 (2020-05-16)
* (bluefox) Fixed blockly blocks because of deprecated functions
* (bluefox) Corrected schedule wizard 

### 4.6.4 (2020-05-15)
* (bluefox) Corrected block: request, exec

### 4.6.1 (2020-05-11)
* (bluefox) Updated blockly to 3.20200402.1
* (bluefox) Added to blockly the switch/case block. 
* (Mic-M) fix log crash
* (Apollon77) Add new Sentry key and exclude user script exceptions
* (Garfonso) Several fixes and optimizations for Mirroring functionality
* (Apollon77) add support for 0_userdata.0 to createState and deleteState 

### 4.5.1 (2020-04-17)
* (Apollon77) Nodejs 10 is new minimum Version!
* (Apollon77) Add Sentry for use in js-controller 3.0 and React component
* (Apollon77) prevent warnings with js-controller 3.0
* (Garfonso) fix enum object cache handling
* (bluefox/Apollon77) enhance existsState

### 4.4.3 (2020-03-03)
* (klein0r) Added JSONata for Object conversion

### 4.4.2 (2020-02-10)
* (Apollon77) Fix Astro functions and error message
* (Apollon77) usage with all kinds of admin ports and reverse proxies optimized

### 4.4.0 (2020-02-08)
* (Apollon77) Add new socket.io client library to prevent errors

### 4.3.8 (2020-02-07)
* (bluefox) Fixed the authentication error detection

### 4.3.7 (2020-01-26)
* (bluefox) Made adapter compatible with js-controller >= 2.2.x 

### 4.3.5 (2020-01-26)
* (bluefox) fixed the load of zip files if more than one host

### 4.3.4 (2019-10-28)
* (bluefox) Values are showed in select ID dialog
* (bluefox) Allow select with $ the schedule objects

### 4.3.3 (2019-10-28)
* (bluefox) Search in scripts was corrected

### 4.3.2 (2019-10-27)
* (AlCalzone) Fix syntax help for Node.js runtime methods (#418)
* (AlCalzone) Target ES 2017 in TypeScript (#419)
* (AlCalzone) Automatically load declarations for 3rd party modules (#422)
* (bluefox) Functions with non latin text are working now

### 4.3.1 (2019-10-16)
* (bluefox) Fixed login with non-admin user
* (bluefox) fixed log
* (bluefox) Some GUI fixes

### 4.3.0 (2019-10-09)
* (bluefox) log handlers were implemented
* (bluefox) fixed the error with $ selector and with disabled subscribes

### 4.2.1 (2019-10-07)
* (bluefox) implement inter-script communication.
* (bluefox) Implemented the mirroring on disk
* (bluefox) Translation for other languages was added

### 4.1.16 (2019-08-24)
* (bluefox) Fixed the errors in editor

### 4.1.15 (2019-08-24)
* (bluefox) Added the polish language to CRON
* (bluefox) Fixed the import of scripts

### 4.1.14 (2019-07-14)
* (bluefox) Fixed locale settings

### 4.1.13 (2019-06-02)
* (bluefox) fixed Monaco Loading
* (bluefox) added missing blockly element
* (AlCalzone) Improved the warning message when assigning a variable of wrong type to a state
* (thewhobox) Added selector blockly, language strings, regexp
* (thewhobox) Fixed Blockly bug
* (paul53) fixed for suncalc.getTimes between middle night and nadir

### 4.1.12 (2019-03-07)
* (bluefox) Schedule was corrected

### 4.1.8 (2019-02-03)
* (jkuehner) Updated the blockly to the latest code
* (bleufox) scriptEnabled variables not only for experts
* (bleufox) fixed one error with "cannot extract blockly"
* (bluefox) GUI fixes
* (bluefox) show problem scripts as yellow pause icon

### 4.0.12 (2019-01-20)
* (Apollon77/AlCalzone) fixes unwanted changes in last version
* (SchumyHao) Add Chinese support

### 4.0.11 (2019-01-14)
* (bluefox) add set/getBinaryState

### 3.7.0 (2018-05-05)
* (bluefox) Used VM2 as sandbox. The script errors will be caught.
* (bluefox) refactoring: split into many modules
* (AlCalzone) Change TypeScript version range to include TS 3.0+

### 3.6.5 (2019-02-13)
* (bluefox) Error with formatDate was fixed

### 3.6.4 (2018-02-05)
* (bluefox) Pattern error is fixed

### 3.6.3 (2018-01-31)
* (bluefox) Fixing the CSS for CRON dialog
* (bluefox) Fixing the reorder of scripts

### 3.6.1 (2018-01-23)
* (bluefox) Pattern error is fixed

### 3.6.0 (2017-12-28)
* (bluefox) more translations are added
* (bluefox) update blockly engine

### 3.5.1 (2017-11-14)
* (bluefox) fixed: sometimes MSG is not defined
* (AlCalzone) TypeScript support (preparations)
* (bluefox) add sendToHost call
* (bluefox) protect exec call
* (bluefox) add getStateDelayed function

### 3.4.4 (2017-09-12)
* (soef) typo error in line number correction fixed

### 3.4.1 (2017-08-12)
* (soef) patternMatching optimized

### 3.4.0 (2017-08-06)
* (bluefox) Support of new admin

### 3.3.12 (2017-07-24)
* (bluefox) file and line info added to log outputs

### 3.3.11 (2017-07-18)
* (bluefox) fix build CRON block

### 3.3.9 (2017-06-18)
* (bluefox) Add the toggle blockly block

### 3.3.8 (2017-05-22)
* (Apollon77/bluefox) Accept for subscribes arrays of IDs

### 3.3.6 (2017-05-17)
* (bluefox) add the genitive month for formatDate

### 3.3.4 (2017-04-01)
* (bluefox) Catch error by request if host unavailable
* (bluefox) add "request" to script namespace

### 3.3.3 (2017-03-27)
* (bluefox)Fix stopScript

### 3.3.2 (2017-03-18)
* (bluefox) Support of system coordinates

### 3.3.1 (2017-03-15)
 * (bluefox) fix error if no scripts exists

### 3.3.0 (2017-03-14)
* (bluefox) all callbacks in try/catch

### 3.2.8 (2017-03-08)
* (bluefox) Translations

### 3.2.7 (2017-03-03)
* (bluefox) allow creation of states for other javascript instances

### 3.2.6 (2017-02-14)
* (bluefox) Fix import of scripts
* (bluefox) Ask to save before start the script

### 3.2.5 (2017-01-23)
* (bluefox) Extend compareTime function with astro features

### 3.2.4 (2017-01-13)
* (bluefox) fix stopScript

### 3.2.3 (2017-01-05)
* (bluefox) Try to fix error with sayit

### 3.2.2 (2016-12-17)
* (bluefox) Allow with stopScript() to stop itself

### 3.2.1 (2016-11-24)
* (bluefox) Fix error with subscribe for only required states

### 3.2.0 (2016-11-14)
* (bluefox) Fix error with of blocks in adapters
* (bluefox) Support of subscribe for only required states
* (bluefox) add delFile
* (bluefox) fix error with names

### 3.1.0 (2016-10-12)
* (bluefox) Support of blocks in adapters
* (bluefox) Move sendTo blocks into adapters

### 3.0.10 (2016-09-30)
* (bluefox) New blocks: compare time, write state
* (bluefox) Documentation

### 3.0.9 (2016-09-20)
* (bluefox) Bugfixing of blockly

### 3.0.7 (2016-09-09)
* (bluefox) add ack for trigger in blockly
* (bluefox) add block to get info about trigger
* (bluefox) start description of blockly
* (bluefox) add runScript functions
* (bluefox) disable zoom on wheel in blockly
* (bluefox) fix block: time compare

### 3.0.6 (2016-09-07)
* (bluefox) add extendObject function
* (bluefox) add custom sendTo block
* (bluefox) add multiple trigger block

### 3.0.5 (2016-09-03)
* (bluefox) Fix sendTo blocks

### 3.0.4 (2016-09-01)
* (bluefox) Support of convert day of week into text in blockly

### 3.0.3 (2016-08-29)
* (bluefox) Fixed the convert date block

### 3.0.2 (2016-08-28)
* (bluefox) Change name of sandbox debug variable

### 3.0.1 (2016-08-27)
* (bluefox) Fix disabling of script

### 3.0.0 (2016-08-27)
* (bluefox) Beta Release with Blockly


### 2.3.4 (2016-08-24)
* (bluefox) fix sayIt Block

### 2.3.2 (2016-08-18)
* (bluefox) add more blockly modules
* (bluefox) add debug mode and verbose mode

### 2.3.1 (2016-08-13)
* (bluefox) modify blockly modules
* (bluefox) give back some response even if state does not exist
* (bluefox) blockly support

### 2.3.0 (2016-07-01)
* (bluefox) export/import of scripts

### 2.2.1 (2016-06-27)
* (bluefox) fix delete state

### 2.2.0 (2016-06-16)
* (bluefox) adapter is compatible with redis

### 2.1.9 (2016-06-09)
* (bluefox) add for script onStop handler

### 2.1.8 (2016-05-31)
* (bluefox) do not show error if regexp ID

### 2.1.7 (2016-05-29)
* (bluefox) keep configured libraries by upgrade (once more)

### 2.1.5 (2016-05-29)
* (bluefox) keep configured libraries by upgrade

### 2.1.4 (2016-05-28)
* (bluefox) catch an error if some system object changed, e.g. _design/history

### 2.1.3 (2016-05-24)
* (bluefox) fix warning with wrong types one more time

### 2.1.2 (2016-05-23)
* (bluefox) fix warning with wrong types

### 2.1.1 (2016-05-21)
* (bluefox) try to fix "Duplicate name" error
* (bluefox) modify readFile/writeFile commands
* (gh-god) fix stop of script and unsubscribe
* (paul53) check type of set value and min, max by setState

### 2.1.0 (2016-05-13)
* (bluefox) add getHistory command

### 2.0.6 (2016-04-17)
* (bluefox) fix error in GUI

### 2.0.5 (2016-04-13)
* (bluefox) do not update script on save
* (bluefox) add lines wrap

### 2.0.4 (2016-03-15)
* (bluefox) sort drop down group selector
* (bluefox) check if object yet exists, when creates group

### 2.0.3 (2016-03-08)
* (bluefox) fix edit of instance
* (bluefox) add instance variable

### 2.0.2 (2016-02-20)
* (bluefox) fix start of scripts on adapter start
* (bluefox) add new scope variable "name" to print name of script: ```log(name) => script.js.common.ScriptName```

### 2.0.1 (2016-02-20)
* (bluefox) fix resize of script window
* (bluefox) delete state even if no object exists

### 2.0.0 (2016-02-19)
* Breaking changes.
* (bluefox) Support of script groups
* (bluefox) global scripts have name script.js.global.ScriptName and not script.js.ScriptName_global

### 1.2.0 (2016-02-11)
* (bluefox) start creation of tests
* (bluefox) add deleteState function

### 1.1.12 (2016-02-05)
* (bluefox) fix adapterSubscribe

### 1.1.11 (2016-02-03)
* (bluefox) do not allow empty IDs in pattern by subscription

### 1.1.10 (2016-02-02)
* (bluefox) fix error by getObject if object does't exist

### 1.1.9 (2016-02-01)
* (bluefox) use v1.0-pre version of node-schedule

### 1.1.8 (2016-01-31)
* (bluefox) try another version of node-schedule

### 1.1.7 (2016-01-31)
* (bluefox) use older node-schedule version 0.5.1

### 1.1.6 (2016-01-31)
* (bluefox) update node-schedule version

### 1.1.5 (2016-01-25)
* (bluefox) fix adapterSubscribe and adapterUnsubscribe

### 1.1.4 (2016-01-22)
* (bluefox) fix error by states to control activity of scripts

### 1.1.2 (2016-01-21)
* (bluefox) fix error by setStateDelayed
* (bluefox) add clearStateDelayed
* (bluefox) add javascript.INSTANCE.scriptEnabled.SCRIPT_NAME state to control activity of scripts

### 1.1.1 (2015-12-16)
* (bluefox) fix error if id is regExp

### 1.1.0 (2015-12-14)
* (bluefox) fix setObject
* (bluefox) implement adapterSubscribe/adapterUnsubscribe

### 1.0.9 (2015-12-08)
* (bluefox) clear enums cache if some enum changed
* (bluefox) add getSubscriptions function

### 1.0.8 (2015-11-30)
* (bluefox) fix error if name is null

### 1.0.7 (2015-11-16)
* (bluefox) Add setObject function

### 1.0.6 (2015-11-15)
* (angelnu) Add getAstroDay and isAstroDay functions.

### 1.0.5 (2015-11-03)
* (bluefox) fix clearSchedule

### 1.0.4 (2015-11-03)
* (bluefox) add unsubscribe

### 1.0.3 (2015-10-30)
* (bluefox) add clearSchedule function (only for non astro function)

### 1.0.2 (2015-10-12)
* (bluefox) allow break the "each" by returning of false value.

### 1.0.1 (2015-10-06)
* (bluefox) enable resize of columns in select ID dialog

### 1.0.0 (2015-10-05)
* (bluefox) fix error with regex and name
* (bluefox) adapter is stable => make 1.0.0

### 0.5.9 (2015-09-26)
* (bluefox) update ace editor

### 0.5.8 (2015-09-23)
* (bluefox) add new function "setStateDelayed"

### 0.5.7 (2015-09-13)
* (bluefox) change createState: if "def" exists, the state will be created with "def" value.

### 0.5.6 (2015-09-10)
* (bluefox) allow set state of object if value was never set

### 0.5.5 (2015-08-23)
* (bluefox) fix error if many additional npm packets

### 0.5.4 (2015-08-17)
* (bluefox) new function getIdByName

### 0.5.3 (2015-08-15)
* (bluefox) fix error with regexp

### 0.5.2 (2015-08-05)
* (bluefox) make edit buttons (in admin tab) visible
* (bluefox) add console.log, console.warn, console.error commands
* (bluefox) update packets

### 0.5.1 (2015-07-27)
* (bluefox) fix error with enums

### 0.5.0 (2015-07-27)
* (bluefox) extend getObject with enum names and add new function getEnums

### 0.4.13 (2015-07-20)
* (bluefox) sort scripts alphabetically and globals at begin

### 0.4.12 (2015-07-17)
* (bluefox) fix error in getObjectEnums

### 0.4.11 (2015-07-13)
* (bluefox) fix error with selector and enums

### 0.4.9 (2015-07-11)
* (bluefox) fix channelName and channelId and optimize matching

### 0.4.8 (2015-06-29)
* (bluefox) fix select dialog

### 0.4.7 (2015-06-28)
* (bluefox) own tab in admin
* (bluefox) cron editor (limited)

### 0.4.6 (2015-06-16)
* (bluefox) global scripts

### 0.4.5 (2015-06-04)
* (bluefox) fix error with schedule and sunday

### 0.4.4 (2015-06-03)
* (bluefox) show error if suncalc cannot calculate time and set time to 23:59:59

### 0.4.3 (2015-06-01)
* (bluefox) show error if suncalc cannot calculate time

### 0.4.2 (2015-05-16)
* (bluefox) fix error with invalid additional packages

### 0.4.0 (2015-05-16)
* (bluefox) allow additionally install other npm packages for javascript

### 0.3.2 (2015-04-30)
* (bluefox) fix warning with createState

### 0.3.1 (2015-04-29)
* (bluefox) fix astro function

### 0.3.0 (2015-03-22)
* (bluefox) extend createState with native and common
* (bluefox) add new convert functions: toInt, toFloat, toBool

### 0.2.6 (2015-03-16)
* (bluefox) convert automatically grad to decimal grad
* (bluefox) fix some errors

### 0.2.5 (2015-03-16)
* (bluefox) enable on('localVar', function ()...)

### 0.2.4 (2015-03-16)
* (bluefox) fix error with astro. Add longitude and latitude to settings.
* (bluefox) fix selector if brackets are wrong
* (bluefox) make possible use "on" instead schedule

### 0.2.3 (2015-03-06)
* (bluefox) extend readme
* (bluefox) add "change: 'any'" condition to trigger on updated value

### 0.2.2 (2015-03-04)
* (bluefox) fix log function

### 0.2.1 (2015-03-02)
* (bluefox) fix sendTo function

### 0.2.0 (2015-02-24)
* (bluefox) add functions to sandbox: formatDate, writeFile, readFile

### 0.1.12 (2015-02-21)
* (bluefox) fix createState and expand it.

### 0.1.11 (2015-01-10)
* (bluefox) fix "on('state1', 'state2');"

### 0.1.10 (2015-01-04)
* (bluefox) catch errors if states deleted

### 0.1.9 (2015-01-04)
* (bluefox) add settings page

### 0.1.8 (2015-01-03)
* (bluefox) enable npm install

### 0.1.7 (2014-12-12)
* (bluefox) check errors if invalid object.

### 0.1.6 (2014-12-08)
* (bluefox) add some log outputs.

### 0.1.5 (2014-11-26)
* (bluefox) fix context of all callbacks.

### 0.1.4 (2014-11-22)
* (bluefox) Support of jquery like selector $. See above for details.

### 0.1.3 (2014-11-16)
* (bluefox) Support of wrapper "cb" for callbacks in script. (Expert mode)

### 0.1.2 (2014-11-15)
* (bluefox) support change, delete and add of the scripts without restart of adapter

### 0.1.1
* (hobbyquaker) fixed typo

### 0.1.0
* (hobbyquaker) require() in scripts works now
* (hobbyquaker) fixes

### 0.0.2
* (hobbyquaker) CoffeeScript support
* (hobbyquaker) fixes

### 0.0.1
* (hobbyquaker) first release
