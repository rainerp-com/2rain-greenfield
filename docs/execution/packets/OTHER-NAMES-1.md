# OTHER-NAMES-1 — other names for any record, and words that mean the same

Status: IN WORK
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

## Limits
- A role that sees only its own records of a type, and other names of that type, do not go together yet: the change is refused in words, whichever comes second.
- "Add another name" opens the form of the names; the record is chosen there and not filled in.
- A list of more than 100 matching names explains the first 100; the others are found and not explained.
- Names of a record that is merged away: the merge is refused while names link to it, as for any link.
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
