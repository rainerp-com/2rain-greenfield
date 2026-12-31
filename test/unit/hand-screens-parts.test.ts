/**
 * HAND-SCREENS-1: where a lot or serial number went, how an item is followed,
 * and what is kept for a record and on hold, as parts of a record page. A
 * company's own type gets the last one by its lines alone; no line of the
 * program names it.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { renderKnownPart } from '../../apps/web/src/component-registry.js';
import { numberMovesAnswer } from '../../apps/web/src/engine-answers/numbers.js';
import { payRatesAnswer } from '../../apps/web/src/engine-answers/time.js';
import {
  DEFAULT_RECORD_PARTS,
  EXPIRED_ALLOWED_SOURCE,
  HOW_FOLLOWED_SOURCE,
  KEPT_ON_HOLD_SOURCE,
  LOTS_SOURCE,
  MARKED_PLACE_SOURCE,
  NUMBER_MOVES_SOURCE,
  PAY_RATES_SOURCE,
} from '../../packages/canonical-model/src/index.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  layoutCommand,
} from '../../packages/customization/src/index.js';
import type { LayoutTarget } from '../../packages/customization/src/index.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import { shownPage } from '../../packages/customization/src/layout-revision.js';
import { layoutOf } from '../helpers/fill-form-fixture.js';
import { answersOfRecord } from '../../packages/postgres-provider/src/engine-source-reads.js';
import { TAKES_FROM_STOCK_SOURCE } from '../../packages/canonical-model/src/numbers-source.js';
import type { StockNumberTrace } from '../../packages/postgres-provider/src/stock-number-trace.js';

const HOME = 'company-home';
const YARD = 'company-yard';
const names = new Map([
  [HOME, 'Home'],
  [YARD, 'Yard'],
]);
const one = new Map([[HOME, 'Home']]);
const move = {
  day: '2031-05-06',
  what: 'Received from the supplier',
  quantity: '20',
  place: 'Shelf',
  document: {
    entityId: 'reed:entity.arrival',
    recordId: 'a',
    label: 'Arrival 7',
    open: true,
  },
  about: null,
  party: {
    entityId: 'reed:entity.party',
    recordId: 'p',
    label: 'a record you cannot open',
    open: false,
  },
};
const found = (company: string): StockNumberTrace['found'][number] => ({
  company,
  item: {
    entityId: 'reed:entity.item',
    recordId: 'i',
    label: 'Paint',
    open: true,
  },
  number: 'L-1',
  movements: [move, { ...move, what: 'Shipped', quantity: '-7' }],
  onHand: [{ place: 'Shelf', quantity: '13' }],
});
const trace = (more: Partial<StockNumberTrace>): StockNumberTrace => ({
  found: [],
  withheld: [],
  more: false,
  ...more,
});
const cells = (answer: ReturnType<typeof numberMovesAnswer>, local: string) =>
  answer.rows.map(
    (row) => row.cells[`northstar.numbers:column.${local}`]?.text,
  );

test('nothing is told before a number is typed: only the box is there', () => {
  const answer = numberMovesAnswer('', null, new Map());
  assert.deepEqual([answer.rows, answer.say], [[], []]);
  assert.equal(answer.look?.value, '');
});

test('the movements of a number, what is on hand, and links only to what may be opened', () => {
  const answer = numberMovesAnswer(
    'l-1',
    trace({ found: [found(HOME)] }),
    one,
    new URLSearchParams({ surface: 'item', 'look:other': 'kept' }),
  );
  assert.deepEqual(cells(answer, 'quantity'), ['+20', '-7']);
  assert.deepEqual(cells(answer, 'company'), [undefined, undefined]);
  assert.deepEqual(answer.say, ['On hand now: 13 at Shelf.']);
  const [first] = answer.rows;
  assert.deepEqual(first!.cells['northstar.numbers:column.document']!.record, {
    entityId: 'reed:entity.arrival',
    recordId: 'a',
    company: HOME,
  });
  assert.equal(
    first!.cells['northstar.numbers:column.party']!.record,
    undefined,
  );
  // What another box of the page looks for stays.
  assert.deepEqual(answer.look!.beside, [
    ['surface', 'item'],
    ['look:other', 'kept'],
  ]);
});

test('several companies: each row and each sentence says whose it is', () => {
  const answer = numberMovesAnswer(
    'L-1',
    trace({ found: [found(HOME), found(YARD)] }),
    names,
  );
  assert.deepEqual(cells(answer, 'company'), ['Home', 'Home', 'Yard', 'Yard']);
  assert.deepEqual(answer.say, [
    'Home: On hand now: 13 at Shelf.',
    'Yard: On hand now: 13 at Shelf.',
  ]);
  assert.equal(new Set(answer.rows.map(({ rowId }) => rowId)).size, 4);
});

test('a company whose movements may not be seen is said, and is never "nothing moved"', () => {
  assert.deepEqual(
    numberMovesAnswer('L-1', trace({ withheld: [HOME] }), one).say,
    ['You may not see the stock movements of Home.'],
  );
  assert.deepEqual(
    numberMovesAnswer('L-1', trace({ withheld: [YARD] }), names).say,
    [
      'You may not see the stock movements of Yard.',
      'No stock ever moved under L-1 for this item.',
    ],
  );
});

test('one read that fails speaks for its own part alone, and no company is not "none"', async () => {
  const fails = () => Promise.reject(new Error('gone'));
  const told = (
    entityId: string,
    engines: object,
    query = '',
    companies: readonly object[] = [],
  ) =>
    answersOfRecord(
      {
        view: {},
        company: HOME,
        companies: [HOME],
        working: HOME,
        placed: new Set(),
        beside: {},
        names: {},
        record: {
          entityId,
          recordId: 'one',
          values: {
            'reed:field.item_tracking': 'reed:option.item_tracking_batch',
          },
        },
        query: new URLSearchParams(query),
        engines,
        page: { companies: () => Promise.resolve(companies) },
      } as never,
      new Set([
        HOW_FOLLOWED_SOURCE,
        KEPT_ON_HOLD_SOURCE,
        LOTS_SOURCE,
        MARKED_PLACE_SOURCE,
        NUMBER_MOVES_SOURCE,
      ]),
    ).then((all) => all.map(({ source, state }) => [source, state]));
  const engines = {
    stockTracking: { itemNote: fails, numbered: fails },
    stockNumbers: { heldFor: fails, trace: fails },
  };
  for (const [entityId, source] of [
    ['reed:entity.custom_kiln_order', KEPT_ON_HOLD_SOURCE],
    ['reed:entity.item', HOW_FOLLOWED_SOURCE],
    ['reed:entity.location', MARKED_PLACE_SOURCE],
  ] as const)
    assert.deepEqual(await told(entityId, engines), [[source, 'unread']]);
  // How it is followed is told, also where its lots could not be read.
  assert.deepEqual(
    await told('reed:entity.item', {
      stockTracking: {
        itemNote: () => Promise.resolve('Followed by lot.'),
        numbered: () => Promise.resolve(true),
      },
      dailyStock: { shown: fails },
    }),
    [
      [HOW_FOLLOWED_SOURCE, undefined],
      [LOTS_SOURCE, 'unread'],
    ],
  );
  assert.deepEqual(
    await told(
      'reed:entity.item',
      {
        stockTracking: {
          itemNote: () => Promise.resolve('Followed by lot.'),
          numbered: () => Promise.resolve(true),
        },
        stockNumbers: { trace: () => Promise.resolve(trace({})) },
      },
      `look:${NUMBER_MOVES_SOURCE}=L-1`,
    ),
    [
      [HOW_FOLLOWED_SOURCE, undefined],
      [NUMBER_MOVES_SOURCE, 'unread'],
    ],
  );
});

test('which records take from stock is told to an owner alone, in the words of the pages', async () => {
  const JOB = 'reed:entity.custom_job';
  const chosen = {
    entityId: JOB,
    stages: ['reed:state.custom_job_open'],
    dayField: null,
    unitPlaces: {},
  };
  const told = (owner: boolean, sources: () => Promise<readonly object[]>) =>
    answersOfRecord(
      {
        view: { projections: { surface: { payload: {} } } },
        company: HOME,
        companies: [HOME],
        working: HOME,
        placed: new Set(),
        beside: {},
        names: {},
        record: {
          entityId: 'reed:entity.legal_entity',
          recordId: HOME,
          values: {},
        },
        query: new URLSearchParams(),
        engines: {
          dailyStock: {
            shown: () => Promise.resolve({ pickList: true, owner }),
            sheet: { sources, offers: () => Promise.resolve([]) },
          },
        },
        page: {},
      } as never,
      new Set([TAKES_FROM_STOCK_SOURCE]),
    );
  const one = () => Promise.resolve([chosen]);
  assert.deepEqual(await told(false, one), []);
  const [mine] = await told(true, one);
  assert.deepEqual(
    Object.values(mine!.rows[0]!.cells).map((cell) => cell.text),
    [
      'Job (not there any more, or not shown to you)',
      'Open',
      'No date: every open one, on any day',
      '',
    ],
  );
  const [none] = await told(true, () => Promise.resolve([]));
  assert.match(none!.say.join(), /No kind of record takes goods/u);
  // Not to be read just now is not "none".
  const [failed] = await told(true, () => Promise.reject(new Error('gone')));
  assert.equal(failed!.state, 'unread');
});

test('what let an expired lot go is told where it stands alone: hidden, unread, or turned off since', async () => {
  const told = async (
    page: () => Promise<unknown>,
    { owner = true, on = true, mode = 'batch', companies = [HOME, YARD] } = {},
  ) =>
    (
      await answersOfRecord(
        {
          view: {},
          company: null,
          companies: [HOME, YARD],
          working: null,
          placed: new Set(),
          beside: {},
          names: {},
          record: {
            entityId: 'reed:entity.item',
            recordId: 'one',
            values: {},
          },
          query: new URLSearchParams(),
          engines: {
            dailyStock: {
              shown: () =>
                Promise.resolve({
                  lotExpiry: true,
                  owner,
                  added: on
                    ? [{ part: 'lotExpiry', item: 'one', company: HOME }]
                    : [],
                }),
              page,
              // By the company's own answer, never by a box of the item.
              byLot: () => Promise.resolve(mode === 'batch'),
            },
          },
          page: {
            companies: () =>
              Promise.resolve(
                companies.map((companyId) => ({ companyId, label: companyId })),
              ),
          },
        } as never,
        new Set([EXPIRED_ALLOWED_SOURCE]),
      )
    ).map(({ source, state, rows }) => [source, state, rows.length]);
  const allowed = () =>
    Promise.resolve({
      rule: { refuse: false },
      lots: [],
      item: {
        dates: [],
        yeses: [
          {
            lot: 'X',
            expires: '2031-01-31',
            quantity: '5',
            reason: 'Tested',
            by: null,
            at: '2031-02-01T12:00:00Z',
            taken: null,
            takenOn: null,
          },
        ],
      },
    });
  assert.deepEqual(await told(() => Promise.resolve('withheld')), [
    [EXPIRED_ALLOWED_SOURCE, 'withheld', 0],
  ]);
  assert.deepEqual(await told(() => Promise.reject(new Error('gone'))), [
    [EXPIRED_ALLOWED_SOURCE, 'unread', 0],
  ]);
  // Off in both companies: an owner still reads who let it go, and why.
  assert.deepEqual(await told(allowed, { on: false }), [
    [EXPIRED_ALLOWED_SOURCE, undefined, 2],
  ]);
  // No company at all for an owner: they could not be read just now.
  assert.deepEqual(await told(allowed, { on: false, companies: [] }), [
    [EXPIRED_ALLOWED_SOURCE, 'unread', 0],
  ]);
  // What is not followed by lot never had a day: no company is asked.
  assert.deepEqual(
    await told(() => Promise.reject(new Error('asked')), {
      on: false,
      mode: 'unit',
    }),
    [],
  );
  // A colleague had no way there where no item has such days.
  assert.deepEqual(await told(allowed, { on: false, owner: false }), []);
});

test('what a way sends opens a page and never says the yes for a person', () => {
  const folder = 'apps/web/src/engine-answers/';
  const blocks = readdirSync(folder).flatMap((name) => [
    ...readFileSync(folder + name, 'utf8').matchAll(
      /\bsends: \{([\s\S]*?)\n\s*\},?\n/gu,
    ),
  ]);
  const sent = blocks.flatMap(([, body]) =>
    [...body!.matchAll(/^\s*(\w+)(?::|,$)/gmu)].map(([, key]) => key!),
  );
  // Each one is seen: one written on a single line, or taken from elsewhere, is
  // not, and turns this red.
  const written = readdirSync(folder).flatMap((name) => [
    ...readFileSync(folder + name, 'utf8').matchAll(/\bsends\b/gu),
  ]);
  assert.equal(written.length, blocks.length);
  assert.ok(sent.length > 0);
  // The review of an operation, or the first page of a Task: each asks for a yes.
  // A stage, a digest or a grant is what a yes is sent with.
  assert.deepEqual([...new Set(sent)].sort(), [
    'compositionAction',
    'idempotencyKey',
    'operationId',
    'recordId',
  ]);
});

test('more movements than are listed: what is on hand is not worked out', () => {
  const { say } = numberMovesAnswer(
    'L-1',
    trace({ found: [found(HOME)], more: true }),
    one,
  );
  assert.equal(say.length, 1);
  assert.match(say[0]!, /first 500 movements.*not worked out/u);
});

test('a read that failed is said, and the box stays to try again', () => {
  const answer = numberMovesAnswer('L-1', 'unread', one);
  const entry = DEFAULT_RECORD_PARTS.flatMap(({ entries }) => entries).find(
    ({ source }) => source === NUMBER_MOVES_SOURCE,
  )!;
  const html = renderKnownPart(
    {
      data: { status: 'READY', records: [], known: [answer] },
      surfaces: [],
      view: {},
    } as unknown as Parameters<typeof renderKnownPart>[0],
    'Numbers',
    [entry],
    'part',
  );
  assert.match(html, /could not be read just now/u);
  assert.match(
    html,
    /name="look:northstar\.numbers:source\.moves" value="L-1"/u,
  );
});

test('a type a company made itself is told what is kept for it, by its lines', () => {
  const GLAZE = 'reed:entity.custom_glaze_batches';
  const get = (entityId: string) => ({
    queryId: entityId.replace(':entity.', ':query.') + '_get',
    queryType: 'get',
    lifecycle: 'active',
    sourceEntity: { targetId: entityId },
  });
  const design = (operations: readonly object[]) => ({
    entities: [{ entityId: GLAZE, lifecycle: 'active' }],
    relations: [],
    queries: [get(GLAZE)],
    operations,
  });
  const typesOf = (definition: object) =>
    engineCatalogue(definition)
      .sources.get(KEPT_ON_HOLD_SOURCE)
      ?.columns.flatMap(({ value }) =>
        value.kind === 'record' ? value.typeIds : [],
      );
  assert.deepEqual(
    typesOf(
      design([
        {
          lifecycle: 'active',
          lineStock: {
            host: { entity: GLAZE },
            slip: { issueOperation: 'none' },
          },
        },
      ]),
    ),
    [GLAZE],
  );
  assert.equal(typesOf(design([])), undefined);
});

test('on the page of an item a company gives the part its own name and takes it off', () => {
  const app = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as { surfaces: { surfaceId: string; composition?: object }[] };
  const PAGE = 'northstar.app:surface.item_detail';
  const page = app.surfaces.find(({ surfaceId }) => surfaceId === PAGE)!;
  const target: LayoutTarget = {
    ...layoutOf(app, PAGE, 'detail'),
    known: knownForPages(app as never)(page as never),
    composed: page.composition !== undefined,
  };
  const member = `default/${NUMBER_MOVES_SOURCE}`;
  assert.ok(shownPage(target).defaults.has(member));
  const partsAfter = (command: Parameters<typeof layoutCommand>[1]) => {
    const applied = applyCustomizationPatches(app as never, [
      CustomizationPatchSchema.parse(layoutCommand(target, command)),
    ]);
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    return layoutOf(applied.authored, PAGE, 'detail').body.parts!.filter(
      ({ entries }) =>
        entries.some(({ source }) => source === NUMBER_MOVES_SOURCE),
    );
  };
  assert.deepEqual(
    partsAfter({ action: 'rename', member, label: 'Lot history' }).map(
      ({ label }) => label.text,
    ),
    ['Lot history'],
  );
  assert.deepEqual(partsAfter({ action: 'removePart', member }), []);
});

test('pay rates stay closed until their holder opens them, and nobody else is told of any', () => {
  const entry = DEFAULT_RECORD_PARTS.flatMap(({ entries }) => entries).find(
    ({ source }) => source === PAY_RATES_SOURCE,
  )!;
  const drawn = (rates: Parameters<typeof payRatesAnswer>[0], placed = false) =>
    renderKnownPart(
      {
        data: { status: 'READY', records: [], known: [payRatesAnswer(rates)] },
        surfaces: [],
        view: {},
      } as unknown as Parameters<typeof renderKnownPart>[0],
      'Pay rates',
      [entry],
      'part',
      placed,
    );
  const rate = {
    lineId: 'one',
    workerRecordId: 'ben',
    personName: 'Ben Okafor',
    effectiveFrom: '2031-05-13',
    rate: '42.125',
    currency: 'CAD',
    addedBy: 'Ana Ruiz',
    state: 'inForce' as const,
  };
  const html = drawn([rate]);
  // Every figure stands inside what is closed.
  assert.match(
    html,
    /<details><summary>Show 1 pay rate in this company<\/summary>.*42\.125.*<\/details>/su,
  );
  assert.doesNotMatch(html.replace(/<details>.*<\/details>/su, ''), /42|Ben/u);
  assert.doesNotMatch(html, />For</u);
  assert.match(
    drawn([{ ...rate, workerRecordId: null, personName: null }]),
    /Whoever does it.*All work/su,
  );
  assert.equal(drawn('withheld'), '');
  assert.match(drawn('withheld', true), /Not shown to you\./u);
  assert.match(drawn([]), /No pay rate has been added/u);
  assert.match(drawn(null), /could not be read/u);
});
