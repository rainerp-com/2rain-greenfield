/**
 * SHOP-STOCK-1, without a database: the words of stock typed in too late, one
 * lot shared by several lines, and what the source of what is to be taken
 * says of what it does not know.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { SharedLots } from '../../apps/web/src/stock-numbers.js';
import { pickSourceEngine } from '../../packages/postgres-provider/src/pick-source-action.js';
import { InventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import type {
  PickSheet,
  PickSource,
  PickSheetLine,
} from '../../packages/postgres-provider/src/pick-sheet-read.js';
import {
  toTakeRows,
  toTakeSaid,
} from '../../packages/postgres-provider/src/to-take-source.js';
import { STOCK_COLUMNS as K } from '../../packages/canonical-model/src/stock-sources.js';
import { personFacingRefusal } from '../../packages/runtime/src/refusal-sentences.js';

const late = (days: string, more: Record<string, string> = {}) =>
  new InventoryPostingError(
    'INVENTORY_BACKDATE_LIMIT_EXCEEDED',
    `effective period 2027-02-20 exceeds the ${days} day backdate window`,
    { effectivePeriod: '2027-02-20', recordedPeriod: '2027-03-03', ...more },
  );

test('SHOP-STOCK-1 late: the page and the assistant say the last day possible and the way out', () => {
  // Seven days before 3 March 2027 is 24 February.
  const sentence =
    'Stock can be entered at most 7 days late, and this is for 2027-02-20. The last day possible today is 2027-02-24. Nothing was changed. Date it 2027-02-24 or later and write the real day in its note. If only the quantity on hand has to be right, enter a stock count today.';
  assert.equal(plainRefusalSentence(late('7')), sentence);
  assert.equal(personFacingRefusal(late('7'))?.sentence, sentence);
  assert.match(plainRefusalSentence(late('1')) ?? '', /at most 1 day late/u);
  assert.match(
    plainRefusalSentence(late('0')) ?? '',
    /does not take stock entries for an earlier day.*Date it today \(2027-03-03\)/u,
  );
  // A closed time has words of its own (LOST-UNIT-2); another refusal has none.
  assert.match(
    plainRefusalSentence(
      new InventoryPostingError('INVENTORY_PERIOD_CLOSED', 'closed', {}),
    ) ?? '',
    /^Stock is closed for that day, .* Nothing was changed\./u,
  );
  assert.equal(
    plainRefusalSentence(
      new InventoryPostingError('INVENTORY_ITEM_INACTIVE', 'inactive', {}),
    ),
    null,
  );
});

test('SHOP-STOCK-1 late: a closed day is never named, and a slip is not told to change its date', () => {
  const closed = plainRefusalSentence(late('7', { openFrom: '2027-03-01' }))!;
  assert.match(closed, /The last day possible today is 2027-03-01, because/u);
  assert.doesNotMatch(closed, /2027-02-24/u);
  assert.match(
    plainRefusalSentence(late('7', { openFrom: '2027-03-04' }))!,
    /closed for every day that is possible today.*Reopen the period first/u,
  );
  const slip = plainRefusalSentence(late('7', { prepared: 'slip' }))!;
  assert.match(
    slip,
    /prepared on 2027-02-20.*Discard it and prepare it again today/u,
  );
  assert.doesNotMatch(slip, /Date it/u);
});

test('SHOP-STOCK-1 lots: 5 of X and 8 of Y for lines of 4 and 3 are X 4, then X 1 and Y 2', () => {
  const here = (shelf: string) => ({
    shelf,
    total: 2,
    rows: [
      { number: 'X', free: '5', expires: '2027-01-31', expired: false },
      { number: 'Y', free: '8.000', expires: '2027-03-31', expired: false },
    ],
  });
  const lots = new SharedLots();
  assert.deepEqual(lots.first(here('a'), '4'), [
    { number: 'X', quantity: '4' },
  ]);
  assert.deepEqual(lots.first(here('a'), '3'), [
    { number: 'X', quantity: '1' },
    { number: 'Y', quantity: '2' },
  ]);
  // Another place has its own.
  assert.deepEqual(lots.first(here('b'), '3'), [
    { number: 'X', quantity: '3' },
  ]);
  const typed = new SharedLots();
  assert.equal(typed.take([{ number: 'X', quantity: '4' }], here('a')), null);
  assert.equal(
    typed.take([{ number: 'x', quantity: '3' }], here('a')),
    'Only 5 of x can be taken here, and the lines above take all but 1 of it.',
  );
});

test('SHOP-STOCK-1 to take: it says nothing is short, or to take, only when it knows', () => {
  const line = (more: Partial<PickSheetLine> = {}): PickSheetLine => ({
    record: { entityId: 'job', recordId: 'j1', name: 'Job 1', day: null },
    take: '2',
    gets: '2',
    lots: [],
    choose: null,
    inUnit: null,
    notYet: false,
    ...more,
  });
  const item = (short: string | null, lines = [line()]) => ({
    what: 'Bolt',
    unit: 'EA',
    needed: '2',
    there: short === null ? null : '2',
    short,
    lines,
  });
  const sheet = (more: Partial<PickSheet> = {}): PickSheet => ({
    made: { day: '2027-01-04', time: '07:15', zone: 'America/Edmonton' },
    groups: [],
    records: [],
    noDay: 0,
    earlier: 0,
    notAsked: 0,
    unitsUnread: [],
    ...more,
  });
  const group = (...items: ReturnType<typeof item>[]) => ({
    groups: [{ placeId: 'p', place: 'Shelf', items, units: [] }],
  });
  const said = (more: Partial<PickSheet>) => toTakeSaid(sheet(more)).join(' ');
  assert.match(said(group(item('0'))), /Nothing is short\./u);
  const unknown = said(group(item('0'), item(null)));
  assert.doesNotMatch(unknown, /Nothing is short/u);
  assert.match(unknown, /Of 1 item it is not known whether anything is short/u);
  assert.match(said({}), /Nothing is to be taken\./u);
  assert.match(
    said({ ...group(item('0')), unitsUnread: ['Job 2'] }),
    /What Job 2 booked could not be read here/u,
  );
  assert.doesNotMatch(
    said({ unitsUnread: ['Job 2'] }),
    /Nothing is to be taken/u,
  );
  // A line whose share nobody knows has no figure for it, never 0.
  const rows = toTakeRows(
    sheet(
      group(
        item(null, [line({ gets: null, inUnit: 'EA' })]),
        item('1', [line({ gets: '1', choose: 'lot' })]),
      ),
    ),
  ).map(({ values }) =>
    [K.needed, K.gets, K.short, K.which].map((id) => values[id]),
  );
  assert.deepEqual(rows, [
    ['2', null, null, 'change the line to EA before it is taken'],
    ['2', '1', '1', 'choose the lot'],
  ]);
});

test('HAND-SCREENS-3 what takes from stock: an owner alone, one place for each unit, and what is gone can only go', async () => {
  const JOB = 'reed:entity.custom_job';
  const VAN = 'reed:entity.custom_van';
  const OPEN = 'reed:state.custom_job_open';
  const written: unknown[] = [];
  const chosen: PickSource[] = [
    {
      entityId: 'reed:entity.custom_old',
      stages: [],
      dayField: null,
      unitPlaces: {},
    },
  ];
  const engine = (owner: boolean) =>
    pickSourceEngine({
      stock: {
        shown: () => Promise.resolve({ pickList: true }),
        of: () => ({ mayChange: () => Promise.resolve(owner) }),
        parts: () => Promise.resolve({ pickList: false }),
        setPart: (_view: unknown, change: unknown) => {
          written.push(change);
          return Promise.resolve(null);
        },
        sheet: {
          sources: () => Promise.resolve(chosen),
          offers: () =>
            Promise.resolve([
              {
                entityId: JOB,
                label: 'Jobs',
                days: [{ fieldId: 'reed:field.day', label: 'Goes out' }],
                stages: [{ id: OPEN, takes: false }],
                units: [
                  {
                    entityId: VAN,
                    label: 'Vans',
                    links: [{ id: 'reed:relation.yard', label: 'Kept at' }],
                  },
                ],
              },
            ]),
          setSource: (
            _view: unknown,
            _company: string,
            ...change: unknown[]
          ) => {
            written.push(change);
            return Promise.resolve(null);
          },
        },
      } as never,
    });
  const view = { projections: { surface: { payload: {} } } } as never;
  const read = (answers: Record<string, string>, owner = true, filled = true) =>
    engine(owner).read(
      view,
      { recordId: 'c', company: 'c' } as never,
      answers,
      { filled } as never,
    );
  assert.deepEqual(await read({}, false), {
    kind: 'refused',
    reason: 'notAllowed',
  });
  // Nor does a colleague find the button.
  assert.equal(
    await engine(false).may!(view, { recordId: 'c' } as never, null as never),
    false,
  );
  // Before a kind is chosen nothing else is asked.
  const first = await read({}, true, false);
  assert.ok(first.kind === 'ask');
  assert.deepEqual(first.later, ['on', 'stages', 'by', 'places']);
  assert.match(first.choices!.type![1]!.label, /^Old \(not there any more/u);
  const jobs = await read({ type: JOB }, true, false);
  assert.ok(jobs.kind === 'ask');
  assert.deepEqual(jobs.later, []);
  // Its one link to a place counts already.
  assert.equal(jobs.starts.places, `${VAN}~reed:relation.yard`);
  assert.deepEqual(
    jobs.choices!.stages!.map(({ label }) => label),
    ['Open (Take is not offered in this stage)'],
  );
  const problem = async (answers: Record<string, string>) => {
    const said = await read({ type: JOB, on: 'yes', ...answers });
    return said.kind === 'ask' ? said.problem : said.kind;
  };
  assert.match((await problem({}))!, /Tick at least one stage/u);
  assert.match(
    (await problem({
      stages: OPEN,
      places: `${VAN}~reed:relation.yard,${VAN}~off`,
    }))!,
    /Tick one place for each kind of unit/u,
  );
  const good = await read({
    type: JOB,
    on: 'yes',
    stages: OPEN,
    by: 'reed:field.day',
    places: `${VAN}~off`,
  });
  assert.ok(good.kind === 'review');
  assert.match(JSON.stringify(good.parts), /Goes out.*Vans: left off/u);
  assert.deepEqual(written, []);
  assert.ok(good.kind === 'review' && 'run' in good);
  assert.equal((await good.run(null as never)).kind, 'done');
  assert.deepEqual(written, [
    { company: 'c', part: 'pickList', itemId: null, on: true },
    [
      {
        entityId: JOB,
        stages: [OPEN],
        dayField: 'reed:field.day',
        unitPlaces: { [VAN]: 'off' },
      },
      true,
    ],
  ]);
  assert.equal((await read({ type: JOB, on: 'no' })).kind, 'nothing');
  // The first form asks the kind alone: Review there takes nothing off.
  const unsaid = /^Say whether what it needs is taken from stock/u;
  assert.match((await problem({ on: '' }))!, unsaid);
  const old = 'reed:entity.custom_old';
  assert.match((await problem({ type: old, on: '' }))!, unsaid);
  assert.match((await problem({ type: old }))!, /say No to take it off/u);
  // What counted when it was read is part of the yes.
  const answers = {
    type: JOB,
    on: 'yes',
    stages: OPEN,
    by: 'reed:field.day',
  };
  const agreed = async () => {
    const seen = await read(answers);
    assert.ok(seen.kind === 'review');
    return seen.agreed;
  };
  const before = await agreed();
  const theirs: PickSource = {
    entityId: JOB,
    stages: [OPEN],
    dayField: null,
    unitPlaces: {},
  };
  chosen.push(theirs);
  assert.notDeepEqual(await agreed(), before);
  // The only link there is counts, whatever was chosen; and it is said so.
  const seen = await read(answers);
  assert.ok(seen.kind === 'review');
  assert.doesNotMatch(JSON.stringify(seen.parts), /no place known/u);
  assert.equal((await read({ ...answers, by: '' })).kind, 'nothing');
  // A stage and a date that are gone are not told as if they were there.
  chosen[1] = {
    ...theirs,
    stages: ['reed:state.custom_job_shut'],
    dayField: 'reed:field.gone',
  };
  assert.match(
    JSON.stringify(await read(answers)),
    /Shut \(not there any more\).*A date \(not there any more\)/u,
  );
  assert.equal(
    (await read({ type: 'reed:entity.custom_old', on: 'no' })).kind,
    'review',
  );
});
