# BEHAVE-1: prove that the inside of an engine can be blocks, with an exact check

A PROOF on a branch, closed to every customer. Nothing of it is merged, no page or company meets it. Its result decides how all engines are done, so an honest "this does not work, because" is worth as much as a yes.

**The owner's words, 30 December 2026.** "i want to create a general system, where engines themselves can be broken down like blocks in a way to customize behavior, and if one behavior is selected that should never still show empty fields or have requirements that for some reason need filling somewhere else, this needs to be deterministic check". Then: "prove it first and then come up with repeatable generalizable plan and some sort of timeline on it".

## 1. Before you start
1. `git fetch --unshallow || true; git fetch origin '+refs/heads/claude/*:refs/remotes/origin/claude/*' '+refs/heads/packet/*:refs/remotes/origin/packet/*'; git switch -c claude/behave-1 412a72fd2054fd4f9db5a28e8af2fe3ae4aad9b8`. If `origin/claude/behave-1` exists already, somebody works there: stop, change nothing.
2. Read `AGENTS.md` (RULE ZERO), `docs/architecture/posting-kernel-guarantees.md`, then `git show origin/claude/fit-whole:docs/design-notes/fit/WHOLE.md` sections A and E, and `git show origin/packet/BOOKS-PARTS-1:packages/canonical-model/src/engine-parts.ts`. The parts are the frame. What you prove widens that frame; it is not a second register beside it.
3. PostgreSQL works here: `sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin; ln -s $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts`. Install nothing but PostgreSQL, Node 22.22.2 and the locked packages.
4. Keep a clock: write into `docs/design-notes/behave/LOG.md`, with `date -u`, when each section below begins and ends. The timeline for all engines is made from it, so never fill it in afterwards.

## 2. Words
- **Act**: one press that an engine carries out (correct stock, make a booking).
- **Choice**: a question with a closed list of answers, exactly one of which holds. **Behavior block**: one answer.
- **Must**: a value the act cannot do without. **Moment refusal**: it depends on what is stored just now (not enough there, a closed day, already booked). **Guard**: protects what is never a choice (books balance, once only, companies apart, rights, history, order of time).

## 3. What a behavior states (the contract; name it as you find best)
What it NEEDS (values, for which act, under which other choices), what it SHOWS (a box, and that it is marked as a must), what it FILLS and with what, what it REFUSES, which code it runs, and from which width (whole customer, record type, own company, item) it is chosen. As data that a check can read without running anything. An engine names its choices itself. The check and the contract know no engine, document type, field or trade by name.

## 4. The check: four faults, no others passed over in silence
1. *Hidden must*: needed, and no box in the same act and nothing that fills it.
2. *Useless box*: shown, and no chosen behavior uses it. A box a person may leave empty is right only when a behavior says what empty means.
3. *Unmarked must*: needed, its box does not say so.
4. *Dead end*: needed by one and refused by another; or two that answer the same choice; or a box and a filler for the same value.
Exact, over ALL combinations of the choices that touch one value, never a sample; say how you know which choices touch it, and what happens when they are too many to list (say from which number on, with a measurement). It prints the smallest combination that shows the fault, in plain words. A hand-made trial of one act stands in section 9; do not copy it, it only shows the idea.

It runs in two places: when we build (all combinations), and for one company's own composition (its chosen answers, its own fields, its own code blocks). For code blocks read `logic-block-use.ts`: today a must may be bound to a box that is allowed to stay empty; under the owner's new rule the check reports that. Report it only, change nothing there.

## 5. The two engines, real code
- **Stock**, act "correct stock" (add, take off): `inventory-posting-service.ts`, `inventory-posting-capability-executor.ts`.
- **Booking**, act "make a booking" up to confirmed: `booking-capability-executor.ts` and what it calls, in SQL too.
For each act:
1. **List every refusal it can reach**, TypeScript and SQL, and put each into must, moment or guard, with `file:line`. Do it with a script you hand in (`docs/design-notes/behave/refusals.mjs`) that would do it for any engine; what the script cannot sort you sort by hand and count. This list is the ground everything stands on: a must that is missing makes the check a lie.
2. **Name the choices** that hide in the code today (an `if` on a mode, a setting, a switch, an optional argument, a table row) and the ones a company would want and does not have. Say of each if it is a choice, a guard or nothing.
3. **Write the act as a small core and behavior blocks** in new files, behind the same entrance, reachable from tests alone. Reuse the existing functions wherever they are right; do not write the engine again. Where splitting would change a guard, leave it whole and say so.
4. **Prove it equals today**: with the choices that match today, old and new give the same result, the same rows and the same refusals over the existing tests of that act and over cases drawn from a fixed seed. A difference is a finding, not something to smooth over.
5. **Prove the check against the real engine, not against its own words**: for every combination of the choices of that act (or, if too many, for every pair of answers and all combinations of those that touch one value; say which), run the act on PostgreSQL with exactly the boxes the contract shows, filled. No must may ever refuse. Then leave out each shown must once: that refusal comes, by its declared name. This is the test that matters most.
6. **Close the back door**: an engine can refuse for a missing value only through one function that takes a declared must. A test fails when a refusal reached by the act is in no list.

**A known dead end of today**, read in the code, not run: an item can be followed by batch when ANY own company has the switch on (`inventory-write-invariants.ts:234`); in a company with it off the number is demanded (`inventory-posting-service.ts:6595`) and refused (`:6521`). Show it on PostgreSQL, or show that it is wrong. Your check must find it in today's rules without being told, from the declarations alone.

**A record type nobody knows:** make up one type and one small own rule with two answers, and bring them through the same contract and check with no line of shared code changed. If a line has to change, the thing is not general: say what and why.

**Faults on purpose:** put at least twelve into copies, three of each kind and spread over both engines and the made-up type. Each must be noticed, by its right name. Say which you tried that were missed.

## 6. What must be measured (command beside each number)
Refusals of each act by kind, and how many the script sorted alone; choices and answers; combinations and the time of the check; lines moved, new and untouched; the time of one act before and after (median of at least 200, same machine); minutes of each section from the log. Then run `refusals.mjs` over ALL engines of `test/architecture/engines.manifest.json` and over their acts, and give one table: engine, acts, refusals, sorted alone, left for a hand. That is the size of the whole job.

## 7. What you hand in, on `claude/behave-1`
The code in new files, its tests, `docs/design-notes/behave/PROOF.md` (at most 300 lines) and `LOG.md`. The first 30 lines of `PROOF.md` are for the owner, who is no programmer: does it work, what did it find that is wrong today, what does it not do, one example that can be followed. Then for builders: the contract, the check, both acts, what was hard, what surprised, the measurements, and **"the recipe"**: the steps somebody follows to do the same to the next act of any engine, each step with how one sees that it is done, and what may go side by side. Mark every statement `RAN`, `READ` with `file:line`, or `NOT CHECKED`.

## 8. Limits
Push only to `claude/behave-1`, after every section, never with force. No pull request, no workflow dispatch, no advisor tool, no other agents. Do not touch `step-catalog.ts`, `engine-sources.ts`, the migrations or anything on `packet/*`: other lanes write those. If you need a line changed in an existing file, make the smallest one and list it. The repository is public: invented names and amounts only, nothing of any real company or other product. No new permission, account, tax rule or outside service. Run only tests that can find something about what you changed; never the full suite. Never write that something works that you did not run. The last commit has the subject `DONE BEHAVE-1`, or `STOPPED BEHAVE-1: <plain reason>` with what you know so far.

## 9. The trial (an idea, written by hand; proves nothing about the engine)
```js
// Trial only: a hand-written model of ONE act (correct stock) in a company
// that shares its items with another. No product code is read or changed.
// Choice groups: exactly one option each. A rule fires `when` its options are chosen.
const groups = {
  number: ['none', 'batch', 'unit'],          // how the shared item is followed
  otherOn: ['no', 'yes'],                     // another own company has numbers on
  hereOn: ['no', 'yes'],                      // this company has numbers on
  units: ['one', 'several'], places: ['one', 'several'],
  reason: ['none', 'asked'], approve: ['none', 'over'],
};
const is = (g, ...v) => (c) => v.includes(c[g]);
const and = (...f) => (c) => f.every((x) => x(c));
const always = () => true;
// need / forbid / box(marked?) / fill, each about one value in this act
const today = [
  // inventory-posting-service.ts:6595 enforceTrackingNumber, :6515 the switch
  { need: 'number', when: is('number', 'batch', 'unit') },
  { forbid: 'number', when: is('number', 'none') },
  { forbid: 'number', when: is('hereOn', 'no') },
  { box: 'number', when: always, marked: false },
  // :6748 enforceReasonAndApproval: a code is needed always
  { need: 'reason', when: always }, { box: 'reason', when: always, marked: false },
  { need: 'unit', when: always }, { box: 'unit', when: always, marked: true },
  { need: 'place', when: always }, { box: 'place', when: always, marked: true },
  { need: 'quantity', when: always }, { box: 'quantity', when: always, marked: true },
];
// the item may be followed only if some company has it on (0244)
const possibleToday = (c) => c.number === 'none' || c.otherOn === 'yes' || c.hereOn === 'yes';
const followed = and(is('hereOn', 'yes'), is('number', 'batch', 'unit'));
const blocks = [
  { need: 'number', when: followed }, { box: 'number', when: followed, marked: true },
  { need: 'reason', when: is('reason', 'asked') }, { box: 'reason', when: is('reason', 'asked'), marked: true },
  { need: 'unit', when: always }, { fill: 'unit', when: is('units', 'one') }, { box: 'unit', when: is('units', 'several'), marked: true },
  { need: 'place', when: always }, { fill: 'place', when: is('places', 'one') }, { box: 'place', when: is('places', 'several'), marked: true },
  { need: 'quantity', when: always }, { box: 'quantity', when: always, marked: true },
];
export function check(rules, possible = always) {
  let combos = [{}];
  for (const [g, vs] of Object.entries(groups)) combos = combos.flatMap((c) => vs.map((v) => ({ ...c, [g]: v })));
  combos = combos.filter(possible);
  const found = new Map();
  const add = (what, c) => found.set(what, [...(found.get(what) ?? []), c]);
  for (const c of combos) {
    const on = rules.filter((r) => r.when(c));
    const all = (k) => new Set(on.filter((r) => r[k]).map((r) => r[k]));
    const [need, forbid, fill] = [all('need'), all('forbid'), all('fill')];
    const boxes = new Map(on.filter((r) => r.box).map((r) => [r.box, r]));
    for (const v of need) {
      if (forbid.has(v)) add(`DEAD END: "${v}" is demanded and refused`, c);
      if (!boxes.has(v) && !fill.has(v)) add(`HIDDEN MUST: "${v}" is demanded, no box here, nothing fills it`, c);
      if (boxes.has(v) && !fill.has(v) && !boxes.get(v).marked) add(`UNMARKED MUST: "${v}" is demanded, its box does not say so`, c);
    }
    for (const v of boxes.keys()) if (!need.has(v)) add(`EMPTY BOX: "${v}" is shown, no chosen behavior uses it`, c);
    for (const v of fill) if (boxes.has(v)) add(`ASKED TWICE: "${v}"`, c);
  }
  return { combos: combos.length, found };
}
const print = (name, r) => { console.log(`\n${name}: ${r.combos} combinations`); for (const [w, cs] of r.found) console.log(`  ${w}  [${cs.length}]  e.g. ${JSON.stringify(cs[0])}`); if (!r.found.size) console.log('  nothing found'); };
print('TODAY', check(today, possibleToday));
print('AS BLOCKS', check(blocks));
const faults = {
  'forget the box of the batch': blocks.filter((r) => !(r.box === 'number')),
  'forget what fills the unit': blocks.filter((r) => !(r.fill === 'unit')),
  'show the reason to everybody': blocks.map((r) => (r.box === 'reason' ? { ...r, when: always } : r)),
  'show place though it is filled': blocks.map((r) => (r.box === 'place' ? { ...r, when: always } : r)),
  'refuse a number where it is demanded': [...blocks, { forbid: 'number', when: is('approve', 'over') }],
};
for (const [n, rules] of Object.entries(faults)) { const r = check(rules); console.log(`fault: ${n} -> ${r.found.size ? 'NOTICED: ' + [...r.found.keys()].join(' | ') : 'MISSED'}`); }
```
