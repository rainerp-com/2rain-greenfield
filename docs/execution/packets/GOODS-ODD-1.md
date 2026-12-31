# GOODS-ODD-1: goods used that the list does not have, another cost for one work, refused goods

Status: BUILDING
CI tier: pull request
Branch `packet/GOODS-ODD-1` from `packet/BATCH-296` b20d36da9c. Critical: stock, money, rights, one migration (0447, provisional).

## Before code
**RULE ZERO.** Which blocks make this, and can a company build the same without us? (1) and (2): one more source of the shared catalogue, "Goods used on a record", shown by the general list, report or part, one figure of any record that takes stock, and three entries of the step catalogue. A company puts the buttons and the list where it wants them. (3): fields, two formulas and a rule on the lines of any arrival, all of them ordinary design; the only new thing is that a formula may fill what the stock engine reads. No code names a type or a trade.

**(1) More than the list says.** The button stands on a record whose lines take stock. What is there goes on the ordinary slip and is confirmed as always. The rest is one row in a table of its own: line, item, how many, estimated cost of one, reason, who. No movement, no entry. The ordinary Take leaves out what is noted. Settled: "received after all" or "the count was wrong" prepares an ordinary slip once the goods are on the list, and the estimate ends in the posting of that slip, read from the movement; or "it was not used". Its own right, in no role.

**(2) Another cost for this work.** A row beside the movement of a slip: what one counts on this record, with a reason. Movement, stock value and entry are not touched. Right: seeing stock costs, and a second new right to change them on a record.

**(3) Refused goods.** On the lines of an arrival: arrived, refused, who bears them, price. Quantity = arrived less refused. Cost of one = price, or price x arrived / good, rounded up at 18 places: the line then rounds to exactly the cent of price x arrived.

**New:** migration (two tables, their functions, two rights, closed parts), one source, one figure, three buttons, two ticks, one ready form. **Not built:** a bill to a customer for goods that are not on the list, refused goods beside a line that is bought in another unit, a report of refusals.
