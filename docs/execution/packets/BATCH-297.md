# BATCH-297 — the public site, the door for a company's own apps, and "Try it": joined, all closed

Status: BUILT
CI tier: pull request
Branch `packet/BATCH-297` from `packet/BATCH-294` at 0a51e8a756. Integrator lane: no new feature. Critical: outside access, new logins, permissions, company separation, migrations. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** "Show outside" with one more choice, the role block with ticks for an app, ordinary lists and buttons, and one more part of a company's own page (each piece's record). The join adds no block, page or button.

**Nothing of it starts by itself.** No login has a password, no installation, workflow, compose file or image names a login or a setting, no web address, door, key or app stands in a fresh installation, no kind is opened. Held by `batch-297-closed` and by the pieces' own tests.

## For the owner: what each piece means
| Piece, taken at | Migration here | In plain words |
|---|---|---|
| OUTSIDE-1-C5 `3888002e24` (with A8, C1, C3) | 0434, 0435, 0436 | A public site of your company, with search, order, "more" and a guest's basket. |
| DOOR-1 `4b249caa46` | 0437 | An app of yours reads lists you ticked and signed, makes drafts you allowed, and asks a person for the rest. |
| OUTSIDE-1-B1 `11e59466a6` | 0438 | On a page of your own, staff ask "is it free?" and read one of your three sentences. |

**New logins, each without a password.** `north_star_door` (5 connections, two functions, no table): the part that will face the internet. `north_star_program` (10): the part that answers apps. `north_star_guest` (4, four functions, no table): keeps baskets.
**New rights of each login, checked against the database picture, 0a51e8a756 beside this:**
| Login | May now | In plain words |
|---|---|---|
| door | `connection_call_open`, `connection_call_refused` | A right key gives one pass for one call; refused calls are counted. |
| program | `connection_pass_take`, `connection_call_principal`, `connection_call_close`; `program_scope`, `program_type`, `program_signed_now`, `program_fields_signed`, `read_tenant_release_artifacts`, `trusted_tenant_id`, `trusted_environment_id`, `trust_json_contains_exposed_classified_value`, two that compare words | It learns whose call it is and what was signed, and reads the design of that customer alone. |
| program | `program_act_` `open`, `write`, `close`, `stand`, `number`, `days`, `answer`; `program_ask_open`, `program_asks`, `program_ask_withdraw` | One draft for one call, as the owner signed it; a question to a person, and how it stands. |
| program | reads 16 platform tables and the record tables, each held to its live call; writes one, its trail row | Only the lists you ticked, of that app's company. |
| program | **`pg_advisory_xact_lock(bigint)`, given by the join** | The same key counts once. See below. |
| guest | `guest_begin`, `guest_keep`, `guest_kept`, `guest_empty` | Begins, changes, shows and empties a basket. |
| visitor | `outside_site`, `outside_page`; `outside_records` in a new form | The pages of an open door at one web address. |
| pages | `connection_key_put`, `_end`, `_end_all`, `connection_calls_list`, `program_app_put`, `program_app_role_put`, `program_ask_rows`, `program_asked_for`, and eleven that read for the lists of apps | The owner connects an app, gives and ends its key, and reads what it did and asks. `connection_set_service_principal` is gone. |
| table builder, clean-up worker | `program_reads_table`; `outside_guests_empty` | New tables get the same rule; baskets end after 30 days. |

**New tables, no login may touch them:** `outside_sites`, `outside_guests`, `outside_begun`; `connection_keys`, `_calls`, `_refusals`, `_programs`, `_program_rights`, `_acts`, `_act_days`. **New ticks on a role:** "Is for an app", "does by itself", "reads lists that all companies share". **New clock:** the clean-up of baskets, once a minute in the staff worker, where one runs.
**What stays closed:** all three. The words are `outsideDoor` and `outsideBasket` (the installer's), `roleForApps`, and `asks` of a page of your own, which no name opens.

## The join, by meaning
- **PostgreSQL's named locks.** The base took them from everybody; the piece had them from everybody. Without one no app could make a draft. It has the one kind it needs, by name and in `lock-rights.txt`: less than when the piece was read. The owner's sentence stands: taken over, it could hold up the pages until it is stopped.
- **A question to a person** has one CHECK with three kinds: a workflow, an AI run, an app; nothing of one may stand beside another. The list says who asks, by name.
- **One guard for the yes to a connection:** the owner, for every kind. It is what the bank connections (0433) asked, so their copy beside it is gone; the terms of both are wrapped one around the other.
- **`stock_cost_owner`** came beside the piece and asked only for an AI employee; it asks for a person now.
- **What an app does alone** (`app-alone.ts`), beside what is new in the base: both sides of a limit on what others take are a person's, and so is a record that takes from one; a clock that goes over records counts as set off by them; a type that remembers earlier choices is made by a person; `fills` names only what a rule writes on that record (the should of the last read); a page of the company's own and a number in the menu only show. A design with `outsideViews`, `recordCopies`, `newBeside` or `partnerCodes` over a type makes the app ask: the safe side, to be ruled on later.
- **The words of a choice** stand in `form-words.ts`; `value-words.ts` asks them. `room` and `site` stand in `SERVICES_ALONE`; `isDatabaseSetting` in `database-settings.ts`.
- **What is asked of a person** has one shape (`asked-shape.ts`) with all that 294 had added at its old place. A question on a page takes no password, file or ticks. **The panel at the side asks no question**, refused in words. A form that asks nothing sends no empty list (the should of B1).
- **Two pieces had the engine `northstar.outside`:** the list of doors is `northstar.outsidepages` now. Nobody has stored it.

### Functions that two pieces state in full
| Function | Text here |
|---|---|
| `staff_member_closed_part` | 0432's, all rows, and B1's one. Compared line by line with the base: nothing gone, one new. |
| `staff_part_waits` | 0432's, with the lines of DOOR-1 and B1 put in where their place stands once. Nothing gone, two new. |
| `connection_staff_authority`, `connection_staff_terms` | as above. |

`outside_site`, `outside_sessions_end`, `outside_decision_words`, `outside_read` are the site's own last texts; nobody else states them.

- **Proofs on built-in orders.** The base ships none, so two steps of DOOR-1 stand on an order made in Customize (`loom-orders.ts`: number, stage, lines, price from the price lists). Two tests of the piece said older things and were cured: `role-choices` (red at 4b249caa46 already) and the list of doors.
- **By the scripts:** readers 317 and 314, suites 892 to 903, lists, matrices, pins, the picture made anew. The assistant's first call: 16,369 bytes before and after, the limit is 16,384: **15 are left.**

## Checked in the lane (no GitHub run was started)
- **PostgreSQL, 30 files, all green at the end** (five more than the 25 of the rules: each wall of the three pieces, and the files the merge itself changed): the site and its preview (`outside-parts`, `-visitor`, `-guest`, `-site`, `-preview`, `-lines-preview`, `-more-preview`, `-door`), the door (`program-door`, `-apps`, `program-app-acts`, `-ask`, `-do`, `-fields`, `-rights`, `-told`), "Try it" (`try-it`, `-clicks`, `-count`), `own-pages`, `own-pages-speed`, `record-parts-budget`, `side-page-clicks`, `staff-open-kinds`, `role-choices-role`, `standing-authority`, `person-ask`, `workflow-proposals`, `module-storage-older-tables`, `batch-297-closed`. The seven of the site but `-door` ran after merge 1, the door's own walls after merge 2.
- **Red here first, then cured in the join:** `outside-door` (its list of rights did not know the functions of 0433, which begin with the same word); `standing-authority` (`program_ask_rows` is a new "is this a person" question: a robot gets no row); `program-app-do` and `-ask` (the orders are made in Customize now); the contract of the gateway (one word in a comment); a unit test that would have started a database.
- **Controls red and restored:** the six of this join, `outside-b1-closed-kind`, `outside-b1-closed-set` (their file moved).
- **Green:** build with its declarations, both type projects, eslint, prettier, `regen-shared --check`, `check-expected-red.sh` (9310), new document names, shipped release, demo, lineage, boundaries, language coverage, tenant inventory, and the unit and architecture files of what moved.
- **Preflight:** its red types step ran out of memory and is green alone; its red `expected-red` and contract steps are green since the commit and the cure. Two cases of `test-lock-observability` stay red here because this machine is root, and a file nobody may write can be written (`the matrix refuses …`, `the wrapper refuses …`).
- **Red in the base already:** two cases of `surface-runtime-contract`. BATCH-294 cured them at 1074e58af8, after 0a51e8a756; it lands first.
- **Not run here, one line as asked:** the whole PostgreSQL, unit, agent, browser and architecture suites, and the controls whose lines did not move. The full run answers them.

## Test it yourself
1. Local demo, Customize, "A page of your own": under "Question 1" choose "Is it free", write three sentences, place it, activate. Ask for a thing that is booked and one that is not.
2. "Show outside", tick "People may keep these in a basket", open the preview: it shows where the button stands.

## Next
**For the reader, one thing to rule on:** a person who says yes to a line reads the name of its order as its list gives it. For a type made in Customize that is its first text, which the app itself may have written, and not its number. Two orders with the same text look alike there. The built-in order that DOOR-1 was read with showed its number.

One read of the join. For the short look: the CHECK `workflow_proposals_asker_check`, the GRANT of the lock in 0437, `gateIds` and `aloneActs`, `applyOwnPage`. BATCH-295 and 296 land first and take numbers from 0434 and readers from 314 too: a note says when to number anew. After A5 (296) `staff_member_closed_part` is to be stated again from its last text.
