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
import { pickedValue } from '../../apps/web/src/field-picks.js';
import {
  pickedByWords,
  pickedOne,
  tickedWords,
} from '../../packages/canonical-model/src/ask-list.js';
import { enginesInUse } from '../../packages/canonical-model/src/engines-in-use.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  engineButtonsReader,
  PICKED_ASK_SURFACE_READER,
} from '../../packages/canonical-model/src/popup-actions.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  engineButtonSentences,
  lostPickSentences,
} from '../../packages/customization/src/engine-button-words.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { asSaved } from '../helpers/as-saved.js';
import {
  booksAuthored,
  NS,
  type Json,
} from '../helpers/monthly-books-designs.js';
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

/** What an engine itself offers, and a person can write as well. */
const CRATE = {
  id: 'crate',
  label: 'Which crate',
  type: 'choice',
  required: true,
  starts: 'empty',
  written: true,
} as const;
const CRATES = { ...CRATE, id: 'crates', type: 'several' } as const;
const crate = (at: number) => ({
  id: String(at),
  label: `Crate ${String(at)}`,
  amount: { value: '1.00', currency: 'CAD' },
});
const crates = (count: number) =>
  Array.from({ length: count }, (_, at) => crate(at + 100));

test('nothing to pick is no empty menu: it is written, and that is said', async () => {
  await withMadeUp({ asks: [CRATE] }, async (made) => {
    const { html } = await send(made, {});
    assert.match(html, /<input name="ask:crate"[^>]*required/u);
    assert.doesNotMatch(html, /<select name="ask:crate"/u);
    assert.match(html, /Nothing is listed here for you\. Write it/u);
    const review = await send(made, {
      stepStage: 'review',
      'ask:crate': '77',
    });
    assert.equal(review.answer.kind, 'review');
    assert.equal(made.readWith.at(-1)!.crate, '77');
  });
  await withMadeUp({ asks: [CRATES] }, async (made) => {
    const { html } = await send(made, {});
    assert.match(html, /There is nothing to tick here now/u);
    assert.match(html, /By its number <input name="ask:crates@\+"/u);
    const review = await send(made, {
      stepStage: 'review',
      'ask:crates@+': '77, 78',
    });
    assert.equal(review.answer.kind, 'review');
    assert.equal(made.readWith.at(-1)!.crates, '77, 78');
  });
  // One that nobody can write is told apart: no box that leads nowhere.
  await withMadeUp(
    { asks: [{ ...CRATE, written: undefined }] as never },
    async (made) =>
      assert.doesNotMatch((await send(made, {})).html, /Write it if you/u),
  );
});

test('of a list that is only a part, what is not on it goes on as written', () =>
  withMadeUp(
    {
      asks: [CRATE],
      offers: { choices: { crate: crates(20) }, partly: ['crate'] },
    },
    async (made) => {
      for (const [words, sent] of [
        ['crate 105', '105'],
        // 11 is another crate than 110 to 119, though they begin like it.
        ['11', '11'],
        ['4711', '4711'],
      ] as const) {
        const { answer } = await send(made, {
          stepStage: 'review',
          'find:crate': words,
        });
        assert.equal(answer.kind, 'review', words);
        assert.equal(made.readWith.at(-1)!.crate, sent);
      }
      const several = await send(made, {
        stepStage: 'review',
        'find:crate': 'crate',
      });
      assert.match(several.html, /20 have “crate”/u);
    },
  ));

test('a short list that is only a part is a box too, and a whole one is judged', async () => {
  await withMadeUp(
    {
      asks: [CRATE],
      offers: { choices: { crate: crates(2) }, partly: ['crate'] },
    },
    async (made) => {
      const { html } = await send(made, {});
      assert.match(html, /<input name="find:crate"[^>]*list=/u);
      assert.doesNotMatch(html, /<select name="ask:crate"/u);
    },
  );
  await withMadeUp(
    { asks: [CRATE], offers: { choices: { crate: crates(20) } } },
    async (made) =>
      assert.match(
        (await send(made, { stepStage: 'review', 'find:crate': '4711' })).html,
        /Nothing on the list has “4711”/u,
      ),
  );
});

test('more rows to tick than a form carries: the first, the ticked, and a box', () =>
  withMadeUp(
    { asks: [CRATES], offers: { choices: { crates: crates(620) } } },
    async (made) => {
      const rows = (html: string) =>
        [...html.matchAll(/name="ask:crates@\d+"/gu)].length;
      const { html } = await send(made, {});
      assert.equal(rows(html), 500);
      assert.match(html, /The first 500 of 620 stand here/u);
      const form = { 'ask:crates@100': 'yes', 'ask:crates@+': '700' };
      const added = await send(made, { stepStage: 'edit', ...form });
      assert.equal(rows(added.html), 501);
      assert.match(added.html, /2 ticked, CAD 2\.00\./u);
      const review = await send(made, { stepStage: 'review', ...form });
      assert.equal(review.answer.kind, 'review');
      const done = await send(made, engineForm(review.html, 'review'));
      assert.equal(done.answer.kind, 'done', done.html);
      assert.match(made.readWith.at(-1)!.crates!, /^100, ?700$/u);
    },
  ));

test('more rows to tick than a form carries is said also where none can be written', async () => {
  const told = { ...CRATES, written: undefined };
  const said = async (count: number) => {
    let html = '';
    await withMadeUp(
      {
        asks: [told],
        offers: { choices: { crates: crates(count) } },
      } as never,
      async (made) => void ({ html } = await send(made, {})),
    );
    return html;
  };
  const html = await said(620);
  assert.equal([...html.matchAll(/name="ask:crates@\d+"/gu)].length, 500);
  assert.match(
    html,
    /The first 500 of 620 stand here\. The others cannot be ticked on this form\./u,
    'the first 500 stood there as if they were all',
  );
  assert.doesNotMatch(html, /ask:crates@\+/u);
  assert.doesNotMatch(await said(500), /stand here/u);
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

/** What a company adds to its own button: a text it asks is picked by the number
 * of a shelf, with the name beside it. */
const NOTE = {
  id: 'note',
  label: 'Which shelf',
  type: 'text',
  required: true,
  starts: 'empty',
  maximumLength: 40,
} as const;
const REMARK = { ...NOTE, id: 'remark', label: 'Remark', required: false };
const PICKED = {
  schemaVersion: 'v6',
  sourceId: SHELVES,
  columnId: C.code,
  beside: C.name,
} as const;
const picks = (which: string) => ({
  inputs: (askId: string) => (askId === which ? { from: PICKED } : {}),
});

test('a text of a company’s own button is picked from the list it names', () =>
  withShelves(
    [NOTE, REMARK],
    reader({ [NORTH]: NORTHERN }),
    async (made) => {
      const { html } = await send(made, {});
      assert.match(
        html,
        /<select name="ask:note"[^>]*required[^>]*>.*<option value="1010">1010 Bank of clay<\/option>/u,
      );
      // The other text is typed as before.
      assert.match(html, /<input[^>]* name="ask:remark"/u);
      const review = await send(made, {
        stepStage: 'review',
        'ask:note': '1030',
      });
      assert.equal(review.answer.kind, 'review');
      const done = await send(made, engineForm(review.html, 'review'));
      assert.equal(done.answer.kind, 'done');
      assert.equal(made.readWith.at(-1)!.note, '1030');
    },
    picks('note'),
  ));

test('only what is on the list is taken, and it is asked again at the yes', async () => {
  const rows = { [NORTH]: [...NORTHERN], [SOUTH]: SOUTHERN };
  await withShelves(
    [NOTE],
    (...asked) => reader(rows)(...asked),
    async (made) => {
      // One of another company, one of nobody, and a name in place of a number.
      for (const other of ['9010', '4711', 'Glaze']) {
        const { answer, html } = await send(made, {
          stepStage: 'review',
          'ask:note': other,
        });
        assert.equal(answer.kind, 'ask', other);
        assert.match(html, /is not on the list, or not any more/u);
      }
      const review = await send(made, {
        stepStage: 'review',
        'ask:note': '1030',
      });
      rows[NORTH] = NORTHERN.slice(0, 2);
      const late = await send(made, engineForm(review.html, 'review'));
      assert.notEqual(late.answer.kind, 'done');
      assert.match(late.html, /is not on the list, or not any more/u);
      assert.deepEqual(made.did, []);
    },
    picks('note'),
  );
});

test('who may not see the list answers nothing, and learns nothing', async () => {
  for (const [ask, required] of [
    [NOTE, true],
    [{ ...NOTE, required: false }, false],
  ] as const) {
    const told = new Set<string>();
    for (const options of [{ refused: true }, { kept: [C.code] }])
      await withShelves(
        [ask],
        reader({ [NORTH]: NORTHERN }, options),
        async (made) => {
          const { html } = await send(made, {});
          assert.doesNotMatch(html, /name="(?:ask|find):note"|1010|Bank/u);
          assert.match(html, /picked from a list that you may not see/u);
          for (const sent of ['1010', '4711'])
            for (const box of ['ask:note', 'find:note']) {
              const { answer, html: said } = await send(made, {
                stepStage: 'review',
                [box]: sent,
              });
              assert.equal(answer.kind, 'ask');
              assert.doesNotMatch(said, /Bank of clay/u);
              told.add(said.replaceAll(sent, 'SENT').replaceAll(box, 'BOX'));
            }
          // Left empty where it may be: the act goes on without it.
          assert.equal(
            (await send(made, { stepStage: 'review' })).answer.kind,
            required ? 'ask' : 'review',
          );
          assert.ok(made.readWith.every(({ note }) => !note));
        },
        picks('note'),
      );
    assert.ok(told.size <= 2, 'the answer tells whether the number is there');
  }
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

/** 1010 is switched off, and another account has that number in its name. */
const RENT = { id: '6200', label: '6200 Rent of 1010 Main Street' };

test('only digits are a number, and no name that has them is taken', () => {
  const all = [
    RENT,
    { id: '1020', label: '1020 Savings' },
    { id: '10100', label: '10100 Bank of clay' },
    { id: '0197c7a0-0000-7000-8000-000000001030', label: 'INV-0012 Quay' },
  ];
  const ids = (words: string) => pickedByWords(all, words).map(({ id }) => id);
  const one = (words: string) => pickedOne(all, words).one?.id;
  assert.equal(one('6200'), '6200');
  assert.equal(one('main street'), '6200');
  assert.equal(one('1010 main'), '6200');
  // A longer number that begins like it is offered and never taken.
  assert.deepEqual([ids('1010'), one('1010')], [['10100'], undefined]);
  assert.deepEqual([ids('10'), one('10')], [['1020', '10100'], undefined]);
  assert.deepEqual([ids('0012').length, one('0012')], [1, undefined]);
  // Nobody types a part of an ID of ours.
  assert.deepEqual(ids('1030'), []);
  // A list without any number is looked through by its words, as before.
  const berths = [
    { id: 'Berth 12', label: 'Berth 12' },
    { id: 'Berth 13', label: 'Berth 13' },
  ];
  assert.equal(pickedOne(berths, '12').one?.id, 'Berth 12');
  // A field of a record says it in words.
  assert.deepEqual(pickedValue([RENT], '6200'), { value: '6200' });
  assert.deepEqual(pickedValue([RENT], '1010'), {
    says: 'Nothing on the list has “1010”. Choose from the list.',
  });
  assert.deepEqual(pickedValue(all, '1010'), {
    says: 'Nothing on the list is “1010”. If you mean 10100 Bank of clay, choose it from the list.',
  });
});

test('a wrong number in a form is said, and no other one stands in its place', () =>
  withShelves(
    [SHELF],
    reader({
      [NORTH]: [
        row('6200', 'Rent of 1010 Main Street', 'dry', '1.00'),
        ...MANY,
      ],
    }),
    async (made) => {
      const press = (words: string) =>
        send(made, { stepStage: 'review', 'find:shelf': words });
      const wrong = await press('1010');
      assert.equal(wrong.answer.kind, 'ask');
      assert.match(wrong.html, /Nothing on the list has “1010”/u);
      const part = await press('620');
      assert.equal(part.answer.kind, 'ask');
      assert.match(
        part.html,
        /Nothing on the list is “620”\. If you mean 6200 Rent of 1010 Main Street, choose it/u,
      );
      assert.match(part.html, /<select name="ask:shelf"/u);
      assert.equal((await press('6200')).answer.kind, 'review');
    },
  ));

// ---- Said in Customize -------------------------------------------------------

type Request = Parameters<customization.DraftingModel['next']>[0];
const LOGS = 'custom_harbour_logs';
const own = (kind: string, name: string) => `${NS}:${kind}.${name}`;
const logs: Json = {
  kind: 'addRecordType',
  label: 'Harbour logs',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'Berth', type: 'text' },
    { label: 'Seen on', type: 'date' },
  ],
};
const design = booksAuthored([logs]);
const normal = (of: Json) =>
  normalizeApplicationPackage(structuredClone(of) as never) as unknown as Json;
const targets = customization.customizationTargets(normal(design) as never);
const offered = targets.popupActions!.find(
  ({ surface, engine }) =>
    surface === own('surface', `${LOGS}_detail`) &&
    engine?.kind === 'reopenBooks',
)!;
const REASON = offered.fields.find(({ label }) => label === 'Reason')!.id;
const fromLogs = {
  schemaVersion: 'v6',
  sourceId: own('source', `records_of_${LOGS}_list`),
  columnId: own('field', `${LOGS}_name`),
  beside: own('field', `${LOGS}_berth`),
};
/** What Customize makes of its own form. */
const formed = async (more: Record<string, string>, revision?: Json) => {
  const drafts: Json[] = [];
  const service = {
    status: () =>
      Promise.resolve({
        rollbackAvailable: false,
        activeChain: [],
        activeFence: 2,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        activeReleaseRoot: 'a'.repeat(64),
        patches: [],
      }),
    targets: () =>
      Promise.resolve(
        revision
          ? customization.customizationTargets(
              normal(asSaved(design, revision)) as never,
            )
          : targets,
      ),
    draft: (patch: Json) => {
      drafts.push(patch);
      return Promise.resolve({ status: 'refused', message: 'stop here' });
    },
  } as never;
  const at = `/?customize&popup=${encodeURIComponent(popupOptionId(offered))}&button=${encodeURIComponent(String(revision?.actionId ?? ''))}`;
  const shown = (await renderCustomizeScreen(service, at, null)).html;
  const { html } = await renderCustomizeScreen(service, at, {
    action: 'draft',
    kind: 'addPopupActionRevision',
    popup: popupOptionId(offered),
    contract: offered.target.contractVersion,
    button: String(revision?.actionId ?? ''),
    predecessor: String(revision?.revisionId ?? ''),
    label: 'Open it again',
    ...Object.fromEntries(
      offered.fields.map(({ id }) => [`source:${id}`, 'entry']),
    ),
    ...more,
  } as never);
  return { shown, html, draft: drafts[0] };
};
const reasonOf = (change: Json) =>
  (change.inputs as { binding: string; from?: object }[]).find(
    ({ binding }) => binding === REASON,
  );

test('by hand: a text is picked from a list of the company, changed and taken off again', async () => {
  const { shown, draft } = await formed({
    [`pick:${REASON}`]: 'harbour logs name',
    [`beside:${REASON}`]: 'harbour logs berth',
  });
  assert.match(shown, /<option value="Harbour logs: Name"><\/option>/u);
  assert.match(
    shown,
    /<option value="Accounts of the books: Account number">/u,
  );
  // A day is no text that can be the answer; it may stand beside one.
  assert.equal(shown.split('"Harbour logs: Seen on"').length - 1, 1);
  assert.ok(draft, 'nothing was drafted');
  assert.deepEqual(reasonOf(draft)?.from, fromLogs);

  const saved = asSaved(design, draft);
  assert.deepEqual(
    engineButtonsReader(saved.surfaces as Json[]),
    PICKED_ASK_SURFACE_READER,
  );
  const { kind: _kind, ...revision } = draft;
  void _kind;
  const said = engineButtonSentences(
    normal(saved) as never,
    revision as never,
  ).join(' ');
  assert.match(
    said,
    /“Reason”, picked by “Name” from the list “Harbour logs”, with “Berth” beside it/u,
  );
  // The release says that it reads this list, with the two columns alone.
  const reads = enginesInUse(normal(saved))!.sources.find(
    ({ sourceId }) => sourceId === fromLogs.sourceId,
  );
  assert.deepEqual(reads?.columns.map(({ columnId }) => columnId).sort(), [
    fromLogs.beside,
    fromLogs.columnId,
  ]);

  const off = await formed({}, draft);
  assert.match(off.shown, /value="Harbour logs: Name"[^>]*><\/label>/u);
  assert.equal(reasonOf(off.draft!)?.from, undefined);
  const wrong = await formed({ [`pick:${REASON}`]: 'moon dust' });
  assert.match(wrong.html, /No list has a column “moon dust”/u);
  assert.equal(wrong.draft, undefined);
});

test('a list that goes is told by the name of the button', () => {
  const draft = popupCommand([offered], {
    option: popupOptionId(offered),
    label: 'Open it again',
    inputs: offered.fields.map(({ id }) => ({
      binding: id,
      source: 'entry',
      ...(id === REASON && {
        pick: { list: 'Harbour logs', column: 'Name', beside: 'Berth' },
      }),
    })),
  }) as unknown as Json;
  const before = asSaved(design, draft);
  const without = (field: string) => {
    const after = structuredClone(before);
    after.fields = (after.fields as Json[]).map((one) =>
      one.fieldId === field ? { ...one, lifecycle: 'retired' } : one,
    );
    return lostPickSentences(before as never, after as never).join(' ');
  };
  assert.match(
    without(fromLogs.columnId),
    /The button "Open it again" on Harbour logs.*“Harbour logs”, by “Name”.*nobody can answer it/u,
  );
  assert.match(without(fromLogs.beside), /the choices stand without it/u);
  assert.deepEqual(lostPickSentences(before as never, before as never), []);
  assert.throws(
    () =>
      popupCommand([offered], {
        option: popupOptionId(offered),
        label: 'Open it again',
        inputs: offered.fields.map(({ id, type }) => ({
          binding: id,
          source: 'entry',
          ...(type === 'day' && {
            pick: { list: 'Harbour logs', column: 'Name' },
          }),
        })),
      }),
    /Only a question that a person answers in text/u,
  );
});

test('the assistant drafts the same', async () => {
  const button = {
    option: popupOptionId(offered),
    label: 'Open it again',
    inputs: offered.fields.map(({ id }) => ({
      binding: id,
      source: 'entry',
      ...(id === REASON && {
        pick: { list: 'Harbour logs', column: 'Name', beside: 'Berth' },
      }),
    })),
  };
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['addPopupActionRevision'] },
    },
    {
      name: customization.DRAFT_CUSTOMIZATION_TOOL,
      input: { kind: 'addPopupActionRevision', button },
    },
  ];
  const seen: Request[] = [];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'pick-from-list',
      next(request) {
        seen.push(request);
        const answer = answers[seen.length - 1];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer
            ? [{ id: `c${String(seen.length)}`, ...answer }]
            : [],
        });
      },
    },
    'Let the reason be picked from our harbour logs',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 600),
  );
  assert.deepEqual(reasonOf(result.patch as unknown as Json)?.from, fromLogs);
  assert.match(seen[1]!.system, /can be picked from, by name: .*Harbour logs/u);
});
