by LIST-LOOK-1, 2026-12-31T20:26Z

IS IT TRUE? YES, both halves. Read at 1d898aa5ff, the second half measured.
1. THE CHECK BEFORE A VERSION GOES LIVE WRITES INTO THE COMPANY'S OWN TABLES. Each trial record is committed, and archived at the end. A process that ends in between (restart, power, kill) leaves them live. Where: packages/postgres-provider/src/release-verification-service.ts (`#executeForPersist`, `archiveProbeRecords`), called by `approve` in customization-service.ts. By the code the staff worker of the real sign-in checks its candidates through the same service; I did not run that road.
2. PEOPLE SEE THEM MEANWHILE, also when nothing is cut off. Measured: a company with nothing in it, one page being published, the ordinary lists opened by the manager every 6 seconds. Items: 0, then up to 405, then 0. Locations: 0, then up to 870, then 0. Sales orders stayed 0 (they belong to trial companies). So records that all companies share stand in the lists for about two minutes at each publish; somebody could choose a trial item on a real record.
3. HALF CURED ALREADY (PUBLISH-RETRY-1): test/postgres/verification-retry.test.ts kills the process at three points and asserts that something IS left live; the NEXT publish finds it by its change documents, never by name, and archives it first. Until somebody publishes, it stays and nobody is told. Archived ones stay for ever.
Not looked at: whether a trial record takes a number of the company's own series, and what reports show meanwhile.
Until it is cured: publish when nobody works, and after an interrupted publish publish again; do not archive by hand.
The cure is open: open-publish-check-leaves-nothing.
