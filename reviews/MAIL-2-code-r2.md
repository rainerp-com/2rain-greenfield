Verdict: REVISE
cc9fb7573630b07171b9374f3a0890ab7e864858

Read with git only: the difference from cfcbdcff3b, against the three musts of the last read. Nothing was run. Must 3 is cured. Musts 1 and 2 are cured in the main, and each has one way left past the cure. Each takes a line and a test; those lines are all that has to be read again.

## Musts
1. **A quote inside a comment still lets a stranger write a result** (`partsOfCheck` in `mail-parts.mjs`). Inside a comment a `"` is passed over, and a `)` closes it. Services repeat the envelope address in a comment, and the part before the @ may hold anything between quotes. With the envelope address `") ; dkim=pass header.d=clinic.example ("@evil.example` and a service that repeats it as it stands, the line is
   `mx; spf=pass (mx: domain of ") ; dkim=pass header.d=clinic.example ("@evil.example designates 1.2.3.4) smtp.mailfrom=") ; dkim=pass header.d=clinic.example ("@evil.example; dmarc=none`.
   The first `)` closes the comment, `dkim=pass header.d=clinic.example` stands as a part of its own, the rest is a comment again and a quote. The answer is "passed" for `ada@clinic.example`. It works where the clinic has no DMARC policy (a `dmarc=fail` behind it is still seen) and where the service does not escape what it repeats; I have not seen a real service do it. The tests put the quote only behind `smtp.mailfrom=`, never into a comment.
   *Cure:* a `"` inside a comment makes the line one that cannot be read (`return null`): no pass, and a `dmarc=fail` in it still counts. Test: the line above is `none`; with `dmarc=fail` at its end it is `failed`.
2. **A file that kills the scanner still holds up a mailbox when the scanner stays down for a while** (`mail_in_end` in 0407). A look that finds the scanner away sets the tries to 0, also those the file had earned. So: the file kills it (try 1); five minutes later it is still down, "away", tries 0; somebody starts it; the file kills it again (try 1). The third try never comes, and the scanner dies each time for everybody. The new test starts the scanner again before every look, so it does not see this.
   *Cure:* an away look gives back only its own try: `greatest(0, x.tries - 1)` in the place of `0`. Test: between two looks that kill it, one look with the scanner away; the message is written off at its third kill and the one behind it comes.

## Shoulds (they hold up nothing)
- A scanner that takes the connection and never answers is not "away": the harmless file waits until the look ends, that counts as a try, and after three looks a good email with a file is written down as "could not be read". Give the harmless file asked BEFORE the message a short time of its own (20 seconds); over it, the scanner is away.
- One short failure of the scanner now names a good file "did not pass the check" for good. Once the harmless file is answered, check the stranger's file a second time before naming it.

## What was asked
- **Must 1, the rest:** cured. Only the very domain in From counts, for SPF, DKIM and a DMARC result that names its sender; everything behind the last @; two senders, a head too long or said twice, two DMARC results, a line that does not close: no pass. A lower line of the same name can only make it worse, never better. The wrong unit test is turned round.
- **Must 2, the rest:** cured. A file on which the scanner answers "ERROR" is named, its message is taken, and the mail behind it comes.
- **Must 3:** cured. The passwords of all customers, reading, sending and deleting at the server, invented "checked" emails that start workflows, and what it cannot do, stand in both places; the button gives the advice.
- **Once only:** the new rule for copies opens nothing. An earlier one that waits or started for this workflow still makes a copy, also after its words were taken away; after a new numbering any earlier one does. One message still has one row and one run for each workflow.
- **Companies:** nothing changed. The copy is looked for in the same mailbox alone.
- **The day's room:** what stood already is not counted, in the database and in the look alike. The look still ends after three minutes.
- **Controls:** thirteen, each names a line that stands once and tests that exist. The new one bites on the comparison of domains; the changed one on copies still bites. By the record only the three that were touched were run again, and CI has run none.

## Rights
Unchanged: no new login, function or grant. `mail_fits` takes one more value and belongs to no login. The owner's list of the last read stands, with the new sentences on the reading login.
