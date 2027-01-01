Verdict: ACCEPT
6222f6ee9e13e063bb4f1fb62624772eaa78732d

BATCH-310 test controls since aaff77304d. Independent Git read, with the later joined snapshot at 9c246e473b. No tests run here.

The deliberate break in 0469 removes the assistant check alone. It preserves the full standing-authority fragment that 0498 has to find. The new break in 0498 removes only the check for a matching signed authority in the replacement text. The final function still has both protections. The test takes separate answers under rollback, withdraws the proposal and then asserts each named refusal and the successful human response.

The one new named target covers the in-place change in 0498. I found all 10,535 originals once in 894 manifests. The 3,514 migration entries are 3,383 classified plus 131 named. No named target is missing.

## For the owner

An assistant and an unsigned run must both be refused. A human may answer. This changes how the refusals are proved. No change to any function, login, table, role or right.
