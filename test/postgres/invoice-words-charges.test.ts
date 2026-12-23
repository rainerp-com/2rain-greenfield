// postgres-suite: postgres-178 (estimate 60 s)
/**
 * INVOICE-WORDS-1 on PostgreSQL, Generate charges: a person writes what a
 * drafted charge is for; Generate pressed again keeps it, Issue accepts it,
 * and an amount changed by hand is still refused, in words.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withBillingDraftsWorld } from '../helpers/billing-drafts-world.js';
import { line, NOTE_LINES } from '../helpers/open-item-fixture.js';
import { field } from '../helpers/role-binding-fixture.js';

test(
  'Generate charges keeps the words typed on a drafted charge, and Issue accepts only words',
  { timeout: 900_000 },
  () =>
    withBillingDraftsWorld(
      'invoice-words-charges',
      {},
      { daily: '30' },
      async (w) => {
        const hire = await w.service('Alder');
        assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
        const [drafted] = await hire.lines();
        assert.ok(drafted);
        const lines = w.physical(NOTE_LINES);
        const edit = async (lineId: string, patch: Record<string, string>) => {
          const { revision } = (
            await w.pool.query<{ revision: number }>(
              `SELECT revision::int AS revision FROM ${lines.table} WHERE tenant_id=$1 AND record_id=$2`,
              [w.tenant, lineId],
            )
          ).rows[0]!;
          const result = await w.world.invoke('custom_fee_note_lines_update', {
            recordId: lineId,
            expectedRevision: revision,
            patch: Object.fromEntries(
              Object.entries(patch).map(([k, v]) => [line(k), v]),
            ),
          });
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
        };
        /** What each live line says (its Item) and its amount. */
        const said = async () =>
          (await hire.lines()).map((l) => [l.role, l.amount]);
        await edit(drafted.lineId, { item: 'First week' });
        assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
        assert.deepEqual(await said(), [['First week', drafted.amount]]);
        assert.equal((await hire.lines())[0]!.lineId, drafted.lineId);

        await edit(drafted.lineId, { amount: '1' });
        assert.match(
          await w.issue(drafted.note, '1'),
          /openItem\.lineSourceChanged/u,
          'an amount changed by hand was issued',
        );
        assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
        const [fresh] = await hire.lines();
        assert.equal(fresh!.amount, drafted.amount);
        await edit(fresh!.lineId, { item: 'First week' });
        // A rule with one price says nothing itself: once the record says
        // another thing, the typed words are quoted, not kept.
        await w.updateAgreement(hire.hire.recordId, {
          'northstar.app:field.custom_agreement_name':
            'Hire of another machine',
        });
        const again = await w.world.invoke(
          'custom_agreement_billing_generate',
          {
            recordId: hire.hire.recordId,
            expectedRevision: (
              await w.world.read('custom_agreement', hire.hire.recordId)
            ).revision,
          },
        );
        assert.deepEqual(
          (again.capabilityResult as { notes: string[] } | undefined)?.notes,
          [
            'Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: “First week”. Read the new words, and type yours again if they still fit.',
          ],
        );
        assert.deepEqual(await said(), [[null, drafted.amount]]);
        const [last] = await hire.lines();
        await edit(last!.lineId, { item: 'First week' });
        assert.equal(
          await w.issue(last!.note, String(Number(fresh!.amount))),
          'succeeded',
        );
        assert.deepEqual(await said(), [['First week', drafted.amount]]);

        // The next one: the record saved as it was, then named otherwise.
        const other = await w.service('Birch');
        const { recordId } = other.hire;
        const now = async () => {
          const [only, ...rest] = await other.lines();
          assert.deepEqual(rest, []);
          return only!;
        };
        const name = async () =>
          String(
            (await w.world.read('custom_agreement', recordId)).values[
              field('agreement_name')
            ],
          );
        const press = async () => {
          const { revision } = await w.world.read('custom_agreement', recordId);
          const result = await w.world.invoke(
            'custom_agreement_billing_generate',
            { recordId, expectedRevision: revision },
          );
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          // Only a press that has something to say carries a result.
          return (
            result.capabilityResult as { notes: readonly string[] } | undefined
          )?.notes;
        };
        assert.equal(await press(), undefined);
        const first = await now();
        await edit(first.lineId, { item: 'Loader 7, first week' });
        await w.updateAgreement(recordId, {
          [field('agreement_name')]: await name(),
        });
        assert.equal(await press(), undefined);
        const same = await now();
        assert.notEqual(same.lineId, first.lineId, 'it is drafted again');
        assert.equal(same.role, 'Loader 7, first week');
        await w.updateAgreement(recordId, {
          [field('agreement_name')]: 'Loader 8',
        });
        assert.deepEqual(await press(), [
          'Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: “Loader 7, first week”. Read the new words, and type yours again if they still fit.',
        ]);
        const renamed = await now();
        assert.deepEqual([renamed.role, renamed.amount], [null, first.amount]);
      },
    ),
);
