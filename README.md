# PaperTrail

PaperTrail is a local order tracker for a document services team. Operations can see upcoming deadlines, update orders and find the ten orders that need attention. Customers can check an order using their reference and email.

The app uses React, TypeScript, Vite and SQLite (Node's built-in `node:sqlite` module).

## Run locally

Use Node.js 24.12 or newer. The initial build was tested with Node 25.6.1; the revised version was tested with Node 24.24.0.

```sh
npm ci
npm test
npm start
```

- Operations: http://127.0.0.1:3000
- Customer tracking: http://127.0.0.1:3001

Click an order reference to see its details. Enter your name before making a change. For a customer lookup, try `PT-1003` and `mei.tanaka@example.com`.

The database (`papertrail.sqlite`) is created on the first run. Changes survive a restart. To restore the sample data, stop the app, rename the database file as a backup, and restart. The frontend is built when the server starts.

The [3:20 demo](PaperTrail.mp4) follows Daniel’s order through Operations and customer tracking, then shows the TypeScript behind the workflow. [Walk through one order in the current code](WALKTHROUGH.md).

## Assumptions

- `today` in `rules.ts` is set to 11 January 2027. Dates use UTC and working days exclude weekends, not public holidays. A Saturday receipt starts counting on Monday.
- The service clock keeps running while an order is on hold because the spreadsheet has no pause history. Delivered orders are complete, even if they were delivered late.
- Due today through the next two working days means at risk. Due dates are calculated from receipt, not from the current stage.
- Stage changes use the simulated date. History timestamps use the real clock, displayed in the browser's timezone. No pre-import history is fabricated.
- Each reference identifies an order. PT-1007 and PT-1008 may be separate requests, so both stay. PT-1009 has no hold reason in the export; the app flags it but does not invent one.
- Email and reference lookups are case-insensitive and ignore surrounding whitespace. Customers receive only the reference, service and stage. Internal target dates, staff details, hold reasons and history are not returned.

## Which ten orders at 9 am?

I would start with the earlier of the service due date and the customer's requested date, because the customer may need the document sooner than our normal turnaround. Among orders with the same priority date, I would pick the ones that have waited longest in their current stage. Reference is the final tie-breaker so the order stays consistent.

The app excludes delivered orders and shows up to ten picks along with the deadline used. Holds remain eligible because contacting the customer may unblock work. Filters narrow the selected ten.

This can pick badly when an overdue hold is waiting on a third party and there is nothing more the team can do today. I would ask the operations lead which types of holds need follow-up and whether she records the next date to contact a customer.

## Learning and AI use

TypeScript was the new technology for this assignment. The [walkthrough](WALKTHROUGH.md) explains the stage union type and a compiler error that occurred in the initial build. One important distinction is that Vite can build a page even when TypeScript finds a type error; `npm test` therefore runs `tsc` first.

Generated the initial implementation, tests, documentation and captioned demo. Its first history model used unrestricted strings for stage names. Type checking caught the unsafe label lookup, which was corrected by changing both history fields to the `Stage` type.

A later AI-assisted review split the React pages into separate files, clarified the shared stage rules, improved API validation and expanded testing. The revised checks cover the business rules, database persistence, transaction rollback, direct API requests and customer privacy. A one-off Chromium check also exercised the filters, hold/resume workflow, history, stale updates, customer lookup and narrow-screen layout. Personal learning and review time are not included in the initial build estimate.

## Limits and next steps

This is a local demo, not a production service. The staff port does not require authentication, and typed staff names are self-reported. Before hosting, add staff authentication, access controls and customer lookup rate limits.

Other open tabs may have older data; stale updates are rejected and operators can refresh. The next product improvement would be recording a follow-up date for on-hold orders.
