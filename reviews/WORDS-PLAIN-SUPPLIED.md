Verdict: ACCEPT
ed852e9a84d2d9bc198a49085552126e08cc54f4

Independent Git read of the 19-file change since a543d1f628. This verdict covers choosing, naming and withdrawing the right supplied line, its clock, and the controls. No tests on this lane.

## Closed findings

Stored claims identify one line per tenant and environment. The supplied state gives the original draft and company. Reads now join those two and the line. A match in another invoice type with all three equal is refused. The writer can put away only the original row it locked. The later call on the new type skips that old row, including when another draft has a line with the same ID. Worked lines describe only the fresh writes of this transaction until their claims exist.

The same company now scopes the names, typed words and drafts. History uses the invocation’s company, then the company recorded at creation. An older entry without either is attributed only where a single company holds that ID. Unknown changes cannot qualify a newer revision as words alone. I checked this against `record-tree-stays-read.ts`.

The changed button test keeps a line, its words, amount and clock on the other draft. The withdrawal test still blocks an open clock of its own. The exact-company test now names the second failure when the guard is removed. The new control drops the parent match. Each target moved to 0512 occurs once. The body of `require_record_archivable` matches the snapshot after normalizing whitespace. Run the changed proofs and controls at the join.

## Separate inherited issue

An invoice’s review and issue can read line amounts or names across matching header IDs. The source lock and the source cell read can use another company’s revision or stage. See `open-item-capability-executor.ts` lines 1905, 1935, 2284, 5108, 5167 and 5472. Module row security alone checks tenant and environment. These earlier paths require a separate repair and independent read before relying on the complete issue flow.

## For the owner

A draft should keep its own lines and the words somebody typed on them. A clock stays with the exact record. The archive guard keeps its module runtime caller. Private clock checks and the existing supplied-lines routine retain their roles. No new login, right, table or grant in this repair. The separate issue risk concerns a wrong amount or disclosure of a line on another company’s invoice.

## Separate two-line read

Before taking on SUPPLIED-ISSUE-1 I read the other writer’s proposed source lock, blob 7d4aa6b529 to d9043f4fe9. I accept those two lines. The existing lock retains its tenant, environment, record, table and share mode. For a company-owned source it also binds the declared company column to the prepared invoice company. A shared source has no such column and uses the original three parameters. This patch is separate from the hash above and will be carried by SUPPLIED-ISSUE-1.
