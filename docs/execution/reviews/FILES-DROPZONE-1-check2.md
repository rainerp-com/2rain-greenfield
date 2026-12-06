# FILES-DROPZONE-1 check 2 (Mythos narrow read)

```text
VERDICT: FIX

One finding blocks merge: NEW 1 below (stored field files are not shown at all where uploads are off).
It is not caused by fix round 1; it is in the original packet and my first review missed it.
Everything the round was asked to fix is addressed: D1, D2, D3, notes 8c, 6 and 11.

Checked: packet/FILES-DROPZONE-1 at 1b8f94a1b, fix round 1 = the five commits after d182823c7
(7b4c1cc12 code, 6a807afc4 control rename, b2d4da009 browser spec/journey/screenshots, 2f1739fe9 focus fix,
1b8f94a1b record). No main merge is in that range. Read-only, by reading a `git archive` of d182823c7 and
1b8f94a1b; nothing was run. File lines are the branch files at 1b8f94a1b.

DEFECTS FROM THE REVIEW

D1 (two-category field blocked Save) - ADDRESSED.
   apps/web/src/files-fields.ts:111-114: the category select has no `required`, and it is only emitted when
   the page can upload (`canUpload`), so not on the create form and not with uploads off.
   Tests: test/unit/files-fields.test.ts "nothing in the block can stop the record form from saving" (no
   `required` anywhere in the block; no picker in create or uploads-off);
   apps/web/test/browser/files-dropzone-page.spec.ts:107-133 runs `form.checkValidity()` and Save on a
   two-category field in a real browser. The control `dropzone-picker-not-required` puts `required` back
   and kills the unit test.
   The "Choose a category first." message still stops an upload with no category (surface-client.ts:1125).

D2 (stored upload could vanish; add tile came back on a full field) - ADDRESSED, all three scenarios.
   A (list fails after 201): surface-client.ts:872-876 `finishStored` and :1058-1063. The tile is marked
   done and stays; it is removed only inside the list subscriber after a list was shown (:1138-1143,
   `withoutListed` :871). A done tile still counts in `used()` (:964), so the add tile stays hidden on a
   full field. The status line says "added. The list could not be refreshed."
   B (two refreshes overlap): :854-868 `createStoredList` has a generation counter; an older answer is
   not shown and waits for the newest one. I checked the one way this could still lose a tile: a tile
   becomes "done" and calls refresh in the same step, so the newest list request always started after
   every done tile was stored. A list that is shown therefore contains every tile it removes.
   C (status 0, then Dismiss): :1111-1118 Dismiss re-reads the list, so a file the server did store appears.
   Related: Retry re-checks room first (:1107-1110).
   Tests: unit "stays on the page when the list cannot be read" and "older list answer that lands last is
   ignored" run the shipped script text between its two markers (not a regex on the source); browser spec
   :135-172 (500 on the list after a 201 keeps the tile and keeps the add tile hidden).

D3 ("before" screenshots were not before) - ADDRESSED.
   docs/execution/screenshots/FILES-DROPZONE-1/before/ is deleted; docs/execution/packets/FILES-DROPZONE-1.md
   (Screenshots section) says there is no before set and why. It also says honestly that the new "after"
   pictures are renders of the block alone, not of the whole application.

"Fix round 1" is recorded in docs/execution/packets/FILES-DROPZONE-1.md (last section, 9 items plus gates),
with the CI run 47647923475.

NOTES IN SCOPE

NOTE 8c (images-only from Customize) - ADDRESSED, generic.
   - Customize screen: apps/web/src/customize-screen.ts:1003 adds "Accepted types" with
     "Images only (JPG, PNG)" (`name="accepted"`, value `images`); :1381-1403 turns it into the category's
     content types. With no category typed, one category named after the field is made, because only a
     category can say "pictures only".
   - Assistant: packages/customization/src/ai-draft-kinds.ts:158 and :165 accept `accepted: 'images'` on
     addDocumentField and addUploadCategory; packages/customization/src/ai-draft.ts:1217 and :1243 pass it
     on; packages/customization/src/field-member-draft.ts:65-71 and :118-130 build the members.
   - The field then renders the image square because every accepted type is an image
     (files-fields.ts:88-91). Nothing is keyed to a field id, entity or module.
   - The server enforces it: a field that has a category refuses an upload without one
     (packages/postgres-provider/src/document-attachments.ts:650-657), and the category refuses a PDF
     with 415 (:683-687). So "images only" is not just a picker hint.
   - Existing fields and recorded changes: not affected. `accepted` is never stored. It is only an input
     to the drafting step; the stored member is the same shape as before (a category with `contentTypes`),
     and the member schema, patch.ts and apply code are not changed. With `accepted` absent or `files`,
     both drafting paths produce exactly the members they produced before (same ids, same three types, no
     extra category), so revisions of existing fields do not change and recorded changes replay the same.
     A two-type list is valid for the existing schema (packages/canonical-model/src/schemas.ts:3326,
     1 to 3 types). Older assistant selections without `accepted` still parse (the key is optional).
   - Tests: unit "a Customize-built images-only field shows the image square, wording and camera" goes
     through `patchFromForm`; the composed journey picks "Images only" in the real Customize form
     (files-dropzone-journey.ts:63) and asserts "Add image", `data-files-kind="image"` and the camera
     input (:171-174).

NOTE 6 (every refresh re-downloaded every picture) - ADDRESSED.
   surface-client.ts:959-961 and :973-977: each block keeps its built tiles in a Map by versionId and
   reuses them, so a refresh downloads nothing again. A version id is a fresh UUID per stored file
   (db/migrations/0060_generated_document_sources.sql:573-576), so two files cannot share a tile.
   If a picture download answers with an error, the entry is dropped and tried again on the next
   refresh (:993). Browser spec :175-207 counts two downloads for two files across a refresh.

NOTE 11 (shared upload parameter names) - ADDRESSED, server behaviour unchanged.
   apps/web/src/document-http.ts:12-26 exports `CSRF_REQUEST_HEADER` ('x-erp-csrf', same value) and
   `uploadQueryParameters`, which reads the same four names with the same defaults as the four lines it
   replaced (:232-239). apps/web/src/app-server.ts:160 compares the same header through the constant.
   No other line of document-http.ts changed. The unit test feeds the page script's own `uploadParams`
   through the server's parser and compares the header names; the control renames `retryKey` and kills it.
   Limit of that test: the page script still writes the names and the header as its own literals
   (surface-client.ts:879-885). The test holds the two together; they are not one shared constant.

NEW FINDINGS

NEW 1. DEFECT (blocks merge) - a stored field file is invisible wherever uploads are off.
   Where: apps/web/src/surface-client.ts:965-966. `render()` begins with `if (!addItem) return;`, before
   it draws anything. With uploads off the server emits no add tile (apps/web/src/files-fields.ts:120-125),
   so `addItem` is null and the stored tiles the list subscriber just built (:1138-1143) are never put on
   the page. Nothing else draws them: the old panel script only fills blocks inside
   `details[data-documents]` (:682, :702), and that panel now holds only the generic "Attachments" group
   (apps/web/src/component-registry.ts:4103).
   Scenario 1: an installation whose document gateway has no scanner (`scannerLabel` is null, so
   `uploads` is false at component-registry.ts:4109). Open a record that has a photo in a files field.
   The block shows the label, the help words and "Uploads are not available right now." and no file.
   Before this packet that file was listed in the Files panel with Preview and Download; now it is listed
   nowhere, so it can be neither seen nor downloaded.
   Scenario 2: the edit form of an archived record (apps/web/src/surface-runtime.ts:1452-1456 gives
   uploads only when the record is not archived): same empty block.
   Origin: the guard is unchanged since the original packet (same line at d182823c7,
   surface-client.ts:916). Fix round 1 did not add it and did not touch it.
   Not caught: the unit test "a record without upload ability shows the list and no add tile" checks the
   server markup only; no browser test loads a block with uploads off and a stored file.
   Smallest fix: in `render()` always draw the stored and local tiles and only skip the add tile and its
   `hidden` switch when there is none. Add a browser test: uploads off, one stored file, the tile and its
   Download link are shown.

Otherwise nothing new. I looked for: file to the wrong record, field or category; stored file hidden;
double attach; security.
   - Category and its rules are captured together when the file is chosen (surface-client.ts:1101-1106),
     so changing the select during an upload moves nothing. Retry keeps the same retry key.
   - New page data (`data-accept`, `data-limit-label`, `data-type-words`, option labels) is escaped on the
     server and reaches the page only as text. The new Download link is the existing `mode=download`
     address with the tile's own link and version.

Two small things, mention only:
   n1. surface-client.ts:988-998: if a picture download fails by a dropped connection (fetch throws, not an
       error answer), the cached tile keeps its icon until the page is reloaded; the retry-on-next-refresh
       at :993 only covers an error answer. The file is still shown with its name, Open and Download.
       Smallest fix: add a `.catch` that also drops the cache entry.
   n2. If an older list request fails while a newer one succeeds, the status line can read "added. The
       list could not be refreshed." although the tile was in fact replaced by the stored one. Words only.

COULD NOT VERIFY
- Nothing was run: no tests, no browser, no expected-red controls. CI run 47647923475 was not opened; I
  take "green at 2f1739fe9" from the brief. 1b8f94a1b after it changes only the packet record
  (checked: one file, docs/execution/packets/FILES-DROPZONE-1.md).
- NEW 1 was found by reading, not reproduced in a browser. I did not check how common an installation
  without a scanner is; the archived-record edit form is the other place it shows.
- The uploads in both browser tests are still answered by the test itself, so no test sends this script's
  upload to the real server. The new unit test covers the parameter and header names only.
- That the real Customize apply path accepts and activates a two-type category rests on the composed
  journey in CI, which I did not see run.
- Whether adding a category with the assistant's addUploadCategory also adds it to the field's allowed
  list was not re-read (existing behaviour, not changed in this round).
- The golden render file and the stylesheet diff were not re-checked character by character this round.
- The list still reads at most 20 pages (unchanged from before). This is the one remaining way the D2
  fix could drop a tile that is stored: a just-uploaded file beyond page 20 would lose its local tile
  without a stored tile replacing it. I did not check how many files 20 pages hold.
```
