# COMPANY-RULES-1, slice 1 — a question for the orchestrator and the owner

Status: OPEN, 2026-12-23. The rest of slice 1 does not wait for it. Slice 2's run on the staff server does.

**The question.** How may our own setup put a rule into the application of a customer whose people already sign in?

**What works today.** Before the customer's sign-in is opened. The hosting company's setup installs the customer, then drafts, approves and makes live each change through the installer's Customize service (`openCustomizationService`), and only then runs `staff bootstrap`. A rule goes in the same way as any change, and the staff server serves that release afterwards. Proved on PostgreSQL in `test/postgres/company-rule-setup.test.ts`.

**What does not work.** After `staff bootstrap` the same call is refused by the database: `permission denied for table customization_patches` (SQLSTATE 42501). This is meant: migration 0055, line 253 onward, takes the right to record a change away from the runtime login once signed-in decisions are on. From then on a change is recorded only by `platform.staff_propose_customization`, for a signed-in author, and made live only after a signed-in reviewer's decision. That review admits four kinds of change, in code (`customization-service.ts`, `STAFF_REVIEWABLE`) and in SQL (0235), and a company rule is not one of them; this slice keeps both closed, as the brief says. The other route, new platform release files, does not help: a rule stands on the customer's own record types, which are not in those files.

**So today:** a new customer can get a rule at setup; a customer who already works with us cannot get one, change one, or have one taken off.

**What is missing:** a way for a rule written by us to reach the customer's own reviewer.

**The smallest honest way (recommended).** One installer command, run by us with the installation login, that records one rule change (or its removal) as a proposal of the platform team, by name, and stops there. The staff worker prepares it as it prepares any review; a person at the customer with the right to approve reads the rule's text and says yes with their passkey; the worker makes it live. It needs one migration (0277): a function only the installation role may call, and the one exact shape of the rule change in the review terms. No person gets a new right at the customer and nothing goes live without their yes. But it opens the signed-in review to rules, which the design keeps closed until slice 4, and it lets us propose inside a customer's application. That is a wider power, so it is not ours to decide.

**Other ways, not recommended.**
- Give the setup back the right to publish by itself after sign-in is open. A rule would go live at a customer without anybody there saying yes.
- Set rules up only for new customers, before their sign-in opens, until slice 4. This costs nothing and is safe; the first customer who wants a rule must then be a new one, and we cannot repair or take off their rule before slice 4.

**After the owner's answers of 23 December (20:59 UTC).** They settle who may write and approve a rule at a customer, in slice 4, through the one table of SIGNIN-KINDS-1. They do not say how a rule written by us reaches a customer who already signs in before that. If the answer is "wait for slice 4", that table is the way, and the command above is not needed; slice 2 then runs on the staff server with a customer set up before the sign-in opens, as the test does.

**What we need to hear:** may we build that one command, before slice 2 or with it? If not, the last way above is what holds.
