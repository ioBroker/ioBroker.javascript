"use strict";
/**
 * The answer of the message `help`: what the instance answers, written for AI agents (e.g. ioBroker.pi-agent, or
 * the MCP server with `send_to`) and script authors. Keep it in sync with `onMessage` in main.ts and with the AI
 * commands of `@iobroker/ai-core` (`AI_COMMANDS`, `JS_AI_ALIASES` in ai.ts).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.HELP = exports.COMMANDS = void 0;
/** Every command `onMessage` answers; `write` = the command changes something */
exports.COMMANDS = [
    { command: 'help', write: false },
    // for agents and scripts
    { command: 'toScript', write: true },
    { command: 'jsMessageBus', write: true },
    { command: 'execute', write: true },
    { command: 'checkScript', write: false },
    { command: 'calcAstro', write: false },
    { command: 'calcAstroAll', write: false },
    { command: 'restartScript', write: true },
    { command: 'pauseScript', write: true },
    { command: 'resumeScript', write: true },
    { command: 'getScriptVersions', write: false },
    { command: 'getScriptVersion', write: false },
    { command: 'getHistoryUsage', write: false },
    { command: 'deleteHistory', write: true },
    { command: 'prettier', write: false },
    { command: 'getSecrets', write: false },
    { command: 'findPlainSecrets', write: false },
    { command: 'getIoBrokerDataDir', write: false },
    { command: 'getRecipes', write: false },
    { command: 'getStateUsages', write: false },
    { command: 'getHealth', write: false },
    { command: 'getRunStatistics', write: false },
    // the editor and the settings
    { command: 'editorPing', write: false },
    { command: 'loadTypings', write: false },
    { command: 'debug', write: true },
    { command: 'debugStop', write: true },
    { command: 'rulesOn', write: true },
    { command: 'rulesOff', write: true },
    { command: 'fbdWatch', write: true },
    { command: 'fbdDebug', write: true },
    { command: 'ai:providers', write: false },
    { command: 'ai:models', write: false },
    { command: 'ai:chat', write: true },
    { command: 'getAvailableAiProviders', write: false },
    { command: 'testApiConnection', write: false },
    { command: 'chatCompletion', write: true },
];
exports.HELP = `ioBroker.javascript: runs the scripts of ioBroker (JavaScript, TypeScript, Blockly, Rules, function block
diagrams). A script is an object script.js.<folder>.<name> (common.source, common.enabled, common.engine =
system.adapter.javascript.<n>). An agent can call a script that waits for messages, run a piece of code once,
start, stop and restart scripts, read the stored versions of a script and get the sun times of the location.
Scripts are written and changed as script objects (setObject), not by messages.

Commands (sendTo javascript.0):
- toScript (alias jsMessageBus) {script?, message, data?, instance?}: hands data to the scripts that registered
  onMessage(message, (data, callback) => ...). script: the ID of one script ("script.js.<folder>.<name>");
  without it every script of this instance with such a handler gets it. instance (a number or "javascript.<n>"),
  if given, must name this instance. The answer is what the script passes to its callback (the first answer
  counts); no answer at all if no running script handles message or it does not call back (wait for the
  timeout). Which messages a script takes, its source tells (onMessage('...')).
- execute {source, engineType?, timeout?, verbose?, logLevel?, maxLogs?}: runs the code once in this instance,
  with the whole script API (getState, setState, $, sendTo, exec, ...) and the global scripts; after timeout ms
  (default 5000, 0-60000) it is stopped with its timers and subscriptions: {ok, error?, engineType, runtime,
  truncated, logs: [{ts, severity, message}], output (the log lines as text)}. Results come out through log()
  or console.log() (into the answer, not into the ioBroker log). engineType "Javascript/js" (default) or
  "TypeScript/ts" ("ts"); verbose (default true): also a line for every getState, setState, ...; logLevel: the
  lowest level returned (silly, debug, info, warn, error); maxLogs default 5000; code is accepted for source.
  Not while a debug session runs. If the controller names the user, that user needs the right to execute
  commands on the host: else {ok: false, error}.
- checkScript {source, engineType?}: checks code without running it - the syntax of a JavaScript, the errors of
  the TypeScript compiler (with the declarations of the global scripts) for a TypeScript: {ok, engineType,
  wouldRun, problems: [{severity (error|warning), line, column, message, sourceLine, approximate?}]}. Lines and
  columns from 1, in the source as given (approximate: the nearest line found). ok: no error; wouldRun: whether
  this instance would start it (a TypeScript with errors only if the setting "no emit on error" is off).
- calcAstro {latitude?, longitude?, sunriseEvent?, sunriseOffset?, sunriseLimitStart?, sunriseLimitEnd?,
  sunsetEvent?, sunsetOffset?, sunsetLimitStart?, sunsetLimitEnd?}: sunrise and sunset of today (also if
  already past, despite the names) as this instance takes them for day and night (variables.isDayTime):
  {nextSunrise: {isValidDate, serverTime, date}, nextSunset: {...}}. serverTime "HH:MM:SS" in the local time of
  the host, date ISO (UTC). Everything left out comes from the settings of the instance; events: dawn, sunrise,
  sunriseEnd, goldenHourEnd, solarNoon, goldenHour, sunsetStart, sunset, dusk, nauticalDusk, night, nightEnd,
  nauticalDawn, nadir; offsets in minutes; limits "HH:MM" (not earlier / not later). Send at least {} (without
  a message there is no answer).
- calcAstroAll {the same}: all sun times of today (the events above, isValidDate false and "n/a" for those that
  do not happen, e.g. night in summer) plus nextSunrise and nextSunset, sorted by time:
  {<event>: {isValidDate, serverTime, date}}.
- restartScript {script}: restarts a running script of this instance: {result: "script"}; a global script
  restarts the whole instance: {result: "instance"}; {error} if it does not run, is not of this instance or the
  user the controller names may not write objects. An explicit restart also ends a pause.
- pauseScript {script, options: {durationMs?, until?, stableMs?, timeoutMs?, onTimeout?, reason?}, by?}: stops a
  script of this instance and starts it again after durationMs or when the conditions "until" are met, whatever
  comes first (at least one of them): {result: {paused: true}}, or {result: {paused: false, alreadyMet: true}}
  if the conditions are met already and nothing was done. A condition is {id, equals?, min?, max?, ack?, q?,
  maxAgeMs?} for a state or {instance, connected?}; an array of them = all at the same time. The script stays
  enabled, its local variables are lost, triggers in the meantime are dropped; the pause survives a restart of
  the instance. onTimeout "stayPaused" (default) or "resume". Prefer this to disabling a script for a while.
- resumeScript {script}: ends the pause and starts the script: {result: {resumed}}, false if it was not paused.
  Both answer {error} as restartScript does. All pauses: state info.pausedScripts (JSON).
- getScriptVersions {id}: the stored versions of a script (every change of its source, newest first; as many
  as the setting historyVersions, default 30, 0 = none, plus the oldest): {versions: [{ts, from, user, size,
  lines, protected?}]}, [] if none. getScriptVersion {id, ts}: {source} of one version (encrypted if protected)
  or {error}.
- getHistoryUsage: {rows: [{id, exists, versions, bytes}], total: {scripts, versions, bytes}}.
- deleteHistory {id, ts?} or {orphans: true} or {all: true}: deletes stored versions (one, all of a script,
  those of deleted scripts, or all), never the scripts: {deleted, bytes} or {error}.
- prettier {code, type?}: formats code (type "typescript" for TypeScript): {code} or {error}.
- getSecrets: {enabled, secrets: [{name, fields}]}: the credentials scripts read as SECRETS.<name>.<field> (no
  values). getIoBrokerDataDir: {dataDir, sep}.
- findPlainSecrets {source}: where passwords, tokens or keys seem to stand in plain text in the source of a script:
  {secrets: [{start, end, credentials?}]} - offsets in the source from 0, end exclusive; credentials = how a script
  reads the same value, e.g. ["SECRETS.mail.password"], if the user who asks is known (js-controller 7.2.5) and may
  read them. Never the value itself. With {xml} of a Blockly script:
  {blocks: [{id, hidden?, credentials?}]}; hidden = in a text that is covered by this block.
- getRecipes {force?}: the catalog of automation recipes (Blockly templates, setting recipesUrl), without
  internet the stored copy: {recipes, buildTime, loaded, fromCache?, hidden, version, url, error?}. A script made
  from a recipe carries common.recipe = {id, version, params, hash}.
- getStateUsages {ids?, lang?}: which scripts use which states and objects (the calls in the sources, what the
  running scripts subscribed, and what the scripts read and wrote since the instance started): {version: 1,
  usages: [{id, pattern?, access?: [read|write|trigger], where, objectId, link, active?, runtime?}]}. With ids
  only the usages of these IDs and the patterns that match them. runtime: true = the source does not name the ID
  (e.g. it is computed). An ID that is not listed may still be used by a script that did not run yet.
- getHealth {lang?}: for the system health of admin, what is wrong now: [{check, severity, lens, subject, title,
  message, link}] - enabled scripts that do not run (and why), global scripts with errors, npm modules of the
  settings that could not be installed, a mirror directory that does not work, Blockly scripts that wait "NaN"
  ms, scripts that call outdated functions, scripts with passwords in plain text. [] if all is well.
- getRunStatistics {days?}: how often the scripts ran (triggers and schedules) and failed in the last days (7):
  {enabled, keepDays, days, recorded: ms per cell, scripts: {<id>: {<cell>: [events, schedules, errors, finished,
  elapsedMs]}}}. cell = weekday * 24 + hour in the time of the host, 0 = Sunday; recorded 0 = not recorded.
- editorPing, loadTypings, debug, debugStop, rulesOn, rulesOff, fbdWatch, fbdDebug, ai:providers, ai:models,
  ai:chat, getAvailableAiProviders, testApiConnection, chatCompletion: for the editor and the settings, not for
  agents.

States (javascript.0.*):
- scriptEnabled.<folder>.<name>: true starts the script script.js.<folder>.<name> (a running one restarts),
  false stops it; scriptProblem.<folder>.<name>: true after an error of the script.
- variables.isDayTime, variables.dayTime (current time), variables.isDaylightSaving; with the setting
  createAstroStates variables.astro.<event> (today's sun times).
- Every state a script writes carries from = system.adapter.javascript.<n> and c = the ID of the script, e.g.
  "script.js.common.Light": to find out which script changed a state, read c of the state (or of its history).

How to talk to the user:
- Name scripts by their name and folder, not by the ID.
- execute runs code with full access to the house (it can switch devices, write objects and, if the settings
  allow exec, run shell commands): show the code and run it only on the user's request; read states with other
  tools.
- Starting, stopping or restarting scripts and deleteHistory change something: only on the user's request.
- Times in the local time of the user (serverTime is the time of the host).`;
//# sourceMappingURL=help.js.map