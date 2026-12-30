# OUTSIDE-1-A6 — The button that makes a record takes the files along

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-A6` from `packet/OUTSIDE-1-A5` 9fd1701639 (accepted). Row A6 of `OUTSIDE-1-SITE.md`, sections 11 (point 2) and 16. **Critical**: files, rights, a migration.

## Before code

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The button "makes a record from this one" (`documentGenerations`, `create`), widened once more. No new block, page or change kind. Tests stand on made-up types.

- **What carries it:** files fields and their kinds (`documentFields`, `documentCategories`); one question for "may open" and "may add" (`document_fields`); one for "fits here" (`document_file_policy`); "is it off" (`document_link_off`); the press of A5, its lock, its mark in the once-store, and the place where a press writes after its records are made (`afterCreates`).
- **What is new:** `files` on a button that is there: from which place (a files field, or one kind of it, of the record or of its lines) into which place of the new record or line; and what a press does when a file does not go: stops (start value) or goes on. Said by a change of its own (`kind: files`), like "what the answers become", so an older button can have it too. One function in the database, `carry_record_files`, called in the transaction of the press.
- **The link:** in `document_versions` a link and a version are one row, and signatures, customer links and emails find the record by the version. So the new record gets a row of its own (own link, own version number) on the same checked bytes (`document_blobs`), with a new column `carried_from` that names the row it came from. No byte is written again.
- **Migration 0440:** that column, that function, "undo this press" (`press_touched`), and the closed word `files` in both lists.
- **Files:** `created-files.ts`, `button-files-draft.ts`, `docgen-files.ts`, `customize-button-files-form.ts`, and one line in the shared places A5 touched.
- **Not built:** papers made here (PDFs) do not go; files into a built-in type only where a company put a files field on it; nothing for outsiders.
