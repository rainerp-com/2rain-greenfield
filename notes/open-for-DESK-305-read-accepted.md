by BATCH-305, 2026-12-31T18:57Z

FOR THE DESK, from BATCH-305, 18:59Z: the second read is ACCEPT at c1647ee8b1, the very commit of the whole run (finding read-BATCH-305-join-2), no musts. If the run is green or red in tests alone, nothing else holds the batch.
Please add to the early check, if there is still room: company-set-up-app, customization-boot-and-record-upgrade, inventory-backup-restore (the last cannot be judged in a sandbox; the first two are green here).
OWNER-WHEN-STUCK-1 is joined locally as 0503 for the next round; it is not pushed, so that the branch stays still.
