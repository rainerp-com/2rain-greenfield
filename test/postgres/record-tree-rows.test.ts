// postgres-suite: postgres-913 (estimate 90 s)
/**
 * RECORD-TREE-1 on PostgreSQL: the rows of an engine kept to everything under
 * one record. Clocked time names a job, a job is on a machine or part of another
 * job: the hours of a machine are those of every job under it, in a list, added
 * up, and asked by the assistant. Ana sees all; Ben sees only his own jobs.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SHARED_NAMES_PERMISSION_ID,
  TIME,
  TIME_SOURCES,
} from '../../packages/canonical-model/src/index.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import {
  clockOnJobs,
  entity,
  ownJobs,
  relation,
  releaseWithGiving,
} from '../helpers/role-reads-fixture.js';
import {
  COMPANY,
  JOB,
  MACHINE,
  names,
  roleReadsWorldOf,
  VISIT,
} from '../helpers/role-reads-world.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { sourceReportPatch } from '../helpers/source-report-designs.js';
import { readyList } from '../helpers/source-lists.js';
import type { Person } from '../helpers/time-clock-world.js';

const N = 'northstar.app:';
const TREE = `${N}record_tree.custom_belongs_to`;
const listOf = (type: string) => `${N}query.${type}_list`;

test('the rows of an engine keep to what stands under a record', async (t) => {
  let hoursByJob = '';
  const w = await roleReadsWorldOf(
    'record-tree-rows',
    releaseWithGiving(
      ownJobs,
      clockOnJobs,
      readyList(TIME_SOURCES.entries),
      (authored: Record<string, unknown>) => {
        const made = sourceReportPatch(
          authored as never,
          `${N}surface.${JOB}_list`,
          { reads: TIME_SOURCES.entries },
          {
            label: 'Hours by job',
            'by0.column': TIME.title,
            'figure0.column': TIME.hours,
            'figure0.label': 'Hours',
            day: TIME.day,
          },
        );
        hoursByJob = String((made as { reportId?: unknown }).reportId).replace(
          ':report.custom_',
          ':query.custom_report_',
        );
        return made;
      },
      {
        kind: 'addLink',
        entity: entity(JOB),
        target: entity(JOB),
        label: 'Part of',
      },
      {
        kind: 'declareRecordTree',
        stands: 'yes',
        name: 'Belongs to',
        links: [relation(`${JOB}_machine`), relation(`${JOB}_part_of`)],
      },
    ),
  );
  const loader = await w.made(MACHINE, { name: 'Loader' });
  const pump = await w.made(MACHINE, { name: 'Pump' });
  const job = (name: string, at: Record<string, string>, who: Person) =>
    w.made(JOB, { name, value: '10' }, { ...at, technician: who.worker });
  const top = await job('Top', { machine: loader }, w.ana);
  const mid = await job('Mid', { part_of: top }, w.ben);
  const low = await job('Low', { part_of: mid }, w.ana);
  const apart = await job('Apart', { machine: pump }, w.ana);
  await w.made(VISIT, { name: 'Below' }, { job: low });
  await w.made(VISIT, { name: 'Beside' }, { job: apart });
  // Another company's loader and job, under the very same IDs.
  for (const [local, recordId, values, relations] of [
    [MACHINE, loader, {}, {}],
    [
      JOB,
      top,
      { [`${N}field.${JOB}_value`]: '10' },
      {
        [relation(`${JOB}_machine`)]: loader,
        [relation(`${JOB}_technician`)]: w.ana.worker,
      },
    ],
  ] as const) {
    const twin = await w.invokeAs(w.ana, `${local}_create`, {
      recordId,
      legalEntityId: w.companyB,
      values: { ...values, [`${N}field.${local}_name`]: 'Twin' },
      relations,
    });
    assert.equal(twin.outcome, 'succeeded', JSON.stringify(twin));
  }
  // 1 h on Top, 2 on Mid, 4 on Low, 8 on what stands under the other machine.
  let hour = 0;
  const at = async (add: number) =>
    w.clock(
      new Date(Date.UTC(2031, 2, 4, 0, (hour += add) * 60)).toISOString(),
    );
  for (const [on, hours] of [
    [top, 1],
    [mid, 2],
    [low, 4],
    [apart, 8],
  ] as const) {
    await at(0);
    await w.clockIn(w.ana, JOB, on);
    await at(hours);
    await w.settle();
  }

  const time = async (
    who: Person,
    type: string,
    recordId: string,
    more: Record<string, unknown> = {},
    company: string = COMPANY,
  ) => {
    const { records, listCoverage } = await w.list(
      who,
      JOB,
      {
        source: TIME_SOURCES.entries,
        totals: [TIME.hours],
        treeScope: {
          treeId: TREE,
          queryId: listOf(type),
          recordId,
          relationId: TIME.record,
        },
        ...more,
      },
      company,
    );
    return {
      of: records.map(({ values }) => values[TIME.title]).sort(),
      count: listCoverage!.totalCount,
      hours: listCoverage!.totals![0]!.sums.map(({ value }) => value),
    };
  };

  await t.test('at any depth, with the time of the record itself', async () => {
    assert.deepEqual(await time(w.ana, MACHINE, loader), {
      of: ['Low', 'Mid', 'Top'],
      count: 3,
      hours: ['7'],
    });
    assert.deepEqual(await time(w.ana, JOB, mid), {
      of: ['Low', 'Mid'],
      count: 2,
      hours: ['6'],
    });
    // With a search beside it: both hold.
    assert.deepEqual((await time(w.ana, MACHINE, pump)).hours, ['8']);
    assert.deepEqual(
      (await time(w.ana, MACHINE, loader, { search: 'Low' })).of,
      ['Low'],
    );
  });

  await t.test('another company has its own under the same IDs', async () => {
    assert.deepEqual(
      (await time(w.ana, MACHINE, loader, {}, w.companyB)).count,
      0,
      'time of another company was told',
    );
    // The list of the jobs themselves, over one company and the other.
    const jobs = async (company: string) =>
      names(
        await w.list(
          w.ana,
          JOB,
          {
            treeScope: {
              treeId: TREE,
              queryId: listOf(MACHINE),
              recordId: loader,
            },
          },
          company,
        ),
        JOB,
      );
    assert.deepEqual(await jobs(COMPANY), ['Low', 'Mid', 'Top']);
    assert.deepEqual(await jobs(w.companyB), ['Twin']);
  });

  await t.test('only a tree of the design and a column in it', async () => {
    const tree = {
      treeId: TREE,
      queryId: listOf(MACHINE),
      recordId: loader,
      relationId: TIME.record,
    };
    for (const wrong of [
      { ...tree, treeId: `${N}record_tree.custom_none` },
      { ...tree, queryId: listOf(VISIT) },
      { ...tree, relationId: TIME.person },
      { treeId: tree.treeId, queryId: tree.queryId, recordId: loader },
    ])
      assert.match(
        await w.said(time(w.ana, MACHINE, loader, { treeScope: wrong })),
        /a column that names a record standing in it/u,
      );
  });

  const session = (who: Person) =>
    new OperationsAgentSession({
      immediateEdits: firstPartyImmediateEdits(),
      runtime: w.world.runtime,
      personHeaders: { cookie: `northstar-demo-actor=${who.actor}` },
      companyId: COMPANY,
      businessCalendar: {
        timeZone: 'America/New_York',
        businessDayBoundary: '00:00',
      },
      autoApproveReversible: true,
      approve: async () => true,
    });
  const asked = async (
    who: Person,
    queryId: string,
    words: Record<string, unknown>,
  ) =>
    (await session(who).call('erp_query', {
      queryId,
      arguments: words,
    } as never)) as Record<string, unknown>;

  await t.test('the assistant adds up what stands under it', async () => {
    const hours = await asked(w.ana, TIME_SOURCES.entries, {
      under: { type: MACHINE, recordId: loader },
      by: [TIME.title],
      figures: [TIME.hours],
      from: '2031-03',
      through: '2031-03',
      day: TIME.day,
    });
    const text = JSON.stringify(hours);
    assert.match(text, /"outcome":"exact"/u);
    assert.ok(/"Top"/u.test(text) && /"Low"/u.test(text), text);
    assert.ok(!text.includes('Apart'), 'time beside the tree was added up');
    assert.match(text, /"whole":\{"figures":\{"Hours":"7 h"\}\}/u);
    // A tree has no yesterday: that is said beside the figure.
    assert.match(text, /taken as it stands today/u);
    // The question behind the figure keeps to the tree as well.
    assert.match(text, /"behindARow":.*"under":/u);
    // The records of a list, counted: jobs that stand in the tree themselves,
    // and visits by the job they name.
    const counted = async (type: string) =>
      JSON.stringify(
        await asked(w.ana, listOf(type), {
          under: { type: MACHINE, recordId: loader },
          figures: ['rows'],
        }),
      );
    assert.match(await counted(JOB), /"whole":\{"figures":\{"[^"]+":"3\b/u);
    assert.match(await counted(VISIT), /"whole":\{"figures":\{"[^"]+":"1\b/u);
    assert.match(
      JSON.stringify(
        await asked(w.ana, TIME_SOURCES.entries, {
          under: { type: 'party', recordId: loader },
        }),
      ),
      /no tree has records of party/u,
    );
  });

  await t.test('a report over the source keeps to it as well', async () => {
    const report = async (words: Record<string, unknown>) =>
      JSON.stringify(
        await asked(w.ana, hoursByJob, {
          from: '2031-03',
          through: '2031-03',
          compare: 'before',
          ...words,
        }),
      );
    assert.match(await report({}), /"Apart"/u);
    const kept = await report({ under: { type: MACHINE, recordId: loader } });
    assert.match(kept, /"Low"/u);
    assert.ok(!kept.includes('"Apart"'), 'a report told time beside the tree');
  });

  await t.test('a visit to an archived job still counts', async () => {
    // As it stands where a company lets old records keep what is archived.
    await w.admin.query(
      `UPDATE north_star_module."${physicalNameFor('table', entity(JOB))}"
          SET archived_at = clock_timestamp() WHERE record_id = $1`,
      [low],
    );
    try {
      const link = relation(`${VISIT}_job`);
      const listed = await w.list(w.ana, VISIT, {
        relationLabels: [
          {
            relationId: link,
            queryId: listOf(JOB),
            fieldId: `${N}field.${JOB}_name`,
          },
        ],
        treeScope: {
          treeId: TREE,
          queryId: listOf(MACHINE),
          recordId: loader,
          relationId: link,
        },
      });
      assert.deepEqual(names(listed, VISIT), ['Below']);
      assert.match(
        JSON.stringify(
          await asked(w.ana, listOf(VISIT), {
            under: { type: MACHINE, recordId: loader },
            figures: ['rows'],
          }),
        ),
        /"whole":\{"figures":\{"[^"]+":"1\b/u,
        'a figure left out a row that the list shows',
      );
    } finally {
      await w.admin.query(
        `UPDATE north_star_module."${physicalNameFor('table', entity(JOB))}"
            SET archived_at = NULL WHERE record_id = $1`,
        [low],
      );
    }
  });

  await t.test('who sees only their own is told of that alone', async () => {
    assert.deepEqual(
      await time(w.ben, MACHINE, loader),
      { of: ['Mid'], count: 1, hours: ['2'] },
      'time on the job of somebody else was told',
    );
    // A job that is not theirs has nothing under it, as one that is not there.
    assert.equal(
      (await time(w.ben, JOB, top)).count,
      0,
      'what stands under a hidden job was told',
    );
    const his = JSON.stringify(
      await asked(w.ben, TIME_SOURCES.entries, {
        under: { type: JOB, recordId: top },
        by: [TIME.title],
        figures: [TIME.hours],
      }),
    );
    assert.match(his, /nothing-there/u, 'time under a hidden job was added up');
  });

  await t.test('a name of the machine tells no place', async () => {
    await w.holdsOnly(w.ben, {
      key: 'reader',
      may: (id) => id === SHARED_NAMES_PERMISSION_ID || !id.includes(MACHINE),
    });
    assert.deepEqual((await time(w.ben, JOB, top)).hours, ['7']);
    assert.match(
      await w.said(time(w.ben, MACHINE, loader)),
      /DENIED|denied/u,
      'the place in a machine was told without its list',
    );
    assert.match(
      JSON.stringify(
        await asked(w.ben, TIME_SOURCES.entries, {
          under: { type: MACHINE, recordId: loader },
        }),
      ),
      /no tree has records of/u,
    );
  });
});
