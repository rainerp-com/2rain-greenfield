Verdict: REVISE
340c7286e86a70b32cd72a06e3387695de0f1922

Read: the difference since e49fad04ae and nothing before it, by git only. Nothing was run: each hole is followed through the code by eye, so each needs its red test first. What Word does with such a file is my knowledge of it, not tried.

**In short:** of the five musts, 1, 4 and 5 are cured. 2 is cured as it was written, but the same list of links can still be hidden in another way. 3 is cured for the cases it names, and three small changes get round it. Two musts are left, both small. RULE ZERO holds: no type, page or trade is named. No migration, right, login or table is in the difference.

## The five, one by one
1. **Names: cured.** Capitals, dots and spaces at the end, and signs that do not show are seen to. FILE-ROOM-1 at 4bdd7f15fd asks `checkFileName` for PDF and pictures too.
2. **Attributes: cured** in `walkXml` and by `once`, for `xmlns:*` and for a second prefix, in the types and in both lists of links. What is left is must 1 below.
3. **Fields: not whole**, see must 2 below. The part in UTF-16, the second prefix, one prefix for two namespaces and the fetching fields are cured.
4. **Pages inside: cured**, by the kind of link and by the type, in the list and at the part.
5. **The far trailer: cured** twice over: `dictionaryFollows` has no window, and `startsAt` asks that the start was read.

## Musts
1. **A list of links in UTF-16 is still not looked at.** `checkPart` sends a `.rels` to `checkLinks` and returns before `plainXml`. `zipText` refuses UTF-16 only when it begins with its mark. Without the mark, a UTF-16 text of plain letters is valid UTF-8 with a zero after each letter: `walkXml` then finds a tag called `\0R\0e\0l...`, no attribute, and no refusal. So `word/_rels/settings.xml.rels` written so, with an outside `attachedTemplate`, passes: the attack of the old must 2. XML readers commonly know UTF-16 without its mark by its first bytes (`3C 00 3F 00`). `plainXml` refuses zeros for this very reason, only not here.
   Cure: `plainXml(bytes)` before `checkLinks`, and the same for `[Content_Types].xml`. Test: that file, in UTF-16LE without a mark; the present test has the mark and is a header, not a list of links.
2. **The words of a field can still be broken up or taken out of sight** (`checkFields`).
   - **Inside one `instrText`.** `<w:instrText>D<x:skip>q</x:skip>DEAUTO c:...</w:instrText>`, with `x` ignorable. Only a field tag is asked for its prefix, and `x:skip` is none; `taking` stays true, so the words read `DqDEAUTO`. Word leaves `x:skip` out with what it holds, and reads `DDEAUTO`.
     Cure: refuse any tag that opens while `taking` is true. A usual file has only text there.
   - **After a field inside the field.** The end of the inner field sets `since = null`, though the outer one is still open. From there on nothing asks what stands around: `begin, begin SET a 1 end, <x:skip><w:instrText>q</w:instrText></x:skip>, DDEAUTO ..., end` reads `qDDEAUTO`.
   - **The same, with no hidden words.** `begin HYPERLINK begin SET a 1 end "ms-msdt:/id" end` is judged in pieces: `HYPERLINK` without an address, `SET a 1`, and `"ms-msdt:/id"` without a kind. All pass, and so does `"\\\\server\\x"`. The record names only DDE put together from fields as not covered, not this.
     Cure for both: keep a stack. Each field has its own words from its begin to its `separate` or end, across the fields inside it; `since` goes back to the outer field's when the inner one ends. Where an address or the kind itself is made by an inner field, either refuse it or say so under "Not covered".
   Test: each of the three, beside the same file without it.

FILE-ROOM-1 has 340c7286e8 in (4bdd7f15fd), so the cure must go there too.

## Does it refuse a usual file without need?
Mostly not. A table of contents (its result is not read as words), whole fields in both halves of a box, `customXml` in UTF-16, a PDF opened from a table or a stream table, and a font called AA all pass. Four cases to look at:

1. **Should: a drawing in SVG.** `plainXml` is now asked of every part whose type ends in `xml`, and `image/svg+xml` does. Drawing programs write `<!DOCTYPE svg ...>` at the top of an SVG. If Office keeps the picture as it was, which I could not try, a report with such a logo is refused as "hidden". It was taken before. Leave `image/svg+xml` out of the `<!DOCTYPE` question, and test it.
2. **Should: a name with a dot and words after it.** "Letter to Mr. Smith" or "Offer No. 4 Miller & Co. Ltd" without an ending is refused, as " smith" is taken for one. An ending with a space inside starts no program: let it pass, as figures do.
3. **Should: a tip with quotes.** `HYPERLINK "https://..." \o "say \"hi\" note: x"` is cut at `\"`, and `note:` is then taken for an address. Let the quoted pattern step over `\"`.
4. **For the owner to know:** text pasted from a web page often brings `INCLUDEPICTURE "https://..."`. Such a letter is now refused, as the first read asked, with a sentence that helps.

## Other shoulds
1. **Types with something after them.** `/xml$/` does not match `...header+xml; a=b`. A part with such a type and another ending than `.xml` was looked at before (`/wordprocessingml/`) and now is not. Ask for `xml` anywhere in the type.
2. **One backslash before an address.** `HYPERLINK "\ms-msdt:/id"` passes, for `isPlainLink` sees no kind behind the `\`. As I remember it, Word takes a single backslash in a field away. Read `\\` as `\` and leave out a single one before the link is asked.
3. **`TargetMode` with another value** than External or Internal is taken for Internal. Refuse it.

## Do the tests fail for the reason they name?
Read against the code, yes, with these exceptions:
- "far away" and "behind a comment": their `startxref` points at the hidden table, so `startsAt` refuses the same file with the same code. Without `dictionaryFollows` both stay green. Let `startxref` be the right one, and reach the hidden trailer by `/Prev`.
- "a part in UTF-16" is refused because its mark is no UTF-8; the question for zeros is proven by nothing. Must 1's test does that.
- "a part of nothing that holds something" was refused before by its checksum. The record says so itself.

## For the owner, in plain sentences
Nothing new to decide. Two things to know: a text file is taken only with an ending of a text (.txt, .text, .log, .md, .csv, .tsv) or with none; and a Word file with a picture that is fetched from a web page is refused until it is saved as PDF or the picture is put in.
