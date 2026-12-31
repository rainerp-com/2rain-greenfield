/**
 * OUTSIDE-1-C6, "Ask outside": a form for people nobody knows, as Customize, the
 * assistant, the approver, the compiler and the owner's passkey see it. The
 * record types are made up in the test; the code names none of them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { renderChangeKindForm } from '../../apps/web/src/customize-screen.js';
import {
  outsideFormPreview,
  outsideFormStands,
} from '../../apps/web/src/outside-form-parts.js';
import { outsideDocument } from '../../apps/web/src/outside-page.js';
import { outsideNoteOf } from '../../packages/canonical-model/src/outside-door.js';
import {
  bindOutsideForms,
  COMPANY_LOOKS,
  outsideAsks,
  outsideFormProblem,
  outsideFormsOf,
  outsideFormTypes,
  outsideStanding,
} from '../../packages/canonical-model/src/outside-form.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import type { AskedOfThis } from '../../packages/canonical-model/src/step-needs.js';
import type { OutsideFormOffer } from '../../packages/customization/src/change-kinds/declare-outside-form.js';
import { outsideFormKind } from '../../packages/customization/src/change-kinds/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { outsideFormSentences } from '../../packages/customization/src/outside-form-words.js';
import {
  act,
  asks,
  askZibbet,
  companyWith,
  EDITED_LATER,
  entity,
  field,
  filled,
  formOf,
  link,
  pageOfForm,
  PHOTO,
  viewIdOf,
  type Json,
} from '../helpers/outside-form-design.js';

/** What an item costs, by the name the platform keeps it under. */
const COST = 'northstar.app:field.item_standard_cost_cad';
const STEP = act('zibbet_action_take_it_on');
const TITLE = 'Ask for a gadget';
const made = (...changes: readonly unknown[]): Json => {
  const { design, said } = companyWith(...changes);
  assert.equal(said, null);
  return design;
};
const refused = (...changes: readonly unknown[]): string => {
  const { said } = companyWith(...changes);
  assert.ok(said, 'it was accepted');
  return said;
};
const LABELS = (design: Json) =>
  bindOutsideForms(design)[0]!.fields.map(({ label }) => label);
const v6 = { schemaVersion: 'v6' } as const;
const own = (local: string) => ({
  kind: 'field',
  ...v6,
  fieldId: field(local),
  select: 'value',
});
const above = (value: string, left: object = own('zibbet_fee')) => ({
  kind: 'comparison',
  ...v6,
  operator: 'greaterThan',
  left,
  right: {
    kind: 'literal',
    ...v6,
    scalar: {
      kind: 'decimal',
      value,
      precision: 38,
      scale: 18,
      currency: 'CAD',
      unit: null,
    },
  },
});
const isLarge = {
  kind: 'comparison',
  ...v6,
  operator: 'equal',
  left: own('zibbet_grade'),
  right: {
    kind: 'literal',
    ...v6,
    scalar: {
      kind: 'text',
      value: 'northstar.app:option.custom_zibbet_grade_large',
    },
  },
};
const withField = (...names: readonly string[]) =>
  askZibbet({
    fields: ['name', 'begins', 'ends', ...names].map((one) =>
      field(`zibbet_${one}`),
    ),
  });

test('a form keeps what it asks in order, and leaves the same bytes when taken off', () => {
  const plain = made();
  const one = made(askZibbet());
  assert.deepEqual(formOf(one, TITLE), {
    schemaVersion: 'v6',
    formId: 'northstar.app:outside_form.custom_zibbet_ask_for_a_gadget',
    entityId: entity('zibbet'),
    title: TITLE,
    intro: 'Say what you want, and when.',
    fields: [
      { fieldId: field('zibbet_name'), must: true },
      { fieldId: field('zibbet_phone') },
      { fieldId: field('zibbet_begins') },
      { fieldId: field('zibbet_ends') },
    ],
    lines: {
      relationId: link('zibbet_lines_parent'),
      fields: [{ fieldId: field('zibbet_lines_way') }],
      chosen: {
        relationId: link('zibbet_lines_gadget'),
        viewIds: [viewIdOf(one, 'Our gadgets')],
      },
      manyField: field('zibbet_lines_how_many'),
      must: true,
    },
    dates: { from: field('zibbet_begins'), until: field('zibbet_ends') },
    keepDays: 90,
    after: 'We have it. We call you.',
  });
  const { outsideForms: _, ...rest } = one;
  void _;
  assert.equal(JSON.stringify(rest), JSON.stringify(plain));
  const off = made(askZibbet(), (now: Json) => ({
    kind: 'declareOutsideForm',
    entity: entity('zibbet'),
    form: formOf(now, TITLE).formId,
    fields: [],
  }));
  assert.equal(JSON.stringify(off), JSON.stringify(plain));
});

test('it works on types with and without stages, with and without lines', () => {
  const plain = (of: string, more: Json = {}) => ({
    kind: 'declareOutsideForm',
    entity: entity(of),
    fields: [field(`${of}_name`), field(`${of}_phone`)],
    ...more,
  });
  const design = made(
    askZibbet(),
    plain('quillon'),
    plain('plonk', { step: act('plonk_action_agree') }),
    (now: Json) =>
      plain('trelk', {
        from: [`${link('trelk_lines_gadget')}>${viewIdOf(now, 'Our gadgets')}`],
      }),
  );
  assert.deepEqual(
    bindOutsideForms(design).map(({ title, lines, step }) => [
      title,
      lines?.label ?? null,
      step?.label ?? null,
    ]),
    [
      [TITLE, 'Zibbet lines', null],
      ['Quillon', null, null],
      ['Plonk', null, 'Agree'],
      ['Trelk', 'Trelk lines', null],
    ],
  );
  // Of the types the application ships none is offered: only the made-up ones.
  assert.deepEqual(
    outsideFormTypes(design)
      .map(({ label }) => label)
      .sort(),
    ['Gadget', 'Permit', 'Plonk', 'Quillon', 'Trelk', 'Zibbet'],
  );
});

test('no amount stands on a form, nor a number that could be one, nor what the application writes', () => {
  for (const one of ['fee', 'told', 'weight'])
    assert.match(
      refused(withField(one)),
      /is an amount, or something the application or the company fills in/u,
      `outside-c6-amount ${one}`,
    );
  assert.match(
    refused(askZibbet({ lines: [field('zibbet_lines_price')] })),
    /offers no such thing on its lines/u,
  );
  // Written straight into the design, the compiler's own question refuses it.
  const design = structuredClone(made(askZibbet()));
  const [form] = outsideFormsOf(design) as unknown as {
    lines: { fields: unknown[] };
  }[];
  form!.lines.fields = [{ fieldId: field('zibbet_lines_price') }];
  assert.match(outsideFormProblem(design)!.rule, /“Price” is an amount/u);
});

/** One field for each kind of thing that looks at one before a record goes on. */
const GATES: readonly (readonly [
  what: string,
  field: string,
  ...gate: unknown[],
])[] = [
  [
    'an action that asks for it',
    'note',
    EDITED_LATER,
    asks(filled('note'), undefined, 'Finish'),
  ],
  [
    'an action that wants a certain answer',
    'looked_at',
    asks(
      {
        kind: 'whenThen',
        then: { kind: 'yes', field: field('zibbet_looked_at') },
      },
      undefined,
    ),
  ],
  [
    'an action that asks something else only then',
    'grade',
    EDITED_LATER,
    asks(filled('reason'), isLarge, 'Finish'),
  ],
  [
    'an action of another record that names it',
    'looked_at',
    {
      kind: 'guardMove',
      entity: entity('plonk'),
      action: 'Agree',
      requires: {
        kind: 'whenThen',
        then: {
          kind: 'yes',
          field: field('zibbet_looked_at'),
          link: link('plonk_zibbet'),
        },
      },
    },
  ],
  [
    'an approval in order that goes by it',
    'grade',
    {
      kind: 'requireApproval',
      entity: entity('zibbet'),
      action: 'Finish',
      inOrder: { steps: [{ approver: { kind: 'owner' }, when: isLarge }] },
    },
  ],
];

test('a field that an action, an approval or a page for outsiders looks at is a person’s to answer', () => {
  for (const [what, name, ...gate] of GATES) {
    made(...gate, askZibbet());
    assert.match(
      refused(...gate, withField(name)),
      /is looked at by an action, an approval or a rule, so a person of the company answers it/u,
      `outside-c6-gate ${what}`,
    );
    // And the other way round: nothing new looks at what stands on a form.
    assert.match(
      refused(withField(name), ...gate),
      /is looked at by an action, an approval or a rule/u,
      `outside-c6-gate-after ${what}`,
    );
  }
  // An answer that each line must have, before the record goes on.
  assert.match(
    refused(
      asks({
        kind: 'linesIn',
        lines: link('zibbet_lines_parent'),
        field: field('zibbet_lines_way'),
        answers: ['Hired'],
      }),
      askZibbet(),
    ),
    /offers no such thing on its lines/u,
    'outside-c6-gate on a line',
  );
  // The yes that puts a record on a page for everyone.
  assert.match(
    refused({
      kind: 'declareOutsideForm',
      entity: entity('gadget'),
      fields: [field('gadget_name'), field('gadget_on_the_site')],
    }),
    /“On the site” is looked at by/u,
    'outside-c6-shows-itself',
  );
  // And a view that shows a record from its first stage on.
  assert.match(
    refused(
      {
        kind: 'declareOutsideView',
        entity: entity('plonk'),
        audience: 'everyone',
        title: 'Our plonks',
        fields: [field('plonk_name')],
        stages: ['northstar.app:state.custom_plonk_asked'],
      },
      {
        kind: 'declareOutsideForm',
        entity: entity('plonk'),
        fields: [field('plonk_name')],
      },
    ),
    /would stand there unread/u,
    'outside-c6-unread',
  );
});

test('what the named action asks is the exception, unless something else looks at it as well', () => {
  const step = askZibbet({ step: STEP });
  const design = made(
    asks(filled('note')),
    asks({ kind: 'filesGiven', field: PHOTO }),
    asks({ kind: 'hasLine', lines: link('zibbet_lines_parent') }),
    asks({
      kind: 'wordsAgreed',
      title: 'House rule',
      text: 'It comes back clean.',
      locale: 'en-CA',
    }),
    step,
  );
  const [form] = bindOutsideForms(design);
  assert.deepEqual(
    form!.fields.map(({ label, box, must }) => [label, box, must ?? false]),
    [
      ['Name', 'text', true],
      ['Phone', 'text', false],
      ['Begins', 'date', false],
      ['Ends', 'date', false],
      ['Note', 'text', true],
      ['Photo', 'file', true],
    ],
  );
  assert.equal(form!.lines!.must, true);
  assert.deepEqual(form!.words, [
    {
      id: form!.words[0]!.id,
      title: 'House rule',
      text: 'It comes back clean.',
    },
  ]);
  assert.deepEqual(form!.step, { label: 'Take it on', looks: [] });
  // Named by hand it may stand too; without the action it may not.
  const named = {
    fields: ['name', 'begins', 'ends', 'note'].map((one) =>
      field(`zibbet_${one}`),
    ),
  };
  made(asks(filled('note')), askZibbet({ ...named, step: STEP }));
  assert.match(
    refused(asks(filled('note')), askZibbet(named)),
    /or name the action that asks for it/u,
  );
  // Another action asks for it as well: the company's to answer.
  const both = [
    EDITED_LATER,
    asks(filled('note')),
    asks(filled('note'), undefined, 'Finish'),
  ];
  assert.match(
    refused(...both, askZibbet({ ...named, step: STEP })),
    /“Note” is looked at by/u,
    'outside-c6-also-another',
  );
  const left = made(...both, step);
  assert.ok(!LABELS(left).includes('Note'));
  assert.deepEqual(bindOutsideForms(left)[0]!.step!.looks, [
    'something is filled in (“Note”)',
  ]);
  // A certain answer is never theirs, also not where this very action wants it.
  const certain = asks({
    kind: 'whenThen',
    then: { kind: 'yes', field: field('zibbet_looked_at') },
  });
  assert.match(
    refused(
      certain,
      askZibbet({
        fields: ['name', 'begins', 'ends', 'looked_at'].map((one) =>
          field(`zibbet_${one}`),
        ),
        step: STEP,
      }),
    ),
    /“Looked at” is looked at by/u,
    'outside-c6-certain-answer',
  );
  // An amount the action asks for is no stranger’s to say either.
  assert.deepEqual(
    bindOutsideForms(
      made(asks({ kind: 'numberGiven', field: field('zibbet_fee') }), step),
    )[0]!.step!.looks,
    ['something is filled in (“Fee”)'],
  );
});

test('whether something is asked never goes by a cost', () => {
  const some = made(asks(filled('note'), isLarge), askZibbet({ step: STEP }));
  const [ask] = outsideAsks(some, formOf(some, TITLE)).filter(
    ({ about }) => about === field('zibbet_note'),
  );
  assert.deepEqual(ask!.only!.by, [field('zibbet_grade')]);
  assert.equal(
    bindOutsideForms(some)[0]!.fields.find(({ label }) => label === 'Note')!
      .must,
    undefined,
  );
  // The same rule by an amount, which then tells what an item costs.
  const dear = made(
    asks(filled('note'), above('100')),
    askZibbet({ step: STEP }),
  );
  assert.equal(outsideFormProblem(dear), null);
  const costly = {
    ...dear,
    fields: (dear.fields as Json[]).map((one) =>
      one.fieldId === field('zibbet_fee')
        ? { ...one, tellsFieldId: COST }
        : one,
    ),
  };
  assert.match(
    outsideFormProblem(costly)?.rule ?? 'it was accepted',
    /asks something only of some records, by “Fee”, which tells what an item costs/u,
    'outside-c6-when-over-a-cost',
  );
});

test('what was said outside decides nothing', () => {
  const said = {
    saidIn: field('zibbet_told'),
    saidAt: field('zibbet_told_at'),
  };
  made(askZibbet(said));
  assert.match(
    refused(
      {
        kind: 'requireApproval',
        entity: entity('zibbet'),
        action: 'Finish',
        steps: [{ above: '100.00', approver: { kind: 'owner' } }],
        amount: { fieldId: field('zibbet_told') },
      },
      askZibbet(said),
    ),
    /goes by “Told”\. What was said outside decides nothing/u,
    'outside-c6-approval-by-what-was-said',
  );
  assert.match(
    refused(askZibbet({ saidIn: field('zibbet_told') })),
    /or neither/u,
  );
});

test('a form that could never be sent is refused', () => {
  assert.match(
    refused(
      askZibbet({
        fields: [field('zibbet_begins'), field('zibbet_ends')],
        must: [],
      }),
    ),
    /every Zibbet needs “Name”, and the form does not ask it/u,
  );
  assert.match(refused(askZibbet({ dateUntil: undefined })), /or neither/u);
  assert.match(
    refused(askZibbet({ dateUntil: field('zibbet_begins') })),
    /two dates that stand on the form/u,
  );
  assert.match(
    refused(askZibbet({ step: act('zibbet_action_finish') })),
    /an action that a new record can take, from its first stage/u,
  );
  assert.match(refused(askZibbet(), askZibbet()), /There is a form/u);
  // What it shows cannot be taken away under it.
  assert.match(
    refused(askZibbet(), (now: Json) => ({
      kind: 'declareOutsideView',
      entity: entity('gadget'),
      audience: 'everyone',
      view: viewIdOf(now, 'Our gadgets'),
      fields: [],
    })),
    /a line is chosen from a view of “Show outside” for everyone/u,
  );
});

test('a form stands on pages for everyone alone, whole or by its parts', () => {
  const page = pageOfForm(TITLE, ['form', 'dates', 'basket']);
  const design = made(askZibbet(), page);
  const offered = (audience: string, of: Json) =>
    customization
      .customizationTargets(
        normalizeApplicationPackage(structuredClone(of) as never) as never,
      )
      .outsidePageOffers!.find((one) => one.audience === audience)!
      .parts.map(({ label }) => label);
  assert.deepEqual(
    offered('everyone', design).filter((one) => one.includes(TITLE)),
    [
      `The form “${TITLE}”`,
      `The dates of “${TITLE}”`,
      `What was kept for “${TITLE}”`,
      `Button to the page “Page of ${TITLE}”`,
    ],
  );
  assert.ok(
    !offered('customer', design).some((one) => one.startsWith('The form')),
  );
  assert.match(
    refused(askZibbet(), page, (now: Json) => ({
      kind: 'declareOutsideForm',
      entity: entity('zibbet'),
      form: formOf(now, TITLE).formId,
      fields: [],
    })),
    /shows a form that would not be there\. Take it off the page first/u,
  );
});

test('a form says nothing of a record, so a role may still be kept from its fields', () => {
  const role = (now: Json) => ({
    kind: 'saveStaffRole',
    role: {
      roleKey: 'tinker',
      label: 'Tinker',
      applicationPermissions: (now.permissions as { permissionId: string }[])
        .map(({ permissionId }) => permissionId)
        .filter((id) => id.includes(':permission.custom_')),
    },
  });
  made(askZibbet(), role, {
    kind: 'declareRoleReads',
    roleKey: 'tinker',
    entity: entity('zibbet'),
    hiddenFields: [field('zibbet_phone'), field('zibbet_heads')],
  });
});

test('the approver reads the form whole', () => {
  const plain = made();
  const said = outsideFormSentences(
    plain,
    made(
      asks(filled('note'), isLarge),
      asks({ kind: 'linkedActive', link: link('zibbet_permit') }),
      askZibbet({
        step: STEP,
        saidIn: field('zibbet_told'),
        saidAt: field('zibbet_told_at'),
      }),
    ),
  );
  assert.equal(
    said[0],
    `“${TITLE}” lets people nobody knows send one new Zibbet, in the stage “Asked”. Above it stands “Say what you want, and when.”. They fill in: Name, which must be there, Phone, Begins, Ends, Note, asked only of some: Grade is Large. Of its lines, “Zibbet lines”, at least one: chosen from “Our gadgets”, how many (How many), Way (Hired, Sold). It asks what “Take it on” asks, and does not do it: a person of the company does. Of one thing it asks they read only “The company looks at this.”: a linked record is still there. Whether something is asked goes by “Grade”, which is not shown outside, so they can guess at it. The price they were told is written into “Told”, by nobody’s hand. What was sent is meant to be kept 90 days when nothing comes of it. Then they read “We have it. We call you.”.`,
  );
  assert.match(said[1]!, /Nothing can be sent by it/u);
  assert.deepEqual(outsideFormSentences(plain, plain), []);
});

test('an owner signs the form whole, with what the action it names asks', () => {
  const base = [asks(filled('note')), askZibbet({ step: STEP })];
  const items = (design: Json) => outsideNoteOf(design, new Map()).everyone;
  const page = pageOfForm(TITLE);
  const before = items(made(...base, page));
  const key = Object.keys(before).find((one) => one.startsWith('form '))!;
  assert.deepEqual(
    Object.entries(before).map(([, { kind, label }]) => [kind, label]),
    [
      ['page', `Page of ${TITLE}`],
      ['asks', `the form “${TITLE}”`],
      ['form', TITLE],
    ],
  );
  assert.deepEqual(before[key]!.needs, [
    [
      'northstar.app:permission.custom_zibbet_create',
      'northstar.app:entity.custom_zibbet',
    ],
    [
      'northstar.app:permission.custom_zibbet_lines_create',
      'northstar.app:entity.custom_zibbet_lines',
    ],
  ]);
  assert.match(before[key]!.says!, /They fill in: Name/u);
  // A form on no page is signed by nobody, for nobody sees it.
  assert.deepEqual(Object.keys(items(made(...base))), []);
  const differs = (design: Json) => {
    const now = items(design);
    return Object.keys({ ...before, ...now }).filter(
      (one) => before[one]?.digest !== now[one]?.digest,
    );
  };
  const change = (more: Json) => (now: Json) => ({
    ...askZibbet({ step: STEP, ...more })(now),
    form: formOf(now, TITLE).formId,
  });
  for (const [what, ...changes] of [
    ['how long it is kept', change({ days: '91' })],
    ['a word under it', change({ after: 'Thank you.' })],
    [
      'a field more',
      change({
        fields: ['name', 'phone', 'begins', 'ends', 'heads'].map((one) =>
          field(`zibbet_${one}`),
        ),
      }),
    ],
    [
      'a field that must be there',
      change({
        must: [
          field('zibbet_name'),
          field('zibbet_phone'),
          link('zibbet_lines_parent'),
        ],
      }),
    ],
    ['a line of its lines', change({ lines: [] })],
    // The step it names, by things the form itself does not say.
    [
      'the step asks one thing more',
      asks({ kind: 'linkedActive', link: link('zibbet_permit') }),
    ],
    [
      'the step asks a file as well',
      asks({ kind: 'filesGiven', field: PHOTO }),
    ],
    [
      'a choice has one answer more',
      {
        kind: 'addChoice',
        enumField: field('zibbet_lines_way'),
        option: 'Lent',
      },
    ],
  ] as const)
    assert.deepEqual(
      differs(made(...base, page, ...changes)),
      [key],
      `outside-c6-signed ${what}`,
    );
  // Nor by anything the owner reads there: only what the action asks differs.
  const waitsFor = (stage: string) =>
    items(
      made(
        asks({
          kind: 'linkedHereIn',
          link: link('plonk_zibbet'),
          states: [stage],
        }),
        askZibbet({ step: STEP }),
        page,
      ),
    )[key]!;
  const [asked, agreed] = [waitsFor('Asked'), waitsFor('Agreed')];
  assert.equal(asked.says, agreed.says);
  assert.notEqual(asked.digest, agreed.digest, 'outside-c6-step');
  // What another action asks of a field that is not on it changes nothing here.
  assert.deepEqual(
    differs(
      made(
        ...base,
        page,
        EDITED_LATER,
        asks(filled('reason'), undefined, 'Finish'),
      ),
    ),
    [],
  );
});

test('a page says the same whether a need of the company is met or not', () => {
  const design = made(
    asks(filled('note')),
    asks({ kind: 'linkedActive', link: link('zibbet_permit') }),
    askZibbet({ step: STEP }),
  );
  const [form] = bindOutsideForms(design);
  const all = outsideAsks(design, formOf(design, TITLE));
  const draw = (
    needs: readonly {
      key: string;
      asked: AskedOfThis;
      state: 'met' | 'missing' | 'looked' | 'unread';
    }[],
  ) =>
    outsideDocument(
      { title: TITLE },
      'Zibbets of the North',
      [{ kind: 'form', form: form!, ...outsideFormStands(all, needs) }],
      { note: 'Preview.', choices: [], back: '/' },
    );
  const note = (state: 'met' | 'missing') =>
    ({ key: '0', asked: 'yes', state }) as const;
  const permit = (state: 'met' | 'missing' | 'looked' | 'unread') =>
    ({ key: '1', asked: 'yes', state }) as const;
  const met = draw([note('met'), permit('met')]);
  assert.ok(met.includes(COMPANY_LOOKS), 'outside-c6-met-or-not');
  for (const state of ['missing', 'looked', 'unread'] as const)
    assert.equal(
      draw([note('met'), permit(state)]),
      met,
      'outside-c6-met-or-not',
    );
  assert.ok(!met.includes('Permit') && !met.includes('linked'));
  const open = draw([note('missing'), permit('met')]);
  assert.match(open, /aria-invalid="true"[\s\S]*This is still needed\./u);
  assert.match(
    draw([{ ...note('met'), state: 'unread' }]),
    /cannot tell just now whether everything is there/u,
  );
});

test('what the reader cannot tell, or says nothing of, is never taken for all well', () => {
  const grade = (option: string) => ({
    kind: 'choice',
    field: field('zibbet_grade'),
    options: [`northstar.app:option.custom_zibbet_grade_${option}`],
  });
  const reason = {
    kind: 'field',
    field: field('zibbet_reason'),
    is: 'filled',
  };
  const design = made(
    asks(filled('note')),
    asks({ kind: 'whenThen', when: grade('small'), then: reason }),
    asks({ kind: 'whenThen', when: grade('large'), then: reason }),
    askZibbet({ step: STEP }),
  );
  const all = outsideAsks(design, formOf(design, TITLE));
  const [note, ...rules] = all;
  assert.deepEqual([note!.key, rules.length], ['0', 2]);
  type Said = Parameters<typeof outsideStanding>[1][number];
  const stands = (...needs: readonly Said[]) => {
    const { missing, unsure } = outsideStanding(all, needs);
    return [missing.map(({ about }) => about), unsure];
  };
  const yes = (key: string, state: Said['state'] = 'met'): Said => ({
    key,
    asked: 'yes',
    state,
  });
  const [small, large] = rules.map(({ key }) => key) as [string, string];
  assert.deepEqual(stands(yes('0'), yes(small), yes(large)), [[], false]);
  // Two rules about one field: the second is looked at as well.
  assert.deepEqual(
    stands(yes('0'), yes(small), yes(large, 'missing')),
    [[field('zibbet_reason')], false],
    'outside-c6-second-rule',
  );
  assert.deepEqual(
    [
      stands(yes(small), yes(large)),
      stands(yes('0', 'looked'), yes(small), yes(large)),
      stands({ ...yes('0'), asked: 'unknown' }, yes(small), yes(large)),
    ],
    [
      [[], true],
      [[], true],
      [[], true],
    ],
    'outside-c6-silence',
  );
  // One asked only of some is left out where it is plainly not asked.
  assert.deepEqual(stands(yes('0'), yes(small)), [[], false]);
  assert.match(
    bindOutsideForms(design)[0]!.fields.find(({ label }) => label === 'Reason')!
      .only!,
    /; or |says of which/u,
  );
});

test('an owner signs what a “when” goes by, and reads who says it', () => {
  const total = (label: string, by: string) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity('zibbet'),
    value: {
      kind: 'total',
      label,
      relationId: link('zibbet_lines_parent'),
      operator: 'sum',
      aggregandFieldId: field(by),
    },
  });
  const design = made(
    total('Worth of it', 'zibbet_lines_price'),
    asks(filled('note'), above('100', own('zibbet_worth_of_it'))),
    askZibbet({ step: STEP, many: undefined }),
    pageOfForm(TITLE),
  );
  const digest = (of: Json) =>
    Object.values(outsideNoteOf(of, new Map()).everyone).find(
      ({ kind }) => kind === 'form',
    )!.digest;
  const other = structuredClone(design);
  const sums = (other.rollups as Json[]).find(
    ({ fieldId }) => fieldId === field('zibbet_worth_of_it'),
  )!;
  sums.operator = 'count';
  assert.notEqual(digest(other), digest(design), 'outside-c6-when-is-signed');
  // Both a “when” of the rule and “asked only when” count, against a cost too.
  const both = made(
    asks(
      {
        kind: 'whenThen',
        when: { kind: 'field', field: field('zibbet_fee'), is: 'filled' },
        then: { kind: 'field', field: field('zibbet_reason'), is: 'filled' },
      },
      isLarge,
    ),
    askZibbet({ step: STEP }),
  );
  assert.deepEqual(outsideAsks(both, formOf(both, TITLE))[0]!.only!.by, [
    field('zibbet_fee'),
    field('zibbet_grade'),
  ]);
  // Their own answer may say whether they are asked; the owner reads that.
  const theirs = (action: string) => [
    EDITED_LATER,
    asks(filled('note')),
    asks(
      {
        kind: 'whenThen',
        when: { kind: 'field', field: field('zibbet_note'), is: 'filled' },
        then: { kind: 'field', field: field('zibbet_reason'), is: 'filled' },
      },
      undefined,
      action,
    ),
    askZibbet({ step: STEP }),
  ];
  const says = made(...theirs('Take it on'));
  assert.match(
    outsideFormSentences(made(), says)[0]!,
    /They say themselves whether something is asked of them, by “Note”/u,
  );
  // Where another action goes by it, it is the company's again.
  assert.ok(!LABELS(made(...theirs('Finish'))).includes('Note'));
});

test('whoever opens a place for files may attach one themselves', () => {
  const rights = (more: Json) => {
    const design = made(askZibbet(more), pageOfForm(TITLE));
    return Object.values(outsideNoteOf(design, new Map()).everyone)
      .find(({ kind }) => kind === 'form')!
      .needs!.map(([right]) => right);
  };
  assert.equal(rights({}).length, 2);
  assert.deepEqual(
    rights({
      fields: [
        field('zibbet_name'),
        field('zibbet_begins'),
        field('zibbet_ends'),
        PHOTO,
      ],
    }).slice(2),
    [
      'northstar.documents:permission.upload',
      'northstar.app:permission.document_attach_custom_zibbet',
    ],
    'outside-c6-files',
  );
});

test('the yes that shows a record is no value the design fills in', () => {
  const design = structuredClone(
    made({
      kind: 'declareOutsideForm',
      entity: entity('gadget'),
      fields: [field('gadget_name')],
    }),
  );
  assert.equal(outsideFormProblem(design), null);
  (design.fields as Json[]).find(
    ({ fieldId }) => fieldId === field('gadget_on_the_site'),
  )!.defaultValue = { kind: 'booleanValue', schemaVersion: 'v6', value: true };
  assert.match(
    outsideFormProblem(design)?.rule ?? 'it was accepted',
    /may fill that in by itself/u,
    'outside-c6-yes-by-itself',
  );
});

test('the preview draws every kind of box, sends nothing, and tells staff what the company answers', () => {
  const design = made(
    asks({ kind: 'linkedActive', link: link('zibbet_permit') }),
    withField('heads', 'grade', 'looked_at', 'photo', 'told_at'),
    (now: Json) => ({
      ...withField('heads', 'grade', 'looked_at', 'photo', 'told_at')(now),
      form: formOf(now, TITLE).formId,
      title: '<b>Ask</b>',
      step: STEP,
    }),
  );
  const [form] = bindOutsideForms(design);
  const html = outsideDocument(
    { title: 'Page' },
    'Zibbets',
    (['form', 'dates', 'basket'] as const).map((kind) =>
      outsideFormPreview(form!, kind),
    ),
    { note: 'Preview.', choices: [], back: '/' },
  );
  assert.ok(!html.includes('<b>Ask</b>') && html.includes('&lt;b&gt;Ask'));
  for (const one of [
    'type="text"',
    'type="number"',
    'type="date"',
    'type="datetime-local"',
    'type="file"',
    '<option>Small</option>',
    '<option>Yes</option>',
  ])
    assert.ok(html.includes(one), one);
  assert.ok(!/<form|<script|formaction/u.test(html), 'it could send');
  assert.match(html, /<button type="button" disabled>Send<\/button>/u);
  assert.match(
    html,
    /For staff only: Nothing can be sent from here\. “The company looks at this\.” stands for what “Take it on” asks and only your company answers: a linked record is still there/u,
  );
  // Every box has a name of its own on the page.
  const ids = [...html.matchAll(/ id="([^"]+)"/gu)].map(([, id]) => id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!/northstar\.app:/u.test(html), 'an ID stands on the page');
});

test('the form in Customize starts from what stands, and proposes what the assistant does', async () => {
  const design = made(asks(filled('note')), askZibbet({ step: STEP }));
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(structuredClone(design) as never) as never,
  );
  const offers = customization.changeKindOffers(
    outsideFormKind,
    targets,
  ) as readonly OutsideFormOffer[];
  const at = offers.findIndex((one) => one.now?.title === TITLE);
  const html = renderChangeKindForm(outsideFormKind, targets as never, at);
  assert.match(html, /Not listed: amounts, numbers with decimals/u);
  assert.ok(!html.includes('>Fee<') || html.includes('Keep the price'));
  const wanted = {
    ...askZibbet({ step: STEP, days: '30' })(design),
    form: offers[at]!.now!.form,
  } as Json;
  const input = customization.changeKindFormInput(outsideFormKind, offers[at], {
    title: String(wanted.title),
    intro: String(wanted.intro),
    step: STEP,
    ...Object.fromEntries(
      (wanted.fields as string[]).map((id, n) => [
        `fields:${String(n + 1)}`,
        id,
      ]),
    ),
    ...Object.fromEntries(
      (wanted.lines as string[]).map((id, n) => [`lines:${String(n + 1)}`, id]),
    ),
    [`from:${(wanted.from as string[])[0]!}`]: 'yes',
    ...Object.fromEntries(
      (wanted.must as string[]).map((id) => [`must:${id}`, 'yes']),
    ),
    many: String(wanted.many),
    dateFrom: String(wanted.dateFrom),
    dateUntil: String(wanted.dateUntil),
    days: '30',
    after: String(wanted.after),
  });
  assert.deepEqual(input, wanted);
  const [built] = customization.changeKindMembers(
    outsideFormKind,
    input,
    targets,
  );
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareOutsideForm'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let asked = 0;
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'outside-form',
      next: () => {
        const answer = answers[asked++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'Keep what people ask for thirty days',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});
