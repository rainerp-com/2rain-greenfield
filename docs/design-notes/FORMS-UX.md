<!-- Owner rulings 2026-12-06 (binding):
- The forms' UI/UX "aren't great"; research and fix the generic form block (every Customize-built record type benefits).
- Image upload "should have a nice square, not a generic choose file button".
- PaneFlow is NOT the model; follow established form-design practice (sources below).
- Orchestrator ruling: build slices 1, 2, 4, 5 as FORMS-UX-1; slice 8 route A (square drop zone on edit/detail, create shows a disabled tile "Save first") as FILES-DROPZONE-1; route C (record-free staging upload claimed at save) gets its own design packet FILES-STAGING-DESIGN, since the owner wants the square in the create form too. Route B is not chosen (fragile on reload, "Saved" can precede "images failed").
-->
# Record forms: UI/UX design note

Date: 2026-12-06. Read-only research against `/home/rvham/2rain-walk` (main checkout, app on 127.0.0.1:4174). Nothing in either repo was edited. All paths below are under `apps/web/src/` unless stated.

Screenshots (this folder): `party_create-desktop.png`, `party_create-phone.png`, `eq_create-*.png`, `eq_edit-*.png`, `eq_detail-*.png` (each in `-desktop` and `-phone`). Raw HTML pulled with curl is beside them (`eq_create.html`, `eq_detail.html`, `party_create.html`). I did not submit any form, so I have no screenshot of the error state; that part is read from code.

Why this matters: every record form comes from one generic block, so each fix below lands on every form a business builds in Customize.

---

## 1. Current state

### How a form is built
- Create and edit share one renderer. `renderFormFields` (component-registry.ts:2881) walks the field list and wraps each control as `<div class="form-field"><label><span>Label *</span>control</label></div>` (:3005). The field control itself comes from `renderFormControl` (:3149): one native input per kind (text, textarea for long text, number, date, time, select for enum/boolean, address editor).
- The form sits in one panel headed "Details" (:2069), inside `<form id="surface-record-form">`, and the Save button lives outside the form in the command bar (:1622, linked with `form="surface-record-form"`).
- Customize "layouts" (sections) render as `<fieldset><legend>` blocks (:1909); a field marked progressive goes in a "More details" `<details>` (:1897, :3026).
- Styles: `.form-fields` etc. in `ledger-styles.ts:382-400`. Two-column grid on desktop, one column under ~800px (:967). Controls are 30px tall (`--ctl-h`, design-tokens.ts:60).
- Detail (read) page: label above value in a `dl.record-fields` (eq_detail screenshot). "Edit" and "New" buttons top right, other actions behind a "…" menu (:1627 onward).
- Files: the only place attachments exist. `renderDocumentSection` (:4020) draws a collapsed "Files" panel on the saved record's detail page only. The form (create or edit) never shows files or image fields. Equipment type's "Image" field is absent from `eq_create` and `eq_edit`.

### Problems found

Layout and grouping
1. **Every field looks the same, in one flat grid.** Party create (party_create-desktop.png) is ten equal boxes under one "Details" heading. Required fields (Number, Name) are not first-class: nothing separates "what you must fill in" from "defaults you may skip". Only dev-declared "More details" or a Customize section changes that, and the default has no grouping (:2069, :3022).
2. **Two columns reading order is zig-zag.** `.form-fields{grid-template-columns:repeat(2,...)}` (ledger-styles.ts:382) makes the eye go left-right-left. Number and Name are side by side, Contact summary beside Default currency, so related items are split. NN/g and GOV.UK both advise one column for scanning and completion speed. Long free text (Description, address) gets the same half-width cell as a short currency code.
3. **No field width signalling.** A credit limit, a currency code and a name all stretch to the same half-width. Width gives users a size hint ("this is a short code") for free.
4. **Raw-ID text boxes for references.** On Party, "Default salesperson party", "Default ship to address" and "Default tax code" are plain text inputs that expect an internal id (party_create.html, `data-field-kind="textFieldType"`). A normal person cannot fill these in. A relation picker exists (`renderRelationPicker`, :2192; `renderFormReferenceControl`, :3036) but only when `formReferences` or layout pickers are supplied, so these fields fall through to `renderFormControl`'s text branch (:3290). Severe: looks broken to the owner.
5. **Booleans are a blank-first dropdown.** "Credit hold" is `<select>` with an empty option, Yes, No (:3231 `renderBooleanControl`). For a yes/no a switch or checkbox is faster; blank is a third, confusing state.
6. **Blank first option on every select.** "Default currency" and "Payment terms" open to an empty box with no "Choose…" prompt, so an unset select looks like an unfilled text field and gives no hint it is a list.

Labels, help, required marks
7. **No help text anywhere.** The form block has no hint line. A field label is the only guidance (`renderFormFields`, :3005). I found no help or hint slot in the form field model (help text exists only in the document-template content schema, `packages/canonical-model/src/record-template-content.ts:21`). Business owners building their own types cannot tell users "enter weight in kg" or "leave blank if unknown".
8. **Required marker is a bare asterisk with no legend.** CSS adds " *" (ledger-styles.ts:396), hidden from screen readers by design (:3003), and no "* required" legend. Most fields are optional, so the common case carries no label while a rare mark carries meaning. Nielsen Norman Group and GOV.UK both prefer marking the minority (GOV.UK: mark optional fields "(optional)"; NN/g: use the asterisk with an explanation).
9. **Label wraps the control, no `for/id`.** `<label><span>..</span><input></label>` is valid and works, but hint and error text cannot be linked per field except through `aria-describedby` on the control (:3194 area), and the document editor uses a different pattern (`for` + `-error` ids, editor-controls.ts:493) so the two form families are inconsistent.
10. **The "Clear" disclosure on edit is jargon-heavy.** On an edit form every optional stored value gets a "Clear" `<details>` with a select "When X is blank: keep / clear / empty text" (:3110, ledger-styles.ts:394). The user must open a menu to learn how to empty a field. It exists to meet a correctness contract (blank is ambiguous), but it adds a tiny blue word to every field. A real clear button inside the field would show the same intent.

Validation and errors
11. **One banner, no per-field messages.** On a refused save the page shows one `role=alert` banner (:2588) and marks bad fields `aria-invalid` with a red border (ledger-styles.ts:400). No message sits beside the field, no summary lists them, and nothing moves focus to the banner or first bad field. (The document editor has real per-field `field-error` text, editor-controls.ts:493 and ledger-styles.ts:399, so the pieces exist; the generic block just does not use them.)
12. **Browser-native pop-ups for required.** Create sets `required` (:2983) and no `novalidate`, so the browser's own tooltip shows ("Please fill out this field"), inconsistent wording, and not shown for server-side rules. NN/g and GOV.UK recommend own-worded inline messages.
13. **No inline checking while typing.** Dates, numbers, length limits are only checked by the browser type or at save. No "4000 characters left" on long text although `maxlength` is set (:3216).

Buttons, flow
14. **Save is far from the fields on desktop.** The primary button sits at top left under the title (party_create-desktop.png), above the form, not where the eyes finish. On phone it floats sticky at the bottom (party_create-phone.png, CSS from the editor's save bar), which is good, but desktop and phone differ.
15. **No Cancel / back.** Create and edit show Save only (:1622). Leaving means the breadcrumb. No "Save and add another". No unsaved-changes warning (I found no `beforeunload` in surface-client.ts).
16. **Save gives no pressed feedback.** The form posts normally; there is no disabled/"Saving…" state, so a double click is possible (an idempotency key exists, :2069, which protects the data, but not the feel).
17. **Touch targets are 30px.** `--ctl-h:30px` (design-tokens.ts:60). Customize pages already override to 44px (ledger-styles.ts:268), the record forms do not. On a phone 30px inputs are below the 44px / 48px guidance (Apple HIG, Material, WCAG 2.5.5 AAA/2.5.8 AA is 24px). The phone screenshot shows good single-column stacking but small controls.
18. **Long forms are one long page.** There is a collapse ("More details") but no sections by default, no sticky section nav, no jump links. Ten fields fit; thirty will not.

Read versus edit
19. **Detail page and form look unrelated.** The detail view is a small three-column `dl`; empty values show "—" with no unit (Weight "—" while the form shows "kg"). Layout, order and wording are separately maintained (`renderLayoutDetailSection`, :1927).
20. **Detail view has two grids on different breakpoints** (`.record-fields` 2 col at phone, :968) while the form drops to 1 col, so the same record reflows differently in read and edit.

Files and images (the owner's complaint)
21. **Files are not in the form.** A user creating an Equipment type cannot attach its image. They save, open the detail page, expand "Files", and find (eq_detail-desktop.png) two stacked "Choose file / No file chosen / Attach" rows, an "Image / Up to 1 files" heading (grammar), "Attachments" for the generic bucket, and a "Demo only — malware scanning disabled" line above. Markup at :4082.
22. **Generic browser file button.** `<input type="file">` is the bare default control. No square, no thumbnail, no drag-drop, no preview of what you chose before you press Attach. Two-step (choose, then Attach).
23. **Camera is hidden by default and only on category images** (`data-document-camera hidden`, :4082; shown only when `(pointer: coarse)` and the category is an image, surface-client.ts:~786). A field with no category never gets the camera button.
24. **Accepts PDF too.** The same `accept="application/pdf,image/jpeg,image/png"` is on an Image field (:4082). An image field should accept images only.
25. **Rows are a bare bullet list** (`<ul data-document-rows>`). "No files yet" is plain text; no thumbnails for saved images.
26. **No progress.** The upload uses `fetch()` (surface-client.ts:~800) so there is no byte progress, only the button disabled, and a status line "File attached." No cancel, no retry button (retryKey is reused internally).

### Things that already work well (keep)
- Sticky save bar on phone; single column below 800px.
- Idempotency key per form (:2069) and `expectedRevision` on edit: safe re-submits, conflicts detected.
- Accessible basics: `aria-invalid`, `aria-describedby` to the banner, `role=alert`, visible focus ring (ledger-styles.ts:56), native controls, skip link, breadcrumb `aria-current`.
- Native input types per kind (number with `inputmode`, date, time).
- Server renders everything: the form posts and works without JavaScript.

---

## 2. Principles to adopt (with sources)

Short list, each tied to a problem above.

1. **One column, labels above fields, short forms feel short.** NN/g ("Website Forms Usability: Top 10 Recommendations": single column, label above) and GOV.UK Design System (question pages, text input). Fixes 2, 3. Optional compact two-up only for naturally paired short fields (City / Postal code, First / Last) and only when the author asks.
2. **Group by meaning with clear headings; put required first.** Polaris "Forms" layout guidance and Atlassian forms guidance group related fields and keep a form's primary information at the top; Airtable's record expand shows primary field first. Fixes 1, 18.
3. **Say what is required, and say it in words.** GOV.UK: mark optional fields "(optional)" when most are required, or state it clearly; NN/g: asterisk plus a legend; Atlassian: required marked with text for assistive tech. Fixes 8.
4. **Hint text lives under the label, linked to the control.** GOV.UK hint text, Polaris `helpText`, Atlassian helper messages. Hints are linked with `aria-describedby`. Fixes 7, 9.
5. **Labels are never placeholders.** NN/g "Placeholders in form fields are harmful". Keep placeholder only for an example format.
6. **Pick the control that matches the data.** Select for long fixed lists, radios/segmented for 2-5 choices, switch or checkbox for yes/no, lookup/combobox for records (Polaris, Atlassian, Airtable linked-record picker). Never ask for an internal id. Fixes 4, 5, 6.
7. **Validate kindly and where the error is.** GOV.UK error pattern: an error summary at top (links to each field) plus an inline message before each field, text begins "Error:" for screen readers, say what to do not just what is wrong. NN/g: validate on blur, not on every keystroke, and do not wipe the user's input. Stripe's dashboard and Polaris show inline messages next to the field and keep what was typed. Fixes 11, 12, 13.
8. **Do not disable the primary action to signal errors.** GOV.UK and NN/g: let the user press Save and then explain. During the actual submit, show "Saving…" and prevent a second click. Fix 16.
9. **Primary action at the end, consistent, with a way out.** Polaris contextual save bar and Atlassian: Save (primary) at the bottom/right of the form, Cancel (secondary) beside it, sticky when the form is long. Linear/Stripe: Cmd/Ctrl+Enter submits, Esc cancels. Warn before losing unsaved edits (Polaris "unsaved changes" pattern). Fixes 14, 15.
10. **Make touch targets 44px on phones** and keep type 16px so iOS does not zoom (Apple HIG, WCAG 2.2 target size). Fix 17.
11. **Read and edit are the same page in two states.** Airtable and Linear show the same layout and order for view and edit; inline-edit is the ideal, a consistent mirror is the floor. Show units and "Not set" instead of a bare dash. Fixes 19, 20.
12. **File upload: show a target, show what you picked, show progress, allow remove.** Polaris DropZone (drop target with a visible hit area, thumbnail list, error state, "overlay" variant), Atlassian file upload guidance, Airtable attachment cell (thumbnail squares, add, drag-reorder), GOV.UK "File upload" (the button and drop target must be keyboard and screen-reader reachable; show a clear "uploaded" state, never rely on drag alone). NN/g: provide a click alternative to drag-drop.

Cite as ideas, not as visuals to copy: the product keeps its own ledger look (teal accent, serif titles).

---

## 3. Proposed changes to the generic block, in priority order

Each is meant to be one build slice. Slices 1-6 are pure rendering/CSS on the existing server-rendered form and need no new server work.

**Slice 1. Field anatomy (label, hint, required, error slot).**
Render each field as: label (with "(optional)" text for optional fields when most are required, otherwise the asterisk with a "* required" legend line under the heading), optional hint line, control, error line. Give the control a real `id`, label `for`, hint and error ids joined in `aria-describedby`. Add an optional `help` string to the field definition so Customize can set it (needs one definition field and the Customize input; the rendering side is :3005). Keep `class="form-field"` and `form-field__required` (tests pin them, section 4).

**Slice 2. Single column with width hints.**
Default `.form-fields` to one column up to about 40rem wide (cap max-width so inputs do not span a 1000px page), with a width class by kind: short for number/date/currency/boolean, full for text/textarea/address. Allow two-up only through the Customize layout. Touches ledger-styles.ts:382-400 and `renderFormControl` to emit `data-field-kind` driven width classes (kind attribute already exists).

**Slice 3. Control fit.**
(a) Booleans as one checkbox/switch with label (default off) when the field is optional and the contract allows; keep the tri-state select only where "unknown" is a legal value. (b) Selects get a "Choose…" first option text; 2-4 enum options render as radios in a fieldset/legend. (c) Reference-like fields that today fall through to text (Party's salesperson, ship-to address, tax code) must render the relation picker, or be hidden from the form until they can. The reference renderer already exists (:3036); this is a wiring gap in how `formReferences` is populated for first-party types, likely outside this block, so scope it separately.

**Slice 4. Validation display.**
On a refused save: error summary at top (keep the existing `role=alert` banner id, add a list of links to each bad field) and an inline "Error: …" line under each bad field using the existing `field-error` style; move focus to the summary. Add `novalidate` plus own wording for `required` (the server still enforces), or keep native validation but intercept `invalid` to render the inline message. Inline blur validation for number/date format and a live counter on long text. Server message per field needs checking: the refusal currently carries `fieldIds` and one `message` (:2588, :2956); per-field text may need a small contract addition. If not available, show the single message in the summary and "Check this field" inline as the first step.

**Slice 5. Form footer and flow.**
Move Save to the form's end (keep the top command bar copy on detail pages only), add Cancel (link back to the record or list), disable the button and show "Saving…" on submit (small progressive script; without JS it still posts), Ctrl/Cmd+Enter submits, and an unsaved-changes prompt on leave. Keep the sticky bar on phone and extend it to desktop for long forms. Optional: "Save and add another" on create.

**Slice 6. Phone ergonomics and long forms.**
Set `--ctl-h` to 44px under the existing phone breakpoint (ledger-styles.ts:967 region) for record forms, 16px input text, 12px gaps. Sections: show Customize sections as collapsible cards with the first open and any section containing an error forced open (the "More details" error-opens behaviour at :1898 and :3024 is a good model). For forms over ~12 fields add a sticky in-page section list on desktop.

**Slice 7. Read/edit parity.**
Make the detail `dl` use the same section order and labels as the form, show units, and use "Not set" for empty. Consider an edit-in-place affordance later.

**Slice 8. Files and images in the form (the owner's request). Needs server work for create.**

What the field looks like (a "files field" block rendered inside the form wherever the field sits in the layout, with its label, hint, count rule "Up to 4 images"):
- A **square drop zone** (about 120-160px, `aspect-ratio:1`, dashed border, camera/plus icon, text "Add image" and small "or drop here"). Same size tile for an empty slot, a filled slot and an error. One-image fields (`maxCount` 1, such as Equipment type's Image) show a single large square that becomes the preview; multi-image fields show a **grid of squares** (auto-fill, min 110px) with the "add" tile last, hidden when `maxCount` is reached.
- The whole tile is one real `<button type="button">` (keyboard: Enter/Space opens the picker) wrapping a hidden `<input type="file" accept="image/jpeg,image/png" multiple>`; drag-over highlights the tile; paste works too (optional). Not drag-only.
- **Phone**: tapping opens the system sheet (camera or library). Offer an explicit "Take photo" second action (`capture="environment"` input) beside "Choose"; show it on touch devices for every image field, not only category images (fix of problem 23). An image-only field should accept images only (problem 24); a documents field keeps PDF too and uses a file-row tile (icon, name, size) rather than a thumbnail.
- **Thumbnail preview** immediately on choose, before upload, drawn with `FileReader.readAsDataURL` (see CSP warning below). Saved images show the stored preview through the existing `mode=preview` URL.
- **Per tile states**: uploading (progress ring or bar over the thumbnail, percent text for screen readers via `role=progressbar` or a polite live region), done (small check, filename as caption/alt), error (red border, message under the tile: "Too large: limit is 20 MB", "Only JPG or PNG", "Upload failed. Retry"), with a Retry and Remove button.
- **Remove / replace**: an "x" button on each tile (aria-label "Remove photo Excavator.jpg", 44px hit area); single-image fields: "Replace" by clicking the tile again. Removing a saved file calls the existing remove flow if one exists (I did not find a delete in document-http.ts; the modes are upload, generate, list, read, statement-*; so removing an attached file may also be a gap, to confirm).
- **Counts and limits** written as help text: "Up to 4 images, JPG or PNG, 20 MB each" (from `field.maxCount` and the category limits; today the copy reads "Up to 1 files").
- Keep the existing no-JS fallback: the existing plain "Choose file / Attach" form stays inside `<noscript>`-equivalent markup (or stays as the base and is progressively replaced).

What the server needs for upload-before-save (plain statement: **this is a gap**):
- Today every upload is bound to an existing record. `POST /documents?mode=upload&surface=...&record=<id>` goes to `gateway.upload(view, target, ...)` (document-http.ts:~211) which resolves the record with `withRecord` and calls `platform.stage_document_upload(scope, entity, recordId, ...)` (packages/postgres-provider/src/document-attachments.ts:~291, :660-720). On a create form the record does not exist yet, so the upload would be refused. Note the create form already generates the new record id up front (hidden `recordId` input, :2069), but the row is not created until Save.
- Other limits that shape the UI: one file per request, body sent as raw bytes with name in the query (`fileName`, `retryKey`, `field`, `category`); max 20 MB per blob (`DOCUMENT_BLOB_MAX_BYTES`, packages/canonical-model/src/documents.ts:14); the HTTP handler allows only two concurrent uploads in total (`writes >= 2` returns 429 "File transfers are busy", document-http.ts:~63), so a grid of images must upload at most two at a time and retry on 429; the client reads the whole file into memory per request (fine for 20 MB).
- Options, cheapest first:
  A. **Edit form only first** (the record exists). Ship the square drop zone on edit and on the detail page now; on a create form show the tile disabled with "Save first, then add images". Zero server work; honest; but a create-then-edit round trip is the thing the owner dislikes.
  B. **Client-side queue after save.** On create, keep the chosen `File` objects in the page, show thumbnails, and after the form's POST succeeds upload them with the pre-generated record id. Needs the create POST to stay on the page (fetch-based submit) or to redirect to a page that drains a queue held in memory/IndexedDB (fragile on reload). The server stays unchanged but "Saved" can precede "images failed", which must be shown plainly with a Retry on the saved record.
  C. **Staging uploads that are claimed at save (cleanest).** New upload mode that is not tied to a record: `POST /documents?mode=stage&surface=...&field=...` returning a staging id; the create/edit form carries the id(s) as hidden inputs (`file:<fieldId>=<stagingId>`); the record write claims them (links them to the new record in the same transaction) and an expiry job removes unclaimed ones. There is already a staging step in the database function (`stage_document_upload`, and a `DOCUMENT_STAGING_MAX_BYTES` 40 MB limit) which suggests a base to build on, but it keys on a real record, so this needs a migration, an authorization decision (who may stage before a record exists) and quota/expiry rules. This is a Critical-class change under the repo's rules (migration, new route); it should go through the owner and the advisor review before building.
  Recommendation: ship A now (it already removes the ugly button and the collapsed section), design C in parallel, use B only if C is far off.

CSP warning for the thumbnail code: the page's Content-Security-Policy is `img-src 'self' data:` and `script-src` is hash-pinned (seen in the response headers). So `URL.createObjectURL` previews (`blob:`) are blocked; use `FileReader` data URLs (allowed) or add `blob:` to `img-src` deliberately. Also any new inline script changes the script hash list; follow how `surface-client.ts` is shipped (surface-assets.ts content-hash route).

Progress needs `XMLHttpRequest` (`upload.onprogress`); `fetch` cannot report upload progress. The upload code today uses `fetch` (surface-client.ts:~800).

**Slice 9 (later). Image-specific niceties.** Reorder by drag in multi-image grids, pick a cover image, rotate, client-side downscale of phone photos before upload (saves time against the 20 MB cap), lightbox on the detail page.

---

## 4. What must stay

Accessibility and keyboard
- Every control keeps a programmatic label, `aria-invalid` on bad fields, `aria-describedby` to hint and error, `role=alert` on the refusal banner, visible focus ring (ledger-styles.ts:56 uses `:focus-visible`), skip link, and `aria-current` in the breadcrumb.
- The required asterisk is `aria-hidden` and the native `required` attribute names it; keep that, and if adding "(optional)" text, make it real text.
- Drop zone must be operable by keyboard and screen reader (a real button, a live region for progress and errors); drag-drop is an extra, never the only way. Targets 44px on touch. Do not rely on colour alone for errors.
- Respect `prefers-reduced-motion` for progress animation.

No-JS and progressive behaviour
- The form is plain server-rendered HTML that POSTs and works without JavaScript; the only script on forms today is submit-time behaviour in surface-client.ts and the date-time/address editors. Keep every improvement either pure HTML/CSS or a progressive enhancement. The files upload path is JS-only today (a `fetch` in surface-client.ts), so a no-JS user cannot upload at all; the new block must not make that worse (keep a plain file input fallback).
- Keep the idempotency key and `expectedRevision` hidden inputs and the empty-intent companions (`empty:<field>` hidden inputs and the "Clear" choice). They carry the write contract, not just UI.

Tests that pin the HTML (grep of `test/` and `apps/web/test/`). Changing these strings needs the tests updated in the same slice:
- `test/integration/surface-data-binding.test.ts`: `<div class="form-fields">` (:729, `controlFor` slices from it), `<span class="form-field__required" aria-hidden="true"></span>` and absence of `required|form-field__required` on optional fields (:924-928), `<div class="form-field` slicing for empty-intent companions (:946), `class="form-field relation-picker"` (:1539), exactly 3 `<div class="form-field">` in a blank form (:14555), and a `for`/`-error` pattern for the document editor (:7119, `<label class="form-field__label" for="..">Order date *</label>`).
- `test/postgres/customization-validation-literal.test.ts:430`: `data-document-field="northstar.app:field.custom_item_evidence"` on a detail page. This is the one that pins the files markup; keep `data-document-field` (and by extension `data-document-upload`, `data-documents`, `data-document-rows`, `data-document-camera`, which surface-client.ts selects at :~740-820).
- `apps/web/test/browser/composed-application.spec.ts:343` (comment about `.form-fields select`) and `:1927` (`.form-field` count > 0); `look.composed-application.spec.ts` pins layout/rect of the document editor (`[data-document-editor]`, `.panel:has([data-document-editor]) ...`, :284, :368-383) which is a separate editor family, not this block, but shares `.form-field*` CSS (ledger-styles.ts:383-405, :482), so check it.
- `test/postgres/document-attachments.test.ts` and `test/helpers/staff-browser-journey.ts` exercise the document upload flow end to end; a changed upload route or markup shows up there.
- `test/fixtures/section-blocks-s1/golden-renders.json` is a golden for layout sections (`data-layout-section`, `<fieldset>/<legend>`, composition sections): it contains no `form-field` strings, but any change to `renderLayoutSection` (:1890-1910) will change it.
- The repo also has architecture tests under `test/architecture/` (the suite hangs if Docker is down, per notes); I did not search them for HTML strings beyond the above. Before building any slice, grep the exact class and attribute names being changed across `test/` and `apps/web/test/`, as the repo's own rule says.

Behaviour to preserve in any redesign
- A stored value the browser cannot represent is shown as "unavailable" and preserved (`storedValueUnavailable`, :3170 area, `form-unavailable-value` CSS); do not "fix" it by silently blanking.
- Server stays the authority: client validation is help, not enforcement.
- Per-business booking and customization rules are untouched: this note changes presentation, not what a form submits.

---

## Suggested build order
1 (field anatomy) and 2 (one column) together as the visible win; 4 (errors) next; 8-A (square drop zone on edit/detail, images-only accept, camera everywhere) early because it is the owner's explicit ask and needs no server change; 3c (reference pickers instead of id text boxes) and 5, 6 after; 8-C (staging upload) decided separately because it needs a migration and review.

---

## Owner addendum 2026-12-06 (binding)

Owner: "the form should have a header that scrolls with the form, other UI/UX things like that."

Build these in the generic form and record page (FORMS-UX-1 round 2, before the owner's screenshot check):

1. **Sticky form header.** The form's header stays pinned at the top while the fields scroll under it. It holds:
   - the record type and the record's name (or "New Equipment type"), with its lifecycle state as a badge;
   - Save (primary) and Cancel on the right, always reachable;
   - an "Unsaved changes" dot once anything is edited.
   On phone the header collapses to one line (title + Save), and the bottom sticky bar from slice 5 is dropped so actions are not shown twice. Keep the record page's command bar sticky the same way.
2. **Section navigation that follows you.** For forms with Customize sections, an in-page section list (desktop: left or top tabs inside the sticky header; phone: a "Jump to section" select) that highlights the section in view, and jumps to a section with an error.
3. **Save feedback.** After saving, a short confirmation ("Saved") in a polite live region, then return to the record; focus lands on the record's heading. On refusal, scroll to and focus the error summary under the sticky header (account for the header's height so nothing hides behind it: `scroll-margin-top`).
4. **First field focused** on a new-record form; Escape asks before discarding unsaved changes; Ctrl/Cmd+S saves (in addition to Ctrl/Cmd+Enter).
5. **Breadcrumb** in the header (List › Record) so the way back is always visible.
6. **Read view header matches** the form header (same title, badge and placement of actions), so switching between view and edit does not jump.
7. **Motion and accessibility**: the sticky header must not cover focused fields (scroll-padding-top), respects prefers-reduced-motion, and the header is a landmark with a real heading.
