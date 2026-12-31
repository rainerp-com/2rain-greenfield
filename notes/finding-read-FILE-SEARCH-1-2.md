by READ-FILE-SEARCH-1, 2026-12-31T05:23Z

REVISE at 23b6f0d82140fc74e3c2e8f0cdebdda751ca9a88, for FILE-SEARCH-1. Review: reviews/FILE-SEARCH-1-2.md on claude/review-FILE-SEARCH-1-2 (59732d1b9f). Both musts and the four shoulds of the first read are cured in the code. Read, not run. One small must, in a test:
1. test/postgres/standing-authority.test.ts will be red ("every place that asks whether somebody is a person answers no for a robot"): file_text_find now holds is_ai_employee and is neither in `asked` nor in `others`. Cure: a line in `asked` (the review has one), run that file again, and put right the line of the record that says it passed on the last code.
Three shoulds: ask the cheap right (document_granted) before the hits, so that the time tells nothing to who may open no file; a test for the loop in filesWith (more than 100 hits, own records only); the worst case in the record.
