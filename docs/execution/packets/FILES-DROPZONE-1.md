# FILES-DROPZONE-1 — a files field is a square drop zone on the record page and edit form

Status: FIX ROUND 2 DONE
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47653144160
Base: origin/main 3ce189bc5 + origin/packet/FORMS-UX-DESIGN (FORMS-UX.md, slice 8 route A). Not Critical (no §4 path). Stops taken: none.

## Claims
1. Every files field of any record type (first-party or Customize-built) renders as its own block on the record page and in the edit form: label, plain help ("Up to 4 images, JPG or PNG, 20 MB each"; "Up to 1 file", grammar fixed), a grid of squares with the add tile last, hidden at maxCount. One square (140px, `aspect-ratio:1`, dashed) for maxCount 1.
2. A create form shows the tile disabled: "Save first, then add images/files". No file input, no upload address (upload-before-save stays FILES-STAGING-DESIGN).
3. The tile is a real button over a hidden file input (Enter opens the picker); drag-drop on the grid; "Take photo" (`capture=environment`) shown on touch devices for image-only fields; an image-only field (every category JPG/PNG) accepts images only, others keep PDF.
4. Thumbnail at once from a FileReader data URL (no blob:, CSP unchanged); stored images load through `mode=preview` with retry, read into a data URL.
5. Per-tile states: uploading (XHR `upload.onprogress`, `role=progressbar`, polite live region), done, error with "Too large: limit is 20 MB", "Only JPG or PNG", "Upload failed. Retry" and Retry/Dismiss. Two uploads at a time; 429 retried.
6. Nothing in the block is named, so the record write (idempotency key, expectedRevision, `empty:` companions) is untouched; without JS the plain file input shows and the form posts as before.
7. The collapsed "Files" panel keeps generic Attachments, templates and PDF generation; `data-document-field/-rows/-camera/-documents/-upload` pins stay.

## Decisions
- Image-only is derived from categories (every category JPG/PNG); no category means "file" (PDF, JPG, PNG). The Customize draft always gives all three types, so today a Customize files field is a "file" tile.
- Blocks sit after `.form-fields` inside the form (record) so FORMS-UX-1's field restyling is not touched; new CSS rules only, in ledger-styles.ts.
- `data-files-fields` added to `enhanceTaskDialog` so form pages ship the client script; `files-fields.ts` added to the SURF001 allowlist (one line, bridge into an accepted artifact).
- Browser spec answers `/documents` routes itself (a scanner worker is out of scope for browser fixtures); server upload path is unchanged and covered by the existing PostgreSQL tests.

## Controls
`test/evidence/FILES-DROPZONE-1.expected-red.json`: 4 entries (image detection, single-file picker, create tile disabled, two-at-a-time), all reproduced red and restored locally. No silent-harm claim.

## Gates
Local: tsc, eslint (apps/web), prettier, unit files-fields 7/7, surface-data-binding 155/155 (golden regenerated, script only), web contracts 51/51, expected-red validate + run, preflight records/surface/typecheck/reachability/ci-evidence green. Local red, environmental (no Docker/lock): preflight `lock-observability` and one lock test in repository-hygiene (test 9); not touched by this change. The new browser spec ran green locally against a scratch PostgreSQL (all assertions, both widths); CI runs it in the composed job. Full CI green on 7cbb18ecb (run above); earlier runs were red on the focus-ring coverage test (fixed: global focus rule), the section-blocks golden (stylesheet), a filechooser race in my spec, and main's clock-dependent rental journey (fixed on main, merged).

## Screenshots
`docs/execution/screenshots/FILES-DROPZONE-1/after/`: record, edit, create at 1280 and 390, plus `images-only-square-*` (a Customize-built images-only field, empty). Round 1 retook them as real renders of the block (server markup, shipped stylesheet and script, real Chromium) around a record with an images-only "Image" and a documents "Photos" field; the whole application is not in the frame (no Docker here, so the PostgreSQL journey could not run). The old `before/` set was not a before (five of six were the after files) and is deleted; there is no before set.

## Owed
- **Remove attached file** and replace: no remove/detach route exists in document-http.ts or the platform; no remove button rendered, a full single-image field offers no replace. No write path added.
- Paste-to-upload not built (optional). Generic "Attachments" upload row in the Files panel keeps the plain button.
- Upload-before-save on create: FILES-STAGING-DESIGN.

## Fix round 1 (review VERDICT: FIX; commits 7b4c1cc12, then the two after it)
Code 7b4c1cc12; its controls renamed in the commit after; browser spec, journey and screenshots in the third.
1. Defect 1: `required` dropped; no picker in create mode or with uploads off. Tests: unit "nothing in the block can stop the record form from saving" (control `dropzone-picker-not-required`); browser `files-dropzone-page.spec.ts` runs `form.checkValidity()` and Save on a two-category field (red with `required` restored, run locally).
2. Defect 2: `createStoredList` (generation counter; stale answers wait for the newest), the tile goes only after a list is shown (`finishStored`, `withoutListed`), Dismiss of a failed tile calls refresh, Retry re-checks room. Tests: unit "stays when the list cannot be read" and "older list answer that lands last is ignored" (controls `dropzone-stored-tile-kept`, `dropzone-stale-list-ignored`); browser: 500 on the list after a 201 keeps the tile and the add tile hidden (red locally with the old behaviour).
3. Defect 3: before folder deleted (see Screenshots).
4. Note 6: built stored tiles cached by versionId; browser test counts two preview downloads for two versions across a refresh (red locally without the cache).
5. Note 8a-8e: words from `typeWords(types)`; per-category types and size on each option; 413 shows size words only over the limit; a saved record without an upload address shows "Uploads are not available right now." (no `data-files-fields`). Unit tests in files-fields.test.ts; browser test for category words and 413.
6. Note 8c (owner ruling): Customize screen has "Accepted types" (Documents and images / Images only (JPG, PNG)); the assistant's `addDocumentField` and `addUploadCategory` take `accepted: 'images'`; `documentFieldMembers` makes one category named after the field so the types are stated. Unit test builds the field through `patchFromForm` and renders the image square, wording and camera (control `dropzone-images-only-reachable`); the journey now builds "Image" images-only and asserts the square.
7. Note 10: message id, Retry/Dismiss `aria-describedby`; no `role=alert` on the tile and the status line only names the file; grid `tabindex=-1`.
8. Note 11: `uploadQueryParameters` and `CSRF_REQUEST_HEADER` exported from document-http.ts and used by the route; unit test feeds the script's `uploadParams` through the server parser (control `dropzone-upload-query-names`). The lane(2) regex is replaced by running the shipped `lane`/`retrying` (controls `dropzone-upload-concurrency`, `dropzone-busy-retry`).
9. Note 12a, 12d: Download link under each stored tile; the lower panel is "Other attachments and documents" when the record type has files fields.
Gates: tsc, eslint, prettier, unit files-fields 14/14, customize/draft units 79/79, surface-data-binding 155/155 (golden regenerated), browser spec 5/5 locally; all 10 controls reproduced red and restored locally (`check-expected-red.sh --run`). Preflight red only on `lock-observability` (no Docker) and records (report-only in build mode, other packets' claims). Not run locally: the PostgreSQL composed journey (CI). The first full run (47645151116) went red there: redrawing the tiles dropped the focus, so Enter opened no picker. Fixed in render() (focus kept), with a browser test red without the fix; the final full run above is green on that code.

## Fix round 2
Check 2 (docs/execution/reviews/FILES-DROPZONE-1-check2.md) found NEW 1: with uploads off (no scanner, or an archived record's edit form) there is no add tile, and `render()` returned early, so stored field files were never drawn. Merged origin/main first (one package.json conflict in the unit test list; kept both sides, order of reachability-producers.ts).
1. `render()` now always draws stored and local tiles through `gridChildren` (inside the tested script region); only the add tile and its `hidden` switch are skipped when there is none. Code and golden-renders regenerated (script only).
2. Tests: unit "stored and local tiles are drawn where uploads are off and there is no add tile"; browser `files-dropzone-page.spec.ts` "uploads off: a stored file is still shown, with its Download link" (red locally with the early return restored, green with the fix; 6 pass, 1 screenshot test skipped as before).
3. Control `dropzone-stored-tiles-without-add-tile` added to the expected-red manifest (11 entries).
Gates: tsc, eslint, prettier, unit files-fields 15/15, surface-data-binding 155/155 locally. Full CI green on 05e35ba1e (run above). Controls, all 11 FILES-DROPZONE-1 entries, via evidence.yml mode controls: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47653147126 green. Local `check-expected-red.sh --run` stops on another packet's postgres control (no Docker); CI covers ours.
Not done: check 2's small notes n1 (dropped-connection picture download keeps the icon) and n2 (status words) are left as mentioned-only.
