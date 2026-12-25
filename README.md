# Bloom

A private, offline-first health journal for iPhone. It tracks medications and doses, daily check-ins, measurements, progress photos, lab results and appointments, and makes a PDF summary for appointments. Each month it puts photos, measurements and mood side by side, then and now, it follows goals (a number to reach, something to do each week, or something to do once), and it can hold letters to yourself that come back at 3, 6 and 12 months. Trends compare averages and only call something a change when it's bigger than the usual ups and downs. There's also a page of warning signs, a page of published timelines next to your own notes, a note with people to call after a long low stretch, a reminder when labs are due with a suggested day, monthly voice recordings with a pitch reading, a paperwork checklist, a private list of people, a hair removal log, a hair regrowth page (light therapy days, with hairline and crown photos side by side), and a list of sizes. Pages that aren't used can be hidden.

All data stays on the device (in the browser's own storage). A content security policy in `index.html` only lets the page load its own files, so it has no way to send entries anywhere. Use Settings → Create backup regularly. Most backups hold just your entries, so they stay small. Photos and voice recordings go in about once a month, or whenever you choose. Backups can be protected with a password (AES-GCM, key from PBKDF2).

The passcode keeps other people out of the app. It doesn't encrypt what's stored, which relies on the iPhone's own passcode. Face ID can open it too: the phone makes a passkey, checks the face itself, and the app only learns yes or no. Some password apps answer without checking unless their own lock is on, so the app looks at which one made the passkey and says so. Photos stay blurred until one is tapped.

## Install on iPhone
1. Open the hosted URL in Safari.
2. Tap Share → Add to Home Screen.
3. Always open Bloom from the Home Screen icon. Data saved in a Safari tab is kept separately.

## Files
`app/app.js` starts everything and routes taps. `core.js` holds shared state, saving and the entry forms' base. `views.js` has the main screens, `trends.js` Trends and the page for each measurement, `visit.js` the page to read before a visit, `day.js` the checklist for an earlier day, `forms.js` the forms, `pages.js` the screens under More, `summary.js` and `pdf.js` the appointment summary, `backup.js` backup and restore, `track.js` choosing what to track, `remind.js` Calendar reminders, `away.js` filling in days after a break, `shot.js` shot day steps and the picture of spots, `month.js` the Journal as a month, `goals.js` goals, `voice.js` voice recordings, `pitch.js` the pitch reading, `resonance.js` the resonance reading, `sound.js` opening recorded sound and mending one-sided recordings, `papers.js` paperwork and people, `changes.js` what changes when, `care.js` warning signs, low stretches, labs due, hair removal and sizes, `regrow.js` hair regrowth, `recap.js` the monthly recap, `camera.js` the photo guide, `lock.js` the passcode. Every change goes through `commit()` in `core.js`, which writes to storage first and only then updates the screen.

## Hosting
Static files only, with no build step. Any HTTPS static host works.

## Publishing a change
1. `node tests/run.mjs` (needs Playwright). All test data is made up.
2. `node tools/stamp.mjs` writes `sw.js` with a fingerprint of every file, and the hash of the small script in `index.html` into its content security policy. Phones only switch to a new version once every file has arrived and matches.

## Importing entries
More → Import a file accepts `{"app":"bloom-import","records":[...],"labs":[...]}` and adds the records without changing existing data. Example record:
`{"type":"lab","date":"2026-12-17","vals":{"k":4.6},"note":""}`

## Apple Health
Web apps can't read HealthKit directly, so Bloom uses an iOS Shortcut named "Bloom Health Sync" that copies recent samples to the clipboard, one per line as `type;date;value unit` (types: weight, sys, dia, hr, fat). It also accepts a loop-free layout: a heading line such as `weight dates`, `weight values`, `weight units` (or `sleep starts`, `sleep ends`, `sleep stages`) followed by one item per line, matched up by position. Sleep lines are `sleep;start;end;stage` with ISO 8601 date-times. The build steps and the Paste button are under More → Apple Health in the app.
