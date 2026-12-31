Verdict: REVISE
f164910214041250a139eb3057aadcfea6bff78c

RECORD-TREE-4, second read: the difference 7c8493430b..f164910214 against the one must and the seven shoulds of `RECORD-TREE-4-1.md`. Read by git only, nothing was run. The must is cured on the page of a yard. The same fault is left on the page of an item. One must, a small cure.

## Must

**1. The page of an item says "It is not known to have stood in anything", also while the item stands in a place, and its "What was in it" tells of one company alone.**
- Why: the read takes the company the page hands on for the company of the record (`record-tree-stays-read.ts`, `ask.company`). For a shared record that is null only where the page has no company entry. The page of an item is shared and has one (`stockPage` in `domain/src/app/order-entry.ts`); there `compositionScope` is the company chosen at the top (`surface-runtime.ts:3479`: `entry?.shared ? entry.selected : null`), and `engine-answers/record-tree.ts:116` passes it on. With one company, or one chosen before, the page chooses it by itself.
- "Where it was": the item's own row has no company, so `own.filter(({ company }) => company === ask.company)` compares null with that company and drops it. Nothing is ever told, whatever is stored. With no company chosen the same page tells the truth.
- "What was in it": `companies` becomes that one company. What a second company, which the person may read, put under the item is left out without a word. Rights 9 of the contract and rights 4 of the record promise each company.
- It can be reached: Customize lets an item link to a shared type the company built (`linkableSharedBuiltIn`), `recordTreeLinks` takes that link, and point 1 of the contract names item.
- Why no test is red: the only shared record tested is a yard, whose page has no company entry.
- Cure: let the record decide, not the page. In `recordStaysRead`, take the company as null when the stored type has no company column (`types.get(ask.entityId)!.company === null`), and use that value everywhere `ask.company` is used now. The time zone may stay that of the page's company. No type is named.
- Prove it on the page of an item over HTTP with a company chosen: the item stands in a yard ("Where it was" names it), and records of two companies stand under the item (both told to who may read both). Add a control that takes the page's company again.

## Shoulds (none holds it up)

1. **Rights are asked one after the other**, once for each type and company (`for (const one of companies) if (await readOf(type, one))`). Many companies and several types make a slow page. Ask them together, as BATCH-296 does for sources with many parts; at the join is soon enough.
2. **`RECORD-TREE-4.md` line 53 ends in a space**; `git diff --check` names it.

## The first read, point by point

- **Must (companies under a shared record):** cured for a record whose page has no company entry. The read finds the companies itself and asks the type's own read in each, then reads each record as the person. A list of companies never leaves the read. Proven at the gateway and on the page of a yard, for both companies and for one; the control that empties the list names both tests.
- **1, the 400:** cured. The companies are sorted out before the 400 are counted. That the 2,000 last moved are counted over all companies is said in the record.
- **2, the kind of a place not opened:** cured; the cell is empty.
- **3, the two texts of the index:** cured; the test compares the function's text with the stored index.
- **4, the line live from the first day:** cured; "Closed" names it.
- **5, IDs in capitals:** cured in the index, the function and the steps, with a test through a real creation. Mixed letters read "Not recorded", and the record says so.
- **6, "Own records only":** cured.
- **7, the controls:** the record says all nine ran at the cured code. I checked that each text the five controls of the read replace stands there exactly once.

## The migration

0448 still makes one index and one function and nothing else. `flag "i"` is in both texts; `?|` asks for the ID in small letters and in capitals, and the link is compared in small letters afterwards. Tenant, environment, the refusal without a person, `search_path`, REVOKE from PUBLIC and the one GRANT are as they were. The picture of the database agrees.

## For the owner: everything new in the database (unchanged, complete)

- One index, `trust_business_change_documents_named_idx`: finds a stored change by the records it names.
- One function, `records_once_linked`: which records were ever linked to this one by these links. One login may call it, `north_star_runtime`.
- No table, column, login, role, right, tick or clock. Reading writes nothing.
