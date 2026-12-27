Verdict: ACCEPT
18a339d9e9a0297331e3ae11e1e7245e7f3fc2fc

Read in full at 6b6037ead, and the one commit after it (18a339d9e: only where the title field of a linked record is looked up; no read, right or company check changed). Read only; no test was run by the reviewer. `@@GATES@@` is still a placeholder; no code the record names is missing.
No blocking point.

## What was traced
- **Does a refusal tell more than the person may know?** No value of a refusal is shown but the last closed day. "Not there" and "not yours" (record not found, another company, no right) share one sentence on purpose. A value used twice was said before already. A sentence such as "that invoice belongs to another company" can only be met by sending a record's own long random number, which nobody can guess.
- **The page of a list that is not theirs** names the list the address asked for, the same words whether the record is there or not. It is said only for a company on the person's own list of companies; any other keeps "Company access required".
- **An archive** names records only from an ordinary read by the same person: rights, own records only, hidden fields and company all hold. A kind they may not read is only "something that you may not see". The database check is the same single question; it now answers with every link instead of the first.
- **A hand-over taken back** names linked work only where that read is allowed.
- **Did a refusal become a pass?** No rule, right or posting changed. The one change of behaviour: a Task whose first step the database refused by name closes its journal. That happens only for a raised refusal that undoes its transaction, never for a timeout, a lock or a lost connection, not on a resumed Task, not for bookings, and only after the database says that there is no receipt under its key. A step with a receipt keeps its box, so nothing can be posted twice by this.
- **The menu** leaves a list out only when its read is refused in every active company of the person. Names only, a tick, own records only, one company of two, more than ten companies, or a question that fails: the list stays. The names page and the menu ask the same function, and no shared list of the shipped application is made of figures. Reports, launchers, open accounts and imports are not touched.
- **Access written down:** a list opened by address is still written down as denied, where it was. The new questions of the menu and of the archive write nothing (one exception under Filed).

## Tests owed (no round)
1. The menu of a person who has a list only by names, only by a tick, only their own records, or in one company of two: the list stays. Today only the closed case is tested.
2. A Task whose first step left a receipt and is then refused by name keeps its box on the record.

## Join notes
- **Every piece that brings a code adds its sentence** in `refusal-words.ts`; the architecture test names what is missing. Seen so far: `MODULE_LINK_SET_DOOR`, `_MOVED`, `_RESTS` (278, LINK-SET-LATER-S3), `MODULE_LINK_SET_PLACE_LOST` (278, LOST-SAYS-1), `booking.momentOrder`, `booking.collectedAlready` (279, RENT-STOPS-1), `openItemPost.lineAccountGoods` (BILL-ACCOUNT-1), `import.kept` (IMPORT-FILE-1). Two of them have words in `refusal-sentences.ts` already; those speak first.
- **278, LOST-SAYS-1 and 279, RENT-STOPS-1** both change `step-actions.ts` and `surface-composition.ts`. Keep LOST-SAYS-1's words before `listed`, and the order: a rule's own sentence, then the engine's, then this list. A code must not be marked as certain ("nothing was written") when its step runs in more than one transaction.
- **279, RENT-STOPS-1:** a collection is taken back in the same review (`booking-correction-review.ts`); keep both lines, and let `linkedMovesThatStay` run for it too if a linked step can collect.
- **280, ONE-SHOP-ROLE-1:** a list a one-shop role may open must stay in the menu; if its right is asked with the shop, `closedLists` must ask the same way. ROLE-PDF-1: composition only.
- **281, ROLE-LINE-1:** its sentence stands in `plainRefusalSentence`, so it is asked first; keep it there.
- **281, ROLE-SHARED-1:** its role gets the company page and the contact form. `resolveWorkspaceEntry` and the menu must not call these closed: ask its door, not only the read.
- **281, IMPORT-FILE-1:** the import link stands on the list page; nothing to do.
- **281, the four TASKS branches:** tests that wait for "Company access required" or click a closed list in the menu follow the new words.

## Filed
- `closedLists` (linked-records.ts): `companies ??= await openCompanies(...)` asks again for every list when the answer is null. For a person who may not read the list of companies, each page then writes some thirty lines "denied" that nobody tried. Cure: ask once (`companies === undefined`), and ask `previewEligibility` first. Cheap, and worth doing before the join, because it blurs the access log.
- The menu asks up to ten companies for some forty lists one after another on every page; measure a page at five companies.
- An archive held up only by a record in a company the person cannot read says "still used by: Customer invoices" without a name and without "something that you may not see". The kind was told before as well.
- When a first step is refused by name although a receipt exists, the page leaves out the cautious words; the box on the record stays and is right.
- A form opened without a company in its address now says "You may not open ..." where it went on before and was refused at saving.
- "Something here changed after you opened it" also stands for a request key that was used twice; opening the record again is still the right advice.
