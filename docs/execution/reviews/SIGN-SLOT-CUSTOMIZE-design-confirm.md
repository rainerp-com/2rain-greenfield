VERDICT: BUILD WITH AMENDMENTS (11 new; 1, 2, 3 and 10 are production-harm; 1, 2, 5, 6, 10, 11 gate S2; 3 gates S3; none gates S1)

Read: origin/packet/SIGN-SLOT-CUSTOMIZE-DESIGN 07ed7efc4 (note docs/design-notes/SIGN-SLOT-CUSTOMIZE.md, record
docs/execution/packets/SIGN-SLOT-CUSTOMIZE-DESIGN.md) against the X14-SIGN-4A1 code in the same tree (4ad08b8e4).
Read-only: nothing run, no tests executed, nothing edited. Every file:line is on that tip. "0128" is
db/migrations/0128_contract_signatures.sql; "note:N" is a line of the design note.

SLICES
- S1 (rules, members, Roll back guard, rung): MAY BE BUILT NOW, stacked on packet/X14-SIGN-4A1. It lands only after
  X14-SIGN-4A1 merges (note:599). Amendments 4, 8, 9 are wording the S1 builder can fold in; none changes S1's shape.
- S2 (migration, Critical): waits on S1 merged AND amendments 1, 2, 5, 6, 10, 11 written into the note §8 / §4.3 / §4.4 first.
- S3 (forms, record): waits on S2 merged AND amendment 3 (the missing open-line sentence) in §6.
- S4 (drafter): waits on S3. No amendment.

------------------------------------------------------------------------------------------------------------
THE 11 ITEMS OF THE FIRST READ - are they truly answered?
------------------------------------------------------------------------------------------------------------
All 11 are answered in the note itself, not only in the record table. The record table matches the note.
 1 Roll back        ANSWERED. Guard beside customization-service.ts:2534 running the same function as publish (note:198-210),
                    R1/R2, obligations-driven section, control, door 6. The guard position is right: both releases are
                    loaded at :2531-2533 before the approval at :2537. BUT the "two edges" claim is incomplete - amendment 4.
 2 Slice order      ANSWERED. S1 -> S2 migration -> S3 forms -> S4 (note:603-630); "package revision + 1" is gone.
                    Leftover S3 wording inside S2 - amendment 7.
 3 Unsignable slot  ANSWERED. Three predicate sets (note:302-310), one changeSet (note:103-105, :338-341). Checked:
                    patch.ts:649-656 admits 2-16 members; customer-link.ts:71-74 refuses an unlisted slot, so the
                    changeSet builder must build the link member itself, as the note says (the server mints the ID).
 4 Retired exempt   ANSWERED. §3.4 names :497-504, :508-521, :532; C14-C16; targets filter; SQL fence. Checked that the
                    SQL fence cannot break void: the void branch returns at 0128:477-478 before the slot is read (:494).
                    Either placement of the lifecycle read is safe: signature_slot's other callers (0128:410, :750, :885)
                    all sit behind a live grant, and a retired slot has no sign link (C9).
 5 Dead invitation  ANSWERED for the release/fence case (note:416-423, :367-372). Two new gaps - amendments 1, 2, 3.
 6 Caller tenant    ANSWERED on the SQL side. No t/e parameter; document_identity() is 0048:37-42 (session settings),
                    as 0128:981/:996. The "0 when no identity" return is a new hole - amendment 10.
 7 C13              ANSWERED on paper; citations now correct (0128:528-531, contact-identity.ts:238-239). Not buildable
                    exactly as written - amendment 5.
 8 Unnamed S1 work  ANSWERED. One sentence in it is false - amendment 4 (last bullet).
 9 Controls         ANSWERED. retired-history mutation now adds a filter; re-add half dropped; unit checks marked.
10 One-way doors    ANSWERED. Doors 6-9 added; C17 bounds the jump; name unique among active slots.
11 Generic wording  ANSWERED. "contact", template format.locale (document-template-schema.ts:44), 4b scope stated.

------------------------------------------------------------------------------------------------------------
NEW AMENDMENTS
------------------------------------------------------------------------------------------------------------

1. [PRODUCTION-HARM, S2] The two new "is the invitation live" readers must not call contact_live_grant.
   Note:499-501 defines live_sign_invitation_count() by "the contact_live_grant predicate, 0128:263-286", and
   note:504-505 defines invitation_live as "... and a live grant exists".
   Code: contact_live_grant locks the contact account FOR UPDATE (0128:271-273) and calls contact_recipient
   (0128:278), which runs set_config('north_star.principal_id', <the grant's issuer>, true) (0128:238-239). That
   replaces the session's staff member for the rest of the transaction. The 0128 code already knows this and repairs
   it by hand ("Checking the original issuer may have installed its authority in the transaction", 0128:673-674).
   signature_record_lines evaluates document_granted for view, download and void per row in the same statement
   (0128:979-980, :985), and document_granted reads that setting (0048:44-55).
   Scenario: a counter clerk without the void permission opens a rental agreement that has two signature lines. The
   first line's invitation was issued by the owner. Evaluating invitation_live for line 1 makes the session the
   owner; line 2 is then filtered and its Download/Void buttons computed with the owner's permissions, and so is
   everything else the page reads in that transaction. (The void commit re-proves the staff session, 0128:447-451,
   so no void is written; the harm is a record read and buttons under another person's authority, plus row locks
   on contact accounts from a page view and from the Customize publish page.) It also needs the restore epoch,
   which neither caller has.
   Amend §8: both readers are computed from columns - the grant for the obligation at its current
   pointer_revision, revoked_at IS NULL, expires_at > staff_observed_time(), account generation equal, and
   (release_id, fence) equal to the live pointer. Columns alone miss one dead case: the record's contact was
   changed, so the grant is dead (0128:279-280) but would still read "Awaiting signature". For the record line,
   add: signature_recipient_peek(...) (0128:334-349; STABLE, no locks, no set_config) returns the grant account's
   contact. State "never calls contact_live_grant or contact_recipient".
   Add a PG control: a viewer without void permission, a line issued by someone who has it => can_void stays false
   (mutation: call contact_live_grant => "a record line was read under the issuer's authority").

2. [PRODUCTION-HARM, low; false statement to the owner] The publish warning counts signed invitations.
   Note:369-371: "3 signature invitations are waiting for a contact" from "live sign grants". A signed grant stays
   live for its receipt page by design (0128:261-262).
   Scenario: three customers signed yesterday. The owner publishes a field and is told three invitations are waiting
   and staff must request them again. Staff re-request signatures that already exist; each re-request is refused
   ("a complete obligation needs a void first", 0128:503-504), or someone voids a good signature to "fix" it.
   Amend §8: count only grants whose obligation has status 'open'.

3. [PRODUCTION-HARM, low; same class as first-read item 5] An expired or revoked invitation still has no sentence.
   Note:418-423 gives sentences for: live; release/fence moved; consent moved; retired. invitation_live is also
   false when the link simply ran out (maximumLifetimeHours, 0128:285) or the contact's account was re-issued
   (0128:274) while the release did not change. No sentence covers it, so the builder will fall through to
   "Awaiting signature" (today's surface-runtime.ts:6457-6458).
   Scenario: a 72-hour link is sent Friday; nobody publishes anything; on Tuesday the record still says "Awaiting
   signature" and the customer's link is dead.
   Amend §6: open, same release, no live invitation => "The invitation has ended. Request the signature again."
   Extend control sign-slot-invitation-ended with the expiry case.

4. [WORDING, with one control gap] "Every edge the live pointer can take" is four, not two (note:198-210, :215).
   - recover('revert'): customization-service.ts:1017-1066 restores the predecessor of a failed activation with no
     guard at all (not even assertOpenItemRolesKept). The owner reaches it from Customize (customize-screen.ts:584-590).
     The kernel commits the swap before it verifies (comment at :2637-2641), and signature_staff_terms reads the
     pointer directly (0128:490), so a signature can be requested under the unverified release before the revert.
   - Boot-time rollback: NORTH_STAR_ROLLBACK_RELEASE_ROOT (apps/api/src/main.ts:74, composition-root.ts:501-505,
     composed-application-runtime.ts:809) - an operator edge.
   Do NOT guard the revert: a failed activation must stay recoverable, or a tenant is stuck on a broken release.
   The note's second fences already cover both: the stored floor (form proposes 4, not 3), C12, and the
   obligations-driven section. So this is wording, not harm - but say it: list the two edges in §4.1 as
   "unguarded on purpose, covered by §4.3, C12 and §6", drop "no reachable edge breaks it", soften note:365-366,
   and add a revert case to control sign-slot-rollback (failed activation of rev 3, request, revert => the next
   proposal is 4 and the receipt is still listed).
   - Roll back of a retire release re-activates the slot and restores its sign links (L2-L4 do not look at
     lifecycle). Harmless (same consent, same revision), but note:161 says reactivation is "not offered". Say Roll
     back is the one way, or add R3.
   - Note:219-222 is false in one clause: "a chain ... with a rollback edge the guard now refuses becomes
     CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE". #reproduce replays patches only (customization-service.ts:2786-2870);
     rollback edges are not replayed and the guard is not a candidate rule. Delete the clause.

5. [WORDING / build gap, S2] C13 versus C13g cannot be chosen from what the API holds.
   confirm() receives only the reviewed digest, a hash of [requestId, terms, exp] (contact-identity.ts:225-228,
   :238-239; the stored intent carries the digest only, staff-identity.ts:775-789). There is no "reviewed consent"
   to compare with. Also, when the fresh terms are NULL (slot retired, contact removed, session ended) review()
   throws at contact-identity.ts:207 before any compare.
   Amend §4.4/§7.2: name the source - either the confirm request carries the reviewed consentId+revision (it only
   picks between two sentences shown to the same staff member; say it is never trusted for anything else), or the
   intent row stores them. Say that NULL fresh terms => C13g, and a C12 object => C12. Without this the builder
   will either skip C13 or invent the source.

6. [LOW HARM, S2] C12 is keyed with the locale, but a revision number is not.
   Note:507-508 fires C12 on the same (consentId, revision, locale) with different bytes; the table key is the same
   triple (0128:50). A slot at (id, 3, en-CA) with new words after (id, 3, en-US) was stored inserts cleanly
   (0128:569-572): two wordings under "revision 3". Reachable only by a hand-written patch on a lineage broken
   outside the guard (the floor is across locales, note:494, so forms never propose it).
   Amend: C12 fires when any stored row has the same (consent_id, revision) and different canonical bytes.

7. [WORDING] S2 lists things that do not exist until S3.
   C10 is a form refusal (note:273) and control sign-slot-floor asserts "form proposes 5" (note:572), both in S2
   (note:616-619); S2's "Test it yourself ... a draft proposes revision 2" has no form to draft with. Name the
   server function (next consent revision) as S2's subject and move the form assertions to S3.

8. [WORDING, S1] C11 compares names; the ID is minted from the slug.
   Two active slots "Customer signature" and "Customer-signature" pass C11 and mint the same fieldId; the owner
   gets "This document declaration already exists." (apply/document.ts:137-140), not a sentence about slots. The
   suffix rule (note:96-98) applies only when a RETIRED slot holds the stem. Either suffix for any holder or make
   C11 compare the slug.

9. [WORDING, S3] The obligations-driven section adds a read to every Record page of every type.
   Today a type with no slot reads nothing and takes no record lock (document-attachments.ts:237-238, :254-259).
   "or the record has any obligation" (note:404-405) needs a database read first. Say it is a plain existence
   check without the record lock, so pages of unrelated record types do not start locking.

10. [PRODUCTION-HARM if the setting is ever absent; S2] The floor answers 0 when it has no identity.
   Note:496: "0 when there is none or no identity". Note:253 and C10 say the form refuses when the stored maximum
   cannot be read. A session without north_star.tenant_id gets 0, which is a readable answer, so the form proposes
   "package revision + 1" - the exact proposal first-read item 2 removed - and the release publishes with a
   stored number and new words. The same shape in live_sign_invitation_count: 0 means no warning is printed.
   Not checked: whether the connection Customize drafting and targets() use always sets the tenant and environment
   settings (I did not find where withTrustedRequestTransaction sets them).
   Amend §8: both functions return NULL without an identity; NULL => C10 for the floor, and for the count the
   page prints the warning without a number. Extend control sign-slot-floor-tenant: no identity => NULL, not 0.

11. [WORDING, low; S2] C17 and the floor can refuse the server's own proposal.
   Note:126-127 says the server's proposal never jumps more than 1,000. After a re-baseline the proposal is the
   stored maximum + 1 (note:246-247), which can be more than 1,000 above the package revision; apply step 5 then
   refuses the form's own draft with C17, and the slot's wording can never change. Apply cannot see the database.
   Amend: say how the form gets there (several amends of at most 1,000, or measure C17 only for revisions the
   server did not propose), and add the case to §7.7.

------------------------------------------------------------------------------------------------------------
NEW CLAIMS CHECKED AGAINST THE CODE
------------------------------------------------------------------------------------------------------------
True: customization-service.ts:2504-2555 (no candidate compile; only guard :2534); candidate.ts:114-124 and its
single caller sandbox-worker.ts:74 - and the upgrade edge does pass the old live release as parent
(customization-service.ts:2816-2828, sandbox-worker.ts:64-67), so first-party upgrades run the lineage check;
documents.ts:475/:482/:490/:497-504/:508-521/:522-530/:532 and :59 (legalEntityScope); 0128:42-53, :64, :212-215,
:245-246, :322-323, :440, :447-451, :519, :528-531, :566-572, :672, :885-896, :968-989; targets.ts:350-352 and
:1097-1110 (no lifecycle filter); upgrade-replay.ts:59 (documentFields keyed by fieldId); patch.ts:519-525 and
:526-536; apply/document.ts:42-62; contact-identity.ts:207-214; document-attachments.ts:254-259, :273-275;
surface-runtime.ts:6457-6458; document-template-schema.ts:44 (three locales); slug() at
packages/customization/src/apply/shared.ts:100-107 (any non-alphanumeric run is a separator, so amendment 8 holds).
Not checked: "rungs 86-97 are reserved, 98 is next free" (note:514-515; only reader-rungs.ts:100 was confirmed) -
S1 takes the next free number at build time either way; whether the Customize connection always carries the
tenant setting (amendment 10).
False or incomplete: "two kinds of edge" and "no reachable edge breaks it" (amendment 4); the rollback clause of
note:219-222 (amendment 4); "(the contact_live_grant predicate)" as a safe reader (amendment 1).

------------------------------------------------------------------------------------------------------------
HARM CLASSES LOOKED FOR IN THE AMENDMENTS AND NOT FOUND
------------------------------------------------------------------------------------------------------------
- Signature bound to the wrong revision or contact: unchanged paths. A re-request takes the active slot's consent
  (0128:519); sign compares stored bytes with the grant release's slot (0128:885-896); the recipient is still
  resolved in SQL (0128:226-259). The amendments add no client-supplied identity (amendment 5's value, if carried
  by the client, only picks a sentence).
- A slot that can never be signed: closed by the three-way target and the one-publish changeSet. All IDs share the
  package namespace, so apply/document.ts:128 and documents.ts:482 agree.
- A slot that can never be retired: retire is an apply edit plus link removal; a retired slot is exempt from the
  rules that would later block it; C14-C16 only ask for the retire in the same change.
- Roll back bypassing the guards: closed for Roll back itself. The two other reverse edges are unguarded but
  fenced (amendment 4). The guard cannot strand a tenant: every refusal has a forward fix (retire, reword).
- Caller-supplied tenant: neither new function takes one.
- Void or download lost on a retired or vanished slot: the void path reads no slot and no link (0128:455-478);
  the bundle reads the obligation only (0128:992-1005).
