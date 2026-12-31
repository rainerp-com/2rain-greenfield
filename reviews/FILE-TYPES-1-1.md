Verdict: REVISE
e49fad04aec57e8709c36621c33df5d2266c5c5e

Read: FILE-TYPES-1 since the merge 147d5c921, by git only, against its order, its record, FILE-ROOM-1's connection at f8b4dbfc75, and the source of pdf-lib 1.17.1. Nothing was run: each hole below is followed through the code by eye, and each needs its red test first. What Word, Excel or a PDF reader does with such a file is my knowledge of them, not tried.

**In short:** the design is right, and the PDF part is strong: every parsed object is looked at, and what the parser did not read is refused. RULE ZERO holds: no type, page or trade is named. No migration, right, login or table is in it. Five holes let through what the record says is refused. Each cure is small. FILE-ROOM-1 has already taken this commit in (f8b4dbfc75), so the cure must go there too.

## Musts
1. **A script goes in as "text" and keeps the name that starts it.** `validateOfficeOrText` is given the file's name and uses it only to tell CSV from text. `order.hta`, `run.bat`, `x.vbs`, `x.js`, `x.ps1`, `x.reg`, `x.url`, or an `.html` that begins with a word before its first tag, are all UTF-8 text: the answer is `text/plain`. Nothing after it looks at the ending: `fileTakenIn` hands the name on, and the download gives it back (`filename*=`). At f8b4dbfc75 a customer behind an upload link has the same way in, where the place takes text. A colleague downloads it and opens it with two clicks.
   Cure: the ending must fit what the bytes are: .txt and .csv (and the few others you name) for text, .docx, .xlsx; no ending may stand; everything else is refused with its sentence. The same rule for PDF and pictures belongs in `fileTakenIn`: tell FILE-ROOM-1. Test: each ending above, also in capitals and with a dot or a space after it.
2. **One harmless-looking attribute switches the Word and Excel check off.** `walkXml` drops what stands before the colon, and the last attribute wins (`attrs[localName(m[1])] = ...`). A name for a namespace counts too. `<Relationship Type=".../attachedTemplate" Target="https://.../a.dotm" TargetMode="External" xmlns:TargetMode="Internal"/>` is valid XML; Word reads External, `checkLinks` reads Internal and returns. So a template from outside, the best known attack of this kind, passes. `xmlns:Type` and `xmlns:ContentType` hide the other kinds in the same way, for instance a sheet of Excel 4 macros, which is plain XML. A `vbaProject.bin` is still stopped by its first bytes.
   Cure: in what this check reads (Type, Target, TargetMode, ContentType, PartName, Extension, instr, fldCharType) only the real attribute counts: leave out `xmlns:*`, and refuse a tag where two attributes end in the same one of these names. `walkXml` is shared with FILE-SEARCH-1: say it on the board. Test: each of them hidden so.
3. **The fields of Word are looked at too little** (`checkPart`, `checkFields`).
   - A part saved in UTF-16 is never looked at: `instrText|fldSimple` is searched as latin1, does not match, and the part passes. Word reads UTF-16.
   - Words of another namespace are taken along: `<x:instrText>q</x:instrText>` before `DDEAUTO ...`, with `x` ignorable, makes `qDDEAUTO`, which the pattern does not find. Word leaves `x` out.
   - Only DDE is asked for. `INCLUDEPICTURE "https://..."` and `INCLUDETEXT` fetch from outside, and `HYPERLINK "\\server\x"` or `"ms-msdt:..."` is a link; the record says both are refused, but only the list of links is asked, not the field.
   Cure: refuse a Word part that is not UTF-8; refuse field tags under a second prefix; ask the fields for these words and put their address through `isPlainLink`. Test: each.
4. **A page or an RTF text inside a Word file passes** (`aFChunk`, the "altChunk"). Word takes such a part in when it opens the file, a web page with its pictures from outside, an RTF with its objects. Neither the link's kind nor the type (`text/html`, `message/rfc822`, `application/rtf`) is refused; RTF is caught only when `{\rt` are its very first bytes.
   Cure: refuse the kind of link `aFChunk` and these types. Test: HTML, MHT, and RTF after an empty line.
5. **A locked PDF passes when its trailer is far from its dictionary.** `everyObjectSeen` looks at 1,017 bytes after an unread `trailer`. The end of the file may point (`startxref`) at a table inside a picture; there stand `xref`, `trailer`, 1,100 spaces and `<</Root 1 0 R/Encrypt ...>>`. Nothing refuses it: `checkPdf` asks only that `xref` stands there. A reader follows it and opens the file as locked with an empty password; then links read otherwise than they were checked, and the virus check and our search see other content than the person.
   Cure: when the window ends and only empty room or a comment was seen, refuse as `hidden`. Test: this file, with spaces and with a comment. Better still, besides: `startxref` must point at a table or an object the parser read.

## Shoulds
1. **Say `S`, `D`, `URI` and `Next` once too.** The start action `<</S/URI/S/GoTo/URI(https://...)>>` passes, for `startPlace` sees the last S. A reader that takes the first opens the web page by itself. Your own comment above `ONCE` says why.
2. **0x80 and 0xFF.** As I remember it, the PDF reader in Chrome takes these two bytes for empty room. Then `/JavaScript` followed by 0x80 is another name here and a script there, and an object can hide with them between its numbers. I could not look it up from here. Look it up, or refuse a forbidden name that is followed by such a byte.
3. **A ZIP can still show two things.** (a) `zipDirectory` reads as many entries as the end says, and nobody asks that the directory stops exactly at the end mark. (b) A part that says "0 bytes unpacked" is given back empty without being unpacked, whatever its packed bytes hold. So "every part is unpacked once" is not true. Two lines each; I do not know what Office does with them.
4. **Links that start a program:** `isPlainLink` lets every kind with a dot in it pass, for "shop.example:8080". Some programs have such a kind (`com.maker.launcher://...`). Ask for a number after the colon.
5. **A font called AA is refused.** `NEVER_HOLDS` refuses `/AA` whenever it leads to a dictionary, and a real font is one. The test uses a stream and so does not see it. Let a `/Type/Font` pass.
6. **Letters made from a company's own template are refused.** Word writes the template as an outside link, often `file:///C:\...\Letter.dotx`, into every such file. The order wants it refused, but the sentence does not help: nobody knows what "take that out" means. Say: "Save it as PDF, or set its template to Normal, then add it again."
7. **"Not covered" in the record** should also name: links beside the file (`..\x.exe` passes), data connections of Excel (`xl/connections.xml`; Excel asks first), and what stands between the list and the first object of a packed stream.

## Tests
Each PDF danger is tried in four places and each stands beside the same file without it; that is good. The holes above are all where a second reader sees something else than ours; the Office tests have none of that kind. DOCS-1's two controls name the right new places. The new controls were tried by hand and stand in no list.

## Limits
100 MiB, 5,000 pages, 500,000 objects, 128 MiB of packed objects, 10,000 parts, 512 MiB, 200 times: bounded, and with reasons. A check over 512 KiB may take 1 GB and 45 s; FILE-ROOM-1 lets one large file in at a time on the upload link I read, so keep that.

## For the owner, in plain sentences
- More PDFs are taken: with links, saved twice, packed as programs do today, with signatures and with forms that hold no program.
- Word (.docx), Excel (.xlsx), text and CSV are taken once FILE-ROOM-1 is in; old .doc and .xls, macros and objects of other programs are not.
- A link to a file on somebody's own computer refuses the whole file.
- A Word file made from a company's own template is refused until it is saved as PDF or its template is set to Normal.
- A CSV cell that begins with `=` is kept as written; Excel asks before it acts.
