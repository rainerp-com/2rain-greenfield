# FILES-DROPZONE-1 review (Mythos)

```text
VERDICT: FIX

Reviewed: packet/FILES-DROPZONE-1 at b1bf6bc52 against merge base 76414ec12 (origin/main), read-only.
Two code defects need a fix before merge (1 and 2), plus one evidence defect (3). The rest are notes.
Paths are on the branch; surface-client.ts lines are the branch file's lines.

DEFECTS

1. DEFECT - a files field with two or more categories blocks Save on the edit form and the create form.
   Where: apps/web/src/files-fields.ts:90-93 (the `picker`, `<select data-files-category-select required>`),
   placed inside `<form id="surface-record-form">` by apps/web/src/component-registry.ts:2072
   (renderFormFilesFields). The picker is emitted in every mode, including `create` and `uploads:false`.
   Scenario: in Customize, add a files field to any record type with categories "Front, Back"
   (customize-screen.ts:1380 splits on commas, so this is the normal way to get two). Open New or Edit for
   that record type and press Save. The browser refuses to submit: the category select is `required`, its
   value is empty, and the record form has no `novalidate`. A control without a name is still validated.
   On the create form the person is told to choose a category for a tile that is disabled.
   Not caught: the browser journey only uses zero and one category; the unit test checks the select
   markup outside a form.
   Smallest fix: drop `required` from the select (the script already says "Choose a category first."),
   and do not emit the picker when mode is `create` or uploads are off. Add a browser or unit assertion
   that a two-category field does not stop the record form from saving.

2. DEFECT - a stored upload can vanish from the page, and the add tile comes back on a full field.
   Where: apps/web/src/surface-client.ts:1003-1011 (`start`, the 201 branch) and :879-892 (`refresh`).
   Scenario A: the upload answers 201, then the list request fails (network blip, expired session, 5xx).
   The `catch` comment says "the tile stays shown as done", but the next two lines remove the local tile
   and redraw from the old stored list. The file is stored; the page shows no tile for it, says
   "name added", and on a one-image field shows the add tile again.
   Scenario B: two uploads finish close together. Their two list refreshes overlap and there is no
   "latest wins" guard (the old panel has one: `generation`, :691-699). If the older list answer lands
   last, the newer file's tile is removed while it is stored.
   Scenario C: an upload ends with status 0 (connection dropped after the server stored it). The tile
   shows "Upload failed. Retry". Retry is safe (same retry key, the server returns the first receipt),
   but Dismiss removes the tile without re-reading the list, so the stored file stays invisible until
   reload.
   Related: Retry does not re-check room. A failed tile is not counted, so a person can fill the field and
   then press Retry. The server refuses with "This file field or category is full." (migration 0060:563-568),
   so no harm, only a late refusal.
   Smallest fix: remove the local tile only when its refresh succeeded; add a generation counter to
   `refresh` and ignore stale answers; call `refresh()` on Dismiss of a failed item.

3. DEFECT (evidence) - the "before" screenshots are not before.
   Where: docs/execution/screenshots/FILES-DROPZONE-1/before/. Five of six are the same git blob as the
   "after" file: record-1280 (c41788f8), record-390 (cbe92a52), edit-1280 (0d18d673), edit-390 (d78f9bd7),
   create-1280 (b51ec30a). before/record-1280.png shows the new "Images and files" block.
   The packet record says they were taken on origin/main. Only before/create-390.png differs.
   Smallest fix: retake the before set on a tree without the block, or delete the folder and say so.

NOTES

4. NOTE - double attach and wrong target: none found.
   - Each tile has its own retry key, made once (surface-client.ts:1045) and reused by Retry and by the 429
     loop. The server maps the key to one upload id and returns the existing receipt
     (packages/postgres-provider/src/document-attachments.ts:627, :719).
   - Record and surface come from the server-rendered address; field id from the block; category is
     captured when the file is chosen, so changing the select later does not move an in-flight file.
   - The server re-checks field-belongs-to-record-type and category-allowed-for-field
     (document-attachments.ts:645-657), so a tampered field or category is refused.
   - Thumbnails: each tile's picture is fetched for its own link and version and written into its own
     element. I found no path that shows another record's picture.

5. NOTE - the 429 loop is bounded: 7 attempts, about 10.5 s of waiting in total (surface-client.ts:842-848),
   then "Upload failed. Retry". It ignores the server's Retry-After, which is harmless here. A status 0
   is not retried automatically.

6. NOTE (worth fixing soon) - every refresh downloads every stored image again, in full.
   Where: surface-client.ts:920-943 (`storedTile`), called for all fields of the page on every refresh,
   and refresh runs after every upload. There is no thumbnail size: `mode=preview` returns the whole
   file (up to 20 MB), which is then held in the page as a base64 string.
   Scenario: a field with 10 photos of 5 MB; adding 4 more re-downloads roughly 200 MB, one at a time,
   through the server's two read slots, which are shared by all users (document-http.ts:65), so other
   people's previews and downloads get "busy" answers meanwhile. Tiles also flicker back to the icon.
   Smallest fix: keep a Map from versionId to data URL (or to the built tile) and reuse it across
   refreshes.

7. NOTE - security: clean.
   - File names, server messages and labels reach the page by `textContent` and `setAttribute` only.
     The one `innerHTML` (surface-client.ts:862) writes a constant icon. Server-rendered label, ids,
     category names and the address are escaped (files-fields.ts).
   - data: URLs are made by FileReader from the chosen file or from the fetched preview and used only
     as `img.src`; an image cannot run script.
   - No CSP change. The page policy already had `img-src 'self' data:` (app-server.ts:240); the script
     hash is computed from the script.
   - `mode=preview` is the same server branch as `mode=download` (document-http.ts:43-44, :283-303):
     same `gateway.read`, same record and permission checks; only inline vs attachment differs. The old
     panel already linked to it. Responses keep `sandbox` CSP and `nosniff`. document-http.ts is not
     changed by this packet.

8. NOTE - generic: yes. Nothing is keyed to an entity, module or field id. Blocks are chosen by
   "files fields declared for this page's record type" (files-fields.ts:64-67). maxCount comes from the
   field; accepted types and size from the field's categories, with the platform defaults (PDF/JPG/PNG,
   DOCUMENT_BLOB_MAX_BYTES) only when the field has no category, which matches the server's own fallback.
   Small gaps:
   a. Help and error words are fixed strings, not derived from the accepted types (files-fields.ts:49-51,
      surface-client.ts:907). A PDF-only category would read "PDF, JPG or PNG" while the picker and the
      server take only PDF.
   b. With several categories the page uses the union of types and the smallest size limit for all of
      them (files-fields.ts:72-79), so it can refuse a file the chosen category allows.
   c. Because Customize always gives PDF+JPG+PNG, a Customize field named "Image" shows a page icon,
      "Add file" and "Up to 1 file, PDF, JPG or PNG" (see after/record-1280.png). The square is there;
      the image wording and camera are not reachable from Customize today. The record lists this as
      owed; the owner should know the ruling "image upload is a nice square" is only half met for
      Customize-built fields.
   d. A full storage quota comes back from the server as 413 ("The stored file quota is full.",
      migration 0060:562), and the page shows "Too large: limit is 20 MB" for it
      (surface-client.ts:1015). Wrong words for that case. Smallest fix: for 413 show the size words
      only when the file is over the limit, otherwise the server's message.
   e. component-registry.ts:2083-2098: if the form's record type has no related record page (`home`
      missing), a saved record's edit form shows "Save first, then add files". Wrong words for a saved
      record. Smallest fix: show the "Uploads are not available right now." note instead.

9. NOTE - create form: correct. In `create` mode no file input, no camera input and no
   `data-files-fields` address are emitted (files-fields.ts:99-101, :115-125), and the script only runs
   on `[data-files-fields]` roots. Unit test and control cover it. (The category select is the one
   thing wrongly emitted there: defect 1.)

10. NOTE - accessibility.
   Good: the add tile is a real `<button type="button">`, reachable by Tab, Enter opens the picker
   (tested); help text is tied by aria-describedby; progress is a `role=progressbar` with a name and
   value; the field status line is `role=status aria-live=polite`; Retry and Dismiss are named with the
   file name; without JavaScript the plain file input shows.
   Gaps:
   a. Error text is not tied to the tile's controls: the message `<p role="alert">` has no id and
      Retry/Dismiss have no aria-describedby (surface-client.ts:1032-1038). Smallest fix: give the
      message an id and point both buttons at it.
   b. Each failure is spoken twice: once by the tile's `role=alert`, once by the polite status line
      (`fail`, :967-974). Drop `role=alert` on the tile message, or do not repeat it in the status line.
   c. After Dismiss on a full field focus goes to the `<ul>`, which is not focusable (:1052), so focus
      falls to the page. Give the grid `tabindex="-1"`.
   d. The create-form tile is a disabled button, so Tab skips it; the "Save first" words are still
      readable as text. Acceptable, mention only.
   e. Without JavaScript the plain file input inside the edit form does nothing (it has no name and
      nothing posts it). The record's claim 6 "the form posts as before" is true, but the input is a
      dead control in that case.

11. NOTE - tests.
   - The browser journey answers every /documents route itself (files-dropzone-journey.ts:113-124), so
     no test sends this script's upload to the real server. By reading, the request matches the old
     panel's (same query names retryKey/fileName/field/category, CSRF header, raw file body), so I
     expect it to work, but nothing would go red if a parameter name were wrong.
   - The script "test" (test/unit/files-fields.test.ts, last case) is five text matches on the source.
     The control `lane(2)` -> `lane(9)` kills a regex, not behaviour: `lane(2)` could stay in the text
     while the queue is broken and the test stays green. Same for "retries 429": only the text
     `result.status !== 429` is matched; the browser journey does cover one 429 then success.
   - The case named "several categories ask for one by name and send it with the upload" checks the
     select markup only; nothing checks the category is sent.
   - No test for: label/category escaping, the 7-try give-up, refresh failure after 201 (defect 2),
     the uploads-off note on an archived record's edit form, hiding the tile at maxCount for a
     many-file field, drag and drop.
   - The other three controls (image detection, single-file picker, create tile disabled) do kill real
     assertions in the tests they name. I did not run them (no pnpm allowed).
   - Golden (test/fixtures/section-blocks-s1/golden-renders.json): 10 lines changed. Six change only
     the stylesheet hash (f1455d05 -> aa5f373a). Four also gain one unbroken insert of 13,359 characters,
     which is the new client script block. Checked character by character: after swapping the hash, each
     old line equals the new line with that one insert removed. Nothing else changed.
   - Not weakened: no existing test edited apart from adding the new unit file to two inventories and
     the test:unit list; one line added to the SURF001 allowlist for files-fields.ts (declared).

12. NOTE - the old collapsed "Files" panel below the new block: intended, not a second upload path for
   field files. renderDocumentSection (component-registry.ts:4084-4111) now puts only the generic
   "Attachments" group (`data-field=""`), document templates and Generate PDF in it. Its upload sends
   no field, so it cannot attach to a files field. Side effects the owner should know:
   a. Files attached to a field are no longer listed in the Files panel, and the new tile links only to
      Preview (opens in a new tab). The Download link those files had before is gone. Smallest fix: add
      a small Download link under the tile name (mode=download already exists).
   b. "No files yet" is gone for field blocks; with uploads off and no files a field shows only the
      "Uploads are not available right now." note.
   c. The panel's own Attachments upload is still the plain "Choose file" + "Attach" button; the record
      lists that as owed.
   d. On a record type with files fields, two headings now read "Images and files" and "Files". The
      owner may want the lower one renamed (for example "Other attachments and documents").

COULD NOT VERIFY
- Nothing was run: no pnpm, no browser, no tests, no expected-red controls. All findings are from reading
  code at b1bf6bc52 and looking at the committed screenshots. CI run 47639030535 was not opened.
- Defect 1 was not reproduced in a browser; it rests on standard form validation of a `required` select
  with an empty value inside a form without `novalidate`. The script's own submits use `requestSubmit`,
  which validates too; I found no `form.submit()` that would skip it.
- Checked and fine, by reading db/migrations/0060_generated_document_sources.sql:514-581: attaching a
  file does not rewrite the record, so uploading on the edit form does not make the form's
  expectedRevision stale; and the server enforces the field's own maxCount ("This file field or category
  is full."), so the page's count is not the only limit. Neither was exercised by a test here: the
  browser journey answers the upload itself.
- What the server answers when Retry is pressed while the first attempt with the same key is still
  being processed.
- That a record type created wholly in Customize gets a documents binding naming its record page (the
  server requires it, document-attachments.ts:886-897). The journey only adds fields to first-party Item.
- I did not fetch; the local origin/packet ref already equals b1bf6bc52. If origin/main moved since
  76414ec12 I have not seen it.
```
