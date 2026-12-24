# READ-SCOPE-1 — a company hides a field from a role, and lets a role see only its own records

Status: BUILDING (design; nothing here is built yet)
CI tier: pending full
Branch `packet/READ-SCOPE-1` from `origin/main` 28e63b0b0. Critical: rights. Every choice is the company's own, in Customize, on its own roles, and off until made.

## Design (one page)
**One declaration, `roleReads`**, beside the staff roles and not inside them: a role, a record type, the fields hidden from it, and optionally the person field that must name the signed-in person. Beside, because a new version of a role would otherwise drop the choice in silence. It changes no grant and no role version, so it holds at once for everybody who has the role, in every version, when the release goes live, and a rollback takes it back. No migration.

**Who is asked.** The policy answers one more question: which roles does this person hold, live. An answer without the list (a workflow, a caller of an older kind) counts as every restricted role: too little is shown, never too much. A person with two roles is held to the stricter one in every company; the approver reads that. The owner's seat and a role with every permission cannot be restricted.

**1. A hidden field** joins the set that `fieldsWithheldFrom` (COST-HIDDEN-1, EXT-FIELDS-1) already takes out of a query before anything is read. No second mechanism. What is worked out from it goes with it: shown calculations, stored formulas, totals, copies by a button. An operation that names a hidden field is refused before it runs, with one sentence whatever the value, so a guess by saving tells nothing either.

**2. Own records only.** Every read of the type gets one more condition, inside SQL, before count, page, sum and search: the person field is the signed-in person's record (or sign-in). Lines follow their record. A person linked to no record sees none. A total, figure, board count or report over the type from another record cannot be cut to the person's own rows everywhere, so there it is withheld or refused, not shown partial. A link to a record that is not the person's own says "not visible to you". An operation on such a record is refused as if it did not exist.

**3. What cannot be withheld is refused, in words.** A closed list, as `LINK_DEPENDENT_REGISTRY` does it: each place of the application that can name a field or a type is written down as "withheld when read", "follows it" or "would still show it". A place not on the list counts as "would still show it", so a part built later is refused until somebody rules on it. The refusal names the part. Checked for every change, so nobody can add a paper, a rule or a condition that gives a hidden field away afterwards. Refused also: the field that names the record, a field that must be filled by that role, a unique one.

**4. A price made from a cost** (after 1 and 2): a tick for one starting value, on LOOKUP-KEEP-1's engine, unchanged. Waits until that packet is final.

**Customize:** one change kind, `declareRoleReads`, by form or assistant; the approver reads who will no longer see what, and what goes with it. Closed in the real sign-in until its own review.

## Not in it
Links and stages as hidden fields; papers already made; an assistant's earlier answers.
