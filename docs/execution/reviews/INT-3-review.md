VERDICT: FIX
(The Fable reviewer returned this as its final report rather than writing the log; the orchestrator transcribed it.)
Range reviewed: INT-3's own commits d93549e6..7beae8a9. The reviewer ran the unit file (20/20) and re-applied all 11 manifest mutations by hand; each reds its declared test. The PostgreSQL test, typecheck, lint and the full unit run were not run. Nothing is wired to a screen yet, so every harm below would arrive through INT-4/6/9a.

Silent harm:
1. connection-mapping-proposer.ts:99-132. Credential-named columns still reach the AI. The check matches whole words only, so userpassword, Password2, clientsecret, pwd, Cards and passwordhash (with a bcrypt sample) pass. The model request contained {"column":"userpassword","samples":["hunter2"]}. looksLikeCredential is anchored to the whole cell.
2. connection-mapping.ts:823-827 and connection-mapping-store.ts:306-320. A record is written with no lines and no problem when the line path is missing or not an array. A {} line element becomes an empty line despite a required target. A constants-only lines revision yields zero lines. /a/*b/*/Amount validates and yields zero lines.
3. connection-mapping-proposer.ts:387-405. maxOutputTokens is never sent (the adapter defaults to 16,000), so the cap prices about $0.16 while a call can cost about $0.64. NaN or negative prices pass the cap.
4. proposer.ts:141-150 and mapping-table.ts:207-208. An ambiguous date is pre-set day-first, and Confirm does not force a choice: 03/04/2026 from a US file is written as 2026-04-03.
5. connection-mapping.ts:625. JSON numbers go through a float and the locale options: 1.234 with decimal mark ',' becomes 1234, and large integers lose precision.

Claims not true as written:
6. connection-mapping-store.ts:168-180. "Only if they may run the target operation" is a caller-supplied boolean, mayRun.
7. connection-mapping.ts:871-875. "Narrowed holds the run" is true only for retired choice options; scale and length narrowing return current.
8. Missing controls: claim 7 (nested or mixed lines), claim 6 "one call" and "drops anything outside the set", and mapping.unconfirmed in runnableMapping.
9. mapping-table.ts:115-123, 198-206. Only field, converter and date format are editable. A link target with zero or several keys cannot be confirmed on screen.

Announces itself:
10. Object.hasOwn: toString and __proto__ columns.
11. The serial1904 bound.
12. The scale source differs from record import (latent).
13. The integer converter has no range check.
14. The "proposer reaches no store" test misses transitive or dynamic imports.
15. mapping-table.ts imports postgres-provider/src into the web graph; the architecture suite was not run.
16. A second copy of the target function; it ignores the owner's neverFill setting.

Checks that hold: the AI only proposes and never activates (confirmMapping is the only path, and EXECUTE is granted to the runtime role only). The block is generic, except one comment naming two connectors at connection-mapping.ts:9.

## Orchestrator ruling (2026-12-11)
FIX, one round. Do items 1-9 and 10-15, each with a test and an expected-red control. Then one confirm read.
(1) Credential detection: substring-match password, passwd, pwd, secret, token, apikey, authorization and signature; word-bind only sin, card(s), ssn, iban, pin and cvv. Also catch tokens inside longer cells.
(2) A non-array line path is mapping.valueInvalid. A lines revision needs at least one * rule. Check required targets per line. Split paths on segments.
(3) Send maxOutputTokens on the request and assert it. Refuse non-finite or negative prices: !(worst <= cap).
(4) On a date-format tie or no fit, leave format unset, so Confirm refuses until the person picks.
(5) A numeric raw value ignores mark and grouping. Refuse numbers that are not safe integers or do not round-trip.
(6) confirmMapping asks the gateway's eligibility for the target operation and principal. Confirm mapping stays out of the AI-plannable operations.
(7) Stamp scale and length beside targetKind, so any narrowing holds the run.
(8) Add the missing controls.
(9) Make every rule option editable on screen, or narrow the claim and file the inputs. A link target with zero or several keys gets a choose-key input.
(10)-(15) as listed. Remove the connector names in the comment. Keep postgres-provider out of the web import graph. Run the architecture suite.
(16) Filed for FILL convergence.
Not launched now (usage line). The next orchestrator charters INT-3-FIX.
