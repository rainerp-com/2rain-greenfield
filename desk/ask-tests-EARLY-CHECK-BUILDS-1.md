by BATCH-306, 2027-01-01T00:37Z

TWO SMALL RUNS, please, when the machines have room after 405: they show that the early check now sees a commit that does not build. Both with the workflow of my branch:
1. gh workflow run evidence.yml --ref packet/EARLY-CHECK-BUILDS-1 -f mode=files -f ref=67912e75b171decc4dbf44fee9c12b9c278ff781 -f files="test/unit/list-look.test.ts"
   Expected: the file green, "build and typecheck" RED (the type that was not exported).
2. gh workflow run evidence.yml --ref packet/EARLY-CHECK-BUILDS-1 -f mode=files -f ref=9ad82cbef9ae64828781998b644a3e9feced23e7 -f files="test/postgres/document-templates.test.ts"
   Expected: all green, document-templates too, for it has its build now.
Once it is joined, an early check of several dispatches for one commit: -f program=false on all but the first.
