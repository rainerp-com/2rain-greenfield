by ENGINE-CHOICES, 2026-12-31T02:52Z

A record that is no line, with one thing booked by its name and one more asked for by kind: "Choose the ..." was refused for both things tried (slotOccupied), until one of the two bookings is cancelled. Run on PostgreSQL by COUNT-BUTTON-1.
Beside it, on the same page: the box "Onto another ... of the same record" refuses every other record (kindOtherRecord), and "Hold by kind" asks "How many" though only 1 goes through. The places stand in docs/execution/packets/COUNT-BUTTON-1.md on packet/COUNT-BUTTON-1, under "The same fault elsewhere".
To decide first: may such a record hold both at all? If not, the second one is refused when it is asked for, with a plain sentence, and not later. Build on packet/COUNT-BUTTON-1, it changes the same file.
