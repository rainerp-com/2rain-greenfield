VERDICT: FIX (7 items below; none needs HOLD)

Plain-language summary
- The core protections hold: an AI employee cannot give itself more rights, cannot approve bookings or money by itself, cannot work for another business, and stops when it is switched off or the person who asked loses access.
- Seven things to fix before landing. Most are missing tests for promises the record makes, and places where the record says more than the code does.
- Two are real gaps that nothing can reach today but will matter in the next slices: a person could approve their own request by having the AI submit it, and an owner's "ask first" choice can be skipped in a mixed plan.
- I could not check the CI result (the record still says "CI RUNNING"); it must be green on the final commit before landing.

Reviewed: origin/packet/AI-EMPLOYEE-S1 at d34e30c22 against origin/main aae9fe1a0 (merge base = main tip). Read-only; nothing run, no tests executed by me.

FIX LIST
1. Self-approval through the AI (design section 2 lists 0119:76-77 as a bar to extend; packet bars only decided_by).
   db/migrations/0119:210-226 stamps requested_by with the trusted principal, and 0119:262 / CHECK 0119:77 refuse only decider = requester. A request submitted under an AI employee names the AI, so the person who asked can then approve it themself. NOT reachable in S1: the operations session never calls recordApprovals (session.ts uses entry, queryGateway, operationGateway, recordTemplates, operationMediation only). Fix now (requester of record = the issuance's person, or refuse an AI requester) or list it under Deferred with the slice that owns it. Same for staff decision authority: 0055:112-122 excludes workflow automations but not AI employees; an AI passes it if anyone records a release-approver eligibility event for it (0033:1254 is an explicit call, not automatic). 0054:85 workflow retry decided_by has no AI bar either. None reachable through the five tools today.
2. "Ask" can be skipped in a mixed plan (session.ts, the bySetting block; risk.ts planConfirmationClass).
   Only the riskiest class's setting is read. If the owner sets createUpdate or bulk to "ask" and a higher-ranked class (deleteRetire, moneyMoving) to "run", a plan containing both runs without asking. Latent: the endpoint accepts only the two presets, both monotone; but SQL ai_settings_valid accepts any combination and directory.setSettings takes an object. Fix: ask when ANY class present in the plan is "ask".
3. Three confirmation classes are never produced. confirmationClassOf (risk.ts) returns only outwardSend, moneyMoving, deleteRetire, reversibleEdit, createUpdate (+bulk). customize, permissions and signForBusiness are stored and seeded "ask" but nothing is ever classed as them. Claim 7 reads as if they are enforced. Correct the record or class them. (The Customize hand-off in an AI-employee conversation drafts as the person via conversation.cookie, assistant-endpoint.ts handOff; a draft only, nothing goes live.)
4. Trust trigger, two small holes (0138 ai_attribution_guard):
   a. The "AI named as a human" check runs only for non-AGENT rows. An AGENT row of a non-AI agent passes at the new early return with an AI employee as initiating_human_id, approving_human_id or delegating principal. Move that check above the kind branch (and add delegating_principal_id). Needs a non-AI AGENT writer; only the trust-substrate test has one today.
   b. The account and issuance are read without a lock, so a write already past the trigger can commit just after a stop commits. Take FOR SHARE on the account row (as ai_employee_issue does) so "refused in the write's own transaction" is exact.
5. Claims with no test and no control: ai_refuse_ai_decider (claim 3, second half); ai_accounts_disjoint both ways (claim 1); company mismatch in the trigger (claim 5); ended issuance (claim 4; the off-switch test uses an open issuance); retire; issuance refused for a person without a membership in the company; approving human other than the issuance person; ai_employee_may_act's "NOT a.stopped" on the host path. Add tests, and controls for the decider bar, the company check and the ended issuance at least.
6. Record says more than the code:
   - Claim 5 "refuses a write into a company other than the issuance's": the trigger checks only when policy_inputs.legalEntityId is a VALUE. Booking evidence writes policy_inputs '{}' (0053:125), so those writes are company-bound by the host gateway only.
   - Claim 6 "intersect the issuance's company": for a decision with no company scope, current-policy.ts allows when both the AI and the person hold the grant tenant-wide. Reasonable, but say so.
   - Claim 5 "never recorded as anything but AGENT": guarded on trust_action_invocations only; trust_business_change_documents carries its own execution_principal_kind with runtime INSERT and no guard.
   - Status is "CI RUNNING"; base is given as 1875077f (now aae9fe1a0); controls were reproduced on 589be17e9, before the merge of main and before the trigger fix ae824192d. Record the final CI run and an expected-red result on the head.
7. Issuances that never end. drop() in assistant-endpoint.ts calls employee.end() and swallows any failure; end() re-authenticates with the request captured at open, so it fails exactly when the person's session has lapsed (the idle-sweep case), and nothing ends issuances on restart. No exploit (the handle lives only in the dropped conversation, and every use re-authenticates the person), but the "issuance ended" guarantee is weaker than the record implies. Log the failure and add a host/owner path to end stale issuances, or note it under Deferred for S2 (runs replace issuances).

ANSWERS TO THE FIVE QUESTIONS

(1) Can the AI do or read more than the person or role it acts for?
- Escalate its own grants: HOLDS. ai_require_owner refuses an AI caller before any permission test (0138:191); statement triggers refuse any write to memberships, roles and grants while the trusted principal is an AI (0138:440-452); staff_has_role joins staff_accounts so an AI holding 'staff-owner' is not a staff owner (0045:145-149). The host entry drops any agent claim from the normal authenticate path (composed-application-runtime.ts, entry adapter; ai-employees.ts people adapter).
- Approve or attest its own work (bookings, money): HOLDS. The packet does not change attest_booking_approval; f93c2eb21 only swaps the order of the two overloads in the snapshot (same bodies, same grants). Path traced: EXECUTE is granted to north_star_approval_issuer only (0053:32, 0105:69); the executors attest with human = approvingHumanId, else the principal only if it is HUMAN (booking-capability-executor.ts:482-488; same pattern in ledger, custody, document-stock, open-item, inventory, linked-step). For an AI, approvingHumanId is set only when the person said yes to that plan (session.ts approvedByPerson; ai-employees.ts:294), so a setting-run plan is refused 'approvalRequired' and a human-required step still needs the signed confirmation grant. The trigger refuses an approving human other than the issuance person. An AI cannot decide a record-move or workflow approval (0138:454-463); it can still carry out a move a human approved, because move_approval_consume does not touch decided_by (0119:371-373), so nothing legal is blocked. Human-only writers (time entries, work log, card collection, signatures) write HUMAN with the trusted principal and are refused for an AI by the trigger: fail closed. Gap: fix 1.
- Across companies or tenants: HOLDS. Forced RLS plus explicit tenant/environment predicates in every definer; may_act binds issuance, person and company; the gateway requires every scoped company to equal the issuance company and narrows the company list to it (current-policy.ts agent block). Caveats in fix 6.
- After it is disabled or the owner loses access: HOLDS. may_act is asked in every policy decision and the snapshot memo is bypassed for agents (current-policy.ts); the person's grants are read live through ai_employee_person_grants; the AI entry re-authenticates the same person on every request (ai-employees.ts:275-285); the trigger refuses a SUCCEEDED row once stopped, retired or ended; trust rows cannot be updated (0006:510-520), so there is no insert-then-flip path. Caveats: fix 4b, fix 7.
- By design and declared (Decisions): SQL capability writers check the AI's own role; the intersection with the person is host-side only.

(2) Trust trigger scope
- AGENT rows of AI employees are governed; AGENT rows of other agents pass untouched (0138:416-418), which is what ae824192d intended. RLS binds execution_principal_id to the trusted principal (0006:586), so an AI's own write always names it and cannot slip through as "some other agent".
- Wrongly blocked: none found. Human rows with NULL initiating/approving ids pass (is_ai_employee(NULL) is false); SYSTEM/AUTOMATION rows pass.
- Wrongly let through: fix 4a.
- booking_apply's handler re-raises anything not 'booking.%' (0053:341), so 'ai_employee.stopped' is not swallowed there.

(3) Definers, grants, CHECKs, catch-alls
- Definers without a permission check: ai_employees() and ai_settings_effective(uuid) answer any trusted principal in the tenant, including an AI (names, status, settings). Low; say it is intended or gate it. ai_employee_end_issuance is limited to the issuance's person or AI. ai_employee_issue checks any live membership covering the company and does not check that the company exists (harmless with the intersection).
- "A person" is proved by exclusion (not an AI, not a workflow automation), not by a staff account, on the manage-permission path of ai_require_owner and in ai_employee_issue. Any other non-human principal that is granted the permission would pass. Acceptable while demo identities have no staff accounts; note it.
- Disjointness is one-sided for automations: nothing stops a workflow definition from later naming an AI employee's principal.
- Grants: tables have none; functions are granted to north_star_runtime only. Not wider than needed.
- CHECKs: no legal state violates one. set_state keeps retired implies stopped; decision kinds match; NULL settings fails NOT NULL rather than passing silently.
- Catch-alls: the endpoint turns every error into 403 'refused' / "cannot work for you here" (fail closed, but an outage looks like a refusal). The two WHEN OTHERS in 0130:198,203 are parse helpers, not writers. The one that hides a failure is fix 7.

(4) Controls
- All 9 mutations leave valid code, keep every variable and bound parameter referenced, and each test goes red for its declared reason on reading. ai-own-settings: the AI holds the manager role tenant-wide, so removing the AI test lets it through the permission path. ai-intersection: person is still used below. No mutation touches a parametrised query.
- Note, not blocking: the three trigger controls clone a SUCCEEDED row with a new invocation_id but the old change/event/outbox ids, so the deferred FKs (0006:432-468) reject the clone at commit anyway. Red therefore means "the guard did not raise", not "the row was accepted". Green still requires the guard's own error text.
- ai-tenant-isolation goes red only where the function owner bypasses RLS (owner is postgres in the snapshot); with a non-bypass owner forced RLS alone would keep it green.
- Coverage gaps: fix 5.

(5) Record versus code
- Matches: claims 1, 2, 4, 8; the 9 controls and CLASSIFIED 680 to 687 (7 migration-targeted, 2 host); table count 241 to 245; the re-pointed auth control (same mutation on the factored line); Decisions.
- Does not match or overstates: fix 3, fix 6.

NOT VERIFIED
- CI result for run 48673110663 on d34e30c22 (the gh call was not permitted).
- Nothing was executed: tests, controls and migration replay are assessed by reading only.
- Whether every business write reaches a trust row in the same transaction for every capability writer; I traced booking and the generic gateway path only.

## Orchestrator ruling (2026-12-11)

FIX round 1, all seven items, in S1 (owner accepts the orchestrator's rulings):
1. Self-approval through the AI: fix now. The requester of record for anything an AI employee submits is the
   issuance's person (not the AI), so the existing decider != requester bar holds; also bar AI employees in the staff
   decision authority (0055:112-122) and in 0054 workflow retry decided_by. Tests + controls for each.
2. Ask in a mixed plan: ask when ANY class present in the plan is "ask". Test + control with a non-monotone setting.
3. Class customize, permissions and signForBusiness where those actions are reachable; where they are not reachable
   in S1, say so in claim 7 (stored and seeded, enforced from the slice that adds the action).
4. Trust trigger: (a) move the "AI named as a human" check above the AGENT branch and include delegating_principal_id;
   (b) FOR SHARE on the account row. Tests + controls.
5. Add the listed tests; controls at least for the decider bar, the company check and the ended issuance.
6. Correct the record where it overstates (company binding for writes with empty policy_inputs, tenant-wide grant
   intersection, trust_business_change_documents principal kind); add a guard on trust_business_change_documents if
   small, else say so. ai_employees() and ai_settings_effective() readable by any principal in the tenant: intended
   (an AI may read its own settings and colleagues' names); say so.
7. Log a failed end(); ending stale issuances on restart is deferred to S2 (runs replace issuances); record it.
Then a Critical confirm read. Rides an integration train (no separate full CI).
