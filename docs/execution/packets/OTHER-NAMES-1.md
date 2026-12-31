# OTHER-NAMES-1 — other names for any record, and words that mean the same

Status: BUILT (gates green in lane; the full run on GitHub rides a batch)
CI tier: pull request
Branch `packet/OTHER-NAMES-1` from `packet/BATCH-296` c110f6b0bc. Critical by content: rights and companies apart.

**Which blocks make this, and can a company build the same without us?** Yes. A name is a row of an ordinary record type: a link to the record that is called so, and a text. One new block, "Other names" (`declareOtherNames`), says that such rows are names, and makes the type in the same press where the company has none. Nothing names a trade, a type or a field; proven on a made-up kennel (`other-names-types.ts`).

**For the owner. Grants: none. New functions, logins, tables, ticks, clocks: none. Migration: none. Package: none.** The list of names has rights of its own, as every type a company adds. The block is closed for the staff sign-in until a review of its own (`staff-review-kinds.ts`).

## What a person can do now
In Customize, "Other names", choose a type and publish. A list "Other names of ..." is there, and the page of each record shows its other names with "Add another name". Typing one finds the record in lists, in boxes to choose from, in the search over everything, by a scan, in a file that is read in, and with the assistant, and it is said by which name it was found. **Try it:** give Locations other names, add "Cold room" to one, and type "cold room" in the search box: it opens that place.
The same block without a type makes one list of words that mean the same. Write one row, "skid steer = skidsteer = compact loader", and whoever searches for one of them also finds what has another of them, in names and in other names. The page says "Also looked for: compact loader".

## Look first
- There already: item aliases (`searchChildren` of a list), scans by a type's own lookup, codes to scan, codes of a partner. Widened: a list says "found by a line of mine" for itself, and the block reads those as names too, so aliases of items are found in boxes to choose from and in files as well. The shipped design keeps its bytes.
- Why "Codes of a partner" is not widened: a code there belongs to a pair and stands for one thing only. A name belongs to one record, and two may share it.

## Claims
1. **The place in the search** (`search-places.ts`, `registerNamedPlace`): each part of the product adds its own from its own file. What a place finds is read through the type's own list as the person before it is told. FILE-SEARCH-1 and RECORD-TREE-1 build on 27fede530f.
2. **One reading** (`runtime/src/other-names.ts`), by the lists people have. Every list search asks for the names of its type by the right of the names' own list (`namesToSearch`, the gateway). Without that right the search goes on without them, in the words of a search that finds nothing.
3. **A name typed exactly is an exact hit.** Alone it opens the record; two that share it are shown for the person to choose; a file refuses the row and names both.
4. **Companies apart.** Names stand in the company of their records. Names of a type all companies share are shared too: a name kept by one company on such a record is refused, by Customize and by the compiler.
5. **Words that mean the same** change whole words only, at most 12 other texts for one search, and never for something that is looked up exactly or with a slip. Only a person who may open the list searches by it.
6. **The assistant** finds by other names and says which. It proposes a name as any new record: on a card, written after a person's yes.
7. **The list keeps the words it was made with** (`writes`), so a type that gets another label later still finds its names.

## The limit of 12 texts: checked, and not what the order says
Of each type 12 texts are kept ready for a search. A text beyond those, and a long text after its first 500 letters, IS found: the search reads it record by record (`searchPredicate`; now with a test: the 15th text, and a word after 800 letters). So there is no field that is not searched, and nothing to warn of. What it costs is time; the approver now reads that when a type gets more than 12.

## After the read (REVISE at 40f0eabc4b, `reviews/OTHER-NAMES-1-1.md`, one must, six shoulds; all cured)
- **Must.** A box to choose from offered a record that was removed or merged away, found by an alias that stays under it. What a name finds is now read through the type's own list, live records only (`record-choices.ts`); test on a merged item, control `other-names-live-choice`.
- The assistant says "exact" no more for part of a name or for a word that only means the same, and gives the reason. The words of a list are folded once. Of the word list only rows are read of which a whole entry stands in the text, so none is pushed out by "in" or "of". A file that could not read all names, or none, says so and takes nothing. The approver reads that a name holds its record.
- `packet/BATCH-296` 2639fb7c11 is merged.

## Limits
- A role that sees only its own records of a type, and other names of that type, do not go together yet: the change is refused in words, whichever comes second.
- "Add another name" opens the form of the names; the record is chosen there and not filled in.
- A list of more than 100 matching names explains the first 100; the others are found and not explained.
- A name holds its record: with a live name it cannot be removed or merged away until the name is, as for any link that must be there. The approver reads it.
- A file that meets more than 100 rows of names with one text says that it cannot tell, and takes none.
- A text that a box of a built-in document looks up exactly (its own lookup) goes by its own name and number, as before.

## Decisions
- One block for names and for words, and one list of words for all companies.
- Names and words are not told as records of their own in "Find anything": what is called so is.
- A box to choose an item from finds it by an alias also where that box did not ask for aliases. `catalog-extras` said the opposite until now, and its line is turned round.
- Another word is never "Exactly": the record opens by itself only for a name or a number that was typed.

## Cost
A list search by a name, 20,000 records with a name each, the middle of five: 55 to 57 ms where nothing is found, 149 ms where all 20,000 are. The same list without the block, with 50,000 records: 39 to 144 ms. Measured by hand here; no test keeps it. A search over everything asks two more small questions for each type that has names; with a word list each search asks one more.

## For the joiner
- The assistant's first call has 14 bytes left under 16,384. Room was made by shorter first sentences of `declareStartingValue`, `declarePartnerCodes` and this one.
- Reader rung 324 of operations is provisional; no migration. Shard numbers of the five new PostgreSQL files too.
- A way of a page part that opens the form of a new record now opens a plain form as well (`component-registry.ts`).
- `searchPredicate` is asked once for each text that is looked for (`searchesOf`); whoever changes the list search keeps `places` and `searches`.

## Controls (`test/evidence/OTHER-NAMES-1.expected-red.json`, 5, each run red and restored)
`other-names-right` (who may not open the names or the words finds nothing by them), `search-place-read-as-person`, `other-names-two-asked` (a file never takes one of two), `other-names-one-company`, `other-names-live-choice`.

## Gates (Node 22.22.2, PostgreSQL 16)
- PostgreSQL, own: `search-places` 8, `other-names` 9, `other-names-rights` 6, `other-names-assistant` 4, `other-names-customize-clicks` 4.
- PostgreSQL, neighbours, 0 failed: `find-anything` 24, `list-search-key` 5, `list-search-tenants` 1, `partner-codes` 13, `record-codes` 14, `-merged` 1, `file-import` 10, `record-parts-budget` 1, `-made-up` 7, `scan-forms-clicks` 11, `staff-open-kinds` 1, `find-and-notice-clicks` 7, `own-pages-speed` 1; `catalog-extras` 1 after its line was turned round.
- Units: `declare-other-names-customize` 9, `customization-upgrade` 166, `change-kind-descriptors` 364, `change-kind-ids`, `design-writes`, `closed-parts-kept`, `staff-review-kinds`, `part-pairs` 117, `reworded-kinds` 1 to 4, `record-parts`, `engine-sources`, `surface-data-binding` 179 and others that name the changed files. Both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`.
- `repository-hygiene`: one red that this machine cannot do (it needs Docker).
- NOT VERIFIED: the full CI, `test:compiler`, `test:agent`, `test:contracts` and `standing-authority` (no function of the database was added); a live model; a real scanner.

## Test it yourself
1. Customize, "Other names", "Locations: its records can have other names", publish. Open a location, "Add another name", choose the location, write "Cold room", Save. Type "cold room" in the search box.
2. Give a second location the same name and search again: both are shown, each with "Other name: Cold room".
3. Customize, "Other names", "Words that mean the same", publish. Add the row "skid steer = compact loader" and search a list for "skid steer".
