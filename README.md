# Bloom

A private, offline-first health journal for iPhone. It tracks medications and doses, daily check-ins, measurements, progress photos, lab results and appointments, and makes a printable summary for appointments.

All data stays on the device (in the browser's local storage). Nothing is sent to a server. Use Settings → Create backup regularly.

## Install on iPhone
1. Open the hosted URL in Safari.
2. Tap Share → Add to Home Screen.
3. Always open Bloom from the Home Screen icon. Data saved in a Safari tab is kept separately.

## Hosting
Static files only, with no build step. Any HTTPS static host works.

## Publishing a change
1. `node tests/run.mjs` (needs Playwright). All test data is made up.
2. `node tools/stamp.mjs` writes `sw.js` with a fingerprint of every file. Phones only switch to a new version once every file has arrived and matches.

## Importing entries
More → Import a file accepts `{"app":"bloom-import","records":[...],"labs":[...]}` and adds the records without changing existing data. Example record:
`{"type":"lab","date":"2026-12-17","vals":{"k":4.6},"note":""}`

## Apple Health
Web apps can't read HealthKit directly, so Bloom uses an iOS Shortcut named "Bloom Health Sync" that copies recent samples to the clipboard, one per line as `type;date;value unit` (types: weight, sys, dia, hr, fat). It also accepts a loop-free layout: a heading line such as `weight dates`, `weight values`, `weight units` (or `sleep starts`, `sleep ends`, `sleep stages`) followed by one item per line, matched up by position. Sleep lines are `sleep;start;end;stage` with ISO 8601 date-times. The build steps and the Paste button are under More → Apple Health in the app.
