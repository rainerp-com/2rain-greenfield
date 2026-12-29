// postgres-suite: postgres-851 (estimate 170 s)
/**
 * OUTSIDE-1, the lines: what staff see in the preview of a page for everyone,
 * over HTTP, beside what the visitor's own login reads of the same records, on
 * the tables as an installation makes them. The record types are made up.
 */
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import type { Json } from '../helpers/outside-door-world.js';
import {
  CHARGE,
  CHANGES_OF_LINES,
  column,
  CURRENCY,
  JOB,
  KIND,
  lineShop,
  MACHINE,
  OF_JOB,
  PLACE,
  RATE,
  SIZE,
  table,
  TASK,
  USED,
  VIEW,
  WHERE,
  type OneRecord,
} from '../helpers/outside-lines-world.js';
import {
  asRead,
  LIKE_ID,
  NONE,
  previewed as previewedAt,
  previewWorld,
} from '../helpers/outside-preview-world.js';
import { roleReadsRelease } from '../helpers/role-reads-fixture.js';

const release = roleReadsRelease(...CHANGES_OF_LINES);
let w: Awaited<ReturnType<typeof previewWorld>>;
before(async () => {
  w = await previewWorld(
    'outside-lines-preview',
    release,
    lineShop.design,
    'everyone',
  );
});
after(async () => {
  await w?.app.close();
});
const previewed = (record: string) => previewedAt(w.app.baseUrl, VIEW, record);
const visited = async (record: string) => {
  const { rows } = await w.reader.query<{ seen: OneRecord | null }>(
    'SELECT platform.outside_record($1,$2,$3) AS seen',
    [w.door, VIEW, record],
  );
  const { seen } = rows[0]!;
  assert.ok(seen);
  return asRead(seen);
};

const finish = async (id: string) => {
  const operation = (lineShop.design.operations as Json[]).find(
    (one) => one.label === 'Finish' && String(one.operationId).includes(JOB),
  )!;
  const moved = await w.act(
    w.ana,
    JOB,
    String(operation.operationId).split(`${JOB}_`)[1]!,
    id,
  );
  assert.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
};
/** As staff left it, but for what no form gives. */
const put = async (
  local: string,
  id: string,
  field: string,
  value: unknown,
) => {
  const { rowCount } = await w.admin.query(
    `UPDATE north_star_module."${table(local).physicalTableName}" SET "${column(local, field)}"=$2 WHERE record_id=$1`,
    [id, value],
  );
  assert.equal(rowCount, 1);
};

test('the preview shows staff what the reader gives, line by line and link by link', async () => {
  const digger = await w.made(MACHINE, { name: 'Digger', remark: 'Blue' });
  await put(
    MACHINE,
    digger,
    SIZE,
    'northstar.app:option.custom_machines_size_large',
  );
  const bare = await w.made(MACHINE, { name: 'Pump' });
  const gone = await w.made(MACHINE, { name: 'Sold', remark: 'Broken' });
  const { rows } = await w.admin.query<{ id: string }>(
    `INSERT INTO north_star_module."${table(PLACE).physicalTableName}" (tenant_id,environment_id,record_id,"${column(PLACE, 'northstar.app:field.custom_places_name')}","${column(PLACE, 'northstar.app:field.custom_places_currency')}")
     VALUES ($1,$2,gen_random_uuid(),'Yard','CAD') RETURNING record_id AS id`,
    [w.tenant, w.environment],
  );
  const yard = rows[0]!.id;
  const jobOf = async (
    name: string,
    machine: string | null,
    tasks: readonly (readonly [string, Record<string, unknown>])[],
  ) => {
    const id = await w.made(JOB, { name, value: '80' });
    if (machine) await put(JOB, id, OF_JOB, machine);
    await put(JOB, id, CURRENCY, 'CAD');
    // The last is typed first: the number orders them.
    for (const [at, [what, more]] of [...tasks.entries()].reverse()) {
      const line = await w.made(
        TASK,
        { line_number: String(at + 1), what, hours: '1' },
        { parent: id },
      );
      for (const [key, value] of Object.entries(more))
        await put(TASK, line, key, value);
    }
    await finish(id);
    return id;
  };
  const full = await jobOf('Fence', digger, [
    [
      'Dig',
      {
        [USED]: digger,
        [WHERE]: yard,
        [RATE]: '45.50',
        [CHARGE]: '9.90',
        [KIND]: 'northstar.app:option.custom_jobs_lines_kind_repair',
      },
    ],
    ['Posts', { [USED]: gone, [CHARGE]: '100' }],
    ['By hand', {}],
  ]);
  const like = await w.made(MACHINE, {
    name: 'Saw',
    remark: 'shop.north:gate',
  });
  const cases = {
    full,
    'a machine without a remark': await jobOf('Gate', bare, []),
    'a machine that was sold': await jobOf('Roof', gone, [['Tiles', {}]]),
    'no machine': await jobOf('Path', null, [['Sweep', { [WHERE]: yard }]]),
    'many lines': await jobOf(
      'Wall',
      digger,
      Array.from({ length: 101 }, (_, n) => [`Stone ${String(n + 1)}`, {}]),
    ),
  };
  const archived = await w.act(w.ana, MACHINE, 'archive', gone).then(
    ({ outcome }) => outcome,
    () => 'refused',
  );
  // A record that is linked to is not archived by its button; an import or an
  // older release leaves such a one.
  if (archived !== 'succeeded') {
    const { rowCount } = await w.admin.query(
      `UPDATE north_star_module."${table(MACHINE).physicalTableName}" SET archived_at=now() WHERE record_id=$1`,
      [gone],
    );
    assert.equal(rowCount, 1);
  }
  // The reader leaves such a text out, and the preview says so in its place.
  const texts = await jobOf('Shed', like, [['shop.north:gate', {}]]);
  const beside = await previewed(texts);
  const visitors = await visited(texts);
  assert.deepEqual(beside.values.at(-1), ['Machine · Remark', LIKE_ID]);
  assert.deepEqual(beside.lines[0]![0], ['What', LIKE_ID]);
  assert.doesNotMatch(beside.html.replaceAll(LIKE_ID, ''), /shop\.north/u);
  const told = (row: readonly unknown[][]) =>
    row.filter(([, text]) => text !== LIKE_ID);
  assert.deepEqual(
    [told(beside.values), beside.lines.map(told)],
    [visitors.values, visitors.lines],
  );
  for (const [what, id] of Object.entries(cases)) {
    const { html, ...preview } = await previewed(id);
    assert.deepEqual(preview, await visited(id), what);
    assert.doesNotMatch(
      html,
      /Not shown to you|not everything is shown/u,
      what,
    );
  }
  // And it is no comparison of nothing with nothing.
  const seen = await previewed(full);
  assert.deepEqual(seen.lines, [
    [
      ['What', 'Dig'],
      ['Used machine · Name', 'Digger'],
      ['Rate', '45.5'],
      ['Charge', '9.9 CAD'],
      ['Kind', 'Repair'],
      ['Place · Name', 'Yard'],
    ],
    [
      ['What', 'Posts'],
      ['Used machine · Name', NONE],
      ['Rate', '–'],
      ['Charge', '100 CAD'],
      ['Kind', '–'],
      ['Place · Name', NONE],
    ],
    [
      ['What', 'By hand'],
      ['Used machine · Name', NONE],
      ['Rate', '–'],
      ['Charge', '–'],
      ['Kind', '–'],
      ['Place · Name', NONE],
    ],
  ]);
  assert.deepEqual(seen.values.at(-1), ['Machine · Remark', 'Blue']);
  assert.deepEqual(
    [(await previewed(cases['many lines'])).lines.length, NONE],
    [100, (await previewed(cases['a machine that was sold'])).name],
  );
});
