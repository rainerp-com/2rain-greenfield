/**
 * AIM-0: a business in the corpus = its files (as data) + its gold answers.
 * `build.ts` turns every source into bytes and `<business>/gold.json`.
 */
import { createHash } from 'node:crypto';

import type { BusinessGold, FileGold } from './gold.js';
import { GOLD_SCHEMA_VERSION } from './gold.js';
import type { FileSpec } from './writers.js';
import { writeFixture } from './writers.js';

export interface SourceFile {
  /** Relative to the business directory. */
  readonly path: string;
  readonly company: string;
  readonly note: string;
  readonly spec: FileSpec;
}

export interface BusinessSource {
  readonly files: readonly SourceFile[];
  readonly gold: Omit<BusinessGold, 'schemaVersion' | 'files'>;
}

export interface BuiltBusiness {
  readonly dir: string;
  readonly files: readonly { readonly path: string; readonly bytes: Buffer }[];
  readonly gold: BusinessGold;
}

export function buildBusiness(source: BusinessSource): BuiltBusiness {
  const files = source.files.map((file) => ({
    file,
    bytes: writeFixture(file.spec),
  }));
  const fileGold: FileGold[] = files.map(({ file, bytes }) => ({
    path: file.path,
    format: file.spec.format,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes: bytes.length,
    company: file.company,
    note: file.note,
  }));
  return {
    dir: source.gold.business,
    files: files.map(({ file, bytes }) => ({ path: file.path, bytes })),
    gold: {
      schemaVersion: GOLD_SCHEMA_VERSION,
      ...source.gold,
      files: fileGold,
    },
  };
}

/** A synthetic phone number in the reserved 555-01xx fictional range. */
export const phone = (area: string, n: number) =>
  `(${area}) 555-01${String(n % 100).padStart(2, '0')}`;

/** Lower-case slug for a reserved `.example` mail domain. */
export const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '');
