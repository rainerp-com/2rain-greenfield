# SEND-MAIL-1 — A document goes to the customer by email, after a person's yes

Status: BUILT (joined by BATCH-267; its record says what the full CI showed)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51539038018
Tier Critical (leaves the company, personal data, migration `0284_document_emails`, operation reader 203). Branch `packet/SEND-MAIL-1` from `origin/packet/BATCH-263` `088454c48`. No real email is sent: the only sender is a stand-in without network, key or dependency.

## What exists now
- **Added, not switched on.** One Customize change, `declareDocumentEmail`: this record type, this PDF layout, this customer link, the address from this field of the customer, starting subject and words, reminder days. An app without it has the same release root, no button and no new kind on Decisions.
- **Who may send:** whoever may issue. The action is worked out from the type's own Issue. A type without one (a quote) names the action that makes it final. A statement uses the permission to issue statements. No new permission; the new functions have EXECUTE for existing logins, no table has a grant.
- **Before the yes** the person reads address, subject, words and the PDF, made anew by that press, and may change the first three. The page says "Nothing will leave: no mail service is set up".
- **The yes and the outbox are one commit.** The worker claims a message in a commit of its own, then calls the sender, then writes the answer.
- **Reminders:** a list per company of unpaid documents whose chosen day has come. Each is read and approved by itself. Nothing is stored or sent for it before that.
- Used by at least two trades: rental and repair both send quotes, invoices, statements and reminders.

## Claims
1. **Once per yes.** The event "handing over" exists once per message. If the worker dies after it, the email is "Unknown, check" and never goes again; only the holder of that handing over can still answer late.
2. **Always a person,** the one who acts, on the page. Where people sign in, the same person's passkey signs exactly those terms before the worker sees it.
3. **What was read is what goes:** address, words (by digest), file, revision, lines, number of earlier emails and how many of them went or may have gone, standing send, sender, and, where the starting words name it, the amount still to pay. SQL compares all of it behind the document's lock.
4. **Stopped by name** at the handing over: voided, archived, changed (also only a line), another customer or address, marked as sent meanwhile, paid or part paid (any email whose words name what is still to pay), an earlier one gone meanwhile, corrected (statement), right lost, taken off or rolled back, another sender than the person was told of.
5. **One address,** strict form; hidden characters and line breaks refused in TypeScript and SQL; every part reaches the sender on its own, never as a header. A field with two addresses is refused in words.
6. **Another company's** document, customer or reminder is never offered or sent.
7. **"Sent" is only a real acceptance.** It writes the MARK-SENT-1 row, same key, in the name of who said yes. A quote and a statement have no such row; their history is the outbox alone.
8. **A reminder uses up its day** only when it went, may have gone or still can go. Stopped, refused by the service or not signed in time: it is back on the list with the reason. Unknown: never again by itself; a person decides with "Send by email".
9. **One way in:** no record page has a second, bare button. One message that raises an error waits five minutes and holds up no other.
10. **Logs** carry message IDs and codes, never an address, a word or a mail service's own text.

## Personal data: where it stands
Address, subject and words: the outbox `document_emails` (kept as long as the document, read only through a function, shown to somebody who sees the customer's name); the confirmation page's grant (deleted within a day after it expires); where a passkey signs, the decision's terms (kept, as every decision); the address also in `open_item_sends` once accepted. The lasting confirmation keeps a digest. Audit rows hold the email's ID and the file version.

## Design read (GO WITH CHANGES) and rulings: all eleven built
Two need a word. Change 10: ADR-0088 has a dated amendment. Change 11: senders that accept, die or answer late live under `test/` only; the two servers name the stand-in in code and no setting chooses another. Rulings: one yes is one document, so ticking several reminders together is **not** built.

## Code review
Round 1 (`980500e0c`, REVISE): a reminder that never went counted as sent; a bare button on every record page; an ordinary email with `{owed}` went out after the payment. Round 2 (`872071dde`, REVISE): a yes on a page read before the first email went. Round 3 (`64bfcd11a`): ACCEPT; after it only the style line and a control's entry changed. All repaired as ruled, each with a control; the smaller points too.

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
- Typecheck, eslint and prettier on touched files, architecture boundaries (1455 files), `regen-shared --check`, production build: clean. App and demo release checks: current; no file of either release changed.
- Whole run on `da96145af`, 506 files: architecture 420 tests pass, unit 4416, compiler 244, integration 454, agent 109; 28 PostgreSQL files 245, among them the owner's clicks (sale, rental) and the staff servers.
- Two reds were mine (`work-log-web`, the recorded page bytes): one line in the shared stylesheet. Taken back in `c436217f2`; both green again, and the three email files with it (13, 8 and 9 pass).
- Red on this base and not mine: `semantic-gateways` (19), `surface-data-binding` 50, `standing-authority` 13 (`stock_cost_additions`). All green in a trial merge of `c436217f2` with the newer BATCH-263 `0e71c4137`, with the three email files, where the only conflict is the generated `CLASSIFIED` count.
- Red from the sandbox (no Docker, runs as root): `dependency-boundaries` 17 to 19, `repository-hygiene` 9, `test-lock-observability` 8 and 20.

## Controls (`test/evidence/SEND-MAIL-1.expected-red.json`)
All 20 red for the named reason and restored, on `64bfcd11a` or later: email-handed-over-again, -approved-by-a-machine, -of-another-company, -second-unseen, -earlier-went-unseen, -of-a-voided-document, -to-an-old-address, -through-another-service, -stand-in-says-sent, -error-text-in-the-log, -old-amount-approved, -old-amount-sent, -of-a-paid-amount, -without-its-passkey, -bare-button, -address-list; reminder-of-an-old-amount, -sent-twice, -used-up-by-nothing; statement-already-replaced. `CI-EVIDENCE-DOWNLOADS-1` is pointed at digits 3 and 4, because shard 302 made 33 downloads for digit 2 and that one is split in two.

## Test it yourself
1. Customize, "Send by email": choose the invoice, its PDF, the customer, the field with the address, write a subject and words with `{number}` and `{customer}`. Approve and activate.
2. Open an issued invoice, press *Send by email*, open the PDF, change a word, *Review the email*, *Yes, send it*.
3. A moment later the page says "Not sent: no mail service is set up", with who, when, to whom and what.
4. Approve another and void the invoice at once: "Stopped before it was handed over".
5. With reminder days 7 and 14, open the list of invoices: *Reminders to send: some are due*. Approve one: it comes back with "Not sent: no mail service is set up". Pay it and look again: it is gone.

## Not verified
Full CI, a click-through in a real browser (the four pages were looked at in Chromium at 1000 and 390 pixels, with test values), the passkey ceremony itself for this decision (the proof is issued and consumed through the product's functions; the ceremony is proven by the staff tests), a list of many thousand unpaid documents.

## What a real sender needs (the owner chooses it later)
The company's sender address and proof that it owns the domain (SPF, DKIM); a key in the host's secret store; the message ID as the service's idempotency key; a look-up by that ID to answer "Unknown, check"; a signed webhook for bounces and complaints that stops later sends to that address; consent; size and rate limits.

## Questions for the owner
Which mail service. May several reminders go out on one yes.

## Follow-ups
- A sent email cannot be taken back; one that waits is stopped by voiding or changing the document.
- The built-in customer invoice has no "Send by email": its Issue is not the shared one.
- A PDF cannot be made when a field it prints is empty; the page says so.
- The assistant cannot prepare an email. Words are plain text. One address, no copy to others.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "SEND-MAIL-1", "base": "088454c48549dfc1430d2dbb2cf1700dbc8aaee7", "head": "c436217f2c8bba12a5f6e81f5654b137806c7347", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/erp-capabilities.ts", "apps/api/src/pilot-composition-root.ts", "apps/api/src/staff-identity.ts", "apps/api/src/staff-sweeps.ts", "apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts", "apps/web/src/document-email.ts", "apps/web/src/document-send.ts", "apps/web/src/surface-contract.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0284_document_emails.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/capability-inserts.ts", "packages/canonical-model/src/customer-statement.ts", "packages/canonical-model/src/document-email-schema.ts", "packages/canonical-model/src/document-email.ts", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/document-send.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/link-set-dependents.ts", "packages/canonical-model/src/normalize.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/schemas.ts", "packages/compiler/src/compiler.ts", "packages/compiler/src/projections.ts", "packages/customization/src/apply/declare-document-email.ts", "packages/customization/src/apply/shared.ts", "packages/customization/src/change-kinds/builder.ts", "packages/customization/src/change-kinds/declare-document-email.ts", "packages/customization/src/change-kinds/descriptor.ts", "packages/customization/src/change-kinds/index.ts", "packages/customization/src/change-member.ts", "packages/customization/src/document-email-offers.ts", "packages/customization/src/patch.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/postgres-provider/package.json", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/document-email.ts", "packages/postgres-provider/src/document-send.ts", "packages/runtime/src/document-email-operations.ts", "packages/runtime/src/document-send-operations.ts", "packages/runtime/src/mail-sender.ts", "packages/runtime/src/refusal-sentences.ts", "packages/runtime/src/semantic-operation-gateway.ts", "scripts/run-matrix.sh", "test/agent/build-eval-cases.ts", "test/agent/build-eval.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/evidence/CI-EVIDENCE-DOWNLOADS-1.expected-red.json", "test/evidence/SEND-MAIL-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/SEND-MAIL-1.json", "test/helpers/block-pairs.ts", "test/helpers/document-email-changes.ts", "test/helpers/document-email-fixture.ts", "test/helpers/document-email-signer.ts", "test/helpers/document-email-world.ts", "test/helpers/reachability-producers.ts", "test/postgres/document-email-kinds.test.ts", "test/postgres/document-email-reminders.test.ts", "test/postgres/document-emails.test.ts", "test/unit/ai-builder-parity.test.ts", "test/unit/customization-ai-draft-gates.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/declare-document-email-customize.test.ts", "test/unit/handyman-discovery.test.ts", "test/unit/learn-tour.test.ts", "test/unit/line-host.test.ts", "test/unit/merge-points-at.test.ts"], "symbols": []}
```
