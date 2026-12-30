/**
 * BATCH-283 point 54: what holds for every engine source is asked of every one.
 * `one-list-away.ts` reads each source and figure a design uses without one
 * list, each in turn, on PostgreSQL; a new engine has to be in one of those
 * designs, or this fails. Two kinds of engine are in no list, and are asked in
 * the place where they stand.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  COMPANY_QUERY_PROVIDER,
  engineProviderKeys,
} from '../../packages/canonical-model/src/index.js';

const texts = globSync('test/postgres/*.test.ts').map((path) =>
  readFileSync(path, 'utf8'),
);
const named = (holds: string) =>
  texts
    .filter((text) => text.includes(holds))
    .flatMap((text) => [
      ...[...text.matchAll(/'(northstar\.\w+):(?:source|figure)\./gu)].map(
        ([, provider]) => provider!,
      ),
      // A company's own queries are named by the company.
      ...(text.includes('COMPANY_QUERY_SOURCE')
        ? [COMPANY_QUERY_PROVIDER]
        : []),
    ]);

/** A day or a period, or the company's own lists: only a report asks for them.
 * `everyColumnToldTruly` takes each right away from a report on every source. */
const REPORTS = ['northstar.ledger', 'northstar.records'];
/** A period, and a list that the design has to have: `together-reports` takes
 * every list away from a report on each of its sources. */
const REPORTS_OF_THEIR_OWN = texts
  .flatMap((text) => /const ALL_OF_THEM = \[([^\]]+)\]/u.exec(text)?.[1] ?? [])
  .flatMap((all) => [...all.matchAll(/'([^']+)'/gu)].map(([, key]) => key!));

test('every engine that lets others list something is read without one list, each in turn', () => {
  const ofOneRecord = globSync('packages/canonical-model/src/*-source.ts')
    .map((path) => readFileSync(path, 'utf8'))
    .flatMap((text) =>
      text
        .split('registerEngineSourceProvider({')
        .slice(1)
        // It answers for the record of its page and is offered for no list:
        // `record-parts-rights` takes the rights of those away.
        .filter((block) => block.includes('sourceOfOneRecord(revision'))
        .flatMap((block) => {
          const [, id, constant] =
            /^\s*provider: (?:'([^']+)'|(\w+))/u.exec(block) ?? [];
          return (
            id ??
            new RegExp(`const ${String(constant)} = '([^']+)'`, 'u').exec(
              text,
            )![1]!
          );
        }),
    );
  assert.ok(ofOneRecord.length > 5, 'no engine of one record was found');
  const asked = named('oneListAway({');
  assert.deepEqual(
    engineProviderKeys().filter(
      (key) =>
        !asked.includes(key) &&
        !REPORTS.includes(key) &&
        !REPORTS_OF_THEIR_OWN.includes(key) &&
        !ofOneRecord.includes(key),
    ),
    [],
    'an engine whose sources or figures no test reads without one list: make a list of it in a PostgreSQL test and call oneListAway',
  );
  assert.ok(texts.some((text) => text.includes('everyColumnToldTruly({')));
});
