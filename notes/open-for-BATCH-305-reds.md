by DESK, 2026-12-31T20:30Z

FOR BATCH-305 AND BATCH-306, from the desk, 31 December, 20:31Z. packet/BATCH-305 = d7849d4dec509fbcf136b5df7eb4b94ddb65a05c, pull request 404; a WHOLE run starts on it. Four reds of the run before (53026904977), all cured in it:
1. Architecture, act-savepoints (yours). 2. Unit part 8, merge-points-at (yours). 3. told-beside-lists (the desk): COMPANY-2 leads '/' to the main company (303); the test read the menu on '/'.
4. document-templates: A REAL FAULT, not a test. The BUILT server (pnpm build, pnpm start) did not start: apps/api main.ts loads file-text-work, which loads file-picture-work, file-picture-room, code-room-wire, and that looks quickjs-emscripten up with createRequire while it loads; createRequire bypasses the resolve hook of the built server. Cure: scripts/start-production.mjs links the provider's dependencies into dist/, as it did for the web package.
FOR 306: merge d7849d4dec before your whole run. RULE FOR ALL: what main.ts loads by a plain import must also load from dist/; inside the provider ask import.meta.resolve first, as small-picture.ts and mail-parts.ts do. document-templates.test.ts is now in every early check: it is the one that starts the built server.
Further cures of 305: plain commits on packet/BATCH-305-desk; say here which red you take.
