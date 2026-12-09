# X14-SIGN-4A1 — integration merge read (Mythos, read-only)

**FIX** — one production defect, in an auto-merged file outside the 18 conflicts. Everything you asked me to check in the five focus areas is clean. Nothing was executed (no pnpm, no DB), and I read no CI logs.

## Production defect

**1. A sign link's disclosed fields no longer get disclose-permission bindings** — `packages/postgres-provider/src/serving-gateways.ts:1031`

- **What the merge did:** main (S2) narrowed the line to `l.purpose.kind === 'view' ? l.purpose.disclosedFieldIds : []`. The packet never touched the file, so git took main's line silently. On the packet side and at base `5f723d6d` it was `l.purpose.disclosedFieldIds` for every link.
- **Why it matters:** `contact_version_allowed` (`0116:158`) requires `document_granted(…customer_disclose_<field>…)` for every field of the generated PDF. Request signature calls it at `0130:516`, and `contact_live_grant` calls it at `0130:284-285`.
- **Where the grants come from:** `releasePolicyBindings`, via `provisionLocalDemoReleaseAuthorization` (`composed-application-runtime.ts:1170`). The policy gateway is deny-by-default over the same bindings (`current-policy.ts:137`).
- **Scenario:** follow the record's "Test it yourself" — one record type, a PDF template, a signature slot, "Ask the recipient to sign", and no View link on the same fields. No role holds `customer_disclose_*` for those fields, so `signature_staff_terms` returns NULL at step 2 and Request signature is refused. It fails closed; nothing is exposed.
- **Why CI is green:** `test/postgres/contract-signatures.test.ts:246-262` inserts those grants straight into `current_policy_permission_grants`, bypassing the bindings.
- **Fix:** `l.purpose.kind === 'submitFiles' ? [] : l.purpose.disclosedFieldIds`, plus a unit assertion that `releasePolicyBindings` covers a sign-only link's fields.
- **Not verified:** whether a non-demo deployment has another route to those grant rows.
- **Same line on main:** Decide links lose their bindings the same way. That predates this merge, but the same fix covers it.

## Focus areas

1. **Migration 0130 — clean.** Against the packet's 0128 it differs only by the hand-carries:
   - `contact_recipient` is uploads' body with `sign` added to the kind list; the company predicate is intact.
   - `contact_live_grant` has uploads' CASE (`submitFiles` → `contact_upload_allowed`), then the sign pointer rule.
   - `contact_staff_terms` has uploads' NULL-version revoke guard, `submitFiles` branch and `request` key, plus the sign-issue refusal and `signature_reissue_allowed` (true for any obligation-less grant).
   - The event CHECK has both `submit` and the sign events.
   - `contact_read` and `contact_outstanding_grants` stay uploads' versions; `contact_redeem` and `contact_staff_commit` are the packet's and insert NULL version/digest correctly for a file request.
   - A sign session gets no upload rights (`contact_upload_session` requires a `submitFiles` link), and a file-request session gets no signing (every signature function requires an obligation).

2. **API/web files — nothing dropped.** Per-parent diffs, since `--cc` hides one-sided resolutions:
   - `contact-http.ts`: all of main's 26 lines are present and the packet side is untouched.
   - `staff-main.ts`: passes `uploads, receiptRoots` in the right order.
   - `surface-runtime.ts`: `contactCommandButtons` keeps S2's `issue` button for a request and `request-signature` for sign links.
   - `component-registry.ts` is main's blob; the packet's only edit there (the files-only filter) was re-applied in `files-fields.ts:81`.
   - `contact-identity.ts` is the packet's blob; main never changed it.

3. **Schemas — intact.** Main → merged for `documents.ts` and `document-template-schema.ts` is pure addition of sign; packet → merged is pure addition of `submitFiles`. The compiler takes the max of the sign, decide/link, upload and statement rungs.

4. **Rung, shard, controls — consistent.**
   - Rung 102 is unique and top (docgen is 101); no stale 88 in the design note, decisions fixture or registry test.
   - Shard 62 is in `ci.yml`, `package.json`, `run-matrix.sh`, the producers and the hygiene test; the reserved set is `postgres-55` only.
   - Every X14 S1/S2/S3/SIGN control's find-string occurs exactly once, in a function body no later migration replaces (my script). The `x14-s2-company-ceiling` retarget to 0130 is correct, and the reworded `x14-sign-disclosure` mutation is semantically the same as before.
   - That the controls actually kill rests on run 47800495442, not on my reading.

5. **Snapshot — matches exactly.**
   - Compared row by row with both parents' snapshots, the only rows in neither parent are `contact_recipient`, `contact_live_grant`, `contact_staff_terms` and the event CHECK.
   - Their `definition` text equals the 0130 bodies.
   - The seven signature tables are present with RLS forced.
   - `contact_grants.version_id` and `digest` are nullable.
   - Nothing else of either side is missing.

## CI reds

- **Dropzone filechooser:** the only merge edit on its path is the `type === 'files'` filter, which is a no-op for main's fixtures because main's schema already requires that literal. Not merge-caused.
- **Line-stock deadlock (shard 63):** the merge touches only comments for that shard, and 0130 adds no materializer objects. I see no mechanism.
- **Composed-advancement 300 s:** not a logic failure, but the merged tree applies one more 1,178-line migration, so part of 237 → 246 s may be structural. Headroom under the 300 s cap is thin, so this can recur. Non-blocking.

## Nits

- `packages/canonical-model/src/normalize.ts:419`: the same `kind === 'view'` narrowing means a sign link's `disclosedFieldIds` are no longer sorted in normalized bytes (the packet sorted them). The compiler sorts for its own check, so nothing is refused, but the release digest now depends on authored order. Fold into the fix above.
- `0130:228` and `0130:264` comments still say "0127's" / "0116's" body; they are now uploads' bodies plus sign.
- Main's reservation of shard 62 for LINK-SET-LATER S1 was removed; that lane needs a new number and an orchestrator ack.
- The record's `CI tier:` line cites run 47821731137, which is red.
