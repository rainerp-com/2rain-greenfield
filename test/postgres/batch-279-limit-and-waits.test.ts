// postgres-suite: postgres-787 (estimate 260 s)
/**
 * BATCH-279: STAGE-BILLS-1 with the credit limit, LINES-MOVE-1, a customer
 * changed later (LINK-SET-LATER-S3) and a line without its item
 * (LINES-FOLLOW-1). A line that moves counts once, at its new job. A job of
 * 314.00 with 150.00 agreed counts 150.00 for its new customer, too. And 54.00
 * that waits is named beside a part whose item is not chosen yet. Jobs of a
 * repair shop are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { moveBillStopWarning } from '../../apps/web/src/bill-stage-words.js';
import type { DocumentGenerationDeclaration } from '../../packages/canonical-model/src/document-generation.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { movingButton, movingDraft } from '../helpers/batch-279-lines.js';
import { linesMover } from '../helpers/lines-mover.js';
import { mayChange } from '../helpers/link-later-change.js';
import { linkLaterPages } from '../helpers/link-later-world.js';
import { JOB, PART_LINE } from '../helpers/proof-jobs.js';
import { entity, N, relation } from '../helpers/proof-names.js';
import { workshop } from '../helpers/proof2-repair-shop.js';
import { COST } from '../helpers/proof2-repair-stock-steps.js';
import { withRepairWorld } from '../helpers/proof2-repair-world.js';
import {
  AFTER_INSPECTION,
  INSPECTION,
  LIMIT_STEPS,
} from '../helpers/stage-bills-limits.js';
import { billing } from '../helpers/stage-bills-shop.js';
import { composeSteps, type Step } from '../helpers/three-in-one-setup.js';

const STEPS: readonly Step[] = [
  // The price of an hour is read through the customer, so with it the customer
  // stays as it is; nothing here is about hours.
  ...LIMIT_STEPS.filter(({ name }) => !/hour|Bill time/u.test(name)),
  {
    name: 'The item of a part may be chosen later',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(JOB),
      states: [],
      transitions: [],
      stock: { lines: relation(`${PART_LINE}_parent`), itemLater: true },
    }),
  },
  {
    name: 'The customer of a job may be changed later',
    draft: () => mayChange(JOB, ['customer']) as unknown as CustomizationPatch,
  },
  {
    name: 'Other costs go to another job',
    draft: (authored) =>
      movingDraft(
        authored,
        entity(JOB),
        relation(`${COST}_parent`),
      ) as CustomizationPatch,
  },
];

test(
  'BATCH-279: what is owed counts once, wherever it stands, and what waits is named',
  { timeout: 900_000 },
  (t) =>
    withRepairWorld('batch-279-limit-waits', STEPS, async (world) => {
      const w = await workshop(world);
      const b = billing(w);
      const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
      const { runtime } = w.app;
      const buyer = async (name: string) =>
        w.create('party', {
          number: `C-${randomUUID().slice(0, 8)}`,
          name,
          contact_summary: 'Terms',
          default_currency: `${N}option.party_default_currency_cad`,
          credit_limit: '300',
        });

      await t.test('an extra of 214.00 moves, and counts once', async () => {
        const of = await buyer('Account A');
        const { id: from } = await w.job('From', [], { of });
        const { id: into } = await w.job('Into', [], { of });
        const welding = await b.cost(from, 'Welding', '214', 'extra');
        await b.cost(from, 'Our own rag', '5', 'ours');
        await b.cost(into, 'Lift', '80');
        const { move } = linesMover(
          runtime,
          movingButton(composeSteps(STEPS).authored, JOB),
          (id) => world.revision(JOB, id),
        );
        const said = await move(from, { lines: [welding], into });
        const now = await w.linesOf(COST, into);
        assert.ok(
          now.some(({ recordId }) => recordId === welding),
          said,
        );
        // 214.00 + 80.00 of 300.00: 6.01 is a cent too much, 6.00 is not.
        for (const id of [from, into])
          assert.match(
            await w.said(b.cost(id, 'More', '6.01')),
            /CAD 0\.01 is over/u,
          );
        await b.cost(into, 'More', '6');
      });

      await t.test('150.00 agreed counts for a new customer', async () => {
        const pages = linkLaterPages({
          run: (actor, body) =>
            runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              body,
            ),
          gateway: runtime.linkChanges,
        });
        const next = await buyer('Account B');
        const changed = async (total?: string) => {
          const { id } = await w.job(`Changed ${total ?? 'plain'}`, []);
          await b.cost(id, 'Welding', '314');
          if (total) await b.cost(id, 'All', total, 'agreed_total');
          return {
            id,
            answer: await pages.change(pages.ask(JOB, 'customer', id, next)),
          };
        };
        const plain = await changed();
        assert.notEqual(plain.answer.kind, 'changed');
        assert.match(JSON.stringify(plain.answer), /limit|14\.00/iu);
        const agreed = await changed('150');
        assert.equal(
          agreed.answer.kind,
          'changed',
          JSON.stringify(agreed.answer),
        );
        assert.match(
          await w.said(b.cost(agreed.id, 'On top', '150.01', 'extra')),
          /CAD 0\.01 is over/u,
        );
        await b.cost(agreed.id, 'On top', '150', 'extra');
      });

      await t.test('what waits, beside a part without its item', async () => {
        const inspection = await w.create(INSPECTION, {
          name: 'Pressure test',
        });
        const kit = await w.item('Seal kit');
        await w.buy(kit, '5', '20');
        const { id, lines } = await w.job(
          'Sealed',
          [{ item: kit, needed: '1', price: '54', words: 'Seal kit' }],
          { links: { inspection } },
        );
        await w.edit(PART_LINE, lines[0]!, { billed: AFTER_INSPECTION });
        await w.create(
          PART_LINE,
          {
            line_number: '2',
            description: 'A hose, about 40 mm',
            needed: '1',
            price: '20',
            charge: '20',
          },
          { parent: id },
        );
        await w.take(id);
        const row = await runtime.entry.run(manager, async (view) => {
          const read = await runtime.unbilledLines.ready(
            view,
            w.company,
            (
              view.projections.surface.payload as unknown as {
                documentGenerations: DocumentGenerationDeclaration[];
              }
            ).documentGenerations.find(
              ({ label }) => label === 'Bill what was taken',
            )!,
            null,
          );
          assert.equal(read.status, 'read');
          return read.status === 'read'
            ? read.rows.find(({ record }) => record.recordId === id)
            : undefined;
        });
        assert.equal(row?.amount, 'CAD 54.00');
        assert.match(String(row?.waits), /Seal kit waits/u);
        assert.match(String(row?.unchosen), /A hose, about 40 mm/u);
        await b.complete(id);
        const closing = await runtime.entry.run(manager, (view) =>
          moveBillStopWarning(view, runtime.unbilledLines, {
            entityId: entity(JOB),
            operationId: `${N}operation.${JOB}_action_close_completed`,
            recordId: id,
            company: w.company,
          }),
        );
        assert.match(String(closing), /Seal kit waits/u);
        assert.match(String(closing), /A hose, about 40 mm/u);
      });
    }),
);
