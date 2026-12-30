/**
 * BOOKS-EASE-1: a question of a button that is picked from a source: a made-up
 * act, a made-up source and a made-up type. By a menu, by a few letters, by
 * ticks with their count and sum; and never more than this person may read.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  readStepSubmission,
  stepPage,
} from '../../apps/web/src/step-button.js';
import {
  pickedByWords,
  tickedWords,
} from '../../packages/canonical-model/src/ask-list.js';
import type { StepButton } from '../../packages/canonical-model/src/step-catalog.js';
import type { SourceRowsOfRecord } from '../../packages/postgres-provider/src/engine-source-list.js';
import { engineForm } from '../helpers/engine-press.js';
import {
  NORTH,
  SOUTH,
  withMadeUp,
  type MadeUp,
} from '../helpers/button-forms-world.js';

const SHELVES = 'northstar.kiln:source.shelves';
const C = {
  code: 'northstar.kiln:column.code',
  name: 'northstar.kiln:column.name',
  sort: 'northstar.kiln:column.sort',
  worth: 'northstar.kiln:column.worth',
  unit: 'northstar.kiln:column.unit',
  day: 'northstar.kiln:column.day',
};
const columns = [
  { columnId: C.code, label: 'Number', value: { kind: 'text' } },
  { columnId: C.name, label: 'Shelf', value: { kind: 'text' } },
  { columnId: C.sort, label: 'Sort', value: { kind: 'text' } },
  { columnId: C.day, label: 'Filled on', value: { kind: 'date' } },
  { columnId: C.unit, label: 'Currency', value: { kind: 'text' } },
  {
    columnId: C.worth,
    label: 'Worth',
    value: { kind: 'money', currency: { columnId: C.unit } },
  },
] as const;
const row = (
  code: string,
  name: string,
  sort: string,
  worth: string,
  unit = 'CAD',
) => ({
  rowId: `row-${code}`,
  values: {
    [C.code]: code,
    [C.name]: `${code} ${name}`,
    [C.sort]: sort,
    [C.worth]: worth,
    [C.unit]: unit,
    [C.day]: '2026-03-04',
  },
});
type Rows = ReturnType<typeof row>[];
const NORTHERN = [
  row('1010', 'Bank of clay', 'dry', '23522.31'),
  row('1020', 'Savings of clay', 'dry', '0.00'),
  row('1030', 'Glaze', 'wet', '12.50', 'USD'),
];
const SOUTHERN = [row('9010', 'Hidden kiln', 'dry', '7.00')];
const MANY = Array.from({ length: 30 }, (_, at) =>
  row(
    String(2_000 + at),
    at === 7
      ? 'Blue ash'
      : at < 2
        ? `Red ${String(at)}`
        : `Shelf ${String(at)}`,
    'dry',
    '1.00',
  ),
);

const reader =
  (
    of: Readonly<Record<string, Rows>>,
    { kept = [], refused = false } = {} as {
      kept?: readonly string[];
      refused?: boolean;
    },
  ): SourceRowsOfRecord =>
  (_view, { company, sourceId, most }) => {
    assert.equal(sourceId, SHELVES);
    if (refused || !of[company]) return Promise.resolve(null);
    const seen = columns.filter(({ columnId }) => !kept.includes(columnId));
    return Promise.resolve({
      columns: seen,
      withheld: [],
      rows: of[company].slice(0, most).map(({ rowId, values }) => ({
        rowId,
        values: Object.fromEntries(
          Object.entries(values).filter(([id]) => !kept.includes(id)),
        ),
      })),
      more: of[company].length > most,
      leftOut: false,
    });
  };

const SHELF = {
  id: 'shelf',
  label: 'Shelf',
  type: 'choice',
  required: true,
  starts: 'empty',
  from: {
    sourceId: SHELVES,
    answer: C.code,
    says: [C.name],
    beside: [C.worth],
    only: { [C.sort]: ['dry'] },
  },
} as const;
const TICKS = {
  id: 'pots',
  label: 'What goes',
  type: 'several',
  required: true,
  starts: 'empty',
  from: {
    sourceId: SHELVES,
    says: [C.name, C.day],
    amount: C.worth,
  },
} as const;
const page = (
  made: MadeUp,
  answer: NonNullable<Awaited<ReturnType<MadeUp['gateway']['read']>>>,
  form: Readonly<Record<string, string>> = {},
) =>
  stepPage(
    answer,
    readStepSubmission({ stepButton: made.press.actionId, ...form })!,
    {
      url: '/?x=1',
      link: () => null,
      requestKey: '00000000-0000-4000-8000-000000000077',
      changes: () => [],
    },
  ).html;
/** What the form sends, read and answered as the server does. */
const send = async (made: MadeUp, form: Record<string, string>) => {
  const sent = readStepSubmission({
    stepButton: made.press.actionId,
    ...form,
  })!;
  const answer =
    sent.step === 'confirm'
      ? await made.gateway.confirm(
          made.view,
          made.press,
          sent.answers,
          sent.yes,
        )
      : await made.gateway.read(
          made.view,
          made.press,
          sent.step === 'open' ? null : sent,
          sent.step === 'edit',
        );
  assert.ok(answer);
  return { answer, html: page(made, answer, form) };
};
const withShelves = (
  asks: StepButton['asks'],
  rowsOfRecord: SourceRowsOfRecord,
  run: (made: MadeUp) => Promise<void>,
  more = {},
) => withMadeUp({ asks, rowsOfRecord, ...more }, run);

test('a few choices are a menu, called as people know them', () =>
  withShelves([SHELF], reader({ [NORTH]: NORTHERN }), async (made) => {
    const { html } = await send(made, {});
    assert.match(
      html,
      /<select name="ask:shelf"[^>]*required[^>]*>.*<option value="1010">1010 Bank of clay, 23,522\.31 CAD<\/option>/u,
    );
    // Nothing on it is no news, and the wet shelf is not asked for.
    assert.match(html, />1020 Savings of clay<\/option>/u);
    assert.doesNotMatch(html, /Glaze/u);
  }));

test('the only one there is stands there already', () =>
  withShelves(
    [SHELF],
    reader({ [NORTH]: NORTHERN.slice(0, 1) }),
    async (made) => {
      assert.match(
        (await send(made, {})).html,
        /<option value="1010" selected>/u,
      );
    },
  ));

test('a long list is found by a few letters, and the yes is to that one', () =>
  withShelves([SHELF], reader({ [NORTH]: MANY }), async (made) => {
    const { html } = await send(made, {});
    assert.match(html, /<input name="find:shelf"[^>]*list="offers-shelf"/u);
    assert.match(
      html,
      /<option value="2007 Blue ash">2007 Blue ash, 1\.00 CAD</u,
    );
    assert.doesNotMatch(html, /name="ask:shelf"/u);

    const many = await send(made, {
      stepStage: 'review',
      'find:shelf': 'shelf 1',
    });
    assert.equal(many.answer.kind, 'ask');
    assert.match(many.html, /10 have “shelf 1”/u);
    // Too many for a menu yet: more letters, among those that have them.
    assert.match(many.html, /<input name="find:shelf"[^>]*value="shelf 1"/u);
    assert.doesNotMatch(many.html, /Blue ash/u);
    const few = await send(made, {
      stepStage: 'review',
      'find:shelf': 'red',
    });
    assert.match(few.html, /<select name="ask:shelf"/u);
    assert.doesNotMatch(few.html, /Blue ash/u);

    const none = await send(made, {
      stepStage: 'review',
      'find:shelf': 'zzz',
    });
    assert.match(none.html, /Nothing on the list has “zzz”/u);

    const review = await send(made, {
      stepStage: 'review',
      'find:shelf': 'BLUE',
    });
    assert.equal(review.answer.kind, 'review');
    const yes = engineForm(review.html, 'review');
    assert.equal(yes['ask:shelf'], '2007');
    const done = await send(made, yes);
    assert.equal(done.answer.kind, 'done', done.html);
    assert.deepEqual(made.did, ['run']);
    assert.equal(made.readWith.at(-1)!.shelf, '2007');
  }));

test('ticked rows say how many and how much, by currency, before the yes', () =>
  withShelves([TICKS], reader({ [NORTH]: NORTHERN }), async (made) => {
    const { html } = await send(made, {});
    assert.match(html, /Nothing is ticked yet/u);
    assert.match(
      html,
      /data-column-label="Filled on"[^>]*><label[^>]*>Mar 4, 2026/u,
    );
    const form = {
      'ask:pots@row-1010': 'yes',
      'ask:pots@row-1020': 'yes',
      'ask:pots@row-1030': 'yes',
    };
    const added = await send(made, { stepStage: 'edit', ...form });
    assert.match(added.html, /3 ticked, CAD 23,522\.31 and USD 12\.50\./u);
    const review = await send(made, { stepStage: 'review', ...form });
    assert.equal(review.answer.kind, 'review');
    assert.match(review.html, /3 ticked, CAD 23,522\.31 and USD 12\.50\./u);
    assert.equal(
      (await send(made, engineForm(review.html, 'review'))).answer.kind,
      'done',
    );
  }));

test('a ticked row that changed or went asks for a new look', async () => {
  const rows = { [NORTH]: [...NORTHERN] };
  await withShelves(
    [TICKS],
    (...asked) => reader(rows)(...asked),
    async (made) => {
      const review = await send(made, {
        stepStage: 'review',
        'ask:pots@row-1010': 'yes',
      });
      const yes = engineForm(review.html, 'review');
      rows[NORTH] = [row('1010', 'Bank of clay', 'dry', '99.00')];
      const changed = await send(made, yes);
      assert.equal(changed.answer.kind, 'refused');
      rows[NORTH] = [];
      const gone = await send(made, yes);
      assert.match(gone.html, /not on the list any more/u);
      assert.deepEqual(made.did, []);
    },
  );
});

test('only what this person may read, in the company of the form', async () => {
  const both = { [NORTH]: NORTHERN, [SOUTH]: SOUTHERN };
  const asks = [
    {
      id: 'toCompany',
      label: 'Company',
      type: 'company',
      required: true,
      starts: 'empty',
    },
    SHELF,
  ] as const;
  await withShelves(
    asks,
    reader(both),
    async (made) => {
      assert.doesNotMatch((await send(made, {})).html, /Bank of clay|Hidden/u);
      const south = await send(made, {
        stepStage: 'edit',
        'ask:toCompany': SOUTH,
      });
      assert.match(south.html, /9010 Hidden kiln/u);
      assert.doesNotMatch(south.html, /Bank of clay/u);
    },
    { companyAsk: 'toCompany' },
  );
  // A figure that is kept from them is left out, and nothing says so by a sum.
  await withShelves(
    [SHELF],
    reader(both, { kept: [C.worth] }),
    async (made) => {
      const { html } = await send(made, {});
      assert.match(html, />1010 Bank of clay<\/option>/u);
      assert.doesNotMatch(html, /23,522/u);
    },
  );
  // The whole list is: then it is typed, as text, and the form says why.
  for (const options of [
    { refused: true },
    { kept: [C.code] },
    { kept: [C.sort] },
  ])
    await withShelves([SHELF], reader(both, options), async (made) => {
      const { html } = await send(made, {});
      assert.match(html, /<input name="ask:shelf"/u);
      assert.match(html, /You may not see the list/u);
      assert.doesNotMatch(html, /Bank of clay|1010/u);
      const review = await send(made, {
        stepStage: 'review',
        'ask:shelf': '1010',
      });
      assert.equal(review.answer.kind, 'review');
    });
});

test('letters mean the one they name, whatever else has them', () => {
  const all = [
    { id: '1', label: '1010 Bank' },
    { id: '2', label: '1020 Bank fees' },
    { id: '3', label: '6100 Café', detail: 'closed' },
    { id: '4', label: 'Twin', detail: 'north' },
    { id: '5', label: 'Twin', detail: 'south' },
  ];
  const ids = (words: string) => pickedByWords(all, words).map(({ id }) => id);
  assert.deepEqual(ids('1010 bank'), ['1']);
  assert.deepEqual(ids('bank'), ['1', '2']);
  assert.deepEqual(ids('fees bank'), ['2']);
  assert.deepEqual(ids('cafe'), ['3']);
  assert.deepEqual(ids('twin'), ['4', '5']);
  assert.deepEqual(ids('twin, south'), ['5']);
  assert.deepEqual(ids(' '), []);
  assert.equal(tickedWords(all, ['1', '9']), '1 ticked.');
});
