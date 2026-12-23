# COMPANY-RULES-1 — charter: a customer's own small rule that asks the safe actions to act

Status: DRAFT 2026-12-23, for the orchestrator. Uncommitted. Design first; no build before the design read.

## Owner's rulings, 2026-12-23
- Asked "May each company have its own small AI-written rules, run only through the safe shared actions?", the owner answered: "Yes, allow it".
- On settings: "it should be customizations". Switches in shared code "mess with someone else, or someone else now needs to see something or deal with contracts when [they] don't want to". (Spelling corrected.)

What this changes: the ruling of 26 November ("no custom code ... last resort") is relaxed for this one use.
What stays: the ruling of 16 December, "No tenant scripts with posting or approval authority". A rule proposes; it never posts, issues or approves.

## Outcome
"One customer wants something unusual. They describe it, the assistant writes a small rule with examples, they approve it, and only their app behaves that way. Nobody else sees anything new."

Example. Customer A rents loaders. When a loader comes back with more than 250 hours on it, A wants a USD 150 cleaning charge and the loader sent to "Needs service". Customer B rents loaders too and must see no difference at all.

"Company" here means one customer's own app (its published release). Legal entities inside that customer share it, unless the rule says otherwise.

## Design to work out
1. **Extend what exists.** `saveLogicBlock` is already a pure function with typed inputs, typed outputs, approved examples, a time and size limit, and no authority. Add one kind of result: a short list of **proposed steps**. No second script engine.
2. **A proposed step** names a published operation of that same release plus its input. The rule may name only operations on a closed list the platform keeps, and only those the design binds it to.
3. **When it runs:** in the first version, only when a person presses an action. The person reads the exact steps and figures and says yes. The steps run under that person's own rights and existing approvals, all together or not at all, through the one-press path of ONE-DOOR-1, STEPS-1 and STEPS-2. Do not build a second path.
4. **Checked again at the yes.** If a figure or record changed since it was shown, nothing happens and the person is told. The same press sent twice acts once.
5. **Refused whole** when any step is not allowed, not permitted to that person, or beyond the limit on the number of steps. The sentence names the step and what to do.
6. **Start small.** First list: change a field, move a record to another stage, make a draft record or draft invoice line, take stock through the existing action. Issuing and posting stay the person's own step, with the figures shown.
7. **Shown in plain words.** Whoever approves reads what the rule does, on which record type, which actions it can ask for, and its examples with real numbers. The examples run at drafting, at approval and on every platform update.
8. **It belongs to one app.** It is stored in that customer's release and nowhere else. Removing it is an ordinary reviewed change.
9. **It must work in the real sign-in,** not only in the demo. If that needs wiring that does not exist yet, name it as its own slice and put it first.

## Rule for all lanes from now on
One customer's wish never becomes a switch, menu or screen in shared code. In this order: that customer's own field, step, screen or paper; then that customer's own rule; then a new shared action, which stays invisible to every app that has not added it.

## Must be proved
- **A changes, B does not.** Publish the rule for A. B's release is byte for byte the same, and B's stories give the same screens, stock and invoices.
- The example above, with exact amounts, for 249, 250 and 251 hours.
- Refused, with nothing changed: a step outside the list; a step the person may not do; a record of another customer; a record of another legal entity that the person may not see.
- A rule that never ends, returns too much, or gives two different answers is stopped, and the person can still work.
- Two people press at once; the same press is sent twice; a figure changes between reading and yes.
- Undo of an older press, refused with the reason when something later relies on it.
- A platform update with the rule in place: it still gives its examples, or the update names it before going live.
- One negative control for each claim that a wrong amount, a repeated action or a crossed customer cannot happen.

## Stop and ask the owner
A new permission or a wider one; a rule that acts with nobody watching; posting or issuing without a person's yes; network access; anything about tax.

## Order
1. Design note (at most 120 lines), then one independent design read.
2. Build after batch 263 is joined. Do not touch the LOST-UNIT-1 trial: neither trial lane may use this, and its rules and examples stay frozen.
3. Slices: the result type and its checks; the confirm page; the assistant writing it with examples; the real sign-in.
4. Critical (stock, money, permissions): full review rounds.

## Open points for the design
- The guest runs in a worker thread of the serving process. Say whether that is enough before a real customer uses it, or whether it needs a separate process.
- Plan section 10.4 keeps what runs while a caller waits declarative. Say how the existing calculation blocks satisfied it and amend the text if this goes further.
- Two rules on the same action: decide the order, and show it to the approver.
