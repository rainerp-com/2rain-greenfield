Verdict: REVISE
4b8beaac284b81df468ec78b9944f53fa44521fe

Git read of 81e59bc167 to 1c3059d0a0 and 98d30b350b to 4b8beaac28 with 466ef3b842 present. I ran no tests.

Must. At test/evidence/STAGE-BILLS-1.expected-red.json line 180, sb-several-units still changes bool_or to bool_and in 0362_stage_bills.sql. Migration 0513 drops that function. The control can no longer catch charging while another unit is still out. Point the same change and test at 0513_service_end_company.sql and move the path with it on the join.

The product changes held. Both functions use tenant, environment, record type, record ID and company, matching the unique owner tuple of 0050. A shared owner has no company and cannot use a particular company's cursor. Locked returns take the same owners in owner-key order. Service quote, draft comparison and Issue carry this company into the reads. End cells are grouped by type before record ID. The merged suppliedLineStates matches the original header, line and company and refuses a second matching type. Neither the new SQL nor the stage reader reopens a program.

Should. The two losses rowRead keys in billing-quote.ts still include only the company and record ID. The page gives one record its own set of reads today. Add entityId before sharing those reads across kinds.

For the owner. Two earlier versions of database functions are replaced. Both still run for the existing application login and neither is available to the public. No new login, table or activation. A returned or lost unit in a different company or on another kind of record no longer settles this charge or releases this bill.

Follow-up verdict ACCEPT at 800ea090ae390bd3cff5cfa060bc7d306720ea2c. The single test target moved to the unique live bool_or in 0513, preserving the named failing case.
