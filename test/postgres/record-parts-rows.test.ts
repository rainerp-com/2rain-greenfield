// postgres-suite: postgres-474 (estimate 100 s)
/**
 * RECORD-PARTS-1 on PostgreSQL: a part shows the rows of any engine's list that
 * are about ONE record, and the figures engines work out of it, with the rights,
 * the reader and the snapshot of the list itself. Engine: the stages that must
 * be done by a day. By hand, on 2026-12-10: a job promised for 2026-11-30 is 10
 * days late, one promised for 2026-12-09 is 1 day late, and neither page tells
 * of the other. Nothing here is written for that engine.
 */
import assert from 'node:assert/strict';
import test, { before } from 'node:test';

import {
  pagePartAnswers,
  shownParts,
} from '../../apps/web/src/page-part-answers.js';
import { pageReadsOf } from '../../apps/web/src/surface-runtime.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import {
  STEP_DUE,
  STEP_DUE_SOURCE,
} from '../../packages/canonical-model/src/step-deadline-source.js';
import {
  engineSourceReader,
  type EngineSourceReader,
} from '../../packages/postgres-provider/src/engine-source-reads.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import type { RecordPart } from '../../packages/canonical-model/src/index.js';
import { layoutCommand } from '../../packages/customization/src/index.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import { layoutOf } from '../helpers/fill-form-fixture.js';
import {
  byPromise,
  CLOSED,
  officeRole,
  PROMISED,
  roundsInTwo,
  surface,
  TRADES,
} from '../helpers/first-page-fixture.js';
import {
  COMPANY,
  firstPageWorld,
  JOB,
  ROUND,
  type FirstPageWorld,
} from '../helpers/first-page-world.js';
import {
  entity,
  field,
  roleReadsRelease,
} from '../helpers/role-reads-fixture.js';

type Row = Record<string, unknown>;
const figure = (local: string, which: 'due' | 'late') =>
  `northstar.steps:figure.${which}_${local}`;
/** The page of this type with the engine's rows and figures in one part. */
const placed = (local: string) => (authored: Row) => {
  const page = surface(`${local}_detail`);
  const known = knownForPages(
    authored,
    engineCatalogue(authored),
  )((authored.surfaces as Row[]).find((one) => one.surfaceId === page)!);
  return layoutCommand(
    { ...layoutOf(authored, page, 'detail'), known },
    {
      action: 'addPart',
      part: {
        label: 'By when',
        entries: [
          {
            source: STEP_DUE_SOURCE,
            show: 'table',
            columns: [STEP_DUE.stage, STEP_DUE.due, STEP_DUE.late].map(
              (columnId) => ({ columnId }),
            ),
          },
          {
            source: 'page:figures',
            show: 'figures',
            columns: (['due', 'late'] as const).map((which) => ({
              columnId: figure(local, which),
            })),
          },
        ],
      },
    },
  );
};

let w: FirstPageWorld;
before(async () => {
  w = await firstPageWorld(
    'record-parts-rows',
    roleReadsRelease(
      ...TRADES,
      officeRole,
      byPromise,
      roundsInTwo,
      placed(JOB),
      placed(ROUND),
      {
        kind: 'addRecordType',
        label: 'Quotes',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Currency', type: 'currency', required: true },
          {
            label: 'Sum',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
          },
        ],
      },
    ),
  );
  await w.today('2026-12-10');
});

/** What a page hands in: these entries need its names and its way to write. */
const reads = (view: RequestRuntimeView) =>
  pageReadsOf(
    view,
    w.world.runtime as never,
    { entityId: entity(JOB), recordId: 'any', values: {} } as never,
    COMPANY,
  );
/** What the part says to this person of one record, by its columns. */
const told = (who: FirstPageWorld['ana'], local: string, recordId: string) =>
  w.run(who.actor, async (view) => {
    const { runtime } = w.world;
    const answers = await pagePartAnswers(
      {
        view,
        company: COMPANY,
        children: [],
        page: reads(view),
        record: {
          entityId: entity(local),
          recordId,
          values: {},
        } as never,
      },
      runtime as never,
      [
        {
          entries: [
            { source: STEP_DUE_SOURCE, show: 'table', columns: [] },
            {
              source: 'page:figures',
              show: 'figures',
              columns: (['due', 'late'] as const).map((which) => ({
                columnId: figure(local, which),
              })),
            },
          ],
        },
      ],
    );
    const of = (source: string, columns: readonly string[]) => {
      const answer = answers.find((one) => one.source === source);
      return (
        answer?.state ??
        answer?.rows.map(({ cells }) => columns.map((id) => cells[id]?.text)) ??
        null
      );
    };
    return {
      says: answers.flatMap(({ say }) => say),
      rows: of(STEP_DUE_SOURCE, [STEP_DUE.stage, STEP_DUE.due, STEP_DUE.late]),
      figures: of('page:figures', [
        figure(local, 'due'),
        figure(local, 'late'),
      ]),
    };
  });

test('two jobs: each page tells of its own day alone, as row and as figure', async () => {
  const job = (name: string, promised?: string) =>
    w.made(
      JOB,
      { name, value: '1', ...(promised && { promised }) },
      { technician: w.ben.worker },
    );
  const november = await job('November', '2026-11-30');
  const wednesday = await job('Wednesday', '2026-12-09');
  const never = await job('No date');
  assert.deepEqual(await told(w.ana, JOB, november), {
    says: [],
    rows: [['Open', '2026-11-30', '10 days']],
    figures: [['2026-11-30', '10 days']],
  });
  assert.deepEqual(await told(w.ana, JOB, wednesday), {
    says: [],
    rows: [['Open', '2026-12-09', '1 day']],
    figures: [['2026-12-09', '1 day']],
  });
  assert.deepEqual(await told(w.ana, JOB, never), {
    says: [],
    rows: [['Open', '—', '—']],
    figures: [['—', '—']],
  });
  // Its stage is over: no row, and nothing in the figures.
  await w.act(w.ana, JOB, 'action_finish', november);
  assert.deepEqual(await told(w.ana, JOB, november), {
    says: [],
    rows: null,
    figures: [['—', '—']],
  });
});

test('a part the engine itself could not tell is said as well', async () => {
  const job = await w.made(
    JOB,
    { name: 'Partly', value: '1', promised: '2026-11-30' },
    { technician: w.ben.worker },
  );
  const reader = engineSourceReader('northstar.steps') as {
    source: NonNullable<EngineSourceReader['source']>;
  };
  const { source } = reader;
  const rows = [
    {
      rowId: 'one',
      values: {
        [STEP_DUE.record]: `${entity(JOB)} ${job}`,
        [STEP_DUE.due]: '2026-11-30',
      },
    },
  ];
  const says = async (more: object) => {
    reader.source = () => Promise.resolve({ kind: 'rows', rows, ...more });
    try {
      return (await told(w.ana, JOB, job)).says;
    } finally {
      reader.source = source;
    }
  };
  assert.deepEqual(await says({}), []);
  for (const more of [{ partly: true }, { unread: ['any'] }])
    assert.deepEqual(await says(more), ['Not everything is shown to you.']);
});

test('who may not open the closed days is told that, whether there is a day or not', async () => {
  const late = await w.round('Late round', '2026-12-01');
  const fresh = await w.round('Fresh round', '2026-12-10');
  assert.deepEqual((await told(w.ana, ROUND, late)).figures, [
    ['2026-12-03', '7 days'],
  ]);
  await w.holdsOnly(w.ben, {
    key: 'no-closed-days',
    may: (id: string) => !id.includes(CLOSED),
  });
  for (const id of [late, fresh])
    assert.deepEqual(await told(w.ben, ROUND, id), {
      says: ['Not everything is shown to you.'],
      rows: [],
      figures: [['Not shown to you', 'Not shown to you']],
    });
});

test('a condition by the company’s own day decides which record has the part', async () => {
  const part = {
    id: 'part/7f2ba6a0-3f1e-4d0f-9a3a-0a1b2c3d4e5f',
    label: { schemaVersion: 'v6', text: 'Late' },
    // A part with nothing in it is nowhere, whatever its condition says.
    entries: [{ kind: 'field', fieldId: PROMISED }],
    when: {
      where: {
        kind: 'comparison',
        schemaVersion: 'v6',
        operator: 'lessThan',
        left: {
          kind: 'field',
          schemaVersion: 'v6',
          fieldId: PROMISED,
          select: 'value',
        },
        right: { kind: 'today', schemaVersion: 'v6', of: 'day', add: 0 },
      },
    },
  } as unknown as RecordPart;
  const shows = (promised: string, withheldFieldIds: string[] = []) =>
    w.run(w.ana.actor, async (view) =>
      (
        await shownParts(
          {
            view,
            company: COMPANY,
            children: [],
            page: reads(view),
            record: {
              entityId: entity(JOB),
              recordId: 'any',
              values: { [PROMISED]: promised },
              withheldFieldIds,
            } as never,
          },
          {
            ...w.world.runtime,
            // The day of the calendar of this test, not of the clock.
            companyCivilDays: () =>
              Promise.resolve(new Map([[0, { day: '2026-12-10' }]])),
          } as never,
          [part],
        )
      ).get(part.id),
    );
  assert.equal(await shows('2026-12-09'), 'yes');
  assert.equal(await shows('2026-12-10'), 'no');
  assert.equal(await shows('2026-12-09', [PROMISED]), 'withheld');
});

test('an amount goes with its currency: whoever may not see the one is told so of both', async () => {
  const QUOTE = 'custom_quotes';
  const [sum, currency] = ['sum', 'currency'].map((one) =>
    field(`${QUOTE}_${one}`),
  ) as [string, string];
  const facts = (withheldFieldIds: string[]) =>
    w.run(w.ana.actor, async (view) => {
      const [answer] = await pagePartAnswers(
        {
          view,
          company: COMPANY,
          children: [],
          page: reads(view),
          record: {
            entityId: entity(QUOTE),
            recordId: 'any',
            values: {
              [sum]: '80.00',
              ...(withheldFieldIds.length ? {} : { [currency]: 'CAD' }),
            },
            withheldFieldIds,
          } as never,
        },
        w.world.runtime as never,
        [
          {
            entries: [
              {
                source: 'page:facts',
                show: 'figures',
                columns: [{ columnId: sum }],
              },
            ],
          },
        ],
      );
      return answer!.rows[0]!.cells[sum]!.text;
    });
  assert.match(await facts([]), /^(?:CAD 80\.00|80\.00 CAD)$/u);
  assert.equal(await facts([currency]), 'Not shown to you');
});
