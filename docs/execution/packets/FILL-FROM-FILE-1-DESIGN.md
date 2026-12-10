# FILL-FROM-FILE-1-DESIGN — a "Fill from file" button on every form: the AI reads PDFs, spreadsheets and photos and proposes values; a person saves

Status: DRAFT (design; needs a design read)
CI tier: none (docs only)

- Design: [`docs/design-notes/FILL-FROM-FILE.md`](../../design-notes/FILL-FROM-FILE.md). No product code, no migration written, no PR, no CI dispatched.
- Branch `packet/FILL-FROM-FILE-1-DESIGN` from `origin/main` `aae9fe1a`; every citation is on that tip, or on `origin/packet/AI-EMPLOYEE-DESIGN` where marked `AIE`.
- Tier: lighter checks (one design read, one review per slice) except §3 of the note (the AI sees and fills only fields the person may edit), which is Critical; s1 and s2 also touch `db/migrations/**`.
- Owner rules applied: building block (every form and pop-up through a compiled fill target, no per-form code); the AI proposes, a person saves; prohibitions are owner settings with a Recommended preset; in-app AI maximally capable (Try harder, several files, phone photos).

## Claims (for the build; the review tests these)

1. Every record create/edit form, line document and pop-up whose operation has a fillable field shows Fill from file, on by default; portal forms off by default (note §2).
2. Fillable set = rendered inputs ∩ `writableFieldIds` − assigned/derived/resolved − create-only on edit, behind the operation permission check; computed by one function the renderer also uses (note §3, C1, C2, C8).
3. The model gets no tools and no ERP rows; returned keys outside the set and invalid values are dropped (note §3, §6, C3).
4. A fill writes nothing; the form is an unsaved draft; Save is today's post (note §2, C5).
5. Spreadsheet numbers are code-parsed and copied by cell reference (note §4, C7).
6. Links: exact identifier fills; otherwise blank, flagged, Choose or Create new; never created silently; candidates read as the person (note §7, C6).
7. One shared `file-read` core, built by FILL s1, extended by AI-EMPLOYEE S5b (note §8).

## Slices

| # | Slice | Size | Tier | Migration |
| --- | --- | --- | --- | --- |
| s1 | `file-read` core + PDF/image fill of record forms and pop-ups; highlights, snippets, unsure, Undo fill, Try harder | L | Critical | yes: `read` stage kind |
| s2 | CSV/XLSX parser worker, `FileTable`, line tables, Import offer | M | Critical | yes: widen staging content types (`0044:27`) |
| s3 | Related-record matching (`resolveByName`), Choose, Create new | M | Light | no |
| s4 | Customize `setFormFill` (hide/add, hint, also attach), owner settings | M | Light (Critical if it creates `ai_settings`) | only if `ai_settings` is absent |
| s5 | Eval sets per business, field-by-field scoring, regression gate, speed | M | Light | no |

## Shared-block decision

One file-reading core, `file-read` (intake `read` stage + scan, type sniffing, `FileTable`, the adapter's tool-free `read()` call with structured output, a provenance record per value). **FILL s1 builds it first** (no separate FILE-READ-1 slice: s1 is the smallest consumer and already Critical with a migration); FILL s2 adds CSV/XLSX; **AI-EMPLOYEE S5b extends** it with DOCX/TXT, the text layer, OCR, chunking, run-scoped chat files, derived-text retention and the run taint flag reading the same provenance record.

## Decisions

- No overwrite of non-empty fields by default (setting).
- Default model `claude-haiku-5-5` low effort; Try harder `claude-opus-5-5`; s5 evals may move the Recommended default to `claude-sonnet-5-5`.
- Snippets are schema fields (citations cannot combine with structured output); the server checks value-in-snippet, and snippet-in-page once S5b's text layer exists.
- Fill route composed beside the assistant (`LOCAL_DEMO` today) and widens with it.
- Settings live in `ai_settings`; whichever of FILL s4 or AIE S1 lands first creates it.

## Owner questions (STOP-list d)

1. Files are sent to the model provider by default (Recommended: on). Confirm.
2. Haiku as the default "fast" model pending s5's scores. Confirm.

## Gates

- Docs only: `prettier --check` on both files; `scripts/check-records.sh`. No CI dispatched.

## Test it yourself (after s1)

- On the demo: open a new Purchase invoice, press Fill from file, drop a 2-page supplier invoice PDF: fields appear within seconds, highlighted; hover shows the snippet; Undo fill clears them; nothing is in the list until Save. Sign in as a role without the create permission: no button, and the route answers 403.
