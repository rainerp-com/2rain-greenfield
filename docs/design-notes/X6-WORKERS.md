# X6 Workers

**Owner rulings.** One login maps to one worker. Cost rates are dated. A status move records who acted and when. “My jobs” is a view today. Row access comes later under a separate identity and isolation decision.

A technician completing a repair, a driver delivering an order, a fitter recording hours and a picker finishing a pick all need this. Two people with the same name can earn different rates and sign different jobs. The link uses the scoped account and record IDs. A rename leaves the link intact.

## Account and record

A sign-in account may be linked, by an owner's audited act, to exactly one declared record in its tenant and environment. The server resolves the signed-in person to that record. Each target can have at most one live account. A second assignment on either side refuses. An explicit unlink ends the prior assignment and preserves its history. A subsequent link records the previous and new principal, actor, target and time.

The first-party app declares the party as its target and requires an active worker role on an active party. Platform code consumes the compiled target declaration, including the eligibility condition. The platform stores a generic record type and ID. The party and its role are tenant-shared. A company B job can be assigned to a worker also used by company A. Employment by a particular company is outside v1. The company-specific fact is the rate.

Only the identity process performs the owner action. Its writer checks the live scoped owner session and the declared target under lock, returning the same refusal for foreign and unknown IDs. The link table uses forced RLS, a scoped account FK, two partial unique indexes over live assignments and no direct application grants. Pilot startup checks serving and workflow roles cannot write links. The identity-origin admin surface belongs to W1. The party page's “Linked to” read belongs to W2.

The serving role gets a read-only resolver. Views and moves use the same resolver inside the caller's transaction. Tenant and environment come from that transaction. It locks the active account and live link FOR SHARE and rechecks target eligibility in scope. A missing link, inactive account or inactive target yields no record. A concurrent unlink or deactivation waits for a protected move that already resolved the link. After recovery and re-enrollment an active signed-in person can do ordinary work. ADR-0081 reserves the 24-hour decisions_after gate for proof decisions.

A link confers no permissions. Existing policy, grant and company checks still govern every read and move. W1 uses the existing staff-owner role. Once X42 S2 supplies its proof-consumed membership and grant writer, a distinct administration permission can be granted through S2.

## Fields assigned at a move

A field declares which moves assign it and which context value it takes: the instant, acting principal or acting linked record. One field can cover multiple moves, including “last status change”. The declaration follows FieldNumbering.assignOn and requires a reader rung. Exclude assigned fields from every ordinary input, including create, edit, generic update, imports and Customize. Refuse supplied values at the server.

Read the server instant once under the record lock. Write that instant to both the change document and the business field as timestamptz. Derive a business date in the company's calendar. Revisions order moves even if the host clock steps backwards. Store the acting principal ID on every move so later relinking preserves attribution. A human without the required live record receives worker.notLinked. Only an explicitly admitted nonhuman actor can have an empty linked-record stamp. Its principal remains visible.

Re-entering the status replaces the displayed stamp. Earlier values remain in change documents. Reversing a move leaves the stamp unless the definition declares a change. A separate historical import accepts supplied stamps and records their imported provenance.

## Dated cost

Declare a company-owned labour rate. Reuse billing's dated selection in terms.ts (headsAt) and its append-only publications. Look up the worker in the entry's company using the entry's stored work date in the company calendar. Choose the latest effective start on or before that date and the latest publication for a same-date correction. Use the company's functional currency. Keep rates on the company-owned record only.

At approval, a missing rate refuses with rate.missing. Use X12 stored decimals. Freeze the rate row ID, value, currency, exact hours, rounding rule and cost on the entry. Convert duration to hours before multiplication and round once, half-even, to the currency exponent. A later backdated rate leaves the approved amount intact. An explicit reprice creates a visible revision. Payroll, overtime and currency conversion are outside v1.

## “Mine” in views

Bind the reserved CONTEXT_OPERAND_IDS.currentUser for the signed-in principal and a sibling context ID for that person's linked record. Reuse the business-date binding pattern in list and saved-view filters. Resolve on the server for each viewer, including shared views. Client-supplied replacements refuse. Keep resolved identifiers out of saved definitions, cache keys and export headers.

Run the filter within the viewer's existing tenant, environment, company and grants. A missing link produces zero rows and “You are not linked to a worker”. Show “Filtered to you. Others with access can see these records.” Customize can draft this filter and explain the separate row-access decision when asked to restrict visibility.

## Slices

| Slice | Deliverable and dependency | Evidence |
| --- | --- | --- |
| W1 · Critical | Account link, identity writers, audit, runtime resolver, boot check and owner action. Depends on SIGNIN-1. Take the branch's next migration and renumber at integration. | Both uniqueness constraints, scoped refusals, role grants, account and target liveness, resolve racing unlink. |
| W2 | Gated worker option beside salesperson and “Linked to” on the party page. Follows W1 and the released enum widening rules. | Older definitions retain their options. Eligible and ineligible parties are distinguishable on the page. |
| W3 · Critical | Fields assigned at transition. Depends on W1 for the linked-record value. | Refuse forged fields and an unlinked human. Compare the instant to the change document. Exercise re-entry, edit and historical import. |
| W4 · Critical | Labour rate and frozen time cost. Depends on W1, W2, X7 and X12. | Missing rate, same-date corrections, backdating, company isolation and a work date at a company-day boundary. |
| W5 | Viewer-bound list and saved-view filters. Depends on W1. | Refuse a client value. Two viewers see their own rows. An unlinked person sees zero rows with the disclosure. |

W2, W3 and W5 can proceed after W1. Customize uses these same declarations and negative cases.

## Read findings applied

| Finding | Decision |
| --- | --- |
| 1 · Writer authority | Audited identity-origin action, read-only serving role and a pilot boot check. |
| 2 · Grants | Staff-owner now. X42 S2 owns future grant changes. Policy never reads the link. |
| 3 · Stale or foreign link | Resolve under account and link locks in the caller's transaction. Check the declared target in that scope. |
| 4 · Recovery | Retain ADR-0081's proof-only cool-off for ordinary work. |
| 5 · Missing actor | Refuse an unlinked human and retain the principal ID for every actor. |
| 6 · Stamp semantics | One instant, explicit re-entry and reverse behavior, historical import provenance, generic edit refusal and company-local dates. |
| 7 · Declaration | Field-side assignment follows assignOn and requires a reader rung. |
| 8 · Wrong rate | Reuse billing correction order. Freeze the company-currency rate and exact calculation on the stored work date. |
| 9 · Party vocabulary | The app declares the role condition. Share workers across companies and isolate rates. The read could not confirm enum widening on its base. This tree contains the prepare-time widening implementation and its packet. W2 uses that path. |
| 10 · “Me” | Bind the reserved principal ID and a sibling for its linked record. Shared views resolve per viewer. |
| 11 · Reassignment and numbering | Audit both principals. Scope uniqueness by tenant and environment. Allocate migrations on the branch. |
