Verdict: REVISE
44a568d019b8002820e0d21835acf6407e462f62

First read of PROGRAMS-APPS-SIGNED-1 against 10688c829a. By git only: nothing was run. Two musts, both in the owner's part of `docs/execution/packets/PROGRAMS-APPS-SIGNED-1.md` and neither in code. The code holds in what the handoff asks: with the word off no app is let in, and neither process starts.

RULE ZERO: kept. No page, list, button or kind is new; the two processes know no company, app or type.

## Musts

**1. "The worst if one of the two new processes is taken over" says less than is true.** The desk decides the opening by these sentences.
- *The process behind the door* "can do what the apps that call at that moment may do, and nothing else". It can read more. `north_star_program` has SELECT on whole tables of the ticked types (0469, `program_reads_table`); their rule asks for the type and the company, never for the field. The fields that the owner hid from the app, and confidential ones that the yes does not name, are left out by the application alone (`closedFieldsOf` in `program-answer.ts`), so whoever holds the process has them. It can also read that customer's whole design (`program_reads` on `tenant_releases` and its neighbours, `read_tenant_release_artifacts`): the names of lists, fields and roles that the app may not know. `DOOR-1B.md`, "If the part that answers is taken over", says the hidden fields plainly; this record lost it.
- *The front* "holds no key but those that are sent to it while it is held". True, but the harm is not said: whoever took them can call as those apps from anywhere, also after the front is clean again, until the owner ends those keys.

*Cure:* say both in the record: the hidden and confidential fields of the lists that were ticked, and the design; and that after a front was taken over every key that was used meanwhile has to be ended and made anew. The second belongs into `docs/operations/apps-door.md` as well, for whoever runs the server.

**2. "Before it opens" leaves out the lists by which an owner watches an app.** Line 1 names two lists to open, "Connected apps" and "Asked by a workflow or an app". The worst case above it rests on a third: each change "stands in 'What apps did', and can be undone there". A signed-in owner cannot make that one either, for the same reason (`READY_LIST_PARTS`: `listLabel`, `kind=engineAction`). The same holds for "Apps that do far more than usual", the only ready list with `pauseApp`, and for "Refused calls of apps", to which `apps-door.md` sends the owner. The line opens the acts `undoAppAct` and `pauseApp` by name, but not the lists they stand on. Opened as written, an app makes up to 1,000 changes a day alone and the owner has no list of them and no Undo.
*Cure:* name these lists in line 1 as needed before an app may do anything alone. Nobody has pressed Undo in the real sign-in: the clicks do not, and "Say yes" failed there until it was tried. Press it once in the walk, or write under "Before it opens" that it was not tried.

## Shoulds
- **A process that runs goes on listening after the word is shut.** Both ask once, at the start. Every call is refused by the database, and the test shows it, so nobody gets in; but "Neither listens unless the word is on" and "while it is off, both services say so in one line and end" are true of a start only. Say so. And with `Restart=always` a unit that is enabled early tries every five seconds and comes up by itself the moment the word is on: tell the operator that enabling it is the last step, after the yes.
- **Half-sent calls hold their place longer than the numbers say.** `DOOR_CONNECTIONS.times` has no `connectionsCheckingInterval`; Node then looks every 30 seconds, so 5 and 15 seconds can become 35 and 45. The site sets it (`serverTimes`). One line.
- **Behind a named server in front the 20 of one address are not counted** (`boundServer` leaves its connections out): one stranger can hold all 200 unless that server limits them. "Limits" in `apps-door.md` should say that the server in front has to.
- **One key ended while the word is off lapses every question of that app.** `program_asks_off` asks `connection_key_live`, which is now no for all keys. So `connection_key_end` of one of two keys, or `connection_key_put` with a change-over, writes `app-off` on questions of the key that still counts. No button gets there today (`endAppKeys` ends all, `newAppKey` is shut), only a call past the pages. It contradicts "switching the word off does not", and nothing turns it back. Let that function ask the keys without the word.
- "As often as the owner allowed a day (1,000 where nobody changed it)": the field may be left empty, and the form itself says that one key can then make about 170,000. Add it.
- `apps-door.md`, set-up: the door listens on 127.0.0.1 unless `PROGRAM_DOOR_BIND_ADDRESS` is set, and neither the steps nor the unit file set it, though the table says "the internet". Name the choice as a step.
- `assertAlone` looks at database settings alone. The unit files start both processes past the supervisor, so a password file in the account's home, or another service's key in the environment, is not refused there, while `apps-door.md` promises that neither is accepted. Ask it in both, or say less.

## What was looked at and holds
- **Shut.** `connection_call_open`, `connection_pass_take`, writing an app down and its yes ask the word (0499). 0500 adds it to `connection_key_live`, which every transaction of a call asks through `program_call`, the rules of the tables through `program_scope`, and an act once more at its commit (`program_act_whole`). The exchange stops the migration if the text is not there exactly once. No setting reaches the word.
- **Starting.** Settings, then the login (itself, in no group, no special power), then the mode of the store, then the word, and only then the socket or the port. The supervisor gives each a closed list and lets neither stand beside another service; the accepting value counts nothing for them.
- **What the front passes on.** One pattern of address, POST alone, a body with a limit, the pass and nothing of the caller's headers. Behind it is one socket. What it loads is a closed list, held by a test.
- **Who is counted.** `X-Real-IP` is believed from a named server alone; a missing or doubled one is answered 503 and counted for nobody.
- **`release-payload.ts` harms no other press or page.** Where the read cannot join the press it goes the way it went before PROGRAMS-SIGNED-1; where it joins it is on the press's own connection. The base refused two reads side by side ("children must run in order"); this no longer does. What is read inside a press is kept only once it is there. The login's role is back at every place I followed that opens such a press.
- **The database list** (0500): complete. One new function, one more function for two logins, one function changed.
- **Taking away stays open** while the word is off: turn off, end the keys, end.
- **Tests** are on a made-up type, on the deployed processes, over TLS. The five controls turn red for the reason they name, as far as text can show.

## For whoever joins
0500 comes after 0499, and nothing may state `connection_key_live` whole after it. The branch merges with 1f45672a51 of PROGRAMS-SIGNED-1 without a conflict in text; take that cure in. The control `ps1-second-connection-in-a-press` has its new anchor from this branch and must keep it.
