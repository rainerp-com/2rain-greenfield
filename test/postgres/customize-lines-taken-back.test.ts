// postgres-suite: postgres-635 (estimate 330 s)
/**
 * ROLLBACK-DRIFT-2 on PostgreSQL, through the Customize service, for two
 * companies: the first lines of a record type have the ID <type>_lines whatever
 * their name. Lines taken back never show under another name, though the fields
 * are the same, and come back as they were typed when they are added again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { Json } from '../helpers/record-follows-fixture.js';
import { twoCompanies, ZORBLE } from '../helpers/taken-back-world.js';

const lines = (label: string, ...fields: Json[]): Json => ({
  kind: 'addLineTable',
  entity: ZORBLE,
  label,
  fields: [{ label: 'Description', type: 'text' }, ...fields],
});
const amount: Json = {
  label: 'Amount',
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
};

test(
  'lines taken back never read as other lines, and return under their own name',
  { timeout: 1_800_000 },
  () =>
    twoCompanies('lines-taken-back', async (a, b, admin) => {
      await a.makeZorbles();
      await b.makeZorbles();
      const labour = lines('Labour', amount);
      // Saved before any lines were live, so it names no ID of its own.
      const early = await a.draft(labour);
      await a.ship(lines('Parts', amount), 'the first lines');
      const record = await a.add({ name: 'One' });
      await a.addLine(record, 'lines', 1, {
        description: 'Bolt',
        amount: '3200',
      });
      await a.takeBack();
      await assert.rejects(a.service.approve(early), {
        message:
          '"Labour" would show the lines of "Parts" from before those were taken away. Make this change again: the new lines are then kept apart.',
      });

      // The same fields under another name: a table of their own, empty.
      const drafted = await a.service.draft(labour, 'visualBuilder');
      assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
      assert.notEqual(drafted.patchId, early);
      assert.doesNotMatch(drafted.renderedDiff, /comes back/u);
      const { rows } = await admin.query<{ payload: Buffer }>(
        'SELECT payload FROM platform.customization_patches WHERE patch_id = $1',
        [drafted.patchId],
      );
      assert.deepEqual(JSON.parse(rows[0]!.payload.toString('utf8')), {
        ...labour,
        key: 'labour',
      });
      await a.publish(drafted.patchId, 'lines of the same shape after others');
      assert.deepEqual(
        await a.linesOf(record, 'labour', 'amount'),
        [],
        'the amounts typed as Parts stand under Labour',
      );
      await a.addLine(record, 'labour', 1, {
        description: 'Fitting',
        amount: '90',
      });
      await a.takeBack();

      // Another company reads nothing of this one's, under either name.
      await b.ship(labour, "another company's lines refused these");
      const theirs = await b.add({ name: 'Theirs' });
      assert.deepEqual(await b.linesOf(theirs, 'lines', 'amount'), []);

      // Added again by their name, the first lines are there as typed.
      const again = await a.service.draft(
        lines('Parts', amount),
        'visualBuilder',
      );
      assert.ok(again.status === 'drafted', JSON.stringify(again));
      assert.match(again.renderedDiff, /was taken away: “Parts”\.$/u);
      await a.publish(again.patchId, 'the first lines again');
      assert.deepEqual(
        (await a.linesOf(record, 'lines', 'amount')).map(Number),
        [3200],
        'the lines do not come back under their own name',
      );
    }),
);
