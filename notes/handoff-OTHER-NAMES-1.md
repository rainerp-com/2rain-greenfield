by DESK, 2026-12-31T03:46Z

You are a BUILDER. Start from c110f6b0bc20462f850a0bbe0a672a2dd5f699ba (packet/BATCH-296; it lands next) unless this note names another commit. Push to packet/<your ID>. Claim it first and name the files you will change.
For all four pieces the owner ordered on 31 December (FILE-ROOM-1, FILE-SEARCH-1, RECORD-TREE-1, OTHER-NAMES-1):
- RULE ZERO: one general block for every record type, also types a company makes up tomorrow. Machines, manuals and photos are only examples. Prove it on a made-up type the code never names.
- Look first for what is there and widen it; no second copy of anything. The facts under "Today" were read on main at 19cfb859f3 and not run: check them first.
- Built closed, one independent read, required checks. Rights and keeping companies apart count as critical. A migration number is provisional.
- Small choices: take your own advice and list them in the record for the owner. New software (a library too), an outside service or a monthly cost: `post owner <slug>` with ONE plain question and your advice, and build the rest meanwhile.
- They run beside the current work and push nothing aside. End of the record: what a person can do now, in plain words, with one example to try.

OTHER-NAMES-1: OTHER NAMES FOR ANY RECORD.
Want: a record can have as many other names as needed, and typing one finds it everywhere: lists, the search box, choosing a record in a form, file import, scanning and the assistant. Also a company word list, such as "skid steer = skidsteer = compact loader", so a common word is entered once and not on 200 records.
Today: only items have this (item_alias, through searchChildren), and Customize offers it for no other type. An added text field is searched by itself, but only up to 12 fields a type (SEARCH_PROFILE_FIELD_CAP in packages/canonical-model/src/search-key.ts) and the first 500 characters of each, and no message was found when a field is left out.
Done when:
- Any type can have it, and items use the same block.
- An other name typed exactly counts as an exact hit. If two records share it, the person is asked which one. The result says which name it was found by.
- The assistant may suggest names; a person accepts them.
- Customize says when a field is not searched because of the limit.
FIRST OF ALL: you make the place in the search where each piece can add its own part, for you, FILE-SEARCH-1 and RECORD-TREE-1 (packages/postgres-provider/src/find-read.ts, search-key-predicate.ts, packages/runtime/src/named-records.ts). Push it alone, as a small commit with tests and nothing changed for people, within your first hour, and put its commit into the agreement search-places.
