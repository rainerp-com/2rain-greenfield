Verdict: REVISE
23b6f0d82140fc74e3c2e8f0cdebdda751ca9a88

Read: the difference 512ea4ac17..23b6f0d821, by git only. Nothing was run; what the record says was measured or was red is taken as written, except where the must says otherwise.

**In short:** both musts of the first read are cured in the code, and so are its four shoulds. One must is left. It is in a test, not in the program, and small: without it the full run is red.

## Must
1. **`standing-authority.test.ts` will be red.** Its part "every place that asks whether somebody is a person answers no for a robot" takes from the database every function whose text holds `is_ai_employee`, and wants each one either tried with a robot (`asked`) or named with a reason (`others`). The cure of must 1 put `platform.is_ai_employee(...)` into `platform.file_text_find`; at 512ea4ac17 it was not there. The test file names no `file_text` function and was not changed. The board has this trap: `finding-new-functions-and-robots`, point 1.
   The record says "0 failed on the last code: ... `standing-authority` 15". That line is word for word the one of 512ea4ac17, so it seems to be from before the cure.
   Cure: a line in `asked`, for example `'platform.file_text_find': ["nullif(EXISTS (SELECT FROM platform.file_text_find($1,ARRAY['none'],'e47','{}',1)),false)", [w.west]]`; run that file again; put the line of the record right, also for the other suites if they too were run before 81d6205fa.

## Shoulds
1. **Ask the cheap right first.** The hits now come before the rights. Somebody who may open no file at all therefore waits longer for a word that stands in some file than for one that stands in none (17.5 ms for each type with a hit, by the record). The page says nothing, but the time does. Cure: before the hits, ask `document_granted` for view and download, in this company or shared, for the caller and for the person behind an AI employee; none, then return. That does not unpack the design, and it saves the whole search for these people.
2. **The loop in `filesWith` has no test.** It is new, and it is what keeps "there is more" from being said of a type of which the person sees only their own. The test of own records has one file, so the loop never runs. Cure: more than 100 files with one word on a type of which Ben sees only his own; "more" is not said, and his own file, older than the others, is found.
3. **Say the worst case in the record.** 0.9 s is one asking by a person. Through an AI employee it is twice that (two people are asked). Where the answer is cut and there are own-record types, the rights are asked again at each round. A word on 50 types with both would pass the 5 seconds; that is rare, and the page then says "could not be read".

## Asked of the reader
- **`file_text_fields`: right.** The setting belongs to the function (`SET north_star.principal_id = ''`), so what `set_config(..., true)` puts there ends with the function, also after an error. The caller's own identity stands again for the rest of the statement. An empty person gives NULL, so nothing is told. No login may call it. Asking 'download' takes 'view' with it (0060, 0124), and the fields it answers are the same.
- **Both are asked.** The person comes from the issuance of this very call. `ai_employee_may_act` holds the off switch, the end of the issuance and its company. An AI employee without a live issuance is told nothing. Work with nobody present looks in no file. The control breaks the line it names.
- **The new order in `file_text_find`: right.** Type, company, paper made here, taken off and retention are still asked, each before anything is told. The rights are asked once for each scope and type that has a hit.
- **`file_text_back`: right.** Only the holder of the ticket gives back; the file waits a minute at the end of the line. I looked for a file that would come back for ever: the worker answers "damaged" to whatever its readers did not foresee, and an end by its bounds is "too large", so what is left is the server's own fault. A reader that dies whole still counts.
- **`filesWith`: right as read.** It ends, because every round adds types already asked; "more" is only said of a type that was asked and is not own-only.
- **Is 26 types enough? Yes.** What costs is the size of the design for each asking, and 1.0 million letters is more than the 0.8 MB of the design of 47 types. The number of types only counts where they have a hit. No design of 50 types need be built.
- **RULE ZERO, companies apart, migration against the record:** nothing new found. The list for the owner now has `file_text_back`, `file_text_fields`, the index and `file_reader_only`, and says that the assistant's search is not behind the switch.

## At the join
- The number 0447, as before. The budget test has no room: 8 more transactions measured, 8 allowed. If a joined piece adds one to a place of the search, look at why before the number is raised.

## For the owner
- Nothing new since the first read. An AI employee now tells of a file only what the person who asks may open too.
