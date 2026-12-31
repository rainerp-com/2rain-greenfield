// postgres-suite: postgres-917 (estimate 110 s)
/**
 * OUTSIDE-1, looking further: a page with an order, choices, a search and more
 * records than it shows at once, as staff see it in the preview and as `staff
 * site` serves it, for the same questions: the same letter by letter but for the
 * addresses. Record types and words are made up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import { writeSiteHost } from '../../apps/api/src/site-host.js';
import { renderOutsidePreview } from '../../apps/web/src/surface-runtime.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Json } from '../helpers/outside-door-world.js';
import {
  CHANGES_OF_MORE,
  ESTIMATE,
  HOUR,
  mixed,
  MIXED_LABELS,
  PAGE_TITLE,
  sizeOf,
  Z,
  ZIBBET,
  zibbets,
  zibbetColumn,
  zibbetTable,
} from '../helpers/outside-more-world.js';
import {
  DONE,
  JOB,
  keptIn,
  MACHINE,
  OF_JOB,
  STAGE,
} from '../helpers/outside-lines-world.js';
import { previewWorld } from '../helpers/outside-preview-world.js';
import {
  addressOf,
  pageIdOf,
  startedSite,
  WEST,
} from '../helpers/outside-site-world.js';
import { shopWith } from '../helpers/outside-visitor-world.js';
import { viewIdOf } from '../helpers/outside-fixture.js';
import { hide, installed, TECHNICIAN } from '../helpers/role-reads-fixture.js';

/** The same records in other orders, each on a page of its own. */
const ORDERS = [
  ['note', 'yes'],
  ['deposit', undefined],
  ['due', 'yes'],
  ['length', undefined],
] as const;
const titled = (one: string) => `By ${one}`;
/** Jobs with parts of their machine among their own: as they come, and in an
 * order, up and down. */
const TURNS = [
  ['Turns', {}],
  ['Turns up', { orderBy: ESTIMATE }],
  ['Turns down', { orderBy: ESTIMATE, orderDown: 'yes' }],
] as const;
const CHANGES: Parameters<typeof shopWith> = [
  ...CHANGES_OF_MORE,
  // Ben's role does not see these two.
  hide(ZIBBET, Z.note, Z.size),
  ...ORDERS.flatMap(([one, orderDown]) => [
    zibbets({
      title: titled(one),
      orderBy: Z[one],
      ...(orderDown && { orderDown }),
      search: 'yes',
    }),
    (now: Json) => ({
      kind: 'declareOutsidePage',
      audience: 'everyone',
      title: titled(one),
      parts: [`table ${viewIdOf(now, titled(one))}`],
    }),
  ]),
  zibbets({ title: 'To keep', basket: 'yes' }),
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: 'To keep',
    parts: ['table', 'cards'].map((as) => `${as} ${viewIdOf(now, 'To keep')}`),
  }),
  ...TURNS.flatMap(([title, more]) => [
    (now: Json) => mixed(now, { title, ...more }),
    (now: Json) => ({
      kind: 'declareOutsidePage',
      audience: 'everyone',
      title,
      parts: ['table', 'cards'].map((as) => `${as} ${viewIdOf(now, title)}`),
    }),
  ]),
];
const made = shopWith(...CHANGES);
const { design } = made;
let w: Awaited<ReturnType<typeof previewWorld>>;
let site: Awaited<ReturnType<typeof startedSite>>;
const ids: string[] = [];
before(async () => {
  w = await previewWorld(
    'outside-more-preview',
    installed(((one: unknown) => one) as never, CHANGES),
    design,
    'everyone',
  );
  const scope = { tenantId: w.tenant, environmentId: w.environment };
  await writeSiteHost(w.admin, scope, COMPANY, WEST);
  const { rows } = await w.admin.query<{ number: string }>(
    'SELECT restore_generation AS number FROM platform.contact_realms',
  );
  const url = new URL(w.world.databaseUrl);
  site = await startedSite(
    {
      host: url.hostname,
      port: Number(url.port),
      database: url.pathname.slice(1),
    },
    rows[0]!.number,
  );
  const table = `north_star_module."${zibbetTable.physicalTableName}"`;
  // An import or a release of before keeps what no form gives.
  const { rows: rules } = await w.admin.query<{ conname: string }>(
    "SELECT conname FROM pg_constraint WHERE contype='c' AND conrelid=$1::regclass",
    [table],
  );
  for (const { conname } of rules)
    await w.admin.query(`ALTER TABLE ${table} DROP CONSTRAINT "${conname}"`);
  // As staff left them, and some as no form leaves them: a text like an ID and
  // an amount whose currency is not in plain letters do not go out.
  const one = await w.made(ZIBBET, {
    name: 'As a form gives it',
    currency: 'CAD',
    due_back: {
      schemaVersion: 'northstar.date-time-value/v1',
      civil: '2026-07-01T08:00',
      zone: 'Europe/Brussels',
    },
  });
  const values = Object.entries({
    [Z.name]: "'Zib '||lpad((n*7%60)::text,2,'0')",
    [Z.shown]: 'n%20<>19',
    [Z.currency]: "CASE WHEN n%8=0 THEN 'q7x' ELSE 'CAD' END",
    [Z.note]: `CASE n%5 WHEN 0 THEN NULL WHEN 1 THEN 'shop.north:gate'||n ELSE 'Note '||(n%9)||' é_%' END`,
    [Z.count]: 'n%7',
    [Z.deposit]: 'CASE WHEN n%6>0 THEN n*13%50 END',
    [Z.length]: 'CASE WHEN n%4>0 THEN n%11+0.5 END',
    [Z.size]: `CASE n%4 WHEN 0 THEN NULL WHEN 1 THEN '${sizeOf('small')}' ELSE '${sizeOf('large')}' END`,
    [Z.ready]: 'CASE n%3 WHEN 0 THEN NULL WHEN 1 THEN true ELSE false END',
    [Z.due]: "timestamptz '2026-07-01T06:00:00Z'+n%13*interval '1 day'",
    [HOUR]: "timestamp '2026-07-01T08:00:00'+n%13*interval '1 day'",
  }).map(([id, value]) => `'${zibbetColumn(id)}', ${value}`);
  const { rows: kept } = await w.admin.query<{ columns: string }>(
    `SELECT string_agg(quote_ident(attname), ',') AS columns FROM pg_attribute
      WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`,
    [table],
  );
  const { columns } = kept[0]!;
  const { rows: made } = await w.admin.query<{ id: string }>(
    `INSERT INTO ${table} (${columns}) SELECT ${columns} FROM generate_series(1,60) n CROSS JOIN LATERAL (
       SELECT (jsonb_populate_record(t, to_jsonb(t) || jsonb_build_object('record_id', gen_random_uuid(), ${values.join(', ')}))).*
         FROM ${table} t WHERE t.record_id=$1) x RETURNING record_id AS id`,
    [one],
  );
  ids.push(...made.map(({ id }) => id));
});
after(async () => {
  await site?.stop();
  await w?.app.close();
  await w?.cleaner.end();
});

/** What stands on the page itself, but for where it leads. */
const mainOf = (html: string) =>
  html
    .slice(html.indexOf('<main'), html.indexOf('</main>'))
    .replaceAll(/<input type="hidden" name="(?!list)[^>]*>/gu, '')
    .replaceAll(/(?:href|src|action)="[^"#]*(#[^"]*)?"/gu, 'to="$1"');
const linkTo = (html: string, text: string, from = '<main') =>
  new RegExp(`<a href="([^"]*)">${text}</a>`, 'u')
    .exec(html.slice(html.indexOf(from)))?.[1]
    ?.replaceAll('&amp;', '&');
const PREVIEW = { cookie: 'northstar-demo-actor=manager' };
const previewed = async (path: string) => {
  const answer = await fetch(new URL(path, w.app.baseUrl), {
    headers: PREVIEW,
  });
  const html = await answer.text();
  assert.equal(answer.status, 200, html.slice(0, 300));
  assert.doesNotMatch(html, /not everything is shown|cannot be shown/u);
  return html;
};
const pageOf = (title: string, asked: Record<string, string> = {}) => ({
  preview: `/?${new URLSearchParams({ outside: pageIdOf(design, title), company: COMPANY, ...asked }).toString()}`,
  site: `/${addressOf(design, title)}?${new URLSearchParams(asked).toString()}`,
});
/** Both, one page after the other by their own links, and how many there were. */
const alike = async (title: string, asked: Record<string, string> = {}) => {
  let at: { preview?: string | undefined; site?: string | undefined } = pageOf(
    title,
    asked,
  );
  const seen: string[] = [];
  for (let pages = 1; ; pages += 1) {
    const [staff, visitors] = await Promise.all([
      previewed(at.preview!),
      site.get(at.site!.split('#')[0]!),
    ]);
    assert.equal(visitors.status, 200);
    const main = mainOf(visitors.text);
    assert.equal(mainOf(staff), main, `${title} ${JSON.stringify(asked)}`);
    for (const id of ids) assert.ok(!visitors.text.includes(id));
    const [first = ''] = main.split('data-outside-part="records"').slice(1);
    seen.push(...[...first.matchAll(/Zib \d\d/gu)].map(([one]) => one));
    at = {
      preview: linkTo(staff, 'Show more'),
      site: linkTo(visitors.text, 'Show more'),
    };
    if (!at.site) return { pages, seen, text: visitors.text };
  }
};

test('a page reads the same for staff as on the site, whatever is asked of it, page after page', async () => {
  const all = await alike(PAGE_TITLE);
  assert.equal(all.pages, 3);
  assert.equal(new Set(all.seen).size, 57);
  assert.deepEqual(all.seen, [...all.seen].sort());
  const large = await alike(PAGE_TITLE, { list: '1', 'by:Size': 'Large' });
  assert.ok(large.pages > 1 && large.seen.length < 57);
  for (const [asked, some] of [
    [{ list: '1', find: 'note 3' }, true],
    [{ list: '1', find: 'É_%' }, true],
    [{ list: '1', find: 'gate' }, false],
    [{ list: '1', 'by:Ready': 'no', 'by:Size': 'Small' }, true],
    // What does not fit the page is not looked at.
    [{ list: '1', 'by:Size': 'Later', 'by:Name': 'x' }, true],
    [{ list: '2', find: 'nothing like it' }, true],
    [{ list: '9', find: 'x' }, true],
  ] as const) {
    const { seen, text } = await alike(PAGE_TITLE, asked);
    assert.equal(seen.length > 0, some, JSON.stringify(asked));
    if (!some) assert.match(text, /Nothing fits\./u);
  }
  assert.ok(
    (await alike(PAGE_TITLE, { list: '1', find: 'note 3' })).seen.length < 20,
  );
});

test('in every order, also of values that do not go out, both show the same', async () => {
  for (const [one] of ORDERS) {
    const { pages, seen } = await alike(titled(one));
    assert.equal(pages, 3, one);
    assert.equal(new Set(seen).size, 57, one);
  }
});

test('with fields of a linked record among its own both show them in the order of the design, whether or not the records have one', async () => {
  const { table, column } = keptIn(made);
  for (const [name, estimate] of [
    ['Fence', '3'],
    ['Gate', '1'],
    ['Roof', '2'],
  ] as const) {
    const machine = await w.made(MACHINE, { name: `For ${name}` });
    const job = await w.made(JOB, { name, value: '80', estimate });
    await w.admin.query(
      `UPDATE north_star_module."${table(JOB).physicalTableName}" SET "${column(JOB, OF_JOB)}"=$2, "${column(JOB, STAGE)}"=$3 WHERE record_id=$1`,
      [job, machine, DONE],
    );
  }
  for (const [title, names] of [
    ['Turns', null],
    ['Turns up', ['Gate', 'Roof', 'Fence']],
    ['Turns down', ['Fence', 'Roof', 'Gate']],
  ] as const) {
    const at = pageOf(title);
    const [staff, visitors] = await Promise.all([
      previewed(at.preview),
      site.get(at.site),
    ]);
    const main = mainOf(visitors.text);
    assert.equal(mainOf(staff), main, title);
    const cells = (tag: string) =>
      [...main.matchAll(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, 'gu'))].map(
        ([, cell]) => cell!.replaceAll(/<[^>]*>/gu, ''),
      );
    assert.deepEqual(cells('th'), MIXED_LABELS, title);
    const rows = cells('td');
    assert.equal(rows.length, 12, title);
    if (names)
      assert.deepEqual(
        [1, 5, 9].map((n) => rows[n]),
        names,
        title,
      );
  }
});

test('a record that is taken off between two pages begins the list again, for both', async () => {
  const first = pageOf(PAGE_TITLE);
  const [staff, visitors] = await Promise.all([
    previewed(first.preview),
    site.get(first.site),
  ]);
  const next = {
    preview: linkTo(staff, 'Show more')!,
    site: linkTo(visitors.text, 'Show more')!.split('#')[0]!,
  };
  const last = new URL(next.preview, w.app.baseUrl).searchParams.get('after');
  assert.ok(ids.includes(last!));
  const show = (is: boolean) =>
    w.admin.query(
      `UPDATE north_star_module."${zibbetTable.physicalTableName}" SET "${zibbetColumn(Z.shown)}"=$2 WHERE record_id=$1`,
      [last, is],
    );
  await show(false);
  try {
    const [a, b] = [await previewed(next.preview), await site.get(next.site)];
    assert.match(b.text, /This list has changed, so it begins again\./u);
    assert.equal(mainOf(a), mainOf(b.text));
    // The same words for a record that never was.
    const never = await previewed(next.preview.replace(last!, randomUUID()));
    assert.equal(mainOf(never), mainOf(b.text));
    const forged = await site.get(
      next.site.replace(/after=[^&]*/u, 'after=1.x'),
    );
    assert.equal(mainOf(forged.text), mainOf(b.text));
    // An address of a record is none of a next page, and the other way round.
    const record = /href="\/r\/([^"]*)"/u;
    assert.equal(record.exec(visitors.text), null);
    const after = new URL(next.site, 'https://x.test').searchParams.get(
      'after',
    )!;
    assert.equal((await site.get(`/r/${after}`)).status, 404);
  } finally {
    await show(true);
  }
});

test('to staff who do not see a field nothing is ordered, offered or found by it, and the band says so', async () => {
  const look = async (title: string, asked: Record<string, string> = {}) => {
    const { preview } = pageOf(title, asked);
    return w.run(w.ben.actor, async (view) => {
      const { queryGateway, outsideRecords } = w.world.runtime;
      const { html, statusCode } = await renderOutsidePreview(
        view,
        new URL(preview, 'http://x'),
        { queryGateway, outsideRecords } as never,
      );
      assert.equal(statusCode ?? 200, 200, html.slice(0, 600));
      return html;
    });
  };
  const names = (html: string) =>
    [...html.matchAll(/<h3>(Zib \d\d)<\/h3>|<tr><td>(Zib \d\d)<\/td>/gu)].map(
      ([, card, row]) => card ?? row!,
    );
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true });
  const page = await look(PAGE_TITLE);
  assert.match(page, /not everything is shown/u);
  assert.match(page, /name="by:Ready"/u);
  assert.doesNotMatch(page, /name="by:Size"|Large/u);
  const first = names(page);
  assert.ok(first.length >= 24);
  // Asked all the same it changes nothing.
  assert.deepEqual(
    names(await look(PAGE_TITLE, { list: '1', 'by:Size': 'Large' })),
    first,
  );
  assert.deepEqual(
    names(await look(PAGE_TITLE, { list: '1', find: 'note 3' })),
    [],
  );
  assert.ok(
    names(await look(PAGE_TITLE, { list: '1', find: 'zib 03' })).length > 0,
  );
  // The order of the note would tell it: here it is that of the records alone.
  const { rows } = await w.admin.query<{ name: string }>(
    `SELECT "${zibbetColumn(Z.name)}" AS name FROM north_star_module."${zibbetTable.physicalTableName}"
      WHERE record_id=ANY($1) AND "${zibbetColumn(Z.shown)}" ORDER BY record_id LIMIT 24`,
    [ids],
  );
  assert.deepEqual(
    names(await look(titled('note'))),
    rows.map(({ name }) => name),
  );
});

test('the preview shows where the button that keeps a record stands, and nobody presses it there', async () => {
  const at = pageOf('To keep');
  const [staff, visitors] = await Promise.all([
    previewed(at.preview),
    site.get(at.site),
  ]);
  const main = mainOf(staff);
  const buttons = [
    ...main.matchAll(
      /<button type="button" class="outside-press" disabled[^>]*>Keep<\/button>/gu,
    ),
  ];
  // Of each of 24 records, in the table and on its card.
  assert.equal(buttons.length, 48);
  assert.doesNotMatch(main, /method="post"/u);
  // Else it is the page of the site, where nobody keeps anything yet.
  assert.equal(
    main
      .replaceAll(/<button type="button"[^>]*>Keep<\/button>/gu, '')
      .replaceAll('<td></td></tr>', '</tr>')
      .replaceAll('<th scope="col">Basket</th>', ''),
    mainOf(visitors.text).replaceAll('<td></td></tr>', '</tr>'),
  );
});
