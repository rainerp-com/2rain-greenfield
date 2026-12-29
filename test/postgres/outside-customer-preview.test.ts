// postgres-suite: postgres-851 (estimate 170 s)
/**
 * OUTSIDE-1, the customer: what staff see in the preview of a page as one
 * customer, over HTTP, beside what that customer reads of the same records on
 * the customers' own login, on the tables as an installation makes them. And
 * the application's own "Archive" ends an access. The record types are made up.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import { OTHERS_LINES_LEFT_OUT } from '../../packages/canonical-model/src/outside-view.js';
import {
  ASKED,
  FOR,
  HOUSE,
  JOB,
  JOBS,
  KEEPER,
  MACHINE,
  MACHINES,
  NUMBER,
  OWNER,
  PAID,
  PLACE,
  RATE,
  TASK,
  USED,
  WHAT,
  WHERE,
  WITH,
} from '../helpers/outside-customer-world.js';
import type { Json } from '../helpers/outside-door-world.js';
import { photo } from '../helpers/made-pictures.js';
import { outsidePictureLooks } from '../../packages/postgres-provider/src/outside-pictures.js';
import { putPicture } from '../helpers/outside-pictures-world.js';
import {
  CHANGES_OF_WHOLE,
  HOURS_BILLED,
  JOB_AT,
  MACHINE_AT,
  RESULT,
  WHOLE,
  wholeColumn as column,
  wholeShop,
  wholeTable as table,
} from '../helpers/outside-whole-world.js';
import type { OneRecord } from '../helpers/outside-lines-world.js';
import {
  asRead,
  NONE,
  previewed,
  previewWorld,
} from '../helpers/outside-preview-world.js';
import { COMPANY } from '../helpers/role-reads-world.js';
import {
  entity,
  field,
  roleReadsRelease,
} from '../helpers/role-reads-fixture.js';

let w: Awaited<ReturnType<typeof previewWorld>>;
before(async () => {
  w = await previewWorld(
    'outside-customer-preview',
    roleReadsRelease(...CHANGES_OF_WHOLE),
    wholeShop.design,
    'customer',
  );
});
after(async () => {
  await w?.app.close();
  await w?.cleaner.end();
});

/** Somebody who was let in for this customer and is signed in. */
const signedIn = async (customer: string) => {
  const at = [w.tenant, w.environment, COMPANY];
  const { rows } = await w.admin.query<{ id: string }>(
    `INSERT INTO platform.contact_accounts(tenant_id,environment_id,company_id,contact_type,contact_id,user_handle)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING account_id AS id`,
    [...at, entity(HOUSE), customer, randomBytes(32)],
  );
  const account = rows[0]!.id;
  const credential = randomBytes(16).toString('base64url');
  await w.admin.query(
    `INSERT INTO platform.contact_credentials SELECT $1,$2,$3,$4,1,r.restore_generation,$5,'\\x01',0,false
       FROM platform.contact_realms r WHERE (r.tenant_id,r.environment_id)=($1,$2)`,
    [...at, account, credential],
  );
  await w.admin.query(
    `INSERT INTO platform.outside_accesses(tenant_id,environment_id,company_id,account_id,customer_type,customer_id,restore_generation,given_by)
     SELECT $1,$2,$3,$4,$5,$6,r.restore_generation,$7 FROM platform.contact_realms r WHERE (r.tenant_id,r.environment_id)=($1,$2)`,
    [...at, account, entity(HOUSE), customer, w.owner.principalId],
  );
  const { rows: made } = await w.admin.query<{ key: Buffer }>(
    'SELECT platform.customer_session_start($1) AS key',
    [credential],
  );
  assert.ok(made[0]!.key);
  return { account, key: made[0]!.key };
};
const reads = async (key: Buffer, view: string, record: string) =>
  (
    await w.reader.query<{ seen: OneRecord | null }>(
      'SELECT platform.customer_record($1,$2,$3,$4) AS seen',
      [w.door, key, view, record],
    )
  ).rows[0]!.seen;
const put = async (local: string, id: string, of: string, value: unknown) => {
  const { rowCount } = await w.admin.query(
    `UPDATE north_star_module."${table(local).physicalTableName}" SET "${column(local, of)}"=$2 WHERE record_id=$1`,
    [id, value],
  );
  assert.equal(rowCount, 1);
};
/** So many lines more like this one, of nobody, with other numbers. */
const copies = async (line: string, count: number) => {
  const of = `north_star_module."${table(TASK).physicalTableName}"`;
  const { rows } = await w.admin.query<{ name: string }>(
    `SELECT attname AS name FROM pg_attribute WHERE attrelid='${of}'::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`,
  );
  const said: Record<string, string> = {
    record_id: 'gen_random_uuid()',
    [column(TASK, PAID)]: 'NULL',
    [column(TASK, WHAT)]: "'Copied'",
    [column(TASK, NUMBER)]: 'n + CASE WHEN n < 50 THEN 0 ELSE 1 END',
  };
  const { rowCount } = await w.admin.query(
    `INSERT INTO ${of} (${rows.map(({ name }) => `"${name}"`).join(',')})
     SELECT ${rows.map(({ name }) => said[name] ?? `l."${name}"`).join(',')} FROM ${of} l, generate_series(1,$2::int) n WHERE l.record_id=$1`,
    [line, count],
  );
  assert.equal(rowCount, count);
};
/** A record of a kind that all companies share. */
const shared = async (local: string, name: string) => {
  const recordId = randomUUID();
  const made = await w.invokeAs(w.ana, `${local}_create`, {
    recordId,
    values: { [field(`${local}_name`)]: name },
    relations: {},
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return recordId;
};
const finish = async (id: string) => {
  const operation = (wholeShop.design.operations as Json[]).find(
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

test('the preview as one customer shows staff what that customer reads', async () => {
  const [a, b] = [
    await shared(HOUSE, 'Family A'),
    await shared(HOUSE, 'Family B'),
  ];
  const yard = await shared(PLACE, 'Yard');
  const machines: Record<string, string> = {};
  for (const [name, owner, keeper] of [
    ['Owned by A', a, null],
    ['Kept by A', null, a],
    ['A and A', a, a],
    ['Owned by B', b, null],
    ['A and B', a, b],
    ['B and A', b, a],
    ['Of nobody', null, null],
    ['Sold', a, null],
  ] as const) {
    const id = await w.made(MACHINE, { name });
    if (owner) await put(MACHINE, id, OWNER, owner);
    if (keeper) await put(MACHINE, id, KEEPER, keeper);
    machines[name] = id;
  }
  const jobs: [string, string, string][] = [];
  for (const [name, machine] of [
    ...Object.entries(machines),
    ['No machine', null],
  ] as const) {
    const id = await w.made(JOB, { name, value: '80' }, { household: a });
    if (machine) await put(JOB, id, WITH, machine);
    for (const [at, asked] of [a, b, null].entries()) {
      const line = await w.made(
        TASK,
        { line_number: String(at + 1), what: `Task ${String(at)}`, hours: '1' },
        { parent: id },
      );
      if (machine) await put(TASK, line, USED, machine);
      if (asked) await put(TASK, line, ASKED, asked);
      if (at === 0) {
        await put(TASK, line, WHERE, yard);
        await put(TASK, line, RATE, '45.50');
      }
    }
    await finish(id);
    jobs.push([name, id, a]);
  }
  // A record that is linked to is not archived by its button.
  await w.admin.query(
    `UPDATE north_star_module."${table(MACHINE).physicalTableName}" SET archived_at=now() WHERE record_id=$1`,
    [machines.Sold],
  );
  const { key } = await signedIn(a);
  const told: Record<string, unknown> = {};
  for (const [name, id] of jobs) {
    const { html, ...preview } = await previewed(w.app.baseUrl, JOBS, id, a);
    const seen = await reads(key, JOBS, id);
    assert.ok(seen, name);
    assert.deepEqual(preview, asRead(seen), name);
    assert.doesNotMatch(
      html,
      /Not shown to you|not everything is shown/u,
      name,
    );
    assert.doesNotMatch(html, /Family B/u, name);
    told[name] = Object.fromEntries(preview.values)['Machine · Name'];
  }
  // Lines that name another customer: one of three above; here all of them, and
  // one beside a hundred. The customer reads that there are more, and no more
  // than that; staff read why.
  const [onlyB, hundred] = [
    await w.made(JOB, { name: 'All asked by B', value: '1' }, { household: a }),
    await w.made(JOB, { name: 'A hundred', value: '1' }, { household: a }),
  ];
  for (const id of [onlyB, hundred]) {
    const line = await w.made(
      TASK,
      { line_number: '50', what: 'For the other', hours: '1' },
      { parent: id },
    );
    await put(TASK, line, PAID, b);
    if (id === hundred) await copies(line, 100);
    await finish(id);
    const { html, ...preview } = await previewed(w.app.baseUrl, JOBS, id, a);
    assert.deepEqual(preview, asRead((await reads(key, JOBS, id))!));
    assert.deepEqual(
      [preview.lines.length, preview.more],
      [id === hundred ? 100 : 0, true],
    );
    assert.doesNotMatch(html, /For the other|There are no lines/u);
    assert.ok(html.includes(OTHERS_LINES_LEFT_OUT));
  }
  // And it is no comparison of nothing with nothing.
  assert.deepEqual(told, {
    'Owned by A': 'Owned by A',
    'Kept by A': 'Kept by A',
    'A and A': 'A and A',
    'Owned by B': NONE,
    'A and B': NONE,
    'B and A': NONE,
    'Of nobody': NONE,
    Sold: NONE,
    'No machine': NONE,
  });
  const first = await previewed(w.app.baseUrl, JOBS, jobs[0]![1], a);
  assert.deepEqual(
    first.lines.map((line) => Object.fromEntries(line)),
    [
      ['Task 0', '45.5', 'Yard', 'Family A'],
      ['Task 2', '–', NONE, NONE],
    ].map(([what, rate, place, asked]) => ({
      What: what,
      Rate: rate,
      'Used machine · Name': 'Owned by A',
      'Place · Name': place,
      'Asked by · Name': asked,
    })),
  );
  assert.equal(first.more, true);
  // A view without a stage and without a yes, and which records both show.
  const { rows } = await w.reader.query<{ seen: { records: OneRecord[] } }>(
    'SELECT platform.customer_records($1,$2,$3,NULL) AS seen',
    [w.door, key, MACHINES],
  );
  const theirs = new Set(rows[0]!.seen.records.map(({ id }) => id));
  assert.equal(theirs.size, 3);
  for (const id of Object.values(machines)) {
    const answer = await fetch(
      `${w.app.baseUrl}/?${new URLSearchParams({ outside: MACHINES, company: COMPANY, customer: a, record: id }).toString()}`,
      { headers: { cookie: 'northstar-demo-actor=manager' } },
    );
    await answer.text();
    assert.equal(answer.status === 200, theirs.has(id), id);
    if (!theirs.has(id)) continue;
    const { html, ...preview } = await previewed(
      w.app.baseUrl,
      MACHINES,
      id,
      a,
    );
    assert.ok(html);
    assert.deepEqual(
      [preview.name, preview.values],
      ((one) => [one.name, one.values])(
        asRead((await reads(key, MACHINES, id))!),
      ),
    );
  }
});

test('“Archive” of the application ends the access in that commit, and “Restore” gives nothing back', async () => {
  const house = await shared(HOUSE, 'Family C');
  const { account, key } = await signedIn(house);
  const asks = async () =>
    (
      await w.reader.query<{ seen: unknown }>(
        'SELECT platform.customer_records($1,$2,$3,NULL) AS seen',
        [w.door, key, JOBS],
      )
    ).rows[0]!.seen;
  const reason = async () =>
    (
      await w.admin.query<{ reason: string | null }>(
        'SELECT end_reason AS reason FROM platform.outside_accesses WHERE account_id=$1',
        [account],
      )
    ).rows[0]!.reason;
  assert.deepEqual(await asks(), { records: [], more: false });
  for (const [at, verb] of ['archive', 'restore'].entries()) {
    const done = await w.invokeAs(w.ana, `${HOUSE}_${verb}`, {
      recordId: house,
      expectedRevision: at + 1,
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    assert.equal(await reason(), 'archived', verb);
    assert.equal(await asks(), null, verb);
  }
});

test('a picture, an address, lines and links of one view read the same for staff as for that customer', async () => {
  const [a, b] = [
    await shared(HOUSE, 'Family D'),
    await shared(HOUSE, 'Family E'),
  ];
  const { key } = await signedIn(a);
  const { key: other } = await signedIn(b);
  const at = (text: string) => ({
    schemaVersion: 'northstar.address-value/v1',
    text,
  });
  const made = async (
    local: string,
    values: Record<string, unknown>,
    links: Record<string, string> = {},
  ) => {
    const recordId = randomUUID();
    const result = await w.invokeAs(w.ana, `${local}_create`, {
      recordId,
      legalEntityId: COMPANY,
      values,
      relations: links,
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return recordId;
  };
  const ids: Record<string, string> = {};
  for (const [name, customer, owner] of [
    ['of A', a, a],
    ['of A with a machine of B', a, b],
    ['of B', b, b],
  ] as const) {
    const machine = await made(MACHINE, {
      [field(`${MACHINE}_name`)]: 'Crane',
      [MACHINE_AT]: at('Yard 3, Northtown'),
    });
    await put(MACHINE, machine, OWNER, owner);
    const id = await made(
      JOB,
      {
        [field(`${JOB}_name`)]: 'Mast',
        [field(`${JOB}_value`)]: '80',
        [HOURS_BILLED]: '7.5',
        [JOB_AT]: at('1 Test Street, Northtown'),
      },
      { [FOR]: customer, [WITH]: machine },
    );
    for (const [n, asked] of [null, a, b].entries()) {
      const line = await w.made(
        TASK,
        { line_number: String(n + 1), what: `Task ${String(n)}`, hours: '1' },
        { parent: id },
      );
      await put(TASK, line, USED, machine);
      if (asked) await put(TASK, line, ASKED, asked);
    }
    await finish(id);
    await putPicture(
      w.admin,
      { tenantId: w.tenant, environmentId: w.environment },
      RESULT,
      {
        record: id,
        bytes: photo(80, 60),
        scope: COMPANY,
        by: w.ana.principal,
      },
    );
    ids[name] = id;
  }
  const looks = outsidePictureLooks(w.cleaner);
  for (let n = 0; n < 8; n += 1) assert.deepEqual((await looks()).failed, []);
  const small = async (session: Buffer, record: string) =>
    (
      await w.reader.query<{ copy: Buffer | null }>(
        'SELECT platform.customer_picture($1,$2,$3,$4,$5) AS copy',
        [w.door, session, WHOLE, record, RESULT.name],
      )
    ).rows[0]!.copy;
  for (const name of ['of A', 'of A with a machine of B']) {
    const id = ids[name]!;
    const { html, ...preview } = await previewed(w.app.baseUrl, WHOLE, id, a);
    const seen = await reads(key, WHOLE, id);
    assert.ok(seen, name);
    assert.deepEqual(
      {
        ...preview,
        values: preview.values.filter(([label]) => label !== 'Result'),
      },
      asRead(seen),
      name,
    );
    assert.deepEqual([preview.lines.length, preview.more], [2, true]);
    assert.equal(
      Object.fromEntries(preview.values)['Machine · Stands at'],
      name === 'of A' ? 'Yard 3, Northtown' : NONE,
    );
    assert.doesNotMatch(html, /Not shown to you|Family E|Task 2/u);
    const pictured = /<img[^>]*src="([^"]*)"/u.exec(html);
    const copy = await small(key, id);
    assert.ok(pictured && copy, name);
    const image = await fetch(
      w.app.baseUrl + pictured[1]!.replaceAll('&amp;', '&'),
      { headers: { cookie: 'northstar-demo-actor=manager' } },
    );
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), copy);
    assert.equal(await small(other, id), null);
  }
  assert.ok(await small(other, ids['of B']!));
  assert.equal(await small(key, ids['of B']!), null);
});
