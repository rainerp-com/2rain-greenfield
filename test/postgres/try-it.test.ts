// postgres-suite: postgres-191 (estimate 60 s)
/**
 * OUTSIDE-1-B1 over HTTP: what “Try it” tells whom, in whose company, about
 * record types made up here and named by no code; that nothing is saved; and
 * that the database keeps the block closed in the real sign-in.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before, beforeEach } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { placeOf } from '../../apps/web/src/own-page.js';
import { freeQuestionId } from '../../packages/canonical-model/src/booking-free-question.js';
import { registerEngineSourceProvider } from '../../packages/canonical-model/src/engine-sources.js';
import { registerEngineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import {
  DOOR_PEOPLE,
  DOOR_STATES,
  DOORS,
  DOORS_SOURCE,
} from '../../packages/canonical-model/src/outside-doors-source.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';
import { COMPANY } from '../agent/agent-world.js';
import { entity, shop } from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import {
  ASKS_PAGE,
  asksPage,
  BABBLES,
  forEveryone,
  GLINT,
  glint,
  glintAsked,
  OFFICE,
  onTheSite,
  QUILLON,
  SAID,
  TRIP,
  tryItRelease,
  TYPES,
  VORPAL,
  ZIBBET,
} from '../helpers/try-it-world.js';

// The third question: one row, given to the two lists every engine is on.
registerEngineSourceProvider(glint);
registerEngineSourceReader(glint);

let w: Awaited<ReturnType<typeof roleReadsWorldOf>>;
const LISTED = [onTheSite, forEveryone, readyList(DOORS_SOURCE)];
const design = shop(...TYPES, asksPage(), ...LISTED).authored;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
const ids: Record<string, string> = {};
before(async () => {
  const release = tryItRelease(...LISTED);
  w = await roleReadsWorldOf('try-it', release);
  for (const name of ['Amber', 'Birch'])
    ids[name] = await w.made(ZIBBET, { name });
  ids.Vorpal = await w.made(VORPAL, { name: 'Vorpal one' });
  ids.Quillon = await w.made(QUILLON, { name: 'Quill' });
  ids.Trip = await w.made(TRIP, { name: 'A trip' });
  ids.Other = await w.made(
    ZIBBET,
    { name: 'Of the other company' },
    {},
    w.ana,
    w.companyB,
  );
  const held = await w.act(w.ana, TRIP, 'zibbet_hold', ids.Trip, {
    arguments: {
      resourceId: ids.Amber,
      quantity: '1',
      interval: {
        kind: 'time',
        start: '2027-06-10T09:00',
        end: '2027-06-12T09:00',
      },
    },
  });
  assert.equal(held.outcome, 'succeeded', JSON.stringify(held));
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
  });
});
after(() => app?.close());
beforeEach(() => w.holdsOnly(w.ben, { key: OFFICE, may: () => true }));

/** The list a company made over a source, as its design holds it. */
const surfaceOver = (sourceId: string): string =>
  (
    design.surfaces as {
      surfaceId: string;
      list?: { source?: { sourceId: string } };
    }[]
  ).find(({ list }) => list?.source?.sourceId === sourceId)!.surfaceId;
const FREE = freeQuestionId(entity(ZIBBET));
const HOURS = freeQuestionId(entity(VORPAL));
const place = (question: string) => placeOf(`try ${question}`);
/** The page as the form of one question asks for it. */
const asked = async (
  question: string,
  typed: Record<string, string>,
  company: string = COMPANY,
) => {
  const prefix = `try.${place(question)}.`;
  const query = new URLSearchParams({
    own: ASKS_PAGE,
    company,
    ...Object.fromEntries(
      Object.entries({ _press: 'ask', ...typed }).map(([name, value]) => [
        prefix + name,
        value,
      ]),
    ),
  });
  const response = await fetch(`${app.baseUrl}/?${query.toString()}`, {
    headers: { cookie: 'northstar-demo-actor=buyer' },
    redirect: 'manual',
  });
  const html = await response.text();
  const part =
    html
      .split('<section class="panel own-try"')
      .find((one) => one.includes(`data-own-place="${place(question)}"`)) ?? '';
  return {
    status: response.status,
    html,
    // Without the scripts, which hold sentences of their own.
    main: html.slice(html.indexOf('<main'), html.lastIndexOf('</main>')),
    part,
    said: [
      ...part.matchAll(
        /data-try-answer="(\w+)"><strong>([^<]*)<\/strong> <span>([^<]*)</gu,
      ),
    ].map(([, as, words, about]) => ({ as, words, about })),
    problem: /data-field-error><span[^>]*>Error: <\/span>([^<]*)/u.exec(
      part,
    )?.[1],
  };
};
const zibbets = (
  from: string,
  until: string,
  ...lines: readonly (readonly [thing: string, howMany?: string])[]
) =>
  asked(FREE, {
    from,
    until,
    ...Object.fromEntries(
      lines.flatMap(([thing, howMany], at) => [
        [`lines.${String(at)}.thing`, thing],
        ...(howMany ? [[`lines.${String(at)}.howMany`, howMany]] : []),
      ]),
    ),
  });
const TAKEN = ['2027-06-11T09:00', '2027-06-11T17:00'] as const;
const LATER = ['2027-07-11T09:00', '2027-07-11T17:00'] as const;
const as = ({ said }: Awaited<ReturnType<typeof asked>>) =>
  said.map((one) => one.as);

test('the page draws each question by what it asks, and answers nothing before it is asked', async () => {
  const page = await asked(FREE, { _press: '' });
  assert.equal(page.status, 200);
  assert.doesNotMatch(page.main, /data-own-failed/u);
  assert.match(page.part, /Is a Zibbet free\?/u);
  assert.match(page.part, /type="datetime-local"[^>]*name="try\.[^"]+\.from"/u);
  assert.match(page.part, />Amber</u);
  assert.doesNotMatch(page.part, /Of the other company/u);
  assert.deepEqual(page.said, []);
  // The made-up one is drawn by the same block, by its own kinds of ask.
  const third = await asked(GLINT, { _press: '' });
  assert.match(third.part, /Is it warm/u);
  assert.match(third.part, /type="date"/u);
  assert.match(third.part, /In the sun/u);
  assert.match(third.part, />Quill</u);
});

test('free or not, in the words of the company, for each line', async () => {
  const taken = await zibbets(...TAKEN, [ids.Amber!], [ids.Birch!]);
  assert.deepEqual(
    taken.said.map(({ words }) => words),
    [SAID.no, SAID.yes],
  );
  assert.match(taken.said[0]!.about!, /Zibbets: Amber/u);
  assert.deepEqual(as(await zibbets(...LATER, [ids.Amber!])), ['yes']);
});

test('the made-up third question is answered on the same page', async () => {
  const { said } = await asked(GLINT, {
    day: '2027-06-11',
    'glints.0.which': ids.Quillon!,
    'glints.0.sunny': 'yes',
    'glints.1.which': ids.Quillon!,
    'glints.1.sunny': 'no',
  });
  assert.deepEqual(
    said.map(({ words }) => words),
    [SAID.yes, SAID.no],
  );
});

test('whatever an engine says beside yes and no never leaves', async () => {
  const { html, said } = await asked(GLINT, {
    day: '2027-01-01',
    'glints.0.which': ids.Quillon!,
    'glints.0.sunny': 'yes',
  });
  assert.doesNotMatch(html, /4711|Secret Customer/u);
  assert.ok(!html.includes(BABBLES));
  assert.deepEqual(
    said.map(({ words }) => words),
    [SAID.unsure],
  );
  // Nor does what our own engine counted, nor its words for it.
  const own = await zibbets(...TAKEN, [ids.Amber!, '2']);
  assert.doesNotMatch(
    own.part,
    /available|remaining|segments|shortfall|conflict/u,
  );
});

test('more than may be asked is one answer, also spread over lines, and nobody is asked', async () => {
  const above = [
    await zibbets(...LATER, [ids.Birch!, '3']),
    await zibbets(...TAKEN, [ids.Amber!, '3']),
    await zibbets(...LATER, [ids.Birch!, '1.5'], [ids.Birch!, '1']),
  ];
  assert.deepEqual(above.map(as), [
    ['unsure'],
    ['unsure'],
    ['unsure', 'unsure'],
  ]);
  // Up to it the lines about one thing are counted together: one Birch is not two.
  assert.deepEqual(as(await zibbets(...LATER, [ids.Birch!], [ids.Birch!])), [
    'no',
    'no',
  ]);
  // Nothing in an address says how many may be asked.
  const more = await asked(FREE, {
    from: LATER[0],
    until: LATER[1],
    'lines.0.thing': ids.Birch!,
    'lines.0.howMany': '3',
    most: '99',
  });
  assert.deepEqual(as(more), ['unsure']);
});

test('a record of another company, one that may not be read and one that is not there are answered alike', async () => {
  const nobody = randomUUID();
  const [other, none] = await Promise.all([
    zibbets(...LATER, [ids.Other!]),
    zibbets(...LATER, [nobody]),
  ]);
  assert.deepEqual(as(none), ['unsure']);
  assert.deepEqual(other.said, none.said);
  const bare = (html: string) =>
    html
      .replaceAll(ids.Other!, 'ID')
      .replaceAll(nobody, 'ID')
      .replaceAll(/<time[^>]*>[^<]*<\/time>/gu, '');
  assert.equal(bare(other.part), bare(none.part));
  // In its own company it is answered, for who works there.
  const there = await asked(
    FREE,
    { from: LATER[0], until: LATER[1], 'lines.0.thing': ids.Other! },
    w.companyB,
  );
  assert.deepEqual(as(there), ['yes']);
  // An engine is never told of a record its asker may not read.
  glintAsked.length = 0;
  const hidden = await asked(GLINT, {
    day: '2027-06-11',
    'glints.0.which': ids.Amber!,
    'glints.0.sunny': 'yes',
  });
  assert.deepEqual(as(hidden), ['unsure']);
  assert.deepEqual(glintAsked, []);
});

test('who may not ask what is free does not meet the question, and meets the others', async () => {
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => !id.includes(`${ZIBBET}_availability`),
  });
  const { status, part, main } = await zibbets(...LATER, [ids.Birch!]);
  assert.equal(status, 200);
  assert.equal(part, '');
  assert.doesNotMatch(main, /Is a Zibbet free|data-own-failed/u);
  assert.match(main, /Is it warm/u);
});

test('a thing with working hours is free only while it works', async () => {
  const vorpal = (from: string, until: string) =>
    asked(HOURS, { from, until, 'lines.0.thing': ids.Vorpal! });
  // Friday morning, Friday night, Saturday.
  const said = await Promise.all([
    vorpal('2027-06-11T09:00', '2027-06-11T12:00'),
    vorpal('2027-06-11T20:00', '2027-06-11T22:00'),
    vorpal('2027-06-12T09:00', '2027-06-12T12:00'),
  ]);
  assert.deepEqual(said.map(as), [['yes'], ['no'], ['no']]);
});

test('what cannot be asked is said at its box', async () => {
  const turned = await zibbets(TAKEN[1], TAKEN[0], [ids.Amber!]);
  assert.equal(turned.problem, '“Until” comes after “From”.');
  assert.deepEqual(turned.said, []);
  assert.match(
    (await zibbets(...LATER)).problem!,
    /Fill in one line of “What”/u,
  );
  assert.match(
    (await zibbets('soon', LATER[1], [ids.Amber!])).problem!,
    /“From” is a day and a time/u,
  );
  const far = await asked(FREE, {
    from: LATER[0],
    until: LATER[1],
    'lines.0.thing': ids.Birch!,
    'lines.10.thing': ids.Birch!,
  });
  assert.match(far.problem!, /takes 10 lines at most/u);
});

test('asking saves nothing, holds nothing and books nothing', async () => {
  const written = async () => {
    // Counted, not read from the statistics, which come late.
    const tables = [
      'booking_commitments',
      'booking_history',
      'booking_receipts',
      'booking_resources',
      'record_creation_occurrences',
      'semantic_operation_receipts',
      'trust_business_change_documents',
      'trust_outbox',
    ];
    const { rows } = await w.admin.query<{ said: string }>(
      `SELECT concat_ws(',',${tables.map((name) => `(SELECT count(*) || ' ' || coalesce(max(xmin::text::bigint),0) FROM platform.${name})`).join(',')}) AS said`,
    );
    return rows[0]!.said;
  };
  const before = await written();
  assert.deepEqual(as(await zibbets(...LATER, [ids.Birch!])), ['yes']);
  assert.equal(await written(), before);
});

test('the pages open outside stand in an ordinary list, for whoever works there', async () => {
  const list = surfaceOver(DOORS_SOURCE);
  const read = () =>
    w.run(w.ben.actor, (view) =>
      readSourceView(w.world.runtime.queryGateway, view, list, 'All', COMPANY),
    );
  // Nobody opened this part in the installation: there is nothing to tell.
  assert.deepEqual((await read()).rows, []);
  await w.admin.query(
    `INSERT INTO platform.staff_relying_parties(tenant_id,environment_id,rp_id,identity_origin,application_origin)
     VALUES ($1,$2,'localhost','https://localhost:6100','https://erp.localhost:6101') ON CONFLICT DO NOTHING`,
    [w.tenant, w.environment],
  );
  // As the installer's command writes it down.
  await w.admin.query(
    `INSERT INTO north_star_internal.staff_change_admissions (tenant_id,environment_id,change_kind,opened,ruling)
     VALUES ($1,$2,'outsideDoor',true,'test ruling: the owner on outsideDoor')`,
    [w.tenant, w.environment],
  );
  assert.deepEqual(
    (await read()).rows.map(({ values }) => [
      values[DOORS.people],
      values[DOORS.state],
    ]),
    [
      [DOOR_PEOPLE.everyone, DOOR_STATES.never],
      [DOOR_PEOPLE.customer, DOOR_STATES.never],
    ],
  );
  // It rests on no list, so no right that is taken away changes it.
  const { asked: listed } = await oneListAway({
    admin: w.admin,
    gateway: w.world.runtime.queryGateway,
    run: (work) => w.run(w.ben.actor, work),
    company: COMPANY,
    sources: ['northstar.outside:source.doors'],
  });
  assert.ok(listed);
});

test('the database keeps it closed in the real sign-in, alone and in a set, whatever is opened', async () => {
  const say = async (sql: string, values: readonly unknown[]) =>
    (await w.admin.query<{ said: boolean }>(sql, [...values])).rows[0]!.said;
  const closed = (change: unknown) =>
    say('SELECT north_star_internal.staff_member_closed_part($1) AS said', [
      JSON.stringify(change),
    ]);
  const waits = (change: unknown) =>
    say('SELECT north_star_internal.staff_part_waits($1,$2,$3) AS said', [
      w.tenant,
      w.environment,
      JSON.stringify(change),
    ]);
  const { asks, ...without } = asksPage();
  const page = { ...without, asks };
  const set = (one: unknown) => ({ kind: 'changeSet', patches: [one] });
  assert.equal(await closed(page), true, 'a page that asks is let through');
  assert.equal(await closed(without), false);
  assert.equal(await waits(set(page)), true, 'a set with it is let through');
  assert.equal(await waits(set(without)), false);
});
