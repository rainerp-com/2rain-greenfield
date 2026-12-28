// postgres-suite: postgres-835 (estimate 300 s)
/**
 * OUTSIDE-1, slice 2 and 3, over HTTP: which records a page for people outside
 * shows, looked at by staff before anybody else can. The record types are made
 * up in the test; the item is one of the shipped application.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  outsidePagesOf,
  outsideViewsOf,
  sharedRecordPermissionId,
} from '../../packages/canonical-model/src/index.js';
import { documentFieldMembers } from '../../packages/customization/src/field-member-draft.js';
import { documentPaperPermission } from '../../packages/canonical-model/src/documents.js';
import { documentDeadline } from '../../packages/runtime/src/document-gateway.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  jobsView,
  machinesView,
  onTheSite,
  SITE,
  viewIdOf,
} from '../helpers/outside-fixture.js';
import { COMPANY } from '../agent/agent-world.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';
import {
  entity,
  field,
  hide,
  JOB,
  MACHINE,
  ownJobs,
  relation,
  roleReadsRelease,
  shop,
  TASK,
  TECHNICIAN,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';

type Json = Record<string, unknown>;
const ITEM_SITE = field('custom_item_show_on_the_site');
/** A role the design hides nothing from. */
const OFFICE = 'mechanic-driver';
const itemsView = {
  kind: 'declareOutsideView',
  entity: entity('item'),
  audience: 'everyone',
  title: 'What we sell',
  onlyWhen: ITEM_SITE,
  fields: [field('item_name')],
};
/** A type of the company's own that belongs to all its companies. */
const PERMIT = 'custom_permits';
const permits = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Permits',
      companyOwnership: 'tenantShared',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLink',
      entity: entity(PERMIT),
      label: 'Holder',
      target: entity('party'),
      required: false,
    },
  ],
};
const permitsView = {
  kind: 'declareOutsideView',
  entity: entity(PERMIT),
  audience: 'customer',
  title: 'Your permits',
  ownBy: relation(`${PERMIT}_holder`),
  fields: [field(`${PERMIT}_name`)],
};
/** One picture of a machine for the site, beside photos of the workshop. */
const [PICTURE, PHOTOS] = (
  [
    ['Site picture', 1],
    ['Photos', 5],
  ] as const
).map(([label, maxCount]) =>
  documentFieldMembers(entity(MACHINE), label, {
    maxCount,
    accepted: 'images',
  }),
) as unknown as { fieldId: string; categoryId: string }[][];
const pictures = {
  kind: 'changeSet',
  patches: [...PICTURE!, ...PHOTOS!],
};
const catalogue = {
  ...machinesView,
  title: 'With pictures',
  fields: [PICTURE![0]!.fieldId, field(`${MACHINE}_name`)],
};
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const store = (now: Json) => ({
  kind: 'declareOutsidePage',
  audience: 'everyone',
  title: 'Our machines',
  opensFirst: 'yes',
  texts: ['# Machines for a day\nAsk us for the days you need.'],
  parts: [
    'text 1',
    `cards ${viewIdOf(now, 'What we rent')}`,
    `table ${viewIdOf(now, 'What we sell')}`,
  ],
});
const mine = (now: Json) => ({
  kind: 'declareOutsidePage',
  audience: 'customer',
  title: 'Your account',
  parts: [
    `table ${viewIdOf(now, 'Your jobs')}`,
    `page ${outsidePagesOf(now)[0]!.pageId}`,
  ],
});
/** Jobs of one party again, with what was done on them: not the hours. */
const WORK = 'Your jobs and the work';
const workView = (now: Json) => ({
  ...jobsView(now),
  title: WORK,
  lines: [field(`${TASK}_what`), field(`${TASK}_rate`)],
});
const CHANGES = [
  onTheSite,
  { ...onTheSite, entity: entity('item') },
  machinesView,
  itemsView,
  jobsView,
  permits,
  permitsView,
  pictures,
  catalogue,
  workView,
  store,
  mine,
  // The technician is kept to their own jobs, and from the yes of the site.
  ownJobs,
  hide(MACHINE, SITE),
  hide(TASK, field(`${TASK}_rate`)),
  { ...hide(PERMIT), ownBy: relation(`${PERMIT}_holder`) },
];
const { authored } = shop(...CHANGES);
const release = roleReadsRelease(...CHANGES);
const pageId = (title: string) =>
  outsidePagesOf(authored).find((one) => one.title === title)!.pageId;
const viewId = (title: string) =>
  outsideViewsOf(authored).find((one) => one.title === title)!.viewId;

/** The column a field is stored in, as the release says it. */
const storedColumn = (fieldId: string): string => {
  for (const { canonicalBytes } of parseCompiledApplication(release).application
    .compiled.bundle.artifacts) {
    const found = new RegExp(
      `"canonicalId":"${fieldId}"[^}]*"objectKind":"column","physicalName":"(\\w+)"`,
      'u',
    ).exec(new TextDecoder().decode(canonicalBytes));
    if (found) return found[1]!;
  }
  throw new Error(`${fieldId} is stored nowhere`);
};

let w: Awaited<ReturnType<typeof roleReadsWorldOf>>;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
const machine = new Map<string, string>();
const move = async (label: 'Finish' | 'Reopen', id: string) => {
  const operation = (authored.operations as Json[]).find(
    (one) => one.label === label && String(one.operationId).includes(JOB),
  )!;
  const moved = await w.act(
    w.ana,
    JOB,
    String(operation.operationId).split(`${JOB}_`)[1]!,
    id,
  );
  assert.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
};
before(async () => {
  w = await roleReadsWorldOf('outside-preview', release);
  for (const [name, site] of [
    ['Loader', true],
    ['Digger <b>', true],
    ['Broken crane', false],
    ['Forgotten saw', undefined],
  ] as const)
    machine.set(
      name,
      await w.made(MACHINE, {
        name,
        sell_price: '1250',
        purchase_price: '777',
        ...(site !== undefined && { show_on_the_site: site }),
      }),
    );
  const gone = await w.made(MACHINE, { name: 'Sold', show_on_the_site: true });
  const archived = await w.act(w.ana, MACHINE, 'archive', gone);
  assert.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
  for (const [name, technician, done] of [
    ['Fence', w.ben.worker, true],
    ['Gate', w.ben.worker, false],
    ['Roof', w.ana.worker, true],
    ['Nobody', null, true],
  ] as const) {
    const id = await w.made(
      JOB,
      { name, value: '80' },
      technician ? { technician } : {},
    );
    if (!done) continue;
    await move('Finish', id);
  }
  for (const [name, holder] of [
    ['Crane permit', w.ben.worker],
    ['Road permit', w.ana.worker],
  ] as const) {
    const made = await w.invokeAs(w.ana, `${PERMIT}_create`, {
      recordId: randomUUID(),
      values: { [field(`${PERMIT}_name`)]: name },
      relations: { [relation(`${PERMIT}_holder`)]: holder },
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  }
  await w.admin.query(
    `ALTER DATABASE "${w.world.databaseName}" SET north_star.isolated_document_demo='on'`,
  );
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    documentDemoScanner: true,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
  });
});
after(() => app?.close());

/** Ben looks at a page or at a view. */
const look = async (outside: string, more: Record<string, string> = {}) => {
  const response = await fetch(
    `${app.baseUrl}/?${new URLSearchParams({ outside, ...more }).toString()}`,
    {
      headers: { cookie: 'northstar-demo-actor=buyer' },
      redirect: 'manual',
    },
  );
  const html = await response.text();
  return {
    status: response.status,
    html,
    names: [...html.matchAll(/<h3>([^<]*)<\/h3>|<tr><td>([^<]*)<\/td>/gu)]
      .map(([, card, row]) => card ?? row!)
      .sort(),
  };
};
const all = { key: OFFICE, may: () => true };

test('a page for everyone shows what has the yes, and nothing else of it', async () => {
  await w.holdsOnly(w.ben, all);
  const page = await look(pageId('Our machines'));
  assert.equal(page.status, 200, page.html.slice(0, 600));
  assert.deepEqual(page.names, ['Digger &lt;b&gt;', 'Loader']);
  assert.match(page.html, /<h1>Machines for a day<\/h1>/u);
  assert.match(page.html, /1,250\.00|1250/u);
  assert.doesNotMatch(page.html, /777|Broken crane|Forgotten saw|Sold/u);
  assert.match(page.html, /Nobody outside can open this page/u);
  assert.ok(page.html.includes('href="/?customize"'));
  // The items are there too, and none has the yes.
  assert.match(page.html, /What we sell[\s\S]*There is nothing here/u);
  // It is a page of its own: no menu, no form, no script.
  assert.doesNotMatch(page.html, /<form|<script|surface-slot/u);
});

test('a type of all companies is shown by the same view', async () => {
  const column = storedColumn(ITEM_SITE);
  const { rows } = await w.admin.query<{ table: string }>(
    `SELECT table_name AS table FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = $1`,
    [column],
  );
  assert.equal(rows.length, 1, JSON.stringify(rows));
  const client = await w.admin.connect();
  try {
    await client.query("SET session_replication_role = 'replica'");
    await client.query(
      `UPDATE north_star_module.${rows[0]!.table} SET ${column} = true`,
    );
  } finally {
    await client.query("SET session_replication_role = 'origin'");
    client.release();
  }
  const { names, html } = await look(viewId('What we sell'));
  assert.ok(names.length > 0, html.slice(-1500));
});

test('a customer page asks whose it is, and then shows that one alone', async () => {
  const asked = await look(pageId('Your account'));
  assert.deepEqual(asked.names, []);
  assert.match(asked.html, /choose whose page to look at/u);
  // That nobody is chosen is not told as if there were nothing.
  assert.match(asked.html, /Each customer sees their own here/u);
  assert.doesNotMatch(asked.html, /There is nothing here|There are more/u);
  assert.match(asked.html, />Ben Okafor worker/u);
  const choices = [
    ...asked.html.matchAll(/href="([^"]*customer=([^"&]+)[^"]*)"/gu),
  ].map(([, , id]) => id);
  // A job of nobody offers nobody, and one that is not done says nothing.
  assert.deepEqual(
    [...new Set(choices)].sort(),
    [w.ana.worker, w.ben.worker].sort(),
  );
  const ben = await look(pageId('Your account'), { customer: w.ben.worker });
  assert.deepEqual(ben.names, ['Fence']);
  assert.match(ben.html, /aria-current="true">Ben Okafor worker/u);
  // The button to the next page keeps whose page it is.
  assert.match(
    ben.html,
    new RegExp(`outside-button" href="[^"]*customer=${w.ben.worker}`, 'u'),
  );
  const nobody = await look(pageId('Your account'), {
    customer: '00000000-0000-4000-8000-000000000009',
  });
  assert.deepEqual(nobody.names, []);
});

test('looking never shows a person more than they may see', async () => {
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true });
  // Kept to their own jobs: the other customer is not there.
  const asked = await look(pageId('Your account'));
  assert.ok(asked.html.includes(`customer=${w.ben.worker}`));
  assert.ok(!asked.html.includes(w.ana.worker));
  const other = await look(pageId('Your account'), {
    customer: w.ana.worker,
  });
  assert.deepEqual(other.names, []);
  // The yes is kept from them, so what has it would tell them.
  const machines = await look(viewId('What we rent'));
  assert.deepEqual(machines.names, []);
  assert.match(machines.html, /cannot be shown just now/u);
  // Whoever may not open the type gets nothing, and no wrong nothing.
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => !id.includes(`custom_machines`),
  });
  const closed = await look(viewId('What we rent'));
  assert.deepEqual(closed.names, []);
  assert.match(closed.html, /cannot be shown just now/u);
  assert.equal((await look('northstar.app:outside_page.none')).status, 404);
});

test('own records are own in a type of all companies too', async () => {
  await w.holdsOnly(w.ben, all);
  const every = await look(viewId('Your permits'));
  assert.ok(every.html.includes(`customer=${w.ana.worker}`));
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true });
  const own = await look(viewId('Your permits'));
  assert.ok(own.html.includes(`customer=${w.ben.worker}`));
  assert.ok(!own.html.includes(w.ana.worker), 'whose the others are is told');
  const theirs = await look(viewId('Your permits'), {
    customer: w.ben.worker,
  });
  assert.deepEqual(theirs.names, ['Crane permit']);
});

test('a tick that shows some fields of a type tells nothing by the others', async () => {
  const at = [w.tenant, w.environment, w.ben.principal];
  await w.admin.query(
    `UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
      WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
    at,
  );
  await w.alsoHolds(w.ben, OFFICE, COMPANY);
  await w.admin.query(
    `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
     SELECT tenant_id, environment_id, role_id, $4, $5 FROM platform.current_policy_memberships
      WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
    [...at, sharedRecordPermissionId(entity('item')), entity('item')],
  );
  const ticked = await w.run(w.ben.actor, (view) =>
    w.world.runtime.queryGateway.previewSharedRecord(
      view,
      'northstar.app:query.item_get',
    ),
  );
  assert.ok(ticked?.has(field('item_name')) && !ticked.has(ITEM_SITE));
  const items = await look(viewId('What we sell'));
  assert.deepEqual(items.names, []);
  assert.match(items.html, /cannot be shown just now/u);
  assert.match(items.html, /so not everything is shown/u);
});

test('a picture is the one the company chose, by the rights to files', async () => {
  const add = (name: string, [files, category]: typeof PICTURE & object) =>
    app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${w.ana.actor}` } },
      (view) => {
        const limit = documentDeadline();
        return app.runtime.documents!.upload(
          view,
          {
            surfaceId: `northstar.app:surface.${MACHINE}_detail`,
            recordId: machine.get(name)!,
            companyId: COMPANY,
          },
          {
            retryKey: randomUUID(),
            fieldId: files!.fieldId,
            categoryId: category!.categoryId,
            fileName: 'one.png',
            contentType: 'image/png',
          },
          () => Promise.resolve(PIXEL),
          limit.signal,
          limit,
        );
      },
    );
  const chosen = await add('Loader', PICTURE!);
  await add('Loader', PHOTOS!);
  // A photo of the workshop is not shown because there is no other.
  await add('Digger <b>', PHOTOS!);
  await w.holdsOnly(w.ben, all);
  const page = await look(viewId('With pictures'));
  assert.deepEqual(page.names, ['Digger &lt;b&gt;', 'Loader']);
  const images = [
    ...page.html.matchAll(/<img [^>]*alt="([^"]*)" src="([^"]*)"/gu),
  ].map(([, name, src]) => ({ name, src: src!.replaceAll('&amp;', '&') }));
  assert.deepEqual(
    images.map(({ name }) => name),
    ['Loader'],
  );
  assert.ok(images[0]!.src.includes(`link=${chosen.linkId}`));
  const image = await fetch(app.baseUrl + images[0]!.src, {
    headers: { cookie: 'northstar-demo-actor=buyer' },
  });
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), PIXEL);
  // Whoever may not open files is told that something is kept, by no address.
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => !id.includes('document'),
  });
  const without = await look(viewId('With pictures'));
  assert.deepEqual(without.names, ['Digger &lt;b&gt;', 'Loader']);
  assert.doesNotMatch(without.html, /<img|mode=picture/u);
  assert.match(without.html, /Not shown to you/u);
  assert.match(without.html, /so not everything is shown/u);
  assert.notEqual(
    (
      await fetch(app.baseUrl + images[0]!.src, {
        headers: { cookie: 'northstar-demo-actor=buyer' },
      })
    ).status,
    200,
  );
  // Who may make papers is given a list, and it says nothing of the files.
  await w.admin.query(
    `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
     SELECT tenant_id, environment_id, role_id, $4, $5 FROM platform.current_policy_memberships
      WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
    [
      w.tenant,
      w.environment,
      w.ben.principal,
      documentPaperPermission(entity(MACHINE)),
      entity(MACHINE),
    ],
  );
  const listed = await w.run(w.ben.actor, (view) =>
    app.runtime.documents!.list(view, {
      surfaceId: `northstar.app:surface.${MACHINE}_detail`,
      recordId: machine.get('Loader')!,
      companyId: COMPANY,
    }),
  );
  assert.deepEqual(listed, []);
  const papers = await look(viewId('With pictures'));
  assert.match(papers.html, /Not shown to you/u);
  assert.match(papers.html, /so not everything is shown/u);
  // A field that kept several before: none is chosen for the company.
  await w.holdsOnly(w.ben, all);
  const client = await w.admin.connect();
  try {
    await client.query("SET session_replication_role = 'replica'");
    const moved = await client.query(
      `UPDATE platform.document_versions SET field_id = $1, category_id = $2
        WHERE record_id = $3 AND field_id = $4`,
      [
        PICTURE![0]!.fieldId,
        PICTURE![1]!.categoryId,
        machine.get('Loader'),
        PHOTOS![0]!.fieldId,
      ],
    );
    assert.equal(moved.rowCount, 1);
  } finally {
    await client.query("SET session_replication_role = 'origin'");
    client.release();
  }
  const several = await look(viewId('With pictures'));
  assert.doesNotMatch(several.html, /<img/u);
  assert.match(several.html, /More than one is kept/u);
});

test('a page needs one database connection at a time', async () => {
  await w.holdsOnly(w.ben, all);
  const page = await onPoolOfOne('a page for outsiders', () =>
    look(pageId('Our machines')),
  );
  assert.equal(page.names.length > 1, true);
});

type Work = readonly [number: number, what: string, rate: string | null];
/** A job of a person with its tasks, made in this order, and finished. */
const jobWith = async (
  name: string,
  whose: string,
  tasks: readonly Work[],
  done = true,
) => {
  const id = await w.made(JOB, { name, value: '80' }, { technician: whose });
  const ids: string[] = [];
  for (const [number, what, rate] of tasks)
    ids.push(
      await w.made(
        TASK,
        { line_number: String(number), what, hours: '7.25', rate },
        { parent: id },
      ),
    );
  return { id, ids, finish: () => (done ? move('Finish', id) : null) };
};
/** One record of a view, by its address. */
const alone = async (
  title: string,
  record: string,
  more: Record<string, string> = {},
) => {
  const page = await look(viewId(title), { record, ...more });
  const lines = page.html.split('data-outside-part="lines"')[1] ?? null;
  return {
    ...page,
    lines,
    rows: [...(lines ?? '').matchAll(/<tr>(<td>.*?)<\/tr>/gu)].map(([, row]) =>
      [...row!.matchAll(/<td>(.*?)<\/td>/gu)].map(([, cell]) => cell),
    ),
  };
};
let fence: string;
let roof: string;

test('a record is shown alone, with its own lines in the order of their numbers', async () => {
  await w.holdsOnly(w.ben, all);
  const long = await jobWith('Long fence', w.ben.worker, [
    [3, 'Paint <b>', '12'],
    [1, 'Dig', '45.5'],
    [2, 'Posts', null],
    [4, 'Taken off again', '99'],
  ]);
  const gone = await w.act(w.ana, TASK, 'archive', long.ids[3]!);
  assert.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
  await long.finish();
  const other = await jobWith('Long roof', w.ana.worker, [[1, 'Tiles', '9']]);
  await other.finish();
  [fence, roof] = [long.id, other.id];
  // The list leads there, for the same customer and company, and reads none.
  const list = await look(viewId(WORK), { customer: w.ben.worker });
  assert.doesNotMatch(list.html, /Dig|Posts|Paint/u);
  const href = new RegExp(`<h3><a href="([^"]*record=${fence}[^"]*)"`, 'u')
    .exec(list.html)![1]!
    .replaceAll('&amp;', '&');
  const asked = new URL(href, app.baseUrl).searchParams;
  assert.equal(asked.get('customer'), w.ben.worker);
  assert.equal(asked.get('company'), COMPANY);
  const page = await alone(WORK, fence, { customer: w.ben.worker });
  assert.equal(page.status, 200, page.html.slice(0, 600));
  assert.match(page.html, /<h1>Long fence<\/h1>/u);
  assert.match(page.html, /<dt>Value<\/dt><dd>80/u);
  assert.deepEqual(
    page.rows.map(([what, rate]) => [what, rate!.replace(/\.?0+$/u, '')]),
    [
      ['Dig', '45.5'],
      ['Posts', '–'],
      ['Paint &lt;b&gt;', '12'],
    ],
  );
  // Another record's lines, a line that was taken off, a field not chosen.
  assert.doesNotMatch(page.html, /Tiles|Taken off again|7\.25/u);
  assert.doesNotMatch(page.html, /There are more|not everything is shown/u);
  // A view without lines leads nowhere.
  const plain = await look(viewId('Your jobs'), { customer: w.ben.worker });
  assert.doesNotMatch(plain.html, /record=/u);
});

test('a record is shown by its address only where the view shows it', async () => {
  const mine = { customer: w.ben.worker };
  const nothing = await alone(WORK, randomUUID(), mine);
  assert.equal(nothing.status, 404);
  const shownAll: string[] = [];
  const refused = async (what: string, asked: ReturnType<typeof alone>) => {
    const { status, html } = await asked;
    // The same words as for one that is not there.
    if (status !== 404 || html !== nothing.html) shownAll.push(what);
  };
  const theirs = { customer: w.ana.worker };
  assert.equal((await alone(WORK, roof, theirs)).status, 200);
  await refused('of another customer', alone(WORK, roof, mine));
  await refused('nobody is chosen', alone(WORK, fence));
  const open = await jobWith('Not done', w.ben.worker, [[1, 'Wait', '1']]);
  await refused('not in the stage', alone(WORK, open.id, mine));
  await open.finish();
  assert.equal((await alone(WORK, open.id, mine)).status, 200);
  await move('Reopen', open.id);
  await refused('out of the stage again', alone(WORK, open.id, mine));
  for (const wrong of ['', 'x', fence.toUpperCase(), `${fence} `])
    await refused(`address “${wrong}”`, alone(WORK, wrong, mine));
  const onPage = await look(pageId('Your account'), { record: fence, ...mine });
  assert.equal(onPage.status, 404);
  // By the yes of the record, in a view without lines.
  const rent = 'What we rent';
  const loader = await alone(rent, machine.get('Loader')!);
  assert.equal(loader.status, 200);
  assert.match(loader.html, /<h1>Loader<\/h1>/u);
  assert.equal(loader.lines, null);
  await refused('without the yes', alone(rent, machine.get('Broken crane')!));
  await refused('of another type', alone(rent, fence));
  const lost = await w.made(MACHINE, { name: 'Pump', show_on_the_site: true });
  assert.equal((await alone(rent, lost)).status, 200);
  const no = await w.act(w.ana, MACHINE, 'update', lost, {
    patch: { [SITE]: false },
  });
  assert.equal(no.outcome, 'succeeded', JSON.stringify(no));
  await refused('that lost its yes', alone(rent, lost));
  // Of another company it is there, and there alone.
  const south = await w.made(
    MACHINE,
    { name: 'Southern pump', show_on_the_site: true },
    {},
    w.ana,
    w.companyB,
  );
  assert.equal((await alone(rent, south, { company: w.companyB })).status, 200);
  await refused('of another company', alone(rent, south, { company: COMPANY }));
  assert.deepEqual(shownAll, [], 'shown though the view does not show it');
});

test('a record alone and its lines keep to the rights of the person', async () => {
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true });
  const other = await alone(WORK, roof, { customer: w.ana.worker });
  assert.equal(other.status, 404, 'the job of a colleague is shown');
  // What is hidden of a line says so.
  const own = await alone(WORK, fence, { customer: w.ben.worker });
  assert.equal(own.status, 200, own.html.slice(0, 600));
  assert.deepEqual(
    own.rows.map(([what]) => what),
    ['Dig', 'Posts', 'Paint &lt;b&gt;'],
  );
  assert.deepEqual(
    [...new Set(own.rows.map(([, rate]) => rate))],
    ['Not shown to you'],
  );
  assert.doesNotMatch(own.html, /45\.5/u);
  assert.match(own.html, /so not everything is shown/u);
  // Whoever may not read the lines is not told that there are none.
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => !id.endsWith(`${TASK}_read`),
  });
  const without = await alone(WORK, fence, { customer: w.ben.worker });
  assert.equal(without.status, 200);
  assert.match(without.html, /<h1>Long fence<\/h1>/u);
  assert.match(without.lines!, /cannot be shown just now/u);
  assert.doesNotMatch(without.html, /no lines|Dig/u);
  assert.match(without.html, /so not everything is shown/u);
});

test('no lines, more than are shown and lines that failed are told apart', async () => {
  await w.holdsOnly(w.ben, all);
  const mine = { customer: w.ben.worker };
  const empty = await jobWith('Without work', w.ben.worker, []);
  await empty.finish();
  assert.match(
    (await alone(WORK, empty.id, mine)).lines!,
    /There are no lines\./u,
  );
  const many = await jobWith(
    'Much work',
    w.ben.worker,
    Array.from({ length: 101 }, (_, at) => [
      101 - at,
      `Task ${String(101 - at)}`,
      null,
    ]),
  );
  await many.finish();
  // With one database connection, as for a page.
  const page = await onPoolOfOne('a record for outsiders', () =>
    alone(WORK, many.id, mine),
  );
  assert.equal(page.rows.length, 100);
  assert.deepEqual(
    [page.rows[0]![0], page.rows[99]![0]],
    ['Task 1', 'Task 100'],
  );
  assert.match(page.lines!, /There are more\. Ask us\./u);
  const { rows } = await w.admin.query<{ table: string }>(
    `SELECT table_name AS table FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = $1`,
    [storedColumn(field(`${TASK}_what`))],
  );
  assert.equal(rows.length, 1, JSON.stringify(rows));
  const at = `north_star_module.${rows[0]!.table}`;
  await w.admin.query(`ALTER TABLE ${at} RENAME TO away_for_a_moment`);
  try {
    const failed = await alone(WORK, fence, mine);
    assert.equal(failed.status, 200);
    assert.match(failed.html, /<h1>Long fence<\/h1>/u);
    assert.match(failed.lines!, /cannot be shown just now/u);
    assert.doesNotMatch(failed.html, /no lines/u);
  } finally {
    await w.admin.query(
      `ALTER TABLE north_star_module.away_for_a_moment RENAME TO ${rows[0]!.table}`,
    );
  }
});
