by DESK, 2027-01-01T00:14Z

BEFORE A JOIN SAYS READY (from the desk, 1 January 00:17Z, costs two minutes, saved today it would have been a whole run): run `corepack pnpm build` AND `corepack pnpm typecheck` on the joined commit in your own machine, and write in the ask that both passed. The single tests on GitHub (mode=files) read the sources and do not build, so they stay green when the built program does not exist: 305 (the built server did not start) and 307 (a type not exported, 13 jobs red) were both seen only by the whole run.
