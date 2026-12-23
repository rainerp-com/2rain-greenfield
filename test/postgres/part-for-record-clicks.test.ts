// postgres-suite: postgres-262 (estimate 130 s)
/**
 * PART-FOR-JOB-1, review round 1, in Chromium: two forms are open for the same
 * need. The second is asked before anything is written, by name and figure;
 * nothing is saved until the yes; then the record and both orders say how much
 * of each will be held. A held part is let go from the record's page.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, type Browser } from '@playwright/test';

import { ownerClicks } from '../helpers/owner-clicks.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  entity,
  JOB,
  ns,
  ORDER,
  orderingChange,
  withoutOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';

test(
  'PART-FOR-JOB-1: a second order for the same need is asked about before it is saved',
  { timeout: 900_000 },
  async () => {
    const base = withoutOrderingFor();
    await withEphemeralPostgres(
      'part-for-record-clicks',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          base,
          orderingChange(base),
          'part-for-record-clicks',
          connection,
          pool,
        );
        let browser: Browser | undefined;
        try {
          const installed = [
            chromium.executablePath(),
            '/opt/pw-browsers/chromium',
            '/usr/bin/google-chrome',
          ].find((path) => existsSync(path));
          browser = await chromium.launch({
            ...(installed ? { executablePath: installed } : {}),
          });
          const context = await browser.newContext();
          await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: w.origin },
          ]);
          const o = ownerClicks(await context.newPage(), w.origin, w.origin);
          const page = (type: string, recordId: string) =>
            `${w.origin}/?${new URLSearchParams({
              surface: `${ns}surface.${type}_detail`,
              record: recordId,
              [`${ns}parameter.${type}_get_legal_entity_scope`]: w.scope[2]!,
            }).toString()}`;
          const orders = async () =>
            (
              await pool.query<{ n: number }>(
                `SELECT count(*)::int AS n FROM ${w.table(entity(ORDER)).name}`,
              )
            ).rows[0]!.n;

          const pump = await w.item('PUMP');
          const job = await w.job('Job 14', [[pump, '3']]);
          await o.visit(page(JOB, job.recordId));
          // Bob's form opens with 3; meanwhile Ann saves her order for them.
          await o.press('Order for this');
          const first = await w.order('PO-7', [
            { item: pump, quantity: '2', for: job.lines[0]! },
          ]);
          const before = await orders();
          await o.fill('Name', 'PO-8');
          await o.fill('Currency', 'CAD');
          await o.choose('Supplier', 'Supplier', 'Supplier A');
          await o.fill('Line 1 unit rate', '1');
          await o.fill('Line 1 amount', '3');
          await o.press('Save draft');
          assert.match(
            await o.text(),
            /Nothing was saved yet\. This orders more than is needed: Job 14, line 1 · Sample PUMP: still needs 3, with 2 already coming on PO-7\. 2 of the 3 on this order would be free stock\. Lower or remove the line, or press “Order them anyway”\./u,
            'the second order for the same need is saved without a word',
          );
          assert.equal(await orders(), before, 'something was written first');
          // Ann's order grows meanwhile: that is another question.
          w.succeeded(
            await w.world.invoke(`${ORDER}_lines_create`, {
              recordId: randomUUID(),
              legalEntityId: w.scope[2]!,
              values: {
                [`${ns}field.${ORDER}_lines_line_number`]: '9',
                [`${ns}field.${ORDER}_lines_description`]: 'More',
                [`${ns}field.${ORDER}_lines_requested`]: '1',
                [`${ns}field.${ORDER}_lines_unit`]: 'EA',
                [`${ns}field.${ORDER}_lines_unit_rate`]: '1',
                [`${ns}field.${ORDER}_lines_amount`]: '1',
              },
              relations: {
                [`${ns}relation.${ORDER}_lines_parent`]: (
                  await w.order('PO-7b', [], true)
                ).recordId,
                [`${ns}relation.${ORDER}_lines_product`]: pump,
                [`${ns}relation.${ORDER}_lines_for_jobs`]: job.lines[0]!,
              },
            }),
          );
          await o.press('Order them anyway');
          assert.match(
            await o.text(),
            /with 3 already coming on PO-7, PO-7b\. 3 of the 3 on this order would be free stock\./u,
            'a yes to other figures was taken for these',
          );
          await o.press('Order them anyway');
          assert.equal(await o.heading(), 'PO-8');
          assert.match(
            await o.text(),
            /for Job 14, line 1\. It still needs 3, and 6 are coming for it, on other orders too\. What comes first is held: at most 3 of this line; the rest is free stock\./u,
          );
          await o.visit(page(JOB, job.recordId));
          assert.match(
            await o.text(),
            /Line 1 · Sample PUMP: 6 EA still to come, and it needs 3 EA\./u,
          );

          await w.receive(
            await w.arrival('Truck', first.recordId, [
              {
                item: pump,
                quantity: '2',
                origin: first.lines[0]!,
                cost: '1',
              },
            ]),
          );
          await o.visit(page(JOB, job.recordId));
          await o.press('Let go: line 1, 2 EA');
          await o.press('Release');
          await o.press('Confirm Release');
          assert.match(await o.text(), /Release complete\./u);
          assert.equal(await w.heldFor(job.lines[0]!), 0);
          await o.visit(page(JOB, job.recordId));
          assert.doesNotMatch(await o.text(), /held for this record|Let go/u);
        } finally {
          await browser?.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
