# Bloom

A private, offline-first iPhone web app for tracking HRT: injections (dose, volume to draw, site rotation, vials and supplies), daily pills, daily mood and body check-ins, weekly measurements and noticed changes, progress photos with compare, lab results with target ranges, appointments and questions, milestones and "firsts", a printable summary for your provider, and Calendar reminders.

All data is stored in the browser on the device (IndexedDB). Nothing is sent to a server. Use Settings → Create backup regularly.

## Install on iPhone
1. Open the hosted URL in Safari.
2. Tap Share → Add to Home Screen.
3. Open Bloom from the Home Screen icon (always use the icon, not a Safari tab — data saved in a Safari tab is separate).

## Hosting
Static files only. Any HTTPS static host works (GitHub Pages, Netlify, Cloudflare Pages). No build step.

## Importing entries
Settings → Import entries accepts `{"app":"bloom-import","records":[...],"labs":[...]}` and adds the records without changing existing data. Supported record types: lab, appt, question, first, checkin, weekly, injection, regimen. Example lab record:
`{"type":"lab","date":"2026-12-17","vals":{"e2":145,"t":160,"k":4.6},"timing":"trough","note":""}`

## Apple Health
Web apps can't read HealthKit, so Bloom uses an iOS Shortcut named "Bloom Health Sync" that copies recent samples to the clipboard, one per line as `type;date;value unit` (types: weight, sys, dia, hr, fat). Sleep lines are `sleep;start;end;stage` with ISO 8601 date-times; Bloom merges overlapping segments and totals time asleep per wake-up date. Bloom → More → Apple Health has the build steps and the Paste button.
