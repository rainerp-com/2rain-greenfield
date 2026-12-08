# X14-CONTRACT-SIGNING confirming read (Mythos, 2026-12-06)

Read of 7c5a66897. Binding for amendment round 2. No new owner ruling needed.

```text
VERDICT: AMEND
Confirming read of docs/design-notes/X14-CONTRACT-SIGNING.md at origin/packet/X14-SIGN-DESIGN 7c5a66897 ("note:N" = line N),
against origin/main ec5e1a62b and S3 3cbd7bdde. Read-only; nothing run. The shape holds. Items 1-2 make 4a-1 fail as
written; 3-4 weaken key trust; 5-9 are one-line fixes. No new owner ruling is needed.

1. Signing kills the signer's own grant. note:190-193 makes a sign grant live only while status = 'open', inside
   contact_live_grant. Scenario: Morgan signs, status becomes 'complete', every later call is refused: receipt page and
   download (note:43-46, 398), the 10 s seal wait (275), the exact retry (279-280), the void shown to her (379-380, O1, O8).
   Fix: signature_grant_current compares the pointer only; status = 'open' is checked by open and sign alone (257 has it).
2. The receipt bytes cannot be built. The API builds them before contact_sign (note:252-256) but they contain occurredAt,
   which the database observes during that call (146, 292). The equality check can never pass; same for the void receipt.
   Fix: the API puts a proposed occurredAt in the bytes; contact_sign stores it only if it is at or after verified_at and
   at most 5 s before staff_observed_time(). Say plainly that the contact login proposes the time within that bound.
3. A stolen key can still mint a trusted successor. O6 covers "lost or stolen"; note:364 gives break-glass to a lost key
   only, and after theft `sealer:rotate` (355-357) has the stolen k2 certify k3. Scenario: the thief signs their own k3'
   with k2; a pin-only check walks k1 -> k2 -> k3' and prints "valid" (note:51 even drops "revocation not checked", 323).
   Fix: a chain that passes through a revoked kid is untrusted (API and verifier); the replacement for a stolen key is a
   break-glass root; UNIQUE(predecessor_kid); note:51 prints the same words as 323. Add this rule to the ADR draft.
4. Restore forgets revocation. The sealer file holds spki, activation, predecessor, statement (note:351-354), not retired
   or revoked. Scenario: restore to last week; the stolen k2 is active and unrevoked again, the published set vouches for
   it, forged seals verify; re-registering k3 collides with the one-active-key index. Also no function is named for
   register, retire or revoke, and note:177 says the sealer may execute nothing else.
   Fix: the file records retire and revoke entries, replayed on start; name the three functions and their login; fix 177.
5. Point lock order (finding 8a) rests on a wrong cite. note:209 says the S1 issue path takes the account first; on main
   it locks the header FOR SHARE inside contact_recipient (0116:134-137, 338) before the account (341). Scenario: point
   holds the header and waits for the account, sign holds the account and waits for the header; one is killed.
   Fix: point reads the recipient without locks, locks the account, then the header FOR UPDATE, then re-checks.
6. Controls that do not yet kill exactly one assertion (note:483-498):
   R5: "verified_at <= 5 min old" (250) is not true for NULL and still refuses. Fix: measure age from answered_at.
   R1: must say occurredAt is edited to an EARLIER time, or check (6) (337) also fails. R14: shadowed if
        disclose_event_id (145) is NOT NULL; say it is nullable in the table and required by the function.
   R13: contact_version_allowed is called from contact_live_grant (0116:190), not contact_recipient; rename the weakened
        place, and withdraw the disclose permission by policy (a new release kills the grant by fence first).
   R2, R3: the receipt comparison (252-255) is a second defence unless the test's receipt bytes carry the obligation's
        current pointer, version and digest. Say so in both rows.
7. note:245-251 does not list that the challenge belongs to this session and grant (handle_digest, grant_id; S3 0125:246).
   Scenario: after a reissue the old tab's challenge is used under the new grant. The race row at 414 relies on it. Add it.
8. Staff bundle download (note:398-399) names no permission, yet holds the PDF. Fix: require documents view and download.
9. Small build gaps: (a) note:224 `intent::text::jsonb` on a bytea gives hex, not JSON; use convert_from(intent,'UTF8').
   (b) SQL cannot tell a "verified" seal (172-174), so a junk seal is never handed back to the sealer; give the API a
   small flag function and return flagged outcomes. (c) The sealer cannot read the database clock, so a host 6 s off
   seals nothing (272); return the time from signature_seal_work. (d) Files list (454-476) omits the login bootstrap,
   package.json scripts, the root-kid config reader and the /.well-known route; "grant-inventory test" has no file name.

Findings 1-18. Resolved in the note itself: 2, 6, 10, 11, 12, 13, 15, 16, 17. Resolved once item 6 fixes the control:
1, 18. Resolved, but the fix opened a gap: 5 (items 2, 9a), 9 (item 1), 14 (item 9d). Partly resolved: 3 and 4 (item 3),
7 (items 4, 9b), 8 (item 5; header FOR UPDATE and "point revokes no grants" are in).
Rulings O1-O9: all nine written as decided (note:525-545). O1 and O8 cannot work until item 1; O6 is narrowed by item 3.
ADR-0078 draft (note:566-588): the four corrections are in (all seals of a revoked key replaced, anchor rule, retained
assertion, root pinned outside the database). Add item 3's rule and the words "deployment-global" (O4).
4a-1 after S3 lands: dependency and renumbering stated (16-23); every listed existing file is on main; the change
document works (main's record/revision index is not unique); DOCUMENT_PERMISSIONS is as cited. Blocked by items 1, 2.
New trust weaknesses: time: item 2. Keys: 3, 4. Canonical bytes: none. Company ceiling: item 8 only. Locks: item 5.

Could not verify:
- Nothing was executed (no PostgreSQL, tests or pnpm); lock and control conclusions come from reading SQL and the note.
- Whether adding voidSignature to DOCUMENT_PERMISSIONS changes existing tenants' policy bytes or needs a role migration.
- Whether S3 touches the 4a-1 package files (only its migration was read); where logins and deployment config live; the
  Record rendering file; the missions copy of the first read; canonicalize.ts and the patch parser were not re-read.
```
