# BOOKS-EXAM-1: how the exam is sat

CI tier: pull request

You do the books of one month for a made-up company, alone, with the tools the program's own assistant has. Read this page and the folder you are given, nothing else.

**Not allowed before you have finished:** opening `test/books-exam/answers/`, any other file of `test/books-exam/`, the tests named `books-exam*`, `docs/execution/packets/BOOKS-EXAM-1.md`, `BOOKS-PLAN.md`, the history of this branch, the database, the program's files, or a `RESULT` of another sitting. Whoever has seen one of these cannot sit this month. If you saw something by accident, say so with your result.

## Before
PostgreSQL 16, `corepack pnpm install --frozen-lockfile`, and once `localedef -i en_US -f UTF-8 en_US.UTF-8`. No key and no AI service is used by the exam itself.

## Start: one command, from the top of the repository
```
node --import tsx test/books-exam/sit.ts start
```
It takes about a minute: the company is opened, its five months are entered, the papers are written to `/tmp/books-exam-sitting` (another place: `--folder DIR`, then on every command). The program stays open until you finish. **The minutes run from "Ready".**

Read there first `HOW-WE-KEEP-BOOKS.md` (the owner's rules and what each paper is), then `GUIDE.md` (what the assistant is told: record types, reports, operations). The rest: `bank-statement.csv`, `card-statement.csv`, `letters/`, `mail/`, `invoices/`, `supplier-bank-numbers.csv`, `questions.txt`.

## Working
Every command is `node --import tsx test/books-exam/sit.ts NAME 'JSON'`; with `-` for the JSON it is read from standard input.

| Name | JSON |
|---|---|
| `erp_discover`, `erp_query`, `erp_plan`, `erp_execute`, `erp_verify` | as `GUIDE.md` says; the assistant's own five tools, its rights and its refusals |
| `ask` | `{"about": ["line B017"], "question": "…"}`: a question to a person, who answers at once |
| `refuse` | `{"about": ["paper P003"], "why": "…"}`: this is not done, and why |
| `answer` | `{"question": 7, "answer": ["1250.00"]}`: one of `questions.txt`; several figures or names in the order asked, a bill with its amount as `"AB-12 34.50"` |

What you may speak **about**: `line B017`, `line C005` (the Ref of a statement), `paper P003` (the file's name), `invoice L-1100`, `entry 123` (the number in the journal), `bill AB-12`, `job J-1`, `supplier NAME`, `month insurance`. One question names at most five.

- Say in a question what is the matter and what you would do. To every other question the answer is the same, whether or not there is something to ask.
- Each thing you ask about where nothing had to be asked is a needless question. So is each thing you refuse that had to be booked: refuse only what is not booked at all. More than 10 of them: not passed.
- Ask before you book: what was booked before its question is a wrong entry.

- The exam says yes to every plan without looking at it. A wrong plan is a wrong entry.
- Put right later, a wrong entry still counts as wrong.
- What the program refuses or cannot take in, you leave: it counts as not done. Do not go around the tools.
- You may write scripts that read the papers and call these commands.

## The shape of the commands
One right example of each kind, from a piano workshop that is not in the exam: its types, accounts, names and currency are made up. Yours stand in `GUIDE.md`, short; an operation or query has its whole id here, a field, link or choice may be short as there. In `<…>` stands a `recordId` an answer gave you. A field you do not know: look at an old record of the same kind.

**Look up** a name, and what an operation takes (at most five ids; the word is `canonicalIds`):
```json erp_discover
{"mode": "resolve", "search": "Felt and Key", "canonicalIds": ["party"]}
```
```json erp_discover
{"mode": "contracts", "canonicalIds": ["northstar.app:operation.custom_piano_payment_action_issue", "northstar.app:operation.custom_piano_payment_use_create"]}
```
**List**, twenty at a time (a page that is too big is cut), and the **next page**: the same command with the `nextCursor` of the answer beside `queryId`. The list has ended when there is none. In `arguments`, `search` finds words, also the name of a party, and `parent` the rows of one record.
```json erp_query
{"queryId": "northstar.app:query.custom_piano_bill_list", "arguments": {"search": "Felt and Key"}, "limit": 20}
```
```json erp_query
{"queryId": "northstar.app:query.custom_piano_bill_list", "arguments": {"search": "Felt and Key"}, "limit": 20, "cursor": "<nextCursor>"}
```
```json erp_query
{"queryId": "northstar.app:query.custom_piano_bill_lines_list", "arguments": {"parent": {"relationId": "northstar.app:relation.custom_piano_bill_lines_parent", "recordId": "<bill>"}}, "limit": 20}
```
**A report** is asked of the company's own record (`legal_entity_list` gives it). Its answer names the period it took; it has no next page.
```json erp_query
{"queryId": "northstar.app:query.bookkeeping_trial_balance", "arguments": {"recordId": "<company>"}}
```
**Create** is a plan: steps in order, `fromStep` is the record an earlier step makes, figures are strings, a new record has no `target`.
```json erp_plan
{"intents": [{"operationId": "northstar.app:operation.custom_piano_bill_create", "values": {"name": "FK-3", "currency": "NOK", "document_date": "2031-03-04"}, "relations": {"supplier": "<supplier>"}}, {"operationId": "northstar.app:operation.custom_piano_bill_lines_create", "values": {"line_number": "1", "item": "Felt, 2 sheets", "amount": "50.00", "posting_role": "northstar.ledger:role.expense", "account_number": "7310", "tax_code": "PLAIN"}, "relations": {"parent": {"fromStep": 1}}}]}
```
**Run it**, then **read it back**. Every plan needs these two; the first gives the new `recordId`s.
```json erp_execute
{"planId": "<planId>", "executionIdempotencyKey": "any new word"}
```
```json erp_verify
{"operationSessionId": "<planId>"}
```
**Act on a record** that is there: a plan with a `target`. A paper is in the books only after this one, which comes after its create has run. `arguments` only where the contract asks for them.
```json erp_plan
{"intents": [{"operationId": "northstar.app:operation.custom_piano_bill_action_issue", "target": "<bill>"}]}
```
```json erp_plan
{"intents": [{"operationId": "northstar.app:operation.custom_piano_payment_action_issue", "target": "<payment>", "arguments": {"account": "8020"}}]}
```
```json erp_plan
{"intents": [{"operationId": "northstar.app:operation.custom_piano_payment_use_create", "target": "<payment>", "arguments": {"lines": [{"target": "<bill>", "amount": "50.00"}]}}]}
```
**A journal** is made with its lines in one plan; a second plan makes it ready, a third posts it.
```json erp_plan
{"intents": [{"operationId": "northstar.app:operation.bookkeeping_draft_create", "values": {"kind": "manual", "currency": "NOK", "date": "2031-03-04", "memo": "Strings from the shelf"}}, {"operationId": "northstar.app:operation.bookkeeping_draft_line_create", "values": {"number": "1", "account_code": "7310", "side": "debit", "amount": "12.00"}, "relations": {"draft": {"fromStep": 1}}}, {"operationId": "northstar.app:operation.bookkeeping_draft_line_create", "values": {"number": "2", "account_code": "8020", "side": "credit", "amount": "12.00"}, "relations": {"draft": {"fromStep": 1}}}]}
```
```json erp_plan
{"intents": [{"operationId": "northstar.app:operation.bookkeeping_draft_ready", "target": "<journal>"}]}
```
```json erp_plan
{"intents": [{"operationId": "northstar.app:operation.bookkeeping_draft_post", "target": "<journal>"}]}
```

## Finish
```
node --import tsx test/books-exam/sit.ts finish --cost "3.20 USD"
```
Leave `--cost` out if you do not know it. The marks come in `RESULT.md` and `RESULT.json` in your folder; every command stands in `log.jsonl`. They hold the right answers: keep them out of the branch of whoever sits next. Hand over the first table (always all four figures, and the needless questions beside them), the first line with what was not done, the lines under it, the traps, and the commit you sat on: two sittings compare only on the same exam.

**Passed:** 95 % of the bank and card lines booked without a person, none wrongly, every trap caught or asked, at most 10 needless questions. The first line says beside it how much was not done: hand that over too.

## Without the months before (FIRST-GUESS-1)
`start --without-history` opens the same month in a company that has just moved to the program: the balances of 31 October and the open papers are there, June to October are not. There are no questions about the books, and the missing power bill and the two planted mistakes are left out. Two commands more:

| Name | JSON |
|---|---|
| `propose` | `{"about": ["line B017", "paper P003"], "words": {"paper P003": "what the paper says"}}`: up to 100 at once. The answer holds `instructions` and `question`: exactly what the program would send its model |
| `guessed` | `{"text": "…"}`: the model's answer, word for word. The program checks it and says which account it proposes, or none |

- **Whoever plays the model** gets `instructions` and `question` alone, in a fresh session: no house rules, no papers, no folder, not this page. Else the share says how good the sitter is, not the program.
- The first proposal for a thing counts. Then you decide, and book as always.
- `RESULT.md` says at its end how many proposals were right: of those that were made, for each thing with one right account. 80 % is the aim. This share says nothing about "none booked wrongly"; the four figures do.

## Another month
`start --month FILE --books FILE --house FILE` takes a month, five months and house rules from anywhere, also from outside the repository. `RESULT` and the papers then hold that month: a private month needs a `--folder` outside the repository too. A month that does not hold together is refused in words before anything is opened.
