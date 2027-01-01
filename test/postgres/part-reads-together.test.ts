// postgres-suite: postgres-273 (estimate 200 s)
/**
 * PARTS-2, reads, on PostgreSQL: a report over three companies where one of them
 * does not have the part of what it adds up. The part is made up here; the page is
 * the ordinary one of a report that somebody put together in Customize.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { TOGETHER_SOURCE } from '../../packages/canonical-model/src/together-sources.js';
import { ownBillsDesign } from '../helpers/own-company-bills-design.js';
import { today, withOwnBills } from '../helpers/own-company-bills-world.js';
import {
  booksReportUrl,
  reportRows,
} from '../helpers/source-report-designs.js';
import {
  PLACES,
  placesType,
  togetherReport,
} from '../helpers/together-designs.js';
import { harbour } from '../helpers/together-world.js';

const PART = 'made.up:part.one_book';
const INCOME = togetherReport(
  [...ownBillsDesign().changes.map((c) => c.patch as never), placesType()],
  'income_together',
  { label: 'Our result' },
);

test(
  'a report over several companies, one without the part',
  { timeout: 600_000 },
  () =>
    withOwnBills(
      'part-reads-together',
      async (w) => {
        const h = await harbour(w);
        for (const [company, code, amount] of [
          [w.shop, '4000', 1_000_00],
          [w.rental, '4500', 700_00],
          [h.isle, '4000', 77_77],
        ] as const) {
          await h.place(company, code, 'What customers pay');
          await h.place(company, '1010', 'Money');
          await h.entry(company, [
            ['1010', 'D', amount],
            [code, 'C', amount],
          ]);
        }
        const whole = await h.read(INCOME);
        assert.equal(whole.status, 200, whole.text.slice(0, 600));
        assert.match(whole.text, /1,777\.77 CAD/u);
        assert.doesNotMatch(whole.text, /not have/u);

        // What a part consists of is read with a release: a small change goes live,
        // and what the switch writes down of a part (0512) stands before the next page.
        const { service, close } = await openCustomizeService({
          ...w.connection,
          compiledApplication: w.compiledApplication,
        });
        try {
          const drafted = await service.draft(
            {
              kind: 'addField',
              entity: `northstar.app:entity.${PLACES}`,
              field: { label: 'Remark', type: 'text' },
            } as never,
            'visualBuilder',
          );
          assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
          const { patchId } = drafted as { patchId: string };
          await service.approve(patchId);
          assert.equal((await service.activate(patchId)).status, 'activated');
        } finally {
          await close();
        }
        const at = `SELECT p.tenant_id,p.environment_id,p.release_id,
          (SELECT m.principal_id FROM platform.current_policy_memberships m
             JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
            WHERE r.role_key='local-demo-manager' LIMIT 1) AS who
          FROM platform.active_release_pointers p`;
        await w.pool.query(
          `INSERT INTO platform.part_things(tenant_id,environment_id,part,width,label,acts,finishes,reads,pages,stops,boxes,release_id)
         SELECT a.tenant_id,a.environment_id,$1,'company','One book','{}','{}',ARRAY[$2],'{}','{}','[]',a.release_id FROM (${at}) a`,
          [PART, TOGETHER_SOURCE],
        );
        const begins = (company: string) =>
          w.pool.query(
            `INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,state,from_day,door,principal_id,changed_at)
           SELECT a.tenant_id,a.environment_id,$1,$2,'begun',current_date,'goLive',a.who,clock_timestamp() FROM (${at}) a`,
            [company, PART],
          );
        await begins(w.shop);
        await begins(w.rental);
        const read = async (company: string) => {
          const { html, text } = await w.visit(
            booksReportUrl(w.app.baseUrl, INCOME, company, {
              from: `${today().slice(0, 4)}-01-01`,
              through: today(),
            }),
          );
          return { rows: reportRows(html), text };
        };
        const page = await read(w.shop);
        assert.match(page.text, /1,700\.00 CAD/u);
        assert.doesNotMatch(page.text, /77\.77/u);
        assert.ok(
          page.text.includes('Isle Nobody Names does not have One book.'),
          page.text.slice(0, 3000),
        );
        assert.doesNotMatch(page.text, /Not everything is shown/u);
        // Opened from the company without it, there is no such report.
        const away = await read(h.isle);
        assert.deepEqual(away.rows, []);
        assert.doesNotMatch(away.text, /700\.00|77\.77|One book/u);
      },
      [placesType(), INCOME],
    ),
);
