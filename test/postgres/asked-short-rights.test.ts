// postgres-suite: postgres-815 (estimate 150 s)
/**
 * ASKED-SHORT-1, who is told what: Ben may not see the fee of an evening, so he
 * is told what was asked for and not what it was worth; whoever loses one list
 * loses what rests on it and never reads another value; another company reads
 * nothing. A report adds the asks up, a view tells people of them, and a
 * workflow may read them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ASKED_BY,
  ASKED_SHORT as A,
  ASKED_SHORT_SOURCE,
} from '../../packages/canonical-model/src/asked-short-source.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import {
  NOTICE,
  NOTICE_SOURCE,
} from '../../packages/canonical-model/src/notice-source.js';
import { workflowReadsOf } from '../../packages/canonical-model/src/workflow-rests.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  ASKED_LIST,
  EVENING,
  GROUP,
  HOLD,
  KEEP,
  ROOM,
  SCHOOL_STEPS,
} from '../helpers/asked-short-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { field } from '../helpers/proof-names.js';
import {
  hide,
  roleReadsRelease,
  TECHNICIAN,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { sourceReportPatch } from '../helpers/source-report-designs.js';
import { readReportPage } from '../helpers/source-report-pages.js';
import { readyList, readSourceView } from '../helpers/source-lists.js';
import { composeSteps, type Step } from '../helpers/three-in-one-setup.js';

const EVENINGS = `northstar.app:surface.${EVENING}_list`;
let report: Record<string, unknown> = {};
const STEPS: readonly Step[] = [
  ...SCHOOL_STEPS,
  KEEP,
  { name: 'The list of it', draft: readyList(ASKED_SHORT_SOURCE) as never },
  {
    name: 'People are told of it',
    draft: () => ({
      kind: 'saveListView',
      surface: ASKED_LIST,
      label: 'Asked by others',
      columns: [A.title, A.what, A.day, A.at],
      sort: [],
      filters: [],
      tells: 'Somebody asked for it, and it was not to be had.',
      conditions: {
        kind: 'all',
        schemaVersion: 'v6',
        terms: [
          {
            kind: 'comparison',
            schemaVersion: 'v6',
            operator: 'equal',
            left: { kind: 'engine', schemaVersion: 'v6', valueId: A.by },
            right: {
              kind: 'literal',
              schemaVersion: 'v6',
              scalar: { kind: 'text', value: ASKED_BY.others },
            },
          },
        ],
      },
    }),
  },
  {
    name: 'With its numbers',
    draft: () => ({
      kind: 'saveListView',
      surface: ASKED_LIST,
      label: 'By number',
      columns: [A.title, A.what, A.asked, A.short, A.met],
      sort: [],
      filters: [],
    }),
  },
  { name: 'What tells them', draft: readyList(NOTICE_SOURCE) as never },
  {
    name: 'A report over it',
    draft: (authored) =>
      (report = sourceReportPatch(
        authored,
        EVENINGS,
        { reads: ASKED_SHORT_SOURCE },
        {
          label: 'Not earned',
          'by0.column': A.what,
          'figure0.column': A.worth,
        },
      )),
  },
];

test('who is told what was not to be had', { timeout: 900_000 }, async (t) => {
  const made = composeSteps(STEPS);
  await t.test('a workflow may read it, whole', () => {
    const { sources, figures } = engineCatalogue(made.authored);
    assert.ok(
      workflowReadsOf(sources.values(), figures.values()).sources.has(
        ASKED_SHORT_SOURCE,
      ),
    );
  });
  const w = await roleReadsWorldOf(
    'asked-short-rights',
    roleReadsRelease(
      ...made.changes.map(({ patch }) => patch as CustomizationPatch),
      hide(EVENING, field(`${EVENING}_fee`)),
    ),
  );
  const { runtime } = w.world;
  const room = await w.made(ROOM, { name: 'Big room' });
  const year = new Date().getUTCFullYear() + 1;
  const hold = async (who: typeof w.ana, id: string, day: string) =>
    w
      .invoke(who.actor, HOLD, {
        recordId: id,
        expectedRevision: 1,
        arguments: {
          resourceId: room,
          quantity: '1',
          interval: {
            kind: 'time',
            start: `${String(year)}-05-${day}T19:00`,
            end: `${String(year)}-05-${day}T21:00`,
          },
        },
      })
      .then(
        ({ outcome }) => outcome,
        (error: unknown) => String(error),
      );
  assert.equal(
    await hold(w.ana, await w.made(EVENING, { name: 'Ours' }), '04'),
    'succeeded',
  );
  for (const k of [1, 2, 3]) {
    const group = await w.made(GROUP, { name: `Group ${String(k)}` });
    assert.match(
      await hold(
        w.ana,
        await w.made(
          EVENING,
          { name: `Evening ${String(k)}`, fee: '80' },
          { group },
        ),
        '04',
      ),
      /noLongerAvailable/u,
    );
  }
  await runtime.askedShort.settled();
  const read = (
    who: typeof w.ana,
    list = ASKED_LIST,
    view = 'All',
    company: string = COMPANY,
  ) =>
    w.run(who.actor, (v) =>
      readSourceView(runtime.queryGateway, v, list, view, company),
    );

  await t.test(
    'Ana reads the worth; Ben reads the rest and no amount',
    async () => {
      const ana = await read(w.ana);
      assert.deepEqual(
        ana.rows.map(({ values }) => values[A.worth]),
        ['80.00', '80.00', '80.00'],
      );
      // The page leaves the sum out for him; asked for all the same, it is refused.
      await assert.rejects(
        read(w.ben),
        /LIST_FIELD_NOT_AUTHORIZED|its source declares/u,
      );
      const ben = await read(w.ben, ASKED_LIST, 'Asked by others');
      assert.equal(ben.rows.length, 3);
      assert.doesNotMatch(
        JSON.stringify(ben),
        /80\.00/u,
        'Ben was told what the evening would have earned',
      );
      assert.equal(ben.rows[0]!.text[A.what], 'Big room');
    },
  );

  await t.test(
    'Ben asks where he sees no fee: Ana reads what it was worth',
    async () => {
      const id = await w.made(EVENING, {
        name: 'Taken down by Ben',
        fee: '95',
      });
      assert.match(await hold(w.ben, id, '04'), /noLongerAvailable/u);
      await runtime.askedShort.settled();
      const { rows } = await read(w.ana);
      assert.equal(
        rows.find(({ recordId }) => recordId === id)?.values[A.worth],
        '95.00',
      );
    },
  );

  await t.test(
    'who may not open the rooms is not told how many were short',
    async () => {
      const numbers = [A.asked, A.short, A.met];
      const seen = async () =>
        (await read(w.ben, ASKED_LIST, 'By number')).rows;
      const [before] = await seen();
      assert.deepEqual(
        numbers.map((id) => before!.values[id]),
        ['1', '1', 'false'],
      );
      await w.holdsOnly(w.ben, {
        key: TECHNICIAN,
        may: (permissionId) => !permissionId.includes(ROOM),
      });
      const rows = await seen();
      assert.equal(rows.length, 4, 'he may still see the evenings');
      assert.ok(rows[0]!.text[A.title]);
      for (const { values } of rows)
        assert.deepEqual(
          numbers.map((id) => values[id] ?? null),
          [null, null, null],
          'how many were short was told without the list of the rooms',
        );
      await w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true });
      assert.equal((await seen())[0]!.values[A.short], '1');
    },
  );

  await t.test('another company reads nothing of it', async () => {
    const other = await read(w.ana, ASKED_LIST, 'All', w.companyB).catch(
      () => ({
        rows: [],
      }),
    );
    assert.deepEqual(other.rows, [], 'another company was told');
  });

  await t.test('a report adds it up', async () => {
    const page = await w.run(w.ana.actor, (view) =>
      readReportPage(runtime.queryGateway, view, report, COMPANY),
    );
    assert.match(page.text, /335\.00/u, page.text.slice(0, 1_500));
  });

  await t.test('a view tells whoever did not ask themselves', async () => {
    const list = readList(made.authored);
    const told = async (who: typeof w.ana) =>
      (
        await read(who, list, 'For you').catch((e: unknown) => ({
          rows: [],
          why: String(e),
        }))
      ).rows.filter(({ values }) =>
        /not to be had/u.test(String(values[NOTICE.words])),
      ).length;
    // Three by Ana, one by Ben.
    assert.deepEqual([await told(w.ana), await told(w.ben)], [1, 3]);
  });

  await t.test(
    'one list away, one after the other: never another value',
    async () => {
      const { asked, away } = await oneListAway({
        admin: w.admin,
        gateway: runtime.queryGateway,
        run: (work) => w.run(w.ana.actor, work),
        company: COMPANY,
        sources: ['northstar.askedshort:source.asked_short'],
      });
      assert.deepEqual(asked, [ASKED_SHORT_SOURCE]);
      assert.ok(away > 3, String(away));
    },
  );
});
/** The list that tells people, as the company made it from what is ready. */
function readList(authored: Record<string, unknown>): string {
  const found = (
    authored.surfaces as {
      surfaceId: string;
      list?: { source?: { sourceId: string } };
    }[]
  ).find(({ list }) => list?.source?.sourceId === NOTICE_SOURCE);
  assert.ok(found, 'no list tells people');
  return found.surfaceId;
}
