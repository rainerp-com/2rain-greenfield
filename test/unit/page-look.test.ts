import assert from 'node:assert/strict';
import test from 'node:test';

import {
  dressButton,
  labelsMark,
  pageLook,
  rowButtonsHtml,
  type RowButton,
} from '../../apps/web/src/page-look.js';
import {
  lookEditor,
  lookPicker,
  lookSubmission,
} from '../../apps/web/src/customize-page-look.js';
import {
  compilePresentation,
  lookValues,
} from '../../packages/canonical-model/src/surface-presentation.js';
import {
  canonicalizeAndHash,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  presentationMember,
  presentationTargets,
  type PresentationTarget,
} from '../../packages/customization/src/presentation-revision.js';
import { billPriceDesign, JOBS } from '../helpers/bill-price-design.js';
import { changed } from '../helpers/part-for-record-designs.js';

type Json = Record<string, unknown>;
/** A company's own sales orders, with a day and a word of its own. */
const definition = normalizeApplicationPackage(
  ['Promised day', 'Remark'].reduce(
    (made, label) =>
      changed(made, {
        kind: 'addField',
        entity: JOBS,
        field: { label, type: label === 'Remark' ? 'text' : 'date' },
      }),
    billPriceDesign(),
  ) as never,
) as unknown as { surfaces: Json[] };
const targets = presentationTargets(definition as never);
const pageOf = (label: string) =>
  targets.find((one) => one.page && one.label === label)!;
const order = pageOf('Sales orders detail');
const parts = order.page!;
const button = (label: string, on: PresentationTarget = order) =>
  on.page!.buttons.find((one) => one.label === label)!.id;
const pay = button('Bill lines');
const lines = parts.tables[0]!;
const draft = (input: Json) =>
  presentationMember(targets, {
    kind: 'addPresentationRevision',
    surface: order.surfaceId,
    ...input,
  });
const v6 = { schemaVersion: 'v6' as const };
const value = (fieldId: string) =>
  ({ ...v6, kind: 'field', fieldId, select: 'value' }) as const;
/** “… is empty”, in the one language of conditions. */
const empty = (fieldId: string) => ({
  ...v6,
  kind: 'not',
  term: { ...v6, kind: 'required', operand: value(fieldId) },
});
const values = (fields: Json, archived = false) =>
  ({ recordId: 'r1', archived, values: fields }) as never;
/** A drafted member without one of its keys. */
const bare = (made: object, key = 'kind') =>
  Object.fromEntries(Object.entries(made).filter(([k]) => k !== key)) as never;
/** The page with a look on it, as a release compiles it. */
function shown(input: Json) {
  const revision = bare(draft(input));
  const surface = definition.surfaces.find(
    (one) => one.surfaceId === order.surfaceId,
  )!;
  return {
    ...surface,
    presentation: compilePresentation(
      definition as never,
      { ...surface, presentation: revision },
      'authoring',
    ),
    fieldIds: parts.fields.map((one) => one.id),
    layouts: undefined,
    composition: undefined,
  } as never;
}
const plain = (label: string) => `<button class="x">${label}</button>`;

test('several buttons stand under one name, each with its own look, in the order the company gave', () => {
  const look = pageLook(
    shown({
      menus: [{ name: 'Money', icon: 'invoice', purpose: 'main' }],
      buttons: [
        { button: pay, at: 'menu', menu: 'Money', icon: 'check' },
        {
          button: button('Cancel'),
          at: 'menu',
          menu: 'money',
          purpose: 'danger',
        },
        { button: button('Close'), at: 'menu' },
      ],
    }),
    values({}),
  )!;
  look.startBar();
  for (const label of ['Close', 'Cancel', 'Bill lines'])
    assert.equal(look.offer(button(label), plain(label)), '');
  assert.match(
    look.front,
    /<summary data-purpose="main">.*Money.*Bill lines.*data-purpose="danger">Cancel/su,
  );
  assert.equal(look.front.match(/<details/gu)?.length, 1);
  assert.doesNotMatch(look.front, /Close/u);
  assert.match(look.menu, /Close/u);
});

test('an empty drop-down is not drawn, and one put on a part the page does not show falls back to the bar', () => {
  const field = parts.fields[0]!.id;
  const surface = shown({
    menus: [{ name: 'Money', at: 'field', beside: field }],
    buttons: [{ button: pay, at: 'menu', menu: 'Money' }],
  }) as Json;
  const drawn = pageLook(surface as never, values({}))!;
  drawn.startBar();
  assert.equal(drawn.front + drawn.beside('field', field), '');
  drawn.offer(pay, plain('Bill lines'));
  assert.match(drawn.beside('field', field), /Bill lines/u);
  const without = pageLook({ ...surface, fieldIds: [] } as never, values({}))!;
  without.startBar();
  without.offer(pay, plain('Bill lines'));
  assert.match(without.front, /Money.*Bill lines/su);
});

test('a field opens the pop-up behind it, and a value that is pressed already keeps its own press', () => {
  const field = parts.fields[1]!.id;
  const look = pageLook(
    shown({
      buttons: [{ button: pay, at: 'field', beside: field, opens: true }],
    }),
    values({}),
  )!;
  look.startBar();
  assert.equal(look.offer(pay, plain('Bill lines')), '');
  assert.match(
    look.fieldValue(field, '120.00'),
    /<button class="x"><span class="field-opens__value">120\.00<\/span><span class="field-opens__does">Bill lines<\/span><\/button>/u,
  );
  assert.match(
    look.fieldValue(field, '<a href="/x">Acme</a>'),
    /^<a href="\/x">Acme<\/a><div class="placed-buttons"><button/u,
  );
  assert.equal(look.fieldValue(parts.fields[0]!.id, 'SO-1'), 'SO-1');
});

test('a row shows two buttons and folds the others, unless the company says which', () => {
  const names = ['Bill lines', 'Close', 'Cancel'];
  const buttons = (as?: RowButton['as']): RowButton[] =>
    names.map((label) => ({
      buttonId: button(label),
      label,
      ...(as && { as }),
      refusedBy: () => false,
    }));
  const page = shown({ buttons: [{ button: pay, at: 'rows' }] });
  const draw = (of: readonly RowButton[], archived = false) =>
    rowButtonsHtml(page, values({}, archived), of, '/r', null, 'SO-1');
  const folded = draw(buttons());
  const [before, after] = folded.split('<details');
  assert.equal(before!.match(/<form/gu)?.length, 2);
  assert.match(after!, /aria-label="More for SO-1".*Cancel/su);
  assert.doesNotMatch(draw(buttons('button')), /<details/u);
  assert.match(draw(buttons('menu')), /^<details/u);
  // A long name waits in the menu, and a short one after it still shows.
  const long = draw(
    buttons().map((one, at) =>
      at === 0 ? { ...one, label: 'Counter sale: take payment' } : one,
    ),
  );
  assert.match(long.split('<details')[1]!, /Counter sale: take payment/u);
  assert.equal(long.split('<details')[0]!.match(/<form/gu)?.length, 2);
  assert.equal(draw(buttons(), true), '');
  assert.equal(
    draw(buttons().map((one) => ({ ...one, refusedBy: () => true }))),
    '',
  );
});

test('a company’s button that starts an engine’s act shares the row with the page’s own, its look and its “…”', () => {
  const act = (label: string) => ({
    actionId: button(label),
    label,
    html: `<form method="post">${plain(label)}</form>`,
  });
  const page = shown({
    buttons: [{ button: button('Cancel'), purpose: 'danger' }],
  });
  const drawn = rowButtonsHtml(
    page,
    values({}),
    [
      {
        buttonId: pay,
        label: 'Bill lines',
        refusedBy: () => false,
      },
    ],
    '/r',
    null,
    'SO-1',
    [act('Close'), act('Cancel')],
  );
  const [before, after] = drawn.split('<details');
  assert.match(before!, /Bill lines[^]*Close/u);
  assert.match(after!, /More for SO-1[^]*data-purpose="danger">Cancel/u);
  assert.equal(drawn.match(/<details/gu)?.length, 1);
});

test('a greyed-out button says why, a hidden one is not drawn, and a coloured one says its word', () => {
  const field = order.operands.find((one) => one.type.kind === 'text')!;
  const rule = (extra: Json) => ({
    target: 'button',
    part: pay,
    when: empty(field.fieldId),
    ...extra,
  });
  const dressed = (input: Json, held: Json) =>
    pageLook(shown(input), values(held))!.dress(pay, plain('Bill lines'));
  const blank = { [field.fieldId]: null };
  const filled = { [field.fieldId]: 'x' };
  const off = { rules: [rule({ effect: 'disable', reason: 'Not yet' })] };
  assert.match(
    dressed(off, blank),
    /<button type="button" disabled>Bill lines<\/button><small class="button-off__why">Not yet/u,
  );
  assert.equal(dressed(off, filled), plain('Bill lines'));
  const gone = { rules: [rule({ effect: 'hide', reason: 'Later' })] };
  assert.equal(dressed(gone, blank), '');
  assert.equal(dressed(gone, filled), plain('Bill lines'));
  const red = { tones: [rule({ tone: 'blocked', reason: 'Overdue' })] };
  assert.match(dressed(red, blank), /data-part-tone="blocked".*Overdue/su);
  assert.equal(
    dressButton('no button here', undefined, undefined, 'why'),
    'no button here',
  );
});

test('what cannot stand is refused in plain words', () => {
  const refused = (input: Json, words: RegExp) =>
    assert.throws(() => shown(input), words);
  refused(
    { buttons: [{ button: pay, at: 'menu', menu: 'Money' }] },
    /no drop-down named Money/u,
  );
  refused({ menus: [{ name: 'Money' }] }, /at least one button in Money/u);
  refused(
    {
      buttons: [
        { button: pay, purpose: 'main' },
        { button: button('Close'), purpose: 'main' },
      ],
    },
    /main/u,
  );
  const beside = parts.fields[0]!.id;
  refused(
    { buttons: [{ button: 'edit', at: 'field', beside, opens: true }] },
    /opens a pop-up/u,
  );
  refused(
    {
      buttons: [
        { button: pay, at: 'field', beside, opens: true },
        {
          button: button('Take order lines from stock'),
          at: 'field',
          beside,
          opens: true,
        },
      ],
    },
    /One field opens one/u,
  );
  const slips = parts.tables.find((one) => one.columns.some((c) => c.names))!;
  const naming = slips.columns.find((one) => one.names)!.id;
  refused({ lineTables: [{ table: slips.id, hidden: [naming] }] }, /./u);
});

test('a drop-down leaves with its last button, and the rules stay when only sizes are drafted', () => {
  const field = order.operands.find((one) => one.type.kind === 'text')!;
  const first = draft({
    menus: [{ name: 'Money' }],
    buttons: [{ button: pay, at: 'menu', menu: 'Money' }],
    rules: [
      {
        effect: 'hide',
        target: 'button',
        part: pay,
        when: empty(field.fieldId),
        reason: 'Later',
      },
    ],
  });
  const standing = targets.map((one) =>
    one === order
      ? { ...one, current: bare(first), revisionId: first.revisionId }
      : one,
  );
  const next = presentationMember(standing, {
    kind: 'addPresentationRevision',
    surface: order.surfaceId,
    replaceSizing: true,
    buttons: [{ button: pay }],
  });
  assert.equal(next.menus, undefined);
  assert.equal(next.buttons, undefined);
  assert.equal(next.states?.length, 1);
  assert.equal(next.predecessor, first.revisionId);
});

test('a page puts its field names beside or above, whatever the application does', () => {
  assert.equal(
    labelsMark(shown({ labels: 'beside' })),
    ' data-labels="beside"',
  );
  assert.equal(labelsMark(shown({ labels: 'above' })), ' data-labels="above"');
  assert.equal(labelsMark(shown({ labels: 'standard' })), '');
  assert.equal(labelsMark(undefined), '');
  // It stays when something else of the page changes, until it is taken away.
  const now = draft({ labels: 'beside' });
  const on = (input: Json) =>
    presentationMember(
      targets.map((one) =>
        one.surfaceId === order.surfaceId
          ? { ...one, current: bare(now), revisionId: now.revisionId }
          : one,
      ),
      { kind: 'addPresentationRevision', surface: order.surfaceId, ...input },
    );
  const width = { fields: [{ fieldId: parts.fields[0]!.id, width: 'half' }] };
  assert.equal(on(width).labels, 'beside');
  assert.equal('labels' in on({ labels: 'standard' }), false);
  const list = targets.find((one) => !one.page)!;
  assert.throws(
    () =>
      presentationMember(targets, {
        kind: 'addPresentationRevision',
        surface: list.surfaceId,
        labels: 'beside',
      }),
    /of a record page/u,
  );
  const html = lookEditor(order);
  assert.match(html, /Where each field’s name stands/u);
  assert.match(html, /<option value="standard" selected>As the application/u);
});

// Both forms stand on one page of Customize: "Arrange a form or record page"
// has the button "Choose page", and two buttons of one name tell nobody apart.
test('SCREENS-JOIN-1: the choice of a page for its looks has a button of its own name', () => {
  const html = lookPicker(targets);
  assert.match(html, /<button class="primary-action">Choose its looks</u);
  assert.doesNotMatch(html, /Choose page/u);
});

test('the Customize form drafts what the assistant would, and refuses a page that changed', () => {
  const at = (of: readonly { readonly id: string }[], id: string) =>
    String(of.findIndex((one) => one.id === id));
  const n = at(parts.buttons, pay);
  const form = {
    looks: order.surfaceId,
    look: 'page',
    source: canonicalizeAndHash(order as never).contentHash,
    field0: 'half',
    labels: 'beside',
    menu0: 'Money',
    menuicon0: 'invoice',
    [`place${n}`]: 'm0',
    [`form${n}`]: 'yes',
    hide0_0: 'yes',
  };
  const made = lookSubmission(targets, form);
  const asked = draft({
    labels: 'beside',
    fields: [{ fieldId: parts.fields[0]!.id, width: 'half' }],
    menus: [{ name: 'Money', icon: 'invoice' }],
    buttons: [{ button: pay, at: 'menu', menu: 'Money', onForm: true }],
    lineTables: [{ table: lines.id, hidden: [lines.columns[0]!.id] }],
  });
  const same = (made: object) => bare(made, 'revisionId');
  assert.deepEqual(same(made), same(asked));
  assert.throws(
    () => lookSubmission(targets, { ...form, source: 'old' }),
    /page changed/u,
  );
  assert.throws(
    () => lookSubmission(targets, { ...form, menu0: '' }),
    /Give drop-down 1 a name/u,
  );
  const html = lookEditor(order);
  assert.match(html, /On every row, in its “…” menu/u);
  assert.match(html, /Press [^<]+ to open it/u);
});

test('a rule is said in the rows every condition is said in, and never tells a value that is kept back', () => {
  const status = order.operands.find((one) => one.options?.length)!;
  const [first] = status.options!;
  const n = String(parts.buttons.findIndex((one) => one.id === pay));
  const form = {
    looks: order.surfaceId,
    look: 'rule',
    of: '',
    source: canonicalizeAndHash(order as never).contentHash,
    part: `button:${n}`,
    effect: 'hide',
    reason: 'Later',
    view_values: JSON.stringify(lookValues(order.operands)),
    view_test_1_of: status.fieldId,
    view_test_1_is: 'isNot',
    view_test_1_a: first!.label,
    view_match: 'all',
  };
  const made = lookSubmission(targets, form);
  const literal = (word: string) => ({
    ...v6,
    kind: 'comparison',
    operator: 'notEqual',
    left: value(status.fieldId),
    right: { ...v6, kind: 'literal', scalar: { kind: 'text', value: word } },
  });
  assert.deepEqual(made.states![0]!.when, literal(first!.id));
  const rule = {
    effect: 'hide',
    target: 'button',
    part: pay,
    when: literal(first!.label),
    reason: 'Later',
  };
  assert.deepEqual(
    bare(made, 'revisionId'),
    bare(draft({ rules: [rule] }), 'revisionId'),
  );
  assert.throws(
    () => lookSubmission(targets, { ...form, view_test_1_a: 'Nowhere' }),
    /Choose one of/u,
  );
  assert.throws(
    () => lookSubmission(targets, { ...form, part: 'line:0' }),
    /this rule is about/u,
  );
  const day = order.operands.find((one) => one.type.kind === 'date')!;
  assert.throws(
    () =>
      draft({
        rules: [
          {
            ...rule,
            when: {
              ...v6,
              kind: 'comparison',
              operator: 'lessThan',
              left: value(day.fieldId),
              right: { ...v6, kind: 'today', of: 'day', add: 0 },
            },
          },
        ],
      }),
    /cannot go by today/u,
  );
  // “Is empty” on a value kept back from this person hides nothing and says
  // nothing: a button that is gone would tell that there is no value.
  const text = order.operands.find((one) => one.type.kind === 'text')!;
  const surface = shown({ rules: [{ ...rule, when: empty(text.fieldId) }] });
  const drawn = (held: Json) =>
    pageLook(surface, values(held))!.dress(pay, plain('Bill lines'));
  assert.equal(drawn({ [text.fieldId]: null }), '');
  assert.equal(drawn({}), plain('Bill lines'));
});
