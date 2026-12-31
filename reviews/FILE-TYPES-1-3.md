Verdict: ACCEPT
4646c0e62e424ac841ea9387e856d7e7913fe72d

Read: the difference since 340c7286e8 and nothing before it, by git only. Nothing was run; each case was followed through the code by eye. What Word does with a file is my knowledge of it, not tried.

**In short:** both musts are cured in the code, and so are the seven shoulds. No must is left. One way round the field check remains (should 1). It gives nobody more than the limit the record already states, but it is one line to close. RULE ZERO holds: no type, page or trade is named. No migration, right, login or table is in the difference.

## The two musts
1. **Links in UTF-16: cured.** `plainXml` is asked before `checkLinks` for every `.rels`, and for `[Content_Types].xml`; `_rels/.rels` goes the same way in the loop, before `mainKind` reads it. The test has the file without its mark, and beside it the same links in UTF-8, refused for the template itself.
2. **Words of a field: cured as asked.**
   - Any tag that opens inside `instrText` is refused. An empty `<w:instrText/>` is not caught by it, for `walkXml` closes it at once.
   - Each field has its own words, across the fields inside it. `since` is the begin of the outermost field still being read, so words left out after an inner field are refused.
   - `HYPERLINK {SET a 1} "ms-msdt:/id"` and `D{SET a 1}DEAUTO` are read whole, once joined and once with room between.
   - I looked for a begin, separate or end in a part Word leaves out that would shift the stack. While a field is being read it is refused; after that it only adds or takes away a field whose words are finished.

## The shoulds
All seven are cured: SVG with `<!DOCTYPE`, names with room in the ending, `\"` in a tip, types with something after them, one backslash before an address, another `TargetMode`, and trailers reached by `/Prev`. A name with room cannot turn into a program's on the way: the room at the end is taken off before the question, and FILE-ROOM-1 refuses a long name and does not cut it after the check.

## Does it refuse a usual file without need?
I found none that is usual. These pass: a table of contents, index entries (a field with no result), an IF with a field inside, a text box written twice, and `HYPERLINK "mailto:{MERGEFIELD Email}"` or one made wholly by a field. One rare case is new: a text box that has a field of its own and stands in the words of an IF, not in its result, is refused as "hidden". The sentence says to print it to PDF, which helps.

## Shoulds (none holds up the join)
1. **A tip made by a field hides the address after it.** `HYPERLINK \o {QUOTE "tip"} "ms-msdt:/id"`: joined, the words are `\o "ms-msdt:/id"`, so the address is taken for the tip and not asked. Word puts `tip` there and reads the address as the address. `\l` and `\t` do the same. No must, because `HYPERLINK {QUOTE "ms-msdt:/id"}` is simpler, passes too, and is named under "Not covered"; it also needs a click. Cure: in `settle`, ask a third time with a word in the place of each inner field (`words.join(' x ')`). `x` passes `isPlainLink`, so a mail merge is not refused by it. Test it beside `\o {SET a 1}`.
2. **The leave for SVG goes by the type alone.** A part `word/header1.xml` that calls itself `image/svg+xml` may have a `<!DOCTYPE>`, and with it words of its own that `checkFields` does not see. Office refuses such a part, as far as I know. Give the leave only where the name ends in `.svg` too.
3. **Older than this difference, for whoever takes the next small piece:** `checkFields` reads `instrText` only. Whether Word also reads plain `w:t` between begin and separate, or `delInstrText` (a deleted field in a file with changes kept), I could not try. If it does, DDE can stand there. Try it in Word first, then collect those words too.

## Do the tests fail for the reason they name?
Read against the code, yes. The two new trailer tests have a right `startxref`, so `startsAt` lets them by and only `dictionaryFollows` refuses them. The older two are still refused by both, which does no harm. Nothing proves `plainXml` on `[Content_Types].xml` by itself; without it such a file is refused as no Office file, so nothing is open.

## For the owner, in plain sentences
Nothing to decide. To know: a link in a Word file whose address is put together by another field at the moment it opens is not checked. The file is taken, and the link acts only when somebody clicks it.
