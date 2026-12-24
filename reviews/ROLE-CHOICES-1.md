Verdict: ACCEPT
49c711f5baa937d6199627d26b505f346ade5145

# ROLE-CHOICES-1, round 2 (read only, nothing run)

Read: the whole diff 191bad1aa..49c711f5b, against base 28e63b0b0. B1, B2 and B3 are repaired. I found no wider access, no crossed company and no lost guard. Two small repairs (R1, R2) must be in before the batch: R1 turns an architecture gate red by itself, so it cannot pass unseen.
Said openly: R1 makes one line of the record untrue ("Architecture ... the rest is green"). I do not hold the verdict for it, because the gate stops the batch until it is right.

## Round 2

### The blocking points of round 1
- **B1, signed paper: done.** `0294:810` (`document_sources_held`) asks the read of every source of the paper, by the design it was made with. It is asked by the bundle (`0294:840`) and by the Signatures lines (`0294:879`; earlier signatures on another paper `0294:860`). The answer by ID is "not found" (`document-attachments.ts:432`). A scripted compare of both functions with their last texts (0130, 0232) shows only these additions. The owner keeps old papers after a design change; tested in `contract-signatures`.
- **B2, the untrue PDF sentence: done.** `role-choice-words.ts:155` and `:157` say that a PDF made here cannot be made or opened by a role yet. The refusal is in words (`document-company-brand.ts:22`). Making PDFs is NOT opened; the record puts the question to the owner. This fits the ruling.
- **B3, the company's own link: done.** A closed list of the platform's own links (`role-choices.ts:166`). An own link is refused in list columns, sort, scope and from the other end (`semantic-query-gateway.ts:2937`), cut from the record (`:3022`), left out of the page (`:2463`, `:2973`), not followed by a report (`linkShown`), and named in the form and the approver's text. New file `role-choices-links`.

### The smaller points
1. List tick and stock buttons: done in words. 2. `staff_role_waiting` failing, and "and more people": done. 3. Notes for companies that never ticked: done, nothing is shown while closed. 4. "Give the role again": done in the sentence. 5. Words on report lists: done. 6. The exact refusal, with a location: done. 7. The three controls: done, and two more. 8. Placeholders: filled; the head of the record still says "building (work in progress)".

### New points, to do before the batch
- **R1. Two older controls prove nothing now, and a gate must be red.** Round 2 restates `signature_record_lines` in 0294, but `sign-slot-wrong-signer` (`SIGN-SLOT-CUSTOMIZE-S3.expected-red.json`) and `sign-slot-issuer-authority` (`SIGN-SLOT-CUSTOMIZE-S2.expected-red.json`) still change the text in `0232_signed_move_guard.sql`, which is replaced later.
  - Example: somebody drops the match between the signer and the contact of the record (Jane was replaced by Bob; Jane's invitation still reads as live). The control that should show this changes dead text and stays green.
  - `test/architecture/expected-red-live-target.test.ts` ("mutates the live definition") must refuse exactly this. The record's line about Architecture was written at 23:05 (328554b5c), before the functions were restated at 23:29 (f5fe7a65b), so it does not hold for this commit.
  - Repair: point both `file` entries at this packet's migration (each original stands there exactly once), run both controls and that gate, and correct "39 re-pointed" to 41. The guards themselves are intact.
- **R2. "Who signed it is not shown" is not true in one case.** The section "Customer access" of the same page shows the events of a customer link, also `sign`, with the time and the name of the contact (`0130:927`, `0116:445`, `component-registry.ts:998`).
  - Example: company A keeps its own type "Site contacts", owned by the company. Tom reads Jobs and Site contacts and has the tick "Opens files". On job J-1 he reads "sign, 10:02, Jane Doe". With the shared contacts of the platform he reads the time and a number, no name.
  - Not blocking: Tom may already read Jane and may read the job, and no paper, price or file name is told. But an approver signs the sentence.
  - Repair, smallest: end the sentence with "and who signed it is shown only where this role may read that contact". The comment at `0294:843` ("or when") is not true either: the time stays visible as an event.

### New faults looked for, none found
- **Files and papers:** the ordinary list and download still ask 0060's question. The file names in the link commands ask the right to send links and 0060's question.
- **Lists, export, assistant, workflow:** they pass the same query gateway; I found no way round the cut. Searching children and filtering from the other end stop at an own link too.
- **Cost and report figures:** the round changes nothing there.
- **A tick in another company:** the grants are the same as in round 1; the new question uses the company of the record.
- **Roles without ticks:** `staff_choice_grants` and `staff_role_catalog` are untouched in this round, so no version changes. Such roles hold no file right, so the stricter signature question takes nothing from them.
- **Older tests:** none is weaker. `refused` became stricter; the journey helper follows the wanted change (no note before a try).
- **New controls:** each of the five originals stands exactly once, and each takes out what it names. The record says "16 of 16 run red" and does not say that these five were run.

## For the join
- **BATCH-270, after BATCH-269.** Migrations from **0297** (269 holds 0294 to 0296). The record still says 0302: correct it.
- **`staff_part_waits`:** take the text of **0295** (it adds spread costs and a customer link open for more than 24 hours) and add only the row `roleChoices`. The text in this packet is 0293's and would reopen both.
- **`ROLE_CHOICES_OPERATION_READER`:** the next free number **after 222**, not 219.
- **From the review of READ-SCOPE-1:** `rolesIn(result.rows)` becomes `rolesIn(granted)`, also for the AI employee and scheduled work. Otherwise a role with only a tick counts as one that reads the type and may lift another role's restriction. Test: a tick in one role, a hidden field on Customers in another, two companies.
- **READ-SCOPE-1, query gateway:** `hidden` is the union with `notShownFields` and `linksNotShown`; `linkShown` stands after its refusal of reports over own records. Test: a person with own records only and "Opens files" gets no list, file or signed bundle of a colleague's job by its address.
- **LOOKUP-KEEP-1:** keep its totals in `answeredFields`. A starting value read by a person with the tick only gives shown fields only, never a cost; test it.
- **`staff-review-kinds.ts`:** keep both sides: `roleChoices` in `partsHeld`, and 269's two clauses in `onNoForm`. A tick is no `onNoForm` part.
- **`staff_member_closed_part`:** no row needed (a role is never a member of a set); keep the text of CREDIT-LIMIT-2.
- Compare all THIRTEEN restated functions with the then-last text; the two of the signatures are new here. BATCH-269 restates only `staff_part_waits` of them.
- Renumbering moves the file in every re-pointed control (R1's two too), the snapshot, the part pairs and the pins. Shards from 356 on: pack again.

## Not verified
Nothing was run: no test, control, gate, database or browser. R1's red gate and R2's name are read from the code, not reproduced. The 39 (41) re-pointed controls and the five new ones have no run that the record names. I did not read the packing of the shards.

## Round 1, for the record
Verdict REVISE on 191bad1aa. B1: a signed paper and its signer were given to a role with "Opens files" that may not read its lines. B2: the tick promised a PDF that no staff role can make. B3: a link the company added to a shared list was shown. The full text is in the history of this branch. What it checked and found good still holds: stock without cost, shared lists, who may tick and give, the owner's seat, and the eleven functions restated then, with no clause lost.
