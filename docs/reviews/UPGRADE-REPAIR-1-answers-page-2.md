# Second read of the answers to upgrade clashes, the page, at a529997bc4, by the same reader

ACCEPT WITH MUSTS - read: a529997bc4 (against 5d39788abe), part P1 to P4. One must.

I only read. No test run, no browser.
Short names: page = apps/web/src/customize-upgrade-answers.ts; service = packages/postgres-provider/src/customization-service.ts.

## MUST

**M1. Where answers still do not fit, the page never says which question, and shows a technical sentence.** This breaks ruling P4 ("No technical sentence on the page").

The new sentence in `problemOf` (page:462-488) needs `outcome.report.findings`, and the service never sends a report for given answers:
- service:2571, `if (given && result.status !== 'drafted') return result;`, returns first. That result carries `replayDiagnostics` and `message`, no `report`.
- The new `return given ? diagnostic : …` (service:2655) can therefore never be reached with `given`.
- So page:473 always returns `outcome.message`. For a refused replay that is `UPGRADE_CODES_V1[code]` (packages/customization/src/sandbox-chain.ts:76).

Example: our version brings a field "Crate count", and the company has one too.
1. Somebody ticks "Change it to fit" and leaves the name as it stands, or types "Trays", which our version also has.
2. They press and read: "A first-party field occupies the proposed tenant field ID or name."
3. With 13 questions, nothing says which one. They press again and read the same.

Why the tests are green: `upgrade-answers-page.test.ts:336-355` hands the page a made-up result with a `report`. No PostgreSQL test looks at the sentence after a replay that does not fit.

A second fault shows once the report does arrive. `problemOf` calls `stopOf(code, '')` for every code (page:480). An empty name always gives "Something that it stands on is not there any more in the new version, or is another thing." (page:147-149). For a taken name that is untrue.

Smallest cure, three parts:
- **Service:** at 2571, where `result.replayDiagnostics` exists, add the disclosed report (`discloseUpgradeReport`) to what is returned. Do not simply delete the line. Refusals without findings have good sentences of their own, such as "Only a person in the owner seat may answer that" (service:2890-2895). They would become `WHOLE_PACKAGE_FAILURE` and be lost.
- **Page:** at 480, a sentence of its own for `FIELD_COLLISION` and `ID_COLLISION`, such as "This name is taken in the new version too. Choose another one."
- **Test:** one press with the real service and a second name that is also taken. It reads the page: the title is there, the technical sentence is not.

## SHOULD

- **S1. A change "with another part in its place" stands ticked although a protection can go.**
  - The page itself says "the same is lost as when you leave it out" (page:261-262).
  - "Answer again" still ticks it (page:545), and so does the assistant (page:666-670 holds back only `leaveOut`).
  - The service asks for the read words only for `leaveOut` (service:2271-2282).
  - This is close to the ruling "What `decides` stays open in such a form". I do not call it a must, because the page says it at that question and somebody approves the whole.
  - Cure: where `leaveOut.decides` and a part is chosen, fill in the part and do not tick; tell it as for leaving out.
- **S2. The new option test misses three ways an option can come in** (`taken-off-options.test.ts`). It compares names only.
  - A new edit kind of a page stays green if it uses names that are already placed. `kind` is in ITSELF (line 23). `sameName` would have been caught only through its field `asked`.
  - A new value of a choice, or a name already listed for that kind or in ITSELF or CONDITION, stays green.
  - A new guard falls silently to "check" alone, because `GUARDS` is `Record<string, …>` with `?? []` (`taken-off.ts:67` and 135) and `guardMove` is skipped (test:226-231).
  - Cure: count nested `kind` values as options ("kind:sameName"), and type `GUARDS` over every `requires.kind`.
- **S3. Two guards tell "check" and not money.** `bankMatched` (its link is "to what books the money", `move-condition.ts:214-219`) and `noOther` (no second bill that says the same). The person is still asked to read and tick, so this is too little, not a wrong "nothing". Cure: two entries in `GUARDS`.
- **S4. A tick stays although more goes with it than was read.** `carriedOver` compares place and `said` only (page:493-494), and `said` is absent where nothing decides.
  - Example: a company change goes live while the form is open, and now a list goes along too. The tick on "Leave it out" stays, and the next press sends the longer list.
  - Cure: compare `with` as well.
- **S5. The second of two people reads an untrue reason.** Once the first person's version stands ready, `upgradeQuestions` is null and the page never calls `answerUpgrade` (page:427-433). They read "the application changed since this page was opened" (page:445). The good sentence, "Somebody else answered this in the meantime…" (service:2250-2261), is never reached from the page. It was so before this commit. Cure: call the service there too, or use its sentence.
- **S6. Small: one edit of a page is judged by all edits of its change.** `heldBy(one, changes[index])` (`upgrade-asks.ts:410`) with `edits.some(sameName)` (`taken-off.ts:103-106`) also counts another edit, and a `sameName` with `asked: false`. It errs on the strict side: a loss is named that does not happen.

## YOUR FIVE POINTS

1. **Can a tick answer another question?** No, not in the code.
   - After a failed press, ticks, words and parts go only to the question with the same place and the same `said` (page:492-517). The test uses two different lists.
   - From a second window, each tick travels with its own place, findings and `said`; source and base are checked under the lock (service:2517-2539).
   - On reload, the page is sent with `cache-control: no-store` (`app-server.ts:672`). Names still go by number and the form has no `autocomplete="off"`. I did not try whether a browser keeps ticks; adding that attribute is cheap.
2. **Is untouched text written back changed?** No. A word equal to the one before, apart from line ends, is skipped (`change-to-fit.ts:188-193`). Text with a line break or over 120 characters gets a textarea (page:198-201). A text somebody did change is trimmed and gets one sort of line end.
3. **Is every protecting option named?** All those in the ruling are: `fileOnce`, `sameName`, the six guards, stages that move stock, `declareClockAsks`, `byLine`, `show: false`, `madePlan`, `expectedNeed`. S3 is what I found beyond them. The new test does not catch every later option (S2).
4. **"Change it to fit".** Offered only where every finding is a taken name or ID, one of the whole package, or has another part to choose (service:2006-2011), as ruled. For the whole package other words may still not help; the ruling allows that. I found no place where this commit took away a way that worked.
5. **Options placed as saying nothing.** I found none the owner should have been told of. Looked at more closely:
   - `declareBudget` `must`/`same`: its import page goes with the budget.
   - `addUploadCategory` `visibility`.
   - `saveListView` `viewer`, `off`, `fileLayout`, `fileDates`.
   - Buttons, reports and measures, record copies: a table that is not in `SHOWS` decides by itself where a row differs or comes back.
   - `declareFirstPage` `roles`: a page of the company's own with other roles now decides.

## ALSO SEEN AS CURED

- `running` is gone.
- The assistant button says what is sent to the AI provider.
- Words and parts of a proposal are taken only with "change".
- "Another part in its place" is shown on PostgreSQL with a field and with a link to another record type, with the step back (`upgrade-answers-instead.test.ts`).
- **The record** says "no code, ID or JSON" and "one sentence for each reason". After a refused press that is not true until M1 is cured.

## NOT CHECKED

- Whether the tests pass, and how long they take.
- A browser, a screen reader, a real AI model.
- The engine points E1 to E4 and the migrations (the other reader's).
- The options of kinds that always hold something, beyond the guards and the stages.
- Whether each expected-red text stands exactly once. By its file list, no control touches the page or `taken-off.ts`.
