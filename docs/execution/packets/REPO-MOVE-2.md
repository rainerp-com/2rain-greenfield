# REPO-MOVE-2: the repository moves to arpabove/arp

Status: BUILT (gates green; the pull request and the merge queue each run full CI)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50405447574

The owner moved the main repository to `arpabove/arp` on 2026-12-19. Every branch and tag was
copied with its history. Pull requests, issues and CI run logs stay in `rainerp-com/2rain-greenfield`.

- `scripts/check-record-ci-tier.mjs` accepts CI run URLs from exactly three addresses: `arpabove/arp`
  (canonical) and the two former ones, so existing records stay valid.
- `scripts/remerge-packet.sh` works only against `arpabove/arp`.
- Tests refuse near misses: the new owner with the old name, the old owner with the new name, `arpx`.
- Two expected-red controls: dropping the new address, and dropping the former `rainerp-com` address.

This branch also carries pull request 346 of the former repository (integration batches 243 and 244)
and a CI step that runs the combined-application compile alone. The run on line 4 tested 4d77d90b6,
the tip of that pull request; it did NOT test the address change or the new CI step. Those were tested
by preflight https://github.com/arpabove/arp/actions/runs/50539184777 and, on 62df670f3, the cold
compile alone (49.0 s of 90 s, run 50539267885) and combined-business-publish-13 (run 50539257796).

## Test it yourself

Open https://github.com/arpabove/arp and check that the code and branches are there.
