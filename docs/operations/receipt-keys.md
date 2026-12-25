# Signature receipt keys (operator)

Signed agreements (X14-SIGN-4A1) get a receipt that an isolated sealer seals with
an Ed25519 key. Anyone can check a receipt offline from the root key printed here.

## This deployment's root key

Set `NORTHSTAR_RECEIPT_ROOT_KIDS` on every API instance to the root kid that
`pnpm sealer:init-root` printed. Write it here when you create it:

- Root kid: `<record the kid printed by sealer:init-root>`

A wrong value is safe but loud: every receipt reads "cannot be verified", nothing
downloads, the API logs `receipt-key-ignored`, and **no seal is flagged or
replaced**. Fix the setting and reload the Record.

## Running the sealer

A hosting step: the hosting company runs the sealer under its own account. No
other service gets the key directory or the signer login. It gives the business
the root key ID in writing.

```bash
export RECEIPT_SIGNER_DATABASE_URL=postgres://north_star_receipt_signer@.../...
export RECEIPT_SEALER_DIR=/absolute/path/held/only/by/the/sealer   # 0600 key files
export RECEIPT_SEALER_OPERATOR='hosting company'   # optional; who runs it, kept in the key history (default: the system user)
pnpm sealer:init-root      # once; prints the root kid
pnpm sealer                # seals new receipts; run continuously
pnpm sealer:rotate         # routine rotation; old receipts still verify
pnpm sealer:revoke --kid <kid> --reason <text>
pnpm sealer:reseal --kid <revoked kid>   # re-seals receipts sealed by a revoked key
pnpm sealer:break-glass --reason <text>   # new root after a lost key; update the root kid
```

- The key history file in `RECEIPT_SEALER_DIR` is **hash-chained, not signed**.
  A cut-off end of the file is not detectable from the file alone; the database
  rows and `/.well-known/northstar-receipt-keys.json` are the cross-check. Back
  the directory up with the database.
- A running sealer loads its key once: after a rotation by another process,
  restart it (known limit, 4b).
- A receipt the sealer refuses (non-canonical bytes, digest mismatch) is alarmed
  once and skipped until the sealer restarts; it never blocks the receipts behind it.

## Checking a receipt

```bash
node scripts/verify-signature-receipt.mjs bundle.zip --root <root kid>
node scripts/verify-signature-receipt.mjs bundle.zip --root <root kid> --keys northstar-receipt-keys.json
```

Always pass `--root`; `--keys` alone prints "valid against the supplied key set
(root not pinned)". The second line prints the receipt kind. A voided signature's
bundle carries the void receipt and the verifier prints who voided it and why.
The verifier needs a checkout of this repository with its dependencies installed.

## What a signature means

- The typed name is what the signer typed. It is bound into the passkey intent
  and stored in the receipt, but it is **not** compared with the contact's name:
  the signer is always the named contact who holds the passkey, and the receipt
  shows both the contact's stored name and the typed name.
- Consent wording is frozen per consent id, revision and locale the first time
  it is presented. To change the words, raise the revision.
