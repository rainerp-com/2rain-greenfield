# APPS-1 (first design): a company's own apps, and whole outside systems, connected to 2rain

Status: DRAFT, 28 December 2026. Not approved as a whole, not read by anybody else, nothing built. One point is decided: section 11, point 2.
Code read: `origin/packet/BATCH-284` b58b036c43.

Owner, 28 December 2026: "in sand box, would it be possible for people to create whole custom apps that fully integrate with out software, or connect with whole software, like imagine their it team or owner using ai to build this out, of course they would need to then click yes they accpet the risk of this but this way when our software is absloutly unable to get what they need they can just make it there and connect seamlessly". Then: "if not can you make it possil[e]".

**The idea in one line.** A company's app may be anything, written by anybody or any AI, because it never touches our insides: it comes through one door, with a name of its own, rights the company ticked, and a switch to turn it off.

**Rule Zero.** One general door for every app and every record type, those a company makes too. The door is described from the company's own design, so nothing of ours names an app, a page or a trade. Blocks come first: the assistant offers an app only where no block, query, workflow or drawing does it. What we ship is not made this way.

## 1. What is there

| Needed | Today |
|---|---|
| Company code that looks up, prepares and draws | Built (batches 283 and 284), local demo only. A drawing has no buttons and no scripts |
| One checked way to every record and every act | The two gateways: rights, companies, rules, once only, history. They already know the channel `API` and the actor kind `SERVICE` |
| Something outside that may call them | Nothing: no app account, no key, no address |
| A description of the company's own records and acts | Made for workflows from each release (`workflow-sdk.ts`), not given out |
| Telling others when something changed | Tables of INT-1a (`webhook_subscriptions`); nothing uses them |
| Reading from devices | READINGS-1, designed |

The plan has this as N7, "add extension mechanisms last and keep them narrow". Doing it sooner is the owner's choice.

## 2. Three ways to use the one door

1. **An outside system** (a web shop, an old program, a robot): it runs elsewhere and works in the background under its own account.
2. **Their own app, run at their place**: their people sign in with their 2rain account; the app can do at most what THAT person may.
3. **Their own app inside 2rain**: the same app shown on a page of ours, in a closed frame. Later also run by us, so that a small company needs no server.

## 3. What an app may do: three steps, ticked for each kind of record and each act

| Step | Means | For |
|---|---|---|
| **Read** | the lists, fields and companies that were ticked | anything a role may be given |
| **Ask** | puts a prepared act in a list; a person reads the figures in 2rain and says yes | everything else, also money, stock, bookings, sending |
| **Do** | acts at once, written down as "app Yard Planner, for Sam" | only acts that ask no yes of a person either: make a draft or a record, change an ordinary field |

An app never says yes for a person. The page where the yes is given is always ours, never drawn by the app: else an app could show 100.00 and book 1,000.00.

## 4. "I accept the risk": what it covers and what it cannot

The owner of the company signs it for one app and one version of its rights, after reading them in plain words: what it reads, what it does, who made it, where the data goes.

| They may accept, for their own company | Nobody can accept, for it is not theirs or cannot be undone |
|---|---|
| data they let it read leaves 2rain | another company's data, or our servers' speed |
| the app is wrong, slow, or its maker stops | more than the person using it may see or do |
| records it makes may be nonsense | money, stock, tax and bookings without our checks and a person's yes |
| they look after it, not we | history: what the app did is always written as the app's |

More rights later: a new yes. Fewer: at once. Off: one switch, and the next call is refused.

## 5. The door

- **An address and a process of its own**, as in READINGS-1, never the pages people use. No database access and no SQL for an app, ever; "whole software" is connected through records, acts and changes.
- **Every call** goes: key or sign-in, app switched on, limits, then the ordinary gateway with the app's ticks AND, where a person is there, that person's rights. Both must allow it. No second set of checks is written.
- **The same call twice does it once**: each change carries a key of the app's choosing.
- **Changed since you read it** is refused, as on our own pages.
- **Told of changes**: "a record of this type was made, changed, moved", signed, repeated until received; and "what changed since", for an app that was off. Each notice holds only what the app may read.
- **Limits** for each app and each company, taken from places of their own, so that a runaway app slows only itself.
- **A page for the company**: its apps, their rights, last use, calls that failed, off.

## 6. So that their IT person, or their AI, can build it

- **A kit made from the company's own design**: every record type, field, act and refusal in their words, as typed code and as a plain description an AI reads. It holds the ticked parts only, and never a record.
- **A practice copy** with made-up records, where an app may do anything and nothing counts.
- **Examples the app must pass** before it is switched on, run against the practice copy.
- **Data of its own**: as record types made in Customize (searched, reported, backed up like any other), or at the app's own place.

## 7. One code writer for all custom code

*Changed 28 December 2026 (AI-PLAN, 1a): one harness for everything, coding too. The trial picks one loop, ours or Pi's; a separate coding agent only if neither can do it.*

Owner, 28 December 2026: "maybe we also look to just incorporatign an open source coding agent"; "all code should go through something like codex, no?? even connecting with external devices and stuff or making custoemr logic"; "what ever open source we use must be able to support all ai models". Decision so far: one writer, open source, any AI model. Which one is not decided.

**What it is for.** Every piece of a company's own code: reading a device (READINGS-1), rules, calculations, queries, workflows, drawings, whole apps. One place to ask, one way to test, one history. The assistant still tries blocks first and passes on only what they cannot do.

**It writes and tests. It never runs the finished code, publishes or approves.** Finished code goes where it goes today: the locked sandbox, or the door of section 5, after the examples pass and a person says yes. So a mistake of the writer, or text in a file that misleads it, ends in a draft somebody reads.

**Two workshops, one writer:**

| For | It gets | It does not get |
|---|---|---|
| Small programs in our sandbox | the kit, a text editor in memory, "check" and "run the examples" in our own sandbox | a command line, files, the internet |
| Whole apps | a container of its own, thrown away afterwards: files, a command line, the practice copy, a listed set of packages | real records, keys, our servers, another company, the open internet |

**The AI's key never enters the workshop**: calls to the model go through a relay of ours that adds the key, counts the cost and stops at the company's limit. The company picks its model from any provider, or one on its own machine. "Any model" means any can be chosen; how well it writes differs, so each gets our test tasks and its result is shown beside its name.

**The candidates** (each project's own repository, read 28 December 2026; none was tried):

| | Licence | Any AI model | Fit | Shut in by itself |
|---|---|---|---|---|
| **Pi** (`earendil-works/pi`) | MIT | yes: 30 or more providers, any OpenAI-compatible address, local ones | TypeScript in Node, as ours; used as a library, with our own tools in place of its own | no, and says so; meant to stand in a container |
| **OpenHands SDK** | MIT (not its `enterprise/` folder) | yes, through LiteLLM | Python: a second language to run | yes, containers built in; two serious ways round them were published on 13 November 2026 |
| **goose** | Apache-2.0 | yes, over 85 providers | Rust, a program beside ours | not checked; four serious holes published since July |
| **OpenCode** | MIT | yes | a server beside ours | no, and says so; four serious holes published this year, two of them commands run through its server without a sign-in or from a website |
| **Codex** | Apache-2.0 | **no**: its source takes one protocol only, OpenAI's Responses, and removed the common older one; other models only if they speak it or through a translator | good library | yes, commands are shut in on Linux |
| Cline, Aider | Apache-2.0 | yes by repute | made for an editor and a terminal; Aider's last change was in May | not checked |

App builders (bolt.diy, MIT) run apps on WebContainers, which asks a paid licence for commercial use.

**Pick to try first: Pi**, with OpenHands beside it. Pi because it takes any model, is written in what we use, and lets us hand it our own few tools, so that for small programs there is no command line to misuse. It has no walls of its own; the container is ours to build, which we would want with any of them. All of these change weekly: pin one version, and hide it behind one interface of ours, as `ModelAdapter` hides the models, so that it can be replaced.

**The trial**, before any decision: the same four tasks with three models of different makers: a fence reader, a price calculation, a workflow that asks for a yes, a small app on the practice copy. Counted: examples passed the first time, corrections, minutes, cost, and what it did with a file that tells it to send data out.

## 7a. Which AI for which job

Owner, 28 December 2026: "hwo about the ai agent in general, that will be running ai employees or perfoming normal tasks or customizing using blocks, what should that use, what about an ai agnet for doing complex cad work where sub agents arecreated and all that, what about making images, we need to make sure we use the best thing of each situation".

**The harness is worked out in [AGENTS-1](AGENTS-1.md), which goes before this section where they differ.** It corrects two things said here first: our own assistant has no helpers and forgets everything at a restart, so "keep it" holds for its rights and checks, not for long work.

**Shape.** One assistant to talk to. Behind it one set of rights, one record of what was done, one spending limit and one door to every AI maker. Per job only the engine differs, and the assistant passes the job on.

| Job | Engine | Why |
|---|---|---|
| Everyday work, and AI employees | **Our own**, `packages/operations-agent`, kept | Rights, a person's yes, checking afterwards and the spending limit are inside it. 10 of 10 tasks in our test of 18 November, about 0.08 USD each (one attempt per task) |
| Customizing with blocks | **The same one**, with its drafting tool | 38 of 40 requests handled correctly in our test of 21 November. It fills in our blocks; it writes no code |
| Custom code and apps | **A code writer** (section 7), Pi first | Files, a command line and tests are a different trade |
| CAD | **The same code writer in a CAD workshop**: Open CASCADE, build123d if slice 0 of MODELS-1 finds it worth it, pictures of the result, fixed checks | The way in b of MODELS-1. Frames and tube work stay with its piece list, which needs no code |
| Pictures | **No agent**: a tool that calls a picture model | One request, one picture, a person chooses |

**Every AI maker.** Our `ModelAdapter` has two adapters today, Anthropic and OpenAI. Advice: add the model library of Pi (`pi-ai`, MIT, about 30 makers and any compatible address) behind it as a third, and keep our loop. A general agent framework (Mastra, LangGraph, the Vercel AI SDK) would bring a second memory and a second place for approvals, outside our company walls. What we lack, long runs and helpers, is planned in AGENTS-1.

**What AI employees still need:** an account of their own, runs that survive a restart, a list of what waits for a person, an off switch. ADR-0095 designs this and was never accepted; the owner decides. Advice: keep the runs in our PostgreSQL, beside the workflows. Pi's own library for long runs calls itself experimental and has no PostgreSQL storage.

**Helpers (sub-agents).** Off by default. Studies say that with equal spending one agent mostly does as well as several (secondary reports, papers not read). They pay where the work really splits. For CAD: one lead owns the sizes and the assembly; a helper for each separate part, side by side; and a checker that did not draw it and gets checks the designer has not seen. Helpers have at most the rights of their lead and share its spending limit.

**What CAD can be trusted with.** In CADAgentBench (3 December 2026) the two best models still failed about one task in four, and designs that passed their own visible checks 98% of the time passed the final judge 70% of the time. None of the tests read covers assemblies, photos, or several agents against one. So: hidden checks by fixed code, a person approves every model, and no promise that a structure is strong enough; an engineer says that.

**Pictures** (Artificial Analysis, read 28 December 2026; the order changes weekly):

| For | Try first | Price each |
|---|---|---|
| Finest result | GPT Image 2.6 Sunburst (first for making) | about 0.21 USD |
| Everyday, many | Nano Banana 3, Google (fifth for making) | about 0.034 USD |
| Changing a photo | MAI-Image-2.7, Microsoft (first for changing, level with the next three) | about 0.035 USD |

Rules: marked as made by AI; never a drawing with sizes, a condition photo, a proof of delivery or a signature; the words and prices on a flyer are set by our PDF block, not painted. For a real product the background may change and the product's own pixels are put back, since no test read measures whether a product stays true. Terms on use and ownership were not read.

**Which model runs a job** is a setting per job with our advice filled in, never a name in the code. The advice comes from our own tests, repeated when a new model comes out. To begin: Claude Opus 5.6 for everyday work, customizing and code (our tests ran on its predecessor 5.5); a middle model (Sonnet) for simple customizing once a larger test confirms the six good results of AI-BUILD-1; the smallest only for sorting and reading, since Haiku 5.5 accepted a request the platform cannot do. OpenAI's drafts of that test were saved but never scored, so our tests do not yet compare makers. For CAD the tests disagree: Gemini 4 Argon and GPT-6.1 Sol led one, Claude Opus 5.5 the other, so slice 0 tries all three makers.

## 8. When 2rain or the company's design changes

The app names what it uses. A change in Customize that takes one of those away says so first: "Yard Planner uses Bay. It will stop." It never blocks the change; the app rests and says why. What we promise for all: a version of the door keeps working for a stated time after the next one.

## 9. Slices, by capability

1. **Read.** App account, ticks, key, the owner's signed yes, door, limits, off switch, the kit and the description. Critical.
2. **Do and Ask.** Once only, changed since, the list of what apps ask, the practice copy. Critical.
3. **Told of changes**, and what changed since.
4. **Signing in with 2rain** in their own app. Critical.
5. **Inside 2rain**: the app's page in a closed frame, a button or tab that opens it for this record.
6. **Run by us.** Needs the process without logins (ADR-0073 A6), and scripts in the browser, which two reads have advised against: they can carry off what the viewer sees. This is the part the "I accept" must name most plainly. Last.

**Beside them, the code writer** (section 7): the trial needs none of these slices. Its workshop for small programs can come first, since the sandbox and its examples exist; the workshop for whole apps needs the kit and the practice copy (slices 1 and 2).

After slices 1 to 3 any outside system can connect; after 5 it feels like one program. Local demo until sign-in item 1 and a store for keys stand. Each Critical slice gets a security read before its code.

## 10. Proof

On made-up types no code names: an app that plans yard bays, written by an AI from the kit alone. It reads units, makes a bay plan by itself, and asks for a hand-over that a person confirms. Company B sees nothing. A person without the right to prices gets none through the app. Off: the next call refused. The same change sent three times: one. 10,000 calls a minute: the company's pages stay as fast. A field the app uses is taken off: said first, the app rests.

## 11. For the owner

1. **Do this sooner than the plan says (last)?** Advice: yes for slices 1 to 3, straight after READINGS-1, whose door they share. They also carry Shopify and QuickBooks, which need the same things.
2. **DECIDED, 28 December 2026: yes.** Asked "May a company's own app make drafts and change ordinary fields by itself, once the company allows it?", the owner answered "Yes, allow it". It holds for apps that come through this door, for what the company ticked. Money, stock, bookings and sending still need a person's yes on our own page. Rules, queries, drawings and workflows in the sandbox keep their own limits. `AGENTS.md` (Rule Zero, sandbox code) and plan 10.4 get a line for this with slice 2, when it is built.
3. **Apps run by us (slice 6)?** Advice: decide after the first real company app.
4. **Run the trial of section 7?** Advice: yes. It installs two open source programs in a container and costs a little AI use; nothing of it goes into 2rain.
5. **The engines of section 7a?** Advice: yes: keep ours for everyday work and customizing, one code writer for code and CAD, a tool for pictures.
6. **AI employees (ADR-0095)?** Not decided since 10 December. Advice: decide it after the first automations run without a person.

## 12. Not verified

- What the sign-in for other people's apps needs of the identity service; ADR-0081 knows only our own pages.
- Whether the act list can say for each act "asks no yes" and "may be asked" without gaps. The workflow list of batch 284 (move, field, make a record) is the start.
- Cost of the door under load.
- How well any of the code writers does our tasks; what they send home by default; the licences of what they in turn use.
