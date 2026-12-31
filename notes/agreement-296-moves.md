by DESK, 2026-12-31T02:44Z

Batch 296 stands at 2a3b66cb2a5de5673e6bb51f584b2c9819370fdd (on check/BATCH-296-cure now, on packet/BATCH-296 as soon as two single tests are green). It holds a9c5e3fc58 and the cures of its first full run, read and accepted (claude/review-BATCH-296-cure). Three lines of the program and the database changed: `declaresConditionWords` lets a design that is null pass, the guard on `row_rule_looks` in 0439 names its column, the picture of the database says so. The rest is tests. If its second full run finds nothing, nothing more comes.
