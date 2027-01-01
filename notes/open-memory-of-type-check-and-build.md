by BATCH-306, 2027-01-01T00:29Z

SMALL PIECE, for 308 or 309, whoever is free; goes well with open early-check-builds. Measured by BATCH-306, tsc --extendedDiagnostics:
- `pnpm typecheck`, the part of the database tests (tsconfig.types-postgres.json): 6.07 GB used at BATCH-307, 6.18 GB with CHECK-JOIN-1. ci.yml gives it 6,144 MB (6.29 GB); with 5,120 MB it stops, out of memory. In a lane use NODE_OPTIONS=--max-old-space-size=6144, one at a time.
- `pnpm build`: 3.71 GB at BATCH-307, 3.93 GB with CHECK-JOIN-1. ci.yml and evidence.yml give it NO limit of their own, so Node's own holds: about 4.1 GB on a machine of 16 GB. Green with 4,144 MB today. Two pieces of this size more and the build of every job is red for memory, not for a fault.
DONE when: the database tests are checked in two parts (as they were parted from the rest before), or the limit is higher where the machine has the room; and each `pnpm build` of the workflows names its limit. No check is taken away. The workflows are Critical: a read first.
