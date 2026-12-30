# Walkthrough: Daniel's order (PT-1002)

## Deadline and timing

Daniel's apostille was received on Thursday, 31 December 2026. In `rules.ts`, `addWorkingDays` moves forward one calendar day at a time and only counts weekdays. The seven working days are January 1, 4, 5, 6, 7, 8 and 11. The due date is 11 January, so the order is at risk on the simulated day.

With the original 12 orders, expect four late, four at risk, three on track and one complete. The morning list excludes Sara (delivered) and Lucas (the lowest-priority open order). Noah is ahead of Tom because Noah needs his certificate on 14 January.

## Files

| File | Purpose |
| --- | --- |
| `main.tsx` | Mounts the staff or customer page based on the server's page mode. |
| `Operations.tsx` | Loads and filters orders, opens the order dialog, sends changes and displays history. |
| `Customer.tsx` | Looks up an order and shows a customer-friendly stage. |
| `ui.ts` | Shared labels, date formatting and fetch helper. |
| `server.ts` | Two HTTP listeners, JSON validation and API routes. |
| `database.ts` | SQLite import, queries, order updates and audit history. |
| `rules.ts` | Deadline calculations, timing labels, shortlist and stage rules. |
| `rules.test.ts` | Tests for the calculations and workflow. |
| `database.test.ts` | Persistence, privacy and atomic history updates. |
| `server.test.ts` | HTTP-level tests for validation, privacy and stale updates. |
| `style.css` | Layout and visual styles. |

## TypeScript

`as const` keeps the individual step names in the array as literal types. `typeof steps[number]` represents any one of those elements. `Stage` adds `ON_HOLD` to that set, while `heldFrom` is a normal step or null.

Try changing `beforeStage` in the `Change` interface in `database.ts` from `Stage` to `string`, then run `npm test`. Indexing `labels[change.beforeStage]` in `Operations.tsx` no longer type-checks because an arbitrary string might not be a stage. Restore the original type afterward.

Types do not validate external JSON at runtime. The server checks the request shape and the database layer calls `move` to enforce the stage rules. The seed is the fixed assignment dataset; a production import would require additional validation.

## A change from the page to SQLite

1. Open Daniel's order, enter a name and a hold reason, then click Put on hold. The browser posts the actor, action, reason and order version.
2. The server validates the request. `change` checks that the version matches, then calls `move`. The order becomes `ON_HOLD` with `heldFrom` set to `DOCS_CHECKED`.
3. The order update and history insert are part of the same SQLite transaction. Either both are saved or both are rolled back. The update's version condition also prevents a second tab from overwriting a newer change.
4. Resume restores `DOCS_CHECKED` and clears the live hold fields. The old reason is kept in history. Advance moves the order to `SUBMITTED`.
5. On the customer page, use PT-1002 and daniel.okoro@example.com. The lookup SQL selects only reference, service and stage. In the browser Network panel, check that the response contains no internal fields.

## Verify the shortlist

Open Morning picks with the original data. Grace and Elif are both due on 8 January. Grace entered her stage on 6 January and Elif on 8 January, so Grace comes first. Priya’s two orders share both dates, so PT-1007 comes before PT-1008 by reference.

In [rules.test.ts](rules.test.ts), the sample test checks the full order of the ten picks. A larger test reverses the input references and includes an urgent customer request and an older stage entry. This checks that the result depends on the ranking rules even when the input arrives in a different order.

## Verify conflicting edits

Open PT-1002 in two tabs. Change it in the first, then try to update the stale copy in the second. The second request should return HTTP 409. Click **Refresh orders** to see the first change. The rejected request should leave no history entry.
