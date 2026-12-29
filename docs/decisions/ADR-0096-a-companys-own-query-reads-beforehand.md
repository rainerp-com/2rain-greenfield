# ADR-0096: a company's own query names what it reads, and the platform reads it beforehand

Date: 2026-12-27
Status: Proposed (CODE-READ-1; the number is provisional until the join)
Amends: plan 5.14 and 10.4

## The owner's words, 27 December 2026

"build queries and work flows, but also one more thing, allow it to make screens that display data, it shouldnt be able to do
anything, but it should be able to create what ever screen with what ever visual, with links to records, not actually able to
change anything though". And of code in the sandbox: "where needed, thats always ok ... and then everything else is blocks and
engines".

## Context

A calculation block gets values and gives values. It cannot look anything up, so "which machines stood idle more than 20 days
while a customer was refused one" cannot be asked. Plan 5.14 allows tenant code in a request only with a metered budget and no host
calls; plan 10.4 keeps queries declarative.

## Decision

1. A logic block may say what it reads (`looksUp`). The platform reads that, through the gateway every page uses, as the person
   looking and the company it runs for, in one read-only snapshot. It closes the snapshot. Then it runs the program on the plain
   values, with no connection held.
2. There is no host call. The sandbox keeps no exit: no network, secret, clock, randomness, SQL or name of a table.
3. Its result is a list of typed rows and an entry of the shared catalogue `engine-sources.ts`. It has no page and no reader of its own.
4. A query changes nothing. It cannot propose, post, pay, send, sign or approve.
5. Everything a read names counts as shown: columns, narrowing, order and links. Any of it kept from the person stops the query in
   words before the program runs. A person kept to their own records gets no answer worked out from a part, unless the design says
   "only your own records", and then every use of the rows says it too. A company they have no right in is not mentioned.
6. Every limit refuses in words. A part is never given as the whole.
7. A record a row links to must be one the program was handed. The platform writes what it is called.
8. The reader is a person who asks, live. A paper, an e-mail, a customer's link, a schedule, an automation and a company rule are
   refused by the reading function itself. One line is open (CODE-FLOW-1, ruling of 27 December): the run of a workflow that names the
   query. Every list beneath it is asked whole, as the run's robot and as its approver, at each run; one that is not whole for both
   stops the run in words. Its journal keeps the answer under the same right as the run's other reads.
9. No value of an answer decides about money, stock or a right. An act reads the record again under its own locks.
10. **Condition.** ADR-0073 says: "Before anyone outside the platform team can write guest code, it runs in a process that holds no
    login and cannot read another process's logins." Until that process exists, a program written by a customer, or by the assistant
    for one, does not RUN on the signed-in server. Closing it for writing is only half.
    **The process exists since CODE-ROOM-1** (`docs/operations/code-room.md`): a fresh room for each run. The owner,
    28 December 2026, asked "May one locked account run all the code a company writes?": "Yes, all of it." That is a yes to
    the account, not to opening: `companyCodeHere` and the closed kinds stay as they are until the owner has seen the one list
    of what opens.
11. A program that only shows something gives way: it stops no upgrade, no release and no page. Whether it fits is asked when it is
    drafted and approved; later it goes idle, and Customize says so.
12. Company code runs only where the composition says that it may. The local demo says yes; silence is no.

## Alternatives

- **A host call `read` during the run.** It could follow what it finds, but it opens the sandbox, holds a connection while tenant
  code runs, hides from the approver what is really read, and makes a result depend on the order of calls. Rejected for requests.
  Workflows keep their journaled calls (ADR-0073) and may use the same declaration.
- **SQL written by a company.** It would go around the rights of the gateway. Rejected.

## Consequences

- A chain of unknown depth still cannot be followed (plan 5.14 stands).
- The approver reads every record type, field and question in words, and the code beside it.
- Queries run in places of their own, so a slow one does not make a save wait.
