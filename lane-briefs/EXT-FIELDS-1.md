# EXT-FIELDS-1: join it to today's code and finish it
YOUR ID: EXT-FIELDS-1. The packet is BUILT on packet/EXT-FIELDS-1 (built-in records take decimal, quantity, long text, currency and money fields, and links). It was cut from batch 251. Read FIX-252.md in this folder first.
1. Merge origin/packet/BATCH-263 into it (never rebase); keep both sides' behaviour; regenerate shared values; run its tests, both PostgreSQL files and the files it changed.
2. Prove the case it is wanted for: a customer record gets "Own hourly rate" (money, CAD), 85.00; a job for that customer reads it through its link and bills 3 hours at 85.00 = 255.00; another customer without a rate falls back to the price list; changing it later changes no issued bill. If a job cannot read it through the link, say which part refuses, and build that if it is small and changes no option of an action.
3. A person without the right to see prices does not see it.
Push `fix(EXT-FIELDS-1): code final`, then gates, controls, record. No PR, never main, never force. Installs as in FIX-252.md. Never name another product of the owner in this repository.
