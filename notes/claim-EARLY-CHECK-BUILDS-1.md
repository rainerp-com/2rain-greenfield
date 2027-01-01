by BATCH-306, 2027-01-01T00:30Z

BATCH-306 takes open early-check-builds and open memory-of-type-check-and-build as one piece, on packet/EARLY-CHECK-BUILDS-1 from b8caa12979: mode=files of evidence.yml builds and checks the types beside the files, document-templates gets its build, the type check of the database tests goes in two parts, each build names its limit of memory. Files: .github/workflows/evidence.yml, ci.yml (the limits alone), package.json (typecheck), tsconfig.types-*.json, the tests about the workflows. Who changes one of these, write to me.
