/**
 * BUTTON-FORMS-1: a link that opens the form of a button filled in, made and
 * read, on a made-up record type and button with every kind of ask. A link only
 * fills: it never reads out, never says yes and writes nothing. And the form
 * itself: every label above its box, every sentence beside what it is about.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  linkTurn,
  openAnew,
  OPENED_BY,
} from '../../apps/web/src/ask-fields.js';
import { readStepSubmission } from '../../apps/web/src/step-button.js';
import {
  BUTTON_LINK_LIMIT,
  buttonLink,
  leftEmpty,
  LINK_NO_FORM,
  LINK_NOT_ASKED,
  LINK_TOO_LONG,
  readButtonLink,
  startLink,
  turnedLink,
} from '../../packages/canonical-model/src/button-link.js';
import type { PopupRevision } from '../../packages/canonical-model/src/popup-actions.js';
import { STEP_CATALOG } from '../../packages/canonical-model/src/step-catalog.js';
import {
  BOWL,
  drawnPage,
  EVERY_ASK,
  FIRING,
  HIDDEN_JAR,
  KILN_FIELD,
  NORTH,
  SECRET_COMPANY,
  SOUTH,
  TICK_ASKS,
  TICKED,
  TICKED_ACT,
  tickDid,
  tickedPage,
  tickField,
  ticksSent,
  VASE,
  withMadeUp,
  type MadeUp,
} from '../helpers/button-forms-world.js';
import { tickFields } from '../helpers/tick-pages.js';

const PAGE_OF = `/?surface=northstar.app%3Asurface.custom_kiln_firings_detail&record=${FIRING}`;
const GOOD = {
  toCompany: SOUTH,
  place: 'yard',
  pot: BOWL,
  price: '12.50',
  weight: '3',
  leaves: '2026-05-04',
  lit: '2026-05-04T08:15',
  insured: 'no',
  crate: 'CR-1 & <b>',
  note: 'Ring twice.\nMind the step.',
  'lines.0.item': BOWL,
  'lines.0.count': '2',
  'lines.1.item': VASE,
  'lines.1.count': '4',
  'lines.1.lot': 'L-7',
};
const made = (
  button: PopupRevision,
  values: Record<string, string>,
  more: Partial<Parameters<typeof buttonLink>[0]> = {},
) => buttonLink({ page: PAGE_OF, button, hiddenFieldIds: [], ...more }, values);
const hrefOf = (link: ReturnType<typeof buttonLink>): string => {
  assert.ok('href' in link, JSON.stringify(link));
  return link.href;
};
const readOf = (href: string) =>
  readButtonLink(new URL(href, 'http://made.up'))!;
const opened = async (
  { gateway, view, press }: MadeUp,
  answers: Record<string, string>,
) => {
  const form = await gateway.fill(view, press, { answers, tooLong: false });
  assert.ok(form?.kind === 'ask', JSON.stringify(form));
  assert.ok(form.link);
  return { ...form, link: form.link };
};
const valuesOf = (form: Awaited<ReturnType<typeof opened>>) =>
  Object.fromEntries(
    form.asks
      .flatMap((one) => (one.type === 'lines' ? one.lines.flat() : [one]))
      .filter(({ value }) => value)
      .map(({ id, value }) => [id, value]),
  );

test('a link made from a button and values is read back as it was, and holds no step, yes or key', () =>
  withMadeUp({}, async ({ revision }) => {
    const href = hrefOf(made(revision, { ...GOOD, note: GOOD.note }));
    const read = readOf(href);
    assert.deepEqual(read.answers, GOOD);
    assert.equal(read.mark, 'fill');
    assert.equal(read.actionId, revision.actionId);
    assert.equal(read.page, PAGE_OF);
    assert.equal(read.tooLong, false);
    assert.deepEqual(
      [...new URL(href, 'http://made.up').searchParams.keys()].filter(
        (name) => !name.startsWith('ask:'),
      ),
      ['surface', 'record', 'fill'],
    );
    // Made from an address that names a button already, it names one.
    assert.equal(hrefOf(made(revision, GOOD, { page: href })), href);
    // What a scan goes to is another mark, read by the same function.
    const scan = readOf(startLink(PAGE_OF, revision.actionId, { pot: BOWL }));
    assert.deepEqual([scan.mark, scan.answers], ['start', { pot: BOWL }]);
    assert.equal(readButtonLink(new URL(PAGE_OF, 'http://made.up')), null);
    return Promise.resolve();
  }));

test('no link is made with what is secret, hidden, not asked, too long or no page of ours', () =>
  withMadeUp(
    {
      inputs: (id) =>
        id === 'crate'
          ? {
              source: {
                schemaVersion: 'v6',
                kind: 'recordField',
                fieldId: KILN_FIELD,
                contractVersion: 'a'.repeat(64),
              },
              asked: true,
            }
          : id === 'weight'
            ? {
                source: {
                  schemaVersion: 'v6',
                  kind: 'constant',
                  type: 'text',
                  value: '7',
                },
              }
            : {},
    },
    ({ revision }) => {
      const why = (
        values: Record<string, string>,
        more: Parameters<typeof made>[2] = {},
      ) => {
        const link = made(revision, values, more);
        assert.ok('refused' in link, JSON.stringify(link));
        // It never repeats what it would not say.
        assert.ok(!link.refused.includes('opensesame'));
        return link.refused;
      };
      assert.match(why({ gate: 'opensesame' }), /secret or hidden/u);
      hrefOf(made(revision, { crate: 'CR-1' }));
      assert.match(
        why({ crate: 'opensesame' }, { hiddenFieldIds: [KILN_FIELD] }),
        /secret or hidden/u,
      );
      for (const name of [
        'nothing',
        'weight',
        'lines',
        'lines.0.nothing',
        'lines.x.item',
        'stepStage',
      ])
        assert.match(why({ [name]: '1' }), /asks for no such thing/u, name);
      assert.match(why({ note: 'x'.repeat(BUTTON_LINK_LIMIT) }), /too long/u);
      assert.match(
        why({}, { page: 'https://elsewhere.example/?a' }),
        /no page of this app/u,
      );
      assert.match(
        why({}, { page: '//elsewhere.example/?a' }),
        /no page of this app/u,
      );
      assert.match(why({}, { row: 'r1' }), /which row/u);
      const idle = made({ ...revision, status: 'retired' }, {});
      assert.ok('refused' in idle && idle.refused.includes('not in use'));
      // A Task keeps a state from the moment it opens.
      const task = made(
        {
          ...revision,
          target: {
            schemaVersion: 'v6',
            kind: 'update',
            operationId: 'a.b:c.d',
            contractVersion: 'a'.repeat(64),
          },
        } as PopupRevision,
        {},
      );
      assert.ok('refused' in task && task.refused.includes('no form'));
      return Promise.resolve();
    },
  ));

test('a link fills every kind of ask and gives the form, never the review, whatever is filled in', () =>
  withMadeUp({}, async (world) => {
    const form = await opened(world, GOOD);
    assert.deepEqual(valuesOf(form), GOOD);
    assert.deepEqual(form.link.left, []);
    assert.deepEqual([...form.link.filled].sort(), Object.keys(GOOD).sort());
    assert.deepEqual(world.did, []);
    const html = drawnPage(form);
    assert.ok(!html.includes('data-step-review'));
    assert.ok(!html.includes('stepDigest'));
    // As text, and never as a part of the page.
    assert.ok(html.includes('CR-1 &amp; &lt;b&gt;'));
    assert.ok(!html.includes('<b>'));
    assert.equal(html.match(/data-from-link/gu)?.length, 15);
    // The same answers sent by the person do give a review: nothing but the
    // link kept them on the form.
    const review = await world.gateway.read(world.view, world.press, {
      answers: GOOD,
      search: {},
    });
    assert.equal(review?.kind, 'review');
  }));

test('what a link does not say starts as the button starts it, and is no answer of the link', () =>
  withMadeUp({}, async (world) => {
    const form = await opened(world, { price: '5' });
    assert.deepEqual(valuesOf(form), { price: '5', insured: 'yes' });
    assert.deepEqual(form.link.filled, ['price']);
  }));

test('a value that is none, or that this person may not choose, is left empty in one same sentence', () =>
  withMadeUp({}, async (world) => {
    for (const [id, label, values] of [
      ['price', 'Price', ['-1', '0', 'much', '1e3']],
      ['leaves', 'Leaves on', ['2026-02-30', 'soon']],
      ['lit', 'Lit at', ['2026-05-04T25:00', '2026-02-30T10:00']],
      ['insured', 'Insured', ['true', 'maybe']],
      [
        'crate',
        'Code of the crate',
        [
          'x'.repeat(61),
          ...[
            0, 0x202e, 0x200b, 0x200d, 0x200e, 0x200f, 0x2060, 0xad, 0xfeff,
          ].map((sign) => `a${String.fromCodePoint(sign)}b`),
        ],
      ],
      ['place', 'Place', ['cellar', 'yard']],
      // One that is there and hidden, one that is nowhere, one that is no ID.
      ['pot', 'Best pot', [HIDDEN_JAR, SECRET_COMPANY, 'Blue bowl']],
      ['toCompany', 'Company', [SECRET_COMPANY, HIDDEN_JAR, 'South Pottery']],
      ['gate', 'Word at the gate', ['opensesame']],
      ['lines.0.item', 'Item, line 1', [HIDDEN_JAR]],
    ] as const)
      for (const value of values) {
        const form = await opened(world, { [id]: value, weight: '3' });
        assert.deepEqual(form.link.left, [leftEmpty(label)], `${id}: ${value}`);
        assert.deepEqual(valuesOf(form), { weight: '3', insured: 'yes' });
        if (/^(?:0000|opensesame|cellar|much|maybe|2026-02)/u.test(value))
          assert.ok(!drawnPage(form).includes(value), value);
      }
    // A place of a company that was left out goes with it; the rest stays.
    const form = await opened(world, { ...GOOD, toCompany: SECRET_COMPANY });
    assert.deepEqual(form.link.left, [
      leftEmpty('Company'),
      leftEmpty('Place'),
    ]);
    assert.equal(valuesOf(form).pot, BOWL);
    // A wrong place does not take the company along.
    const other = await opened(world, { ...GOOD, place: 'cellar' });
    assert.deepEqual(other.link.left, [leftEmpty('Place')]);
    assert.equal(valuesOf(other).toCompany, SOUTH);
    assert.deepEqual(world.did, []);
  }));

test('an ask the form does not have is left out and not repeated; an address that is too long fills nothing', () =>
  withMadeUp({}, async (world) => {
    const form = await opened(world, {
      '<b>Call me</b>': 'opensesame',
      'lines.99.item': BOWL,
      stepStage: 'confirm',
      price: '5',
    });
    assert.deepEqual(form.link.left, [LINK_NOT_ASKED]);
    const html = drawnPage(form);
    assert.ok(!html.includes('Call me') && !html.includes('opensesame'));
    const long = readOf(
      `${PAGE_OF}&fill=${world.revision.actionId}&ask:note=${'x'.repeat(BUTTON_LINK_LIMIT)}`,
    );
    assert.ok(long.tooLong);
    assert.deepEqual(long.answers, {});
    const empty = await world.gateway.fill(world.view, world.press, long);
    assert.ok(empty?.kind === 'ask');
    assert.deepEqual(empty.link, {
      filled: [],
      leftAt: [],
      left: [LINK_TOO_LONG],
    });
  }));

test('who may not press the button gets the answer of a press, whatever a link says', () =>
  withMadeUp({ may: false }, async ({ gateway, view, press, readWith }) => {
    const by = await gateway.read(view, press, null);
    for (const answers of [{}, GOOD])
      assert.deepEqual(
        await gateway.fill(view, press, { answers, tooLong: false }),
        by,
      );
    assert.ok(by?.kind === 'refused' && by.reason === 'notAllowed');
    assert.deepEqual(readWith, [], 'nothing was read');
    assert.equal(
      await gateway.fill(
        view,
        { ...press, actionId: 'northstar.app:action.custom_other' },
        { answers: GOOD, tooLong: false },
      ),
      null,
    );
  }));

test('somebody of another company is offered nothing of the first one', () =>
  withMadeUp({ companies: [NORTH] }, async (world) => {
    const form = await opened(world, { toCompany: SOUTH, place: 'yard' });
    assert.deepEqual(form.link, {
      filled: [],
      leftAt: ['toCompany', 'place'],
      left: [leftEmpty('Company'), leftEmpty('Place')],
    });
    assert.ok(!drawnPage(form).includes('South'));
  }));

test('a phone is spared the empty lines but one, never a line that something is about', () =>
  withMadeUp({}, async (world) => {
    /** The lines of the form, by their number, that only a desk shows. */
    const spare = (html: string) =>
      [
        ...html.matchAll(
          /<tr( data-spare-line)?><td[^>]*><span class="ask-search"/gu,
        ),
      ].flatMap(([, hidden], at) => (hidden ? [at] : []));
    const { gateway, view, press } = world;
    const read = async (answers: Record<string, string>, editing = true) =>
      drawnPage(
        (await gateway.read(view, press, { answers, search: {} }, editing))!,
      );
    assert.deepEqual(
      spare(drawnPage((await gateway.read(view, press, null))!)),
      [1, 2, 3, 4],
    );
    assert.deepEqual(spare(await read({ 'lines.0.count': '2' })), [2, 3, 4, 5]);
    assert.deepEqual(
      spare(await read({ 'lines.2.count': '2' })),
      [1, 3, 4, 5, 6, 7],
    );
    // Refused, and left empty from a link.
    assert.deepEqual(
      spare(await read({ ...GOOD, 'lines.1.count': '' }, false)),
      [3, 4, 5, 6],
    );
    const linked = await opened(world, { 'lines.3.item': HIDDEN_JAR });
    assert.deepEqual(spare(drawnPage(linked)), [1, 2, 4]);
  }));

test('a button that asks nothing is not started by a link', () =>
  withMadeUp({ asks: [] }, async ({ gateway, view, press, revision, did }) => {
    const answer = await gateway.fill(view, press, {
      answers: {},
      tooLong: false,
    });
    assert.ok(answer?.kind === 'nothing' && answer.says === LINK_NO_FORM);
    assert.ok('refused' in made(revision, {}));
    assert.deepEqual(did, []);
  }));

test('the form: a label for each box, its explanation and its refusal beside it', () =>
  withMadeUp({}, async ({ gateway, view, press }) => {
    const html = drawnPage((await gateway.read(view, press, null))!);
    for (const ask of EVERY_ASK) {
      if (ask.type === 'lines') continue;
      const at = html.indexOf(`id="step-ask-${ask.id}"`);
      const field = html.slice(
        html.lastIndexOf('<div class="form-field"', at),
        at,
      );
      assert.ok(field.includes(`<span>${ask.label}`), ask.id);
    }
    assert.match(html, /id="step-ask-pot-hint">Not in the list\?/u);
    assert.match(
      html,
      /name="ask:pot"[^>]*aria-describedby="step-ask-pot-hint"/u,
    );
    const refusedAt = async (
      answers: Record<string, string>,
      id: string,
      says: string,
    ) => {
      const answer = await gateway.read(view, press, { answers, search: {} });
      const page = drawnPage(answer!);
      assert.ok(
        page.includes(
          `id="step-ask-${id}-error" data-field-error><span class="sr-only">Error: </span>${says}`,
        ),
        `${id}: ${page}`,
      );
      assert.equal(page.match(/aria-invalid/gu)?.length, 1);
    };
    await refusedAt(
      { ...GOOD, price: 'x' },
      'price',
      '“Price” is a number above 0',
    );
    await refusedAt(
      { ...GOOD, 'lines.1.count': '' },
      'lines.1.count',
      'Fill in “How many, line 2”.',
    );
    // The engine's own refusal, where it says which ask it is about.
    await refusedAt(
      { ...GOOD, price: '13' },
      'price',
      'Thirteen is no price here.',
    );
  }));

test('over ticked rows: a link fills what is asked once and in a row, and reads nothing out', async () => {
  const [first, second] = TICKED;
  const values = {
    [tickField('seen_on')]: '2026-05-04',
    [tickField('glaze')]: 'matt',
    [tickField('cracked')]: 'yes',
    'ask.why': 'A <b>chip</b>',
    'ask.to': 'low',
    [`${first}.${tickField('weight')}`]: '3.5',
  };
  tickDid.length = 0;
  const { html, statusCode } = await tickedPage(ticksSent, {
    answers: values,
    tooLong: false,
  });
  assert.equal(statusCode, 200);
  assert.deepEqual(tickDid, []);
  assert.equal(html.match(/data-from-link/gu)?.length, 6);
  assert.match(html, /name="once_0"[^>]*value="2026-05-04"/u);
  assert.match(html, /value="matt" selected/u);
  assert.match(html, /<option value="true" selected>Yes/u);
  assert.match(html, /A &lt;b&gt;chip/u);
  assert.match(html, new RegExp(`name="row_5_${first}"[^>]*value="3.5"`, 'u'));
  assert.match(html, new RegExp(`name="row_5_${second}"[^>]*value="2"`, 'u'));
  assert.ok(!html.includes('tickDigest') && !html.includes('tickKey'));

  const wrong = await tickedPage(ticksSent, {
    answers: {
      [tickField('seen_on')]: '2026-02-30',
      'ask.to': 'attic',
      [`${second}.${tickField('weight')}`]: 'much',
      nothing: 'opensesame',
    },
    tooLong: false,
  });
  for (const says of [
    leftEmpty('Seen on'),
    leftEmpty('Shelf'),
    leftEmpty('Weight in kg, Vases'),
    LINK_NOT_ASKED,
  ])
    assert.ok(wrong.html.includes(says), says);
  assert.ok(!/attic|opensesame|02-30|data-from-link/u.test(wrong.html));

  const none = await tickedPage(
    ticksSent,
    { answers: {}, tooLong: false },
    { asks: [] },
  );
  assert.ok(none.html.includes(LINK_NO_FORM));
  const denied = await tickedPage(
    ticksSent,
    { answers: values, tooLong: false },
    { may: false },
  );
  assert.deepEqual(denied, await tickedPage(ticksSent, null, { may: false }));
  assert.equal(denied.statusCode, 403);
  assert.deepEqual(tickDid, []);
  // What is missing is said beside its box.
  const missing = await tickedPage({ ...ticksSent, tickStep: 'review' });
  assert.match(
    missing.html,
    /id="once_0-error" data-field-error><span class="sr-only">Error: <\/span>Fill in “Seen on”/u,
  );
});

test('a link over ticked rows names the rows and only what the button asks of them', () =>
  withMadeUp({}, ({ revision }) => {
    const button = {
      ...revision,
      place: 'tickedRows',
      target: {
        schemaVersion: 'v6',
        kind: 'tickedRows',
        operationId: TICKED_ACT,
        contractVersion: 'a'.repeat(64),
        together: 'all',
        asks: [
          { fieldId: tickField('seen_on'), per: 'press' },
          { fieldId: tickField('weight'), per: 'row' },
          { fieldId: 'ask.gate', per: 'press' },
          { fieldId: 'ask.gate', per: 'row' },
          { fieldId: 'ask.crate', per: 'press' },
          { fieldId: 'ask.unheard', per: 'press' },
        ],
      },
    } as PopupRevision;
    const once = { [tickField('seen_on')]: '2026-05-04' };
    const row = { [`${TICKED[0]}.${tickField('weight')}`]: '3' };
    const read = readOf(
      hrefOf(made(button, { ...once, ...row }, { ticked: TICKED })),
    );
    assert.deepEqual(read.ticked, TICKED);
    assert.deepEqual(read.answers, { ...once, ...row });
    for (const [values, more, why] of [
      [once, {}, /which rows/u],
      [{ [tickField('weight')]: '3' }, { ticked: TICKED }, /no such thing/u],
      [row, { ticked: [TICKED[1]] }, /no such thing/u],
      [
        once,
        { ticked: TICKED, hiddenFieldIds: [tickField('seen_on')] },
        /hidden/u,
      ],
      // A question of the engine that is private, for all rows and for one.
      [{ 'ask.gate': 'opensesame' }, { ticked: TICKED }, /secret or hidden/u],
      [
        { [`${TICKED[0]}.ask.gate`]: 'opensesame' },
        { ticked: TICKED },
        /secret or hidden/u,
      ],
      [
        { 'ask.crate': 'CR-1' },
        { ticked: TICKED, hiddenFieldIds: ['ask.crate'] },
        /hidden/u,
      ],
      // One that no engine is known to ask.
      [{ 'ask.unheard': '1' }, { ticked: TICKED }, /no such thing/u],
    ] as const) {
      const link = made(button, values as Record<string, string>, more);
      assert.ok(
        'refused' in link && why.test(link.refused),
        JSON.stringify(link),
      );
      assert.ok(!link.refused.includes('opensesame'));
    }
    hrefOf(made(button, { 'ask.crate': 'CR-1' }, { ticked: TICKED }));
    return Promise.resolve();
  }));

test('a type of ask that may not stand in an address is refused over ticked rows as well', () => {
  const secret = EVERY_ASK.map((one) =>
    one.id === 'crate' ? ({ ...one, type: 'secret' } as never) : one,
  );
  return withMadeUp({ asks: EVERY_ASK }, ({ revision }) => {
    const entry = (STEP_CATALOG as unknown as Record<string, object>)
      .sendFiring as { button: { asks: readonly unknown[] } };
    entry.button.asks = secret;
    const button = {
      ...revision,
      place: 'tickedRows',
      target: {
        schemaVersion: 'v6',
        kind: 'tickedRows',
        operationId: TICKED_ACT,
        contractVersion: 'a'.repeat(64),
        together: 'all',
        asks: [
          { fieldId: 'ask.crate', per: 'press' },
          { fieldId: 'ask.crate', per: 'row' },
        ],
      },
    } as PopupRevision;
    for (const name of ['ask.crate', `${TICKED[1]}.ask.crate`]) {
      const link = made(button, { [name]: 'opensesame' }, { ticked: TICKED });
      assert.ok('refused' in link, name);
      assert.match(link.refused, /secret or hidden/u);
    }
    return Promise.resolve();
  });
});

/** What the page says of the link, as a person reads it. */
const saidOf = (html: string) =>
  /<div role="status" data-link-filled><p>([^<]*)<\/p>(.*?)<\/div>/u.exec(
    html,
  ) ?? assert.fail(html);
const NOTHING = { answers: {}, tooLong: false };
const ticks = (...ids: readonly string[]) => ({
  tickButton: 'Check them',
  ...Object.fromEntries(ids.map((one) => [`tick_${one}`, '0'])),
});

test('over ticked rows the page says that the link ticked them, and how many', async () => {
  const two = await tickedPage(ticks(...TICKED), NOTHING);
  assert.equal(
    saidOf(two.html)[1],
    'A link opened this form. Nothing is done yet. The link ticked these 2 rows. Check that they are the ones you mean.',
  );
  assert.ok(!two.html.includes('nothing in it was filled in'));
  const one = await tickedPage(ticks(TICKED[0]), NOTHING);
  assert.match(
    saidOf(one.html)[1]!,
    /The link ticked this row\. Check that it is the one you mean\.$/u,
  );
  const filled = await tickedPage(ticks(...TICKED), {
    answers: { [tickField('seen_on')]: '2026-05-04' },
    tooLong: false,
  });
  assert.match(
    saidOf(filled.html)[1]!,
    /“From the link”.*The link also ticked these 2 rows\./u,
  );
  // Longer than any we make: its rows stand there, and it says no other thing.
  const long = await tickedPage(ticks(...TICKED), {
    answers: {},
    tooLong: true,
  });
  assert.ok(long.html.includes('ticked these 2 rows'));
  assert.ok(!long.html.includes('nothing'));
  // Pressed by a person, nothing is said of a link.
  assert.ok(
    !(await tickedPage(ticks(...TICKED))).html.includes('data-link-filled'),
  );
});

test('a row of the link that is not there for this person is said without a number, whatever the reason', async () => {
  const gone = await tickedPage(ticks(TICKED[0], HIDDEN_JAR), NOTHING);
  const [, says, left] = saidOf(gone.html);
  assert.match(says!, /ticked this row\./u);
  assert.equal(left, `<ul><li>${leftEmpty('Ticked rows')}</li></ul>`);
  const more = await tickedPage(
    ticks(TICKED[0], HIDDEN_JAR, SECRET_COMPANY),
    NOTHING,
  );
  assert.equal(more.html, gone.html);
  assert.ok(!gone.html.includes(HIDDEN_JAR));
  const none = await tickedPage(ticks(HIDDEN_JAR), NOTHING);
  assert.equal(none.statusCode, 422);
  assert.ok(
    none.html.includes('None of the rows of this link can be opened now.'),
  );
});

test('every form over ticked rows is sent to the list’s own address', async () => {
  const { html } = await tickedPage(ticks(...TICKED), NOTHING);
  assert.match(html, /<form method="post" action="\/\?ticked" data-tick-ask>/u);
  assert.match(html, /<a href="\/\?ticked">Back to Kiln firings<\/a>/u);
});

test('the marks stay through a search, more lines, a refusal and an edit, and go with another value', () =>
  withMadeUp({}, async (world) => {
    const { gateway, view, press } = world;
    const marks = (html: string) =>
      [...html.matchAll(/id="step-ask-([^"]+)-link" data-from-link/gu)].map(
        ([, id]) => id,
      );
    const page = drawnPage(
      await opened(world, {
        price: '5',
        note: 'Ring twice.\nMind it.',
        'lines.0.count': '2',
      }),
    );
    assert.deepEqual(marks(page), ['price', 'note', 'lines.0.count']);
    const sent = tickFields(page, /data-step-ask/u);
    assert.equal(sent['linked:price'], '5');
    const typed = (fields: Record<string, string>) => {
      const { answers, search } = readStepSubmission({
        ...fields,
        stepButton: 'x',
      })!;
      return { answers, search };
    };
    // As a browser sends the ends of lines.
    const again = {
      ...sent,
      'ask:note': sent['ask:note']!.replace(/\n/gu, '\r\n'),
      'linked:note': sent['linked:note']!.replace(/\n/gu, '\r\n'),
    };
    const edited = drawnPage(
      (await gateway.read(view, press, typed(again), true))!,
      again,
    );
    assert.deepEqual(marks(edited), ['price', 'note', 'lines.0.count']);
    // Refused: a company is missing.
    const refused = drawnPage(
      (await gateway.read(view, press, typed(again)))!,
      again,
    );
    assert.ok(refused.includes('data-step-problem'));
    assert.deepEqual(marks(refused), ['price', 'note', 'lines.0.count']);
    // Typed over by the person, it is not from the link.
    const other = { ...again, 'ask:price': '6' };
    assert.deepEqual(
      marks(
        drawnPage(
          (await gateway.read(view, press, typed(other), true))!,
          other,
        ),
      ),
      ['note', 'lines.0.count'],
    );
    // The review holds them for its Edit.
    const whole = {
      ...Object.fromEntries(
        Object.entries(GOOD).map(([id, value]) => [`ask:${id}`, value]),
      ),
      'linked:price': GOOD.price,
    };
    const review = await gateway.read(view, press, typed(whole));
    assert.equal(review?.kind, 'review');
    assert.ok(
      drawnPage(review, whole).includes(
        `name="linked:price" value="${GOOD.price}"`,
      ),
    );
    assert.deepEqual(world.did, []);
  }));

test('over ticked rows the marks stay after a refusal, and go with another value', async () => {
  const name = `row_5_${TICKED[0]}`;
  const { html } = await tickedPage(ticks(...TICKED), {
    answers: {
      [tickField('seen_on')]: '2026-05-04',
      [`${TICKED[0]}.${tickField('weight')}`]: '3.5',
    },
    tooLong: false,
  });
  const sent = { ...tickFields(html), tickStep: 'review' };
  const refused = await tickedPage(sent);
  assert.equal(refused.statusCode, 422);
  const marks = (of: string) =>
    [...of.matchAll(/id="([^"]+)-link" data-from-link/gu)].map(([, id]) => id);
  assert.deepEqual(marks(refused.html), ['once_0', name]);
  assert.deepEqual(marks((await tickedPage({ ...sent, [name]: '4' })).html), [
    'once_0',
  ]);
});

test('“* Required” stands over ticked rows only where something asked is required', async () => {
  const legend = '<p class="form-legend">* Required</p>';
  const only = (id: string) => ({
    asks: TICK_ASKS.filter(({ fieldId }) => fieldId === `ask.${id}`),
    asksMore: false,
  });
  assert.ok(
    !(await tickedPage(ticksSent, null, only('why'))).html.includes(legend),
  );
  assert.ok(
    (await tickedPage(ticksSent, null, only('to'))).html.includes(legend),
  );
  assert.ok((await tickedPage(ticksSent)).html.includes(legend));
});

test('a sentence that is not the engine’s own stands beside no box', () =>
  withMadeUp(
    {
      inputs: (id) =>
        id === 'pot'
          ? {
              source: {
                schemaVersion: 'v6',
                kind: 'constant',
                type: 'text',
                value: 'Green jug',
              },
            }
          : {},
    },
    async ({ gateway, view, press }) => {
      const answer = await gateway.read(view, press, null);
      assert.ok(answer?.kind === 'ask', JSON.stringify(answer));
      assert.match(answer.problem ?? '', /“Green jug” on this button/u);
      assert.equal(answer.problemAt, undefined);
      assert.ok(!drawnPage(answer).includes('aria-invalid'));
    },
  ));

const TURN_1 = '7b0f5a52-2a53-4c0e-9d54-0d6f0c1f1a01';
const TURN_2 = '7b0f5a52-2a53-4c0e-9d54-0d6f0c1f1a02';
const PERSON = { tenantId: 't', environmentId: 'e', principalId: 'p' };

test('one opening of a link is one form of one person; another opening, link or person is another', () =>
  withMadeUp({}, ({ revision }) => {
    const href = hrefOf(made(revision, GOOD));
    const once = turnedLink(href, TURN_1);
    const read = readOf(once);
    assert.equal(readOf(href).turn, null);
    assert.equal(read.turn, TURN_1);
    assert.deepEqual([read.address, read.page], [href, PAGE_OF]);
    assert.deepEqual(read.answers, GOOD);
    const key = linkTurn(PERSON, once)!.key;
    assert.match(key, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u);
    assert.equal(linkTurn(PERSON, once)!.key, key);
    // What goes along with the form is that same opening.
    assert.equal(linkTurn(PERSON, linkTurn(PERSON, once)!.sent)!.key, key);
    const others = [
      linkTurn(PERSON, turnedLink(href, TURN_2)),
      linkTurn(PERSON, turnedLink(hrefOf(made(revision, {})), TURN_1)),
      linkTurn({ ...PERSON, principalId: 'q' }, once),
      linkTurn({ ...PERSON, tenantId: 'u' }, once),
    ].map((one) => one!.key);
    assert.equal(new Set([key, ...others]).size, 5);
    // A mark that is none makes no turn, and no link holds one.
    assert.equal(readOf(turnedLink(href, 'once')).turn, null);
    assert.equal(hrefOf(made(revision, GOOD, { page: once })), href);
    for (const wrong of [
      undefined,
      '',
      href,
      `//elsewhere.example${once}`,
      'x',
    ])
      assert.equal(linkTurn(PERSON, wrong), null);
    // The mark takes nothing from what a link may hold.
    const room =
      BUTTON_LINK_LIMIT - hrefOf(made(revision, { note: 'x' })).length;
    const full = hrefOf(made(revision, { note: 'x'.repeat(room + 1) }));
    assert.equal(full.length, BUTTON_LINK_LIMIT);
    assert.equal(readOf(turnedLink(full, TURN_1)).tooLong, false);
    assert.equal(readOf(turnedLink(`${full}x`, TURN_1)).tooLong, true);
    return Promise.resolve();
  }));

test('a link whose form did its work says so, and offers to open it anew', () => {
  const keys: string[] = [];
  return withMadeUp({ did: (key) => keys.includes(key) }, async (world) => {
    const { gateway, view, press, did, readWith, revision } = world;
    const link = { answers: GOOD, tooLong: false };
    const href = hrefOf(made(revision, GOOD));
    const turn = linkTurn(PERSON, turnedLink(href, TURN_1))!;
    const sent = { requestKey: turn.key, digest: '' };
    assert.equal((await gateway.fill(view, press, link, sent))?.kind, 'ask');
    keys.push(turn.key);
    readWith.length = 0;
    const told = await gateway.fill(view, press, link, sent);
    assert.ok(told?.kind === 'done' && told.earlier);
    assert.match(told.says[0]!, /done already by this very form/u);
    assert.deepEqual([did, readWith], [[], []]);
    const page = drawnPage(told, {}, '/?page', turn);
    assert.ok(page.includes(openAnew(href)));
    assert.ok(!page.includes('data-step-ask'));
    // Another value under the same key is never answered as if it was done.
    const other = await gateway.read(
      view,
      press,
      { answers: { ...GOOD, price: '99' }, search: {} },
      false,
      { ...sent, proof: null, carry: null },
    );
    assert.ok(other?.kind === 'done' && other.earlier);
    assert.match(
      drawnPage(other, {}, '/?page', turn),
      /Anything filled in since was not used/u,
    );
    // A form that was opened by hand is told as before.
    assert.ok(!drawnPage(told).includes('data-link-anew'));
  });
});

test('every form of a record’s button takes the opening of the link along', () =>
  withMadeUp({}, async (world) => {
    const { gateway, view, press, revision } = world;
    const turn = linkTurn(
      PERSON,
      turnedLink(hrefOf(made(revision, GOOD)), TURN_1),
    )!;
    const review = await gateway.read(view, press, {
      answers: GOOD,
      search: {},
    });
    for (const answer of [await opened(world, GOOD), review!]) {
      const page = drawnPage(answer, {}, '/?page', turn);
      const forms = page.match(/<form /gu)!.length;
      assert.equal(page.match(/name="openedBy"/gu)?.length, forms);
      assert.ok(!drawnPage(answer).includes('openedBy'));
    }
  }));

test('over ticked rows: a link whose form did its work says so, and opens anew, also for the rows that were not done', async () => {
  const [first, second] = TICKED;
  const address = `/?ticked&fill=x&fillTicked=${encodeURIComponent(TICKED.join(','))}&ask%3A${first}.a=1&ask%3A${second}.a=2&ask%3Aall=3`;
  const sent = {
    ...ticks(...TICKED),
    [OPENED_BY]: turnedLink(address, TURN_1),
  };
  const none = await tickedPage(sent, NOTHING, { done: [] });
  assert.match(none.html, /data-tick-ask>.*name="openedBy"/u);
  for (const tickStep of ['open', 'review']) {
    const all = await tickedPage({ ...sent, tickStep }, null, { done: TICKED });
    assert.match(all.html, /Done before.*Open the form anew/u);
    assert.ok(!/data-tick-ask|data-link-rest/u.test(all.html));
  }
  const some = await tickedPage(sent, NOTHING, { done: [first] });
  const rest = readOf(
    /href="([^"]*)" data-link-rest/u
      .exec(some.html)![1]!
      .replaceAll('&amp;', '&'),
  );
  assert.deepEqual(rest.ticked, [second]);
  assert.deepEqual(rest.answers, { [`${second}.a`]: '2', all: '3' });
  assert.equal(rest.turn, null);
});
