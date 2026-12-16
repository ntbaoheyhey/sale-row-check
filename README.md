# Sale Row Check

[Run the seven examples](https://ntbaoheyhey.github.io/sale-row-check/) or open `docs/index.html` locally. Select **Wrong amount** to see a successful simulated write that fails the independent comparison. **Inspect this run** shows the source projection, outgoing batches and resulting table. Download the JSON to check the differences yourself.

This is a free, self-contained test fixture for a Gumroad sales import into an Airtable-style table. OpenAI Codex built and tested it using fictional records. It makes no live API calls and collects no user data.

| Scenario | Expected result |
| --- | --- |
| First import | Four sale IDs, including two purchases by the same buyer |
| Replay a sale | Five source entries, one exact duplicate, four stored rows and no extra write |
| Full refund | One status change, original price preserved |
| Wrong amount | The destination reports success but stores 35 extra cents. The read-back comparison flags S-004 |
| Invalid and test rows | One missing ID goes to review, one test record is excluded |
| [Conflicting prices](https://ntbaoheyhey.github.io/sale-row-check/#conflict) | Two identical copies and a third price for the same ID. All three go to review and the batch stays unchanged |
| [Duplicate in table](https://ntbaoheyhey.github.io/sale-row-check/#double) | The correct row count hides a duplicate sale and a missing sale. The simulator blocks the write |

The importer groups rows by sale ID before counting retries. A malformed non-test row with a valid sale ID also holds every other row with that ID for review. The report preserves the row numbers, lists missing sales and distinguishes a blocked batch from a successful write with a mismatch.

Run the checks in Node.js 22 or newer. No packages or accounts are needed.

```sh
node --test tests/rows.test.mjs
```

## What to verify before a real import

1. Start with an empty test table. Use [Gumroad's sales endpoint](https://gumroad.com/api#sales) with sales read permission. Iterate through all pages. Match on sale ID and store the original price in the listed currency's minor units. The sale price excludes any separate buyer-currency conversion or net payout calculation.
2. Use a single-line text field as the external key in [Airtable's multiple-record update](https://airtable.com/developers/web/api/update-multiple-records). The sample creates batches of at most ten, in line with [Airtable's API limits](https://support.airtable.com/docs/managing-api-call-limits-in-airtable). Check the workspace quota before scheduling a live sync.
3. After writing, fetch the target rows again and compare all eight mapped fields. Review unknown IDs, conflicting source rows and duplicate destination IDs. Do not delete unrelated records automatically.
4. Repeat the same test and compare the row count. Test a status change before enabling the seller's schedule. Any later contact with buyers is outside this example.

The demonstration models API responses in memory. It cannot establish that a specific store, credential or table is configured correctly. Keep credentials, customer details and private screenshots out of public issues.

[Report a problem or ask about a layout using synthetic fields only](https://github.com/ntbaoheyhey/sale-row-check/issues/new?template=case.yml).
