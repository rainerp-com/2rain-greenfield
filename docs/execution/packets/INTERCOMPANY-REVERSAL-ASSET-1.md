# INTERCOMPANY-REVERSAL-ASSET-1 — the fixed-asset register knows when an intercompany step was reversed

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Tier: Critical (money) · Critical paths: `db/migrations/0207_intercompany_reversal_asset.sql` (provisional number) · Stops: none
CI tier: full https://github.com/arpabove/arp/actions/runs/50639313586

## Scope (what exists, what was missing, the slice)
- Exists: a step's "to" account may be any account of the to-company, a fixed-asset one included (0189 `ledger_intercompany_account`); step and reversal are `manual` entries, reverses_entry_id NULL (0189 `ledger_intercompany_write_pair`), linked only through `ledger_intercompany_transactions` / `_reversals` (0185).
- Missing: `fixed_asset_entry_stands` (newest body 0191) and `fixed_asset_source_guard` (newest body 0206) knew three mirror kinds, not this one. Reproduced on PostgreSQL at base `21f7f0947` (5 of 6 subtests red): a reversed step was registered, a reversal's debit was registered, a step in service was reversed, and both race orders let both commit.
- Slice: 0207 adds two helpers over the intercompany tables (`intercompany_entry_undone(entry row)`, `intercompany_reversed_entry(entry row)`, binding each mirror to the step's entry IN ITS OWN COMPANY) and re-creates the two functions from their newest bodies, one clause each; the guard's refusal now carries a plain sentence. No table, column, grant or permission change.
- Follow-ups (listed, not built): see Filed.

## Claims
1. A step that has been reversed, and the reversal of a step, never stand: `fixed_asset_register` refuses either (`fixedAsset.costLineRefused`).
2. Reversing a step whose line is the cost of an asset not disposed of or withdrawn is refused in the asset's company, nothing written in either company: `fixedAsset.sourceCapitalized: A fixed asset in service was registered from this entry. Withdraw or dispose of that asset first, then undo the entry.` After disposal the reversal posts.
3. Registration and reversal of the same step serialize on `fixed_asset_source_lock(entry)` in either order (two sessions); both never commit.
4. A company registers only its own step line (existing company-keyed line lookup, retested).

## Decisions
- Both sides refuse. Register: runs in the asset's company, asks only about an entry of that company; the refusal is the existing one and the reversal is in that company's own journal, so nothing of the partner leaks. Reversal: the engine has already required intercompany_post in BOTH companies (0185 R3) before the guard fires; the sentence names neither company nor asset.
- The pair is read from the intercompany tables, never from the reason code alone (the guard's early exit lists `intercompany.reversal`; the helper then requires the step row, ordinal 2, same company).
- The sentence is generic (it also serves the bill void the guard already refused); existing tests match by code, so none changed.
- Three FIXED-ASSETS-1 controls retargeted to 0207 (`fa-voided-source`, `fa-reversed-source`, `fa-source-void-guard`; the last with the new RAISE text), each re-measured red.

## Same class (step 3): every reader of "is this line still open or used"
- Fixed: `fixed_asset_entry_stands`, `fixed_asset_source_guard` (above).
- Not the same clause: bank deposits (0199 `bank_apply_deposit` / `bank_deposit_candidates` take `entry_kind = 'posting'` only; a step is `manual`); bill clearing (0180) and stock account setup (0193) read stock clearing/stock accounts, which are origin-designated and refused to any manual writer (0103 writer gate); recognition (0198) reads open-item issues and voids only; cost objects and the record P&L (0188, 0202) — step lines carry no cost object and no record; bank statement matching (0199/0204) treats a step and its reversal exactly as a manual journal and its scheduled reversal (both lines stay on the bank account, figures announce any gap; not silent).

## Joining with POSTING-RULES-2 (its 0208 re-creates the same two functions)
- Integration renumbers this migration after 0208. Its two bodies must then be 0208's bodies plus this packet's clauses: entry_stands keeps `OR north_star_internal.posting_rule_entry_undone(x)` AND adds `OR north_star_internal.intercompany_entry_undone(x)`; source_guard declares both `ruled` and `stepped`, lists both `'postingRule.reverse'` and `'intercompany.reversal'` in the early exit, has both `OR x.entry_id = ruled` and `OR x.entry_id = stepped` in the loop, and this packet's RAISE sentence.
- Controls: `fa-voided-source`, `fa-reversed-source`, `fa-source-void-guard` point at the LAST migration that defines the bodies (this one), with this packet's RAISE text.
- `test/unit/fixed-asset-depreciation.test.ts` (POSTING-RULES-2's widened census): move `'intercompany.reversal'` from `unguarded` to `known`, and point its latest-body assertions at this migration.
- If integration instead orders this migration first, 0208's two bodies take this packet's clauses as listed above.

## Controls (`test/evidence/INTERCOMPANY-REVERSAL-ASSET-1.expected-red.json`)
- `icra-reversed-not-registered` -> claim 1 (3 killed); `icra-reversal-refused` -> claims 2, 3 (3 killed); `icra-race-guard-lock` -> claim 3 (2 killed); `icra-race-register-lock` -> claim 3 (2 killed). `expected-red.mjs run`: each MUTATION_RED and restored to 7 passing; the three retargeted `fa-*` each 1 killed, restored 22 passing.

## Gates (lane; Node 22.23.5, repo pin 22.22.2 not installed; PostgreSQL 16 sandbox)
- `intercompany-reversal-asset.test.ts` 7/7 (new; 6 subtests); neighbours unchanged and green: `fixed-assets` 22/22, `fixed-assets-product` 19/19, `ledger-intercompany` 11/11, `ledger-intercompany-gateway` 10/10, `migrations` 10/10.
- typecheck exit 0; eslint and prettier clean on touched files; unit `fixed-asset-depreciation` 8/8, `fixed-asset-review` 6/6, `expected-red-live-target` 13/13 (CLASSIFIED 1410 -> 1414); `regen-shared --check` current; schema snapshot regenerated (only the two functions and two helpers moved); fresh-tenant replay snapshot unchanged.
- NOT verified: full CI (no workflow dispatched); Playwright; the screen path of the reversal Task (engine and journal tested; the gateway passes the SQL message through).

## Test it yourself
1. Sandbox PostgreSQL recipe from the brief, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/intercompany-reversal-asset.test.ts` — 7 passing.
2. In the app as the owner: post an intercompany step whose partner account is an equipment (fixed asset) account; put that partner line in service as an asset; Reverse the step: refused, "Withdraw or dispose of that asset first". Dispose of the asset, Reverse again: it posts.
3. Reverse a step first, then try to put its partner line in service: refused ("No such line ...").

## Filed
- The fixed-asset Task's sentence for `costLineRefused` ("No such line") does not say "the entry was reversed"; a plainer word is a UI follow-up.
- `test/unit/fixed-asset-depreciation.test.ts` on this base only censuses Void/Mirror codes; POSTING-RULES-2 widens it (see Joining).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INTERCOMPANY-REVERSAL-ASSET-1","base":"21f7f094748a7275701a757a0b00bd3758e2d094","head":"427ee23cd93dcee33f89de440778fd986e4a69f4","changedPaths":["db/migrations/0207_intercompany_reversal_asset.sql","db/schema.snapshot.json","test/architecture/expected-red-live-target.test.ts","test/evidence/INTERCOMPANY-REVERSAL-ASSET-1.expected-red.json","test/evidence/fixed-assets-1.expected-red.json","test/postgres/intercompany-reversal-asset.test.ts"],"symbols":[]}
```
