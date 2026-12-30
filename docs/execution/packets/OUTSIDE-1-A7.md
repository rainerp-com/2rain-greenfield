# OUTSIDE-1-A7 — "A fixed amount, or an amount of the record, is paid", before any step

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-A7` from packet/OUTSIDE-1-A1 at eb97c080cb. Design: `OUTSIDE-1-SITE.md`, sections 9, 16 (row A7) and 17. Critical: money.

**RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? The rule on an action that waits until its bills are paid (`guardMove`, `billsPaid`), widened by one member; yes, on every record type from which a customer is billed or for which money is held. No new kind, page or button.

## Before code
- **Carried by:** `bills-paid.ts` (what can be chosen, what a person reads), `readPaid` in `bills-paid-fact.ts` (the one reader of what is paid and held, under the lock), `going-out.ts` (asked again at the hand-over), `askedWhen` of A1, the money fields a credit limit can name (`credit-limit.ts`).
- **New:** `amount` on the condition: a value with its currency, or a money field of the record. In files of its own: `paid-amount-schema.ts`, `paid-amount.ts`, `paid-amount-fact.ts`, `paid-amount-draft.ts`; one line in each shared list.
- **Not built:** a second reader of payments, any booking, conversion of currencies, cards, a new kind.
