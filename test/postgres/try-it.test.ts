// postgres-suite: postgres-614 (estimate 60 s)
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
import { entity, permission, shop } from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import {
  ASKS_PAGE,
  asksPage,
  BABBLED,
  BABBLES,
  DESK_PAGE,
  deskPage,
  EITHER,
  forEveryone,
  GLINT,
  glint,
  glintAsked,
  glintSays,
  NO_DAY,
  OFFICE,
  onTheSite,
  ownQuillons,
  QUILLON,
  SAID,
  TECHNICIAN,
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
const LISTED = [
  onTheSite,
  forEveryone,
  readyList(DOORS_SOURCE),
  ownQuillons,
  deskPage,
];
const design = shop(...TYPES, asksPage(), ...LISTED).authored;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
const ids: Record<string, string> = {};
let zone: string;
before(async () => {
  const release = tryItRelease(...LISTED);
  w = await roleReadsWorldOf('try-it', release);
  for (const name of ['Amber', 'Birch'])
    ids[name] = await w.made(ZIBBET, { name });
  ids.Vorpal = await w.made(VORPAL, { name: 'Vorpal one' });
  ids.Quillon = await w.made(QUILLON, { name: 'Quill' });
  ids.Kept = await w.made(
    QUILLON,
    { name: 'Kept by Ben' },
    { keeper: w.ben.worker },
  );
  zone = (
    await w.admin.query<{ time_zone: string }>(
      'SELECT time_zone FROM platform.inventory_tenant_calendars WHERE tenant_id=$1',
      [w.tenant],
    )
  ).rows[0]!.time_zone;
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
  own: string = ASKS_PAGE,
) => {
  const prefix = `try.${place(question)}.`;
  const query = new URLSearchParams({
    own,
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
        /<li data-try-answer><strong>([^<]*)<\/strong> <span>([^<]*)</gu,
      ),
    ].map(([, words, about]) => ({ words, about })),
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
/** Which of the three it was: read off the words, as nothing else tells it. */
const as = ({ said }: Awaited<ReturnType<typeof asked>>) =>
  said.map(
    ({ words }) => Object.entries(SAID).find(([, one]) => one === words)?.[0],
  );
/** A minute of the company's wall clock, so many hours from now. */
const hoursFromNow = (hours: number) =>
  new Date(Date.now() + hours * 3_600_000)
    .toLocaleString('sv-SE', { timeZone: zone })
    .slice(0, 16)
    .replace(' ', 'T');
const withoutTime = (html: string) =>
  html.replaceAll(/<time[^>]*>[^<]*<\/time>/gu, '');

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

test('a time that has begun or is over is never a yes, for a thing without hours', async () => {
  // Birch was never booked: by the count alone it is free at all these times.
  const birch = async (from: string, until: string) =>
    as(await zibbets(from, until, [ids.Birch!]));
  assert.deepEqual(await birch(hoursFromNow(-1), hoursFromNow(24)), ['unsure']);
  assert.deepEqual(await birch('2020-06-01T09:00', '2020-06-02T09:00'), [
    'unsure',
  ]);
  assert.deepEqual(await birch(hoursFromNow(1), hoursFromNow(24)), ['yes']);
  // Nor is one a no: what is taken now is told as little as what is free.
  assert.deepEqual(
    as(
      await asked(HOURS, {
        from: '2020-06-01T09:00',
        until: '2020-06-01T12:00',
        'lines.0.thing': ids.Vorpal!,
      }),
    ),
    ['unsure'],
  );
});

test('no half of a thing is there or not, also as two halves', async () => {
  const birch = async (...howMany: readonly string[]) =>
    as(
      await zibbets(
        ...LATER,
        ...howMany.map((many) => [ids.Birch!, many] as const),
      ),
    );
  assert.deepEqual(await birch('0.5'), ['unsure']);
  assert.deepEqual(await birch('0.5', '0.5'), ['unsure', 'unsure']);
  assert.deepEqual(await birch('1.0'), ['yes']);
  assert.deepEqual(await birch('2'), ['no']);
});

test('a day at the edge of the calendar is not known, and no fault', async () => {
  for (const [from, until] of [
    ['9999-12-31T20:00', '9999-12-31T23:59'],
    ['0000-01-01T09:00', '0000-01-02T09:00'],
  ] as const) {
    const page = await zibbets(from, until, [ids.Birch!]);
    assert.doesNotMatch(page.main, /data-own-failed/u, from);
    assert.deepEqual(as(page), ['unsure'], from);
  }
});

test('which answer it was is told nowhere: the same sentence is the same page', async () => {
  const page = async (all: 'yes' | 'no' | null) => {
    glintSays.all = all;
    try {
      return await asked(
        GLINT,
        {
          day: '2027-06-11',
          'glints.0.which': ids.Quillon!,
          'glints.0.sunny': 'yes',
        },
        COMPANY,
        DESK_PAGE,
      );
    } finally {
      delete glintSays.all;
    }
  };
  const [no, unsure, yes] = [
    await page('no'),
    await page(null),
    await page('yes'),
  ];
  assert.deepEqual(
    no.said.map(({ words }) => words),
    [EITHER],
  );
  assert.equal(withoutTime(no.main), withoutTime(unsure.main));
  assert.equal(yes.said[0]!.words, SAID.yes);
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
    day: BABBLED.asAnswer,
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

test('of what cannot be asked an engine names the box alone, and the catalogue says the sentence', async () => {
  const on = (day: string) =>
    asked(GLINT, {
      day,
      'glints.0.which': ids.Quillon!,
      'glints.0.sunny': 'yes',
    });
  const problem = await on(BABBLED.asProblem);
  assert.doesNotMatch(problem.html, /4711|Secret Customer/u);
  assert.equal(problem.problem, NO_DAY);
  assert.deepEqual(problem.said, []);
  // A box there is none of is told as an answer there is none of.
  const box = await on(BABBLED.asBox);
  assert.doesNotMatch(box.html, /4711|Secret Customer/u);
  assert.equal(box.problem, undefined);
  assert.deepEqual(
    box.said.map(({ words }) => words),
    [SAID.unsure],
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

test('who may not read the type, or is kept to their own, is answered as if it were not there', async () => {
  const quillon = async (which: string) => {
    glintAsked.length = 0;
    const page = await asked(GLINT, {
      day: '2027-06-11',
      'glints.0.which': which,
      'glints.0.sunny': 'yes',
    });
    return {
      said: page.said,
      part: withoutTime(page.part).replaceAll(which, 'ID'),
      reached: glintAsked.length,
    };
  };
  const nobody = randomUUID();
  // The question stays theirs to ask; only the type is not theirs to read.
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => !id.includes(`:permission.${QUILLON}_`),
  });
  const kept = await quillon(ids.Quillon!);
  assert.deepEqual(
    kept.said.map(({ words }) => words),
    [SAID.unsure],
  );
  assert.equal(kept.reached, 0);
  assert.deepEqual(kept, await quillon(nobody));
  // A technician reads the Quillons they keep, and Quill is nobody's.
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true });
  const others = await quillon(ids.Quillon!);
  assert.deepEqual(
    others.said.map(({ words }) => words),
    [SAID.unsure],
  );
  assert.equal(others.reached, 0);
  assert.deepEqual(others, await quillon(nobody));
  const own = await quillon(ids.Kept!);
  assert.deepEqual(
    own.said.map(({ words }) => words),
    [SAID.yes],
  );
  assert.equal(own.reached, 1);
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
  // Nor who may ask it and not read the type: every answer would be the same.
  const denied = async () =>
    (
      await w.admin.query<{ count: string }>(
        `SELECT count(*) FROM platform.trust_action_invocations WHERE outcome='DENIED'`,
      )
    ).rows[0]!.count;
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => id !== permission(`${ZIBBET}_read`),
  });
  const before = await denied();
  const unread = await zibbets(...LATER, [ids.Birch!]);
  assert.equal(unread.part, '');
  assert.match(unread.main, /Is it warm/u);
  assert.equal(await denied(), before);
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
    sources: ['northstar.outsidepages:source.doors'],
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
