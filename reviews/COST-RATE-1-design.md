Verdict: REVISE
21ca9659607fdd05d0b1a24b5e4655af69eacad8

Read: the design, the brief, 0220, 0406, the price list's rule, the rate list on the page. Git only, nothing run. All names and amounts are invented. Four musts, each a small change; the plan itself is right.

## Musts

**M1. A raise quietly changes which of two equal rates wins.** The design refuses two equally close rates only when they start on the same day. Else the later day wins, and its message even advises "start one of them on another day".
Kiln: Large is 40.00 from 1 May, Grade: A is 25.00 from 1 June. An hour that is both costs 25.00 in June. On 1 July Large is raised to 41.00: that hour now costs 41.00, and nobody chose it. A price list can go by the later day because a person first gives each list its rank; rates have no rank. The brief says: equally close is refused and named.
*Cure:* the day decides only between rates with the same condition. Another condition that says as much, for the same person or for none, and can be true of the same hour, is refused whatever its day, unless a rate that says more has begun by the later of the two days. Take the advice about another day out of the message. Old rates go on counting as they do; the next raise of one asks for the closer rate first. Test: the raise above.

**M2. The kept rate must reach the job's figure too, with its currency, and must not be told.** §3 speaks of the next press. `labour_cost_for_record` prices the part of an hour that is not in the books yet at today's rate.
105.00 on a job for two pieces, one finished: goods took 52.50. Large is then corrected from 40.00 to 45.00. The next finish takes 52.50 by the kept rate; the job's page says 1 h at 45.00 and half an hour at 25.00, 57.50. The same hours, two amounts.
*Cure:* one function answers both: the kept rate if the hour has one, else the closest. (Where a person's own rate is closer the job may differ, see S1.) Keep amount and currency: a rate corrected to another currency would otherwise drop hours that are in goods. Keep the rates out of what people are shown: `cost_told` removes only `entries` from `hours`, so rates put beside them would go to everybody who may see stock cost. Test all three.

**M3. "The hours are named as missing" is not true.** When a field is gone, or a value no longer fits, the hour falls to the next closest rate. With 40.00 for Kiln: Large and 25.00 for everybody, two hours go from 80.00 to 50.00 and nothing is said. They are missing only when no other rate fits.
*Cure:* correct the sentence, and let Customize say before the field is taken off that rates name it and that hours not yet in the books then go to the next closest rate, or are missing. Test with a rate for everybody beside it.

**M4. Who reads rates sees values of a record they may not open.** Only the person who adds a rate is asked for the right to the linked type. Today the list shows a linked record as "not shown to you" to such a reader, because its name is looked up under their rights. A plain value has no such look-up: "Customer: Discount 12.00" stands in `matches`, and the job's rate tells that it is this customer's. The refusal can do the same: a person who adds a rate for a kiln is told of an equal one for a customer.
*Cure:* `labour_rates_for_record` leaves out each value one link away that its reader has no right to read, on the server, not on the page; the refusal names the other rate by its day and "something not shown to you". Test: a person with the rate right and without the right to that type, list and refusal.

## Shoulds
- **S1.** A person's own rate counts on the job and never in goods: Anna's hour is 47.00 on the job and 40.00 in the goods. That is on purpose since 0406, but the brief promises one amount. Say it beside the job's figure and in the record; let "the same three hours" be tested with rates of the work.
- **S2.** The brief says any record one link away. The person who clocked is one ("Trade: welder"), and is not offered. Offer it (it is a person's rate, never booked) or put it under "Left out".
- **S3.** A rate cannot be taken back. With M1 a wrong condition also stands in the way of right ones. Say the way round (add the closer rate), or let a line be ended from a day.
- **S4.** "Large" and "large" do not fit, and the hour quietly takes another rate. Ignore capitals in text. For numbers, amounts, days and yes/no use one written form, made by one function when a rate is saved and when a record is read.
- **S5.** The offer may change in Customize after rates were written. Then two old conditions of three things each may have no rate that says more. Say so in the refusal.
- **S6.** Speed is not measured. Read only the keys of this company's rates (`labour_rate_facts` reads those of every company), and measure 100,000 hours over many jobs and one job with 5,000 hours, with 500 rates. A press keeps every hour of the job again; adding a rate to each doubles that.
- **S7.** Presses from before the migration kept no rate, so their next press may still book a difference. Acceptable while no company works with it; let the review of the press say it.

## The other points of the order
- **Rule zero:** kept. Any type with a clock, nothing named in code, proof on a made-up type.
- **Closest:** no second rule; one place in the code decides. M1 is the one place where the comparison with the price list does not hold.
- **No rate:** named as missing, never zero; a press refuses. Right.
- **Booked already, a rate or a field changed later:** right with M2. Taking it back whole asks again. A corrected time still moves the seconds. Right.
- **Rate withdrawn:** not possible today, S3.
- **Assistant, reports, comparing two jobs:** no new door; the figure keeps its two rights. A person's rate one link away stays out of the books. Right. A plain text that happens to hold a person's name cannot be recognised: say so where the rate is added.
- **Companies:** apart; one lock for a company and clock is right for two people at once.
- **Currency:** totals stay apart for each currency, right; the kept rate needs its own (M2).
- **Size:** right for one lane. If it grows: ties and the kept rate first, more fields after.

## By hand
2 h Large at 40.00 and 1 h at 25.00: 80.00 + 25.00 = 105.00, put in the books. Large is corrected to 45.00 and one more Large hour is clocked. Kept rates: 80.00 + 25.00 + 45.00 = 150.00, the next press books 45.00. Without them: 90.00 + 25.00 + 45.00 = 160.00, it would book 55.00, of which 10.00 for hours already booked. The design gives 150.00.
