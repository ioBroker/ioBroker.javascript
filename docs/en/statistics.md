# Statistics: when scripts run and fail

The entry **Runs of the scripts** in the menu of the script editor (three dots) shows a heatmap: one row per weekday, one
column per hour. The darker a cell (in a dark theme: the brighter), the more runs or errors it has. This answers questions
like "What is so busy at 3 a.m.?" or "Which script fails often?".

- Filter by period (7, 14 or 28 days), instance and name of the script.
- Click on a cell to see the scripts of this hour, sorted by runs or errors. A click on a script opens it.
- **Table** shows the same numbers as text.
- A hatched cell means **not recorded**: the instance did not run then, or did not record yet. An empty cell means that it
  was recorded, but nothing ran.

## What counts

- **Run**: one call by a trigger. Triggers are events (states, files, objects, messages, log entries) and schedules (cron,
  astro, wizard, `scheduleById`).
- **Not a run**: the start of a script, timers (`setTimeout`, `setInterval`), and the writing of states.
- **Errors**: exceptions in callbacks, including the ones of timers and of asynchronous functions. So a script can have more
  errors than runs. Errors at the start of a script do not count, the system health of admin reports them.
- **Elapsed time**: from the start of a call to its end. It contains the time an asynchronous call only waits, so it is not
  the CPU time.

The hours are in the time of the host of the instance. The hour that comes twice at the end of the daylight saving time is
one cell with the runs of both. A script that is renamed starts anew; the old name is shown as deleted.

A user sees only the scripts they may read, also in the totals. Deleted scripts are visible for the administrator only.
This needs a js-controller that tells the adapter who asks.

## Storage

Each instance counts for itself, per UTC hour and script. Only the numbers are stored, no values and no messages. They are
kept in memory and appended every 15 minutes to a file in the folder `javascript.<instance>/statistics` of the data of
ioBroker, and when the instance stops. If the process crashes, up to 15 minutes are lost.

**Statistics of the runs: days to keep** in the settings of the instance is the number of days (30 by default, 90 at most).
`0` records nothing and deletes what was recorded.

## For other adapters

The message `getRunStatistics` with `{ days }` returns
`{ enabled, keepDays, days, recorded, scripts: { <id>: { <cell>: [events, schedules, errors, finished, elapsedMs] } } }`.
A cell is `weekday * 24 + hour` with Sunday as 0. `recorded` contains the recorded milliseconds per cell; 0 means that nothing
was recorded.
