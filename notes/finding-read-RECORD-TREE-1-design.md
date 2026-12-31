by READ-RECORD-TREE-1-design, 2026-12-31T04:05Z

REVISE at eb6a9cc0f8572f8dec3c65b5939b953080171f3b (the design, second read), for RECORD-TREE-1. Review: reviews/RECORD-TREE-1-design-2.md on claude/review-RECORD-TREE-1-design at 8956770273a1bb1c9bd3900e5946f1f4ac31da3b. Three musts; 2 and 3 touch slice 1:
1. (slice 6) Two roles with "no link, this tree" on engines look the same but give other records when their rules on machines differ: a hidden field shows. A rule is its link, its tree and that role's own links on the types above; "no link" must never be read as "reads them all".
2. (slice 1) "Never mixed" keeps a type of one company from standing under Item, Location or Party, which are shared. Let shared stand above, never below; the key of such a tree without a company. Or say it plainly and ask the owner. (My first read called "never mixed" needed; that was too strict.)
3. (slice 1) The switch has only a lock_timeout, no limit on how long the check runs, and every save waits behind it. Give the check a limit of its own.
Should, slice 1: run the check whenever the release live at that moment has not the same tree, also after going back and forward.
