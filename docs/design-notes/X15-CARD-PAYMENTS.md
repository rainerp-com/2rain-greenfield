# X15 · Card payments: one provider settles a document only through a verified callback; no card data stored

Design note, cloud lane DESIGN-COMMERCE, 2026-11-29, docs only, main `3a4a20f`. **Assumes the recommended owner answer
(CROSS-BUSINESS-GAPS owner-only 9), pending the owner:** one provider, pay links plus tap-to-pay in the provider's own
app, no card data in the platform, settlement only by a verified provider callback. Read: ADR-0080 (connector
framework; email webhook verification 281-289; "Later connectors: Stripe ... hosted payment references, scoped
idempotency, signed events and settlement reconciliation" 307), CONNECT-1 (host worker, outbox intent, recheck after
I/O, fake provider proof), SALES-EXTRAS (payment methods), `X28-COUNTER-SALE.md`.

**Most general form (rule 17).** "Money from outside settles a document only when a provider event the platform has
verified (signature, account, amount, currency, reference) moves a durable payment intent bound to that document's
revision to succeeded, exactly once; the platform stores only provider references and outcomes, never card data."
Unchanged users: pay link on any receivable (invoice, deposit, rental advance, service call), tap-to-pay at a counter
(X28) or on site (handyman), refunds, and later bank-transfer providers. The provider is a connector, not an engine.

## 1. What main has (facts)

- `customer_payment_method` already lists Card (a label; nothing verifies it); tenants cannot add methods (probe K1).
- No provider, webhook or payment worker code. CONNECT-1 gives the pattern: a company installation, an outbox intent
  delivered by a host worker after save, provider I/O outside the transaction, a recheck of release/record/digest
  after I/O, verified callbacks correlated to stored company + provider id, a deterministic fake for proofs.
- ADR-0080 requires a provider ADR before the connector; this note is its input (the provider choice is the owner's
  one-way door; nothing below depends on which provider).

## 2. Shape

- **Payment intent** (platform record, company-owned): document (type, id, revision), amount in minor units, currency,
  channel (`pay_link` | `terminal`), state Created > Pending > Succeeded | Failed | Expired | Cancelled, then
  Refunded/Disputed partial or full; provider reference, provider account id, idempotency key, expiry.
- **Create**: a confirmed operation writes the intent and an outbox row in one transaction; the worker calls the
  provider (idempotency key = intent id) and stores the link or terminal checkout reference. Retries reuse the key.
- **Callback endpoint**: per installation URL; verifies the signature over the raw body with the installation's
  secret (from the secret store, rotated with overlap), a timestamp tolerance (5 min) and the provider account id;
  stores the raw event append-only keyed (installation, provider event id) unique; returns 2xx only after storing.
- **Settle** (separate step, worker): under the document lock, checks intent state, amount and currency equal,
  document revision still live; moves the intent to Succeeded and posts a `customer_payment` (method Card, provider
  reference, provider fee unknown) through the receivables capability. A mismatch parks the event on a worklist,
  never posts. The browser redirect ("success" page) is never evidence.
- **Unknown outcome**: an intent Pending past expiry is polled by the worker; still unknown parks (CONNECT-1 rule).
- **Refund/dispute**: a refund is its own confirmed operation creating a provider refund; the verified refund event
  posts a negative payment/credit; a dispute event reopens the balance and flags the document.
- **Payout reconciliation** (later): provider payouts (gross - fees) matched to settled intents; fees post as expense
  (G12), the receivable is never netted.

## 3. Silent-harm risks (one discriminating red each)

1. **Forged or unverified success.** A redirect or an unsigned POST marks an invoice of 235.20 paid; goods released.
   Red: a callback with a wrong signature, a stale timestamp or another provider account id posts nothing.
2. **Duplicate event, double payment.** The provider redelivers `payment.succeeded`; 235.20 applied twice: balance
   -235.20, a later refund to the customer of money never received. Red: the same event twice posts one payment;
   two distinct events for one intent post one (state CAS Pending -> Succeeded).
3. **Minor-unit scale.** The provider reports 23520 (cents); read as units it settles 23,520.00, or the reverse 2.35.
   For JPY (exponent 0) the same code must read 23520 as 23,520. Red: amounts compared in minor units with the
   currency's exponent; a mismatch parks.
4. **Crossed tenant or company.** Routing by an id in the body: tenant A's event settles tenant B's invoice with the
   same number FN-000001. Red: the event resolves only through the installation in the URL, whose company must equal
   the intent's stored company; the provider account id must match the installation.
5. **Stale document.** Link issued for 235.20; the invoice is voided and reissued at 210.00; the customer pays the old
   link: 235.20 lands on a void document. Rule: the intent binds the document revision; a payment for a non-live
   revision posts as unapplied credit on the customer (visible), never on the void. Red: that case.
6. **Partial capture or currency switch.** A provider event for 200.00 or in USD settles the CAD 235.20 intent in
   full. Red: parked, nothing posted.
7. **Secret in CI.** A real key in a fixture or env leaks; tests then hit the real provider. Rule: CI uses the fake
   provider (signed with a generated test secret) only; a key pattern scan refuses a commit with a live key.

## 4. Build slices (thin first)

- **s1 Intent, fake provider, verified callback, settle.** Platform tables (migration: Critical), installation +
  secret reference, endpoint, raw event store, settle into `customer_payment_post`. The fake provider signs events
  exactly as documented by the chosen provider. Reds 1-4, 6, 7. No UI beyond the intent on the invoice page.
- **s2 Pay link.** "Send pay link" on an open invoice (confirmed), email through COMMS/CONNECT-1; expiry; red 5.
- **s3 Terminal (tap-to-pay in the provider's app).** A terminal checkout intent created from the counter sale; the
  provider app collects the card; the verified event releases X28's waiting sale.
- **s4 Refunds and disputes.**
- **s5 Payout reconciliation and fees** (needs G12 ledger and a bank/clearing account).
- **Customize:** tenants choose which documents offer a pay link (a declared binding on an open-item type), not the
  settlement rule.

## 5. Numbers needed

- Webhook volume (events per day: 2-4 per payment); acceptable settle latency (proposed p95 10 s from event to
  posted payment, which bounds the counter wait in X28).
- Link expiry (proposed 30 days for invoices, 15 min for terminal); polling cadence for unknown outcomes.
- Currencies per company (CAD, USD); provider fee model for s5.

## 6. Depends on

The owner's provider ADR (one-way door), CONNECT-1 framework (installations, worker, secret store), the receivables
payment post (or the OPEN-ITEM core when invoices move), COMMS for links, X28 s1 for the counter channel, G12 for
s5. Critical: the migration and the grant of the settle path.

## Questions for the design read

1. Is the settle step a separate worker transaction after storing the event (proposed) or inside the webhook request?
2. A payment for a voided revision: unapplied credit on the customer (proposed) or automatic provider refund?
3. Does a pay link allow partial payment of the balance (deposits) or only the full open balance (proposed s2)?
4. Who may issue a refund (a permission, and an approval above an amount)?
5. Does the provider app's tap-to-pay correlate to our intent by a metadata reference we pass in (needed), and what
   happens if the cashier keys the amount in the app by hand (a mismatch parks: acceptable at the counter?)
