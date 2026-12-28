# ROUTES-2 (design, plan only): who goes where, in what order, with what on board

Status: PROPOSED, 27 December 2026; corrected after two independent design reads (section 14). Nothing is built. Facts read on main 8cbfe2c74a (batch 282); names of new kinds and entries are provisional.
Replaces the design of ROUTES-1 (`packet/ROUTES-1`, 21 November, never merged); section 11 says what is kept.

**Rule Zero.** Works on any record type a company makes. Nothing here names a truck, driver, job, delivery or rental: those are the company's own words for its own records. A company switches it on, sets it up and takes it off in Customize without us. (Today that holds in the local demo. The real sign-in still refuses the work plan, maps, booking sets and resource plans until each has its own review: `STAFF_KINDS_AFTER_OWN_REVIEW`. The new kinds join that list.)

## 1. The question

One question, asked in three ways:

| Asked | Example |
|---|---|
| Plan a whole day | 30 deliveries and pickups, 5 trucks, tomorrow |
| Fit in one | A new job comes in: who is best placed? (the way Uber asks) |
| Plan again from now | A truck breaks down at 11:00 |

Rental, repair visits, pallets and freight differ in limits and preferences, not in the question. So there is one routing engine, not one for each trade.

## 2. What exists already, and what does not

| Need | On main today |
|---|---|
| Working days and hours, days off, how many at once | the plan of a bookable resource (`declareResourceBlock`, migration 0197) |
| Several resources at once; "the plan chooses one of" | **Work plan** (`addWorkPlan`, SHOP-PLAN-1 and 2) |
| Holding a truck, trailer and driver together | `declareBookingSet`, all roles on one record |
| Matching work to a resource by equal values | `declareResourceEligibility` |
| A place on a record, with a pin | `addAddressField` |
| Stops in order on a map; a row for each resource | `addMapViewRevision`, `addTimelineViewRevision` |
| Buttons, stages, photos, clock | step catalogue, lifecycles, upload categories, time clock |

**Missing:**
- Driving time between two places, choosing an order by travel, what is on board after each stop, preferences, and a new estimate during the day.
- **Times of day in a plan.** The work plan reads and writes days only, so it cannot say "finish by 10:00".
- **A writer that edits records and makes bookings with one yes.** "Use these dates" only edits records, and refuses a date that a booking goes by.
- **A second plan on a record type.** Today there is one, so repairs planned in the shop could not also be planned as visits. A place plan may stand beside a shop plan.
- **A customer link that shows a record as it is now.** Today's link serves one fixed PDF.
- **A proposal that is kept,** and **AI work with nobody present.** Both are needed as soon as the AI watches a day (section 7).

## 3. The engine (platform code, the same for every company)

One engine, **routing**, in three plain parts. It names no page, trade or other engine.

- **Load arithmetic.** What each carrier holds after every stop, what stands in front of what, how long loading takes, what goes on first. A pure part of this engine, as `work-plan-times.ts` is of the work plan: the search asks it thousands of times, and no catalogue carries that. Its answer "within the limits" is also a fact any block may ask for, with no route at all.
- **The checker.** Takes one order of stops for one vehicle and works out leaving, arrival, waiting, service, load and return. It says yes, or which limit fails and where. It ends **as early as the windows allow**, and among those ways leaves as late as it can, but not before the vehicle is loaded, so waiting is never invented. Beside that it says the latest leaving that still works.
- **The search.** Tries orders and vehicles and hands each to the checker. It never decides for itself that something fits. Same input, same answer: it counts its steps and reads no clock.

**Driving times** are not a part of it but a source in `engine-sources.ts`: minutes and distance from one place to another, with where each comes from and its date. The engine reads the whole table once, before the search.
- First source: an estimate from two pins and a speed the company sets, always shown as an estimate.
- A person may correct a pair. A correction belongs to one company and one direction (there and back are two), and falls away when either address changes.
- No valid pin means "place not known", and the stop is not planned. A pin from the map service expires, and may only be approximate or the middle of a town: the page shows that.
- A map service is a second source behind the same door.

**Why not only a wider work plan?** Its planner goes by priority, in days, and knows no place or load. The set-up block is widened and its hours, days off and bookings are read the same way; the search, the checker and the writer are new.

## 4. General blocks (what a company sets up in Customize)

| Block | New or widened | What the company says |
|---|---|---|
| **Work plan: "the work is at a place"** | widened `addWorkPlan` | which record type is the trip and which the stop (below), time window and whether to arrive or to finish within it, minutes there, where the trip starts, loads and ends |
| **What fits** | new, `declareLoadLimits` | what is measured, where that number stands on the load and on the carrier, stop or warn; loading places |
| **Must match** | widened `declareResourceEligibility` | ramp, tilt deck, licence class, forklift at the site: the same rule the booking obeys, so plan and booking cannot disagree |
| **What matters most** | new, `declarePlanPreferences` | the preferences and what each is worth, in minutes |
| **Plan, Fit in, Plan again** | widened button block | on which page, for which records, who may press |
| **Where it is now** | new, `declareLivePosition` | which records have a position, what starts and ends the sharing, the latest end, who sees it |
| **Who decides** | new, `declareDecisionMode` | for a kind of proposal: by hand, assisted or run by the AI; what counts as a small change; how often it may change |
| **Live customer link** | new, or `declareCustomerLink` widened | which columns of one record a customer sees as they are now, and until when |
| **Reach a person** | new, `declareReachPerson` | on which records, which linked person, by which ways (in the app, text, call), during which stage, how often, who may start it |
| **Wishes in words** | new action of the assistant, on top of What matters most | which wishes may be said, by whom, and who may make one hold always |
| **Kept proposal** | new, no set-up of its own | nothing; a proposal waits for its yes until it expires |

The dispatch page, the driver's page and the loading list are saved design made of these and of lists, maps and timelines. We may ship them; a company can open, change, copy and take them off.

### The trip and the stop
A used plan has to stand somewhere, so the company names two of its own record types, whatever it calls them.
- **A trip** is one vehicle going out and coming back. It holds the bookings of vehicle, trailer and person, **from leaving to return**. Booked by stop, the drive between two stops would look free. A vehicle may have several trips in a day.
- **A stop** has one place, one position on its trip, and its times. It links to its trip and to the work it is for. The company's own steps make it, as they make any record.
- **Collected and brought** is two stops, the second linked to the first: same trip, in that order, both or neither.
- "Use this plan" takes the vehicle's open trip of that day or makes one.

### What fits
- Every load stands on a named **carrier**: the truck's own deck, or something that goes with it. Limits and front-to-back order hold for each carrier. Two decks are never added up.
- **Adds up:** weight, deck length, pallets, volume, over all units and lines of the stop. Checked after every stop, not only at the start.
- **Each piece must fit:** height, width, longest piece.
- **One resource pulled by another:** what the trailer may hold is the smaller of its own limit, and what the truck may pull less the empty trailer. A person may type a lower limit, never a higher one.
- **All together:** truck, its load, trailer and its load, against one combined limit. Where a company has not given that limit, the page says "combined weight not checked".
- An empty number is "not known", never zero: the work is not planned and the page says which number is missing. The same when no unit has been chosen yet and its model has no number either.
- Weight and pulling limits always stop. Other limits stop or warn, as the company says.
- Within the limits is not proof that it can be arranged. The page says "within the limits, check the layout".
- Numbers are read from the model at the moment of planning, unless the unit has its own. So a corrected model counts at once.

### Loading and unloading
- **Back to load** is a stop like any other: at the start place, with its loading time. Without it a vehicle could go out only once.
- **Loading places:** how many can load at once. A trip cannot leave before its turn.
- Minutes come from what is moved, not only from the stop, plus extras such as chains.
- Moving one thing to reach another costs minutes, and the search weighs them against the extra driving. A company may forbid it instead.
- Something collected on the way takes its place on the deck and may stand in front of a later stop. The checker counts that.

### What matters most
1. The limits, which no preference can buy off.
2. As much work as possible, **highest priority first**: one urgent piece of work goes before ten ordinary ones.
3. The lowest sum in **minutes**: driving, waiting, moving things, being late where that is allowed. The company also gives a price in minutes for another person than usual, for each further vehicle used, and for each minute the longest day is longer than the shortest.
4. A tie: fewer vehicles, then name, then ID.

One unit, so a person can read why one route won: "20 minutes more driving, no customer late". A stop may be marked **keep this vehicle and time**; planning again never moves it.

### Maps
One map block for everybody, `addMapViewRevision` widened. Which records, which columns and whose rights decide what each map shows; it is never a map made for one kind of person.

| Set up for | Shows | Leaves out |
|---|---|---|
| Dispatch | all trips of the day, what will be late, what was not placed, a proposal as a dotted line beside the plan in use | what the person may not see |
| Driver | the next stop, what comes off and where it stands, notes for the site, large buttons | trips of others |
| Customer, by link | their own stop: a range of time, how far along it is; the vehicle itself while theirs is the next stop, if the company shows it (needs the live customer link, slice 6) | every other stop, name and route |
| Yard | first the loading list, then what comes back and when | what they do not need |

To be added to the block: a map as a part of a record or customer page that holds only that record; a proposal drawn apart from the plan; lines along roads (with the map service, slice 7; until then straight lines that say so); a position that moves (slice 5). A page may refresh itself today only for the progress of one task (ADR-0036), so a map that moves needs that decision widened.

**The live customer link comes first.** A link today gives a fixed PDF to download, and its pages may load nothing from outside, so no map can stand there. X14 also ruled: publish a dated snapshot, reissue for each new version. A page that shows one record as it is now changes that ruling, and needs its own security review. It is a block for any record, not for stops. Until it exists the customer has no map.

**The assistant steers the view.** "Who will be late?" sets the map's own filter, zoom and highlight and says why. It changes no record, and shows nothing the person could not find by hand.

### Where it is now
Owner, 27 December 2026: "live location must be a part of it, for dispatch but also maybe for customers when they are the next stop". (Spelling corrected.)

A block of its own, new, `declareLivePosition`: any record of a company may have a position now. Nothing on main reads a location today, and reading one on a phone needs a decision of its own beside ADR-0036.

**When it is on**
- The company names what starts it and what ends it: a stage, or a booking. A trip, from leaving to return, is one example.
- **It always has a latest end,** also when nobody records the return: the planned end and a margin the company sets. After that no position is accepted and none is shown, checked at both moments, not only by a later clean-up.
- **Where a person carries it,** the person sees that it is on. A thing with nobody in it, such as a rented machine or a trailer, may be followed for as long as its own booking or stage lasts, never without an end.
- Accepted only from the person now booked, from one device. Changing the driver or the vehicle ends the right of the one before, at once.

**What is kept**
- Only the last position, overwritten in a store of its own, outside record history, receipts and events: those keep everything and cannot be erased. It is deleted when the sharing ends. A database backup may hold a last position until that backup expires; the page that switches it on says so.
- Its age counts from when it was measured. One that arrives late and is older than the one held is dropped.

**Who sees it**
- **Dispatch,** through the roles the company ticks: every vehicle on a trip, each with the age of its position. An old one is drawn as old, never as if it were now.
- **The customer,** where the company has switched it on, and only while theirs is the next stop. It is hidden within a distance the company sets of **every other stop of that trip**, done, skipped or waiting, and after a change of order until it is clear of them; otherwise it would show where another customer is. In a town with stops close together it will therefore be hidden much of the time.
- It is hidden too when the position is more than five minutes old, and it goes when the vehicle arrives. The page says "not shown now" for every reason alike, so the reason gives nothing away. The range of time stays.
- **Two stops at one address** count as one place for this rule: each of the two customers sees the vehicle on its way to that address.

**What it does**
- The time to the next stop is worked out from the position while it is fresh, else from the last finished stop. The engine reads it from the shared catalogue (section 6).
- It never does anything by itself. Being near a place does not mark a stop as arrived or done; it may offer the button.

**Where it comes from:** first the driver's own page. A page in a phone's browser gives a position only while it is open and the screen is on, so there will be gaps. A tracker in the vehicle, or an app of our own on the phone, closes them: each is a further source behind the same door (question 4).

## 5. Company code in the sandbox

Only for what the blocks cannot say. Three places, all optional:

| Where | Gets | May answer |
|---|---|---|
| Before the search | two tables, stops and vehicles, with the columns it names | only the exceptions: this match is not allowed, or costs so many minutes |
| After the search | up to five routes that passed the checker | which one to propose first |
| Its own view | the plan's rows | a drawing with links (CODE-SCREEN-1) |

- It never makes a route, passes over a limit, changes a record or sends anything. What it chose is checked again.
- If it fails, no plan is proposed and the page names the program. A person may then plan without it, knowing that.
- **Limits today:** 200 rows a table, no network. Two tables instead of every pair: 100 stops and 20 vehicles are 120 rows. More than 200 exceptions is a refusal in words.
- **Not for real customers yet:** code we did not write may only run in a process without logins (ADR-0073, A6). Until that exists this part works in the demo only.

## 6. How it connects

Only through the four shared catalogues. No private wire. On main `engine-sources.ts` is only the contract so far; its first readers come with SMART-LIST-1 (batch 283), so slice 1 starts after that.

| Catalogue | What is added |
|---|---|
| Known, `record-fact.ts` | is on a trip; everything on board is within the limits; may be late; position now and its age; who decides here, and whether it is paused |
| Can be done, `step-catalog.ts` | use this plan, take off the trip, reach a person |
| Happened, `engine-facts.ts` | plan used; running late, worked out when a stop is finished and when a position arrives, never by a timer (a timer could not start an automation); a promised time moved; a change not seen; a person answered, or did not |
| Can be listed, `engine-sources.ts` | driving times; load after each stop; loading list; proposals waiting for a yes (slice 10) |

- Leaving, arriving and finishing are the company's own stages and buttons. Automations already see those; the engine only reads them.
- Without a position, a vehicle stuck in traffic is noticed only at its next finished stop. The page says from when its estimate is.
- Work that was **not placed** stands on the proposal page only. Until slice 10 a proposal is not stored, so a list of it would search again each time somebody opens it.

**One example, a rental:**
1. The contract is confirmed; the company's own step makes a stop for the delivery.
2. Plan proposes a truck, a driver and a time. The weight comes from the unit or its model.
3. The dispatcher reads it and says yes. The trip is made, and the truck, trailer and driver are booked for it together.
4. The yard sees the loading list, the driver the stops.
5. "Delivered" moves the rental to On hire through a linked step. Billing follows its own rules.
6. The truck goes to repair: its resource is down, its trips are marked, and a new plan may be proposed.

The same parts with other records: technicians and repair visits; vans and pallets.

**Where else the pieces are of use**

| Piece | Also for |
|---|---|
| What fits | filling a container or a shelf, weight on a rack or crane, seats in a room, what a machine can take |
| Loading list, front to back | picking and packing orders, staging material for a job |
| Driving times | travel between appointments, which yard or shop is nearest |
| Checker with windows | visits, inspections, cleaning rounds, deliveries within a plant, meter readings |
| What matters most | choosing a machine or person in the shop plan, which yard to send from: whatever can be said in minutes |
| Where it is now | where a rented machine is, a service van, a trailer left at a site, each while its own booking lasts |
| A map of one record, a proposal beside the plan | a job site, a customer's machines; any plan that is compared before it is used |
| By hand and assisted | the shop plan, reordering stock, answering requests. Run by the AI is allowed for dispatch only; anything else needs the owner's own yes |

Each is a proof still owed, not a promise: a block counts as general once it has worked on a second trade and on a made-up record type.

## 7. The yes

- A plan a person asks for is a proposal and is stored nowhere, as in the work plan. (What the AI prepares while nobody looks is kept: see the three modes.) "Use this plan" is **one yes for each vehicle**: it writes the trip, its stops and its bookings, all of it or none.
- **It checks again at the yes.** The writer locks every vehicle it touches, reads everything anew (stops, limits, weights, preferences, driving times, bookings, and also who decides here, a pause, the off switch and every "keep" mark) and runs the checker under that lock. Two dispatchers who each add 5,000 to a vehicle with 4,000 on board and a limit of 10,000 cannot both succeed. A person who pauses or keeps something first always wins over the AI. If anything changed, nothing is written and the page shows what stands now.
- **By hand:** somebody may still move a stop to another trip with an ordinary edit, and that is not stopped there. "Everything on board is within the limits" is therefore offered as a condition on the company's own Leave step. Without that condition the approver reads that it is missing.
- Everything that was not placed is named with its reason. "No place found" is said as a result of the search, never as proof that there is none.
- **Who says yes** is a person, or the AI where the company has chosen that mode (below). An automation or company code may prepare a proposal and never says yes. The proposal names every promised time it would change; when the AI says yes, dispatch is told of each one. No message goes to a customer because a time moved.

**What a person may not see**
- A booking they may not see says when the vehicle is busy, but not where it will be. A visible booking without a place is the same. That vehicle is left out for that day: "something not shown here". A company may say that a kind of booking without a place is at the start place.
- Anybody who may not read a place, a weight or another number the plan rests on gets no plan, in words. Minutes and totals would give it away.
- One plan is for one company.

**After leaving**
- Stops already done stay as they are. Only the rest may be planned again, with a new yes.
- **What is on board stays with its vehicle.** If a truck breaks down with a machine on it, no other vehicle may be sent to bring that machine from the yard. A person first records where it was handed over; from then on it is a new stop at that place.

**Three modes: by hand, assisted, run by the AI**

Owner, 27 December 2026, asked how far the AI may go in dispatch: "Everything alone. It runs the whole day within the hard limits; people can step in." And then: different companies have different preferences, so allow each type, AI, assisted and fully manual.

| Mode | Who plans | Who says yes |
|---|---|---|
| **By hand** | a person puts the stops in order; a person may still press Plan, which uses no AI | a person |
| **Assisted** | the AI watches the day and prepares each change with its reason | a person; a company may let small changes through by themselves, within limits it sets |
| **Run by the AI** | the AI | the AI; people can step in |

- Each company chooses its own, and may choose differently for one place, group of vehicles or day of the week. No company sees or gets the choice of another. A new company starts by hand.
- It may change the mode at any moment. The plan in use stays as it is; only who may change it next is different. A proposal nobody answered falls away. A change that touches two groups with different modes follows the stricter one: by hand before assisted, assisted before the AI.
- **The limits, the checker, the lock and the history are the same in all three.** The mode decides who says yes, never what is allowed.

**A proposal that is kept.** Assisted needs it, and so does putting a plan back. A general block: any proposal, with the versions of everything it rests on, an expiry, and the plan it would replace. It is checked again at the yes like any other. Each reader gets it only under "What a person may not see". It gives no right and books nothing.

**When the AI runs the day** (and, as far as it acts, when it assists)

- **It is the AI employee** (AI-EMPLOYEE-S1): an account of its own with a role, settings, an off switch and its name on every change. Its rights are its role and those of the person who set it to work, whichever is less. It cannot change its own role or settings.
- **What does not exist yet:** today it works only while a person is there. Working with nobody present is left for later stages of that design (S3/S4). Watching a day needs them, assisted as well: what wakes it (new work, a finished stop, something late, down or cancelled), and how its silence is noticed.
- **What "everything" is:** make, change and drop trips, the order and times of stops, vehicles, people, and their bookings, before and during the day. It uses the same "Use this plan", with the same lock and the same checker. The AI chooses when to plan and which proposal to use; the engine works out the routes. It cannot pass over a limit that stops.
- **What it is not:** money, messages to customers or anybody else outside (the driver of the trip may be reached, see below), the company's set-up, and facts only a person can know, such as where a machine was handed over. Each of those keeps its own right and its own yes.
- **Stepping in:** a person may pause it for one vehicle or for the day, and change anything. What a person changed or marked "keep this vehicle and time" the AI leaves alone until a person lets go of it.
- **It does not keep changing its mind.** A plan in use is changed only for a reason: new work, something late, down or cancelled. The company sets how often a trip may change in a day; past that it asks.
- **A driver on the road** is shown a change at the next stop, not while driving, and presses "Seen". The AI never changes the stop the vehicle is on its way to. If that one is cancelled, dispatch is told at once to call. A change nobody has pressed "Seen" for is shown to dispatch.
- **It says what it did:** what changed, why, before and after. Until the vehicle leaves, one press puts it back, if the old plan still passes the checker.
- **If the AI does not answer,** the plan in use stays, and dispatch is told that nobody is watching the day.

**Changing the plan by talking**

Owner, 28 December 2026: "can someone chat with the assistant to change plans, like say hey no, always send this first, or it's ok for this to slip but not this". Yes, in all three modes. The assistant that is in the app already gets this as an action; it is no chat of its own. It works on any plan the general blocks make, not only on routes.
- **Words become wishes from a fixed list, nothing else:** how urgent it is; may be late, and by how much at most; must not be late; stays with this one, at this time; not with this one; first or last of its day; before that other one. What the list does not have, the assistant says it cannot do; it never pretends.
- **It repeats what it understood, and which records it means.** Where "this" could be two, it asks. Then it shows what would change: what moves, what gets later and for whom, what no longer fits. Nothing changes before the yes that the mode asks for.
- **"Just today" or "always".** A wish holds for this plan only, unless the person says always. "Always" becomes a line in the company's preferences: for which records (this customer, this kind of work), who said it and when, in a list where it can be read, changed and taken off. It needs the right to change preferences, not only the right to plan. Unclear: it asks.
- **A wish is not a limit.** Weight, opening hours that stop, rights and bookings of others hold whatever is said. If "always first" cannot be kept on a day, the plan says so and why; it is not dropped in silence. Of two wishes against each other it names both and asks.
- **Who may say it:** whoever may plan, with their own rights and for the records they may see. What a driver answers to a message is information (below), never a wish.
- **What is kept:** the wish as understood, beside the words it came from, on the history of the plan. The search is given the wish, never the words.

The engine has all of these ([ROUTES-2D](ROUTES-2D.md)): how urgent, may be late, by how much at most and what late costs, kept with its runner and time, not with this one, first or last of the day, before another one. **What is missing** is the action of the assistant itself, and where "always" is kept.

**Rules about a customer, a machine, a vehicle or a person**

Owner, 28 December 2026: "rules for customers, pieces of equipment, trucks we use, drivers; maybe this is just given to the AI, maybe some custom sandbox code, maybe rules". All three, and which one follows from what happens if it is forgotten:

| What is said | Becomes | Who keeps to it |
|---|---|---|
| "This customer only gets a tilt deck", "Sam never drives the big trailer" | a **rule**: Must match, a limit or opening hours, on that record or its kind | the checker and the booking, always, also with no AI there |
| "Always first", "rather Sam for this customer" | a **wish** with a price or a place in the day, kept as "always" | the search, every time; a limit still goes before it |
| "They like mornings", "the gate sticks, ring twice" | a **note** on the record, in plain words | the AI reads it when it suggests, the person sees it; nobody counts on it |
| "Every third visit another driver, except in winter" | **company code** in the sandbox (section 5) | the engine asks it: not allowed, or costs so much |

- **An AI that has read something may forget it.** So what must always hold is never only a note. Where a note sounds like a rule ("never", "only", "must"), the assistant offers to make it one.
- **Said in the chat, or set on the record's page:** both write the same thing. The assistant names the kind it would make and why, for which records it holds, and which work already planned would break it. Nothing is saved before a yes from somebody with the right to change that record's rules.
- **On one, or on a kind:** a rule may stand on a single record or on its group (all skid steers, all of this customer's places). Both hold; a rule on one record does not lift one on its group.
- **Each has a source:** who said it, when, since when it holds, until when if it ends. The plan names the rule that kept something out: "not with Sam: rule on Trailer 3".
- **No kind lifts a hard limit,** a right, or somebody else's booking. A note, a customer's text or an answer of a driver is never read as an order to the assistant.
- **Nothing here is about vehicles.** The same four kinds hold for a workshop, a repair or an inspector.

New in this: rules on a single record, which Must match does not have yet, and the note as something the AI is shown on purpose. Both are general blocks and wait like the others.

**Reaching the driver**

Owner, 28 December 2026: "make it possible for ai to message or call driver as well". A general block, `declareReachPerson`: from any record, reach the person linked to it. A driver on a trip is one example, a technician on a repair another.
- **Three ways,** each switched on by the company by itself: a message in the app; a text to the phone; a call in which the AI speaks and listens. The first needs nobody outside. Text and calls need an outside service that costs money for each one (question 5).
- **Who starts it** follows the mode: a person; or the AI prepares and a person sends; or the AI by itself.
- **Whom:** only the person now booked on that record, on the number the company holds for them, and only between the start and the latest end of the trip. Before that, a person does it.
- **What about:** only that trip: the change and its reason, the next stop, a question such as "how late will you be?". Nothing about money, other people or other customers beyond the driver's own stops.
- **On the road:** a call is short, says at once that it is the company's AI, and never asks for reading or typing. A text waits until the vehicle stands still, where a fresh position tells us so; else it goes as a call, if calls are on.
- **What the driver answers is information, never an order to the system.** "30 minutes late" is written as said by the driver, with the time, and may be a reason to plan again. It passes no limit, changes no right and touches no money. "I handed the machine over at the yard" is put before a person to confirm.
- **No answer:** tried as often as the company says, then dispatch is told. Silence is never taken as a yes.
- **What is kept:** what was said in words, when, by whom, and whether it was answered, on the record's history. The sound of a call is not kept.

Rules that say otherwise today, and have to be changed in writing before the AI may say yes:
- **ADR-0082:** confirming, moving, cancelling and swapping a booking each need a yes, and an automation needs a recorded human decision for every one. The writer itself refuses any of these without an approving person (`booking.approvalRequired`), whoever asks.
- **Plan 2.3 and 12.5:** autonomy at high risk with nobody there is left out of the launch, and such steps wait for stage N5.
- **ADR-0095,** which would let an AI employee act alone, is only proposed.
- **ADR-0088:** anything sent to a person outside the app needs somebody's confirmation at that moment, and sending with nobody there needs a ruling of its own. The owner's words above are that ruling for the person booked on the trip, not for customers; it still has to be written down.
- **Who stands as the approver** is part of that change. Advice: the person who switched the mode on, by a standing permission that has limits, an end date and can be withdrawn; the history says that the AI decided, and never that a person read the change.

The change is for these dispatch steps only.

## 8. Worked figures (they become the tests)

| Case | Figures | Answer |
|---|---|---|
| Pulling limit | truck may pull 14,000 lb; trailer 4,000 empty, carries 12,000 | 10,000 lb on the trailer |
| Two decks | truck's deck 8,000, trailer 10,000; loads 7,000 and 9,000 | allowed, one on each |
| Two decks, one machine | the same decks; one load of 12,000 | refused: neither deck holds it |
| All together | truck 10,000, its load 5,000, trailer 4,000, its load 10,000; limit 26,000 | 29,000: refused |
| Load after each stop | limit 10,000, on board 9,000; bring 6,000, collect 7,000, bring 3,000 | 9,000, 3,000, 10,000, 7,000: allowed |
| Same work, collected first | 9,000 + 7,000 | 16,000: refused, at that stop |
| Finish by 10:00 | 30 minutes' drive, 45 minutes there | leave by 08:45; at 09:00 it ends 10:15: refused |
| Back to load | limit 10,000; three deliveries of 6,000 | 18,000 cannot leave at once; three rounds, back to load twice |
| Leave late | window opens 09:00, 30 minutes' drive | leave 08:30, no waiting; at 07:00 it would be 90 minutes |
| Two dispatchers | limit 10,000, on board 4,000; each adds 5,000 | the first is written; the second would be 14,000: refused |
| Moving a machine | 15 minutes, against 40 or 5 more minutes of driving | move it; then drive round |
| One loading place | opens 06:30, 30 minutes each, three trucks | ready 07:00, 07:30, 08:00; the third cannot leave at 07:00 |
| No weight on the unit | empty | not planned, "weight not known" |
| Same change, three modes | a stop moves 10 minutes; small changes up to 15 let through | by hand: nothing until a person does it; assisted: done and shown; run by the AI: done and shown |
| A person stepped in | a person keeps stop 4 on vehicle 2; vehicle 1 would save 30 minutes | the AI leaves it |
| AI and a limit | the only free vehicle would be 500 over | not placed, dispatch is told; never used |
| Another customer's place | distance set to 1 mile; stop A skipped, vehicle 0.3 miles from A, B is next | B sees "not shown now" |
| Nobody records the return | planned end 17:00, margin 60 minutes | at 18:01 no position is accepted or shown |
| No answer | two tries allowed, both unanswered | dispatch is told; the plan in use stays |
| "Always send this first" | it opens at 10:00; its vehicle could do two others before | first of that vehicle's day, and the plan says what it costs; on the day it does not fit, the plan names it |
| "This may slip, not that" | one place left at 09:00, two pieces of work | the second at 09:00; the first later, with how much |
| Pause and AI together | the pause is written first | the AI's change is refused, nothing written |
| Made-up type | inspectors who visit wells, no load at all | the same blocks, no word of a vehicle |

The last one is the proof under Rule Zero.

## 9. Slices, by capability

1. **Check a route.** Trip and stop, windows, back to load, estimated driving times, What fits, latest leaving. A person puts the stops in order with ordinary edits; the checker answers. The Leave condition.
2. **Fit in one, and use it.** The best few places for one new piece of work with the reason, and the new writer: one yes for one vehicle, with its bookings. Loading places.
3. **Plan a day.** Search over all vehicles, preferences, "keep this vehicle and time". First size: 20 vehicles and 100 stops; more is refused in words.
4. **The day itself.** New estimates after each finished stop, loading list, planning the rest again after a breakdown.
5. **Live location for dispatch.**
6. **The customer's own page:** the live customer link, then the map on it with the vehicle while theirs is the next stop. A security review of its own.
7. **Real driving times** from a map service (question 1).
8. **Company code,** when the process without logins exists.
9. **Long distance:** driving hours over several days, height and weight on the road, changing trailers.
10. **Assisted.** Needs slice 4, the kept proposal, and AI work with nobody present. It only prepares; a person says yes.
11. **Run by the AI,** and small changes let through. Needs slice 10, the written rules of section 7 changed, and a security read of its own.
12. **Texts and calls to the driver,** through an outside service (question 5). Messages in the app come earlier: from dispatch in slice 4, from the AI in 10 and 11.
13. **Changing the plan by talking.** Needs only slice 3 and may come right after it: a person is there and says yes. The engine takes the wishes already (ROUTES-2D).

By hand is there from the start: order and check in slice 1, bookings in 2, Plan in 3. Slices 5 to 9 do not wait for each other, except that the vehicle on the customer's map (6) needs 5. 10 may come before them.

Maps come with the slice that has something to show: the trip and a proposal in 2 and 3, driver and yard in 4, movement in 5, the customer in 6, roads in 7.

Each slice ends with a proof on two trades and one made-up record type. Slices 2 and 3 get a full review: they make bookings.

## 10. Not part of this, each a general block of its own

- **Own hours for each person, breaks and night shifts.** Hours a day may already differ from one machine or person to the next; the clock times may not: one start and one end hold for the whole kind, inside one day. Slice 3 is usable without it, slice 9 is not.
- **"Mine" through another record.** A list can say "mine" only through a direct link to a worker; a stop hangs on a trip, and the trip on the person. Until then the person is also linked on the stop.
- **Billing by distance.** The billing engine knows a meter with an opening and a closing reading; Customize offers only agreed dates and possession as what is billed.
- **Messages to customers** by the AI, when something is on its way, and **signing on the driver's phone**.

## 11. What stays of ROUTES-1

Kept: the checker decides, whoever proposed; one yes for exactly what was read; whole pairs of collecting and bringing; load on the way back counts; counted steps instead of a clock; its first sizes; what is on board stays with its vehicle; its warning about Google's terms.
Changed: it made Truck, Driver, Shift, Job, Route and Stop fixed record types with a dispatch package of their own, which Rule Zero forbids, and it had only weight and deck places. Its paid Google search and Python solver are left out: one search of our own, and company code for wishes.

## 12. Questions for the owner

1. **Real driving times (slice 7): a paid service, or a map server of our own?** Advice: our own server, because it can plan for trucks and we may keep its results; Google's terms limit storing them. (The map that is shown stays Google's, as the owner chose.) Prices and terms were read in November and must be read again, also for one thing slice 1 needs: whether pins found by Google may feed our own estimate. If not, slice 1 uses only pins a person has set. Nothing else before slice 7 waits for the answer.
2. **May a company follow where its people are during the day?** ANSWERED, 27 December 2026: yes, it has to be a part of this, for dispatch and also for the customer whose stop is next (section 4). The limits written there (a start and a latest end, only the last position, seen by the person, hidden near other customers) are our advice. Whether staff have to be told or asked differs by country: each company answers for that, and the page that switches it on says so.
3. **May a plan ever be used without a person's yes?** ANSWERED, 27 December 2026: yes, by the AI, for the whole day, within the hard limits, and people can step in, where the company has chosen that mode. By hand and assisted stay as full choices (section 7).
4. **A tracker in the vehicle or an app of our own (slice 5)?** Not needed to begin. Advice: start with the driver's page, look at the gaps, then decide. Either one is an outside service or new software.
5. **Which service for texts and calls to the driver (slice 12)?** Open. It is an outside service with its own account and a price for each text and minute, so it needs the owner's yes, and a spending limit for each company. Nothing before slice 12 waits for it. Rules for automated calls and texts differ by country and have to be read first.

## 13. Not verified

- Speed of the search at 20 vehicles and 100 stops, and of a yes that locks one vehicle, edits many stops and makes several bookings.
- Whether the map and the timeline can draw rows of `engine-sources.ts` as they are, or have to be widened.
- "Use these dates" writes 50 records at most in one press. One yes for each vehicle stays under that for a trip of up to 49 stops; more is refused in words.

## 14. The design reads

**First.** One independent reader, 27 December 2026, code on main 8cbfe2c74a: **REVISE**, nine blocking points and eleven small ones. All are taken; the corrected text has not been read again. What changed most: the trip and the stop; times of day and the writer with bookings are named as missing; the check under a lock at the yes; back to load and latest leaving; each deck by itself; no planning around what a person may not see; what is on board stays with its vehicle; one engine instead of three; "use it" moved to slice 2.

**Second,** 28 December 2026, the same code, only the parts written after the first: maps, live location, other uses, the three modes, the AI's day, the later slices. **REVISE**, twelve blocking points and eight small ones. The main claims were checked against the code and held. All are taken, one in other words: ADR-0036 leaves phone features to a decision of their own, it does not forbid them. The corrected text has not been read again. What changed most: the live customer link, the kept proposal and AI work with nobody present are named as missing; live location always ends, is kept outside history and is hidden near every other customer; a person's pause wins over the AI; the customer's page became a slice of its own, assisted and run by the AI became two.

Written after both reads, and not read by anybody else: reaching the driver (section 7), slice 12 and question 5.
