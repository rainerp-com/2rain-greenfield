# BATCH-311 — Check a setup and protect work already in progress

Status: BUILT. Independent reads cover the joined work and the repair to workflow defaults.
CI tier: pull request

## For the owner

Someone is still clocked in on a job. Archiving it now tells you how to
end the clock first. Someone who cannot see another person's time sees
the necessary step without learning a name. An older archived record
still allows the person to clock out.

A bill can use only its own company's supplied lines. If a line disappears,
a matching number and amount at another company cannot take its place.

On a form that needs a reason for more than 100 barrels, entering 101
marks Reason and saving without it takes you to that box. Changing the
answer back clears the warning. A saved value stays until you change it.

The new setup warnings and company programs stay closed in the ordinary
sign-in. A check can distinguish a missing answer from a value a workflow
always supplies. If the grade is present, a rule that fills in a missing
grade from the wood does not need the wood. If both are always absent,
the check explains why the work would stop.

## Pieces and reads

| Piece | Reviewed work | What the join keeps |
| --- | --- | --- |
| CHECK-JOIN-2 | bf21626664 | How bookings, repeated actions, workflows and stock lines fit together |
| WIRE-1 | 9defb04f5c | Compare a declared requirement with the refusal from adding an account |
| KIND-2 | b00b43d327 | Required inputs and rights for additional kinds of blocks |
| GATE-1 | 4207958898 | Warnings limited to the reviewer’s visible records and pinned design |
| RING-1 | fb1ad3bc15 | Declared inputs, outputs and waits for company programs |
| PEOPLE-1 | d5f6226704 | A named role needs its own grant even when held by an owner |
| STAR-1 | 2f10a25e94 | Required values on the form and on each line, including saved drafts |
| WORDS-PLAIN | ed852e9a84 | Explain refusals and keep a record available while its clock runs |
| SUPPLIED-ISSUE-1 | 81e59bc167 | Check company, record and line together before issuing a bill |
| ROLE-OUTLIVES-2 | e0f0b7223d | A role can be removed after the last workflow has gone |
| CHECK-CONDITIONAL-1 | 2732e7f200 | A supplied destination no longer asks for the input to its default |

At 878562eb36 the join kept the shared role lookup once and recorded the two
changed expectations for the company's rule. The independent read identified
the default case above. The repair at 2732e7f200 exercises the save that a
workflow uses. It leaves unrelated required values in force. The setup check
can describe an unknown input without predicting a certain refusal.

## Database and access

- 0526 looks for running clocks by company, type and record. It also checks
  the lines withdrawn from a bill. Two internal helpers are private. The
  archive check takes the locked company on its existing module login.
- 0527 reads the last signed workflow role after waiting for an earlier
  decision and explains what removing the role will do. Both routines
  retain their existing callers. No new login or role is created.

## Checks

Run 53123975151 replayed both database snapshots at 878562eb36. Both
matched byte for byte. The subsequent default repair changes no migration.
The checks of the pieces and their limits are recorded in their own packets.
The build, type checks, all unit groups and architecture precede the full run.

At the join with 310 the clock and role changes move to 0526 and 0527.
The form and the setup check read the design in use. An independent read
covered the setup panel in Customize, the two named readers of the stored
design, the approval history query and the renewal example. The check with
a part put away and brought back ran alongside the staff examples. All 84
passed. Kept the ledger examples that need a database separate from the
unit tests. The seven document previews retain their rendered pages and
pin the reviewed form script.

The first whole run, 53201062355 at e387eb2664, was red in 22 tests. All but
one of their causes lie in the tests. Since 0523 a version is tried in a place
of its own, so tests that read any row of a table met the trial's rows, or missed
what the check used to leave behind. They now name the company's own place. Since
0521 a bill from before the books can be made void, so the cases of a bill that
cannot be are set up as a type without a rule. The list of 5,000 older papers
passed its time once and passed when repeated.
Runs 53204708216 and 53210085319 show most of the cured files green; the last three
passed on a cloud computer and are in the next whole run.

The second whole run, 53213495672 at cf30f61ba4, was red twice. One test looked
for 777 and found it inside a random ID. The other was a fault of the product,
on main too: changing where a machine is kept sometimes ran out of time. The
database compiled the questions of a press before it asked them. That took up
to 8.2 seconds, and the answer itself took 0.04. Whether it compiled hung on an
estimate. Every page and every press now ask without compiling
(`setTrustedIdentity`). `read-snapshot.test.ts` and the control
`request-never-compiles` hold it. Reports already did so.

Six controls of `program-door.test.ts` were written before later batches grew
that test. Each broken variant also stops cases that its entry did not name.
They were run here one by one, and each entry now names every case that falls.
