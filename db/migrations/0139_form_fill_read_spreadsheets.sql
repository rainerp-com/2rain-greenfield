-- FILL-FROM-FILE slice s2a (docs/design-notes/FILL-FROM-FILE.md §4, §5; design read A14, A15).
-- A file dropped on "Fill from file" may be a CSV or an Excel workbook (.xlsx). Such a file is
-- READ: the spreadsheet worker parses it into tables by code, and the form fill copies cell
-- values exactly. It is never ATTACHED: only a 'read' stage may hold a spreadsheet, so no
-- record write can stage, claim or publish one, and platform.document_blobs keeps its
-- PDF/JPEG/PNG CHECK (0044) untouched, so a spreadsheet can never become a document version.
ALTER TABLE platform.document_upload_staging
  DROP CONSTRAINT document_upload_staging_content_type_check,
  ADD CONSTRAINT document_stage_content_type CHECK (
    content_type IN ('application/pdf', 'image/jpeg', 'image/png')
    OR (stage_kind = 'read' AND content_type IN (
      'text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')));
