// postgres-suite: postgres-878 (estimate 120 s)
/**
 * CHOICE-MEMORY-1 on PostgreSQL: a company sees what was chosen before as a
 * list, in the words of the list block, and forgets one of them. It says what
 * it forgot and what is proposed next, changes no record, does it once, and is
 * not offered to who sees only their own. Jobs are a test case only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import {
  CHOICES,
  CHOICES_PROVIDER,
} from '../../packages/canonical-model/src/choice-source.js';
import { CHOSEN } from '../../packages/canonical-model/src/starting-value.js';
import { REMEMBERED_SOURCE } from '../../packages/canonical-model/src/starting-value-schema.js';
import { engineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import type { StepPress } from '../../packages/postgres-provider/src/step-engines.js';
import { engineGateway, partOf } from '../helpers/engine-press.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  entity,
  field,
  JOB,
  MACHINE,
  ownJobs,
  relation,
} from '../helpers/role-reads-fixture.js';
import { COMPANY, roleReadsWorld } from '../helpers/role-reads-world.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';
import type { Person } from '../helpers/time-clock-world.js';

/** A type that every company shares. */
const KIND = 'custom_kinds';
const CAUSE = field(`${JOB}_cause`);
const ON = relation(`${JOB}_machine`);
let shared: ReturnType<typeof roleReadsWorld> | undefined;
const world = () =>
  (shared ??= roleReadsWorld(
    'choice-memory-forget',
    {
      kind: 'addField',
      entity: entity(JOB),
      field: { label: 'Cause', type: 'text' },
    },
    {
      kind: 'declareStartingValue',
      entity: entity(JOB),
      fieldId: CAUSE,
      from: 'chosenBefore',
      same: [ON],
    },
    {
      kind: 'addRecordType',
      label: 'Kinds',
      companyOwnership: 'tenantShared',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Group', type: 'text' },
      ],
    },
    {
      kind: 'declareStartingValue',
      entity: entity(KIND),
      fieldId: field(`${KIND}_group`),
      from: 'chosenBefore',
      same: [field(`${KIND}_name`)],
    },
    ownJobs,
    readyList(REMEMBERED_SOURCE),
  ));
type World = Awaited<ReturnType<typeof world>>;

const pageOf = (w: World) =>
  w.run(w.ana.actor, (view) => {
    const surface = readCompiledSurfaceManifest(view).surfaces.find(
      ({ list }) => JSON.stringify(list ?? null).includes(REMEMBERED_SOURCE),
    )!;
    const button = (
      surface as unknown as {
        popupActions: {
          revision: { actionId: string; target: { action?: string } };
        }[];
      }
    ).popupActions.find(
      ({ revision }) => revision.target.action === 'forgetChoice',
    )!;
    return Promise.resolve({
      surfaceId: surface.surfaceId,
      actionId: button.revision.actionId,
    });
  });
const rowsOf = async (w: World, who: Person, company: string = COMPANY) => {
  const { surfaceId } = await pageOf(w);
  const { rows } = await w.run(who.actor, (view) =>
    readSourceView(
      w.world.runtime.queryGateway,
      view,
      surfaceId,
      'All',
      company,
    ),
  );
  return rows.map(({ rowId, text, values }) => ({
    rowId,
    same: String(values[CHOICES.same]),
    choice: values[CHOICES.choice],
    times: Number(values[CHOICES.times]),
    by: text[CHOICES.by] ?? values[CHOICES.by],
    next: String(values[CHOICES.next]),
  }));
};
const proposed = (w: World, machine: string) =>
  w.run(w.ana.actor, async (view) => {
    const [one] = await w.world.runtime.operationGateway.proposeChoices(view, {
      entityId: entity(JOB),
      fieldId: CAUSE,
      company: COMPANY,
      same: [{ [ON]: machine }],
    });
    return one ? [one.value, one.times] : null;
  });
const pressOf = async (
  w: World,
  rowId: string,
  company: string = COMPANY,
): Promise<StepPress> => ({
  ...(await pageOf(w)),
  company,
  recordId: null,
  rowId,
});

/** Saved by a form that sends every field, with another name alone. */
const savedAgain = async (w: World, id: string) => {
  const record = (await w.get(w.ana, JOB, id))!;
  const done = await w.act(w.ana, JOB, 'update', id, {
    patch: {
      [field(`${JOB}_name`)]: 'Renamed',
      [CAUSE]: record.values[CAUSE],
    },
  });
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
};
/** Where a job is stored, its cause and the words beside it. */
const stored = async (w: World, id: string) => {
  const { rows: tables } = await w.admin.query<{ name: string }>(
    `SELECT format('%I', table_name) AS name FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`,
  );
  for (const { name: table } of tables) {
    const { rows } = await w.admin.query<{ row: Record<string, unknown> }>(
      `SELECT to_jsonb(t) AS row FROM north_star_module.${table} t WHERE record_id = $1`,
      [id],
    );
    if (!rows[0]) continue;
    const named = (value: string) =>
      `"${Object.entries(rows[0]!.row).find((one) => one[1] === value)![0]}"`;
    const { rows: own } = await w.admin.query<{ columns: string }>(
      `SELECT string_agg(quote_ident(column_name), ', ') AS columns FROM information_schema.columns
        WHERE table_schema = 'north_star_module' AND format('%I', table_name) = $1 AND is_generated = 'NEVER'`,
      [table],
    );
    return {
      table,
      columns: own[0]!.columns,
      cause: named('Wear'),
      words: named(CHOSEN),
    };
  }
  throw new Error('the job is not stored');
};

test('a company reads what was chosen before, forgets one, and is told what comes next', async () => {
  const w = await world();
  const press = engineGateway(w.world.runtime);
  const machine = await w.made(MACHINE, { name: 'Lathe' });
  const job = (cause: string, technician = w.ana.worker) =>
    w.made(JOB, { name: 'Job', value: '1', cause }, { machine, technician });
  await job('Wear', w.ben.worker);
  await job('Wear');
  const last = await job('Oil');
  const about = async (who = w.ana) =>
    (await rowsOf(w, who))
      .filter(({ same }) => same.includes('Lathe'))
      .map(({ choice, times, by, next }) => [choice, times, by, next])
      .sort();
  assert.deepEqual(await about(), [
    ['Oil', 1, 'Ana Ruiz', 'true'],
    ['Wear', 2, 'Ana Ruiz', 'false'],
  ]);
  // Kept to his own records, Ben is told what stands on those.
  assert.deepEqual(await about(w.ben), [['Wear', 1, 'Ana Ruiz', 'true']]);
  assert.deepEqual(await rowsOf(w, w.ana, w.companyB), []);

  const oil = (await rowsOf(w, w.ana)).find(({ choice }) => choice === 'Oil')!;
  const at = await pressOf(w, oil.rowId);
  const look = (who: Person, on = at) =>
    w.run(who.actor, (view) => press.read(view, on, {}));
  const seen = await look(w.ana);
  assert.equal(seen?.kind, 'review', JSON.stringify(seen));
  const review = seen as Extract<typeof seen, { kind: 'review' }>;
  assert.deepEqual(
    partOf(review, 'facts').rows.map(({ label, value }) => [label, value]),
    [
      ['Machine', 'Lathe'],
      ['What was chosen', 'Oil'],
      ['How often', String(partOf(review, 'facts').rows.at(-1)!.value)],
    ],
  );
  assert.match(
    partOf(review, 'follows').sentences.join(' '),
    /stays as it is\..*Then “Wear” is proposed\. It counts for everybody/u,
  );
  // Not for who sees only a part, and not in the other company.
  const his = (await rowsOf(w, w.ben))[0]!;
  assert.notEqual(
    (await look(w.ben, await pressOf(w, his.rowId)))?.kind,
    'review',
    'who sees only their own may forget for everybody',
  );
  assert.notEqual(
    (await look(w.ana, await pressOf(w, oil.rowId, w.companyB)))?.kind,
    'review',
  );
  const before = await w.get(w.ana, JOB, last);
  const all = await rowsOf(w, w.ana);
  const key = randomUUID();
  const yes = () =>
    w.run(w.ana.actor, (view) => press.agree(view, at, {}, review, key));
  const done = await yes();
  assert.equal(done?.kind, 'done', JSON.stringify(done));
  assert.match(
    (done as unknown as { says: string[] }).says.join(' '),
    /“Oil” is forgotten when “Machine” was Lathe\. No record was changed\. “Wear” is proposed now\./u,
  );
  assert.deepEqual(await proposed(w, machine), ['Wear', 2]);
  assert.deepEqual(await about(), [['Wear', 2, 'Ana Ruiz', 'true']]);
  assert.deepEqual(await w.get(w.ana, JOB, last), before);
  // No row is left behind, not even an empty one.
  const left = await rowsOf(w, w.ana);
  assert.deepEqual(
    left.map(({ rowId }) => rowId).sort(),
    all
      .map(({ rowId }) => rowId)
      .filter((rowId) => rowId !== oil.rowId)
      .sort(),
    'what was forgotten stays as an empty row',
  );
  assert.ok(left.every(({ choice }) => choice));
  // Saved again in a form that sends all fields, it is not chosen again.
  await savedAgain(w, last);
  assert.deepEqual(await proposed(w, machine), ['Wear', 2]);
  assert.equal((await rowsOf(w, w.ana)).length, left.length);
  // The same form again does nothing more.
  const again = await yes();
  assert.match(JSON.stringify(again), /forgotten already/u);
  const { rows } = await w.admin.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM platform.choice_memory_forgotten',
  );
  assert.equal(rows[0]!.n, 1, 'one form forgot twice');
  // Chosen again, it counts again, from there on.
  await job('oil');
  await job('Oil');
  assert.deepEqual(await proposed(w, machine), ['Oil', 1]);
  assert.equal((await rowsOf(w, w.ana)).length, left.length + 2);
});

test('what was chosen again since the page was read is not forgotten', async () => {
  const w = await world();
  const press = engineGateway(w.world.runtime);
  const machine = await w.made(MACHINE, { name: 'Press' });
  const job = () =>
    w.made(
      JOB,
      { name: 'Job', value: '1', cause: 'Dust' },
      { machine, technician: w.ana.worker },
    );
  await job();
  const row = (await rowsOf(w, w.ana)).find(({ same }) =>
    same.includes('Press'),
  )!;
  const at = await pressOf(w, row.rowId);
  const seen = (await w.run(w.ana.actor, (view) =>
    press.read(view, at, {}),
  )) as { kind: string; digest: string; proof: string | null };
  assert.equal(seen.kind, 'review', JSON.stringify(seen));
  await w.made(
    JOB,
    { name: 'Job', value: '1', cause: 'Heat' },
    { machine, technician: w.ana.worker },
  );
  await job();
  const answer = await w.run(w.ana.actor, (view) =>
    press.agree(view, at, {}, seen),
  );
  assert.notEqual(answer?.kind, 'done', JSON.stringify(answer));
  assert.deepEqual(await proposed(w, machine), ['Dust', 2]);
});

test('a type every company shares has one memory: forgotten in one, it is in the other too', async () => {
  const w = await world();
  const press = engineGateway(w.world.runtime);
  for (const group of ['Soft', 'Hard']) {
    const made = await w.invokeAs(w.ana, `${KIND}_create`, {
      recordId: randomUUID(),
      values: {
        [field(`${KIND}_name`)]: 'Pine',
        [field(`${KIND}_group`)]: group,
      },
      relations: {},
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  }
  const next = (company: string) =>
    w.run(w.ana.actor, async (view) => {
      const [one] = await w.world.runtime.operationGateway.proposeChoices(
        view,
        {
          entityId: entity(KIND),
          fieldId: field(`${KIND}_group`),
          company,
          same: [{ [field(`${KIND}_name`)]: 'pine' }],
        },
      );
      return one?.value;
    });
  assert.equal(await next(w.companyB), 'Hard');
  const row = (await rowsOf(w, w.ana)).find(({ choice }) => choice === 'Hard')!;
  const at = await pressOf(w, row.rowId);
  const seen = (await w.run(w.ana.actor, (view) =>
    press.read(view, at, {}),
  )) as { kind: string; digest: string; proof: string | null };
  assert.match(JSON.stringify(seen), /for everybody, in every company/u);
  const done = await w.run(w.ana.actor, (view) =>
    press.agree(view, at, {}, seen),
  );
  assert.equal(done?.kind, 'done', JSON.stringify(done));
  assert.equal(await next(COMPANY), 'Soft');
  assert.equal(await next(w.companyB), 'Soft');
});

test('without one list, each in turn, no other choice', async () => {
  const w = await world();
  const { asked, away } = await oneListAway({
    admin: w.admin,
    gateway: w.world.runtime.queryGateway,
    run: (work) => w.run(w.ana.actor, (view) => work(view as never)),
    company: COMPANY,
  });
  assert.ok(asked.includes('northstar.choices:source.remembered'));
  assert.ok(away > 0);
});

test('a choice only the program wrote is no row, and one too far back says so', async () => {
  const w = await world();
  const machine = await w.made(MACHINE, { name: 'Drill' });
  const job = (cause: string) =>
    w.made(
      JOB,
      { name: 'Job', value: '1', cause },
      { machine, technician: w.ana.worker },
    );
  const drill = async () =>
    (await rowsOf(w, w.ana))
      .filter(({ same }) => same.includes('Drill'))
      .map(({ choice, next }) => [choice, next])
      .sort();
  const dust = await job('Dust');
  const wear = await job('Wear');
  const oil = await job('Oil');
  const { table, cause, words, columns } = await stored(w, wear);
  const asAdmin = async (sql: string, values: unknown[]) => {
    const client = await w.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      await client.query(sql, values);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  // As the assistant wrote it before the field remembered: without words.
  await asAdmin(
    `UPDATE platform.trust_action_invocations SET channel = 'AGENT'
      WHERE invocation_id IN (SELECT invocation_id FROM platform.trust_business_change_documents WHERE record_id = $1)`,
    [oil],
  );
  await asAdmin(
    `UPDATE north_star_module.${table} SET ${words} = NULL WHERE record_id = $1`,
    [oil],
  );
  assert.deepEqual(await drill(), [
    ['Dust', 'false'],
    ['Wear', 'true'],
  ]);
  // Whether the oil still counts is looked up only while the list has time;
  // after it nothing is shown, not a part. So too for the words of the rows.
  const reader = engineSourceReader(CHOICES_PROVIDER) as {
    source: NonNullable<ReturnType<typeof engineSourceReader>['source']>;
  };
  const { source } = reader;
  const late = { code: 'SOURCE_LIST_TOO_MANY' };
  try {
    reader.source = (at, ...rest) =>
      source({ ...at, remaining: () => 1 }, ...rest);
    await assert.rejects(rowsOf(w, w.ana), late, 'the rows took any time');
    let left = 5_000;
    reader.source = async (at, ...rest) => {
      const found = await source({ ...at, remaining: () => left }, ...rest);
      left = 1;
      return found;
    };
    await assert.rejects(rowsOf(w, w.ana), late, 'the words took any time');
  } finally {
    reader.source = source;
  }
  // More than 2,000 with the same machine, all from before changes were kept.
  await asAdmin(
    `INSERT INTO north_star_module.${table} (${columns})
     SELECT ${columns} FROM (
       SELECT (jsonb_populate_record(t, to_jsonb(t) || jsonb_build_object(
                'record_id', gen_random_uuid(), '${cause.slice(1, -1)}', 'Rust'))).*
         FROM north_star_module.${table} t, generate_series(1, 2001) WHERE t.record_id = $1) x`,
    [wear],
  );
  await w.admin.query('ANALYZE');
  assert.deepEqual(await proposed(w, machine), ['Wear', 1]);
  assert.deepEqual(await drill(), [
    ['Dust', 'false'],
    ['Oil (too far back: not counted and not proposed)', 'false'],
    ['Rust (too far back: not counted and not proposed)', 'false'],
    ['Wear', 'true'],
  ]);
  // Among so many too, a form that sends all fields chooses nothing.
  await savedAgain(w, dust);
  assert.deepEqual(await proposed(w, machine), ['Wear', 1]);
});
