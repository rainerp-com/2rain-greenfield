/**
 * TOTALS-LINE-1: what a record's page costs that shows two totals of each of
 * its 200 lines, one a sum over linked records and one worked out from it, and
 * the total behind each of four links of the line (a line table takes no more);
 * and what 200 records of a type with five links cost. In a throwaway database, in no suite; most of it is the set-up:
 *
 *   node --import tsx test/performance/lines-with-totals.ts
 */
import assert from 'node:assert/strict';
import console from 'node:console';
import { performance } from 'node:perf_hooks';
import process from 'node:process';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { totalsOfRecords } from '../../apps/web/src/surface-composition.js';
import { COMPANY } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  N,
  databaseUrlOf,
  entity,
  field,
  openCompany,
  ownerAt,
  publish,
  recordAddress,
  relation,
} from '../helpers/prove-1-company.js';

const LINES = 200;
const RUNS = 7;
const PLAN = 'custom_plan';
const ROW = `${PLAN}_lines`;
const USE = 'custom_use';
const STORE = 'custom_store';
const LINKS = ['first', 'second', 'third', 'fourth', 'fifth'];
const record = (label: string, more: readonly unknown[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const amount = { type: 'decimal', scale: 2, required: true };
const onRow = (value: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(ROW),
  value: { showOn: [], ...value },
});
const DESIGN = [
  record('Plan'),
  {
    kind: 'addLineTable',
    entity: entity(PLAN),
    label: 'Lines',
    fields: [
      { label: 'What', type: 'text', required: true },
      { label: 'Planned', ...amount },
    ],
  },
  record('Use', [{ label: 'Used', ...amount }]),
  {
    kind: 'addLink',
    entity: entity(USE),
    target: entity(ROW),
    label: 'Plan line',
  },
  record('Store'),
  ...[
    ...LINKS.slice(0, 4).map((label) => [ROW, label]),
    ...LINKS.map((label) => [USE, label]),
  ].map(([from, label]) => ({
    kind: 'addLink',
    entity: entity(from!),
    target: entity(STORE),
    label,
  })),
  {
    kind: 'changeSet',
    patches: [
      {
        ...onRow({
          kind: 'total',
          label: 'Planned here',
          operator: 'sum',
          relationId: relation(`${ROW}_first`),
          aggregandFieldId: field(`${ROW}_planned`),
        }),
        entity: entity(STORE),
      },
      onRow({
        kind: 'total',
        label: 'Used so far',
        operator: 'sum',
        relationId: relation(`${USE}_plan_line`),
        aggregandFieldId: field(`${USE}_used`),
      }),
      onRow({
        kind: 'derivedTotal',
        label: 'Left',
        scale: 2,
        expression: {
          kind: 'arithmetic',
          operator: 'subtract',
          left: { kind: 'field', fieldId: field(`${ROW}_planned`) },
          right: { kind: 'value', label: 'Used so far' },
        },
      }),
    ],
  },
] as unknown as CustomizationPatch[];
const HERE = field(`${STORE}_planned_here`);
const FIGURES = [field(`${ROW}_used_so_far`), field(`${ROW}_left`)];

const run = withEphemeralPostgres(
  'lines-with-totals',
  async ({ connection: c }) => {
    const a = await openCompany(
      installableRelease(DESIGN),
      databaseUrlOf(c),
      String(c.database),
      'lines-with-totals',
    );
    try {
      const plan = await a.made(PLAN, { name: 'Year' });
      const stores: string[] = [];
      for (let k = 0; k < 20; k += 1)
        stores.push(await a.made(STORE, { name: `Store ${String(k)}` }));
      const toStores = (labels: readonly string[], k: number) =>
        Object.fromEntries(
          labels.map((label, at) => [label, stores[(k + at) % stores.length]!]),
        );
      const rows: string[] = [];
      const uses: string[] = [];
      for (let k = 1; k <= LINES; k += 1) {
        const row = await a.made(
          ROW,
          { line_number: String(k), what: `Part ${String(k)}`, planned: '10' },
          { parent: plan, ...toStores(LINKS.slice(0, 4), k) },
        );
        rows.push(row);
        for (const used of ['1.5', '2'])
          uses.push(
            await a.made(
              USE,
              { name: `Use ${String(k)}`, used },
              { plan_line: row, ...toStores(LINKS, k) },
            ),
          );
      }
      const { runtime, baseUrl } = a.app;
      const read = () =>
        runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } } as never,
          async (view) => {
            const started = performance.now();
            const found = await totalsOfRecords(
              view as never,
              runtime.queryGateway,
              entity(ROW),
              rows,
              COMPANY,
              FIGURES,
            );
            const took = performance.now() - started;
            assert.ok(found !== 'withheld' && found.size === LINES);
            for (const one of found.values())
              assert.deepEqual(
                FIGURES.map((id) => Number(one.values[id])),
                [3.5, 6.5],
              );
            return took;
          },
        );
      /** What a table of 200 such records reads for the total behind each link. */
      const linked = () =>
        runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } } as never,
          async (view) => {
            const started = performance.now();
            const read = (
              type: string,
              ids: readonly string[],
              figures: readonly string[],
              links: readonly string[] = [],
            ) =>
              totalsOfRecords(
                view as never,
                runtime.queryGateway,
                entity(type),
                ids,
                COMPANY,
                figures,
                links,
              );
            const relations = LINKS.map((label) => relation(`${USE}_${label}`));
            const found = await read(USE, uses.slice(0, LINES), [], relations);
            assert.ok(found !== 'withheld' && found.size === LINES);
            for (const link of relations) {
              const ids: string[] = [...found.values()].map(
                (one) => one.relationLabels![link]!.recordId!,
              );
              const totals = await read(STORE, ids, [HERE]);
              assert.ok(totals !== 'withheld');
              for (const id of ids)
                assert.equal(Number(totals.get(id)!.values[HERE]), 100);
            }
            return performance.now() - started;
          },
        );
      const page = async () => {
        const started = performance.now();
        const answer = await fetch(recordAddress(baseUrl, PLAN, plan));
        assert.equal(answer.status, 200);
        await answer.text();
        return performance.now() - started;
      };
      const median = async (work: () => Promise<number>) => {
        const times: number[] = [];
        for (let k = 0; k < RUNS; k += 1) times.push(await work());
        times.sort((x, y) => x - y);
        return `median ${times[RUNS >> 1]!.toFixed(0)} ms, slowest ${times.at(-1)!.toFixed(0)} ms`;
      };
      console.log(
        `two totals of ${String(LINES)} lines: ${await median(read)}`,
      );
      console.log(
        `the totals behind five links of ${String(LINES)} records: ${await median(linked)}`,
      );
      console.log(`the page before the part: ${await median(page)}`);
      const { browser, page: owner } = await ownerAt(baseUrl);
      try {
        await owner.goto(`${baseUrl}/?customize`);
        const choose = owner.locator('#customize-layout-page');
        await choose.evaluate((element) => {
          for (let up: Element | null = element; up; up = up.parentElement)
            if (up instanceof HTMLDetailsElement) up.open = true;
        });
        await choose.selectOption(`${N}surface.${PLAN}_detail/detail`);
        await owner.getByRole('button', { name: 'Choose page' }).click();
        await owner.waitForLoadState('load');
        const offer = owner
          .locator('[data-part-add] > details')
          .filter({ hasText: 'One line of this record.' });
        await offer.locator('> summary').click();
        await publish(
          owner,
          offer.getByRole('button', { name: 'Add to this page' }),
        );
      } finally {
        await browser.close();
      }
      const shown = await (
        await fetch(recordAddress(baseUrl, PLAN, plan))
      ).text();
      assert.equal(shown.match(/data-known-row=/gu)?.length, LINES);
      // Each store is the first of ten lines of 10.
      assert.equal(shown.match(/>100\.00</gu)?.length, LINES * 4);
      assert.doesNotMatch(shown, /Could not be read just now/u);
      console.log(
        `the page with two totals a line and one behind each of four links: ${await median(page)}`,
      );
    } finally {
      await a.app.close();
    }
  },
  LINEAGE_INSTALL_VOLUME,
);
void run.then(() => {
  process.exitCode ??= 0;
});
