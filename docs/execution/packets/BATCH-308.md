# BATCH-308 — "Fill lines" says before the yes what a line lacks, and the check of a company's set-up, shut

Status: IN PROGRESS (open; takes each accepted piece as it comes)
CI tier: pull request
Branch `packet/BATCH-308`, on batch 307 with its cures at ae43b450cd. Integrator: no new feature. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The check reads what blocks declare and names no trade, record type or field; "Fill lines" is a block that every company can use. The join adds no page, block, button, table or right.

## For the owner: everything new
**No table, login, function of the database, right, tick of a clock or night job, and no migration.**
**Live from the first day:** the page "Fill lines" says before the yes what is missing, in which records, and for how many lines. Before, it said nothing, let you say yes, and refused then. What cannot be told beforehand it says too: "is looked up when the lines are added".
**Stays shut:** the check of a company's set-up. Nothing of the product calls it; no page or company meets it yet (that is the piece GATE).

## The pieces, each a merge commit of its own
| Piece | Accepted | Migration | Reader |
|---|---|---|---|
| CHECK-JOIN-1, part 1 `168ea66a84` (SETUP-CHECK-1, SAY-1, KIND-1, CHECK-MACHINE-1) | `read-CHECK-JOIN-1` | none | none |
| EARLY-CHECK-BUILDS-1 `90e0e4ba2a`, how the team tests, nothing of the product | `read-EARLY-CHECK-BUILDS-1-1` at 9ad82cbef9; after it two pins and preflight's own build, as it asked | none | none |

**Waiting for a commit that is accepted and stands on 307:** STANDING-YES-1 slice 3 (0512 to 0514 are kept for it), BILL-TWICE-1, RULE-ACCOUNT-1, ROLE-OUTLIVES-1. The next free migration is 0515.

## The join
- CHECK-JOIN-1 met conflicts in three derived lists alone (`ci.yml`, `package.json`, `reachability-producers.ts`): 307's side, written anew by `regen-shared`; `setup-check` moved to shard 650. Neither 305, 306 nor 307 touched its three files of the product.

## Checked in the lane
On this machine, 0 failed unless said:
- Both type checks at 76e12660a1. `regen-shared --check`, the packing of the shards, 10,406 controls that find their text once, eslint and prettier on the 90 files that came.
- Unit and architecture: `config-statements` 4, `config-check` 41, `config-closed` 43, `setup-check` 47, `refusal-words` 4.
- PostgreSQL: `link-start-fill` 1, `parts-by-section-button` 10, `setup-check` 5.
- The build at 6879e020ba, with the limit of memory that Node has on GitHub's machine (4,144 MB): green, 3.93 GB used (307: 3.71 GB).
- The type check of the database tests uses 6.18 GB (307: 6.07 GB); its limit is 8.39 GB now, by EARLY-CHECK-BUILDS-1.
- **Red, and it has to be cured before READY:** `new-document-names`, by CHECK-JOIN-1 (`tax_code` twice, `location_status` once); asked of its lane.
