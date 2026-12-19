# REPO-MOVE-2: the repository moves to arpabove/arp

Status: BUILT (checks green locally; full CI pending in the new repository)
CI tier: pending full

The owner moved the main repository to `arpabove/arp` on 2026-12-19. Every branch and tag was
copied with its history. Pull requests, issues and CI run logs stay in `rainerp-com/2rain-greenfield`.

- `scripts/check-record-ci-tier.mjs` accepts CI run URLs from exactly three addresses: `arpabove/arp`
  (canonical) and the two former ones, so existing records stay valid.
- `scripts/remerge-packet.sh` works only against `arpabove/arp`.
- Tests refuse near misses: the new owner with the old name, the old owner with the new name, `arpx`.
- Two expected-red controls: dropping the new address, and dropping the former `rainerp-com` address.

This branch also carries pull request 346 of the former repository (integration batches 243 and 244,
full run 50405447574 green there) and the step that runs the combined-application compile alone.

## Test it yourself

Open https://github.com/arpabove/arp and check that the code and branches are there.
