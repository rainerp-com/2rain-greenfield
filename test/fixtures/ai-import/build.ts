/**
 * AIM-0: write the AI-import corpus.
 *
 *   node --import tsx test/fixtures/ai-import/build.ts          # (re)write files
 *   node --import tsx test/fixtures/ai-import/build.ts --check  # exit 1 on drift
 *
 * Every fixture file and every `<business>/gold.json` is derived from the
 * business modules; `test/unit/ai-import-corpus.test.ts` proves they agree.
 */
import console from 'node:console';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import * as prettier from 'prettier';

import { fabrication } from './fabrication.js';
import { handyman } from './handyman.js';
import { harbourSupply } from './harbour-supply.js';
import { logistics } from './logistics.js';
import { rentalRepair } from './rental-repair.js';
import type { BuiltBusiness } from './source.js';
import { buildBusiness } from './source.js';

export const CORPUS_DIR = __dirname;

export const BUSINESSES = [
  harbourSupply,
  fabrication,
  rentalRepair,
  logistics,
  handyman,
];

export function buildCorpus(): BuiltBusiness[] {
  return BUSINESSES.map(buildBusiness);
}

export async function goldJson(built: BuiltBusiness): Promise<string> {
  const path = join(CORPUS_DIR, built.dir, 'gold.json');
  const options = (await prettier.resolveConfig(path)) ?? {};
  return prettier.format(JSON.stringify(built.gold), {
    ...options,
    parser: 'json',
  });
}

async function main() {
  const check = process.argv.includes('--check');
  const stale: string[] = [];
  for (const built of buildCorpus()) {
    const outputs: [string, Buffer][] = built.files.map((file) => [
      join(built.dir, file.path),
      file.bytes,
    ]);
    outputs.push([
      join(built.dir, 'gold.json'),
      Buffer.from(await goldJson(built)),
    ]);
    for (const [relative, bytes] of outputs) {
      const path = join(CORPUS_DIR, relative);
      const same = existsSync(path) && readFileSync(path).equals(bytes);
      if (same) continue;
      stale.push(relative);
      if (!check) {
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, bytes);
      }
    }
  }
  if (check && stale.length) {
    console.error('AI-import corpus is stale:\n  ' + stale.join('\n  '));
    process.exitCode = 1;
  } else if (!check) console.log(`wrote ${stale.length} file(s)`);
}

if (require.main === module)
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
