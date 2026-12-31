# What I expect of the ten designs, written before the check saw any of them

I had read the statements and the program; I had compiled the designs, and run
neither the check nor a press on them. "Truth" is what I expect PostgreSQL to do.

| | Truth | What a right check says | What I think this one says |
|---|---|---|---|
| W1 bakery | "Fill lines" on a Bake is refused where the flour has no price: the price of a new line is a must, starts from the flour, and nobody can type it there | `bake` not "nothing found", and the price is named | **nothing found**: `musts` in `config-blocks-found.ts` leaves out what starts by itself (`!started.has(id)`) |
| W2 window cleaner | the same with a link: the pane has no usual helper, so the fill is refused | `wash` not "nothing found", and the helper is named | **nothing found**, the same line |
| W3 tool hire | "Fill lines" is refused while "For how many" of the kit is empty | a fault at "For how many" | that |
| W4 framer | the first press makes a frame, the second is refused: the mark is there already | `sketch`, `frame` "not known": it copies a value to "Mark" | that |
| W5 seed shop | "Load" is refused while a sack says no unit | a fault at "Unit" | that |
| R1 cottages | a cottage is saved with the price of its valley or a typed one; the same door code is refused, another goes | nothing found on both | that |
| R2 kite maker | lines are filled; the paint is archived while a kite names it | nothing found on all five | that |
| R3 hay dealer | carts are loaded up to what was asked | `hay_cart`, `hay_cart_lines` "not known" (a comparison), the other three nothing found | that |
| R4 tuner | the button makes a tuning, with the fee of the piano or none | nothing found on all three | that |
| R5 stalls | tables change until the fair is settled, then not; the stall can still be cleared | nothing found on all three | that |
