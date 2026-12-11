# BOM-1 — "Fill lines from a linked record": a Customize member that copies a linked record's lines × a quantity

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48755472356
Base `origin/packet/TRAIN-3` `5ea65f0fd`. Design: `docs/design-notes/BOM-PLANNING.md` §3 and the design read (amendments 1-5, H7, H9)
on `origin/packet/BOM-PLANNING-DESIGN` `eaeeffec`. No migration, no rung, no SQL, no Critical path. Stops: none.

## Claims
1. `declareLineFill` (`packages/customization/src/line-fill.ts`, `apply/line-fill.ts`) writes exactly one X29 `lineFills` entry
   (one level, empty target, half-up): a member-built fill normalizes to the same bytes as the same fill written by hand (amendment 4).
2. Apply refuses in a sentence (`CUSTOMIZE_LINE_FILL_INVALID`): first-party or shared target or source, a line table, a link that
   is not a header link to another tenant type, wrong lines tables, a multiplied line number, a binder-protected or measured field, non-number quantity or batch, differing units, a copied pair of another
   kind or a multiplied non-number, one target field twice, states outside the lifecycle, a second fill on one link, a forged ID.
3. The fill ID (`<record>_fill_<link>`) is recorded once before saving; an authored `ids` is refused at the service; replay
   classifies a retired record type, or the type its link names, as `RETIRED_TARGET`.
4. The press copies the source's live lines as they are at the press (an archived source line is never filled).
5. A repeat press never doubles lines: the same key replays the receipt; a fresh preview or press refuses `lineFill.targetNotEmpty`.
6. Snapshot (I1): editing a source line or the batch, adding and archiving lines, archiving every source line, leaves every byte of
   the filled rows unchanged; archiving the linked source header is refused while the target links it.
7. All or nothing (I10): a fill whose third line breaks a per-record unique code leaves no line, claim or revision behind.
8. Offers pair fields by label and links by their own name (one match only), offer the line number copy-only and no field
   the binder refuses (`lineFillGuardedFields`, shared with it). Preview sentences (`render.ts`), Customize offers (`targets.ts`), a screen form (`customize-screen.ts`) and a choice drafter kind
   (`ai-draft-kinds.ts`, converted in `ai-draft.ts` only over a listed offer) reach the member; the audit row and eval exception say so.

## Decisions
- No `label`, `mode`, `round`, `depth` keys: each needs a binding key and a reader floor; they ride BOM-2/BOM-4 (button text stays X29's).
- One fill per link (the ID derives from the link); a second fill on the same link is refused, not suffixed.
- Snapshot after the press is structural (no code path writes a filled line from its source); its red is the press-time read.
- Drafter is a choice over listed offers (rule 10), so `CUSTOMIZE_LINE_FILL_INVALID` is repairable; eval case owed by BOM-7b (dated).
- mfg-discovery C05/C06 are not on this base (amendment 2): the orchestrator flips them when MFG-AUDIT-1 lands.
- Compile cost (amendment 3): apply is one pass over fields and pairs, no normalize; compile adds only X29's existing bind
  (member test compiles in about 1 s); rental-customize-discovery 52/52 green under the unchanged 90 s sandbox limit (file 91 s wall).

## Slices
1. Member, apply, ID, replay, preview, drafter — `test/unit/line-fill-member.test.ts`.
2. Screen form and PostgreSQL controls — `test/postgres/line-fill-member.test.ts` (postgres-64, estimate 150 s; 45 s local).

## Controls (`test/evidence/BOM-1.expected-red.json`, 4/4 reproduced and restored locally)
- `bom1-member-bytes` (batch dropped in apply) -> claim 1: "a member-built fill differs from the same fill written by hand".
- `bom1-repeat-press` (live-claim check disabled) -> claim 5: "a repeat press doubled the lines".
- `bom1-snapshot-live-lines` (source-line read ignores archive) -> claim 4: "an archived source line was filled".
- `bom1-all-or-nothing` (savepoint swallows a line's error after earlier lines) -> claim 7: "a fill that failed part way left
  lines behind" (left-behind lines, claims, revision asserted before the refusal, each with its own message).
- Claim 6 (I1) has a test and no red: no code path writes a filled line after the press (no cascade, no write-through,
  separate tables), so a mutation would have to invent the write (review 4, option b). Fix round: 4/4 run and red as stated.

## Gates
typecheck, eslint, prettier green. test:unit 1443/1467 at first run: 3 own failures fixed (drafter key, audit row, eval exception);
21 needed two history commits a shallow clone lacked, all green after fetching them (208/208). PostgreSQL (sandbox recipe):
line-fill-member and line-fill (X29, fixture refactored) green. regen-shared run. No SQL, so no schema snapshots. Full CI rides a train.

## Test it yourself
1. `node --import tsx --test test/unit/line-fill-member.test.ts` — 8 pass.
2. With PostgreSQL (sandbox recipe): `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/line-fill-member.test.ts` — 1 pass.
3. In the app: Customize a Parts list (Name, Makes: number) with Lines (Item link, Quantity); a Work order (Name, Quantity, link
   Parts list, lifecycle Draft -> Released) with Lines (Item link, Quantity). Customize -> Record types and fields -> "Fill lines
   from a linked record" -> "Work order: fill from its Parts list": Quantity = How many to make, Makes = batch, Quantity line =
   Multiply, Item = Copy, state Draft. Review shows the sentences; Approve, Activate. On a Draft work order for 20 from a list that
   makes 4 with 3 lines, press the fill button: review shows each quantity × 5; Confirm adds 3 lines; pressing again is refused.

## Fix round (review `docs/execution/reviews/BOM-1-review.md`, findings 1-7)
1 line number copy-only, apply refuses multiplying it, form-defaults test; 2 links by name, two-links test; 3 control above;
4 option b above; 5 binder sets in offer and apply, line-total test; 6 shared source refused and not offered (design §3.4), test;
7 replay resolves the link's type, retired-Pattern test. Gates: typecheck, eslint, prettier; test:unit 1451/1472, the 21 the
shallow-clone history commits (7900ebd04, 9853af4f7), green after fetching them (265/265 in those 18 files); line-fill-member (pg),
rental-customize-discovery 52/52 (93 s file wall, 90 s per-compile limit unchanged), regen-shared (nothing to regenerate).

## Filed
- The runtime button reads "Fill lines from <link id words>"; a label needs a binding key (BOM-2 rung).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BOM-1","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"d27167529bd06978d268e7a945358dba058a48d1","changedPaths":["apps/web/src/customize-screen.ts","packages/canonical-model/src/line-fill.ts","docs/execution/audits/AI-COVERAGE.md","package.json","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply.ts","packages/customization/src/apply/line-fill.ts","packages/customization/src/apply/shared.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/index.ts","packages/customization/src/line-fill.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/customization-service.ts","test/agent/build-eval-cases.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BOM-1.expected-red.json","test/helpers/bom-fill-fixture.ts","test/helpers/line-fill-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/line-fill-member.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/line-fill-member.test.ts"],"symbols":[{"path":"packages/customization/src/line-fill.ts","name":"DeclareLineFillSchema"},{"path":"packages/customization/src/line-fill.ts","name":"deriveLineFillIds"},{"path":"packages/customization/src/line-fill.ts","name":"lineFillOffers"},{"path":"packages/canonical-model/src/line-fill.ts","name":"lineFillGuardedFields"},{"path":"packages/customization/src/apply/line-fill.ts","name":"declareLineFill"},{"path":"packages/customization/src/ai-draft.ts","name":"lineFillMember"},{"path":"apps/web/src/customize-screen.ts","name":"lineFillSubmission"}]}
```
