/**
 * BUTTON-FORMS-1: a link that opens the form of a button filled in, made and
 * read, on a made-up record type and button with every kind of ask. A link only
 * fills: it never reads out, never says yes and writes nothing. And the form
 * itself: every label above its box, every sentence beside what it is about.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BUTTON_LINK_LIMIT,
  buttonLink,
  leftEmpty,
  LINK_NO_FORM,
  LINK_NOT_ASKED,
  LINK_TOO_LONG,
  readButtonLink,
  startLink,
} from '../../packages/canonical-model/src/button-link.js';
import type { PopupRevision } from '../../packages/canonical-model/src/popup-actions.js';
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
  TICKED,
  tickDid,
  tickedPage,
  tickField,
  ticksSent,
  VASE,
  withMadeUp,
  type MadeUp,
} from '../helpers/button-forms-world.js';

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
      ['crate', 'Code of the crate', ['x'.repeat(61), 'a\u0000b', 'a\u202eb']],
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
        operationId: 'northstar.app:operation.check',
        contractVersion: 'a'.repeat(64),
        together: 'all',
        asks: [
          { fieldId: tickField('seen_on'), per: 'press' },
          { fieldId: tickField('weight'), per: 'row' },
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
    ] as const) {
      const link = made(button, values as Record<string, string>, more);
      assert.ok(
        'refused' in link && why.test(link.refused),
        JSON.stringify(link),
      );
    }
    return Promise.resolve();
  }));
