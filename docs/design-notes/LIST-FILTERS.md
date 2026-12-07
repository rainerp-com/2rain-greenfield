# LIST-FILTERS · Saved views that filter by the viewer and by a value

Status: DESIGNED (design only; no product code, no migration). Base `origin/main` `79fdcdac3`.
Closes gaps S32 "My jobs" and S33 "On rent" (`docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md:59-60`), the X17-S4a
part (b) (`docs/design-notes/X17-DISPATCH.md:50`, "My jobs" paragraph), and the item X6-W2-W5 owes
(`docs/execution/packets/X6-W2-W5.md:19`). Owner rulings: a building block for any tenant list and any record
type; each business decides its own views; refusals in plain sentences.

## 1. What exists today (one pass, end to end)

| Stage | What it does now |
| --- | --- |
| Authoring | `saveListView` takes `filters: {field, value}[]`, at most 3 (`packages/customization/src/patch.ts:382`). `apply/list-view.ts:294-312` accepts a pair only if the list's `declared.filters` already offers that field and that option; otherwise `CUSTOMIZE_LIST_VIEW_INVALID: Choose one declared filter value for each field you want to filter.` A tenant list is created with `filters: []` (`apply/record-type.ts:231`, `apply/editor.ts:292`) and nothing in Customize ever fills it, so **every filter is refused** (S32, S33). Pinned in `test/unit/rental-customize-discovery.test.ts:304,307`. |
| Reserved operands | `currentUser` and `currentRecord` exist (`packages/canonical-model/src/surface-presentation-schema.ts:83-100`); `isViewerOperand` / `isViewerBoundView` are the only gates. The stored view keeps the operand ID as the filter `value`. |
| Canonical check | `validateSurfaceLists` (`packages/canonical-model/src/surface-list.ts:289-324`): a filter field must be a field the list query selects (:291); a viewer operand needs a **text** field (:295-299) and `currentRecord` needs a declared link target (:300-307); an enumeration value must be one of its options (:320-324). A saved view may pin only values of declared List filters or a viewer operand (:385-398). Views plus List filters use at most four fields (:1061-1071). |
| Link target | Only Party declares `accountLinkTarget` (`packages/domain/src/party/definition.ts:174`). The check at :300-307 asks that *some* entity declares one, not that **this** field points at it. |
| Compile / floor | A view with a viewer operand lifts the surface reader to `VIEWER_FILTER_SURFACE_READER = 84` (`packages/compiler/src/projections.ts:1900-1912`, `packages/canonical-model/src/constants.ts:230`); the release repository refuses a floor that disagrees (`packages/postgres-provider/src/release-repository.ts:808-835`). Highest rung on main is 85 (`packages/canonical-model/src/documents.ts:3`). |
| Runtime query | The web list sends only the operand: `declaredViewerFilters` (`apps/web/src/list-declaration.ts:707-719`); the gateway accepts one or two viewer filters and refuses anything but a reserved operand (`packages/runtime/src/list-behavior/index.ts:975-990`). The provider resolves the person **inside the read transaction**: principal from the session setting `north_star.principal_id` and the linked record from `north_star_internal.staff_linked_record_read()` (`module-runtime-interpreter.ts:8669-8700`); the predicate is `column::text = resolved`, or `false` when unresolved (:9845-9866). Tab counts reuse the same binding (:8678-8679, :9945-9950). A Map refuses a viewer-bound view (:7991). |
| Rendering | A bound view shows "Filtered to you. Others with access can see these records." and, for an unlinked viewer, "You are not linked to a worker. Ask an owner to link your sign-in." (`apps/web/src/component-registry.ts:3772-3776`). The change summary says "the signed-in person's linked record" (`packages/customization/src/render.ts:1681-1687`, used at :1269). The assistant's catalog hides bound views (`projections.ts:2844-2850`). |
| Where a tenant status and a link live | A lifecycle state is an ordinary stored column (`packages/compiler/src/storage.ts:920`) and `declareLifecycle` adds it to the list query's selections (`apply/lifecycle.ts:505-516`) and a "Status" list column. A link is a relation (`apply/link.ts:148`), shown as a relation list column (`apply/link.ts:222`). It is **not a selected field**, so the checks at surface-list.ts:291 and :298 would refuse it, and the runtime looks columns up only among selected fields (`module-runtime-interpreter.ts:9849-9852`). |

So the machinery for "the viewer" exists and is tested for a text field (`test/unit/viewer-filters.test.ts:192`); what is
missing is (a) Customize's way to *say* it, (b) the viewer operand against a **link** column, which is how a tenant job
points at its worker, and (c) a literal state/choice pin without declaring a List filter first.

## 2. Members and shape

One member, **`saveListView`, extended** (no new member kind). Each filter entry becomes one of two plain shapes:

- `{ field, value }` - unchanged: pin a value (stored enum choice, or lifecycle state).
- `{ field, viewer: 'linkedRecord' }` - "only records whose *field* is the person looking".

The builder, the form and the drafter never see a reserved ID; the apply step writes the operand ID into the stored
view exactly as W5 already does (`surface-presentation-schema.ts:98`). Old patches parse unchanged.
Limits stay at 3 filters per view, one entry per field, and at most 2 viewer entries (the gateway's limit,
`list-behavior/index.ts:975`).

**Eligible fields on a tenant list** (any record type, any list; nothing names rental):
1. **Link to the workers** - a relation column of this list whose target is the entity that declares the account-link
   target (Party) -> `viewer: 'linkedRecord'` only. A link to anything else is refused (section 5).
2. **Choice field** (stored enum) -> `value` is one of its options.
3. **Lifecycle state** -> `value` is one of the state IDs of that record type's lifecycle.
Everything else (text, number, date, a link pinned to one record) stays refused with a plain sentence. Not offered in
v1: `currentUser` on a tenant list - no Customize field stores a verified person ID, so the filter could never mean
"mine" (recommendation D3).

**Where the value is declared.** Today a pin must come from a declared List filter. Recommendation D2: relax the
canonical rule (surface-list.ts:385-398) so a saved view may pin any value `filterable` already accepts (selected
field, valid enum/state option), rather than make Customize silently add a dropdown to the list for everybody. The
four-field ceiling (:1061-1071) then counts only declared List filters, so views are not starved by each other.

## 3. How the viewer resolves (never client-supplied)

Unchanged path, extended to a link column. The request carries `{fieldId, operand}`
(`list-behavior/index.ts:975-990`), never a person; `resolveViewerBinding` reads the principal and the live account
link in the read transaction (`module-runtime-interpreter.ts:8669-8700`). New: the field lookup at :9849-9852
resolves a **relation ID** to the compiled relation column (`relationColumn.physicalName`,
`packages/compiler/src/storage.ts:593`) and compares `column::text = linkedRecordId`. The answer carries `linked` only,
never the ID (X6-W2-W5 rule). The tab counts, the page and the export all take the same predicate before paging
(:9945-9950), so a count never exceeds what the viewer can list.

## 4. A viewer with no worker link

The list is empty (the predicate is `false`, :9862) and says why in the existing words (component-registry.ts:3775):
"You are not linked to a worker. Ask an owner to link your sign-in." A linked person with no matching rows sees the
ordinary empty state, not the link notice: `linked` distinguishes them. The view stays visible to everyone who can open
the list ("Others with access can see these records" is about the *list*; the view only narrows). No grant changes: a
filter narrows within existing read rights and is **not** a permission (X17-DISPATCH: "Filtered to you is a convenience
within existing grants"). The notice for the pure status view is none.

## 5. Refusals, in plain words (all `CUSTOMIZE_LIST_VIEW_INVALID`, saved nothing)

| Case | Sentence |
| --- | --- |
| Link points at something other than workers | "Only a link to your workers can mean 'mine'. Customer is not one." (names the link) |
| `viewer` on a non-link field | "'Mine' needs a link to a worker. Add one first, then choose it here." |
| Literal pin on a link or on text/number/date | "A view can filter on a choice or on status, or on 'mine' through a worker link. Nothing else yet." |
| State or choice value not on the field | "'Out' is not a status of Rental order. Choose one of: Draft, Out, Returned." |
| Same field twice, or more than 3 | "Choose each filter field once, up to three." |
| The field is not on this list | "Rental order's list has no column for that field." |
| Drafter asked for "mine" with no link | The drafter answers with the refusal above and proposes `addLink` to Party first (an ordered change set). |

## 6. Readers and rungs

A new reader rung, **provisional 94** (main is at 85; other designs may claim 86-93, so the number is settled at the
renumber step, `AGENTS.md` section 3). It lifts only releases whose saved view (a) binds a viewer operand to a
**relation**, or (b) pins a value not offered by a declared List filter. Pairing check, both directions, mirrors
`release-repository.ts:808-835` (floor lower than the feature refuses; floor equal to the rung without the feature
refuses). A release without such a view keeps its floor byte for byte (control C6). An older reader that meets the
rung refuses by floor; it never compares the operand as a literal (the failure W5 named at `projections.ts:1900`).
Query and Operation floors do not move: the read is the same list read with one more admissible field ID.

## 7. Slices (each a user-observable checkpoint; one vertical, built in order)

1. **Read it** - canonical rule (relation + viewer, link target must be the worker entity, literal pin without a
   declared filter), compile floor 94 and its pairing, runtime relation-column lookup. *Test it yourself*: from a
   hand-authored release, a list with a worker link shows a viewer tab that lists only the viewer's rows.
2. **Say it in Customize** - patch shape, apply refusals (section 5), summary and web form, drafter guidance,
   `authoring-rules` text. *Test it yourself*: in Customize, build "My jobs" on a job type with a worker link, and
   "On rent" on a rental order; each appears as a tab.
3. **Prove it end to end** - PostgreSQL case over two linked workers, an unlinked viewer, a worker linked in two
   companies, and the S32/S33 discovery rows flipped from refused to accepted
   (`test/unit/rental-customize-discovery.test.ts:304,307`).

## 8. Tests and expected-red controls (silent-harm claims only)

| Id | Claim | Control (one change, must turn the named test red) |
| --- | --- | --- |
| C1 | A worker never sees another worker's rows through "mine" | Drop the relation-column predicate (`module-runtime-interpreter.ts:9862-9864` returns no predicate for a relation field): Bea's list contains Ivo's job. |
| C2 | An unlinked viewer gets zero rows, not all | Treat `resolved === null` as no filter: the unlinked list returns every row. |
| C3 | The client cannot name the person | Let the request carry a record ID for the operand: the refusal test fails. (Existing W5 control `x6-w5-client-value` stays green.) |
| C4 | A link that is not a worker link is refused at apply | Remove the target-entity check: S32-style "Customer" view is accepted and silently empty. |
| C5 | Count equals list | Skip the viewer predicate in the tab count (:9945-9950): the count shows rows the list does not. |
| C6 | Older releases stay byte-identical | Raise the floor unconditionally: the omit-feature digest test fails. |
| C7 | The older reader refuses | Lower the floor for a relation viewer view: refusal-by-preceding-reader test fails. |
| C8 | A status pin is honest | Accept a state of another record type: refusal test fails. |

Plain tests (no control): patch parse of old and new shapes, each refusal sentence, change summary reads "Filter: Worker
is the signed-in person's linked record." and never an ID (`render.ts:1269`), assistant catalog still hides bound views
(`projections.ts:2844`), Map still refuses a bound view (:7991), enum/state pin, 4-field ceiling.

## 9. One-way doors and recommendations

| Door | Recommendation |
| --- | --- |
| D1 Patch shape `{field, viewer:'linkedRecord'}` (stored in change history and AI drafts) | Take it. It hides reserved IDs and widens later (`currentUser`, a date operand) without reshaping. |
| D2 Relax "pin only declared List filters" vs auto-declare a List filter | Relax (with rung 94). Auto-declare adds a visible dropdown for everyone and spends the 4-field budget. Pre-tenant, either is re-baselinable (ADR-0066), so this is the cheaper door to reverse. |
| D3 `currentUser` on tenant lists | Do not offer in v1; add when a field that stores a verified person exists. |
| D4 Rung number | 94 provisional; settle at renumber. |
| D5 "Mine" is not a permission | Fixed: documented in the view's notice and in the drafter guidance; any access control stays in roles. |

## 10. Open items found, not decided here

- Whether `addLink` may target Party today: `linkTarget` demands a list and record page (`apply/link.ts:130-135`) and
  `tierBoundary` governs first-party types (`apply/shared.ts:87`). Slice 1 must confirm Party qualifies, or the
  "worker link" needs a one-line allowance. If it cannot, stop (STOP list d) and report.
- X17-DISPATCH's "My jobs" is a *membership* filter over Booking slots (X17-DISPATCH:50); this note covers the simple
  link-equals-viewer case only. The membership form reuses the operand and this rung, and is X17-S2's.
