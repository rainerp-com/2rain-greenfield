# READINGS-1 (design): readings from outside devices, and a company's own code that says what they mean

Status: DESIGN, read once (REVISE, 28 December 2026), all points taken; changed after that by the owner's ruling below. Neither was read again. Nothing built.
Build starts after batches 283 and 284 are on main (owner, 28 December 2026: "Design, then build").
Code read: `origin/packet/BATCH-284` b58b036c43 (holds 283).

Owner, 28 December 2026: companies "need small connections like gps on equipment and as soon as it passes a geo fence either its auto come back and some thing happens or its auto gone out, or maybe its connection to get weight from a scale or something, all of that must be custom sandbox ai code". (Spelling corrected.)

**Owner's ruling, the same day:** "a person may confirm the full hand over but gps or a cerma may inform or highlight hey go check this". So a device, a camera or a program **informs**; a **person** does the hand-over and the return. Fully automatic is closed, not open.

**Rule Zero.** GPS, scales and cameras are examples. A reading is anything a device or an outside system says about a record: a position, a weight, engine hours, a temperature, a door that opened, what a camera's own system says it saw (a number plate, "unit at the gate"). It works on any company-owned record type, those a company makes too (`engine_facts` asks for the company of the row). We ship the way in, the storing and the checks. **What a reading means is the company's own code**, in the sandbox. Nothing of ours names a tracker, a fence, a scale, a yard or a make of device.

## 1. What is there, and what is not

| Needed | Today |
|---|---|
| A company's connection and its sealed keys | Tables of INT-1a (0150); no product code calls them |
| An address a device can send to | None. ADR-0080 describes one; `/hooks` was designed, never built |
| Code that starts when something happens | Workflows: a record made, moved, a date, a condition, an engine's fact (`engineFactChanged`) |
| What such a run may do alone | **Make a new record, nothing else** (`workflow-gateway.ts`: `createRecordEffect`) |
| What it may prepare for a person's yes | Move a stage, set a field, make a record (batch 284). Not hand over or return |
| Pure code with examples | `saveLogicBlock`, too small as it is (section 5) |
| Company code at a real customer | Closed: needs the process without logins, sign-in item 1 and the owner's yes to automations |

**Not reused as they are:** `connection_inbox` keeps every body for ever; `connection_links` cannot end or move a tie and allows one device a record; `north_star_connector_worker` may read and replace every sealed key. And all companies of one customer together may start 600 workflow runs an hour, one workflow 120: twenty machines that report every five minutes are already 240, so a reading never starts a workflow. Only a **change of meaning** does.

## 2. The path of a reading

```
device or its provider
  → DOOR       checks the key, size and rate; stores; answers. Knows nothing of records
  → TRANSLATE  the company's code, or a plain list of fields: which device, when, which values
  → TIE        device ⇄ one record of that company. Unknown device: listed, nothing else
  → LAST       the newest reading of that device, written over the one before
  → WATCH      the company's code: "Outside" now, "Inside" before → one fact, only when it changes
  → CHECK THIS a person is told and looks; or a workflow makes a record
```

## 3. The door

- **A process, an address and a database login of its own.** The login can do three things: find a connection by its long random ID, read what is needed to check THAT connection's key, store an arrival. It cannot read another key, a record or a list of connections, and the process does not hold the file that opens other sealed keys. Handling (translate, watch, facts) runs elsewhere, under another login.
- POST only. Answers: received, refused, too many. Never why.
- **Order:** size (64 KB), rate for the address, find the connection, check the key, rate for the connection, store, answer 202.
- **Key:** a signature over the raw bytes with a time in it where the sender can do that; else a long key in a header, of which only a hash is stored. Never in the address, where logs keep it. Shown once. While it is changed, the old and the new one both work for a time the company sets.
- **The body never chooses** tenant, company, record, program or act. The connection does.
- **Once, in two places.** At the door by the sender's event ID, else by a digest of the body. After translating, by device and time measured. The same event ID, or the same device and time, with other content is set aside for a person (ADR-0080), never applied.
- **Stored first, handled after.** A device never waits for code; a fault in the code loses nothing.

## 4. Engine "readings", and the block that switches it on

One new block, `declareReadings`, on a record type. It says:
- **what a reading holds**: up to 12 values, each text, yes or no, a choice, a number with its unit, or a position;
- **which records may have a device**, and how many;
- **whether a person may be travelling with it** (section 7);
- **how the body is read**: a plain list ("device is `id`, time is `ts`, weight is `w`"), or the company's translating code;
- **what it can mean**: up to eight values of one state, for example Inside and Outside, and the program that says so;
- after how long without a reading a device counts as not heard.

**Ties have a table of their own**: device, record, from when, until when. Adding a device, tying, taking off and moving are acts of `step-catalog.ts`, each with a right that is off until a company ticks it. The record must belong to the connection's own company, checked by the database. A tie ends when the record is archived or goes to another company, and with it go the last reading and what the program remembered.

| What may be wrong | What then happens |
|---|---|
| Measured earlier than the last one handled | never written over a newer one, not watched. If it would have contradicted the state, a person is told: trackers send stored readings after live ones |
| Measured more than five minutes ahead of when it arrived | refused and shown; else one wrong clock blocks every later reading |
| Measured long before it arrived | taken, and shown as late beside its time; a clock that runs behind is seen this way |
| Another unit than the one declared | refused and shown. Never converted by guess |
| Unknown device | "Devices not on any record", newest first, at most 200; nothing is made of it |
| Code fails or takes too long | the reading waits; three tries, then a person. "No place free" is no failed try. Later readings of that device wait up to an hour, then go on |

## 5. The company's code: two small programs

**A new part of the saved program**, as a drawing has `draws`: today's calculation takes 1,000 characters of text, 24 ports and 16 columns, knows no time of day, and once it has a use it never gives way, so one failing example would stop every publish. The new part has its own limits, and stands in `GIVES_WAY_PARTS`. Writing by the assistant, examples and approval stay one thing. Who writes it is the one code writer of APPS-1, section 7, once there is one; until then the assistant, as today. Neither program can change anything or reach the internet.

- **Times** are handed over as whole seconds. **Positions** are decimal text of up to eight places, as an address pin is.
- **Helpers of ours**, for this part only: metres between two positions, and whether one lies in a shape. So nobody's code has to get the globe right.
- **Places to run of its own**, apart from those that record saves use, so that readings never make a save wait.

**Translate.** In: the body, and headers the company named. Out: up to 200 readings.

**Watch.** In: the new readings of ONE device, oldest first; what it remembered (up to 16 small values); named fields of the record the device is on and of one record it links to (the yard, with its pin and its 200 m). Out: what to remember, which declared meaning holds, and **since when**.

- **Since when must be a time the engine knows.** The engine keeps the measured times it handled for a device since the last change, times only, at most 1,000. The program picks one of them; anything else is refused and shown.
- "Outside for ten minutes" is decided at the first reading ten minutes later. No reading, no decision. "Not heard since" is the engine's own figure.
- **The centre of a fence is a pin a person set.** One found by Google may not be kept for this (30 days, ADR-0080).
- **Whose rights.** The connection's robot and the person who approved the program must both be allowed to read every field it names, whole, asked each time, as for a workflow. ADR-0096 item 8 names no such reader today and gets a line.
- **Running it.** Read, close the connection, run, then one transaction: lock the device, check that nothing it rested on changed, write the memory, the state and the fact, mark the readings handled. Two workers or a crash in between: one change.
- **The state rests on three things:** the program's version, the tie, and a digest of the record fields it read. When any of them changes, the state is "not known" and starts again. A first meaning after that never makes a fact. **If it differs from the last one known, it is listed for a person**, all of one cause together: "The yard's pin was moved. 14 units now say Outside. Did they leave?" So moving a pin marks no fleet, and a real crossing at that moment is not lost in silence.
- **A program that rests** (its examples no longer pass, a field is gone): the state shows "not watched since", never the old meaning.

## 6. What follows

| Catalogue | Entry |
|---|---|
| Can be done, `step-catalog.ts` | add, tie, take off, move a device; Checked |
| Happened, `engine-facts.ts` | the state changed, from one meaning to another, on this record. Declared as `command`: a `timer` value cannot start a workflow |
| Can be listed, `engine-sources.ts` | last reading and its age; state and since when; devices not heard; devices on no record; what could not be read; changes on which nothing started; **what a person should check** |
| Known, `record-fact.ts` | the state now. Only moves ask these facts today |

- **Lists, cards and record parts** get this through the catalogue. **Maps do not:** the map block reads no engine source, and the catalogue has no position. Both are missing general pieces, built with slice 5 of ROUTES-2, which needs them too.
- **A condition of a workflow** reads only a record's own fields, so a workflow starts on the fact, not on a condition over a reading.

**How the fact is written.** One new database function, owned by the migration role, writes invocation, change document, event, outbox and the call of `engine_facts` in one transaction, as `time_evidence` does. The actor is the connection's robot account, kind `AUTOMATION`, which has to be made: the column exists, nothing fills it. The device's revision only ever goes up, also after a reset.

**A fact may start nothing.** The consumer takes one only while the release it was written under is still live; else it is set aside for good. A change of design at the wrong moment would lose a crossing in silence, so such facts stand in the list "changes on which nothing started".

**A workflow starts** on the change. By itself it makes a record (a check, a visit); for the rest it asks a person. The event carries since when and the revision, so that a run that starts late speaks of its own change and not of a later one.

**"Check this".** In the block a company marks a meaning as one a person should look at, and says in its own words what to look for, for example "Outside: did this unit leave?". The engine then keeps one open check for that record and that change:
- It says what was noticed, by which device and since when: "Loader 12 has been outside the yard since 14:00 (tracker 7)." It says what a device noticed, never that the unit was handed over.
- **It is not raised where the record already agrees**: a condition in the shared condition language, for example "it is handed over". A unit that leaves with no order is raised all the same, and says so: that is the one that matters most.
- **It may offer one button of the record**, for example Hand over or Return. That opens the ordinary form with "since 14:00" filled in as the time; the person may change it, reads the unit, the order and what the time does to the bill, and confirms. Nothing is prepared or done before that, and the button is there only for who may press it anyway.
- **It closes** when the person confirms, when they press Checked (with a note if they like), or when the device says otherwise again; then it stays in the list as "came back by itself, 14:20". One open check for one change, never a new one at every reading.
- **Where it shows:** any list of what a person should check, a card with their number, a part on the record's page, and a coloured row in the record's own list (a row can take its colour from a value of an engine since batch 283).
- **Missing block:** a notice to one person inside the app. Tables stand there unused (0066). It serves every block, not this one; until it is built, "Check this" is a list and a colour, not a ping. Built as a general block of its own beside slice 3, with a short design first: who is told, by role or by name, and never twice for one check.

**A box is filled from a device** (a scale). A number box may name a kind of reading. The person picks the device, once, and presses Read. It gives the newest reading if it is not older than the company allows (10 seconds to begin with), else it says so and leaves the box alone. That one reading is kept until the save, and the server checks it: the record says "from Scale 1, 14:05:12", or "typed by hand". Nothing is saved until the person saves.

## 7. Privacy: a position is not like a weight

- Only the last reading is kept, and it is deleted when the tie ends. No history of positions.
- **What a program remembers counts as a position**: the same rights, shown to nobody, erased with the tie.
- Handled bodies are erased within a day, refused ones after seven. This is no business record; ADR-0080 gets a sentence that it stands outside the rule against hard deletes. A backup may hold them until it expires.
- A state change keeps its time and meaning, never the position. Seen by the roles a company ticks.
- **Where a person may be travelling with it, ROUTES-2 section 4 holds whole:** on only between a start and a latest end, seen by that person, and after the end no position is accepted, not merely hidden. A van somebody drives home is such a thing; the company says so in the block, and the approver reads it.
- **For a thing without a person** ROUTES-2 also asks for an end. A fence has to be watched while a unit stands in the yard, or its leaving is never seen. Proposed change there: such a thing may be watched as long as it is tied; its position is shown as ROUTES-2 says. ROUTES-2 uses this engine as one more source and gets no second store.

## 8. Not this

- **Handing over or returning with nobody pressing yes.** Closed by the owner's ruling.
- **Pictures.** Through this door a camera's own system says what it saw, in words. Pictures are EYES-1, a design of its own, because people are on them; it uses this door for what was seen.
- **Sending to a device** (stop the engine, open the gate). Never through this door.
- **A small program at the customer's site** (a scale on a cable) and **fetching** (a provider that must be asked): each when the first customer needs it. The first is new software on their computer, the second opens the way out; both go to the owner first.
- **A weight people are charged by** may have to come from an approved scale. Each company answers for that.
- QuickBooks, Shopify and files: the INTEGRATIONS design.

## 9. Slices, by capability

1. **The way in.** Door, engine, block with the plain list, devices and ties, last reading in lists and record parts. Critical: a new login, migration, rights. Security read of this slice's detail before its code.
2. **Into a box.** Needs only slice 1.
3. **What it means.** Translate and watch, helpers, state, fact, "Check this" with its list, colour and Checked; a workflow that starts on the fact. Measure first what one run costs and how many devices a server carries. Critical.
4. **The button on a check**, with the time filled in. It uses the ordinary hand-over and return; only the filled-in time is new. It touches the time a bill starts, so: full run and one read.

Local demo only until these stand: the process without logins, sign-in item 1, a store for keys, the owner's yes to automations. **The new database login and rights are shown to the owner in one list before they merge.**

## 10. Proof

On a made-up record type and a made-up kind of reading, all through Customize; then the fence and the scale.
- **Fence.** Yard pin 51.0000000, -114.0000000, 200 m. Readings at 51.0030000 (334 m) at 14:00, 14:05 and 14:10; the rule is ten minutes. Nothing at 14:00 and 14:05; at 14:10 one change, Outside since 14:00. The 14:10 one sent three times: still one.
- **Check this.** At 14:10 one line: Loader 12, outside since 14:00. Hand over opens with 14:00; before the yes nothing about the order has changed. Already handed over: no line. No order: a line that says so, without the button. Back inside at 14:20: closed as "came back by itself". Ten more readings outside: still one line.
- **Shaking.** Out at 14:00, in at 14:05, out at 14:10: no change.
- **The pin is moved** with 14 units in the yard: no fact, one line for a person that names 14.
- **Late.** 14:05 arrives after 14:10: state unchanged, told where it contradicts. A clock in 2099: refused, and the next right reading works.
- **Scale.** 1,240 kg at 14:05:12, Read at 14:05:15: 1,240. Read at 14:06: "No reading in the last 10 seconds", box unchanged. In pounds: refused. A new reading between Read and Save: 1,240 is saved.
- **Company B** cannot see, tie or feed a device of A; A's key with B's connection is refused as an unknown one is. The door's login can open no key but the one it checks.
- Two workers at once, a crash before the commit, a program changed while readings wait, an endless program, a design change between fact and start, 6,000 readings an hour: never two changes, never one lost in silence, no save slowed.
- Controls for: repeated reading, crossed company, key not checked, since-when not known to the engine, reset that makes a fact.

## 11. For the owner

Nothing is open. Answered on 28 December 2026: a person confirms every hand-over and return; devices and cameras inform. Shown before it merges: the new database login and rights of slice 1.

## 12. Not verified

- Which GPS providers send, which must be asked, and whether they can put a key in a header.
- Whether a camera's system sends what it saw in words; that differs by maker.
- What one run of a watch costs (slice 3 measures it first).

## 13. The design read

One independent reader, 28 December 2026: **REVISE**, seven blocking points, four wrong claims, nine small points. All taken; the heaviest were checked against the code by the writer. What changed most: a login for the door alone; since-when only from times the engine kept; moving a pin or swapping a device marks nothing and is told; a part of its own for the programs; whose rights they read with; a program's memory treated as a position; "by itself" taken out; maps named as missing; the box before the meaning.
