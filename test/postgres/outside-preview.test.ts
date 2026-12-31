// postgres-suite: postgres-906 (estimate 450 s)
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
  OTHERS_LINES_LEFT_OUT,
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
import { createOutsideRecordsGateway } from '../../packages/postgres-provider/src/outside-records-read.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';
import { renderOutsidePreview } from '../../apps/web/src/surface-runtime.js';
import type { SemanticQueryGateway } from '../../packages/runtime/src/semantic-query-gateway.js';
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
import { smallPictureOf } from '../../packages/postgres-provider/src/small-picture.js';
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
    {
      kind: 'addField',
      entity: entity(PERMIT),
      field: { label: 'For all to see', type: 'yesNo' },
    },
    {
      kind: 'addLineTable',
      entity: entity(PERMIT),
      label: 'Rules',
      fields: [{ label: 'What', type: 'text', required: true }],
    },
  ],
};
const RULE = `${PERMIT}_lines`;
const FOR_ALL = field(`${PERMIT}_for_all_to_see`);
const permitsView = {
  kind: 'declareOutsideView',
  entity: entity(PERMIT),
  audience: 'customer',
  title: 'Your permits',
  ownBy: relation(`${PERMIT}_holder`),
  fields: [field(`${PERMIT}_name`)],
};
const RULES = 'Your permits and their rules';
const rulesView = {
  ...permitsView,
  title: RULES,
  lines: [field(`${RULE}_what`)],
};
const openPermits = {
  kind: 'declareOutsideView',
  entity: entity(PERMIT),
  audience: 'everyone',
  title: 'Permits we have',
  onlyWhen: FOR_ALL,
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
/** What a task was done with, and under which permit: links of the line. */
const lineLinks = {
  kind: 'changeSet',
  patches: [
    ['Used machine', MACHINE],
    ['Permit', PERMIT],
  ].map(([label, to]) => ({
    kind: 'addLink',
    entity: entity(TASK),
    label,
    target: entity(to!),
    required: false,
  })),
};
/** Links by which one record of a customer's page can name another customer:
 * a job an earlier one, a task a party, and a permit a second party. */
const otherLinks = {
  kind: 'changeSet',
  patches: [
    [JOB, 'Earlier job', JOB],
    [TASK, 'Settled with', 'party'],
    [PERMIT, 'Payer', 'party'],
  ].map(([of, label, to]) => ({
    kind: 'addLink',
    entity: entity(of!),
    label,
    target: entity(to!),
    required: false,
  })),
};
const LINKS = 'Your jobs and the machines';
const linksView = (now: Json) => ({
  ...jobsView(now),
  title: LINKS,
  fields: [
    field(`${JOB}_name`),
    `${relation(`${JOB}_machine`)}>${field(`${MACHINE}_name`)}`,
    `${relation(`${JOB}_machine`)}>${SITE}`,
  ],
  lines: [
    field(`${TASK}_what`),
    `${relation(`${TASK}_used_machine`)}>${field(`${MACHINE}_name`)}`,
    `${relation(`${TASK}_permit`)}>${field(`${PERMIT}_name`)}`,
  ],
});
const EARLIER = 'Your jobs and earlier ones';
const earlierView = (now: Json) => ({
  ...jobsView(now),
  title: EARLIER,
  fields: [
    field(`${JOB}_name`),
    `${relation(`${JOB}_earlier_job`)}>${field(`${JOB}_name`)}`,
    `${relation(`${JOB}_technician`)}>${field('party_name')}`,
  ],
  lines: [
    field(`${TASK}_what`),
    `${relation(`${TASK}_permit`)}>${field(`${PERMIT}_name`)}`,
    `${relation(`${TASK}_settled_with`)}>${field('party_name')}`,
  ],
});
/** A linked field on the lines alone. */
const TOOLS = 'Your jobs and the tools';
const toolsView = (now: Json) => ({
  ...linksView(now),
  title: TOOLS,
  fields: [field(`${JOB}_name`)],
});
/** What a job is called there is the machine it was done with. */
const BY_MACHINE = 'By machine';
const byMachine = (now: Json) => ({
  ...workView(now),
  title: BY_MACHINE,
  fields: linksView(now).fields.slice(0, 2).reverse(),
});
const CHANGES = [
  onTheSite,
  { ...onTheSite, entity: entity('item') },
  machinesView,
  itemsView,
  jobsView,
  permits,
  permitsView,
  rulesView,
  openPermits,
  pictures,
  catalogue,
  workView,
  lineLinks,
  otherLinks,
  linksView,
  earlierView,
  toolsView,
  byMachine,
  store,
  mine,
  // The technician is kept to their own jobs, and from the yes of the site.
  ownJobs,
  hide(MACHINE, SITE),
  hide(TASK, field(`${TASK}_rate`)),
  { ...hide(PERMIT, FOR_ALL), ownBy: relation(`${PERMIT}_holder`) },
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
const permit = new Map<string, string>();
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
    permit.set(name, randomUUID());
    const made = await w.invokeAs(w.ana, `${PERMIT}_create`, {
      recordId: permit.get(name),
      values: { [field(`${PERMIT}_name`)]: name, [FOR_ALL]: true },
      relations: { [relation(`${PERMIT}_holder`)]: holder },
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    const rule = await w.invokeAs(w.ana, `${RULE}_create`, {
      recordId: randomUUID(),
      values: {
        [field(`${RULE}_line_number`)]: '1',
        [field(`${RULE}_what`)]: `Carry the ${name}`,
      },
      relations: { [relation(`${RULE}_parent`)]: permit.get(name) },
    });
    assert.equal(rule.outcome, 'succeeded', JSON.stringify(rule));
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

test('a page for outside never stands in a frame of our own site', async () => {
  await w.holdsOnly(w.ben, all);
  const outside = pageId('Our machines');
  // Also where the address names a page of staff that may stand in one.
  for (const more of [
    {},
    { surface: 'northstar.app:surface.custom_jobs_detail' },
  ]) {
    const framed = await fetch(
      `${app.baseUrl}/?${new URLSearchParams({ outside, ...more }).toString()}`,
      {
        headers: {
          cookie: 'northstar-demo-actor=buyer',
          'sec-fetch-dest': 'iframe',
          'sec-fetch-site': 'same-origin',
        },
      },
    );
    const html = await framed.text();
    assert.match(html, /data-own-away/u);
    assert.doesNotMatch(html, /Machines for a day|Digger/u);
  }
  const whole = await fetch(
    `${app.baseUrl}/?${new URLSearchParams({ outside }).toString()}`,
    { headers: { cookie: 'northstar-demo-actor=buyer' } },
  );
  assert.match(
    String(whole.headers.get('content-security-policy')),
    /frame-ancestors 'none'/u,
  );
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
  // The file itself is never shown there, only the small copy of it.
  const waiting = await look(viewId('With pictures'));
  assert.doesNotMatch(waiting.html, /<img/u);
  assert.match(waiting.html, /Not made yet/u);
  /** As the worker keeps what came of the picture of the Loader. */
  const keep = async (copy: Buffer | null, why: string | null) => {
    await w.admin.query('DELETE FROM platform.outside_pictures');
    const { rowCount } = await w.admin.query(
      `INSERT INTO platform.outside_pictures (tenant_id, environment_id, company_id, record_id, field_id, original, copy, why)
       SELECT tenant_id, environment_id, $1, record_id, field_id, digest, $2, $3 FROM platform.document_versions WHERE link_id = $4`,
      [COMPANY, copy, why, chosen.linkId],
    );
    assert.equal(rowCount, 1);
  };
  for (const [why, words] of [
    ['kind', /This kind of picture cannot be made small/u],
    ['broken', /This file is broken, or is no picture/u],
    ['large', /This picture is too large to be made small/u],
  ] as const) {
    await keep(null, why);
    const { html } = await look(viewId('With pictures'));
    assert.match(html, words);
    assert.doesNotMatch(html, /<img/u);
  }
  const made = await smallPictureOf(PIXEL);
  assert.ok('copy' in made);
  await keep(made.copy, null);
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
  assert.equal(image.headers.get('content-type'), 'image/jpeg');
  assert.equal(image.headers.get('content-disposition'), null);
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), made.copy);
  // By another company's pages there is no such copy.
  assert.equal(
    (
      await fetch(
        app.baseUrl +
          images[0]!.src.replace(/outside=[^&]*/u, `outside=${randomUUID()}`),
        { headers: { cookie: 'northstar-demo-actor=buyer' } },
      )
    ).status,
    404,
  );
  // Whoever may not open files is told that something is kept, by no address.
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => !id.includes('document'),
  });
  const without = await look(viewId('With pictures'));
  assert.deepEqual(without.names, ['Digger &lt;b&gt;', 'Loader']);
  assert.doesNotMatch(without.html, /<img|mode=picture/u);
  assert.match(notYours(without.html), / in “With pictures”$/u);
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
  assert.match(notYours(papers.html), / in “With pictures”$/u);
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
  assert.match(
    several.html,
    /<p data-outside-left-out>More than one is kept, so none is shown/u,
  );
});

test('a page needs one database connection at a time', async () => {
  await w.holdsOnly(w.ben, all);
  const page = await onPoolOfOne('a page for outsiders', () =>
    look(pageId('Our machines')),
  );
  assert.equal(page.names.length > 1, true);
});

/** What the band says is not this person's to see; the page never says it. */
const notYours = (html: string) => {
  assert.doesNotMatch(html.slice(html.indexOf('<header')), /Not shown/u);
  return (
    /<p data-outside-left-out>Not shown to you: (.*?)<\/p>/u.exec(html)?.[1] ??
    ''
  );
};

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
  // Its column is not on the page, and the band names it.
  assert.deepEqual([...new Set(own.rows.map((row) => row.length))], [1]);
  assert.match(notYours(own.html), /“Rate” in “Tasks”/u);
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

test('lines that are not all a person’s to see are not shown as if they were', async () => {
  // One role opens every job and no task; the other its own jobs, with tasks.
  // The list of the tasks then gives those of the own jobs alone.
  const reads = (id: string) => !id.endsWith(`${TASK}_read`);
  await w.holdsOnly(
    w.ben,
    { key: OFFICE, may: reads },
    { key: TECHNICIAN, may: () => true },
  );
  const other = await alone(WORK, roof, { customer: w.ana.worker });
  assert.equal(other.status, 200, other.html.slice(0, 600));
  assert.match(other.html, /<h1>Long roof<\/h1>/u);
  assert.match(other.lines!, /cannot be shown just now/u);
  assert.doesNotMatch(other.html, /no lines|Tiles/u);
  assert.match(other.html, /so not everything is shown/u);
  // With the own role alone the job is own, and so are all of its lines.
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true });
  const own = await alone(WORK, fence, { customer: w.ben.worker });
  assert.equal(own.rows.length, 3);
});

// The lists of a type of all companies name no company, so a role in one
// alone does not count there, whatever it may read.
const inOne = { ...all, in: COMPANY };
const technician = { key: TECHNICIAN, may: () => true };

test('a role in one company does not tell whose the records of all companies are', async () => {
  await w.holdsOnly(w.ben, technician, inOne);
  const whose = await look(viewId('Your permits'));
  assert.ok(whose.html.includes(`customer=${w.ben.worker}`));
  assert.ok(!whose.html.includes(w.ana.worker), 'whose the others are is told');
});

test('a yes that is hidden in all companies is not told by a role in one', async () => {
  await w.holdsOnly(w.ben, technician, inOne);
  const open = await look(viewId('Permits we have'));
  assert.deepEqual(open.names, []);
  assert.doesNotMatch(open.html, /permit<|nothing here at the moment/u);
  assert.match(open.html, /cannot be shown just now/u);
  await w.holdsOnly(w.ben, all);
  assert.deepEqual((await look(viewId('Permits we have'))).names, [
    'Crane permit',
    'Road permit',
  ]);
});

test('lines of all companies that are cut are not told as none by a role in one', async () => {
  const road = permit.get('Road permit')!;
  const mine = { customer: w.ana.worker };
  // Own records; every permit without its rules; the rules, in one company.
  await w.holdsOnly(
    w.ben,
    technician,
    { key: OFFICE, may: (id) => !id.endsWith(`${RULE}_read`) },
    inOne,
  );
  const cut = await alone(RULES, road, mine);
  assert.equal(cut.status, 200, cut.html.slice(0, 600));
  assert.match(cut.html, /<h1>Road permit<\/h1>/u);
  assert.match(cut.lines!, /cannot be shown just now/u);
  assert.doesNotMatch(cut.html, /no lines|Carry the/u);
  assert.match(cut.html, /so not everything is shown/u);
  await w.holdsOnly(w.ben, all);
  assert.deepEqual((await alone(RULES, road, mine)).rows, [
    ['Carry the Road permit'],
  ]);
});

test('who opens a type of all companies in one alone does not open it', async () => {
  await w.holdsOnly(
    w.ben,
    { key: OFFICE, may: (id) => !id.includes(PERMIT) },
    inOne,
  );
  const closed = await look(viewId('Your permits'));
  assert.match(closed.html, /cannot be shown just now/u);
  assert.ok(!closed.html.includes(w.ana.worker));
  assert.ok(!closed.html.includes(w.ben.worker));
});

/** The preview as Ben sees it, with a gateway that is watched or changed. */
const withGateway = (
  change: (real: SemanticQueryGateway) => Partial<SemanticQueryGateway>,
  title: string,
  record: string,
) =>
  w.run(w.ben.actor, async (view) => {
    const { queryGateway, outsideRecords } = w.world.runtime;
    const changed = change(queryGateway);
    const watched = new Proxy(queryGateway, {
      get: (real, key) => {
        const mine = changed[key as keyof SemanticQueryGateway] as unknown;
        const own = mine ?? real[key as keyof SemanticQueryGateway];
        return typeof own === 'function' ? own.bind(real) : own;
      },
    });
    // The linked records are read by the same gateway; it asks nothing else.
    const { linked } = createOutsideRecordsGateway({
      queryGateway: watched,
    } as never);
    const { html, statusCode } = await renderOutsidePreview(
      view,
      new URL(
        `http://x/?${new URLSearchParams({ outside: viewId(title), record, customer: w.ben.worker }).toString()}`,
      ),
      {
        outsideRecords: {
          formerCosts: outsideRecords.formerCosts,
          read: outsideRecords.read,
          linked,
        } as never,
        queryGateway: watched,
      },
    );
    assert.equal(statusCode ?? 200, 200, html.slice(0, 600));
    return html;
  });

test('a line number that is hidden from the person orders nothing and takes no line away', async () => {
  await w.holdsOnly(w.ben, all);
  // No change of Customize hides it today: every form of lines shows it. So
  // the answer about it is changed here, and an order by it is refused as the
  // list refuses one by any hidden field.
  const NUMBER = field(`${TASK}_line_number`);
  const html = await withGateway(
    (real) => ({
      previewWithheldFields: async (view, queryId, companies) =>
        new Set([
          ...(await real.previewWithheldFields(view, queryId, companies)),
          NUMBER,
        ]),
      invoke: ((...asked: Parameters<SemanticQueryGateway['invoke']>) => {
        assert.ok(
          !JSON.stringify(asked[1]).includes(NUMBER),
          'the lines were ordered by a hidden field',
        );
        return real.invoke(...asked);
      }) as SemanticQueryGateway['invoke'],
    }),
    WORK,
    fence,
  );
  for (const what of ['Dig', 'Posts', 'Paint &lt;b&gt;'])
    assert.ok(html.includes(`<td>${what}</td>`), what);
  assert.match(html, /so not everything is shown/u);
});

test('the number of a line of all companies is asked for as its list is read', async () => {
  await w.holdsOnly(w.ben, all);
  const NUMBER = field(`${RULE}_line_number`);
  const html = await withGateway(
    (real) => ({
      // Hidden where no company is named; a role in one would show it there.
      previewWithheldFields: async (view, queryId, companies = []) =>
        new Set([
          ...(await real.previewWithheldFields(view, queryId, companies)),
          ...(companies.length === 0 ? [NUMBER] : []),
        ]),
      invoke: ((...asked: Parameters<SemanticQueryGateway['invoke']>) => {
        assert.ok(
          !JSON.stringify(asked[1]).includes(NUMBER),
          'the lines were ordered by a hidden field',
        );
        return real.invoke(...asked);
      }) as SemanticQueryGateway['invoke'],
    }),
    RULES,
    permit.get('Crane permit')!,
  );
  assert.ok(html.includes('<td>Carry the Crane permit</td>'));
  assert.match(html, /so not everything is shown/u);
});

/** A finished job of Ben done with a machine, and its tasks. */
const jobOf = async (
  name: string,
  used: string | null,
  tasks: readonly (readonly [
    what: string,
    used: string | null,
    under: string | null,
  ])[],
) => {
  const id = await w.made(
    JOB,
    { name, value: '80' },
    { technician: w.ben.worker, ...(used && { machine: used }) },
  );
  for (const [at, [what, tool, under]] of tasks.entries())
    await w.made(
      TASK,
      { line_number: String(at + 1), what, hours: '1' },
      {
        parent: id,
        ...(tool && { used_machine: tool }),
        ...(under && { permit: under }),
      },
    );
  await move('Finish', id);
  return id;
};
let bridge: string;
/** What a customer reads of a link that leads to nothing they may see. */
const GONE = 'Not available';
const fact = (html: string, label: string) =>
  new RegExp(`<dt>${label}</dt><dd>([^<]*)</dd>`, 'u').exec(html)?.[1];

test('the records that links name are told beside a record and on its lines', async () => {
  await w.holdsOnly(w.ben, all);
  const mine = { customer: w.ben.worker };
  const old = await w.made(MACHINE, { name: 'Old press' });
  bridge = await jobOf('Bridge', machine.get('Digger <b>')!, [
    ['Dig', machine.get('Loader')!, permit.get('Crane permit')!],
    ['Lift', old, permit.get('Road permit')!],
    ['By hand', null, null],
  ]);
  const plain = await jobOf('Path', null, []);
  const page = await onPoolOfOne('linked records for outsiders', () =>
    alone(LINKS, bridge, mine),
  );
  assert.equal(page.status, 200, page.html.slice(0, 600));
  assert.equal(fact(page.html, 'Machine · Name'), 'Digger &lt;b&gt;');
  assert.equal(fact(page.html, 'Machine · Show on the site'), 'Yes');
  assert.deepEqual(page.rows, [
    ['Dig', 'Loader', 'Crane permit'],
    // It is the permit of another customer, who reads the same of an empty one.
    ['Lift', 'Old press', GONE],
    ['By hand', GONE, GONE],
  ]);
  assert.doesNotMatch(page.html, /Road permit/u);
  assert.doesNotMatch(page.html, /not everything is shown/u);
  assert.match(page.lines!, /<th scope="col">Used machine · Name<\/th>/u);
  // A price of the machine is nowhere, nor the ID of anything that is linked.
  assert.doesNotMatch(page.html, /1250|777/u);
  assert.ok(!page.html.includes(machine.get('Loader')!));
  // Of an empty link the same words, and nothing is kept.
  const none = await alone(LINKS, plain, mine);
  assert.equal(fact(none.html, 'Machine · Name'), GONE);
  assert.doesNotMatch(none.html, /Not shown|not everything is shown/u);
  // The list reads them too.
  const list = await look(viewId(LINKS), mine);
  assert.match(
    list.html,
    /Bridge<\/a><\/h3><dl><div><dt>Machine · Name<\/dt><dd>Digger &lt;b&gt;/u,
  );
});

test('a linked field that stands first is what a record is called, and leads to it', async () => {
  await w.holdsOnly(w.ben, all);
  const mine = { customer: w.ben.worker };
  const list = await look(viewId(BY_MACHINE), mine);
  const href = /<h3><a href="([^"]*)">Digger &lt;b&gt;<\/a><\/h3>/u.exec(
    list.html,
  )?.[1];
  assert.ok(href, 'the name leads nowhere');
  assert.ok(href.includes(`record=${bridge}`));
  const page = await alone(BY_MACHINE, bridge, mine);
  assert.match(page.html, /<h1>Digger &lt;b&gt;<\/h1>/u);
  assert.equal(fact(page.html, 'Name'), 'Bridge');
});

test('linked records are read together, however many lines name them', async () => {
  await w.holdsOnly(w.ben, all);
  const asked = async (record: string) => {
    const reads: string[] = [];
    await withGateway(
      (real) => ({
        invoke: ((...one: Parameters<SemanticQueryGateway['invoke']>) => {
          reads.push((one[1] as { readonly queryId: string }).queryId);
          return real.invoke(...one);
        }) as SemanticQueryGateway['invoke'],
      }),
      LINKS,
      record,
    );
    return reads;
  };
  const few = await jobOf('Few', machine.get('Loader')!, [
    ['One', machine.get('Loader')!, permit.get('Road permit')!],
  ]);
  const many = await jobOf(
    'Many',
    machine.get('Loader')!,
    Array.from({ length: 12 }, (_, at) => [
      `Task ${String(at)}`,
      [...machine.values()][at % machine.size]!,
      [...permit.values()][at % permit.size]!,
    ]),
  );
  const [forMany, forFew] = [await asked(many), await asked(few)];
  assert.deepEqual(forMany, forFew);
  const machines = `northstar.app:query.${MACHINE}_list`;
  assert.equal(forMany.filter((id) => id === machines).length, 2);
  // They keep to the time that is left for the page.
  const link = relation(`${JOB}_machine`);
  const within = (withinMs: number) =>
    w.run(w.ben.actor, (view) =>
      w.world.runtime.outsideRecords.linked(view, {
        company: COMPANY,
        links: {
          queryId: `northstar.app:query.${JOB}_list`,
          lists: { [link]: machines },
        },
        recordIds: [many],
        customer: w.ben.worker,
        withinMs,
      }),
    );
  await assert.rejects(within(0), { name: 'TimeoutError' });
  const inTime = (await within(10_000)).get(link)?.get(many);
  assert.ok(inTime && typeof inTime !== 'string');
  assert.equal(inTime.values[field(`${MACHINE}_name`)], 'Loader');
});

test('what the last read brought too late is not shown', async (t) => {
  await w.holdsOnly(w.ben, all);
  let later = 0;
  const now = performance.now.bind(performance);
  t.mock.method(performance, 'now', () => now() + later);
  const seen = (title: string, slow: boolean) => {
    later = 0;
    return withGateway(
      (real) => ({
        invoke: (async (...one: Parameters<SemanticQueryGateway['invoke']>) => {
          const answer = await real.invoke(...one);
          const { queryId } = one[1] as { readonly queryId: string };
          if (slow && queryId === `northstar.app:query.${MACHINE}_list`)
            later = 11_000;
          return answer;
        }) as SemanticQueryGateway['invoke'],
      }),
      title,
      bridge,
    );
  };
  // Beside the record, and on its lines: each is the last read there.
  for (const title of [LINKS, TOOLS]) {
    const slow = await seen(title, true);
    assert.match(slow, /cannot be shown just now/u, title);
    assert.doesNotMatch(slow, /Loader|Digger/u, title);
    assert.match(await seen(title, false), /Loader/u, title);
  }
});

test('a linked record keeps to the rights of the person', async () => {
  const mine = { customer: w.ben.worker };
  // The technician sees own permits only, and not the yes of a machine.
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true });
  const own = await alone(LINKS, bridge, mine);
  assert.equal(own.status, 200, own.html.slice(0, 600));
  assert.equal(fact(own.html, 'Machine · Name'), 'Digger &lt;b&gt;');
  assert.equal(fact(own.html, 'Machine · Show on the site'), undefined);
  assert.deepEqual(own.rows, [
    ['Dig', 'Loader', 'Crane permit'],
    ['Lift', 'Old press', ''],
    ['By hand', GONE, GONE],
  ]);
  assert.match(
    notYours(own.html),
    /“Machine · Show on the site” in “[^”]*”, “[^”]* · Name” in “Tasks”/u,
  );
  assert.doesNotMatch(own.html, /Road permit/u);
  assert.match(own.html, /so not everything is shown/u);
  // Whoever may not open machines is told nothing of them, also not that a
  // link is empty.
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => !id.endsWith(`${MACHINE}_read`),
  });
  const without = await alone(LINKS, bridge, mine);
  assert.equal(without.status, 200);
  assert.equal(fact(without.html, 'Machine · Name'), undefined);
  assert.deepEqual(
    without.rows.map(([, under]) => under),
    ['Crane permit', GONE, GONE],
  );
  assert.match(
    notYours(without.html),
    /“Machine · Name” in “[^”]*”.*“[^”]* · Name” in “Tasks”/u,
  );
  assert.doesNotMatch(without.html, /Digger|Loader|Old press/u);
  assert.match(without.html, /so not everything is shown/u);
});

/** A permit with these links to parties. */
const permitOf = async (name: string, links: Record<string, string> = {}) => {
  const recordId = randomUUID();
  const made = await w.invokeAs(w.ana, `${PERMIT}_create`, {
    recordId,
    values: { [field(`${PERMIT}_name`)]: name },
    relations: Object.fromEntries(
      Object.entries(links).map(([k, v]) => [relation(`${PERMIT}_${k}`), v]),
    ),
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return recordId;
};
/** A finished job of Ben on his own page: what its link names, and what those
 * of its lines name. Whoever looks may see all of it in the application. */
const benSees = async (
  earlier: string | null,
  tasks: readonly Record<string, string>[] = [],
) => {
  await w.holdsOnly(w.ben, all);
  const id = await w.made(
    JOB,
    { name: 'Later', value: '80' },
    { technician: w.ben.worker, ...(earlier && { earlier_job: earlier }) },
  );
  for (const [at, links] of tasks.entries())
    await w.made(
      TASK,
      { line_number: String(at + 1), what: `Task ${String(at)}`, hours: '1' },
      { parent: id, ...links },
    );
  await move('Finish', id);
  const page = await alone(EARLIER, id, { customer: w.ben.worker });
  assert.equal(page.status, 200, page.html.slice(0, 600));
  return {
    html: page.html,
    job: fact(page.html, 'Earlier job · Name'),
    who: fact(page.html, 'Technician · Party name'),
    permits: page.rows.map((row) => row[1]),
    settled: page.rows.map((row) => row[2]),
  };
};
const jobFor = (name: string, technician?: string) =>
  w.made(JOB, { name, value: '80' }, technician ? { technician } : {});

test('a record of another customer that a link of the record names is not shown', async () => {
  const hers = await benSees(await jobFor('Job of Ana', w.ana.worker));
  assert.equal(hers.job, GONE);
  assert.doesNotMatch(hers.html, /Job of Ana/u);
  // It is kept from the customer, and not from whoever looks.
  assert.doesNotMatch(hers.html, /not everything is shown/u);
  const own = await benSees(await jobFor('Job of Ben', w.ben.worker));
  assert.equal(own.job, 'Job of Ben');
  assert.doesNotMatch(own.html, /not everything is shown/u);
  // An empty link says the same.
  assert.equal((await benSees(null)).job, GONE);
});

test('a record of another customer that a line names is not shown', async () => {
  const seen = await benSees(null, [
    { permit: await permitOf('For Ben', { holder: w.ben.worker }) },
    { permit: await permitOf('For Ana', { holder: w.ana.worker }) },
  ]);
  assert.deepEqual(seen.permits, ['For Ben', GONE]);
  assert.doesNotMatch(seen.html, /For Ana/u);
});

test('a link to a customer shows the customer of the page and no other', async () => {
  const { who, settled, html } = await benSees(null, [
    { settled_with: w.ben.worker },
    { settled_with: w.ana.worker },
    {},
  ]);
  assert.match(who!, /^Ben /u);
  // The line that names another customer is left out, and it is said that there
  // are more; one that names none is theirs, for the record is.
  assert.deepEqual(settled, [who, GONE]);
  assert.match(html, /There are more\. Ask us\./u);
  assert.ok(html.includes(OTHERS_LINES_LEFT_OUT));
});

test('a record that could name a customer and names none is not shown', async () => {
  const seen = await benSees(await jobFor('Job of nobody'), [
    { permit: await permitOf('For nobody') },
  ]);
  assert.deepEqual([seen.job, ...seen.permits], [GONE, GONE]);
  assert.doesNotMatch(seen.html, /of nobody|For nobody/u);
});

test('of several links to a customer each that is filled names this one', async () => {
  const [ben, ana] = [w.ben.worker, w.ana.worker];
  const seen = await benSees(null, [
    { permit: await permitOf('Ana pays', { holder: ben, payer: ana }) },
    { permit: await permitOf('Ben pays', { holder: ben, payer: ben }) },
  ]);
  assert.deepEqual(seen.permits, [GONE, 'Ben pays']);
});

test('linked records that could not be read are never told as none', async () => {
  await w.holdsOnly(w.ben, all);
  const mine = { customer: w.ben.worker };
  const { rows } = await w.admin.query<{ table: string }>(
    `SELECT table_name AS table FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = $1`,
    [storedColumn(field(`${MACHINE}_name`))],
  );
  assert.equal(rows.length, 1, JSON.stringify(rows));
  const table = rows[0]!.table;
  await w.admin.query(
    `ALTER TABLE north_star_module.${table} RENAME TO away_for_a_moment`,
  );
  try {
    // The job itself is there; what its lines were done with is not.
    const lines = await alone(TOOLS, bridge, mine);
    assert.equal(lines.status, 200);
    assert.match(lines.html, /<h1>Bridge<\/h1>/u);
    assert.match(lines.lines!, /cannot be shown just now/u);
    assert.doesNotMatch(lines.html, /no lines|<td>–<\/td>/u);
    const page = await alone(LINKS, bridge, mine);
    assert.match(page.html, /cannot be shown just now/u);
    assert.doesNotMatch(page.html, /<dd>–<\/dd>/u);
    const list = await look(viewId(LINKS), mine);
    assert.match(list.html, /cannot be shown just now/u);
    assert.doesNotMatch(list.html, /nothing here at the moment/u);
  } finally {
    await w.admin.query(
      `ALTER TABLE north_star_module.away_for_a_moment RENAME TO ${table}`,
    );
  }
});
