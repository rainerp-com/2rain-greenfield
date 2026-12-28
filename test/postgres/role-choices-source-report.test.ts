// postgres-suite: postgres-646 (estimate 90 s)
/**
 * BATCH-283, point 68: a role that opens customers and items by a tick alone
 * is shown their names, and not what the company added to them: an address, a
 * price, a link. A report over the records of those very lists keeps the same
 * back, on the page and in its file, also by way of a job. Whoever has the full
 * right to the lists sees all of it. Every name and value is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { REPORT_EXPORT_PERMISSION } from '../../packages/canonical-model/src/declared-report.js';
import type { RoleChoice } from '../../packages/canonical-model/src/index.js';
import {
  linkedColumnId,
  recordSourceId,
} from '../../packages/canonical-model/src/record-sources.js';
import { ROWS_COLUMN } from '../../packages/canonical-model/src/source-report.js';
import {
  authoredWith,
  historyRelease,
  NS,
} from '../helpers/change-history-fixture.js';
import { withHistoryWorld } from '../helpers/change-history-world.js';
import { rolePapers } from '../helpers/role-papers.js';
import {
  reportRows,
  sourceReportPatch,
  sourceReportUrl,
} from '../helpers/source-report-designs.js';
import { visibleText } from '../helpers/visible-text.js';

const of = (kind: string) => (local: string) => `${NS}:${kind}.${local}`;
const [entity, field, relation, list] = [
  of('entity'),
  of('field'),
  of('relation'),
  (type: string) => `${NS}:surface.${type}_list`,
];
const GROUP = relation('custom_party_price_group');
const GROUP_NAME = field('custom_price_group_name');
const DESIGN = [
  {
    kind: 'addRecordType',
    label: 'Price group',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addField',
    entity: entity('party'),
    field: { label: 'Email address', type: 'text' },
  },
  {
    kind: 'addLink',
    entity: entity('party'),
    label: 'Price group',
    target: entity('custom_price_group'),
    required: false,
  },
  {
    kind: 'addField',
    entity: entity('item'),
    field: { label: 'Really costs', type: 'text' },
  },
  {
    kind: 'addRecordType',
    label: 'Job',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addLink',
    entity: entity('custom_job'),
    label: 'Customer',
    target: entity('party'),
    required: false,
  },
];
const JOBS = list('custom_job');
/** A report beside Jobs, over the records of `reads`: one row for each. */
const report = (label: string, reads: string, columns: readonly string[]) =>
  sourceReportPatch(
    authoredWith(DESIGN),
    JOBS,
    { reads: recordSourceId(list(reads)) },
    {
      label,
      'figure0.column': ROWS_COLUMN,
      ...Object.fromEntries(
        columns.map((id, i) => [`by${String(i)}.column`, id]),
      ),
    },
  );
const CUSTOMERS = report('Customers by email', 'party', [
  field('party_name'),
  field('custom_party_email_address'),
  linkedColumnId([GROUP], GROUP_NAME),
]);
const JOB_GROUPS = report('Jobs by price group', 'custom_job', [
  field('custom_job_name'),
  linkedColumnId([relation('custom_job_customer')], field('party_name')),
  linkedColumnId([relation('custom_job_customer'), GROUP], GROUP_NAME),
]);
const ITEMS = report('What items really cost', 'item', [
  field('item_name'),
  field('custom_item_really_costs'),
]);
const NOT_SHOWN = 'Not shown to you';
const KEPT = /office@harbour\.example|Special 30|412\.00/u;

test(
  'a report over customers or items tells a role no more than its tick does',
  { timeout: 600_000 },
  async (t) =>
    withHistoryWorld(
      async ({ f, add }) => {
        const { tenantId, environmentId } = f.app.runtime.identity;
        const made = async (
          type: string,
          values: Readonly<Record<string, string>>,
          relations: Readonly<Record<string, string>> = {},
        ) => {
          const recordId = randomUUID();
          const done = await f.invoke(
            `${type}_create`,
            { recordId, values, relations },
            randomUUID(),
            'manager',
          );
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return recordId;
        };
        const special = await made('custom_price_group', {
          [GROUP_NAME]: 'Special 30 %',
        });
        const marina = await made(
          'party',
          {
            [field('party_name')]: 'Harbour Marina',
            [field('party_number')]: 'HM-1',
            [field('party_contact_summary')]: 'In person',
            [field('custom_party_email_address')]: 'office@harbour.example',
          },
          { [GROUP]: special },
        );
        await add('custom_job', { name: 'New jetty' }, { customer: marina });
        const chain = 'Mooring chain';
        await made('item', {
          [field('item_sku')]: 'MC-1',
          [field('item_name')]: chain,
          [field('item_base_unit')]: 'EA',
          [field('custom_item_really_costs')]: '412.00',
        });
        const papers = await rolePapers({
          pool: f.pool,
          runtime: f.app.runtime,
          world: undefined as never,
        });
        /** One role, in this company or in all of them (whose lists customers and
         * items are); it may take reports along as files. */
        const hold = async (
          reads: readonly string[],
          choices: readonly RoleChoice[],
          at: string | null = f.scope,
        ) => {
          const role = await papers.hold(
            ['custom_job', 'legal_entity', ...reads],
            choices,
            { at },
          );
          // Price groups it reads in all companies: only the link is in question.
          await papers.hold(['custom_price_group'], [], {
            at: null,
            alone: false,
          });
          await f.pool.query(
            `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
             VALUES ($1, $2, $3, $4, 'northstar.runtime:resource.report_export')`,
            [tenantId, environmentId, role, REPORT_EXPORT_PERMISSION],
          );
        };
        const open = async (
          one: Record<string, unknown>,
          asked: Readonly<Record<string, string>> = {},
        ) => {
          const answer = await fetch(
            sourceReportUrl(f.app.baseUrl, one, JOBS, f.scope, asked),
            { headers: { cookie: 'northstar-demo-actor=buyer' } },
          );
          return { status: answer.status, html: await answer.text() };
        };
        /** The rows of the page, and the file that belongs to it. */
        const told = async (one: Record<string, unknown>) => {
          const page = await open(one);
          assert.equal(page.status, 200, visibleText(page.html).slice(0, 500));
          const result = /[?&;]result=([0-9a-f]+)/u.exec(page.html)?.[1];
          const file = result
            ? await open(one, { export: 'csv', result })
            : undefined;
          return {
            rows: reportRows(page.html).filter(([name]) => name !== 'Total'),
            all: page.html + (file?.html ?? ''),
            file: file?.status === 200 ? file.html : null,
          };
        };
        const rowOf = (rows: readonly string[][], name: string) =>
          rows.find((row) => row[0] === name)?.slice(1, -1);

        const ticks = ['customers', 'items', 'reportFigures'] as const;
        await t.test(
          'by the tick alone: names, and not what was added',
          async () => {
            await hold([], ticks);
            const customers = await told(CUSTOMERS);
            assert.doesNotMatch(
              customers.all,
              KEPT,
              'a report told what the tick keeps back',
            );
            assert.deepEqual(rowOf(customers.rows, 'Harbour Marina'), [
              NOT_SHOWN,
              NOT_SHOWN,
            ]);
            const jobs = await told(JOB_GROUPS);
            assert.doesNotMatch(
              jobs.all,
              KEPT,
              'a job told where the link leads',
            );
            assert.deepEqual(rowOf(jobs.rows, 'New jetty'), [
              'Harbour Marina',
              NOT_SHOWN,
            ]);
            const goods = await told(ITEMS);
            assert.doesNotMatch(
              goods.all,
              KEPT,
              'a report told a price of an item',
            );
            assert.deepEqual(rowOf(goods.rows, chain), [NOT_SHOWN]);
          },
        );

        await t.test(
          'with the full right: all of it, also as a file',
          async () => {
            await hold(['party', 'item'], ['reportFigures'], null);
            const customers = await told(CUSTOMERS);
            assert.deepEqual(rowOf(customers.rows, 'Harbour Marina'), [
              'office@harbour.example',
              'Special 30 %',
            ]);
            assert.match(customers.file ?? '', /office@harbour\.example/u);
            assert.deepEqual(
              rowOf((await told(JOB_GROUPS)).rows, 'New jetty'),
              ['Harbour Marina', 'Special 30 %'],
            );
            assert.deepEqual(rowOf((await told(ITEMS)).rows, chain), [
              '412.00',
            ]);
          },
        );
      },
      historyRelease([...DESIGN, CUSTOMERS, JOB_GROUPS, ITEMS]),
    ),
);
