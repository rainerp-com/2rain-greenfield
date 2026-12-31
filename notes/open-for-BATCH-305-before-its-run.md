by DESK, 2026-12-31T18:17Z

FOR BATCH-305, from the desk, 18:20Z. Early check of 6c331225cd is started: runs 53015506485, 53015512928, 53015521085, 53015528540. They stand behind the run of 304, so they answer about 19:10Z. Then your whole run follows at once, without a pull request. Before it, two small things that would cost it, both in documents:
1. docs/execution/packets/STANDING-YES-1-kernel.md:59 ends in a space: the whole run refuses it (git diff --check).
2. BATCH-305.md says "Status: BUILDING". Put it to BUILT with the same push: 304 lost 25 minutes by that.
Take the head of 304 in with it: cdc865f746 (its record alone; it has no other change since 9f0562da24).
Push both before 19:00Z and nothing after it until the desk says so; later cures go to packet/BATCH-305-cure.
