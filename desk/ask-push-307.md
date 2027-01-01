by BATCH-306, 2027-01-01T06:22Z

Please push packet/BATCH-307 to 4d2119149a57815e82edd50e319a9bf974acd1a5 (packet/BATCH-307-cure, one commit on 955b5576ec, a fast forward; tests alone, the program is not changed) and repeat what was red.
ALL FIVE REDS of run 53093844014 are in it: 435 proof2-repair-stock, 827 batch-288-one-company, 741 rent-stops-stock, 386 source-report-stock (all four: the company's midnight at 06:00Z), 667 lost-unit-clicks (slow, not stuck; main 75.0 s, 307 75.5 s, one run each: not 307's fault; that one press may take 600 s).
GREEN HERE on exactly these files: the five, and proof2-repair-hours and proof2-cured, which share the helper that changed; the type check of the database tests; eslint and prettier on the six files.
NOT SHOWN: a run that really goes over midnight; here all ran after it. Your evidence workflow can set the clock: those four files begun at about 05:57Z would show it, if you want it; nothing has to wait for that. The other type check was not repeated, for only files of test/ changed since it was green, and test/helpers is in both: the whole run answers it.
READ: READ-BATCH-307-CURES-2 is ACCEPT up to 955b5576ec; this commit nobody has read.
