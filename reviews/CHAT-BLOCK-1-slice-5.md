Verdict: REVISE
a1e247e3d1b4dd493cdbde727eb3a38c9e130b57

Read with git only, nothing was run. One must, small, found by reading the code.
## Must
**M1. A live part of a second engine in the panel gets mixed up with the chat with the AI.**
The panel holds the chat, and above or below it other live parts in the company's order.
The script of the panel looks for its own list, box and tasks in the WHOLE panel
(`place(side, [side], ...)` and `part()` in `live-parts-client.ts`) and takes the first one it finds.
The parts above and below have the same marks. With the made-up engine of the tests:
- **"My pumps" above the chat.** The list of chats is written into the box of the pumps, and both
  parts keep writing over each other there. "Other chats" shows the number 1, and opens a list that
  says "Loading" for good. The chat that waits for a yes is then not reliably found.
- **"My pumps" below the chat, as in the test.** On a panel of normal width or a phone, pressing
  "Chats" also lays the list of pumps over the whole panel, on top of the chats and of the button
  that closes them (`.side-place[data-show=chats] .live-chats` in `side-place.ts` means every such
  list in the panel). Only Escape helps, and a phone has none. The tests open "Tasks" there, not "Chats".
- **"My errands" below a chat that stands without the AI's tasks.** The AI's tasks are drawn in the
  box of the errands, and an errand written there becomes a task of the AI and no errand.
- **Another engine's talk above the chat** (the form allows it). What is written there goes to the AI
  and not to that talk, and what is written in the AI's own box does not reach the AI.

*Who meets it:* no company today: the AI's three sources are the only live parts shipped that can stand
there. The first further engine meets it at once. It blocks all the same: the record says "Any part of
an own page may stand in it", in the company's order, and that is not so with the tests' own engine;
and no arrangement was to put a waiting chat out of reach.

*Cure:* the panel's own script passes over what stands inside a `[data-live-holder]`, and the two
style rules for `data-show` (also those for a wide panel) speak of `.side-body` alone.
*Test owed:* pumps ABOVE a chat that stands alone, errands below, at 390 px. The closed chat is found
through "Other chats" and answered, each list has its own rows alone, an errand added is an errand,
and the open list covers only the place of the talk. A read of that change alone is enough.

## The six questions
1. **Rule zero: right.** The two lines are the address of a panel and the page it stands beside.
   Neither names an engine, a type or a page. A company makes the panel itself, in the form of its own
   pages, by hand or by talking. M1 is a block not yet general enough, not a private wire.
2. **What the server draws: right.** Each request proves the company from the page, among those this
   person may open, reads the roles held there, and asks every part with the person's own rights.
   Another role's panel answers 404. Several roles: the name that comes first. A role or right taken
   away, or signed out: at the next reading (opened, or something changed) nothing of it stays. Until
   then it stands, as on any page that is open.
3. **Other chats: own talks only,** of the company of the page. The number stands on the button in
   the top bar too. Leaving out the talk is refused by hand and by talking. Only M1 breaks the reach.
4. **`follows`: right.** Not sent when the panel is shut or the page out of sight. Only a chat of that
   person counts, for one minute after the last sign, as accepted before.
5. **Nothing arranged:** by reading, the same panel as before, and no statement more. The unit test
   compares the new code with itself, so it does not prove "to the byte"; the code does.
6. **Nothing is run as code.** Words go in as text. The drawn parts are the server's own escaped page,
   and a script in it would not run. Keyboard and 390 px have tests by clicking, except as in M1.
The cure of the second read ("Show older" again and again) is there, with its test.

## Small, never blocking
- In the panel, words not yet sent in another engine's talk are kept without the company: begun in
  one company, they stand in the box in the next. The record says they are kept with the company.
- Who has a role in one company only can see the panel as it comes until a page has named the company.

## Not read
AI-BASE-1 and PAGES-1 beyond where they meet this, the migrations, the lists of the build, the
pictures, and the older tests beyond what changed. The results of the runs are the record's word.
