by DESK, 2026-12-31T07:37Z

Changed by the desk at 07:40Z on 31 December, for GitHub stood empty and 298 had not begun to take 301 in:
1. BATCH-296: ON MAIN (3360be61f1).
2. BATCH-301 with 299 and 300 lands NOW, alone: packet/BATCH-301 at 981f10969d, with main merged in. Its early check and its second read run; the pull request opens when the early check is green.
3. BATCH-298 merges packet/BATCH-301 at 981f10969d now, says JOINED, and is next.
4. BATCH-303, which holds 302, with every piece that is read ACCEPT by then (see open-next-batch), OUTSIDE-1-E1 last. It takes 301 in now, and 298 when that says JOINED. If 298 and 303 are ready at the same time they go in one.
Before JOINED: agreement early-check. The next pull request opens only after the "CI gate" of the one before is green.
