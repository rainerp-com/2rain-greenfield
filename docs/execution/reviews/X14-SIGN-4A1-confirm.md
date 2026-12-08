VERDICT: MERGE (integration may proceed)
Read-only confirming review of X14-SIGN-4A1 fix round 1, diff 3dbb5d290..340bfb3e3 (record tip f2e8f13e3), from archived
trees. Nothing was run here, nothing edited. This round found NO new production defect. D1, D3, D4 and D5 are fixed in
code. Each of the seven new controls was killed with its declared reason and restored green in CI (logs opened, see
EVIDENCE), and by reading, each mutation fails at the assertion that names its fix. Eight nits follow; none blocks.
"SQL:n" = db/migrations/0128_contract_signatures.sql line n at the fix tip.

1. FIRST-REVIEW DEFECTS

D1 FIXED. The Record builds a sign link's button with action 'request-signature' (apps/web/src/surface-runtime.ts:6413,
   kind carried from packages/postgres-provider/src/document-attachments.ts:219). The staff page takes the action from
   the link (apps/api/src/staff-identity-http.ts:44) and has that option (:195).
   Control x14-sign-record-request: forcing 'issue' fails "a sign link offered an update instead of a signature request".
D2 Out of this packet by ruling; not re-raised. See section 5 for what the later packet inherits.
D3 FIXED. sealVerdicts returns 'failed' only for a trusted, fully walked key with "a seal is malformed" or "the seal
   signature does not verify" (packages/postgres-provider/src/signature-receipt.ts:680-685); everything else is
   'unverifiable'. signature_seal_flag(co, seal) is tenant- and company-scoped and needs the same view permission the
   Signatures section needs (SQL:1011-1020 against SQL:985), so anyone who can see a bad seal can flag it. The contact
   login has no grant (SQL:1162) and the contact page no longer calls it.
   Control x14-sign-flag-trusted: with the condition forced true, a good seal under a wrong root reads 'failed' and the
   test fails "a good seal was flagged under a wrong root". Control x14-sign-flag-grant: with the contact login added
   to the GRANT, the catalog check fails "the contact login may flag a seal".
D4 FIXED. signature_reissue_allowed(prior, version) requires the obligation's version (SQL:597-603), is called in terms
   (SQL:639), and commit re-derives terms before it revokes anything (SQL:695-697), so a refused replacement leaves the
   good link alive.
   Control x14-sign-reissue-version: with the version term dropped, v2 terms come back non-null and the test fails
   "a replacement swapped in another version".
D5 FIXED. The task page's flow cookie has Max-Age 86400 (apps/api/src/contact-http.ts:395-402). The flow is a random
   value with no server-side lifetime of its own, and the session lives until the grant expires
   (0116_customer_link_views.sql:216), so the cookie was the only ten-minute limit on reading. An absent flow has its
   own sentence (:498-503).
   Control x14-sign-flow-lifetime: with 600 s restored, the cookie jar drops the flow at twelve minutes and the test
   fails "a slow reader lost the page flow". The test proves the cookie's Max-Age only, which is the right thing to
   prove here.

Notes the record says it addressed, each confirmed in code:
- Note 7: a void dated before its original is refused (SQL:540). Control x14-sign-void-order fails "a void was dated
  before the signature it voids".
- Note 8: contact_sign is retried once with a new proposed time (contact-http.ts:606-628). A refusal consumes neither
  the challenge nor the ceremony (SQL:911-914), so the retry is safe.
- Note 10a: --keys without --root prints "valid against the supplied key set (root not pinned)".
- Note 10c: the verifier prints the kind; bundles carry void.json; the Record says "this signature was voided".
- Note 11a: on rotation the predecessor is retired at a time taken after its row lock (SQL:1089-1094). Replay is still
  idempotent because an existing key row returns before the retire (SQL:1082-1085). Control
  x14-sign-retire-after-seal fails "the old key retired before a seal it made".
- Notes 11c, 11d, 12b, 15: as described in the record.

2. NEW HARM FROM THE FIXES: none that blocks

D3 display. A forged or wrong-key seal cannot read as sealed anywhere. 'sealed' needs a verdict of 'ok', which needs a
   trusted key, the time rules and a passing Ed25519 check (signature-receipt.ts:402-429). The office shows "cannot be
   verified" with no name, receipt number or download (document-attachments.ts:1301-1308, :293). The contact page shows
   "cannot be verified yet" with no download (contact-http.ts:318-323).
D3 flagging. A bad seal under a trusted key is flagged the first time a staff member with view permission opens that
   Record's Signatures section or asks for the bundle. Until then it is unflagged but never shown as sealed. See nits
   N1 and N2.
D4. A replacement can only carry the obligation's version, and contact_sign still compares the challenge with the
   obligation (SQL:894-895). Request signature and Replace both lock the contact account row (SQL:486-487, 635-636),
   so they run one after the other: a replacement that waited behind a Request signature checks the moved pointer
   (SQL:639) and refuses.
D5 replay. Not widened. The flow value only ties passkey ceremonies to the browser. A challenge still lasts ten minutes,
   is single-use, and is bound to the session, grant, obligation and pointer (SQL:783-785, 898-899); a ceremony still
   lasts five minutes (SQL:799). Each task page load issues a new flow, and sign-in clears it (contact-http.ts:788).
   No challenge crosses a session, grant or version.

NITS (none blocks integration)

N1. NIT - A seal dated at or after its key's retirement is now stuck as "cannot be verified".
    The 11a fix covers rotation only. Break-glass still retires the old key at a time read before key generation
    (apps/api/src/receipt-sealer.ts:396-402, through receipt_key_retire, SQL:1099-1109).
    Scenario: a sealer that still holds the old key in memory seals one receipt in the moments between that read and
    the retire commit. The seal fails "not before retired", which is now 'unverifiable', so it is never flagged and
    never replaced. Before this round it was flagged and re-sealed.
    Remedy today: revoke the old kid, then sealer:reseal. Fix: take the retirement time inside receipt_key_retire after
    its row lock, and let a replay accept an existing later retirement (today a different time raises at SQL:1105).
N2. NIT - A bad seal seen only by the contact raises no alarm.
    The contact path used to flag and log 'receipt-seal-flagged'; it now does neither (contact-http.ts:267-272).
    Nothing reaches operations until staff open the Record. On the office path the alarm is now logged only when the
    flag call returns true (document-attachments.ts:370-393), so a refused flag is silent too. Fix: log every 'failed'
    verdict on both paths, whether or not it was flagged.
N3. NIT - The Record still offers "Replace invitation ... with <label>" for every version of a sign link
    (surface-runtime.ts:6432-6437). Every version except the obligation's now ends in the generic refusal. Offer only
    the obligation's version for a sign link.
N4. NIT - A bundle downloaded after a void but before the void is sealed carries void.json with no verified seals
    (office: document-attachments.ts:344, 1219-1242; contact: contact-http.ts:287-315). The verifier prints "valid",
    then "void receipt invalid", and exits 1 (scripts/verify-signature-receipt.mjs:82-94). Say "void receipt not yet
    sealed", or leave the void out until one seal verifies.
N5. NIT - A sign refused for a reason other than the time bound is now attempted twice and writes two 'refuse' events
    (contact-http.ts:628; SQL:911).
N6. NIT - Sealer skip list (receipt-sealer.ts:454-457, 481). Skipped rows stay skipped until restart, including a
    'seal-slot-occupied' row whose active-key seal is flagged later. The work query's row limit grows by one per
    skipped row.
N7. NIT - docs/operations/receipt-keys.md does not say that after revoking a key that has successors, each successor's
    seals read "cannot be verified" and need their own revoke and reseal. Before this round those seals were flagged on
    view and re-sealed once a trusted key was active; that self-heal is gone, so the manual step should be written
    down. The file also gives no remedy for N1.
N8. NIT - The contact's bundle now carries the whole void receipt (contact-http.ts:302-315, 680). Its signer block
    holds the staff member's internal principal id (SQL:474). Before this round the contact page showed only the
    voider's name, time and reason. The id is an opaque UUID and the rest of the void body is the contact's own
    receipt, so I count it a disclosure choice to confirm, not a defect.

3. STORED SHAPE, MIGRATION CONTRACT, ONE-WAY DOORS

No table, column, constraint, index or stored receipt field changed. The snapshot diff is function bodies, two function
signatures (signature_reissue_allowed(uuid,uuid), signature_seal_flag(uuid,uuid)) and one dropped grant, all inside this
packet's own unmerged migration.
The bundle ZIP gains two optional files (void.json, void-seals.json). Bundles are built on request, never stored, and
the reader treats their absence as "not voided".
No new one-way door. The frozen-consent-bytes door from the first review is now written down in the design note.

4. INTEGRATION AFTER X14-S2 (0128_customer_link_uploads.sql at 3bf4be634)

Nothing in the round makes the hand-merge harder in SQL; three places need care.
a. contact_staff_terms: one more line to hand-carry, the call signature_reissue_allowed(prior,version_key) at SQL:639.
   It is safe with S2's version-less file requests: a grant with no obligation passes whatever the version, NULL
   included (SQL:599). contact_recipient, contact_live_grant and the contact_access_events CHECK were not touched.
b. surface-runtime.ts: this round moved the button block into contactCommandButtons. S2 edited the same block in place
   (its lines 1518-1520, a version-less 'issue' button when command.request is set). Git will show a conflict; the
   resolution must carry S2's command.request button into contactCommandButtons.
c. The new command.kind is typed 'view' | 'decide' | 'sign' (packages/runtime/src/document-gateway.ts:152). With S2 it
   needs 'submitFiles' too, and the D1 unit fixture needs S2's request field. tsc will fail until both are done.
Also at merge: CLASSIFIED is 600 here and 598 on S2, so recount. Four of the seven new controls (flag-grant,
reissue-version, void-order, retire-after-seal) name 0128_contract_signatures.sql and move with the renumber; none sits
in a function S2 also replaces. The 24 h flow cookie will apply to S2's upload task pages too, which is harmless.

5. FOR SIGN-SLOT-CUSTOMIZE (D2)

Nothing in this round makes it harder. Two things it inherits:
- Consent bytes are frozen per (consentId, revision, locale), and the cross-release check compares only with the
  immediate parent. The "amend consent" op must always move to an unused revision number, or every Request signature
  under the reused number is refused.
- Admission now counts consent length in code points (packages/canonical-model/src/schemas.ts:3326-3330). The new form
  should count the same way.

EVIDENCE (gh run view, logs and job lists opened)
- Full CI 47666958926: success at 340bfb3e3.
- The four new PostgreSQL controls (flag-grant, reissue-version, void-order, retire-after-seal): job success at
  340bfb3e3 in run 47663936085. That run's overall conclusion is "cancelled" only because the x14-sign-seal-checked
  job was cancelled; the other 13 jobs succeeded. x14-sign-seal-checked was killed and restored green in 47674019678.
- The three new unit controls (record-request, flag-trusted, flow-lifetime): "killed with the declared reason ... and
  restored green" at 1070cadf0 in run 47657228748. That run's overall conclusion is "failure" only because
  x14-sign-seal-checked produced an undeclared kill there, which 340bfb3e3 declares. The only changes between
  1070cadf0 and 340bfb3e3 are that declaration and one assertion message in the PostgreSQL test, so the unit results
  carry over. All seven new ids also show the notice in that run.
- The record's Gates line is accurate, but it does not say that two of its three control runs did not conclude
  "success". Worth one sentence there.

COULD NOT VERIFY
- Nothing was executed locally; no PostgreSQL, no tests, no pnpm.
- Whether 'refuse' events feed any rate limit (N5).
- Browser behaviour of the new page messages; no browser spec exists, as the record says.
- S2 was read only at the files in section 4.
