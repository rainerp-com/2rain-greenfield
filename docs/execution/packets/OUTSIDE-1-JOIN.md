# OUTSIDE-1-JOIN — the outside pages, the door, the visitor, the price of time and the company's own pages, joined

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-JOIN` from `packet/PAGES-1` 0f71c9a626. Critical: money, outside access, company separation. **Everything for outsiders stays closed:**
no password, process, page or address, and the installer's word `outsideDoor` is stored for no company, also not in a seed or the demo.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** The join adds no block, page or engine. The pages are the blocks of PAGES-1 and OUTSIDE-1; the proofs are on made-up types.

## Heads in it (merged as merges, in this order)
batch 286 `8362754479`, again `5402467863` and as built `95b47e2644` · PAGES-1 as built `c563d73d57` · OUTSIDE-1-VISITOR (the door in it) `9ad58de98c` · the visitor as built `9ac35638e0` ·
OUTSIDE-1-PRICE `f93ef867be` · COST-FOLLOW-1 `2728ffd23e` (asked for by the third FOR THE LANE note). Not in it: `packet/DATES-PRICE-1`, `packet/OUTSIDE-1-PICTURES`.

## Steps of OUTSIDE-1.md section 11
The outside page takes `outsidePartSchema`, `partsStandOnce`, `pagePartKey` and the form of `page-form.ts`; its own union, spelling, layouts and form are gone. Our limits stay (32, 16, 8, 4,000),
and so do `outsidePageProblem` and `outsidePartChoices`. **Proof:** `outside-page-stored.test.ts`: three kinds written by hand, with bytes and digests taken on 9ad58de98c, before the move.

## Conflicts that were more than two lists
| Place | How it was settled |
|---|---|
| `surface-runtime.ts`, start of a page (PAGES-1, 286) | The frame is asked first, then a scan, then the company's own page, then an address that starts a button. A list piece takes no scan and starts nothing. |
| `app-server.ts` `writeHtml` (PAGES-1, 286) | First what a frame changes, then the page script, so the script's text is not read as tags. |
| `billing-quote.ts` (PRICE, main) | One `askingTheRecordOnly`, main's. `start: planned?.start ?? booked.start` beside the worked-out `booked`; `calledOff` and `asOf` both stay. No path of a bill changed. |
| `builder.ts` | The control `texts` once, PAGES-1's, with `shown`. |
| `declare-first-page.ts`, `change-member.ts` | PAGES-1's words; ours were a shorter form of the old ones. |
| `outside-costs.ts` (COST-FOLLOW-1) | `writesOf` is gone; `fillsOf` and the copies ask `design-writes.ts`. Left out of the costs is only what goes into the billed amount; a copied mark-up stays followed. **Digests:** on the test designs one kind changes, the lines of a view, for the list knows that the engine fills their link and number. **Less is offered outside:** the unit cost of a receipt line and the unit price of a purchase line start from an item's cost on their forms, so "Show outside" offers them no more (two limits of OUTSIDE-1's record). |
| `outside-door` tests | Two made-up buttons had a shape no button can have (`target.copies`); they have the real one now, with the same claim. |
| `design-writes.test.ts` | 28 steps, 4 kinds and 4 sections of 286, PAGES-1 and OUTSIDE-1 are ruled on, each after reading what it writes. None copies a cost. |

## Where git merged alone, and what was found there
- **Cured, red first:** a scan on a page of the company's own went away from what was typed in the panel beside it (`scan-client.ts`; `own-pages-clicks`).
- **Cured:** an address with `surface` and `outside` put the preview of an outside page into a frame of ours; now never (`WHOLE_WINDOW_ONLY`; `outside-preview`).
- **Cured:** 286 puts its script on every page with a form, also on that preview, which holds none by design. Its three colours by hand are names of the token block.
- **Cured, read-only price:** a record billed by use, cancelled after its agreed start and never out, would have been priced as if it had been out; its bill asks nothing. Now 0.00
  and "It was cancelled." (`price-of-time-cancelled`, with a control). One line cancelled alone, as the design note asks, cannot exist: Customize and the compiler refuse it. The test takes a record with two lines.
- Read, nothing found: `customize-screen.ts`, `descriptor.ts`, `link-start.ts`, `item-costs.ts`, `billing-generate.ts`, `charge-so-far.ts`, `engine-source-list.ts` (`shownFigureValues` kept), `page-part-answers.ts` (`revision` kept),
  `arrears.ts`, `targets.ts`, `customization-service.ts`, both composition roots (every gateway line there), `engine-answers/` (both sides).
- **A holder with roles in two companies** (second note): rows, both counts and the holder's rights go by the door's company alone, and a type without a company by the tenant. New test in `outside-visitor`.

## Numbers
Migrations `0405_outside_door`, `0406_outside_visitor`, provisional. **Places that name one:** the two files; `test/evidence/OUTSIDE-1.expected-red.json` and `OUTSIDE-1-VISITOR.expected-red.json`; the records of the door, the visitor and this one.
`renumber-migrations.mjs --base <main>` changes all of them. Surface reader 300, above every other (294 is the next). Shards: ours 855 to 863; three files over a budget moved by `pack-postgres-shards.mjs` (708, 736, 864). CLASSIFIED 2,692, tables 384.
The schema picture and that of a fresh installation were made again: the same as what the merge gave. Lock rights: 286, PAGES-1, PRICE and COST-FOLLOW-1 bring no login and no lock that needs a line.

## FOR THE OWNER: every new login, role, function, right and job of the whole, checked against 0405 and 0406
PAGES-1, the price and COST-FOLLOW-1 bring none. Batch 286 has its own list and asks its own yes.
- **Login** `north_star_visitor`: no password, no table, no group; at most 6 connections and 64 MB of temporary files. No process uses it. It may run `outside_records` and `outside_record`.
- **Role** `north_star_outside_reader`: cannot sign in; owns the one function that reads (`outside_read`), with one right to read and one policy on each record table.
- **Role** `north_star_visitor_sessions`: cannot sign in; may end sessions of the visitor's login only, and holds that login's rights, which it needs for that. **Job** `outside_sessions_end`, every 5 seconds, run by `north_star_workflow_worker`.
- The staff login (`north_star_runtime`) may run `outside_door_prepare`, `outside_door_close`, `outside_door_shown`, `outside_door_counts`: an owner writes down what is to be signed, any owner closes, people see the state, an owner sees how many.
- The identity login may run `outside_door_offered`, `outside_door_holders`, `outside_door_counted`; the worker's verifier `outside_note_due`, `outside_note_write`.
- **No login may run** the inner functions these ones use (`north_star_internal.outside_*`: the word, the holder, the company, the plan, the terms of a yes, the reading and the counting), the guards on the tables, or `database_rights`.
- Run by the database alone: `outside_suspend_lapsed`, `outside_suspend_archived` close a door when its opener loses a right or its company is archived. Three new tables, which no login may read or write.
- **Passkey kind** `openOutside`, behind the installer's word `outsideDoor`, which is off everywhere.
- **Taken away from everybody:** PostgreSQL's lock functions (each login has only its own, `lock-rights.txt`), temporary tables, and functions that make large objects. No right of a person or a company's role changes.

## Tests (sandbox, Node 22.22.2, PostgreSQL 16)
- **PostgreSQL on `fdc7179731` (steps 1 to 4), 114 files, 1,077 cases green:** own-pages, first-page, price-of-time, charge-so-far, billing (rollback, possession, exchange, drafts, terms), several-units, cancelled charges,
  engine-figures, record-parts, application-grants, migrations, trust-substrate, storage and materializer, role-reads, and every file that takes advisory locks. Two were not green, see below.
- **On `9382b9993c` (with COST-FOLLOW-1):** outside-visitor 25, outside-door-clicks 1, outside-former-costs 4, added-line-costs 12, item-cost-hidden 16, job-gaps-276 6 and -rights 4, role-shown-prices 9, starting-values-agreed 7, -rights 2.
- **On `36e1caf12c` (the last program text):** outside-door 33, outside-preview 31, own-pages-clicks 20, own-pages-talk 3, one-compile-of-a-draft 1.
- **Unit without the pairs of blocks, on `b20d068bf4`:** 641 files, 6,850 cases green; what was red is cured (pin, packing, times, colours) or was ended for lack of memory, and is green on `36e1caf12c`.
- **Controls, red for their own reason and restored:** outside-door-steps-fill-a-field (moved to `design-writes.ts`), -former-cost, -rights-per-login, -right-in-this-company; outside-visitor-effective-rights, -lock-functions,
  -policy-of-the-reader, -company-in-the-condition; the new outside-price-cancelled-never-out. The other renumbered ones kept their lines and did not run again.
- **Quick checks on `36e1caf12c`:** both parts of the types, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`, shard packing, language coverage at 4,096 (6,514), the application and demo release checks. No job stands twice in `ci.yml`.
- **Architecture, 54 files:** 509 green, 8 red: two of a base (below), and for the orchestrator the six that need a real Docker or a user who is not root: three in `dependency-boundaries` ("matrix pre-lock guard" twice, "matrix refuses to start"),
  one in `repository-hygiene` ("matrix lock and legacy-process waits"), two in `test-lock-observability` ("cannot record its lease", "its own lease").

## Cures after the read of 8cb970bc5b (ACCEPT, `claude/review-OUTSIDE-1-JOIN-code`), each in a commit of its own
- `module-press-law`: the type `LeastAdded` stands in the shared model (`billing-cover.ts`); its text and the law are the same. 77 cases green.
- `own-pages`, "a list that finds the one exact record": an order, no time. The test read on to the end of the page, into the next list, where an earlier test makes two clients. It reads its own list now; the page was right. 20 green.
- `new-document-names`, `price_list`: `item-costs.ts` alone says which record types tell an agreed price; the door and `agreed-prices.ts` ask it under a name that is no type's. Nothing went on the check's list.
- **P1:** what goes into the amount of a bill is left out of the costs only where a customer pays it (`direction` receivable). A supplier's bill and a credit from one are followed. Red first, in `outside-view-customize`.
- **P2:** the band for staff above the preview holds the one script of our pages where it has a button, so the Enter of a hand scanner presses none; the page for outside holds none. Red first, in `outside-door` (unit) and `outside-door-clicks`.
- **P3:** two sentences in the list for the owner.
- `own-pages-talk` ran into its 15 seconds once with the machine overloaded; green alone and on 8cb970bc5b.

## Not checked
The pairs of blocks, the full combination run, the tests alone that follow on batch 286, the demo by eye. A cancelled line of a pool still reads "Nothing is booked on it yet": no amount, but not the reason.
