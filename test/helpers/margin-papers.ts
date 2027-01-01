/**
 * The ordinary permissioned reads of an issued bill. Only setup moves a link
 * that the current writer refuses. Keep the two versions separate and restore
 * each fixture before any later operation uses the same papers.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { InvoiceLinks } from '../../packages/postgres-provider/src/record-invoiced-read.js';
import { COMPANY } from '../agent/agent-world.js';
import { entity } from './proof-names.js';
import { JOB, TYPES } from './proof2-make-build.js';
import type { workshop } from './proof2-make-world.js';
import { recordTables } from './sections-tables.js';

type World = Awaited<ReturnType<typeof workshop>>;
type Link = { entityId: string; recordId: string };
type Change = { text: string; put: unknown[]; restore: unknown[] };

async function during(
  pool: Pool,
  changes: Change[],
  read: () => Promise<void>,
) {
  const set = async (way: 'put' | 'restore') => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role=replica');
      for (const change of changes) {
        const result = await client.query(change.text, change[way]);
        assert.equal(result.rowCount, 1);
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  };
  await set('put');
  try {
    await read();
  } finally {
    await set('restore');
  }
}

export async function marginCompany(
  pool: Pool,
  links: InvoiceLinks,
  run: <T>(
    fn: (view: Parameters<InvoiceLinks['linesOf']>[0]) => Promise<T>,
  ) => Promise<T>,
  job: Link,
  invoice: Link,
) {
  const linked = () => run((view) => links.linesOf(view, COMPANY, job));
  const raised = () => run((view) => links.sourcesOf(view, COMPANY, invoice));
  const before = await linked();
  assert.equal(before.length, 2);
  const first = before[0]!;
  assert.deepEqual(await raised(), [job]);
  // A source lookup without a company also finds the job named explicitly
  // on a foreign line. Keep one genuine line as a positive witness.
  await during(
    pool,
    [
      {
        text: `UPDATE platform.open_item_supplied_lines
       SET legal_entity_id=$3, sources=CASE WHEN $4::boolean THEN sources || $5::jsonb ELSE sources - (-1) END
     WHERE item_id=$1 AND line_id=$2`,
        put: [
          invoice.recordId,
          first.lineId,
          randomUUID(),
          true,
          JSON.stringify([{ ...job, revision: 1 }]),
        ],
        restore: [invoice.recordId, first.lineId, COMPANY, false, '[]'],
      },
    ],
    async () => {
      assert.deepEqual(
        await linked().catch(() => null),
        [before[1]],
        'a foreign supply changed the margin links',
      );
      assert.deepEqual(
        await raised(),
        [job],
        'a foreign supply changed which sources were shown',
      );
    },
  );
  assert.deepEqual(await linked(), before);
}

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const margin = (w: World, job: string) =>
  w.app.runtime.entry.run(manager, (view) =>
    w.app.runtime.recordInvoiced(view, COMPANY, {
      entityId: entity(JOB),
      recordId: job,
    }),
  );

export async function marginCredit(
  w: World,
  job: string,
  invoice: string,
  credit: string,
) {
  const table = await recordTables(w.pool);
  const note = table(TYPES.credit);
  const credited = async () => {
    const result = await margin(w, job);
    return result?.status === 'ready' ? result.totals[0]?.credited : undefined;
  };
  assert.equal(await credited(), '100.00');
  await during(
    w.pool,
    [
      {
        text: `UPDATE ${note.name} SET ${note.link('invoice')}=$2 WHERE record_id=$1`,
        put: [credit, randomUUID()],
        restore: [credit, invoice],
      },
    ],
    async () => {
      assert.equal(
        await credited(),
        '0.00',
        'a credit with another parent reduced the margin',
      );
    },
  );
  assert.equal(await credited(), '100.00');
}

export interface MarginPaper {
  type: string;
  id: string;
  job: string;
  line: string;
}

export async function marginTwins(
  w: World,
  first: MarginPaper,
  second: MarginPaper,
) {
  const table = await recordTables(w.pool);
  const head = table(second.type);
  const line = table(`${second.type}_lines`);
  const sources = async (type: string, id: string) => {
    const result = await w.app.runtime.entry.run(manager, (view) =>
      w.app.runtime.raisedFrom(view, COMPANY, {
        entityId: entity(type),
        recordId: id,
      }),
    );
    return result.records.map((one) => [one.entityId, one.record?.recordId]);
  };
  const a = await sources(first.type, first.id);
  const b = await sources(second.type, second.id);
  assert.equal(a.length, 1);
  assert.equal(b.length, 1);
  assert.notDeepEqual(a, b);
  const together = [
    {
      text: `UPDATE ${head.name} SET record_id=$2 WHERE record_id=$1`,
      put: [second.id, first.id],
      restore: [first.id, second.id],
    },
    {
      text: `UPDATE ${line.name} SET ${line.link('parent')}=$2 WHERE record_id=$1`,
      put: [second.line, first.id],
      restore: [second.line, second.id],
    },
    {
      text: 'UPDATE platform.open_item_supplied_lines SET item_id=$2 WHERE line_id=$1',
      put: [second.line, first.id],
      restore: [second.line, second.id],
    },
  ];
  await during(w.pool, together, async () => {
    for (const [paper, wanted] of [
      [first, a],
      [second, b],
    ] as const) {
      assert.deepEqual(
        await sources(paper.type, first.id),
        wanted,
        'a namesake invoice contributed sources or changed the count',
      );
      const result = await margin(w, paper.job);
      assert.deepEqual(
        result?.status === 'ready' &&
          result.invoices
            .filter((one) => one.recordId === first.id)
            .map((one) => [one.entityId, one.recordId]),
        [[entity(paper.type), first.id]],
        'the margin chose a different type with the same bill ID',
      );
    }
    // The pair itself is ambiguous when both types also share a line ID.
    await during(
      w.pool,
      [
        {
          text: `UPDATE ${line.name} SET record_id=$2 WHERE record_id=$1`,
          put: [second.line, first.line],
          restore: [first.line, second.line],
        },
      ],
      async () => {
        assert.deepEqual(
          await margin(w, first.job),
          { status: 'withheld' },
          'the margin chose between two identical supplied pairs',
        );
        assert.deepEqual(
          await sources(first.type, first.id),
          [],
          'sources were shown for an ambiguous supplied pair',
        );
      },
    );
  });
}
