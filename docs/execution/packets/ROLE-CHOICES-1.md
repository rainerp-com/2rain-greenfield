# ROLE-CHOICES-1 — A company ticks, for each of its own roles, what that role may see and do with shared lists, stock, files and report figures

Status: DESIGN, ready to read (building goes on)
CI tier: pending full
Branch `packet/ROLE-CHOICES-1` from `origin/main` 28e63b0b0. Critical: rights. Migration 0302. The owner's yes of 24 December: each company decides for itself, off until chosen, read in words by the approver.

## Exists, missing, slice
- **Exists:** a role is a reviewed list of rights, sealed into a version, held in one company; the box "sees shared names" (0240, SHARED-NAMES-1); standard cost hidden by its own rule (COST-HIDDEN-1); the owner seat's file rights (0233); one policy check, asked live for every read and press.
- **Missing:** a role cannot read a shared customer, item or location (only its name); a costed take needs seven reads of receipts, orders and bills; file rights and report field rights can be given to no role, and report field rights not even to the owner.
- **Slice:** one closed list of ticks on the role, `choices`, in the existing role form, its reviewed change, its text for the approver and the drafter. No second screen, no switch.

## The ticks
| Tick | What it opens | What it never opens |
|---|---|---|
| `customers` | contacts whole, with their roles and addresses: list, record, search, picker | a field the company added itself; files; totals of other records; any write |
| `items` | items whole with their aliases | the three standard costs and anything calculated from them; the same as above |
| `locations` | locations whole | the same |
| `takeStock` | Take and Put back that the role already names work without the cost reads; the server works the cost out | the cost: on the review, the result, the refusal, the record. It reads "cost recorded, not shown to you" |
| `openFiles` | view and download on records of its own company the role may read | files of shared records; voiding a signature; customer links |
| `addFiles` | upload, and attach on each such record type (generating a PDF is an attach) | needs `openFiles` |
| `reportFigures` | the report field right of each field of a type the role reads | export; a report over a list it may not read; costs |

"Bank details": no built-in field holds one. A field the company added to a shared type could, so those stay hidden and the approver's text says so.

## How
1. **Role:** `staffRoles[].choices`, sorted, closed list, refused with "all rights". Absent: today's bytes, today's version. A new operation reader, so an older runtime refuses such a release instead of dropping the tick.
2. **Rights in the version:** one SQL function `staff_choice_grants(definition, role)` turns ticks into ordinary pairs; `staff_role_catalog` adds them. Files and figures are the existing pairs, worked out from the reads the SAME role names. The first four are new marks `northstar.roles:permission.*`, on the exact record type.
3. **Shared lists:** the policy still answers DENY and adds "whole record without what is hidden" when one live role holds the mark of exactly that type and no company is named. Only the query gateway's own lists, records, search and link names know it; there the hidden fields leave the query before anything is read (COST-HIDDEN-1's place), so they cannot be searched, sorted, filtered or summed. Everything that does not know the answer keeps refusing.
4. **Stock:** the mark stands in for the seven reads only inside the take's own cost calculation, in the company named, for a press the person may make. The review carries no amount to the page.
5. **Report figures:** the owner seat gets the pairs at go-live, add-only (0233's sync).
6. **Who may tick:** the author must be the owner, or hold every pair the ticks bring in one scope: at draft, request, signing and go-live. Giving a role: 0118's ceiling, unchanged.
7. **At once:** a tick taken away leaves every holder in the go-live transaction (0217); the next request of an open page is refused. A tick given works from the moment the role's new version is assigned: nobody gains by a go-live alone (ruling of 0195, kept).
8. **Closed in the real sign-in:** a role with ticks waits for its own row `roleChoices` (`staff open-kinds`), asked by the form, the worker and SQL.

## Roles that live today
Nothing changes for any of them. "All rights" (Admin) cannot carry a tick: it keeps exactly what it has, and the form says that the ticks need a role of chosen rights. No role is converted.

## Never wider: a control for each
Another role's tick; another type's tick; another company; a tick without the read beside it (files, figures); an own field; a cost in the page of a take; "all rights"; an author who does not hold it; the wall of the real sign-in.

## Journeys by clicking
A clerk writes a hire from beginning to end and must NOT see an item's standard cost. A technician takes parts onto a job and puts them back and must NOT see what they cost.

## For the owner to know
- `customers` shows the contacts of every company of the business, suppliers too, with credit limit and hold: the list is shared. The approver reads that.
- Report export and files on shared records stay closed: nobody asked for them in words.
