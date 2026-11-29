# G16-LINKED-READS · rules read a field through a to-one link, in the writer's company

Status: SKELETON. It waits for one design read (`docs/design-notes/G16-LINKED-READS.md`, "Questions for the design read").
Tip: `bd22c259` on `packet/G16-LINKED-READS`, cut from `origin/main` 3a4a20f63. No migration, no rung.
Evidence: two-company PostgreSQL test `test/postgres/g16-linked-reads.test.ts` GREEN in https://github.com/rainerp-com/2rain-greenfield/actions/runs/46229970689 (mode=files). The first run, on 0224ede4 (https://github.com/rainerp-com/2rain-greenfield/actions/runs/46228824502), compiled and activated the rule, then went red on a test-input bug (integers are sent as strings).
What it adds:
- One resolver (`formula-validation-path.ts`) now admits a company-owned link target through its company-scoped get, from a company-owned source. The compiler (`formula-validation-plan.ts`) admits it only over a `sameEntity` link, whose FK carries `legal_entity_id`.
- At runtime, `loadFormulaPaths` reads the target with `legal_entity_id =` the source record's company. Anything else stays unread, and the write is refused as unreadable.
- Customize's related-field catalog and the AI drafter widen through the same resolver. No new Customize member.
What stays narrow: validation rules only; one hop; tenant-built company-owned types only. Built-in company-owned targets (PO, invoice), derived values (s2), views (s3) and two hops (s4) are not covered.
Review focus (Critical, isolation):
1. Can a rule ever read a linked row from another company? The guards are the FK plus the predicate. Today the FK refuses first, so the predicate is not yet discriminated by a red.
2. Is the create-time company (`systemInput`) authorized before the rule runs?
3. Is the target get's grant correct when it is checked without a company argument?
Owed before first tenant: expected-red controls for the crossed-company and archived-target claims, and an eval case for a company-owned related field. Local preflight still fails `lock-observability`: its two lease tests seem to fail because this container runs as root (not checked). Preflight's `expected-red` step was not re-run after commit.
