// postgres-suite: postgres-895 (estimate 50 s)
// DOOR-1: the login that answers a company's programs has a rule of its own on
// every table of a record type. The builder writes it where it makes a table; a
// company that had its tables before the upgrade gets it from the migration, or
// the check before a go-live would refuse every later change of its design.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  emptyModuleDefinition,
  goLive,
  goLiveThroughAttempt,
  masterTarget,
  prepare,
  stage,
  textType,
  withFields,
  withHarness,
  type Harness,
} from '../helpers/module-storage-retire-harness.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { ordinaryModuleV1 } from '../fixtures/g2/module-conformance/definitions.js';

const check = (harness: Harness) =>
  harness.materializer.verifyLiveCatalog(harness.context).then(
    (result) => result.drift.join('; '),
    (error: unknown) => String((error as Error).message),
  );
type Admin = Pick<Harness['admin'], 'query'>;
const rules = async (admin: Admin) =>
  (
    await admin.query<{ rule: string }>(
      `SELECT c.relname||' '||pg_get_expr(p.polqual,p.polrelid) AS rule FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid
        WHERE p.polname='program_reads' AND c.relnamespace='north_star_module'::regnamespace ORDER BY 1`,
    )
  ).rows.map(({ rule }) => rule);
/** As a store stands before 0404. */
const asBefore = async (admin: Admin): Promise<void> => {
  await admin.query(`DO $$ DECLARE x record; BEGIN
      FOR x IN SELECT p.polrelid::regclass AS tab FROM pg_policy p WHERE p.polname='program_reads' AND p.polrelid::regclass::text LIKE 'north_star_module.%' LOOP
        EXECUTE format('DROP POLICY program_reads ON %s', x.tab);
        EXECUTE format('REVOKE ALL ON %s FROM north_star_program', x.tab); END LOOP;
      REVOKE ALL ON ALL FUNCTIONS IN SCHEMA north_star_module FROM north_star_program; END $$`);
};
const UPGRADE = 'SELECT north_star_internal.program_reads_tables();';

test('a store with tables from before the upgrade still goes live with a change', async () => {
  await withHarness('older-tables', async (harness) => {
    const empty = await stage(harness, emptyModuleDefinition(), null);
    await goLive(harness, empty);
    const v1 = await stage(harness, ordinaryModuleV1(), empty.compiled);
    await prepare(harness, v1);
    await goLive(harness, v1);
    const built = await rules(harness.admin);
    assert.ok(built.length > 0);
    assert.equal(await check(harness), '');

    await asBefore(harness.admin);
    assert.match(await check(harness), /program_reads/u);

    const migration = await readFile(
      'db/migrations/0469_program_door.sql',
      'utf8',
    );
    assert.ok(migration.trimEnd().endsWith(UPGRADE));
    await harness.admin.query(UPGRADE);
    assert.deepEqual(
      await rules(harness.admin),
      built,
      'as the builder writes it',
    );
    assert.equal(await check(harness), '');

    const changed = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'memo', label: 'Memo', type: textType(80) },
      ]),
      v1.compiled,
    );
    await goLiveThroughAttempt(harness, changed);
    assert.equal(await check(harness), '');
    assert.ok(
      (await rules(harness.admin)).some((rule) =>
        rule.startsWith(masterTarget(changed).physicalTableName),
      ),
    );
  });
});

test('every kind of table of the application gets the rule that the builder writes', async () => {
  await withOrderEntryFixture(async ({ pool }) => {
    const built = await rules(pool);
    const kinds = {
      'of a company': /legal_entity_id\) = .*company_id/su,
      'of all companies': /program_type\('[^']+'::text, true\)/su,
      'the companies': /record_id\) = .*program_scope\(\)/su,
    };
    for (const [kind, form] of Object.entries(kinds))
      assert.ok(
        built.some((rule) => form.test(rule)),
        kind,
      );
    await asBefore(pool);
    assert.deepEqual(await rules(pool), []);
    await pool.query(UPGRADE);
    assert.deepEqual(await rules(pool), built);
  });
});
