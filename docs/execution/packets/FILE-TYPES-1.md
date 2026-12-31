# FILE-TYPES-1 — which files are taken

Status: BUILT, read twice (REVISE at `e49fad04ae` and `340c7286e8`), all musts and shoulds cured; the last difference read ACCEPT at `4646c0e62e`. The second half of FILE-ROOM-1 (its part C), which takes this in and is read with it.
CI tier: pull request
Branch `packet/FILE-TYPES-1` from `e97877a200` (FILE-ROOM-1), with `b3661a3fc1` (FILE-SEARCH-1) for the ZIP reader and the closed worker.

## RULE ZERO
The check asks what a file is, never where it hangs: no record type, page or block is named. It is code behind the files field and the files of a record, which stand on every type a company makes. Nothing is open to a person until FILE-ROOM-1 connects it, except that more PDFs pass where PDFs are taken today.

## What is built
`packages/postgres-provider/src/document-file-check.ts`:
- `validatePdf(bytes: Uint8Array, signal?: AbortSignal): Promise<number>`: the pages.
- `validateOfficeOrText(bytes: Uint8Array, named: { contentType: string; fileName: string | null }, signal?: AbortSignal): Promise<OfficeOrTextContentType>`: .docx, .xlsx, text/plain or text/csv. The bytes choose; between text and CSV the name or the declared type does.
- `checkFileName(fileName: string | null, contentType: string): void`: the ending must fit the content, also for PDF, JPEG and PNG. `validateOfficeOrText` asks it itself; `fileTakenIn` of FILE-ROOM-1 is to ask it for the others.
- All throw `FileCheckRefusal` with a `code` and a `message`: one sentence for the person, with the cure.

Each file is looked at in a process of its own (`inClosedWorker`): no environment, only pipes, `prlimit`, a clock. No new library.

## How a PDF is checked
Every parsed object is looked at: open, packed in an object stream, and those of older saved versions. Bytes of pictures are not searched for words.
That is only enough if nothing hides from the parser. So every place in the file that says "5 0 obj" or "trailer <<" must be one the parser read; in a picture, a text or a comment it is refused, however much room stands between. The file must start from a table that was read. The bytes 0x80 and 0xFF, which Chrome may take for room, hide nothing. An object stream is known by its keys as well as its type, is packed in one way only, and has nothing between its objects.

### Refused before, taken now
| What | Why it may |
|---|---|
| Two chance bytes `/A` in a picture | They are no object |
| `ObjStm`, `XRef`, `XRefStm` | Unpacked with a limit, and looked at |
| `Prev`, saved more than once | All versions are looked at |
| `Annots`, `Annot`, `A`, `URI` | Links to a page, http(s), mailto, tel, sms, ftp. `file:`, `\\server`, `javascript:` and others are refused |
| `OpenAction` that names a place | LibreOffice and TeX write it in every file. Whatever acts, also a web address, is refused |
| `AcroForm` without a program | An empty one stands in many files; signed papers have one. XFA, scripts, sending, reading in and emptying are refused |
| A signature, notes, marks on a page | Nothing in them acts |

Refused as before: scripts, start actions, `AA`, Launch, other files, files inside, XFA, sound, film, encryption. New: 3D, screens, hiding, layers that change, `Print` and `Save` from a link, data of a stream in another file.

### Limits
100 MiB; 5,000 pages (as the search reads); 500,000 objects and 8 million values, for a tagged manual has 50 to 100 objects a page; 64 deep, as before; object streams 32 MiB each and 128 MiB in all. Up to 512 KiB a file gets what it got before (1 GiB of addresses, 4 s of work, 5 s of the clock; heap 192 MB instead of 96), above that 3 GiB, 45 s, 60 s and 1 GB.

## Word, Excel, text
- The name: a text called .hta, .bat or .js is a program, so the ending must be .txt, .text, .log, .md, .csv, .tsv, .docx or .xlsx, as the content is. No ending may stand.
- Read in one way only: an attribute said twice, a part in UTF-16, a field with words that Word leaves out, or a part the list does not name, is refused.
- ZIP: 10,000 parts, 512 MiB unpacked, a part over 1 MiB at most 200 times its packed size. Every part is unpacked once. One directory, at the end; each part has the same name in both places.
- Refused: macros, OLE and ActiveX, apps of the web, programs, web pages and RTF under any name, DDE in fields and cells, fields that fetch a picture or text, templates, whatever is fetched from outside without asking, links as in a PDF. A workbook behind a chart is checked too, one step deep.
- Taken: links to another workbook, for Excel asks first.
- .doc and .xls: "Save it as .docx or .xlsx, then add it again." With a password: says so.
- Text and CSV: UTF-8, with or without its mark. UTF-16 and Windows-1252 are refused with the cure; "CSV" of an older Excel is one. No NUL or other control signs. What a browser would take for a page is refused.

## Measured, 31 December, in the sandbox
| File | Clock |
|---|---|
| Scans, 98 MB | 0.4 s |
| Tagged manual, 1,000 pages, 65,000 objects | 2.3 s |
| Tagged manual, 4,000 pages, 330,000 objects | 12 s, 570 MB of memory |
| Usual papers, Word and Excel files | 0.04 to 0.2 s |

Tried by hand and taken: PDFs of Chromium, LibreOffice and ReportLab, Word and Excel files of LibreOffice, python-docx and openpyxl. Not tried, for none is here: files of Word, Excel and Acrobat themselves.

## Controls
`test/unit/file-check.test.ts`, 16 tests. Each danger in a PDF is tried open, packed, in an older version and packed in an older version. Each hole that a read named has its own case. Taken out one at a time, each turned its own tests red: every object seen; all versions kept; asked again at the end; nothing between packed objects; small letters in `#4a`; the ZIP's two names; fetched from outside. The cases of the read were run against the code before the cure: each passed there, but for a part of "0 bytes", which its checksum refused already. Two controls of DOCS-1 name the new place of the same limits.

## Not covered
- A field whose kind or address is made by a field inside it at the moment it opens. Word has DDE off since 2017.
- Links beside the file (`..\x.exe`), and data connections of Excel, which asks first.
- What stands between the list and the first object of a packed stream.
- A CSV cell that begins with `=`: it is kept as written, and Excel asks.
- What a picture or a font does to a faulty reader: that is the virus check.

## Small choices, for the owner to change
1. A link to a file on somebody's own computer refuses the whole file, with a sentence that says so.
2. A form without a program is taken.
3. A Word file made from a company's own template is refused: save it as PDF, or set its template to Normal.
4. A Word file with a picture that is fetched from a web page, as text pasted from one often has, is refused with the cure.

## What a person can do now
Add the manual that a maker sends as PDF, with its links and scans. Once FILE-ROOM-1 is in: also a Word or Excel file. Try it: write a page in LibreOffice with a link, save it as PDF, add it to any record.
