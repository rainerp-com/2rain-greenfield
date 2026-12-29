// postgres-suite: postgres-851 (estimate 170 s)
/**
 * OUTSIDE-1, the lines: what staff see in the preview of a page for everyone,
 * over HTTP, beside what the visitor's own login reads of the same records, on
 * the tables as an installation makes them. The record types are made up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import pg from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';
import {
  OUTSIDE_DOOR_DECISION,
  writeOutsideNotes,
} from '../../packages/postgres-provider/src/outside-door.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { DOCUMENT_PERMISSIONS } from '../../packages/canonical-model/src/documents.js';
import { outsidePictureLooks } from '../../packages/postgres-provider/src/outside-pictures.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Json } from '../helpers/outside-door-world.js';
import {
  CHARGE,
  CURRENCY,
  JOB,
  JOB_NAME,
  KIND,
  MACHINE,
  NAME,
  OF_JOB,
  PLACE,
  RATE,
  SIZE,
  TASK,
  USED,
  VIEW,
  WHERE,
  type OneRecord,
  type Part,
} from '../helpers/outside-lines-world.js';
import {
  ALL_VIEW,
  CHANGES_OF_PARTS,
  JOB_AT,
  MACHINE_AT,
  partColumn as column,
  partShop,
  partTable as table,
  RESULT,
} from '../helpers/outside-parts-world.js';
import { putPicture } from '../helpers/outside-pictures-world.js';
import { photo } from '../helpers/made-pictures.js';
import { roleReadsRelease } from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { decisionDesk, signedIn } from '../helpers/standing-authority.js';

const release = roleReadsRelease(...CHANGES_OF_PARTS);
let w: Awaited<ReturnType<typeof roleReadsWorldOf>>;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
let visitor: pg.Client;
let door: string;
let cleaner: pg.Pool;
before(async () => {
  w = await roleReadsWorldOf('outside-lines-preview', release);
  const { admin } = w;
  const scope = { tenantId: w.tenant, environmentId: w.environment };
  const at = [scope.tenantId, scope.environmentId];
  const url = new URL(w.world.databaseUrl);
  const connection = {
    host: url.hostname,
    port: Number(url.port),
    database: url.pathname.slice(1),
  };
  await admin.query(
    `INSERT INTO platform.staff_relying_parties(tenant_id,environment_id,rp_id,identity_origin,application_origin)
     VALUES ($1,$2,'localhost','https://localhost:6100','https://erp.localhost:6101') ON CONFLICT DO NOTHING`,
    at,
  );
  await admin.query(
    "INSERT INTO platform.contact_realms VALUES ($1,$2,'https://door.test','door.test',gen_random_uuid())",
    at,
  );
  await recordStaffKinds(admin, scope, true, {
    kinds: ['outsideDoor'],
    ruling: 'test ruling: the owner on outsideDoor',
  });
  const owner = await signedIn(admin, scope);
  await admin.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT $1,$2,r.role_id,g->>0,g->>1 FROM platform.current_policy_roles r, jsonb_array_elements($3) g
      WHERE (r.tenant_id,r.environment_id,r.role_key)=($1,$2,'staff-owner')`,
    [
      ...at,
      JSON.stringify([
        ...(partShop.design.permissions as Json[]).map((one) => [
          one.permissionId,
          (one.resource as Json).targetId,
        ]),
        ...[DOCUMENT_PERMISSIONS.view, DOCUMENT_PERMISSIONS.download].map(
          (right) => [right, 'northstar.documents:resource.attachments'],
        ),
      ]),
    ],
  );
  const login = (user: string) => new pg.Pool({ ...connection, user, max: 2 });
  const [verifier, runtime] = [
    login('north_star_activation_verifier'),
    login('north_star_runtime'),
  ];
  const desk = decisionDesk(connection, scope, {
    kind: OUTSIDE_DOOR_DECISION,
    outcome: 'open',
  });
  try {
    const written = await writeOutsideNotes(
      verifier,
      runtime,
      owner.context,
      async () => partShop.design,
    );
    assert.equal(written, 1);
    door = await withTrustedRequestTransaction(
      runtime,
      owner.context,
      async (client) =>
        (
          await client.query<{ door: string }>(
            "SELECT platform.outside_door_prepare($1,'everyone') AS door",
            [COMPANY],
          )
        ).rows[0]!.door,
    );
    await desk.sign(owner, COMPANY, door);
  } finally {
    await Promise.all([verifier.end(), runtime.end(), desk.close()]);
  }
  visitor = new pg.Client({ ...connection, user: 'north_star_visitor' });
  // The database is stopped before the hook below runs.
  visitor.on('error', () => undefined);
  await visitor.connect();
  cleaner = login('north_star_workflow_worker');
  cleaner.on('error', () => undefined);
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
  });
});
after(async () => {
  await app?.close();
  await cleaner?.end();
});

const NONE = 'Not available';
const LIKE_ID =
  'Left out for people outside: it looks like an internal ID, such as “shop.north:gate”';
/** As the page words a value of the reader: 9.90 and 9.9 are one number. */
const plain = (text: string) =>
  text.replace(/(\.\d*?)0+(?=$| )/u, '$1').replace(/\.(?=$| )/u, '');
const saying = (part: Part & { readonly unit?: string }) => {
  if (part.notAvailable) return NONE;
  if (part.value === null) return '–';
  if (typeof part.value === 'boolean') return part.value ? 'Yes' : 'No';
  return plain([part.value, part.unit].filter(Boolean).join(' '));
};
const clean = (html: string) =>
  plain(
    html
      .replaceAll(/<[^>]*>/gu, '')
      .replaceAll('&amp;', '&')
      .trim(),
  );
/** What the preview shows of one record of the view: its name, its other
 * values and its lines, each by its label. */
async function previewed(record: string, view = VIEW) {
  const answer = await fetch(
    `${app.baseUrl}/?${new URLSearchParams({ outside: view, company: COMPANY, record }).toString()}`,
    { headers: { cookie: 'northstar-demo-actor=manager' } },
  );
  const html = await answer.text();
  assert.equal(answer.status, 200, html.slice(0, 400));
  const [own, lines = ''] = html.split('data-outside-part="lines"');
  const cells = (row: string, tag: string) =>
    [...row.matchAll(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, 'gu'))].map(
      ([, cell]) => clean(cell!),
    );
  const heads = cells(lines, 'th');
  return {
    name: clean(/<h1>(.*?)<\/h1>/u.exec(own!)![1]!),
    values: [...own!.matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/gu)].map(
      ([, label, value]) => [clean(label!), clean(value!)],
    ),
    title: cells(lines, 'h2')[0],
    lines: [...lines.matchAll(/<tr>(<td>.*?)<\/tr>/gu)].map(([, row]) =>
      cells(row!, 'td').map((value, n) => [heads[n], value]),
    ),
    more: lines.includes('There are more. Ask us.'),
    html,
  };
}
const visited = async (record: string, view = VIEW) => {
  const { rows } = await visitor.query<{ seen: OneRecord | null }>(
    'SELECT platform.outside_record($1,$2,$3) AS seen',
    [door, view, record],
  );
  const { seen } = rows[0]!;
  assert.ok(seen);
  const said = (parts: readonly Part[]) =>
    parts.map((part) => [part.label, saying(part)]);
  const [name, ...values] = said(seen.fields);
  return {
    name: name![1] === '–' ? 'Without a name' : name![1],
    values,
    title: seen.lines?.label,
    lines: seen.lines?.lines.map(({ fields }) => said(fields)),
    more: seen.lines?.more,
  };
};

const finish = async (id: string) => {
  const operation = (partShop.design.operations as Json[]).find(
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

test('a picture, an address, lines and links of one view read the same for staff as for a visitor', async () => {
  const at = (text: string) => ({
    schemaVersion: 'northstar.address-value/v1',
    text,
  });
  const madeAt = async (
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
  const jobAt = async (where: string | null, machineAt: string | null) => {
    const machine = await madeAt(MACHINE, {
      [NAME]: 'Crane',
      [MACHINE_AT]: machineAt && at(machineAt),
    });
    const job = await madeAt(
      JOB,
      {
        [JOB_NAME]: 'Mast',
        [`northstar.app:field.${JOB}_value`]: '80',
        [JOB_AT]: where && at(where),
      },
      { [OF_JOB]: machine },
    );
    await w.made(
      TASK,
      { line_number: '1', what: 'Lift', hours: '1' },
      { parent: job },
    );
    await finish(job);
    return job;
  };
  const both = await jobAt('1 Test Street, Northtown', 'Yard 3, Northtown');
  const none = await jobAt(null, null);
  const like = await jobAt('shop.north:gate', 'shop.north:gate');
  await putPicture(
    w.admin,
    { tenantId: w.tenant, environmentId: w.environment },
    RESULT,
    {
      record: both,
      bytes: photo(80, 60),
      scope: COMPANY,
      by: w.ana.principal,
    },
  );
  const looks = outsidePictureLooks(cleaner);
  for (let n = 0; n < 4; n += 1) assert.deepEqual((await looks()).failed, []);
  const small = async (record: string) =>
    (
      await visitor.query<{ copy: Buffer | null }>(
        'SELECT platform.outside_picture($1,$2,$3,$4) AS copy',
        [door, ALL_VIEW, record, RESULT.name],
      )
    ).rows[0]!.copy;
  for (const [what, id] of Object.entries({ both, none })) {
    const { html, ...preview } = await previewed(id, ALL_VIEW);
    const pictured = /<img[^>]*src="([^"]*)"/u.exec(html);
    const seen = await visited(id, ALL_VIEW);
    assert.deepEqual(
      {
        ...preview,
        values: preview.values.filter(([label]) => label !== 'Result'),
      },
      seen,
      what,
    );
    assert.doesNotMatch(html, /Not shown to you|not everything is shown/u);
    const copy = await small(id);
    assert.equal(pictured === null, copy === null, what);
    if (!pictured) continue;
    const image = await fetch(
      app.baseUrl + pictured[1]!.replaceAll('&amp;', '&'),
      { headers: { cookie: 'northstar-demo-actor=manager' } },
    );
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), copy);
  }
  assert.ok(await small(both));
  const told = Object.fromEntries((await previewed(both, ALL_VIEW)).values);
  assert.deepEqual(
    [told.Site, told['Machine · Stands at']],
    ['1 Test Street, Northtown', 'Yard 3, Northtown'],
  );
  // The reader leaves such an address out, and the preview says so.
  const said = await previewed(like, ALL_VIEW);
  const kept = said.values.filter(([, text]) => text === LIKE_ID);
  assert.deepEqual(
    kept.map(([label]) => label),
    ['Site', 'Machine · Stands at'],
  );
  assert.deepEqual(
    said.values.filter(
      ([label, text]) => text !== LIKE_ID && label !== 'Result',
    ),
    (await visited(like, ALL_VIEW)).values,
  );
});
