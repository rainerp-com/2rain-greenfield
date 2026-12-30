# BATCH-294: the bank (integrator lane, no new feature)

JOIN-RULES-1230.md of this folder is binding; read it first. Make the NEW branch packet/BATCH-294 from 06f115299b on packet/BATCH-293 (it holds batches 291 and 292 and the assistant's long runs). Do not wait for 293: when it has a commit JOINED BATCH-293, or later notes, merge its head as your last step. Lane BATCH-295 (the books) works at the same time from the same commit; do not touch its branch. Critical: money, outside connections, rights.

## The pieces, all accepted, in this order
1. BANK-MATCH-1 56c0e1d31f. It holds BANK-LINES-1 and an older form of the assistant's pieces (0408 to 0411): there batch 293's text is the newer one; only its bank parts (0412 to 0415) are new here.
2. CHOICE-MEMORY-1 b885c221c5.
3. PAY-FILE-1 4a05268136.
4. BANK-LINK-1 c78ff2e59d.
Not here: CARD-1 and BANK-RULES-1 (being corrected), CURRENCY-1, PAY-ONLINE-1.

## Traps
- `staff_member_closed_part`: BANK-MATCH-1's text drops the fourteen formula rows of main's 0415. Keep them, and give the bank's kinds their rows in `staff_part_waits` too.
- `platform.bank_match_lookup` is a wrapper since BANK-MATCH-1's 0415. `bank_apply_statement` stands whole in BANK-LINK-1: by hand. Its `bank_lines_plan`, `bank_line_bound` and `bank_lines_matched_stay` keep the text of BANK-MATCH-1.
- `match-steps.ts` keeps a paper's own entry ticked first. Pins of `company-rule` are made anew; only new offers may differ.
- Should of the last read of BANK-MATCH-1: a cancelled record counts only while an action leads back to posting.
- BANK-LINK-1 brings `connection_key_logins`, its guard and `connection_secret_read`; MAIL-1 will bring the same later: say in the record where they stand. Its three ALTER ROLE lines for north_star_rows_worker as in 0047 and 0116.
- Reader steps: after those of 293 the next free ones; BANK-MATCH-1 uses 304 and a provisional 310.
Migrations from the number after 293's last one.

Ends with: JOINED BATCH-294
