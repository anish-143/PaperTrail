# PaperTrail

PaperTrail helps a document services team track deadlines, update orders and choose ten orders to work on each morning. Customers can check their order with a reference and email.

## Review the submission

| Link | What to try |
| --- | --- |
| [Live operations dashboard](https://papertrail-anish-143.onrender.com/) | Open **Morning picks**, select `PT-1002`, enter a sample staff name and move Daniel’s order to Submitted. |
| [Live customer tracking](https://papertrail-anish-143.onrender.com/customer) | In the same browser, enter `PT-1002` and `daniel.okoro@example.com` to see the updated stage. |
| [Demo video · 3:20](https://github.com/anish-143/PaperTrail/raw/refs/heads/main/PaperTrail.mp4) | Follow Daniel’s order through both pages. The explanation of `shortlist()` starts at 2:30. |
| [GitHub repository](https://github.com/anish-143/PaperTrail) | Browse the source, [sample orders](orders.json) and [commit history](https://github.com/anish-143/PaperTrail/commits/main/). |
| [Code walkthrough](WALKTHROUGH.md) | Trace a change from the React form to SQLite and check how conflicting edits are handled. |

The Render demo ([deployment configuration](render.yaml)) uses fictional data. Each browser session has its own temporary database that resets after 30 minutes or a server restart. Use sample data only.

The app uses React, TypeScript, Vite and SQLite (Node's built-in `node:sqlite` module).

## Run locally

Use Node.js 24.12 or newer. Run these three commands from the repository root after cloning.

```sh
npm ci
npm test
npm start
```

- [Local operations dashboard](http://127.0.0.1:3000)
- [Local customer tracking](http://127.0.0.1:3001)

Click an order reference to see its details. Enter your name before making a change. For a customer lookup, try `PT-1003` and `mei.tanaka@example.com`.

The database (`papertrail.sqlite`) is created on the first run. Changes survive a restart. To restore the sample data, stop the app, rename the database file as a backup, and restart. The frontend is built when the server starts.

`npm test` runs TypeScript checks and tests for [business rules](rules.test.ts), [database persistence](database.test.ts) and [API behavior](server.test.ts).

## Assumptions

- `today` in `rules.ts` is set to 11 January 2027. Dates use UTC and working days exclude weekends, not public holidays. A Saturday receipt starts counting on Monday.
- The service clock keeps running while an order is on hold because the spreadsheet has no pause history. Delivered orders are complete, even if they were delivered late.
- Due today through the next two working days means at risk. Due dates are calculated from receipt, not from the current stage.
- Stage changes use the simulated date. History timestamps use the real clock, displayed in the browser's timezone. No pre-import history is fabricated.
- Each reference identifies an order. PT-1007 and PT-1008 may be separate requests, so both stay. PT-1009 has no hold reason in the export; the app flags it but does not invent one.
- Email and reference lookups are case-insensitive and ignore surrounding whitespace. Customers receive only the reference, service and stage. Internal target dates, staff details, hold reasons and history are not returned.

## Which ten orders at 9 am?

Open **Morning picks**. Each open order gets the earlier of its service deadline and the date the customer needs the document. For example, Noah needs his certificate by 14 January even though the service deadline is 22 January. That puts him ahead of Tom, whose deadline is 15 January. Noah’s timing label still reflects the service target.

[The shortlist](rules.ts) takes the first ten by that priority date. Ties go to the order waiting longest in its current stage, then by reference so the list stays consistent. Filters narrow those picks. A held order stays eligible because a call might unblock it.

A hold waiting on a third party could take a slot every morning even when nobody can act. I’d ask the lead how she decides when to follow up and where she records the next contact date.

## Learning TypeScript

TypeScript was new to me. I learned by working with interfaces and union types and fixing type-checking errors in PaperTrail. For example, the first version of the history interface used plain strings for the previous and next stages. That meant TypeScript couldn't guarantee that either value was a key in the [stage labels](ui.ts). Using the same `Stage` union for both fields fixed that problem.

What confused me was that Vite could build the page while the type checker still reported an error. That’s why `npm test` runs `tsc` before the tests. The server still has to check incoming actions at runtime because a caller can send arbitrary JSON.

## Implementation, verification and AI use

I built PaperTrail with React, TypeScript and SQLite. I worked through the type errors in the order history and checked how the app handled working-day deadlines, stage changes and customer lookups.

I used AI to draft the code, tests, documentation and demo. The overly broad history types described above were one mistake in the generated code. During review, I used AI to improve API validation and expand the tests that check which details customers can see.

I spent about six hours on the project, including learning TypeScript, testing and review.

## Limits and next steps

The demo trusts typed staff names. Anyone can try staff actions in their own hosted session. Before using real customer data, I would add staff authentication, access controls and customer lookup rate limits.

Other tabs can show outdated orders. The server rejects stale changes and lets staff refresh before retrying. My next product change would be a follow-up date so staff can distinguish holds that need a call today from those still waiting on someone else.
