// postgres-suite: postgres-698 (estimate 120 s)
/**
 * SCAN-1 with MERGE-RECORDS-1 on PostgreSQL: a part bought under two numbers
 * has the maker's bars on the wrong one. Merged with its stock it can never be
 * restored, so its code has to be able to leave: it moves to the part that was
 * kept, and a scan finds that one.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { recordChoices } from '../../packages/postgres-provider/src/record-choices.js';
import { recordsNamed } from '../../packages/runtime/src/named-records.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { ownStockDesign, withOwnStock } from '../helpers/own-stock-world.js';
import { ns, ORDER } from '../helpers/part-for-record-designs.js';

const ITEM = `${ns}entity.item`;
const BARS = '5901234123457';
const CODES = { kind: 'declareRecordCodes', entity: ITEM, codes: 'add' };

test('the code of a part that was merged away with its stock goes to the part that was kept', async () => {
  await withOwnStock('codes-merged', ownStockDesign([CODES]), async (w) => {
    const codes = w.runtime.recordCodes;
    const as = <T>(run: Parameters<typeof w.runtime.entry.run<T>>[1]) =>
      w.runtime.entry.run(w.manager, run);
    const item = async (sku: string) => ({
      entityId: ITEM,
      recordId: await w.item(sku),
    });
    const old = await item('RC-1-OLD');
    const kept = await item('RC-1');
    // Ten of it came in at 1.50.
    await w.arrives(old.recordId, [[null, '10', '1.5']]);
    await as((view) => codes.add(view, COMPANY, old, BARS));
    const alias = await as((view) =>
      w.runtime.operationGateway.invoke(
        view,
        {
          confirmationGrant: null,
          idempotencyKey: randomUUID(),
          operationId: `${ns}operation.item_alias_create`,
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          input: {
            recordId: randomUUID(),
            values: {
              [`${ns}field.item_alias_value`]: 'Oldtimer',
              [`${ns}field.item_alias_kind`]: `${ns}option.item_alias_kind_alternate_sku`,
            },
            relations: { [`${ns}relation.item_alias_item`]: old.recordId },
          },
        },
        w.runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(alias.outcome, 'succeeded', JSON.stringify(alias));
    const pair = {
      entityId: ITEM,
      duplicateId: old.recordId,
      keepId: kept.recordId,
    };
    const merges = w.runtime.recordMerges;
    // The order it came on is finished before a part is merged away.
    const open = await as((view) => merges.preview(view, pair));
    assert.ok(open.kind === 'preview' && !open.confirmation);
    const [blocker] = open.blockers;
    assert.equal(blocker?.entityId, `${ns}entity.${ORDER}`);
    await w.move(ORDER, blocker.shown[0]!.recordId, 'close');
    const seen = await as((view) => merges.preview(view, pair));
    assert.ok(
      seen.kind === 'preview' && seen.confirmation,
      JSON.stringify(seen),
    );
    const done = await as((view) =>
      merges.confirm(view, {
        ...pair,
        ...seen.confirmation!,
        requestKey: randomUUID(),
      }),
    );
    assert.ok(done.kind === 'merged' && done.stockMoved, JSON.stringify(done));
    // OTHER-NAMES-1: its alias stays under it; a box offers the kept one alone.
    const offered = await as((view) =>
      recordChoices(
        w.runtime.queryGateway,
        view,
        ITEM,
        ['oldtimer'],
        [],
        COMPANY,
      ),
    );
    assert.deepEqual(
      offered.map(({ id }) => id),
      [kept.recordId],
      'a part that was merged away is no choice',
    );
    const named = () =>
      as(async (view) => {
        const { records } = await recordsNamed(
          { view, company: COMPANY, queries: w.runtime.queryGateway, codes },
          BARS,
        );
        return records.map(({ recordId, archived }) => [recordId, archived]);
      });
    assert.deepEqual(await named(), [[old.recordId, true]]);
    await assert.rejects(
      as((view) => codes.add(view, COMPANY, kept, BARS)),
      (error: { reason?: string }) => error.reason === 'taken',
    );
    const found = await as((view) => codes.codesOf(view, COMPANY, old));
    await as((view) =>
      codes.move(view, COMPANY, old, found!.codes[0]!.codeId, kept),
    );
    assert.deepEqual(await named(), [[kept.recordId, false]]);
  });
});
