## Content
- [Global functions](#global-functions)
    - [Best practice](#best-practice)

- [Functions](#the-following-functions-can-be-used-in-scripts)
    - [require - load some module](#require---load-some-module)
    - [console - Gives out the message into log](#console---gives-out-the-message-into-log)
    - [exec - execute some OS command, like "cp file1 file2"](#exec---execute-some-os-command-like-cp-file1-file2)
    - [on - Subscribe on changes or updates of some state](#on---subscribe-on-changes-or-updates-of-some-state)
    - [once](#once)
    - [subscribe - same as on](#subscribe---same-as-on)
    - [unsubscribe](#unsubscribe)
    - [getSubscriptions](#getsubscriptions)
    - [getFileSubscriptions](#getfilesubscriptions)
    - [schedule](#schedule)
        - [Time schedule](#time-schedule)
        - [Astro-function](#astro-function)
    - [scheduleById](#schedulebyid)
    - [getSchedules](#getschedules)
    - [clearSchedule](#clearschedule)
    - [getAttr](#getattr)
    - [getAstroDate](#getastrodate)
    - [isAstroDay](#isastroday)
    - [compareTime](#comparetime)
    - [setState](#setstate)
    - [setStateAsync](#setstateasync)
    - [setStateDelayed](#setstatedelayed)
    - [clearStateDelayed](#clearstatedelayed)
    - [getStateDelayed](#getstatedelayed)
    - [getState](#getstate)
    - [getStateAsync](#getstateasync)
    - [existsState](#existsState)
    - [getObject](#getobject)
    - [setObject](#setobject)
    - [existsObject](#existsObject)
    - [extendObject](#extendobject)
    - [deleteObject](#deleteobject)
    - [chmodObject](#chmodobject)
    - [chownObject](#chownobject)
    - [getIdByName](#getidbyname)
    - [getEnums](#getenums)
    - [createState](#createstate)
    - [createStateAsync](#createstateasync)
    - [deleteState](#deletestate)
    - [deleteStateAsync](#deletestateasync)
    - [sendTo](#sendto)
    - [sendToAsync](#sendtoasync)
    - [sendToHost](#sendtohost)
    - [sendToHostAsync](#sendtohostasync)
    - [setInterval](#setinterval)
    - [clearInterval](#clearinterval)
    - [setTimeout](#settimeout)
    - [clearTimeout](#cleartimeout)
    - [setImmediate](#setImmediate)
    - [formatDate](#formatdate)
    - [formatTimeDiff](#formattimediff)
    - [getDateObject](#getDateObject)
    - [formatValue](#formatvalue)
    - [adapterSubscribe](#adaptersubscribe)
    - [adapterUnsubscribe](#adapterunsubscribe)
    - [$ - Selector](#---selector)
    - [readFile](#readfile)
    - [writeFile](#writefile)
    - [delFile](#delFile)
    - [renameFile](#renameFile)
    - [readDir](#readdir)
    - [fileExists](#fileexists)
    - [chmodFile](#chmodfile)
    - [chownFile](#chownfile)
    - [onFile](#onFile)
    - [offFile](#offFile)
    - [onStop](#onstop)
    - [getHistory](#gethistory)
    - [getForecast](#getforecast)
    - [getForecastEnergy](#getforecastenergy)
    - [findForecastWindow](#findforecastwindow)
    - [runScript](#runscript)
    - [runScriptAsync](#runScriptAsync)
    - [startScript](#startscript)
    - [startScriptAsync](#startscriptasync)
    - [stopScript](#stopscript)
    - [stopScriptAsync](#stopScriptAsync)
    - [pauseScript](#pausescript)
    - [resumeScript](#resumescript)
    - [isScriptActive](#isscriptactive)
    - [name](#scriptName)
    - [instance](#instance)
    - [SECRETS](#secrets)
    - [messageTo](#messageto)
    - [messageToAsync](#messagetoasync)
    - [onMessage](#onmessage)
    - [onMessageUnregister](#onmessageunregister)
    - [onLog](#onlog)
    - [onLogUnregister](#onlogunregister)
    - [wait](#wait)
    - [sleep](#sleep)
    - [waitForReady](#waitforready)
        - [Start condition of a script](#start-condition-of-a-script)
    - [waitUntil](#waituntil)
    - [httpGet](#httpget)
    - [httpPost](#httppost)
    - [createTempFile](#createtempfile)
    - [registerNotification](#registerNotification)

- [Scripts activity](#scripts-activity)

## Global functions
You can define the global scripts in the `global` folder.
All global scripts are available on all instances. If a global script is disabled, it will not be used.
Global script will be just prepended to the normal script and compiled, so you cannot share data between scripts via global scripts. Use states for it.

**Note:** the `global` folder is only shown in the script list when the expert mode of the script editor is enabled (menu button `⋮` above the script list → "Expert mode"). This switch is independent of the expert mode of the Admin UI. Scripts created in this folder are prepended to every other script, see above.

To use global functions in TypeScript, you have to `declare` them first, so the compiler knows about the global functions. Example:
```typescript
// global script:
// ==============
function globalFn(arg: string): void {
    // actual implementation
}

// normal script:
// ==============
declare function globalFn(arg: string): void;
// use as normal:
globalFn('test');
```

#### Best practice:
Create two instances of javascript adapter: one "test" and one "production".
After the script is tested in the "test" instance, it can be moved to "production". By that you can restart the "test" instance as you want.

This separation does not cover global scripts. Creating, changing or deleting an enabled global script, or switching one on or off, restarts **every** instance of the javascript adapter, "production" as well as "test": each instance loads all global scripts, whatever instance is selected in them. The log of each instance shows `Global Script <id> updated. Restart instance.` (or `Active global Script <id> created/deleted. Restart instance.`). Change global scripts at a quiet moment and keep values that must survive a restart in states.

## The following functions can be used in scripts:

### require - load some module
```js
const mod = require('module_name');
```
The following modules are preloaded: `node:dgram`, `node:crypto`, `node:dns`, `node:events`, `node:fs`, `node:http`, `node:https`, `node:http2`, `node:net`, `node:os`, `node:path`, `node:util`, `node:stream`, `node:zlib`, `suncalc2`, `axios`, `wake_on_lan`, `request` (deprecated)

To use other modules, enter the name (and version) of the module in the instance configuration. ioBroker will install the module. You can require and use it in your scripts afterwards.

Scripts run in a context of their own. It has the built-in objects of JavaScript, but not the globals that Node.js adds, such as `URL`, `URLSearchParams`, `TextEncoder`, `structuredClone` and `fetch`: `new URL(...)` throws `ReferenceError: URL is not defined`. Load them from their module, for example `const { URL, URLSearchParams } = require('node:url');` or `const { TextEncoder } = require('node:util');`. For HTTP requests use [httpGet](#httpget) and [httpPost](#httppost).

### console - Gives out the message into log
Usage is the same as in `javascript`

### exec - execute some OS command, like `cp file1 file2`
```js
exec(cmd, [options], callback);
```

Execute system command and get the outputs.

```js
// Get the list of files and directories in /var/log
exec('ls /var/log', (error, stdout, stderr) => {
    log('stdout: ' + stdout);
});
```

Node.js uses /bin/sh to execute commands. If you want to use another shell, you can use the option object as described in the [Node.js documentation](https://nodejs.org/api/child_process.html#child_processexeccommand-options-callback) for child_process.exec.
It is the best practice to always use fill path names to commands to make sure the right command is executed.

**Notice:** you must enable *Enable command "exec"* option to call it.

### on - Subscribe on changes or updates of some state
```js
on(pattern, callbackOrId, value);
```

The callback function will return the object as parameter with the following content:
```js
{
    id: 'javascript.0.myplayer',
    state: {
        val:  'new state',
        ts:   1416149118,
        ack:  true,
        lc:   1416149118,
        from: 'system.adapter.sonos.0'
    },
    oldState: {
        val:  'old state',
        ts:   1416148233,
        ack:  true,
        lc:   1416145154,
        from: 'system.adapter.sonos.0'
    }
}
```

**Note:** `state` was previously called `newState`. That is still working.

Example:
```js
let timer;

// Create state "javascript.0.counter"
createState('counter', 0);

// On change
on('adapter.0.device.channel.sensor', (data) => {
    // But not ofter than 30 seconds
    if (!timer) {
        timer = setTimeout(() => {
            timer = null;
        }, 30000);

        // Set acknowledged value
        setState('counter', 1 + getState('counter'), true);

        // Or to set unacknowledged command
        setState('adapter.0.device.channel.actor', true);
    }
});
```

You can use the following parameters to specify the trigger:

| parameter   | type/value | description                                                                                                                                         |
|-------------|------------|-----------------------------------------------------------------------------------------------------------------------------------------------------|
| logic       | string     | "and" or "or" logic to combine the conditions \(default: "and"\)                                                                                    |
|             |            |                                                                                                                                                     |
| id          | string     | id is equal to given one                                                                                                                            |
|             | RegExp     | id matched to regular expression                                                                                                                    |
|             | Array      | id matched to a list of allowed IDs                                                                                                                 |
|             |            |                                                                                                                                                     |
| name        | string     | name is equal to given one                                                                                                                          |
|             | RegExp     | name matched to regular expression                                                                                                                  |
|             | Array      | name matched to a list of allowed names                                                                                                             |
|             |            |                                                                                                                                                     |
| change      | string     | "eq", "ne", "gt", "ge", "lt", "le", "any"                                                                                                           |
|             | "eq"       | (equal)            New value must be equal to old one (state.val === oldState.val)                                                                  |
|             | "ne"       | (not equal)        New value must be not equal to the old one (state.val !== oldState.val) **If pattern is id-string this value is used by default**|
|             | "gt"       | (greater)          New value must be greater than old value (state.val > oldState.val)                                                              |
|             | "ge"       | (greater or equal) New value must be greater or equal to old one (state.val >= oldState.val)                                                        |
|             | "lt"       | (smaller)          New value must be smaller than old one (state.val < oldState.val)                                                                |
|             | "le"       | (smaller or equal) New value must be smaller or equal to old value (state.val <= oldState.val)                                                      |
|             | "any"      | Trigger will be raised if just the new value comes                                                                                                  |
|             |            |                                                                                                                                                     |
| val         | mixed      | New value must be equal to given one, compared with `===` without type conversion: `val: true` does not match `1` or `"true"`                       |
| valNe       | mixed      | New value must be not equal to given one, compared with `!==` without type conversion                                                               |
| valGt       | mixed      | New value must be greater than given one                                                                                                            |
| valGe       | mixed      | New value must be greater or equal to given one                                                                                                     |
| valLt       | mixed      | New value must be smaller than given one                                                                                                            |
| valLe       | mixed      | New value must be smaller or equal to given one                                                                                                     |
|             |            |                                                                                                                                                     |
| ack         | boolean    | Acknowledged state of new value is equal to given one                                                                                               |
| q           | number     | Quality code state of new value is equal to given one. You can use '*' for matching to any code. **If not provided q = 0 is set as pattern!**       |
|             |            |                                                                                                                                                     |
| oldVal      | mixed      | Previous value must be equal to given one, compared with `===` without type conversion                                                              |
| oldValNe    | mixed      | Previous value must be not equal to given one, compared with `!==` without type conversion                                                          |
| oldValGt    | mixed      | Previous value must be greater than given one                                                                                                       |
| oldValGe    | mixed      | Previous value must be greater or equal to given one                                                                                                |
| oldValLt    | mixed      | Previous value must be smaller than given one                                                                                                       |
| oldValLe    | mixed      | Previous value must be smaller or equal to given one                                                                                                |
|             |            |                                                                                                                                                     |
| oldAck      | bool       | Acknowledged state of previous value is equal to given one                                                                                          |
| oldQ        | number     | Quality code state of previous value is equal to given one. You can use '*' for matching to any code                                                |
|             |            |                                                                                                                                                     |
| ts          | number     | New value time stamp must be equal to given one (state.ts == ts)                                                                                    |
| tsGt        | number     | New value time stamp must be greater than given one (state.ts > ts)                                                                                 |
| tsGe        | number     | New value time stamp must be greater or equal to given one (state.ts >= ts)                                                                         |
| tsLt        | number     | New value time stamp must be smaller than given one (state.ts < ts)                                                                                 |
| tsLe        | number     | New value time stamp must be smaller or equal to given one (state.ts <= ts)                                                                         |
|             |            |                                                                                                                                                     |
| oldTs       | number     | Previous time stamp must be equal to given one (oldState.ts == ts)                                                                                  |
| oldTsGt     | number     | Previous time stamp must be greater than given one (oldState.ts > ts)                                                                               |
| oldTsGe     | number     | Previous time stamp must be greater or equal to given one (oldState.ts >= ts)                                                                       |
| oldTsLt     | number     | Previous time stamp must be smaller than given one (oldState.ts < ts)                                                                               |
| oldTsLe     | number     | Previous time stamp must be smaller or equal to given one (oldState.ts <= ts)                                                                       |
|             |            |                                                                                                                                                     |
| lc          | number     | Last change time stamp must be equal to given one (state.lc == lc)                                                                                  |
| lcGt        | number     | Last change time stamp must be greater than given one (state.lc > lc)                                                                               |
| lcGe        | number     | Last change time stamp must be greater or equal to given one (state.lc >= lc)                                                                       |
| lcLt        | number     | Last change time stamp must be smaller than given one (state.lc < lc)                                                                               |
| lcLe        | number     | Last change time stamp must be smaller or equal to given one (state.lc <= lc)                                                                       |
|             |            |                                                                                                                                                     |
| oldLc       | number     | Previous last change time stamp must be equal to given one (oldState.lc == lc)                                                                      |
| oldLcGt     | number     | Previous last change time stamp must be greater than given one (oldState.lc > lc)                                                                   |
| oldLcGe     | number     | Previous last change time stamp must be greater or equal to given one (oldState.lc >= lc)                                                           |
| oldLcLt     | number     | Previous last change time stamp must be smaller than given one (oldState.lc < lc)                                                                   |
| oldLcLe     | number     | Previous last change time stamp must be smaller or equal to given one (oldState.lc <= lc)                                                           |
|             |            |                                                                                                                                                     |
| channelId   | string     | Channel ID must be equal to given one                                                                                                               |
|             | RegExp     | Channel ID matched to regular expression                                                                                                            |
|             | Array      | Channel ID matched to a list of allowed channel IDs                                                                                                 |
|             |            |                                                                                                                                                     |
| channelName | string     | Channel name must be equal to given one                                                                                                             |
|             | RegExp     | Channel name matched to regular expression                                                                                                          |
|             | Array      | Channel name matched to a list of allowed channel names                                                                                             |
|             |            |                                                                                                                                                     |
| deviceId    | string     | Device ID must be equal to given one                                                                                                                |
|             | RegExp     | Device ID matched to regular expression                                                                                                             |
|             | Array      | Device ID matched to a list of allowed device IDs                                                                                                   |
|             |            |                                                                                                                                                     |
| deviceName  | string     | Device name must be equal to given one                                                                                                              |
|             | RegExp     | Device name matched to regular expression                                                                                                           |
|             | Array      | Device name matched to a list of allowed device names                                                                                               |
|             |            |                                                                                                                                                     |
| enumId      | string     | State belongs to given enum                                                                                                                         |
|             | RegExp     | One enum ID of the state satisfies the given regular expression                                                                                     |
|             | Array      | One enum ID of the state is in the given list of enum IDs                                                                                           |
|             |            |                                                                                                                                                     |
| enumName    | string     | State belongs to given enum                                                                                                                         |
|             | RegExp     | One enum name of the state satisfies the given regular expression                                                                                   |
|             | Array      | One enum name of the state is in the given list of enum names                                                                                       |
|             |            |                                                                                                                                                     |
| from        | string     | New value is from defined adapter                                                                                                                   |
|             | RegExp     | New value is from an adapter that matches the regular expression                                                                                    |
|             | Array      | New value is from an adapter that appears in the given list of allowed adapters                                                                     |
|             |            |                                                                                                                                                     |
| fromNe      | string     | New value is not from defined adapter                                                                                                               |
|             | RegExp     | New value is not from an adapter that matches the regular expression                                                                                |
|             | Array      | New value is not from an adapter that appears in the given list of forbidden adapters                                                               |
|             |            |                                                                                                                                                     |
| oldFrom     | string     | Old value is from defined adapter                                                                                                                   |
|             | RegExp     | Old value is from an adapter that matches the regular expression                                                                                    |
|             | Array      | Old value is from an adapter that appears in the given list of allowed adapters                                                                     |
|             |            |                                                                                                                                                     |
| oldFromNe   | string     | Old value is not from defined adapter                                                                                                               |
|             | RegExp     | Old value is not from an adapter that matches the regular expression                                                                                |
|             | Array      | Old value is not from an adapter that appears in the given list of forbidden adapters                                                               |

Examples:
Trigger on all states with ID `'*.STATE'` if they are acknowledged and have new value `true`.

```js
{
    "id": /\.STATE$/,
    "val": true,
    "ack": true,
    "logic": "and"
}
```

**Note:** you can use RegExp directly:

```js
on(/^system\.adapter\..*\.\d+\.memRss$/, function (obj) {
});

// same as
on({id: /^system\.adapter\..*\.\d+\.memRss$/, change: "ne"}, function (obj) {
});
```

To simply connect two states with each other, write:
```js
on('stateId1', 'stateId2');
```

All changes of *stateId1* will be written to *stateId2*.

If the `value` parameter is set in combination with state id as the second parameter, on any change the state will filled with the `value`.
```js
on('stateId1', 'stateId2', 'triggered');
setState('stateId1', 'new value');

// stateId2 will be set to 'triggered'.
```

Function `on` returns handler back. This handler can be used by unsubscribing.

*Notice:* By default only states with quality 0x00 will be passed to callback function. If you want to get all events, add `{q: '*'}` to pattern structure.

*Notice:* Please note, that by default "change" is equal to "any", except when only id as string is set (like `on('id', () => {});`). In last case change will be set to "ne".

*Notice:* If you want to also get state deletions/expires as trigger, you need to use change with `ne` or `any` AND q with `*` as filter!

*Notice:* from 4.3.2 it is possible to write a type of trigger as second parameter: `on('my.id.0', 'any', obj => log(obj.state.val));`

### once
Registers a one-time subscription which automatically unsubscribes after the first invocation. Same as [on](#on---subscribe-on-changes-or-updates-of-some-state), but just executed once.

```js
once(pattern, callback);
```

### subscribe - same as **[on](#on---subscribe-on-changes-or-updates-of-some-state)**

### unsubscribe
```js
unsubscribe(id);
// or
unsubscribe(handler);
```

Remove all subscriptions for given object ID or for given handler.

```js
// By handler
let mySubscription = on({ id: 'javascript.0.myState', change: 'any' }, (data) => {
    // unsubscribe after first trigger
    if (unsubscribe(mySubscription)) {
        log('Subscription deleted');
    }
});

// by Object ID
on({ id: 'javascript.0.myState1', change: 'ne' }, (data) => {
    log('Some event');
});

on({ id: 'javascript.0.myState1', change: 'any' }, (data) => {
    // unsubscribe
    if (unsubscribe('javascript.0.myState1')) {
        log('All subscriptions deleted');
    }
});
```

### getSubscriptions
Get the list of subscriptions.

Example of a result:
```js
{
    'megad.0.dataPointName': [
        {
            name : 'script.js.NameOfScript',
            pattern : {
                id : 'megad.0.dataPointName',
                change : 'ne'
            }
        }
    ]
}
```

### getFileSubscriptions
Get the list of file subscriptions.

Example of a result:
```js
{
    'vis.0$%$main/*': [
        {
            name : 'script.js.NameOfScript',
            id : 'vis.0',
            fileNamePattern: 'main/*'
        }
    ]
}
```

### schedule
```js
schedule(pattern, callback);
```

Time scheduler with astro-function.

#### Time schedule
Pattern can be a string with [Cron-Syntax](http://en.wikipedia.org/wiki/Cron), which consists of 5 (without seconds) or 6 (with seconds) digits:
```
* * * * * *
│ │ │ │ │ │
│ │ │ │ │ │
│ │ │ │ │ └───── day of week (0 - 6) (0 to 6 are Sunday to Saturday, or use names; 7 is Sunday, the same as 0)
│ │ │ │ └────────── month (1 - 12)
│ │ │ └─────────────── day of month (1 - 31)
│ │ └──────────────────── hour (0 - 23)
│ └───────────────────────── min (0 - 59)
└───────────────────────────── [optional] sec (0 - 59)
```

```js
// Example with 5 digits:
schedule('*/2 * * * *', () => {
    log('Will be triggered every 2 minutes!');
});

// Example with 6 digits:
schedule('*/3 * * * * *', () => {
    log('Will be triggered every 3 seconds!');
});
```

The pattern can also be an object, it is used especially if seconds are required:

the object could have the following properties:
- `second`
- `minute`
- `hour`
- `date`
- `month`
- `year`
- `dayOfWeek`

```js
schedule({ second: [20, 25] }, () => {
    log('Will be triggered at xx:xx:20 and xx:xx:25 of every minute!');
});

schedule({ hour: 12, minute: 30 }, () => {
    log('Will be triggered at 12:30!');
});
```
Pattern can be a Javascript Date object (some specific time point) - in this case only it will be triggered only one time.

If start or end times for a schedule are needed, this could also be implemented with usage of an object. In this scenario, the object has the properties:
- `start`
- `end`
- `rule`

start and end defines a Date object a DateString or a number of milliseconds since 01 January 1970 00:00:00 UTC.
Rule is a schedule string with [Cron-Syntax](http://en.wikipedia.org/wiki/Cron) or an object:
```js
let startTime = new Date(Date.now() + 5000);
let endTime = new Date(startTime.getTime() + 5000);
schedule({ start: startTime, end: endTime, rule: '*/1 * * * * *' }, () => {
    log('It will run after 5 seconds and stop after 10 seconds');
});
```

The rule itself could be also an object:

```js
let today = new Date();
let startTime = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
let endTime =  new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7);
let ruleData = { hour: 12, minute: 30 };
schedule({ start: startTime, end: endTime, rule: ruleData }, () => {
    log('Will be triggered at 12:30, starting tomorow, ending in 7 days');
});
```

#### Astro-function

Astro-function can be used via "astro" attribute:

```js
schedule({ astro: 'sunrise' }, () => {
    log("Sunrise!");
});

schedule({ astro: 'sunset', shift: 10 }, () => {
    log("10 minutes after sunset!");
});
```

The attribute "shift" is the offset in minutes. It can be negative, too, to define time before astro event.

The following values can be used as attribute in astro-function:

- `"sunrise"`: sunrise (top edge of the sun appears on the horizon)
- `"sunriseEnd"`: sunrise ends (bottom edge of the sun touches the horizon)
- `"goldenHourEnd"`: morning golden hour (soft light, the best time for photography) ends
- `"solarNoon"`: solar noon (sun is in the highest position)
- `"goldenHour"`: evening golden hour starts
- `"sunsetStart"`: sunset starts (bottom edge of the sun touches the horizon)
- `"sunset"`: sunset (sun disappears below the horizon, evening civil twilight starts)
- `"dusk"`: dusk (evening nautical twilight starts)
- `"nauticalDusk"`: nautical dusk (evening astronomical twilight starts)
- `"night"`: night starts (dark enough for astronomical observations)
- `"nightEnd"`: night ends (morning astronomical twilight starts)
- `"nauticalDawn"`: nautical dawn (morning nautical twilight starts)
- `"dawn"`: dawn (morning nautical twilight ends, morning civil twilight starts)
- `"nadir"`: nadir (the darkest moment of the night, sun is in the lowest position)

**Note:** to use "astro"-function the "latitude" and "longitude" must be defined in javascript adapter settings.

**Note:** in some places sometimes it could be so that no night/nightEnd exists. Please read [here](https://github.com/mourner/suncalc/issues/70) about it.

**Note:** you can use "on" function for schedule with small modification:
```js
on({ time: '*/2 * * * *' }, () => {
    log((new Date()).toString() + " - Will be triggered every 2 minutes!");
});

on({ time: { hour: 12, minute: 30 }}, () => {
    log((new Date()).toString() + " - Will be triggered at 12:30!");
});

on({ astro: 'sunset', shift: 10 }, () => {
    log((new Date()).toString() + " - 10 minutes after sunset!");
});
```

### scheduleById
```js
scheduleById(id, callback);
scheduleById(id, ack, callback);
```

Allows creating a schedule based on a state value. If the state value changes, the old schedule will be deleted and a new schedule is created automatically.

Supported formats:

- `[h]h:[m]m:ss` (e.g. `12:42:15`, `15:3:12`, `3:10:25`)
- `[h]h:[m]m` (e.g. `13:37`, `9:40`)

```js
scheduleById('0_userdata.0.configurableTimeFormat', () => {
    log('Executed!');
});
```

Example: Create state and register schedule on changes:

```js
createState(
    '0_userdata.0.myTime',
    '00:00:00', // default value
    {
        type: 'string',
        read: true,
        write: true
    },
    () => {
        scheduleById('0_userdata.0.myTime', () => {
            log('Executed!');
        });
    }
);
```

### getSchedules
```js
const list = getSchedules(true);
```
Returns the list of all CRON jobs and schedules (except astro).
Argument must be `true` if you want to get the list for **every running script**. Otherwise, only schedules in the current script will be returned.

```js
const list = getSchedules(true);
list.forEach(schedule => log(JSON.stringify(schedule)));

// clear all schedules in all scripts!
list.forEach(schedule => clearSchedule(schedule));
```

Example output:
```
2020-11-01 20:15:19.929  - {"type":"cron","pattern":"0 * * * *","scriptName":"script.js.Heizung","id":"cron_1604258108384_74924"}
2020-11-01 20:15:19.931  - {"type":"schedule","schedule":"{"period":{}}","scriptName":"script.js.Heizung","id":"schedule_19576"}
```

### clearSchedule
If **no** "astro" function is used, you can cancel the schedule later. To allow this, the schedule object must be saved:

```js
let sch = schedule('*/2 * * * *', () => { /* ... */ });

// later:
clearSchedule(sch);
```

`clearSchedule` accepts everything `schedule` returns (a CRON job object or the ID of a schedule of the time wizard)
and also the entries of [getSchedules](#getschedules):

```js
// Clear all schedules of this script
getSchedules().forEach(sch => clearSchedule(sch));
```

It returns `true` if the schedule was found and cleared, otherwise `false`.
Schedules created with the astro option cannot be cleared this way.

### getAttr
```js
getAttr({ attr1: { attr2: 5 } }, 'attr1.attr2');
```
Returns an attribute of the object. Path to attribute can be nested, like in the example.

If the first attribute is string, the function will try to parse the string as JSON string.

### getAstroDate
```js
getAstroDate(pattern, date, offsetMinutes);
```
Returns a javascript Date object for the specified astro-name (e.g. `"sunrise"` or `"sunriseEnd"`). For valid values, see the list of allowed values in the [Astro](#astro-function) section in the *schedule* function.

The returned Date object is calculated for the passed *date*. If no date is provided, the current day is used.

```js
let sunriseEnd = getAstroDate('sunriseEnd');
log(`Sunrise ends today at ${sunriseEnd.toLocaleTimeString()}`);

let today = new Date();
let tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
let tomorrowNight = getAstroDate('night', tomorrow);
```

**Note: Depending on your geographical location, there can be cases where e.g. 'night'/'nightEnd' do not exist on certain time points (e.g. locations north in May/June each year!**

You can use webpages like [suncalc.net](http://suncalc.net) to check if the time points are correct.

### isAstroDay
```js
isAstroDay();
```
Returns `true` if the current time is between the astro sunrise and sunset.

### compareTime
```js
compareTime(startTime, endTime, operation, timeToCompare);
```
Compare given time with limits.

If `timeToCompare` is not given, so the actual time will be used.

The following operations are possible:

- `">"` - if given time is greater than `startTime`
- `">="` - if given time is greater or equal to `startTime`
- `"<"` - if given time is less than `startTime`
- `"<="` - if given time is less or equal to `startTime`
- `"=="` - if given time is equal to `startTime`
- `"<>"` - if given time is not equal to `startTime`
- `"between"` - if given time is between `startTime` and `endTime`
- `"not between"` - if given time is not between `startTime` and `endTime`

Time can be Date object or Date with time or just time.

You can use astro-names for the time definition. All 3 parameters can be set as astro time.
Following values are possible: `sunrise`, `sunset`, `sunriseEnd`, `sunsetStart`, `dawn`, `dusk`, `nauticalDawn`, `nauticalDusk`, `nightEnd`, `night`, `goldenHourEnd`, `goldenHour`.
See [Astro](#astro-function) for detail.

```js
log(compareTime('sunsetStart', 'sunsetEnd', 'between') ? 'Now is sunrise' : 'Now is no sunrise');
```

It is possible to define the time with offset too:

```js
log(compareTime({ astro: 'sunsetStart', offset: 30 }, { astro: 'sunrise', offset: -30 }, '>') ? 'Now is at least 30 minutes after sunset' : 'No idea');
```

Structure of an astro object.

```js
{
    astro: 'sunsetStart',// mandatory, can be written as string and not as object if offset and date are default
    offset: 30,          // optional
    date:   new Date()   // optional
}
```

### setState
```js
setState(id, state, ack, callback);
```

*Note*: The following commands are identical

```js
setState('myState', 1, false);
setState('myState', { val: 1, ack: false });
setState('myState', 1);
```

Please refer to https://github.com/ioBroker/ioBroker/wiki/Adapter-Development-Documentation#commands-and-statuses for usage of `ack`.
Short:
- `ack` = `false` : Script wants to send a command to be executed by the target device/adapter
- `ack` = `true`  : Command was successfully executed, and state is updated as a positive result

### setStateAsync
```js
await setStateAsync(id, state, ack);
```
Same as setState, but with `promise`.

### setStateDelayed
```js
setStateDelayed(id, state, isAck, delay, clearRunning, callback);
```

Same as setState but with delay in milliseconds. You can clear all running delays for this ID (by default). E.g.

```js
// Switch ON the light in the kitchen in one second
setStateDelayed('Kitchen.Light.Lamp', true,  1000);

// Switch OFF the light in the kitchen in 5 seconds and let first timeout run.
setStateDelayed('Kitchen.Light.Lamp', false, 5000, false, () => {
    log('Lamp is OFF');
});
```
This function returns the handler of the timer, and this timer can be individually stopped by clearStateDelayed

### setStateChanged
```js
await setStateChanged(id, state, ack);
```
Same as setState, but set value only if the value is really changed.

### setStateChangedAsync
```js
await setStateChangedAsync(id, state, ack);
```
Same as setStateChanged, but with `promise`.

### clearStateDelayed
```js
clearStateDelayed(id);
```

Clears all delayed tasks for specified state ID or some specific delayed task.

```js
setStateDelayed('Kitchen.Light.Lamp', false,  10000); // Switch OFF the light in the kitchen in ten second
let timer = setStateDelayed('Kitchen.Light.Lamp', true, 5000, false); // Switch ON the light in the kitchen in five second
clearStateDelayed('Kitchen.Light.Lamp', timer); // Nothing will be switched on
clearStateDelayed('Kitchen.Light.Lamp'); // Clear all running delayed tasks for this ID
```

### getStateDelayed
```js
getStateDelayed(id);
```

This is a synchronous call, and you will get the list of all running timers (setStateDelayed) for this id.
You can call this function without id and get timers for all IDs.
In case you call this function for some specific object ID, you will get the following answer:

```js
getStateDelayed('hm-rpc.0.LQE91119.1.STATE');

// returns an array like
[
    { timerId: 1, left: 1123,   delay: 5000,  val: true,  ack: false },
    { timerId: 2, left: 12555,  delay: 15000, val: false, ack: false },
]
```

If you ask for all IDs, the answer will look like:

```js
getStateDelayed();

// returns an object like
{
    'hm-rpc.0.LQE91119.1.STATE': [
        { timerId: 1, left: 1123,   delay: 5000,   val: true,  ack: false },
        { timerId: 2, left: 12555,  delay: 15000,  val: false, ack: false },
    ],
    'hm-rpc.0.LQE91119.2.LEVEL': [
        { timerId: 3, left: 5679, delay: 10000,   val: 100,  ack: false },
    ],
}
```

- `left` is the time left in milliseconds
- `delay` is the initial delay value in milliseconds

You can ask by timerId directly. In this case, the answer will be:

```js
getStateDelayed(3);

// returns an object like
{ id: 'hm-rpc.0.LQE91119.2.LEVEL', left: 5679, delay: 10000, val: 100, ack: false }
```

### getState
```js
getState(id);
```

Returns state with the given id in the following form:

```js
{
    val: value,
    ack: true/false,
    ts: timestamp,
    lc: lastchanged,
    from: origin
}
```

If state does not exist, a warning will be printed in the logs and the object `{ val: null, notExist: true }` will be returned.
To suppress the warning, check if the state exists before calling getState (see [existsState](#existsState)).

The value of a state of type `array` or `object` is the array or object itself, not its JSON. Every call returns a copy: sorting the array or changing the object does not change the state, write it back with `setState()`.

### getStateAsync
```js
const stateObject = await getStateAsync(id);
```
Same as getState, but with `promise`.

### existsState
```js
existsState(id, (err, isExists) => {});
```

If option "Do not subscribe all states on start" is deactivated, you can use simpler call:

```js
existsState(id)
```
the function returns in this case true or false.

Check if a state exists.

### getObject
```js
getObject(id, enumName);
```
Get description of object id as stored in a system.
You can specify the enumeration name. If this is defined, two additional attributes will be added to result: enumIds and enumNames.
These arrays have all enumerations, where ID is a member of. E.g.:

```js
getObject('adapter.N.objectName', 'rooms');
```

gives back in enumIds all rooms, where the requested object is a member. You can define "true" as enumName to get back *all* enumerations.

### setObject
```js
setObject(id, obj, callback);
```
Write an object into DB. This command can be disabled in adapter's settings. Use this function carefully, while the global settings can be damaged.

You should use it to **modify** an existing object you read beforehand, e.g.:
```js
const obj = getObject('adapter.N.objectName');
obj.native.settings = 1;
setObject('adapter.N.objectName', obj, (err) => {
    if (err) log('Cannot write object: ' + err);
});
```

**Warning:** do not change adapter instances (`system.adapter.*`) with `setObject`. js-controller hides passwords and tokens that an adapter lists in `protectedNative` from other adapters, so they can be missing in the object you read. `setObject` then deletes them, and the adapter cannot log in anymore. Change the settings of an instance in the admin.

### existsObject
```js
existsObject(id, function (err, isExists) {});
```

If the option "Do not subscribe all states on start" is deactivated, you can use simpler call:

```js
existsObject(id)
```
the function returns in this case true or false.

Check if an object exists.


### extendObject
```js
extendObject(id, obj, callback);
```

It is almost the same as `setObject`, but first it reads the object and tries to merge all settings together.

Use it like this:
```js
// Stop instance
extendObject('system.adapter.sayit.0', {common: {enabled: false}});
```

**Warning:** change objects of other adapters only in special cases, for example to start or stop an instance as shown above. An adapter does not expect that its settings are changed from outside. Change them in the admin, or use `sendTo` if the adapter offers a command for it.

### deleteObject
```js
deleteObject(id, isRecursive, callback);
```

Delete an object from DB by ID. If the object has type `state`, the state value will be deleted too.

Additional parameter `isRecursive` could be provided, so all children of given ID will be deleted. Very dangerous!

### chmodObject
```js
chmodObject(id, objectMode, stateMode, (error, acl) => {});
```

Change the access rights of an object and of the value of its state. This command is only available if `Enable command "setObject"` is activated in the adapter's settings. It is not executed in debug mode.

- `objectMode` - rights to the object. `null` keeps them.
- `stateMode` - rights to the value of the state, only for objects of type `state`. It can be omitted.

The rights are written like for `chmod` in Linux, but in hex: `0x664` or `'664'`. The first digit is for the owner, the second for the owner group, the third for everybody else; 4 means read, 2 write. A decimal `664` is rejected.

The callback gets the new ACL of the object. Use `chownObject` to change owner and owner group.

```js
// The owner and the group may change the object, but only the owner may write the value
await chmodObjectAsync('0_userdata.0.myState', 0x664, 0x644);

// Change only the rights to the value
chmodObject('0_userdata.0.myState', null, '640');
```

### chownObject
```js
chownObject(id, owner, ownerGroup, (error, acl) => {});
```

Change owner and owner group of an object. They apply to the value of its state, too. This command is only available if `Enable command "setObject"` is activated in the adapter's settings. It is not executed in debug mode.

- `owner` - the user, e.g. `'admin'` or `'system.user.admin'`
- `ownerGroup` - the group, e.g. `'user'` or `'system.group.user'`. It can be omitted, then the first group the user is a member of is taken.

The callback gets the new ACL of the object.

```js
await chownObjectAsync('0_userdata.0.myState', 'myuser', 'user');
```

Use it like this:
```js
// Delete state
deleteObject('javascript.0.createdState');
```

*Notice: `isRecursive` option is available only with js-controller >= 2.2.x*

### getIdByName
```js
getIdByName(name, alwaysArray);
```

Returns id of the object with given name.
If there is more than one object with this name, the result will be an array.
If `alwaysArray` flag is set, the result will always be an array if some ID found.
### getEnums
```js
getEnums(enumName);
```

Get the list of existing enumerations with members, like:

```js
getEnums('rooms');

// returns all rooms - e.g.:
[
    {
        id: 'enum.rooms.LivingRoom',
        members: [ 'hm-rpc.0.JEQ0024123.1', 'hm-rpc.0.BidCoS-RF.4' ],
        name: 'Living room'
    },
    {
        id: 'enum.rooms.Bath',
        members: [ 'hm-rpc.0.JEQ0024124.1', 'hm-rpc.0.BidCoS-RF.5' ],
        name: 'Bath'
    }
]

getEnums('functions');

// returns all functions - e.g.:
[
    {
        id: 'enum.functions.light',
        members: [
            '0_userdata.0.AnotherOne',
            '0_userdata.0.MyLigh'
        ],
        name: {
            en: 'Light',
            ru: 'Свет',
            de: 'Licht',
            fr: 'Lumière',
            it: 'Leggero',
            nl: 'Licht',
            pl: 'Lekki',
            pt: 'Luz',
            es: 'Luz',
            'zh-cn': '光'
        }
    }
]
```

### createState
```js
createState(name, initialValue, forceCreation, common, native, callback);
```
Create state and object in javascript space if it does not exist, e.g. `javascript.0.mystate`.

!! Prefer to create own data points with the full ID `0_userdata.0.mystate` !!!

#### Parameters:

- `name`: name of the state without namespace, e.g. `mystate`
- `initialValue`: variable can be initialized after created. Value "undefined" means do not initialize value.
- `forceCreation`: create/overwrite state independent of if state yet exists or not.
- `common`: common description of object see description [here](https://github.com/ioBroker/ioBroker/blob/master/doc/SCHEMA.md#state)
- `native`: native description of an object. Any specific information.
- `callback`: called after state is created and initialized.

If you set in `common` the flag `alias` to `true`, then alias will be created with the same name (but in `alias.0` namespace) as the state.
Alias is created only if it does not exist yet.

The following settings for aliases are valid too:
```js
common => {
    alias: {
        id: 'alias.0.myOtherState', // will be created automatically if not already exists
        write: 'val * 1000', // convert function for write to created state
        read: 'val / 1000'   // convert function to read from created state
    }
}
```

or

```js
common => {
    alias: {
        id: 'alias.0.myOtherState', // will be created automatically if not already exists
    }
}
```

It is possible short type of createState:

- `createState('myDatapoint')` - simply create datapoint if it does not exist
- `createState('myDatapoint', 1)` - create datapoint if it does not exist and initialize it with value 1
- `createState('myDatapoint', { type: 'string', role: 'json', read: true, write: false }, () => { log('created'); });` - with common definitions like type, read, write and role
- `createState('myDatapoint', { name: 'My own datapoint', unit: '°C' }, () => { log('created'); });`
- `createState('myDatapoint', 1, { name: 'My own datapoint', unit: '°C' })` - create datapoint if it does not exist with specific name and units

#### An object in the second position is always the `common`

These short forms are the reason why an object in the second position is **never** read as an initial
value. `createState('myDatapoint', {}, { type: 'object' })` therefore does not do what it looks like:
the `{}` becomes the `common`, and `{ type: 'object' }` moves on to the `native`.

To give a state an initial value that is not a primitive, put it into `common.def`:

```js
createState('0_userdata.0.myObject', { name: 'My object', type: 'object', read: true, write: true, def: {} });
```

A state of type `object`, `json` or `array` keeps its value as JSON, so the state above starts out
with the string `'{}'` - just as `setState('0_userdata.0.myObject', {})` would store it. The default
is stringified for you; writing `def: '{}'` yourself works as well.

### createStateAsync
```js
await createStateAsync(name, initialValue, forceCreation, common, native);
```

Same as `createState`, but the promise will be returned.

### deleteState
```js
deleteState(name, callback);
```
Delete state and object in javascript space, e.g. `javascript.0.mystate`. States from other adapters cannot be deleted.

```js
deleteState('myDatapoint')
```
simply delete datapoint if exists.

### deleteStateAsync
```js
await deleteStateAsync(name);
```

Same as `deleteState`, but the promise will be returned.

### createAlias
```js
createAlias(name, alias, forceCreation, common, native, callback);
```

Create alias in `alias.0` space if it does not exist, e.g. `javascript.0.myalias` and reference to a state or read/write states.
The common definition is taken from the read alias id object, but a provided common takes precedence.

#### Parameters:

- `name`: id of the new alias state with (possible without alias namespace), e.g. `test.mystate` (namespace `alias.0.` will be added = `alias.0.test.mystate`)
- `alias`: can be either an existing state id as string or an object with full alias definition including read/write ids and read/write functions. Note: Alias definitions can not be set as part of the common parameter!
- `forceCreation`: create/overwrite alias independent of if state yet exists or not.
- `common`: common description of alias object see description [here](https://github.com/ioBroker/ioBroker/blob/master/doc/SCHEMA.md#state). Values provided here will take precedence over the common definition of the read alias id object. Not: Alias definitions can not be set as part of this common parameter, see alias parameter!
- `native`: native description of an object. Any specific information.
- `callback`: called after state is created and initialized.

It is possible a short type of createAlias:

- `createAlias('myAlias', 'myDatapoint')` - simply create alias.0.myAlias that refernces to javascript.X.myDatapoint if it does not exist
- `createAlias('myAlias', { id: { read: 'myReadDatapoint', write: 'myWriteDatapoint' }})` - creates alias and reference to different read/write states

For other details, see createState, it is similar.

### createAliasAsync
```js
await createAliasAsync(name, alias, forceCreation, common, native);
```

Same as `createAlias`, but the promise will be returned.

### sendTo
```js
sendTo(adapter, command, message, callback);
sendTo(adapter, command, message, options, callback);
```

Send a message to a specific or all adapter instances. When using the adapter name, the message is sent to all instances.

To get specific information about messages, you must read the documentation for a particular adapter.

Example (with custom timeout):

```js
sendTo('telegram', { user: 'UserName', text: 'Test message' }, { timeout: 2000 });
```

Some adapters also support responses to the sent messages. (e.g. history, sql, telegram)
The response is only returned to the callback if the message is sent to a specific instance!

Example (with callback):

```js
sendTo('telegram.0', { user: 'UserName', text: 'Test message' }, (res) => {
    log(`Sent to ${res} users`);
});
```

*Default timeout is 20000 milliseconds (if a callback function has been defined)*

```js
sendTo('telegram.0', { user: 'UserName', text: 'Test message' }, { timeout: 2000 }, (res) => {
    log(`Sent to ${res} users`);
});
```

### sendToAsync
```js
await sendToAsync(adapter, command, message);
await sendToAsync(adapter, command, message, options);
```
Same as sendTo, but with `promise`.

Example:

```js
const res = await sendToAsync('sql.0', 'getEnabledDPs', {});
log(JSON.stringify(res));
```

### sendToHost
```js
sendToHost(hostName, command, message, callback);
```

Send a message to controller instance.

The following commands are supported:
- `'cmdExec'`
- `'getRepository'`
- `'getInstalled'`
- `'getVersion'`
- `'getDiagData'`
- `'getLocationOnDisk'`
- `'getDevList'`
- `'getLogs'`
- `'getLogFile'`
- `'getLogFiles'`
- `'delLogs'`
- `'getHostInfo'`
- `'getHostInfoShort'`
- `'updateMultihost'`
- `'upgradeController'` - Upgrade js-controller to newest version
- `'getInterfaces'` - Returns all available network interfaces of the system
- `'upload'` - Starts an adapter upload
- `'rebuildAdapter'`
- `'readBaseSettings'`
- `'writeBaseSettings'`
- `'addNotification'`
- `'clearNotifications'`
- `'getNotifications'`
- `'updateLicenses'` - read licenses from iobroker.net
- `'upgradeOsPackages'`
- `'restartController'`

It is rather specific commands and are not required often.

Example:

```js
sendToHost('myComputer', 'cmdExec', { data: 'ls /' }, (res) => {
    log('List of files: ' + res.data);
});
```

**Notice:** you must enable *Enable command "sendToHost"* option to call it.

### sendToHostAsync
```js
await sendToHostAsync(hostName, command, message);
```
Same as sendToHost, but with `promise`.

### setInterval
```js
setInterval(callback, ms, arg1, arg2, arg3, arg4);
```

Same as javascript `setInterval`.

### clearInterval
```js
clearInterval(id);
```

Same as javascript `clearInterval`.

### setTimeout
```js
setTimeout(callback, ms, arg1, arg2, arg3, arg4);
```
Same as javascript `setTimeout`.

### clearTimeout
```js
clearTimeout(id);
```

Same as javascript `clearTimeout`.

### setImmediate
```js
setImmediate(callback, arg1, arg2, arg3, arg4);
```

Same as javascript `setImmediate` and almost the same as `setTimeout(callback, 0, arg1, arg2, arg3, arg4)` but with higher priority.

### formatDate
```js
formatDate(millisecondsOrDate, format);
```

#### Parameters:

- `millisecondsOrDate`: number of milliseconds from state.ts or state.lc (Number milliseconds from 1970.01.01 00:00:00) or javascript *new Date()* object or number of milliseconds from *(new Date().getTime())*
- `format`: Can be `null`, so the system time format will be used, otherwise

* YYYY, JJJJ, ГГГГ - full year, e.g 2015
* YY, JJ, ГГ - short year, e.g 15
* MM, ММ(cyrillic) - full month, e.g. 01
* M, М(cyrillic) - short month, e.g., 1
* DD, TT, ДД - full day, e.g. 02
* D, T, Д - short day, e.g., 2
* hh, SS, чч - full hours, e.g. 03
* h, S, ч - short hours, e.g. 3
* mm, мм(cyrillic) - full minutes, e.g. 04
* m, м(cyrillic) - short minutes, e.g., 4
* ss, сс(cyrillic) - full seconds, e.g. 05
* s, с(cyrillic) - short seconds, e.g., 5
* sss, ссс(cyrillic) - milliseconds
* WW, НН(cyrillic) - full week day as text
* W, Н(cyrillic) - short week day as text
* OO, ОО(cyrillic) - full month as text
* OOO, ООО(cyrillic) - full month as text as genitiv
* O, О(cyrillic) - short month as text

#### Example

```js
formatDate(new Date(), "YYYY-MM-DD") // => Date "2015-02-24"
formatDate(new Date(), "hh:mm") // => Hours and minutes "17:41"
formatDate(state.ts) // => "24.02.2015"
formatDate(state.ts, "JJJJ.MM.TT SS:mm:ss.sss") // => "2015.02.15 17:41:98.123"
formatDate(new Date(), "WW") // => Day of week "Tuesday"
formatDate(new Date(), "W") // => Day of week "Tu"
```

### formatTimeDiff
```js
formatTimeDiff(milliseconds, format);
```

#### Parameters:

- `milliseconds`: difference in milliseconds*
- `format`: Can be `null`, so the `hh:mm:ss` format will be used, otherwise

* DD, TT, ДД - full day, e.g. "02"
* D, T, Д - short day, e.g., "2"
* hh, SS, чч - full hours, e.g. "03"
* h, S, ч - short hours, e.g. "3"
* mm, мм(cyrillic) - full minutes, e.g. "04"
* m, м(cyrillic) - short minutes, e.g., "4"
* ss, сс(cyrillic) - full seconds, e.g. "05"
* s, с(cyrillic) - short seconds, e.g., "5"

You can use escape charachter `\` to avoid the replacement. e.g. `DD \Day\s, h \hour\s, m \minute, ss \second\s`

#### Example

```js
formatTimeDiff(60000, "mm:ss") // => "01:00"

const diff = 172800000 + 10800000 + 540000 + 15000; // 2 days, 3 hours, 9 minutes + 15 secoonds
formatTimeDiff(diff); // "51:09:15"
formatTimeDiff(diff, 'DD hh:mm'); // "02 03:09"
formatTimeDiff(diff, 'D hh:mm'); // "2 03:09"
formatTimeDiff(diff, 'hh:mm:ss'); // "51:09:15"
formatTimeDiff(diff, 'h:m:s'); // "51:9:15"
formatTimeDiff(diff, 'hh:mm'); // "51:09"
formatTimeDiff(diff, 'mm:ss'); // "3069:15"
formatTimeDiff(diff, 'hh'); // "51"
formatTimeDiff(diff, 'mm'); // "3069"
```

### getDateObject
```js
getDateObject(stringOrNumber);
```

Converts string or number to a Date object.
If only hours are given, it will add current date to it and will try to convert.

```js
getDateObject('20:00'); // 2024-05-18T18:00:00.000Z
getDateObject('2024-01-01'); // 2024-01-01T00:00:00.000Z
```

### formatValue
```js
formatValue(value, decimals, format);
```

Formats any value (strings too) to number. Replaces point with comma if configured in system.
Decimals specify digits after comma. The default value is 2.
Format is optional:
 - '.,': 1234.567 => 1.234,56
 - ',.': 1234.567 => 1,234.56
 - ' .': 1234.567 => 1 234.56


### adapterSubscribe
```js
adapterSubscribe(id);
```

Send to an adapter message "subscribe" to inform adapter. If adapter has the common flag "subscribable" in case of function "subscribe" this function will be called automatically.

### adapterUnsubscribe
```js
adapterUnsubscribe(id);
```

Sends to an adapter the message `unsubscribe` to inform adapter to not poll the values.

### $ - Selector
```js
$(selector).on((obj) => {}); // Register a subscription for each matching state
$(selector).toArray(); // Get all matching object IDs of the selector expression (requires version >= 8.2.0)
$(selector).each((id, i) => {}); // iterate over all matching states
$(selector).setState(value, ack, callback); // set state value of all matching object IDs (callback is optional)
$(selector).setStateAsync(value, ack); // set state value of all matching object IDs - returns a promise
$(selector).setStateChanged(value, ack, callback); // set state value of all matching object IDs if value has changed (callback is optional)
$(selector).setStateChangedAsync(value, ack, callback); // set state value of all matching object IDs if value has changed - returns a promise
$(selector).setStateDelayed(state, isAck, delay, clearRunning, callback); // // set state value of all matching object IDs with a given delay
$(selector).getState(); // get all states
$(selector).getStateAsync(); // get all states - returns a promise
```

Format of selector:
```js
"name[commonAttr=something1](enumName=something2){nativeName=something3}[id=idfilter][state.id=idfilter]"
```

name can be: state, channel, device or schedule
`idfilter` can have wildcards '*'

Prefixes ***(not implemented - should be discussed)*** :

* \# - take by name and not by id
* . - filter by role
* § - filter by room

***Example***:

- `$('state[id=*.STATE]')` or `$('state[state.id=*.STATE]')` or `$('*.STATE')` - select all states where id ends with ".STATE".
- `$('state[id='hm-rpc.0.*]')` or `$('hm-rpc.0.*')` - returns all states of adapter instance hm-rpc.0
- `$('channel(rooms=Living room)')` - all states in room "Living room"
- `$('channel{TYPE=BLIND}[state.id=*.LEVEL]')` - Get all shutters of Homematic
- `$('channel[role=switch](rooms=Living room)[state.id=*.STATE]').setState(false)` - Switch all states with .STATE of channels with role "switch" in "Living room" to false
- `$('channel[state.id=*.STATE](functions=Windows)').each(function (id, i) {log(id);});` - print all states of enum "windows" in log
- `$('schedule[id=*65]').each(function (id, i) {log(id);});` - print all schedules with 65 at the end
- `$('.switch §"Living room")` - Take states with all switches in 'Living room' ***(not implemented - should be discussed)***
- `$('channel .switch §"Living room")` - Take states with all switches in 'Living room' ***(not implemented - should be discussed)***

***Explanation***
Lets take a look at:
```js
$('channel[role=switch][state.id=*.STATE](rooms=Wohnzimmer)').on(obj => {
   log('New state ' + obj.id + ' = ' + obj.state.val);
});
```

This code searches in channels.
Find all channels with `common.role="switch"` and belongs to `enum.rooms.Wohnzimmer`.
Take all their states, where id ends with `".STATE"` and make subscription on all these states.
If some of these states change, the callback will be called like for "on" function.

Following functions are possible, setState, getState (only from first), on, each, toArray

```js
// Switch on all switches in "Wohnzimmer"
$('channel[role=switch][state.id=*.STATE](rooms=Wohnzimmer)').setState(true);
```

You can interrupt the "each" loop by returning the false value, like:
```js
// print two first IDs of on all switches in "Wohnzimmer"
$('channel[role=switch][state.id=*.STATE](rooms=Wohnzimmer)').each((id, i) => {
    log(id);
    if (i == 1) {
        return false;
    }
});
```
Or you can get a an usual array of ids and process it your own way:
```js
// get some state and filter only which has an `true` value
const enabled = $('channel[role=switch][state.id=*.STATE](rooms=Wohnzimmer)').toArray().filter((id) => getState(id)?.val === true);
```

### readFile
```js
readFile(adapter, fileName, (error, bytes) => {});
```

The result will be given in callback.
Read file from DB from folder `javascript.0`.

Argument *adapter* can be omitted.

```js
// read vis views
readFile('vis.0', '/main/vis-views.json', (error, data) => {
    log(data.substring(0, 50));
});

// The same as
//readFile('/../vis.0/main/vis-views.json', (error, data) => {
//     log(data.substring(0, 50));
//});
```

By default, working directory/adapter is `javascript.0`.

### writeFile
```js
writeFile(adapter, fileName, bytes, (error) => {});
```

The optional error code will be given in callback. Argument *adapter* can be omitted.
fileName is the name of file in DB. All files are stored in the folder "javascript".
if you want to write to other folders, e.g. to "/vis.0/" use setFile for that.

The file that looks like `'/subfolder/file.txt'` will be stored under `"/javascript/subfolder/file.txt"` and can be accessed over web server with `"http://ip:8082/javascript/subfolder/file.txt"`

```js
// store screenshot in DB
const fs = require('node:fs');
let data = fs.readFileSync('/tmp/screenshot.png');
writeFile(null, '/screenshots/1.png', data, (error) => {
    log('file written');
});

// The same as
//writeFile('/screenshots/1.png', data, function (error) {
//    log('file written');
//});
```

```js
// store file in '/vis.0' in DB
const fs = require('node:fs');
let data = fs.readFileSync('/tmp/screenshot.png');
writeFile('vis.0', '/screenshots/1.png', data, (error) => {
    log('file written');
});
```

### delFile
```js
delFile(adapter, fileName, (error) => {});
```

Delete file or directory. fileName is the name of file or directory in DB.

The alternative name of this method is `unlink`

### renameFile
```js
renameFile(adapter, oldName, newName, (error) => {});
```

Rename file or directory. oldName is the name of file or directory in DB and is renamed to newName.

The alternative name of this method is `rename`

### readDir
```js
readDir(adapter, path, (error, entries) => {});
```

Read the content of a directory in DB. Argument *adapter* can be omitted, then `0_userdata.0` is used. `''` or `'/'` is the root directory.

Every entry has `file` (the name), `isDir`, `stats` (e.g. `size`), `acl`, `modifiedAt` and `createdAt`.

```js
const entries = await readDirAsync('vis-2.0', '/main');
for (const entry of entries) {
    log(`${entry.file}${entry.isDir ? '/' : ''}`);
}
```

### fileExists
```js
fileExists(adapter, fileName, (error, exists) => {});
```

Check if a file exists in DB. Argument *adapter* can be omitted, then `0_userdata.0` is used.

```js
if (await fileExistsAsync('0_userdata.0', '/backups/settings.json')) {
    log('Backup exists');
}
```

### chmodFile
```js
chmodFile(adapter, path, mode, (error, processed) => {});
```

Change the access rights of a file, or of all files in a directory. If *adapter* is `null`, `0_userdata.0` is used. It is not executed in debug mode.

The rights are written like for `chmodObject`: `0x644` or `'644'`. The callback gets the changed files with their new `acl`.

```js
chmodFile('vis-2.0', '/main/vis-views.json', 0x644);
const processed = await chmodFileAsync('0_userdata.0', '/private', '600');
```

### chownFile
```js
chownFile(adapter, path, owner, ownerGroup, (error, processed) => {});
```

Change owner and owner group of a file, or of all files in a directory. If *adapter* is `null`, `0_userdata.0` is used. It is not executed in debug mode.

`owner` and `ownerGroup` are given like for `chownObject`; `ownerGroup` can be omitted. The callback gets the changed files with their new `acl`.

```js
await chownFileAsync('0_userdata.0', '/private', 'myuser', 'user');
```

### onFile
```js
onFile(id, fileName, withFile, (id, fileName, size, fileData, mimeType) => {});
// or
onFile(id, fileName, (id, fileName, size) => {});
```

Subscribe to file changes:
- `id` is ID of an object of type `meta`, like `vis.0`
- `fileName` is file name or pattern, like `main/*` or `main/vis-view.json`
- `withFile` if the content of file should be delivered in callback or not. the delivery of file content costs memory and time, so if you want to be just informed about changes, set `withFile`to false.

Arguments in callback:
- `id` - ID of `meta` object;
- `fileName` - file name (not pattern);
- `size` - new file size;
- `fileData` - file content of type `Buffer` if file is binary (detected by extension) or `string`. Delivered only if `withFile`;
- `mimeType` - mime type of file, like `image/jpeg`. Delivered only if `withFile`;

**Important**: this functionality is only available with js-controller@4.1.x or newer.

### offFile
```js
offFile(id, fileName);
// or
onFile(id, fileName);
```
Unsubscribe from file changes:
- `id` is ID of an object of type `meta`, like `vis.0`
- `fileName` is file name or pattern, like `main/*` or `main/vis-view.json`

**Important**: this functionality is only available with js-controller@4.1.x or newer.

### onStop
```js
onStop (() => { /* do something when script is stopped */ }, timeout);
```
Install callback, that will be called if a script stopped. Used, e.g., to stop communication or to close connections.

```js
// establish connection
const conn = require('net');
// ...

// close connection if script stopped
onStop((callback) => {
    if (conn) {
        // close connection
        conn.destroy();
    }
    callback();
}, 2000 /*ms*/);
```
`timeout` is 1000ms by default.

When the script stops, its subscriptions, timers, intervals, delayed states and schedules are cleared. Code of the script that still runs after the stop, e.g. a callback that waited in an `await` for a slow request, cannot start new ones: `setTimeout()`, `setInterval()`, `schedule()`, `on()` and the like are ignored with a warning in the log, and `await wait()` does not return anymore.

### getHistory
```js
getHistory(instance, options, (error, result, options, instance) => {});
```

Read history from specified instance. If no instance is specified, the system default history instance will be taken.
```js
// Read history of 'system.adapter.admin.0.memRss' from sql driver
const end = new Date().getTime();
getHistory(
    'sql.0',
    {
        id:         'system.adapter.admin.0.memRss',
        start:      end - 3600000,
        end:        end,
        aggregate:  'm4',
        timeout:    2000
    },
    (err, result) => {
        if (err) console.error(err);
        if (result) {
            for (let i = 0; i < result.length; i++) {
                log(result[i].id + ' ' + new Date(result[i].ts).toISOString());
            }
        }
    }
);
```

Possible options you can find [here](https://github.com/ioBroker/ioBroker.history#access-values-from-javascript-adapter).

Additionally, to these parameters you must specify "id" and you may specify timeout (default: 20000ms).

One more example:
```js
// Get last 50 entries from default history instance with no aggregation:
getHistory({
        id:         'system.adapter.admin.0.alive',
        aggregate:  'none',
        count:      50
    }, (err, result) => {
        if (err) console.error(err);
        if (result) {
            for (let i = 0; i < result.length; i++) {
                log(result[i].id + ' ' + new Date(result[i].ts).toISOString());
            }
        }
    });
```

**Note: ** of course, history must be first enabled for selected ID in admin.

### getForecast
```js
const forecast = await getForecast(id, { start, end });
```

Reads a forecast: values of the future, e.g. the expected PV power or the energy prices of tomorrow. The adapter that makes
the forecast stores it in a state with the role `json.forecast`. The format is the same for all adapters and is described
[here](https://github.com/ioBroker/adapter-core#forecasts).

`start` and `end` are a `Date` or a time in ms. Without them, you get everything from now to the end of the forecast.

```js
const HOUR = 3600000;

schedule('0 * * * *', async () => {
    try {
        const forecast = await getForecast('pv.0.forecast.power');

        // The two hours with the most power
        const best = findForecastWindow(forecast, { duration: 2 * HOUR, find: 'max' });
        if (best) {
            log(`Best time from ${formatDate(best.start, 'hh:mm')}, ${Math.round(best.value)} ${forecast.unit}`);
        }

        // The energy of the next three hours
        const energy = getForecastEnergy(forecast, { start: Date.now(), end: Date.now() + 3 * HOUR });
        if (energy) {
            log(`Expected in the next three hours: ${Math.round(energy.value)} ${energy.unit}`);
        }
    } catch (e) {
        log(`No forecast: ${e.message}`, 'warn');
    }
});
```

The result:

| Attribute   | Meaning                                                                                                                                          |
|-------------|--------------------------------------------------------------------------------------------------------------------------------------------------|
| `points`    | All intervals that overlap with the window: `{ start, end, value }`. `value` applies from `start` to before `end`                                 |
| `unit`      | Unit of the values, e.g. `W`. The value of an energy (Wh, kWh) is the amount in the interval, every other value is the mean                       |
| `status`    | `ok`: the window is completely covered, `incomplete`: there is a gap or the forecast is too short, `empty`: no values in the window               |
| `expired`   | `true`: the forecast is too old. Do not switch anything by it                                                                                     |
| `issuedAt`  | When the forecast was made                                                                                                                       |
| `expiresAt` | From this time on it must not be used anymore                                                                                                    |

All times are UTC in ms. If the forecast cannot be read, the promise is rejected. The attribute `code` of the error is
`notFound` (no such state, or no value yet), `noForecast` (the state contains something else), `unsupportedVersion`,
`noPermission` or `invalid` (e.g. the end is before the start).

To react to a new forecast, subscribe to the state as usual: `on({ id: 'pv.0.forecast.power', change: 'any' }, ...)`.

### getForecastEnergy
```js
const energy = getForecastEnergy(forecast, { start, end }); // e.g. { value: 2500, unit: 'Wh' }
```

Calculates the energy in a window from a forecast in W, kW, MW, Wh, kWh or MWh. Intervals that are only partly in the window
count with this part. Returns `null` if the forecast is expired or does not cover the whole window - a gap never counts as 0.
With another unit an error is thrown.

With `getForecastEnergy(forecast, { start, end }, { allowExpired: true })` an expired forecast is used, too.

The window must be within the one you requested with `getForecast`.

### findForecastWindow
```js
const best = findForecastWindow(forecast, { duration: 2 * 3600000, find: 'max' });
```

Finds the best continuous window: `find: 'max'` for the highest values (e.g. PV power), `find: 'min'` for the lowest (e.g.
price). `duration` is the length in ms. With `start` and `end` (`Date` or ms) you limit the search; by default, it starts now.

Returns `{ start, end, value }`, `value` is the mean in the window (for an energy the amount). Of equal windows the earliest
one wins. Returns `null` if the forecast is expired or no window is completely covered. `allowExpired: true` works here, too.

### runScript
```js
runScript('scriptName', () => {
    // Callback is optional
    log('Srcipt started, but not yet executed');
});
```

Starts or restarts other scripts (and itself too) by name.

```js
// restart script
runScript('groupName.scriptName1');
```

### runScriptAsync
Same as runScript, but with `promise`.
```js
runScriptAsync('scriptName')
    .then(() => log('Script started, but not yet executed'));

// or

await runScriptAsync('scriptName');
log(`Script was restarted`);
```

### startScript
```js
startScript('scriptName', ignoreIfStarted, callback);
```

Starts the script. If ignoreIfStarted set to true, nothing will be done if a script yet running, otherwise the script will be restarted.

```js
startScript('scriptName', true); // start script if not started
```

### startScriptAsync
Same as runScript, but with `promise`.

```js
startScriptAsync('scriptName', ignoreIfStarted)
    .then(started => log(`Script was ${started ? 'started' : 'already started'}`));

// or

const started = await startScriptAsync('scriptName', ignoreIfStarted);
log(`Script was ${started ? 'started' : 'already started'}`);
```

Starts the script. If ignoreIfStarted set to true, nothing will be done if a script yet running, otherwise the script will be restarted.

```js
startScript('scriptName', true); // start script if not started
```

### stopScript
```js
stopScript('scriptName', callback);
```

If stopScript is called without arguments, it will stop itself:

```js
stopScript();
```

### stopScriptAsync
Same as stopScript, but with `promise`:
```js
stopScriptAsync('scriptName')
    .then(stopped => log(`Script was ${stopped ? 'stopped' : 'already stopped'}`));

//or
const stopped = await stopScriptAsync('scriptName');
log(`Script was ${stopped ? 'stopped' : 'already stopped'}`);
```

If stopScript is called without arguments, it will stop itself:

```js
stopScript();
```

### pauseScript
Stops a script and starts it again later: after a time, when a condition is met, or with whatever comes first.

```js
await pauseScript('script.js.common.Garage', { durationMs: 45 * 60000, reason: 'Party' });

await pauseScript('script.js.common.Garage', {
    until: { id: 'alias.0.garage.open', equals: false },
    stableMs: 2000,
    durationMs: 45 * 60000, // at the latest
});
```

The result is `{ paused: true }`. If the conditions are met already, the script is neither stopped nor restarted, and the result is `{ paused: false, alreadyMet: true }`.

Options, at least `durationMs` or `until` is needed:

- `durationMs` - the script starts again after this time
- `until` - a condition as in [waitForReady](#waitforready), or an array of conditions that must be met at the same time. As long as the value of a state is not known, the condition is not met
- `stableMs` - how long the conditions must be met without interruption, e.g. for a bouncing contact. Default: `0`
- `timeoutMs` - the time limit for the conditions. Default: no limit
- `onTimeout` - what happens then: `'stayPaused'` (default) writes a warning to the log and to the system health of admin, and the script still waits for its conditions; `'resume'` starts the script anyway
- `reason` - a text that is shown in the editor

In the editor the same is done with the clock in the toolbar. While a script is paused, the toolbar shows the rest of the time and "Resume now", and the script list shows a clock. All pauses are in the state `javascript.X.info.pausedScripts` as JSON.

What to know:

- Paused is not disabled: `javascript.X.scriptEnabled.*` stays `true`. Whoever disables the script ends the pause, and the script does not start anymore. If it is restarted by hand, the pause ends, too.
- The pause survives a restart of the instance and of the host. The end is a point in time: if it was reached meanwhile, the script starts with the instance.
- A new pause replaces the old one.
- The script starts from the beginning: local variables are lost, and the initialization runs again. Triggers and schedules in the meantime are not made up for.
- If the script has a [start condition](#start-condition-of-a-script), it must be met after the pause, too.
- A script that is saved while it is paused stays paused and starts later with the new source. If it is renamed or moved, the pause is lost, and it starts at once.
- Pausing is the same as stopping: timers, schedules and subscriptions are removed and `onStop` is called. Commands that were already sent, e.g. to a device or with `exec`, are not taken back, and an asynchronous function that is running at this moment can still finish a step it has begun.
- A script can pause itself. Nothing after this line is executed.

### resumeScript
Ends the pause of a script and starts it. The result is `false` if it was not paused.

```js
await resumeScript('script.js.common.Garage');
```

### isScriptActive
```js
isScriptActive('scriptName');
```

Returns if a script enabled or disabled. Please note that this does not give back if the script is now running or not.
The script can be finished, but still activated.

It is not a function. It is a variable with javascript instance, that is visible in script's scope.

### toInt
### toFloat
### toBoolean
### jsonataExpression

### wait
Just pause the execution of the script.
Warning this function is `promise` and must be called as follows:
```js
await wait(1000);
```

### sleep
Same as [wait](#wait)

### waitForReady
Waits until instances are connected and states have a usable value. A running instance alone does not say that: after a restart the connection may still be missing, and the states still have the values from before.

```js
try {
    await waitForReady({
        all: [
            { instance: 'modbus.0' },
            { id: 'alias.0.battery.soc', ack: true, q: 0, maxAgeMs: 30000, min: 0, max: 100 },
        ],
        stableMs: 2000,
        timeoutMs: 60000,
    });
    log('The battery can be used');
} catch (e) {
    if (e.code !== 'ERR_READY_TIMEOUT') {
        throw e;
    }
    // e.missing is the list of the conditions that are not met, each with its reason
    log(e.message, 'warn');
}
```

All conditions in `all` must be met at the same time:

- `{ instance: 'modbus.0' }` - the instance runs and is connected (`modbus.0.info.connection`). Some instances have no such state; then nothing can tell whether they are connected, and the condition is never met. Use `connected: false` if it is enough that the instance runs, or one of its states as condition. An instance that is started by a schedule, e.g. `dwd.0`, does not run in between; for it the condition is met if the instance is enabled. If the script needs new values of it, use one of its states with `maxAgeMs` as condition.
- `{ id: 'alias.0.battery.soc' }` - the state has a value. `0`, `false` and an empty text are values, `null` is not. More can be asked for:
    - `ack` - `true`: the value is confirmed by the device, `false`: it is a command
    - `q` - the quality, `0` is good
    - `maxAgeMs` - the last update must not be older. What counts is `ts`: a value that was updated and did not change is fresh, too
    - `equals` - the value is exactly this one
    - `min`, `max` - the value is a number in this range

Options:

- `stableMs` - all conditions must be met for this time without interruption, e.g. while a connection comes and goes. Default: `0`
- `timeoutMs` - after this time the promise is rejected with an error with `code` `ERR_READY_TIMEOUT` and the list `missing`. Default: no limit

If the conditions are met already, the script goes on at once. The function waits once: if the connection is lost later, nothing happens. If the script is stopped while it waits, it does not go on.

#### Start condition of a script
A whole script can wait in the same way: with the hourglass in the toolbar of the editor you define what must be available before the first line of the script runs. Nothing in the source has to be changed for that.

- While the script waits, the script list shows an hourglass. Its tooltip tells which conditions are not met. The same is in the state `javascript.X.info.waitingScripts` as JSON.
- After the time limit (60 seconds by default) the script either keeps waiting, with a warning in the log and in the system health of admin, or it is not started at all.
- The script starts once. If a condition is lost later, the script keeps running.
- Global scripts have no start condition, and the debugger ignores it.
- Do not let two scripts wait for states that only the other one writes: neither of them would start.

### waitUntil
Lets one flow of the script wait until a condition is met. The other triggers and timers of the script stay active, and local variables are kept. To pause the whole script use [pauseScript](#pausescript).

```js
await waitUntil({ id: 'alias.0.garage.open', equals: false }, { stableMs: 2000 });
log('The garage is closed');
```

The first argument is a condition as in [waitForReady](#waitforready), or an array of conditions that must be met at the same time. The options `stableMs` and `timeoutMs` and the error after the time limit are the same, too. The flow is not kept over a restart of the script.

### messageTo
```js
messageTo({ instance: 'instance', script: 'script.js.common.scriptName', message: 'messageName' }, data, { timeout: 1000 }, result =>
    log(JSON.stringify(result)));
```

Send via the "message bus" the message to some other script. Or even to some handler in the same script.

Timeout for callback is 5 seconds by default.

The target could be shorted to:

```js
messageTo('messageName', data, (result) => {
    log(JSON.stringify(result));
});
```

Callback and options are optional and timeout is by default 5000 milliseconds (if callback provided).

```js
messageTo('messageName', dataWithNoResponse);
```

### messageToAsync
```js
onMessage('myTopic', async (data, callback) => {
    log(data);

    if (!data.myPayload) {
        // return error (promise reject)
        callback({ error: 'something went wrong!!' });
    } else {
        // return result (promise resolve)
        callback({ result: 'ok' });
    }
});

(async () => {
    try {
        const msg = await messageToAsync({ instance: 0, script: 'script.js.test2', message: 'myTopic' }, { myPayload: true }, { timeout: 1000 });
        log(`Done with: ${JSON.stringify(msg)}`);
    } catch (error) {
        // contents of result.error
        console.error(error);
    }
})();
```

### onMessage
```js
onMessage('messageName', (data, callback) => {
    log(`Received data: ${data}`);

    callback({ result: Date.now() });
});
```

Subscribes on `javascript` adapter message bus and delivers response via callback.
The response from script which sends response as first will be accepted as answer, all other answers will be ignored.

To send a message to a JavaScript script which is then received by this handler, use [messageTo](#messageTo).

To send a message from any other adapter use

```js
adapter.sendTo('javascript.0', 'toScript', {
    script: 'script.js.messagetest',
    message: 'messageName',
    data: {
        flag: true
    }
});
```

to send a message from CLI use

```bash
iob message javascript.0 toScript '{"script": "script.js.messagetest", "message": "messageName", "data": { "flag": true }}'
```

### onMessageUnregister
```js
const id = onMessage('messageName', (data, callback) => {
    log(data);
    callback({ result: Date.now() });
});

// unsubscribe specific handler
onMessageUnregister(id);
// or unsubscribe by name
onMessageUnregister('messageName');
```

Unsubscribes from this message.

### onLog
```js
onLog('error', data => {
    sendTo('telegram.0', { user: 'UserName', text: data.message });
    log('Following was sent to telegram: ' + data.message);
});
```

Subscribe on logs with specified severity.

*Important:* you cannot output logs in handler with the same severity to avoid infinite loops.

E.g., this will produce no logs:
```js
onLog('error', data => {
    console.error('Error: ' + data.message);
});
```

To receive all logs the `*` could be used. In this case, the log output in handler will be disabled completely.

```js
onLog('*', data => {
    console.error('Error: ' + data.message); // will produce no logs
});
```

### onLogUnregister
```js
function logHandler(data) {
    console.error('Error: ' + data.message);
}
const id = onLog('warn', logHandler);

// unsubscribe by ID
onLogUnregister(id);
// or unsubscribe by function handler
onLogUnregister(logHandler);
// or unsubscribe all handlers with specific severity
onLogUnregister('warn');
```

Unsubscribes from these logs.

### httpGet

*Requires version >= 7.9.0*

```js
httpGet('http://jsonplaceholder.typicode.com/posts', (err, response) => {
    if (!err) {
        console.log(response.statusCode);
        console.log(response.data);
    } else {
        console.error(err);
    }
});
```

The second parameter can be an object with further options (optional). All options are optional. Supported flags:

- `timeout` (number) - Timeout in milliseconds
- `responseType` (string) - Supported values are `text` (default) or `arraybuffer` for binary data in the response
- `basicAuth` (object) - HTTP basic authentication credentials. e.g. `{ user: 'admin', password: 'iobroker' }`
- `bearerAuth` (string) - Token for bearer authentication
- `headers` (object) - Additional custom HTTP headers e.g. `{ 'Accept-Language': 'en-GB,en;q=0.9' }`
- `validateCertificate` (boolean) - Allows self-signed certificates when `false`

```js
httpGet('http://jsonplaceholder.typicode.com/posts', { timeout: 1000 }, (err, response) => {
    if (!err) {
        console.log(response.statusCode);
        console.log(response.data);
    } else {
        console.error(err);
    }
});
```

Download file to ioBroker file system:

```js
httpGet('http://1.2.3.4/image.jpg', { responseType: 'arraybuffer' }, async (err, response) => {
    if (!err) {
        writeFile('0_userdata.0', 'test.jpg', response.data, (err) => {
            if (err) {
                console.error(err);
            }
        });
    } else {
        console.error(err);
    }
});
```

Disable certificate validation - *Requires version >= 8.4.0*

```js
httpGet('http://jsonplaceholder.typicode.com/posts', { validateCertificate: false }, (err, response) => {
    if (!err) {
        console.log(response.statusCode);
        console.log(response.data);
    } else {
        console.error(err);
    }
});
```

### httpPost

*Requires version >= 7.9.0*

```js
httpPost('http://jsonplaceholder.typicode.com/posts', { title: 'foo', body: 'bar', userId: 1 }, (error, response) => {
    if (!error) {
        console.log(response.statusCode);
        console.log(response.data);
        console.log(response.headers);
    } else {
        console.error(error);
    }
});
```

With custom headers and authentication

```js
httpPost(
    'http://jsonplaceholder.typicode.com/posts',
    {
        title: 'foo',
        body: 'bar',
        userId: 1
    },
    {
        timeout: 2000,
        basicAuth: {
            user: 'admin',
            password: 'dg2LdALNznHFNo'
        },
        headers: {
            'Cookie': 'PHPSESSID=298zf09hf012fh2; csrftoken=u32t4o3tb3gg43; _gat=1'
        }
    },
    (error, response) => {
        if (!error) {
            console.log(response.statusCode);
            console.log(response.data);
            console.log(response.headers);
        } else {
            console.error(error);
        }
    }
);
```

### createTempFile

*Requires version >= 8.3.0*

```js
httpGet('https://raw.githubusercontent.com/ioBroker/ioBroker.javascript/master/admin/javascript.svg', { responseType: 'arraybuffer' }, async (err, response) => {
    if (err) {
        console.error(err);
    } else {
        const tempFilePath = createTempFile('javascript.svg', response.data);
        console.log(`Saved to ${tempFilePath}`);

        // Use the new path in other scripts (e.g. sendTo)
    }
});
```

```js
onFile('0_userdata.0', '*.jpg', true, async (id, fileName, size, data, mimeType) => {
    const tempFilePath = createTempFile(fileName, response.data);

    // Use the new path in other scripts (e.g. sendTo)
});
```

```js
readFile('0_userdata.0', 'test.jpg', (err, data, mimeType) => {
    if (err) {
        console.error(err);
    } else {
        const tempFilePath = createTempFile('test.jpg', data);

        // Use the new path in other scripts (e.g. sendTo)
        sendTo('telegram.0', 'send', {
            text: tempFilePath,
            caption: 'Just a test image',
            user: 'yourUsername',
        });
    }
});
```

### registerNotification

*Requires version >= 8.8.0*

```js
registerNotification('This is just an information'); // Notify
registerNotification('This is an important message!', true); // Alert
```

## Global script variables
### scriptName
`scriptName` - The name of the script.

```js
log(`Script ${scriptName} started!`);
```

### instance
`instance` - The javascript instance where a script is executed (e.g. `0`).

```js
log(`Script ${scriptName} started started by ${instance}`);
```

### defaultDataDir
`defaultDataDir` - Absolute path to iobroker-data.

```js
log(`Data dir: ${defaultDataDir}`);
```

### verbose
`verbose` - Verbose mode enabled?

```js
log(`Verbose mode: ${verbose ? 'enabled' : 'disabled'}`);

// Example
if (verbose) {
    log('...');
}
```

### SECRETS
`SECRETS` - The credentials of the central ioBroker credential storage.

The credentials are managed in the admin UI under **Basic settings** -> **Credentials**. Every credential
has an ID (like `CameraPassword`) and holds either a single **key** (e.g. an API key or a password) or a
**login**/**password** pair. The secret fields are stored encrypted with the system secret and are handed
to the scripts already decrypted:

```js
// credential of the type "key"
httpGet(`http://camera.local/snapshot?password=${SECRETS.CameraPassword.key}`, (err, result) => {
    // ...
});

// credential of the type "login"
log(`Mail account: ${SECRETS.MyMailAccount.login} / ${SECRETS.MyMailAccount.password}`);

// credential IDs that are no valid variable names
log(SECRETS['My camera'].key);
```

`SECRETS` is read-only and always up to date: if a credential is added, changed or deleted in the admin UI,
the new value is used immediately - neither the adapter nor the script must be restarted.

If a credential does not exist, `undefined` is returned:

```js
if (SECRETS.CameraPassword) {
    log('The camera password is defined');
}
```

#### Which fields does a credential have?

Every credential has either a single `key` or a `login`/`password` pair. Three ways to find out which:

- In the instance settings of the JavaScript adapter, the section **Available credentials** lists every
  credential with its fields and the ready-to-copy expression.
- In the editor, the auto-completion after `SECRETS.` offers the credentials that exist, and after the
  next dot exactly the fields that credential has.
- In a script:

```js
log(JSON.stringify(Object.keys(SECRETS.CameraPassword))); // ["key"]
log(JSON.stringify(Object.keys(SECRETS.MyMailAccount))); // ["login","password"]
```

Blockly has a **credential** block for the same purpose - see the
[Blockly documentation](blockly.md#credential).

The access can be switched off with the instance option **Allow scripts to read the credentials**.
`SECRETS` is then empty and a warning is written to the log.

The code editor marks what seems to be a password, token or key in plain text. If there is a credential with the
same value or a similar name, e.g. `Mqtt` for the variable `mqttPassword`, the hint names it, and the quick fix
(`Ctrl+.`) puts `SECRETS.Mqtt.password` in place of the text. The Blockly editor shows a warning on the block, also if
the text is covered by another block.

The instance compares the values, so it must be running. It never sends a value, and names only credentials that the
user may read (js-controller 7.2.5 or newer).

**Note:** this requires js-controller 7.2 or newer.

## Option - "Do not subscribe all states on start"
There are two modes of subscribing to states:

1. Adapter subscribes to all states at start and receives all changes of all states (it is easy to use getState(id), but requires more CPU and RAM):

```js
log(getState('someID').val);
```

2. Adapter subscribes every time on specified ID when `on/subscribe` is called. In this mode, the adapter receives only updates for desired states. This option requires less RAM and is more efficient, but you cannot access states synchronously via getState. **You must use callbacks or promises to access the states**:

```js
getState('someID', (error, state) => {
    log(state.val);
});
```

Reason: The adapter does not have the state's value in RAM and must request it from the central state database.

## Scripts activity

There is a possibility to enable and disable scripts via states. For every script, the state will be created with the name `javascript.INSTANCE.scriptEnabled.SCRIPT_NAME`.
Scripts can be activated and deactivated by controlling this state with `ack=false`.
