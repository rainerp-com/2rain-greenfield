// postgres-suite: postgres-906 (estimate 170 s)
/**
 * OUTSIDE-1, the lines: what staff see in the preview of a page for everyone,
 * over HTTP, beside what the visitor's own login reads of the same records, on
 * the tables as an installation makes them. The record types are made up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import {
  drawingOfRecord,
  sitePage,
  type RecordAnswer,
} from '../../apps/api/src/site-pages.js';
import { outsidePictureLooks } from '../../packages/postgres-provider/src/outside-pictures.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Json } from '../helpers/outside-door-world.js';
import {
  CHARGE,
  CURRENCY,
  JOB,
  JOB_NAME,
  keptIn,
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
} from '../helpers/outside-lines-world.js';
import {
  ALL_VIEW,
  CHANGES_OF_PARTS,
  JOB_AT,
  MACHINE_AT,
  partShop,
  RESULT,
} from '../helpers/outside-parts-world.js';
import {
  asRead,
  LIKE_ID,
  NONE,
  previewed as previewedAt,
  previewWorld,
} from '../helpers/outside-preview-world.js';
import { putPicture } from '../helpers/outside-pictures-world.js';
import { SITE, viewIdOf } from '../helpers/outside-fixture.js';
import { photo } from '../helpers/made-pictures.js';
import { shopWith } from '../helpers/outside-visitor-world.js';
import { entity, installed, VISIT } from '../helpers/role-reads-fixture.js';

/** A date with a time that the company made itself, a built-in one, one that is
 * only a day, and a text that a form offers as a choice. */
const COUNT = 'stock_count';
const SEEN = `northstar.app:field.${VISIT}_show_outside`;
const OF_COUNT = `northstar.app:relation.${VISIT}_count`;
const COUNTED = `northstar.app:field.${COUNT}_counted_at`;
const RECORDED = `northstar.app:field.${COUNT}_recorded_at`;
const REASON = `northstar.app:field.${COUNT}_reason_code`;
const DUE = `northstar.app:field.${VISIT}_due_back`;
const WHEN = 'When it was counted';
const CHANGES: Parameters<typeof shopWith> = [
  ...CHANGES_OF_PARTS,
  {
    kind: 'addField',
    entity: entity(VISIT),
    field: { label: 'Show outside', type: 'yesNo' },
  },
  {
    kind: 'addLink',
    entity: entity(VISIT),
    label: 'Count',
    target: entity(COUNT),
    required: false,
  },
  {
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: entity(VISIT) },
    fieldId: DUE,
    label: 'Due back',
    required: false,
    zoneSource: { kind: 'perRecordIana', version: 'v1' },
  },
  {
    kind: 'declareOutsideView',
    entity: entity(VISIT),
    audience: 'everyone',
    title: WHEN,
    onlyWhen: SEEN,
    fields: [
      `northstar.app:field.${VISIT}_name`,
      DUE,
      ...[RECORDED, COUNTED, REASON].map((one) => `${OF_COUNT}>${one}`),
    ],
  },
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: 'What was counted',
    parts: [`cards ${viewIdOf(now, WHEN)}`],
  }),
];
const made = shopWith(...CHANGES);
const { design } = made;
const { column, table } = keptIn(made);
/** A choice whose words begin with the code it is kept by. */
const FULL = 'DAMAGE · Damage nobody wrote down';
const inFull = (field: Json): Json => {
  const presentation = field.presentation as { options: Json[] };
  return {
    ...field,
    presentation: {
      ...presentation,
      options: presentation.options.map((one) =>
        one.value === 'DAMAGE' ? { ...one, label: FULL } : one,
      ),
    },
  };
};
const asADay = (authored: Json): Json => {
  // Its form keeps this one as a day alone, as an order keeps its date.
  const form = (authored.surfaces as Json[]).find(({ surfaceId }) =>
    String(surfaceId).endsWith(`${COUNT}_form`),
  )!;
  const editor = form.documentEditor as Record<
    'createValues' | 'headerFields',
    Json[]
  >;
  return {
    ...authored,
    surfaces: (authored.surfaces as Json[]).map((one) =>
      one === form
        ? {
            ...form,
            documentEditor: {
              ...editor,
              // A person enters it now, and the save no more.
              createValues: editor.createValues.filter(
                ({ fieldId }) => fieldId !== COUNTED,
              ),
              headerFields: [
                ...editor.headerFields.map((field) =>
                  field.fieldId === REASON ? inFull(field) : field,
                ),
                { fieldId: COUNTED, label: 'Counted on', dateOnly: true },
              ],
            },
          }
        : one,
    ),
  };
};
const release = installed(asADay as never, CHANGES);
let w: Awaited<ReturnType<typeof previewWorld>>;
before(async () => {
  w = await previewWorld(
    'outside-lines-preview',
    release,
    asADay(design),
    'everyone',
  );
});
after(async () => {
  await w?.app.close();
  await w?.cleaner.end();
});
/** What the band says of values that the page does not show. */
const bandOf = (html: string) =>
  [...html.matchAll(/<p data-outside-left-out>(.*?)<\/p>/gu)].map(
    ([, said]) => said!,
  );
const previewed = (record: string, view = VIEW) =>
  previewedAt(w.app.baseUrl, view, record);
const visited = async (record: string, view = VIEW) => {
  const { rows } = await w.reader.query<{ seen: OneRecord | null }>(
    'SELECT platform.outside_record($1,$2,$3) AS seen',
    [w.door, view, record],
  );
  const { seen } = rows[0]!;
  assert.ok(seen);
  return asRead(seen);
};

/** What stands on the page itself, but for the addresses. */
const mainOf = (html: string) =>
  html
    .slice(html.indexOf('<main'), html.indexOf('</main>'))
    .replaceAll(/(?:href|src)="[^"]*"/gu, 'to=""');
/** The same record as `staff site` draws it, from what its reader gives. */
const drawnBySite = async (record: string, view = VIEW) => {
  const { rows } = await w.reader.query<{ seen: RecordAnswer }>(
    'SELECT platform.outside_record($1,$2,$3) AS seen',
    [w.door, view, record],
  );
  return mainOf(
    sitePage(
      'Harbour Tools',
      drawingOfRecord({ language: 'en', look: null }, view, rows[0]!.seen, {
        record: () => '/r/1.a',
        picture: () => '/p/1.a',
        next: () => '1.a',
        keep: () => '',
      }),
    ),
  );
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
  // The reader leaves such a text out, and the band says so.
  const texts = await jobOf('Shed', like, [['shop.north:gate', {}]]);
  const beside = await previewed(texts);
  const visitors = await visited(texts);
  assert.deepEqual(bandOf(beside.html), [
    `${LIKE_ID}: “Machine · Remark” in “What we have done”, “What” in “Tasks”`,
  ]);
  assert.doesNotMatch(beside.html.replaceAll(LIKE_ID, ''), /shop\.north/u);
  assert.deepEqual(
    [beside.values, beside.lines],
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
      ['Charge', '9.90 CAD'],
      ['Kind', 'Repair'],
      ['Place · Name', 'Yard'],
    ],
    [
      ['What', 'Posts'],
      ['Used machine · Name', NONE],
      ['Rate', '–'],
      ['Charge', '100.00 CAD'],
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

test('a choice or a currency that this release does not know is told to nobody, and staff read beside the page that it is left out', async () => {
  const NOWHERE = 'northstar.app:option.custom_machines_size_of_later';
  const NO_KIND = 'northstar.app:option.custom_jobs_lines_kind_of_later';
  const LEFT_OUT = 'Not shown outside: this choice is not known';
  // A later release took more choices, and was rolled back.
  for (const [local, id] of [
    [MACHINE, SIZE],
    [TASK, KIND],
    [JOB, CURRENCY],
  ] as const) {
    const name = `north_star_module."${table(local).physicalTableName}"`;
    const { rows } = await w.admin.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint WHERE contype='c' AND conrelid=$1::regclass
         AND conkey=ARRAY(SELECT attnum FROM pg_attribute WHERE attrelid=$1::regclass AND attname=$2)`,
      [name, column(local, id)],
    );
    for (const { conname } of rows)
      await w.admin.query(`ALTER TABLE ${name} DROP CONSTRAINT "${conname}"`);
  }
  const machine = await w.made(MACHINE, { name: 'Mixer', remark: 'Red' });
  await put(MACHINE, machine, SIZE, NOWHERE);
  await put(MACHINE, machine, SITE, true);
  const job = await w.made(JOB, { name: 'Floor', value: '80' });
  await put(JOB, job, OF_JOB, machine);
  await put(JOB, job, CURRENCY, 'q7x');
  for (const [at, kind] of [
    NO_KIND,
    'northstar.app:option.custom_jobs_lines_kind_paint',
  ].entries()) {
    const line = await w.made(
      TASK,
      { line_number: String(at + 1), what: `Coat ${String(at)}`, hours: '1' },
      { parent: job },
    );
    await put(TASK, line, KIND, kind);
    await put(TASK, line, CHARGE, '9.90');
  }
  await finish(job);
  const band = (html: string) => bandOf(html)[0];
  const page = (html: string) => html.slice(html.indexOf('<header'));

  // One record, what it links to and its lines, as the visitor reads them.
  const { html, ...preview } = await previewed(job);
  const seen = await visited(job);
  assert.doesNotMatch(html, /of_later|q7x/u, 'an ID or a code is shown');
  assert.deepEqual(
    { ...preview, lines: undefined },
    { ...seen, lines: undefined },
  );
  // A line keeps its place; what it lacks leaves an empty cell, no dash.
  assert.deepEqual(
    preview.lines.map((line) => line.filter(([, text]) => text !== '')),
    seen.lines!.map((line) => line.filter(([, text]) => text !== '')),
  );
  assert.equal(await drawnBySite(job), mainOf(html));
  assert.deepEqual(preview.lines[0]!.at(-2), ['Kind', '']);
  assert.ok(!preview.values.some(([label]) => label === 'Machine · Size'));
  assert.ok(!preview.lines[0]!.some(([label]) => label === 'Charge'));
  assert.equal(
    band(html),
    `${LEFT_OUT}: “Machine · Size” in “What we have done”, “Charge” in “Tasks”, “Kind” in “Tasks”`,
  );
  assert.doesNotMatch(page(html), /Not shown outside|Unknown/u);

  // The records of a view, with a choice of their own and one they link to.
  for (const view of ['What we rent', 'What we have done']) {
    const answer = await fetch(
      `${w.app.baseUrl}/?${new URLSearchParams({ outside: viewIdOf(partShop.design, view), company: COMPANY }).toString()}`,
      { headers: { cookie: 'northstar-demo-actor=manager' } },
    );
    const list = await answer.text();
    assert.equal(answer.status, 200, list.slice(0, 400));
    assert.doesNotMatch(list, /of_later|q7x/u, 'an ID is shown');
    const card = /<li>(?:(?!<\/li>).)*Mixer.*?<\/li>/su.exec(list)?.[0];
    assert.ok(card, view);
    assert.doesNotMatch(card, /Size/u);
    assert.match(
      bandOf(list).find((one) => one.startsWith(LEFT_OUT)) ?? '',
      /Size” in “/u,
    );
  }
  // Where all of it is known nothing is said.
  const known = await w.made(JOB, { name: 'Known', value: '80' });
  await finish(known);
  assert.equal(band((await previewed(known)).html), undefined);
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
  const looks = outsidePictureLooks(w.cleaner);
  for (let n = 0; n < 4; n += 1) assert.deepEqual((await looks()).failed, []);
  const small = async (record: string) =>
    (
      await w.reader.query<{ copy: Buffer | null }>(
        'SELECT platform.outside_picture($1,$2,$3,$4) AS copy',
        [w.door, ALL_VIEW, record, RESULT.name],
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
      w.app.baseUrl + pictured[1]!.replaceAll('&amp;', '&'),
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
  // The reader leaves such an address out, and the band says so.
  const said = await previewed(like, ALL_VIEW);
  assert.ok(
    bandOf(said.html).includes(
      `${LIKE_ID}: “Site” in “All of it”, “Machine · Stands at” in “All of it”`,
    ),
    bandOf(said.html).join(' | '),
  );
  assert.deepEqual(
    said.values.filter(([label]) => label !== 'Result'),
    (await visited(like, ALL_VIEW)).values,
  );
});

test('a date with a time, one that is only a day and a text offered as a choice read the same for staff as on the site', async () => {
  const place = randomUUID();
  // All companies share the places.
  const shared = await w.invokeAs(w.ana, 'location_create', {
    recordId: place,
    values: {
      'northstar.app:field.location_code': 'YARD-1',
      'northstar.app:field.location_name': 'Yard',
      'northstar.app:field.location_type':
        'northstar.app:option.location_type_yard',
    },
  });
  assert.equal(shared.outcome, 'succeeded', JSON.stringify(shared));
  const count = await w.made(COUNT, {
    kind: 'northstar.app:option.stock_count_kind_initial',
    state: 'northstar.app:option.stock_count_state_draft',
    location_id: place,
    counted_at: '2026-12-10T00:00:00.000Z',
  });
  // 17:00 of 10 December in Edmonton is midnight of the next day in UTC.
  await put(COUNT, count, REASON, 'DAMAGE');
  await put(COUNT, count, RECORDED, '2026-12-10T17:00:00-07:00');
  const visit = await w.made(VISIT, {
    name: 'Count day',
    show_outside: true,
    due_back: {
      schemaVersion: 'northstar.date-time-value/v1',
      civil: '2026-12-10T17:00',
      zone: 'America/Edmonton',
    },
  });
  await put(VISIT, visit, OF_COUNT, count);
  const view = viewIdOf(design, WHEN);
  const { html, ...preview } = await previewed(visit, view);
  const seen = await visited(visit, view);
  assert.deepEqual(preview.values, seen.values);
  // In these words: the hour of the place, a day, and the words of a choice.
  const plain = (values: readonly unknown[][]) =>
    values.map(([label, text]) => [
      label,
      String(text).replaceAll('\u202f', ' '),
    ]);
  assert.deepEqual(plain(preview.values), [
    ['Due back', 'Dec 10, 2026, 17:00'],
    ['Count · Recorded at', 'Dec 11, 2026, 12:00 AM UTC'],
    ['Count · Counted at', 'Dec 10, 2026'],
    // The whole words, for people outside do not know the code.
    ['Count · Reason code', FULL],
  ]);
  // And the owner read each of them before they signed.
  const reasons = /Count · Reason code \(([^)]*)\)/u.exec(w.signed.records!);
  assert.ok(reasons, w.signed.records);
  assert.ok(reasons[1]!.split(', ').includes(FULL), reasons[1]);
  assert.ok(reasons[1]!.split(', ').length > 1);
  assert.equal(await drawnBySite(visit, view), mainOf(html));
  // A code that no form gives words to is left out, never told.
  await put(COUNT, count, REASON, 'ELSEWHERE');
  const other = await previewed(visit, view);
  assert.doesNotMatch(other.html, /ELSEWHERE/u);
  assert.match(bandOf(other.html).join(' '), /“Count · Reason code” in/u);
  assert.deepEqual(other.values, (await visited(visit, view)).values);
  assert.equal(await drawnBySite(visit, view), mainOf(other.html));
});
