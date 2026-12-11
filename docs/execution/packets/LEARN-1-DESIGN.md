# LEARN-1-DESIGN — training generated from the release: per-role guide, tours, practice company, checked exercises, optional AI

Status: AMENDED (design read applied)
CI tier: none (docs only)
Design only, no product code, no migration written · Critical paths touched: none · stops: none.

- **Branch:** `packet/LEARN-1-DESIGN` = `origin/main` (`aae9fe1a`, #230 merged) + this packet's docs. No PR, no CI dispatched (owner instruction for this packet).
- **Deliverable:** [`docs/design-notes/LEARN.md`](../../design-notes/LEARN.md). Every claim about what exists is cited file:line on `aae9fe1a`.
- **Owner charter (2026-12-10, summarised):** when a module ships, people must learn it. Training is generated from the released declaration (record types, fields, lifecycles, views, actions, pop-ups, workflows, permissions, documents), first deterministically and then optionally with AI. It stays in sync each release. Building blocks, not one-off features, for rentals, fabrication, distribution, logistics, field service and clinics. In-app AI is maximally capable, with owner settings and a Recommended preset.

## Claims (the design read tests these)
1. A pure function of `(release, roleKey, locale, version)` yields canonical guide bytes with stable step ids. Same inputs give same bytes (C11). Nothing is stored.
2. The role filter mirrors `staff_role_catalog` (`0118:14-52`) including narrowings, and a parity test holds it there (C1).
3. "What changed" reuses `diffCompiledReleases` (`diff.ts:48`) and the `render.ts` sentence builders, filtered by role, plus "You can now / can no longer".
4. Tours need element-level `data-action-id`/`data-surface-id`/`data-nav-id`. These do not exist today (`component-registry.ts:1990`, `:2656`; `surface-composition.ts:1646-1647`; `surface-runtime.ts:5361`). UI-CUSTOM-1 action slots do not exist yet (`UI-CUSTOM-1.md:11-17`).
5. Practice is a real company plus a platform row. Module RLS is tenant and environment only (`module-storage-materializer.ts:1826-1827`), so isolation is application-level. It is fenced at tenant-shared writes, tenant-wide lists, reports and the agent map, connectors, cross-company links and postings (C3-C7b).
6. Reset never deletes (`architecture-boundaries.ts:437-455`). It retires and re-creates.
7. Exercises are passed only by stored facts read under the learner's grants in the practice company (C8).
8. The AI cannot invent a step. Drafts and answers must cite guide step ids, a validator refuses otherwise (C9, C10), and a person approves drafts bound to the guide digest.

## Decisions (orchestrator rulings; owner accepts recommendations)
- The guide is computed on demand and keyed by `releaseRoot`, so a customised tenant gets its own guide automatically.
- Guide visibility: a person sees their own roles' guides, and `manageStaff` sees all.
- Practice writes to `tenantShared` types are refused. **This is the product-visible fork for the read** (alternative: practice copies, which need storage).
- Practice membership reuses the person's sealed role version, so practice grants equal real grants.
- Reset is retire-and-recreate, capped at 20 a day per tenant.
- AI reuses AI-EMPLOYEE's five tools, `ai_settings` (Recommended preset) and the Customize approval path; no sixth tool (read amendments 17-20). Training results privacy is an owner setting with a Recommended preset (amendment 15).
- Design read applied 2026-12-11: all 20 amendments in the note (table *Amendments applied*); S3 split S3a/S3b, S5 split S5a/S5b; S1 is Critical (reads permission data).

## Slices
| Slice | Size | Tier | Migration | Depends on | Parallel with |
| --- | --- | --- | --- | --- | --- |
| S1 Per-role guide page + what changed | M | Standard | none | — | S3 |
| S2 Tours on real buttons | M | Standard | none | S1 | S3, S5 |
| S3 Practice company (fences, seed, reset) | L | **Critical** | yes | — | S1, S2 |
| S4 Checked exercises | M | **Critical** | yes | S1, S3 | S5 |
| S5 AI layer (settings, approved rewrite, how-do-I, evals) | L | Standard + **Critical** migration | yes | S1 (S2 for "show me") | S2, S4 |

None of the slices mounts a module or enters the posting kernel. Migrations are renumbered at merge (AGENTS.md §3).

## Controls
C1-C11 in the note, §7. All of them are silent-harm claims. Each one is owed by the slice that makes its claim.

## Gates
Docs only. `scripts/check-records.sh` is run before the commit. No CI dispatched by instruction.

## Test it yourself
There is nothing to run yet. After S1: open `/?guide=mechanic-driver` and you should see only the company read steps. Open `/?guide=admin` twice and the digest footer should be the same both times. Activate a customization that adds a field, and that field should appear under "What changed".

## Filed
- Owed after LEARN-1: manager progress view, template translation, Customize-screen practice, customer-portal guides.
