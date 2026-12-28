Verdict: ACCEPT
0852509863a1f60b85a5458064d0d765957fe11b

Read: the difference 1a3a41007..0852509863 with git only. I ran no test. "Red without the cure" below is what the code and the tests say; the packet's own red runs are in its record.

No blocking point.

## The five points
1. **Scans lost when a page opens: cured.** Later scans are kept in the tab for that person and company, three minutes at most. The next page takes them in order or names them. The camera says "Read" only after a page answered. `scan-kept-clicks` holds the answer back and scans on: handheld, three at once, a page with no place, a person who leaves, the camera with "Several". The old code cannot pass it.
2. **One unit counted twice: cured.** The number goes along by scan and by button. `scan-units-clicks` covers the same unit twice, two units and a batch, on a made-up type and on lines with a number box. Control `scan-unit-once`.
3. **Codes past 200, and "more" told too much: cured.** `record_codes_of` leaves out what the person may not see before its limit, and finds one code by ID or text. The test has 201 units, takes off an unlisted one, and a buyer without stock rights reads "more: false". Control `scan-more-told`.
4. **The camera button: cured.** It is `openCamera` in `STEP_CATALOG`. `scan-camera-placed-clicks` turns it on, names it, puts one on another type's list, moves it and takes it off, all in Customize. No page or type is named in code.
5. **The filed points:** codes are looked up first in all companies (22 in the test); two receipts of one batch give one code; the camera no longer pushes a code out of a box or drops one silently. The file with two codes that differ by a space stays filed.

## New holes looked for, none found
- Tag of another company: only the person's own companies are asked, and each record is read as that person. A hidden record and an unknown code get the same words.
- Shared record pages: a press now uses the company the page's buttons were offered for. Before it had none. The right is asked in that company.
- Camera permission: every answer says `camera=()`; only `/scan-camera` allows it, and only where a company turned it on. The button reads and writes nothing.
- A bare page that waits for a yes takes no scan and says so. The yes is not pressed (tested on Archive).
- Pages of companies that do not use it: only the shared script and the stylesheet name differ in the ten saved pages.
- Tests: none dropped or weakened. Three suites are new (846 to 848). The other changed tests come with batch 283.

## Take along
- Lines without a number box remember scanned units only in the open draft. Save, open again, scan LABEL-7 again: it counts 2. The first scan does say that the number is kept nowhere.
- A company moves the camera button to one page or takes it off after that, then turns the camera on for a second type: the button comes back on every page. It is in the change they approve, but the comment says "one that was taken off stays off".
- A second "every page" camera button with another name can be published and never shows. Say so in the form.
- The last step of `scan-camera-placed-clicks` checks that the moved button left the list, not that it stands on its own page.
- "Gates" in the record still has the old list, without the three new files.
