Verdict: REVISE
4ec79337ca100f1e615c7ffcd423c2feedf41d9e

Design read of `docs/execution/packets/CODE-ROOM-1.md`, by git reads and the Linux manual pages only; nothing was run. PP = packages/postgres-provider/src. Points marked "kernel" rest on how Linux is documented and known to work, not on a trial here: the test named with each must show it.

**The direction is right:** one process for each run, no login, never reused, refusal when the room is not there. The seven points below have small cures. Put them in the packet and go on building; no second design read. The code review checks them by the named tests.

## Must be cured

1. **The check gives back a program, from the same room in which the company's code has just run.** "A check compiles, so it gets our source", in one room with the examples. The answer holds `executable`, and that is what is stored and later run (PP/logic-block-verification.ts `verifyLogicBlockInSandbox`, `withCompiledLogicBlock`; workflows: PP/workflow-draft-worker.ts, PP/workflow-bundle.ts `verifyWorkflowBundle`). Approval compares the stored program with a second check (`changedLogicBlockIssues`: "so the code the reviewer read is the code that runs"), but that is again a room where the same code ran.
   - Case: by the design's own attacker, a body that has taken over its room answers with another program, the same one both times. The approver reads A; B sets the prices. No wall is broken, and still the approval means nothing. For workflows "passed", the journals and the coverage are also only what that room says.
   - Cure: `check` becomes `compile`: a room that compiles and runs nothing of the company. Every example then goes through the ordinary `run`, every replay through `step`, with that program, and the CALLER works out verdict, journal and coverage. Price: one room for each run of an example, about what a thread costs today by the design's own table. 512 MB and 60 s are then for the compiler alone.
   - Test: a replaced run room that claims "passed" and sends a program: the stored program is the compiler's.

2. **"Kernel limit on memory" does not hold for a room, so one run can still take the server down** (kernel). 300 MB of data is a limit for ONE process, and it does not count shared memory.
   - Case: with 24 processes allowed, one room may hold about 7 GB; shared memory is not limited at all. The server runs out and the kernel may stop PostgreSQL or the ERP, which is the row "the ERP dies" that the table says is gone.
   - Cure: a limit on the whole service, set by the server: `MemoryMax`, `MemorySwapMax=0`, `TasksMax` in the unit file. The keeper reads its own group's limits at start and does not listen without them. Each room marks itself first to be stopped (`oom_score_adj` 1000, before `/proc` goes). Keep the limit for each process as the first stop. A limit for each room (`Delegate=yes`) is better and may come later: until then one room can end the other rooms of that moment, and that belongs under "Left, and said". Price: some lines in a unit file, one check at start.
   - Test: a program that takes shared memory, and one that takes memory in many processes: the room ends, the keeper answers the next question, a process outside the group lives on.

3. **"The keeper kills the room, all its processes with it" needs a way that the room cannot undo** (kernel). The keeper's child is `unshare`; the room is its child. If the room's end hangs on `--kill-child`, that is a setting of the room's own first process, which a program that holds the process can clear.
   - Case: the time is over, the keeper stops `unshare` and gives the place away, the room runs on. CPU seconds do not end it: they count for each process and a new process starts at zero. After some such runs the server is slow for everybody and the keeper counts zero running.
   - Cure: the keeper learns the process number of the room's first process on the server, stops THAT one, and frees the place only when it has seen it gone. When the keeper itself dies, the unit stops the whole group (`KillMode=control-group`), and a starting keeper refuses, or ends them first, while old rooms live. A caller that goes away ends its room too.
   - Tests: a program that clears its own end signal, forks and goes on; the keeper killed hard during a run: nothing of the account is left.

4. **"No further namespaces" has no mechanism in the design, and `no_new_privs` with dropped rights is not one** (kernel). A process without any right may still make a new user namespace and gets full rights inside it.
   - Why it matters: this is the way to the large part of the kernel that is closed to ordinary programs, and the kernel is the one thing the design leaves open, without a system-call filter.
   - Cure: write the order into the packet: namespaces; build the root from single files (Node, its libraries, the engine, one isolate file) on a small file system; swap the root and drop the old one; inside the new user namespace set `user.max_user_namespaces` to 0, while the server's `/proc` can still be reached; all read-only, no `/proc`; limits; empty the bounding set, then the other sets; `no_new_privs`; only then Node, with nothing inherited but its pipes. Price: one line in the start script.
   - Test: from the finished room a new user, mount and network namespace, a mount and a remount are each refused; also part of the proof at start.

5. **An outage would be remembered as the program's own fault, and for good.** The design says "A release: not admitted, tried again". The code does something else.
   - Release: `releaseLogicBlockIssues` turns EVERY refusal, "not started" too, into "did not pass its own examples". The staff worker records `CUSTOMIZE_LOGIC_BLOCK_EXAMPLE_FAILED` as `NOT_REPRODUCIBLE` (PP/customization-service.ts `staffReviewRefusalFor`), which is final. Case: the room restarts for ten seconds while the worker checks: the owner's change is refused though nothing is wrong with it.
   - Workflow: `verifyWorkflowDefinitions` (PP/workflow-admission.ts) lets a workflow that passed before REST when the error is not a `SandboxFailure`. Case: the room is away during a publish: the release goes live without the company's workflow. `verifyRetainedWorkflow` also turns every error into `WORKFLOW_FIXTURE_FAILED`.
   - Live step: a cut must be neither `WorkflowGuestError` nor `WorkflowWatchdogExpired`, or the run is quarantined for ever (PP/workflow-execution.ts `#replay`). Waiting for a place may not count in the step's 500 ms.
   - Cure: one error, "the room is not there" (no socket, busy, other version, keeper gone), apart from "the program ended its room", which stays the program's fault. It passes through all four places unchanged, counts as `SandboxFailure` where that is asked, and joins `staffReviewWaits`, so that no attempt is spent.
   - Test: one for each of the four, with the room away and then back: the change goes live, the workflow is live, the run ends once.

6. **The keeper's places undo the rule that a save comes first.** Today queries and drawings leave four of twelve places free ("A save's calculation and a press come first", `spare: 4`, PP/company-query-run.ts, PP/drawing-run.ts). The keeper has eight, for the ERP and the worker together, and gives turns between companies only.
   - Case: four companies each open a page with a query and a drawing: eight rooms, up to 4 s each. A fifth company saves an order: its calculation waits in the keeper, holding its row lock and connection. Every calculation needs two rooms one after the other, so it can wait twice.
   - Cure: the question says which of three it is: save or press, page, background (step, check). Pages and background never take the last two places, nor a company's last one; within a turn a save goes first. Time in the keeper's queue counts in the caller's wait of today (5 s in all, not 5 s more). Price: one word in the question, a few lines in the queue.
   - Test: eight long page runs, then a save of another company and one of the same: both within the budget. Measure a save with three calculations (six rooms) and fifty saves in a row, not one run.

7. **The design does not say how the walls are proven in our CI.** All jobs run on `ubuntu-24.04`, where an ordinary program may make a user namespace but gets no rights in it. The likely ends are a test that skips itself, or a switch that turns the protection off for the whole machine: then CI proves a server that the owner does not have.
   - Cure: ship the AppArmor profile as a file. The CI job loads that same file and starts the keeper under it, as a server does. In that job a missing wall is RED; elsewhere (a laptop, a cloud sandbox) the test says in words which wall is missing, and a green list never counts it as proven. One test without the profile: the keeper names the wall and does not listen. Price: one step in one job.
   - The list of tests: a program for each row of the table, run as a program that already holds the process (plain Node in the room, not inside QuickJS, which would stop it before it reaches the wall): environment, files, write, `/proc`, handles, network, DNS, both kinds of Unix socket, signals and `ptrace` to a process outside, memory, forking, time, no answer, half an answer, two answers, an answer that is too big, an answer after the end. And for each wall once: the keeper started without it does not listen.

## The owner's list is not complete
It does come down to ONE account and no package, as allowed. Missing, in plain words:
- The group: the ERP's and the staff worker's accounts must be able to WRITE to the socket (0660), so `erp-room`, the ERP and the worker share a group that owns the folder. Give the commands.
- The unit file with the limits of point 2 is a step, not an extra in the guide. It can also carry the profile for this service alone. A profile on the path of `node` or `unshare` would open it for every account on the server, against what step 3 promises.
- "On every Linux server" is too much: inside a standard container, and where the server has switched unprivileged namespaces off, it does not start either. The refusal is right; the list must name these two beside Ubuntu.
- A named owner and deputy for engine faults: ADR-0073 A6 and `docs/operations/engine-patch-policy.md` make that a hard gate before the first real workflow; both lines are empty.
- What stays open must stand in the owner's part: a fault in Linux itself, and that there is no filter on system calls. Leaving it out is acceptable once point 4 holds. A filter in the unit file also covers the rooms, but must leave open what the keeper needs to build a room, so it closes only the rarely used calls. Say that.

## Take along (each with its test)
- **Nobody said where code runs:** today `runCompanyCode` simply runs. "Not said" must refuse, not mean `here`. The forked draft workers are processes of their own that have said nothing. Test: each `staff` mode without `CODE_ROOM_SOCKET` refuses a calculation, "Run examples" and a step; an architecture test that only the place file and the room's own file start an isolate.
- **The answer's shape:** `run.output` is trusted to be text (`JSON.parse(...) as LogicBlockRun`; a list in its place throws inside an event handler). The client checks the closed kind, that the output is text, and its length. After that `logicBlockValuesProblem`, `checkedRows` and `pictureProblem` are as strict as today. Same for a step's `sites`, `cursor` and `request`. Test: ten malformed answers, each a refusal in words.
- **Crash files:** a limit of 0 does not stop a server that hands crashes to a program (core(5)); a crashed room would leave a company's values on disk. Set the limit to 1 byte, which the kernel treats as "none" for such programs. Test: a room that crashes leaves no crash report.
- **The room's error output:** neither the keeper's log nor its terminal; thrown away, or cut at 1 KB. Test: a room that writes 100 MB there.
- **Never Node's own message channel with a room:** the keeper would unpack hostile objects. Pipes and a length only. Test: architecture test on the keeper's file.
- **Old kernels:** before 5.14 the limit of 24 is counted over all rooms and the keeper together, so one room starts and twelve do not. The proof at start fills all places at once, or refuses older kernels.
- **Rooms that fail while being made ready:** wait longer after each failure, or a broken engine file starts processes without end. Test: a missing engine file.
- **The figure for the chosen way** ("made ready before") is still to be measured, and with all walls on. If a save's waiting is worse than today, say so before slice 4.
- **Python analysis** (`analysis/`, ADR-0091) also runs code, in a container of its own, today only a fixed trial. One sentence under "Found", so that nobody thinks this room covers it.
- **ADR-0073 A6 and ADR-0096 point 10** get the owner's yes with its date: the brief asks it, the order of building does not name it.

## Too much, or simpler
- The keeper need not read the answer's JSON: it passes on at most so many bytes and the caller reads them. Less code where every company's values pass. Price: none.
- Rooms made ready are worth keeping only if the measurement shows it. Without them: about 130 ms for each run, two for each calculation, 270 MB less at rest. They are safe as designed: a ready room has seen no company, and nothing that has seen one is used again.
- Everything else earns its place. A container for each run would need more software and is slower to start.

## What is right
- Complete for company code: calculations, rules, queries and drawings all pass `runCompanyCode`; steps, drafts and replays pass `runWorkflowIsolate`; the two compilers of company code run only in the two draft workers. "The compile of a design is data" is true: `sandbox-worker.ts` applies changes and checks shapes and runs no body. The PDF worker uses the same engine but only our own code, with the company's text as data. No regular expression that I found is written by a company.
- The program gets only values. No question to the database, no host call; a query's rows are read before, and a record that was not handed in is refused after.
- A fresh room for each run, one connection for each question, the company known only by a mark.
- Once-only stays the journal's: a cut step has done nothing. A press without its rule says "press again" and never goes on without it (`askRules`).
- A release is checked once, not at every start, so a room that is away does not close a company's pages.
- `companyCodeHere` stays off, and the signed-in ERP already refuses the local demo identity.

## Not read, not checked
The unmeasured figures; reports and saved views turned into SQL (only searched for run or compiled code); the spreadsheet and file readers; the body of ADR-0096 beyond its decision; the browser's side of drawings; whether Node 22.22 starts with every wall on. No kernel claim was tried.
