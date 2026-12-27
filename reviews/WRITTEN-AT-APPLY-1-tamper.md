Verdict: REVISE
787b3b69a7045a88e7ae3a0704ec5d7818bf213f

Tamper read of b0d18ddb2..787b3b69a, one question only: is a design that nobody approved, or one altered in the database, refused as surely as before? By reading only; nothing was run. SVC = packages/postgres-provider/src/customization-service.ts, M = db/migrations, PROOF = packages/postgres-provider/src/stored-release-proof.ts.

**In short.** For the design that is live the answer is yes, and for its stored bytes it is better than before: they were never hashed at a load. For the list of changes behind a platform upgrade the answer is no: one comparison that ran at every save is gone, and the ERP's own login can use that. The cure is small and needs no compile.

## Blocking

1. **After a platform upgrade, nothing asks any more whether its list of changes is the list the company really had.** Weaker than before, for permissions, and one login that is not the owner of the database can do it.
   - **Before:** every save, review, publish and upgrade compared the upgrade's list with the changes of the design it started from ("the upgrade patch chain differs from its source release", SVC 7151-7160 at b0d18ddb2), and made the upgrade again.
   - **Now:** that comparison runs only while an upgrade is staged or approved by its own ID (`#reproduceUpgrade`, SVC 7162-7169). Afterwards `#state` compares the upgrade's list with `approved_changes` (SVC 7920-7928), but the trigger copies `approved_changes` out of that same upgrade row (M/0380:16-24, 58). A row is compared with its own copy. `upgradeFence`, which the old comparison needed, is still filled in (SVC 7956) and read by nobody.
   - **Why the upgrade that is signed need not be the one that was proved:** the staff worker proves upgrade U1 and prepares its review, but a preparation does not name an upgrade. The terms to sign look it up again by source and candidate only (M/0301:701, `staff_release_terms`). Two rows can fit, no order is given, and the first one is taken. The approval is then bound to whichever came (apps/api/src/staff-decisions.ts:200-206).
   - **Example.** "See cost" was narrowed to Office. The worker has prepared upgrade U1, a correct one. Somebody holds the ERP's login (`north_star_runtime`), also in a pilot. They add two rows, no UPDATE needed:
     (a) in `tenant_releases` a second row for the same shipped base, same root and same first-party revision, with an early `created_at`. The login has INSERT on the whole table (M/0003:540), the root is not unique, and `#releaseIdForRoot` takes the oldest (SVC 7072-7074);
     (b) in `customization_upgrades` a row U2 (M/0032:79, never revoked) with the same source and candidate, that second base, and a list without the narrowing. The unique key and both triggers accept it.
     The owner reads U1's correct text and signs. If the lookup gives U2, the approval names U2 and its short list. `#activate` asks only that the base is the oldest one with that root (SVC 6540, 7831-7843): it is. The design that goes live is the correct one, but the company's history has lost the narrowing. The next save is not refused; before, it was. At the next platform upgrade the changes are made again without the narrowing, and its own check passes, because the live list is the short one. Everybody sees cost again, unless the owner notices that one line in the upgrade's text.
   - This is the very harm the control `an-upgrade-leaves-nothing-out` names ("the ERP's login may write a prepared upgrade, and one that leaves out a narrowed right would give it back"). It is guarded at one door only.
   - **Cure (one):** put the old comparison back where the live design is read. In `#state`, when the live design came through an upgrade, read the state of `upgrade.sourceReleaseId` before `base.fence_limit` and require the same list of changes in the same order, else refuse. Reads only, no compile; `upgradeFence` is there for it. A company whose source approval waits for reconciliation stays refused, as it was. Test and control: approve and publish through a planted twin as above, and the next save is refused.

Nothing else blocks.

## The table

"Owner" is the owner of the database or a superuser. No login of the platform has UPDATE or DELETE on these tables, except the pointer; rules refuse both (0003, 0004, 0029, 0032).

| Stored thing | Who can write it | What refuses an alteration now | Against the whole replay |
|---|---|---|---|
| Design bytes and the digest beside them (`app_package_revisions`) | ERP login: new rows. Alter: owner | Both must be the digest the manifest names (PROOF:90-97), at every load | Stronger: no load hashed them |
| Parts (`release_artifact_blobs`, links) | ERP login through `stage_release_artifact`, and new links. Alter: owner | Each part hashed, and exactly the manifest's list (PROOF:63-89) | Stronger at load. Before, the parts were made again for the next change |
| Manifest, root, attestation (`tenant_releases`) | ERP login: new rows. Alter: owner | The root hashes from the manifest; root = the approval's root for every live step (SVC 7917-7919) | Same for one altered row |
| All of the above together with the approval's root | Owner, about five tables | Nothing | Weaker, openly said. The running server used an altered design at once, before and now; the replay only noticed it at the next save |
| A live change (`payload`) | In a pilot only through `staff_propose_customization`; else ERP login: new rows. Alter: owner | Its digest (SVC `#readPatches`) | Same |
| A live change with its digest | Owner | `approved_changes` | Same |
| A live change with its digest AND `approved_changes` | Owner, two rows | Nothing. The signed terms still hold the old digest, but no load reads them | Weaker (Filed 1) |
| A change planted beside the approved one | As above | Not in the approval, so passed over | Same safety, no lockout. In demo mode see Filed 4 |
| `parent_revision_id`, `base_release_root`, `created_at`, acknowledgement of a live change | Owner | Nothing | Weaker, small: used as history and to find what does not fit at an upgrade; a person reads the result |
| Approval | Pilot: only the verifier's login, and the row must fit a signed decision of the same transaction (`staff_bind_approval`). Demo: ERP login | Immutable; root compared | Same in a pilot; demo: Filed 4 |
| `approved_changes` | Only the trigger. What the caller sends is overwritten | A CHECK: NULL only while it waits for reconciliation; `[]` is refused at the next save | New. But for an upgrade it repeats the row it should judge: **Blocking 1** |
| Prepared or approved upgrade | **ERP login: new rows, also in a pilot** | List = live list, only at staging and approving by ID | **Weaker: Blocking 1** |
| Base of an approved upgrade, altered with payload and digest | Owner, one row | Nothing | Weaker (Filed 2) |
| Signed terms | Identity login through its function; altered by nobody (trigger) | Compared once, in the migration | As before: never read at a load |
| Verification evidence, worker's witness | ERP login; verifier | Asked when a review is inserted and at activation, not at a load | Same |
| Pointer to the live release | Pilot: verifier; demo: ERP login | Must be the newest verified switch (`readVerifiedServing`, `#repair`) and have an approved way back to the shipped base | Same |
| A waiting draft | As a change | Made again at review and at publish, root compared (SVC 7139-7144) | Same |

**2. What the approver approved.** The root, the difference and its text stand in one approval, and the terms are worked out again when the decision is applied. What goes live is bound to that. With today's code: only the draft is refused. A set is one change. Taking back loads both releases, now proved. A second approver changes nothing here. Drafted again: another change, another release, another review. The one thing that is not bound is WHICH upgrade row stands behind the approved result (Blocking 1).

**3. The database's own list.** The function is revoked from PUBLIC, its search path is fixed, and it reads the company of the new row, which row security has to accept. The trigger runs before `zz_staff_bind_approval`, and that one changes none of the values it reads. There is one INSERT in the product (release-approval-service.ts:316), used by the staff worker, the command line, taking back and upgrades; all pass the trigger. I found no code that copies approvals into a sandbox. A full restore keeps the column; loading data only, with triggers on, could make `[]`, which locks and does not open.

**4. The migration.** "Waiting" means locked: draft, review, publish and upgrade are refused, and so is everything built on that approval. The company goes on working on its live design, and Take back does not ask the list. Nothing opens. The update joins on `approval_id`, which is unique over all companies, and each list is read with that approval's own company and environment: no mixing. Rows without signed terms are taken as they stand (Filed 3).

**5. Another release as a start.** Another company or environment: refused by the WHERE and by row security, the same as before; the comparison in PROOF:58-62 repeats the WHERE. An older approved release: it needs a verified switch, as before, and then its own approval is asked. A sandbox's release: scoped by environment, and its approval too.

**6. Time of check.** State, root, release and changes are read in separate transactions on the ERP pool. That is safe: the release is held against the root the state found, changes against the digests the approval names, and the bytes that were hashed are the same objects that go to the worker; they are not read again. Publishing holds the release lock. The compile cache lives in one service object and ends with it or by size; its key hashes the whole parent release, all changes, the acknowledgement and the profile. A draft and its second making have different keys, so the second making is a real one.

**7. Controls.** All nine take their guard away. I traced the seven about proof: six turn red for the reason they name. The two about removals (`a-plan-taken-off-ends-overbooking`, `a-removal-without-effect-is-refused`) belong to the other read. The red of `an-upgrade-leaves-nothing-out` proves less than it says (Filed 5). The control that was taken out, `every-kept-release-is-proved`: the reason is right. The loop it guarded is gone, and a kept step is still held against the recorded root in `#reproduce`.

## Filed

1. **The record says more than the code does.** DESIGN section 1 says somebody must also rewrite the staff proof and the evidence to stay unseen. No load reads either: the change and its approval are enough. Correct the sentence. If it should be true, compare with the signed terms through a small definer function: the ERP's login may not read them.
2. An approved upgrade's base, changed by the owner in one row, makes a company that is behind look up to date, and the upgrade is no longer offered. No right changes. Cure: keep the upgrade's payload digest in the approval too.
3. **Older approvals without signed terms** (made on the command line) are taken as they stand. A change altered with its digest before the migration was refused by the replay at the next save, and is now accepted for good. The same for a signed change altered between its preparation and the signature: the terms are made from the altered row. Owner only, both. Say it in the record.
4. **Demo mode only:** the ERP's login may write approvals there, and an approval without a review names every change that gave that release. A change planted before the approval, dated earlier, is then taken as history for the real one. Before: a lockout. In a pilot this cannot happen: a review refuses a release with two changes.
5. `an-upgrade-leaves-nothing-out`: the planted upgrade carries another release (the waiting "Crate"). Without the guard it is still refused, by the root comparison; the test turns red only because the message differs. Plant one with the correct result and a short list.
6. No control for: the hash of each part and the exact list (the rights the server enforces stand in the parts), the trigger that overwrites what the caller sent, and the root of an upgrade made again. All three have tests. `another-companys-release-is-no-start` guards a repetition of the WHERE; the real guard is row security.
7. The ERP's login can add a link to the live release. An extra part now refuses every save, and it cannot be deleted. Lockout only, not a hole. Cure: refuse new links once a release has an approval.
8. There is no way out of "waiting for reconciliation" except by hand in the database. Name the steps in the operations notes. An honest company can get there if two drafts gave the same release and an old signed approval names only one.
