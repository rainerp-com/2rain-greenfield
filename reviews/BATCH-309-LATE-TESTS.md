Verdict: ACCEPT
9e9e9a740ce01f2a38d25515563595a76743567e

Independent read of four working test blobs over this base for #407. No tests run on the read lane. The evidence is still owed at the committed candidate.

- `home-currency.test.ts` 1af8d7d65e. The old and new comparisons still cover every pre-existing entry column, line, balance and company. The only new exclusion is the column added by 0519 at line 291. This is a transaction stamp, added to each of 12 earlier entries in the migration. The new assertions require exactly one stamp across them, no null and no stamp from the checking transaction. The 36 lines, fingerprints, rates, home amounts and later writes retain their checks.
- `sales-tax-proofs-clicks.test.ts` 658b4894e1. The selector now asks for the offered Issue button by its accessible name and requires a unique match. The customer proof, the displayed tax exception, 110.00 total and posted figures are still required. Opening the overflow menu is unnecessary for the next action.
- `narrow-screens-walk.ts` 6a9b309dd5. Both taps use the full accessible name that component-registry.ts supplies for Take from stock. The visible frozen values, stale confirmation, retry, shortage refusal and remaining walk are unchanged.
- `program-door.test.ts` d856c9cd34. The exact set of callable dynamic writers still matters. This requires the path through `open_item_approval_grants`, one live trial function and the unconditional terminal raise. In 0517 the trial calls the guarded attestation and consumption, posts, and raises. I found no successful return and no handler that would keep its effects.

No weakened business assertion found. No shipping code, right, login, function, table or grant changes in this delta.
