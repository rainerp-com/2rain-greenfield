#!/usr/bin/env node
// Offline signature receipt verifier. No network, no database.
// node scripts/verify-signature-receipt.mjs bundle.zip --root <kid> [--root <kid>] [--keys keyset.json]
import console from 'node:console';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { URL } from 'node:url';

const USAGE =
  'usage: node scripts/verify-signature-receipt.mjs bundle.zip --root <kid> [--root <kid>] [--keys keyset.json]';
const KID = /^[0-9a-f]{64}$/u;

function parse(argv) {
  const roots = [];
  let keys;
  let bundle;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--root' || arg === '--keys') {
      const value = argv[i + 1];
      if (value === undefined) return undefined;
      i += 1;
      if (arg === '--root') {
        if (!KID.test(value)) return undefined;
        roots.push(value);
      } else if (keys === undefined) keys = value;
      else return undefined;
    } else if (!arg.startsWith('--') && bundle === undefined) bundle = arg;
    else return undefined;
  }
  if (bundle === undefined || (roots.length === 0 && keys === undefined))
    return undefined;
  return { bundle, roots, keys };
}

async function main() {
  const args = parse(process.argv.slice(2));
  if (!args) {
    console.error(USAGE);
    return 2;
  }
  // Load the TypeScript library through tsx so the one canonicalizer is used.
  const { register } = await import('tsx/esm/api');
  register();
  const lib = await import(
    new URL(
      '../packages/postgres-provider/src/signature-receipt.ts',
      import.meta.url,
    ).href
  );
  const zip = await import(
    new URL('../packages/postgres-provider/src/stored-zip.ts', import.meta.url)
      .href
  );
  let bundle;
  let keySet;
  try {
    bundle = zip.readReceiptBundle(readFileSync(args.bundle));
    if (args.keys !== undefined) {
      const parsed = JSON.parse(readFileSync(args.keys, 'utf8'));
      keySet = Array.isArray(parsed) ? parsed : parsed?.keys;
      if (!Array.isArray(keySet)) throw new Error('key set has no keys');
    }
  } catch (error) {
    console.log(
      `invalid: ${error instanceof Error ? error.message : 'unreadable input'}`,
    );
    return 1;
  }
  const anchor =
    keySet === undefined
      ? { rootKids: args.roots }
      : args.roots.length
        ? { keySet, rootKids: args.roots }
        : { keySet };
  const verdict = lib.verifyReceiptBundle(bundle, anchor);
  console.log(verdict.text);
  // Note 10c: the receipt's kind, and a void receipt when the bundle has one.
  const kind = lib.receiptKind(bundle.receipt);
  if (kind !== undefined) console.log(`kind: ${kind}`);
  let ok = verdict.ok;
  if (bundle.voided) {
    const voidCheck = lib.voidVerdict(bundle, bundle.voided, anchor);
    let about = '';
    try {
      const v = JSON.parse(bundle.voided.receipt.toString('utf8'));
      about = ` on ${v.occurredAt} by ${v.signer?.displayName}: ${v.reason}`;
    } catch {
      about = '';
    }
    console.log(`voided${about} — void receipt ${voidCheck.text}`);
    ok &&= voidCheck.ok;
  }
  return ok ? 0 : 1;
}

process.exitCode = await main();
