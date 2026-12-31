// postgres-suite: postgres-580 (estimate 78 s)
/**
 * TOTALS-SHOWN-1 with COST-HIDDEN-1: a figure an owner works out from what an
 * item costs, on the Items page and list, read by the demo buyer with every
 * read and then without the right to costs. Both places say in the same words
 * that it is not shown to them.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { costField, ITEM, rolesOf } from '../helpers/item-cost-people.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

const ns = 'northstar.app';
const add = (value: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: `${ns}:entity.item`,
  value: { ...value, showOn: ['page', 'list'] },
});

function release() {
  const result = applyCustomizationPatches(
    JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
    [
      add({
        kind: 'total',
        label: 'Other names',
        relationId: `${ns}:relation.item_alias_item`,
        operator: 'count',
      }),
      add({
        kind: 'derivedTotal',
        label: 'Names and cost',
        scale: 2,
        expression: {
          kind: 'arithmetic',
          operator: 'add',
          left: { kind: 'value', label: 'Other names' },
          right: { kind: 'field', fieldId: costField },
        },
      }),
    ].map((change) => CustomizationPatchSchema.parse(change)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return rentalApplication(result.authored, result.permissionBindings);
}

test(
  'a total over an item’s cost is not shown to a person without the cost right, in the same words on the page and in the list',
  { timeout: 300_000 },
  async () => {
    await withOrderEntryFixture(
      async ({ app, invoke, pool, scope }) => {
        const headers = { cookie: 'northstar-demo-actor=buyer' };
        const revision = await app.runtime.entry.run({ headers }, (view) =>
          app.runtime.queryGateway
            .invoke(view, {
              schemaVersion: 'northstar.semantic-query-request/v1',
              queryId: `${ns}:query.item_get`,
              arguments: { recordId: ITEM },
            })
            .then(({ records }) => records[0]!.revision),
        );
        await invoke('item_update', {
          recordId: ITEM,
          expectedRevision: revision,
          patch: { [costField]: '7.31' },
        });
        const give = await rolesOf(
          pool,
          app.runtime.identity,
          await app.runtime.entry.run({ headers }, (view) => view.principalId),
        );
        const html = async (parameters: Record<string, string>) => {
          const response = await fetch(
            `${app.baseUrl}/?${new URLSearchParams(parameters)}`,
            { headers },
          );
          const text = await response.text();
          assert.equal(response.status, 200, text.slice(0, 500));
          // A figure may be a link to what it counted (TOTALS-LINE-1).
          return text.replace(/<a data-total-opens [^>]*>([^<]*)<\/a>/gu, '$1');
        };
        const pages = async () => ({
          list: await html({ surface: `${ns}:surface.item_list` }),
          page: await html({
            surface: `${ns}:surface.item_detail`,
            record: ITEM,
            [`${ns}:parameter.posted_stock_balance_list_legal_entity_scope`]:
              scope,
          }),
        });
        const names = /<dt>Other names<\/dt><dd>(\d+)<\/dd>/u;

        await give({ company: null });
        const whole = await pages();
        const count = Number(names.exec(whole.page)?.[1]);
        const figure = (count + 7.31).toFixed(2);
        assert.ok(
          whole.page.includes(`<dt>Names and cost</dt><dd>${figure}</dd>`),
        );
        assert.ok(whole.list.includes(figure), 'the figure is not in the list');

        await give({ company: null, without: ['vendor_bill_read'] });
        const less = await pages();
        for (const [where, text] of Object.entries(less))
          assert.ok(
            !text.includes(figure) && !text.includes('7.31'),
            `${where} shows a figure that tells the cost`,
          );
        assert.match(
          less.page,
          /<dt>Names and cost<\/dt><dd>not shown to you<\/dd>/u,
        );
        assert.match(
          less.list,
          /data-list-totals-hidden>Names and cost: not shown to you\.</u,
        );
        assert.doesNotMatch(less.list, /data-column-label="Names and cost"/u);
        // What tells no cost stays, in both places.
        assert.equal(Number(names.exec(less.page)?.[1]), count);
        assert.match(less.list, /data-column-label="Other names"/u);
      },
      'demo',
      0,
      0,
      release(),
    );
  },
);
