/**
 * PARTS-2-FOLLOWED: how an item is followed is an answer of one company, from a
 * day on. One module asks it (`item-followed.ts`). A file that names the box
 * "Tracking" of the item reads one answer for every company, for ever, and is
 * found here.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = join(import.meta.dirname, '../..');
const NAMES_THE_BOX =
  /item_tracking|ITEM_TRACKING_MODE|itemTracking(?!Storage)/u;

/** Each with why it may name it. */
const MAY: Readonly<Record<string, string>> = {
  'packages/canonical-model/src/role-choices.ts':
    'a list of boxes a role can be shown; no value of one',
  'packages/domain/src/catalog/definition.ts': 'the item itself',
  'packages/postgres-provider/src/item-followed.ts':
    'the one place: what stands in the box answers until it is carried over',
  'packages/postgres-provider/src/inventory-posting-service.ts':
    'whether a design has all three boxes of a number or none; no value of one',
};

test('PARTS-2-FOLLOWED: no engine and no page reads the box "Tracking" by itself', () => {
  const files = [
    'packages/*/src/**/*.{ts,tsx}',
    'apps/*/src/**/*.{ts,tsx}',
  ].flatMap((pattern) => globSync(pattern, { cwd: ROOT }));
  assert.ok(files.length > 500, 'the sources were not found');
  const named = files
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => {
      const code = readFileSync(join(ROOT, file), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//gu, '')
        .replace(/^\s*\/\/.*$/gmu, '');
      return NAMES_THE_BOX.test(code);
    })
    .toSorted();
  assert.deepEqual(
    named,
    Object.keys(MAY).toSorted(),
    'ask itemFollowed(client, storage, company, items) of the company whose goods move',
  );
});

test('PARTS-2-FOLLOWED: no function of the database reads it but for the carry-over', () => {
  const { routines } = JSON.parse(
    readFileSync(join(ROOT, 'db/schema.snapshot.json'), 'utf8'),
  ) as { routines: { name: string; definition: string }[] };
  assert.deepEqual(
    routines
      .filter(({ definition }) => /item\\?_tracking/u.test(definition))
      .map(({ name }) => name)
      .toSorted(),
    [
      // A list of boxes a role can be shown.
      'staff_choice_grants',
      // What stands in the box becomes the rows, once.
      'stock_followed_rows',
      // The box tells what a company began or ended.
      'stock_followed_told',
      // Asks item_followed; the box answers until it is carried over.
      'unit_place_now',
    ],
    'ask north_star_internal.item_followed(company, items, day)',
  );
});
