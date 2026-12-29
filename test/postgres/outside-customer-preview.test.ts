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

import {
  ASKED,
  CHANGES_FOR_CUSTOMERS,
  column,
  customerShop,
  HOUSE,
  JOB,
  JOBS,
  KEEPER,
  MACHINE,
  MACHINES,
  OWNER,
  PLACE,
  RATE,
  table,
  TASK,
  USED,
  WHERE,
  WITH,
} from '../helpers/outside-customer-world.js';
import type { Json } from '../helpers/outside-door-world.js';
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
    roleReadsRelease(...CHANGES_FOR_CUSTOMERS),
    customerShop.design,
    'customer',
  );
});
after(async () => {
  await w?.app.close();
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
  const operation = (customerShop.design.operations as Json[]).find(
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
      ['Task 1', '–', NONE, NONE],
      ['Task 2', '–', NONE, NONE],
    ].map(([what, rate, place, asked]) => ({
      What: what,
      Rate: rate,
      'Used machine · Name': 'Owned by A',
      'Place · Name': place,
      'Asked by · Name': asked,
    })),
  );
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
