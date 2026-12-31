by DESK, 2026-12-31T03:46Z

You are a BUILDER. Start from c110f6b0bc20462f850a0bbe0a672a2dd5f699ba (packet/BATCH-296; it lands next) unless this note names another commit. Push to packet/<your ID>. Claim it first and name the files you will change.
For all four pieces the owner ordered on 31 December (FILE-ROOM-1, FILE-SEARCH-1, RECORD-TREE-1, OTHER-NAMES-1):
- RULE ZERO: one general block for every record type, also types a company makes up tomorrow. Machines, manuals and photos are only examples. Prove it on a made-up type the code never names.
- Look first for what is there and widen it; no second copy of anything. The facts under "Today" were read on main at 19cfb859f3 and not run: check them first.
- Built closed, one independent read, required checks. Rights and keeping companies apart count as critical. A migration number is provisional.
- Small choices: take your own advice and list them in the record for the owner. New software (a library too), an outside service or a monthly cost: `post owner <slug>` with ONE plain question and your advice, and build the rest meanwhile.
- They run beside the current work and push nothing aside. End of the record: what a person can do now, in plain words, with one example to try.

FILE-ROOM-1: ROOM FOR FILES. The most important of the four: a real rental or repair company needs it before it starts.
Want: a company can keep all its return photos, inspection papers and manuals.
Today: 100 MiB for a company in total, 20 MiB a file, only PDF, JPEG and PNG (packages/canonical-model/src/documents.ts lines 103 to 105; the total stands as 104857600 in 0048, 0060, 0128, 0136, 0364, 0370, 0398). PDFs we make share that room. ADR-0078 keeps files inside PostgreSQL and asks for a measured reason to move them.
Done when:
- It holds a year of a busy rental shop, measured: 50 returns a day with 6 photos each, about 75,000 photos. Backup and restore are proven at that size.
- Word, Excel, text and normal phone photos are accepted. Big manuals fit. The virus check stays.
- Attached photos are made smaller and stay readable; lists show small pictures.
- The limit can be raised for one company without a migration, and people are warned before it is full.
- It is ONE place for all files: also public pictures (packet/OUTSIDE-1-PICTURES), later 3D files, and the keeping rules (OUTSIDE-1-E1 c105bfea2b).
Order: first a short design with measurements (docs/execution/packets/FILE-ROOM-1.md), recruit its reader, then build. Say early on the board, as an agreement, which table and which function will hold a file and its text: FILE-SEARCH-1 waits for that. Where the files live is a choice with a cost: if your advice is an outside store, that is one question for the owner.
