Verdict: ACCEPT
09d5fc8056eec11b3e82d84852d4d22fdab2fec9

# BATCH-283, last difference b3fdd18bc..09d5fc805: the ended links in one question, nine unit parts, a second architecture job

Read with git only. No test was run, so every statement below comes from reading.

## Blocking
None.

## Filed (none is a fault a person meets today)
1. **The link-by-link comparison meets only simple rights.** `customer-link-days.test.ts` (about 1220-1290) compares answer and names with the original functions for the full person, for one who may not send (both sides empty), and for one with the role in this company alone, here and elsewhere. No person there has roles that read only their own records or with hidden fields (`page[4]` other than `[]`, so `page[2]`/`page[3]` are never filled), sends by the tick (`page[5].paper`), or lacks one disclosure or one list right (which should give 'changed'). The record says twelve sets of rights were compared by hand; that is not repeatable. `rightsAsOne` does cover each single right. Cure: three more `given` steps for `bothWays` in that test. It was the same before this difference, so nothing got weaker.
2. **The guard in 0393 reads only the judge's own text** (`surfaces|operations|physicalMapping`). It does not look at what the judge hands the cut design to (`document_path_unchanged`, `document_record_revision` -> `document_module_record_revision`), nor would it notice a later judge that finds a list or field by something other than its ID. I read both callees: today they use only `entities` and `relations`, by ID. `judgesAsOne` forgives which reading a copy has (whole, cut, named). A later migration that changes a judge or one of these callees must be read with this in mind.

## The six questions
1. **Can the cut answer more? No.**
   - The dangerous places are in `document_names_allowed`: a field missing from the live design is skipped, and a missing list falls back to the issued design. Both are looked up by `fieldId`/`queryId`, which stand as string values in the paper, so they are in `ids` before that link is judged. The pattern `^[a-z][a-z0-9.]*:[a-z]` takes in the whole ID grammar (`address.ts:64`).
   - `document_source_allowed`, `document_names_right`, the paper judge and `contact_version_stands` look up by ID only. Templates, pointers, permissions, role reads, customer links and relations are not cut. The types at both ends of a named relation are kept, which `document_path_unchanged` needs for the record between.
   - `document_record_query_granted` refuses when a list it depends on is missing. The caption accepts only lists without a read model.
   - `record_kept_from_roles` and `paper_kept_from_roles` get the whole design, never the cut one.
   - The move is worked out on the whole design (`page[9]`), otherwise asked of the whole again.
   - Rights read at once: the same joins and the same end marks as `document_granted`. 0025 allows no space in a stored right or resource, so two pairs cannot read as one. 'shared' has its own set. The direct read in `document_names_right` is unchanged.
2. **State from link A to link B: none leaks.** `link`, `v` and `a` are set to empty when nothing is found, and not used when there is no link. When B names more, live design, tables and issued design are cut again; when B's paper has another issued design, `made`, `page[7]` and 'issued' change together, so A-B-A reads again each time. A paper of the live design uses `page[6]`. A version without a release falls to the live design, as in the original. A link without a version names only its contact type and is refused as before. A type seen late is in `ids` before judging and in `types` before the name is asked. The name kept in `called` is keyed by type and ID, for one person and one company.
3. **IDs only as JSON keys:** none is looked up. The keys in `was` are compared with rows and their columns come from `compare` (values). `templateId`/`revisionId` are looked up in parts that are not cut. `leftOut` is compared only with text.
4. **Fallbacks:** `page[2]`/`page[3]` empty calls the original reading, and both judges that use them return before that when role reads are `[]`. A missing 'paper' calls the original `document_fields`; a stored "no" is JSON null and becomes NULL, so it is not mistaken for missing.
5. **Rights:** in the snapshot all helpers and copies are executable by `postgres` alone; `contact_links_ended` keeps `north_star_runtime`. SECURITY DEFINER and search_path of the copies are those of the originals. The readings without a search_path are called only from functions that set `pg_catalog,pg_temp`, name every function with its schema, and nobody else may call them: a caller's path cannot matter.
6. **Tests:** I made all 18 copies in the snapshot back into their originals by the same replacement: all 18 are equal, and the snapshot's page function has the text of the migration. `bothWays` now compares both names as well as the answer; `rightsAsOne` gained 'shared'. The new control (`b283-page-cut-to-its-papers`) removes the re-cut and must fail on that comparison. No assertion was removed or loosened.

## CI
- 599 unit files before and after, the same set, each once, now in nine parts. All are named in the producers.
- Architecture: the three long files left one suite and stand in the other; a new hygiene test asks that every file is in exactly one. The new job has the same steps, whole history, evidence file and 35 minutes; it is in `needs` of the roll-up and must be 'success' in `check-ci-results.mjs`, quick and full. No existing time limit changed.
- `CLASSIFIED` 2592 -> 2593 is the one new control.

## Not read
The times in `unit-part-seconds.json`, the measured seconds in the record, the bodies of `statement_capture_allowed` and `statement_header_json` (called unchanged, with nothing cut), and everything before b3fdd18bc.
