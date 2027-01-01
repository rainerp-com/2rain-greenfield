Verdict: ACCEPT
9568ea41a017af8b60f0f799332c4050b2b83385

# SUPPLIED-ISSUE-1

Verdict: ACCEPT at 9568ea41a0 over ed852e9a84. Independent read of the production diff, invoice and order examples, controls and the named callers. The later saved-revision fixture has its own separate review. No tests were run as part of this read.

The active company follows the locked invoice to its header update, the placeholder after the fixed company is correctly numbered and the line reads and ordinary source locks use the stored company column of each type. The source type is included in the identity and a different company cannot stand in for the source or the lines. Claim lookups use the owning claim's company and the unique claim-line key in the environment. Numbers read in docgen-bill, docgen-open-drafts and line-stock-position stay in that company. Unqualified ambiguous headers still refuse. The shared logic introduces no new permission or way to post.

The two controls remove the company at distinct places, one for the line, one for the source. The time-end control still changes the same clause. The hosted build and targeted runs are recorded with the packet. The specialized time-end query has an older and separate record-number-only lookup on booking cursors. Follow it independently in SERVICE-END-COMPANY-1, including two types in one company and two companies. BILLED-STANDS-COMPANY-1 covers the separate agreed-price and cancellation paths.

A chair order can supply its own invoice. Moving that order line to another company cannot make the approved invoice ready to issue.
