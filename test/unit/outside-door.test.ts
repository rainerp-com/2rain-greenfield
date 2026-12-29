/**
 * OUTSIDE-1, "the door": the items a design is signed by, and the words the
 * preview says. The record types are made up in the test.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import {
  outsideDoorWords,
  type OutsideDoorWords,
} from '../../apps/web/src/outside-door.js';
import { outsideDocument } from '../../apps/web/src/outside-page.js';
import { SURFACE_CLIENT_SCRIPT } from '../../apps/web/src/surface-client.js';
import { outsideNoteOf } from '../../packages/canonical-model/src/outside-door.js';
import { outsidePageSchemas } from '../../packages/canonical-model/src/outside-page-schema.js';
import { CanonicalIdSchema } from '../../packages/canonical-model/src/schemas.js';
import {
  OUTSIDE_DOOR_REFUSALS,
  type OutsideDoorShown,
} from '../../packages/postgres-provider/src/outside-door.js';
import {
  design,
  machines,
  NAME,
  PRICE,
  SIZE,
  type Json,
} from '../helpers/outside-door-world.js';
import { entity, field, MACHINE } from '../helpers/role-reads-fixture.js';

const note = (change?: (of: Json) => void) =>
  outsideNoteOf(design(change), new Map());
const before = note();
/** The items that are not the same any more, or gone, or new. */
const changed = (change: (of: Json) => void) => {
  const now = note(change);
  return (['everyone', 'customer'] as const)
    .flatMap((audience) =>
      [
        ...new Set([
          ...Object.keys(before[audience]),
          ...Object.keys(now[audience]),
        ]),
      ]
        .filter(
          (key) => before[audience][key]?.digest !== now[audience][key]?.digest,
        )
        .map((key) => {
          const one = now[audience][key] ?? before[audience][key]!;
          return `${one.kind} ${one.label}`;
        }),
    )
    .sort();
};
const inFields = (id: string, change: (one: Json) => void) => (of: Json) => {
  change((of.fields as Json[]).find(({ fieldId }) => fieldId === id)!);
};

test('a change makes the items different that people would read differently, and no other', () => {
  for (const [what, change, items] of [
    ['nothing', () => undefined, []],
    [
      'where staff find it on their own form',
      inFields(PRICE, (one) => {
        one.orderKey = 999;
        one.searchable = true;
      }),
      [],
    ],
    [
      'the name of a field',
      inFields(PRICE, (one) => {
        one.label = 'Price a day';
      }),
      // A total of machines that uses it would be another as well.
      ['field Price a day'],
    ],
    [
      'the currency of an amount',
      (of: Json) => {
        (of.entities as Json[]).find(
          ({ entityId }) => entityId === entity(MACHINE),
        )!.reportSource = {
          amounts: [
            {
              fieldId: PRICE,
              currency: { kind: 'fixed', currencyCode: 'USD' },
            },
          ],
        };
      },
      ['field Sell price'],
    ],
    [
      'the name of a choice',
      inFields(SIZE, (one) => {
        ((one.fieldType as Json).options as Json[])[0]!.label = 'Tiny';
      }),
      ['choice Tiny'],
    ],
    [
      'the page itself',
      (of: Json) => {
        (of.outsidePages as Json[]).find(
          ({ title }) => title === 'Our machines',
        )!.title = 'All machines';
      },
      ['page All machines'],
    ],
    [
      'the name of a view, which stands over its records too',
      (of: Json) => {
        machines(of).title = 'For rent';
      },
      ['records For rent', 'view For rent'],
    ],
    [
      'which records are shown',
      (of: Json) => {
        delete (of.outsideViews as Json[]).find(
          ({ title }) => title === 'Your jobs',
        )!.stateIds;
      },
      ['stage Done', 'view Your jobs'],
    ],
  ] as const)
    assert.deepEqual(changed(change as (of: Json) => void), items, what);
});

test('a quantity is signed with the name of its unit, never with our ID', () => {
  const inUnit = (unitLabel?: string) => (of: Json) => {
    inFields(PRICE, (one) => {
      one.fieldType = {
        kind: 'quantityFieldType',
        baseUnit: { targetId: 'test.shop:capability.unit_hour' },
      };
    })(of);
    of.logicalFields = [
      ...((of.logicalFields as Json[] | undefined) ?? []).filter(
        ({ fieldId }) => fieldId !== PRICE,
      ),
      ...(unitLabel ? [{ fieldId: PRICE, unitLabel }] : []),
    ];
  };
  const signed = (unitLabel?: string) =>
    Object.values(note(inUnit(unitLabel)).everyone).find(
      ({ fieldId }) => fieldId === PRICE,
    )!;
  assert.equal(signed('hour').unit, 'hour');
  assert.notEqual(signed('hour').digest, signed('Hour').digest);
  // No name: the reader shows no such quantity.
  assert.equal(signed().unit, undefined);
  assert.ok(!JSON.stringify(signed()).includes('unit_hour'));
});

test('a value that is worked out changes with what it is made of', () => {
  const touched = changed((of) => {
    const total = (of.rollups as Json[]).find(
      ({ label }) => label === 'Worth of jobs',
    )!;
    total.aggregateFunction = 'max';
  });
  assert.deepEqual(touched, ['field Worth of jobs']);
});

test('a field is another when what the design fills it with is another', () => {
  // Who fills it, and from where or with what: a rule it starts by, a copy, and
  // a value that stands in the design.
  const note = field(`${MACHINE}_internal_note`);
  const basis = field(`${MACHINE}_name_from`);
  const start = (more?: Json) => (of: Json) => {
    of.resolvedValues = [
      ...((of.resolvedValues as Json[] | undefined) ?? []),
      {
        schemaVersion: 'v6',
        kind: 'start',
        entityId: entity(MACHINE),
        fieldId: NAME,
        relationId: 'test.shop:relation.of',
        sourceFieldId: note,
        basisFieldId: basis,
        names: { source: 'Internal note' },
        ...more,
      },
    ];
  };
  const copy =
    (label: string, from = note) =>
    (of: Json) => {
      of.documentGenerations = [
        ...((of.documentGenerations as Json[] | undefined) ?? []),
        { label, target: { kind: 'create', header: [{ from, to: NAME }] } },
      ];
    };
  const name = (change?: (of: Json) => void) =>
    Object.values(outsideNoteOf(design(change), new Map()).everyone).find(
      ({ fieldId }) => fieldId === NAME,
    )!.digest;
  const made = (target: Json) => (of: Json) => {
    of.documentGenerations = [
      ...((of.documentGenerations as Json[] | undefined) ?? []),
      { label: 'Make', target },
    ];
  };
  const step =
    (does: Json, label = 'Take back') =>
    (of: Json) => {
      (of.stateMachines as Json[]).push({
        transitions: [{ label, linkedSteps: [does] }],
      });
    };
  const sets = (value: Json) => step({ setField: { fieldId: NAME, value } });
  const adds = (value: Json) =>
    step({ addLine: { values: { [NAME]: value } } });
  const button =
    (source: Json, label = 'Say it') =>
    (of: Json) => {
      (of.surfaces as Json[]).push({
        popupActions: [
          {
            status: 'active',
            label: { text: label },
            inputs: [{ binding: NAME, source }],
          },
        ],
      });
    };
  const words = (more: Json) =>
    made({ lines: { words: { toFieldId: NAME, ...more } } });
  const link = { relationId: 'test.shop:relation.of', nameFieldId: basis };
  const forms = [
    name(),
    name(start()),
    name(start({ sourceFieldId: PRICE })),
    name(copy('Take over')),
    name(copy('Take over', PRICE)),
    name(sets({ kind: 'fixed', value: 'Did not pay' })),
    name(sets({ kind: 'fixed', value: 'Paid' })),
    name(sets({ kind: 'today' })),
    name(button({ kind: 'constant', type: 'text', value: 'Did not pay' })),
    name(button({ kind: 'constant', type: 'text', value: 'Paid' })),
    name(adds({ kind: 'bookedField', fieldId: SIZE })),
    name(adds({ kind: 'pieceInStock' })),
    name(words({ ownFieldId: basis })),
    name(words({ link })),
    name(made({ mark: { fieldId: NAME, optionId: 'test.shop:option.back' } })),
    name(made({ mark: { fieldId: NAME, optionId: 'test.shop:option.out' } })),
  ];
  assert.equal(new Set(forms).size, forms.length);
  // The ways only the one list knows: the words on a line of a bill, which can
  // name a person, a stamp, and a text that a form starts from another field.
  for (const way of [
    made({
      kind: 'credit',
      documentEntityId: 'test.shop:entity.bill',
      lines: { describeFieldId: NAME },
    }),
    made({ kind: 'create', stampFieldIds: [NAME] }),
    (of: Json) => {
      (of.surfaces as Json[]).push({
        documentEditor: {
          lineFields: [
            { fieldId: NAME, defaultFrom: { sourceFieldId: basis } },
          ],
        },
      });
    },
  ])
    assert.notEqual(name(way), forms[0]);
  // The words beside the rule or on the button fill nothing.
  assert.equal(name(start({ names: { source: 'A note' } })), forms[1]);
  assert.equal(name(copy('Take it over')), forms[3]);
  const paid = { kind: 'constant', type: 'text', value: 'Paid' };
  assert.equal(name(button(paid, 'Say so')), forms[9]);
  assert.equal(name(button({ kind: 'userEntry' })), forms[0]);
  // A step that a company rule proposes is a step as any other.
  const proposed = name((of) => {
    const [action] = (of.stateMachines as Json[]).flatMap(
      (one) => one.transitions as Json[],
    );
    const does = {
      setField: { fieldId: NAME, value: { kind: 'fixed', value: 'Paid' } },
    };
    of.logicBlocks = [
      {
        logicBlockId: 'a-rule',
        uses: [
          {
            proposes: {
              transitionId: action!.transitionId,
              position: 1,
              steps: [{ port: 'yes', step: does }],
            },
          },
        ],
      },
    ];
  });
  assert.equal(proposed, forms[6]);
  // And no field but the one that is filled.
  assert.deepEqual(changed(copy('Take over')), ['field Name']);
  assert.deepEqual(changed(sets({ kind: 'today' })), ['field Name']);
  // Nor does a button that is moved fill it with something else.
  const [one, two] = [copy('Take over'), copy('Take over', PRICE)];
  const both = (...order: ((of: Json) => void)[]) =>
    name((of) => order.forEach((change) => change(of)));
  assert.notEqual(both(one, two), both(one));
  assert.equal(both(one, two), both(two, one));
});

test('a right that is not known and a part nobody named make no note', () => {
  const [, right] = Object.values(before.everyone)
    .find(({ kind }) => kind === 'view')!
    .needs!.map(([permission]) => permission);
  for (const gone of ['permissions', 'queries'])
    assert.throws(
      () =>
        note((of) => {
          for (const one of of[gone] as Json[])
            if (one.permissionId === right) one.permissionId = 'test.shop:gone';
            else if ((one.permission as Json | undefined)?.targetId === right)
              one.permission = { targetId: 'test.shop:gone' };
        }),
      /The right to read by “.*” is not known/u,
    );
  assert.throws(
    () =>
      note((of) => {
        (
          (of.outsidePages as Json[]).find(
            ({ title }) => title === 'Our machines',
          )!.parts as Json[]
        ).push({ kind: 'film', viewId: 'test.shop:film' });
      }),
    /No owner can sign a part of the kind “film” yet/u,
  );
  assert.throws(
    () =>
      note((of) => {
        (machines(of).parts as Json[]).push({ kind: 'film', fieldId: NAME });
      }),
    /No owner can sign a part of the kind “film” yet/u,
  );
});

test('only what a page shows is an item, with each right it rests on', () => {
  const none = note((of) => {
    of.outsidePages = [];
  });
  assert.deepEqual([none.everyone, none.customer], [{}, {}]);
  const view = Object.values(before.everyone).find(
    ({ kind }) => kind === 'view',
  )!;
  assert.deepEqual([view.type, view.only], ['Machines', 'Show on the site']);
  const rights = view.needs!.map(([right]) => right.split('.').at(-1));
  assert.ok(rights.includes(`${MACHINE}_read`), rights.join());
  assert.ok(rights.length > 1, 'an amount rests on the price lists too');
  assert.equal(
    Object.values(before.everyone).some(({ shows }) =>
      shows?.includes(field(`${MACHINE}_purchase_price`)),
    ),
    false,
  );
});

test('the stored form of a part of a page is what owners have signed', () => {
  const why =
    'The stored form of a part of an outside page is another now. Owners signed a digest of the whole part, so on every site that is open this part would go dark until an owner signs again. Leave a new key out of the stored part while it says nothing, and never give it a default; if it must change, say so to the owners first.';
  // One of each kind, and the exact text its digest is made of.
  const fixed = [
    [{ kind: 'words', text: '# Hello' }, '{"kind":"words","text":"# Hello"}'],
    // With the name of what it leads to, which people read there; no view here.
    [
      { kind: 'records', viewId: 'test.shop:view.one', as: 'cards' },
      '[{"as":"cards","kind":"records","viewId":"test.shop:view.one"},null]',
    ],
    [
      { kind: 'page', pageId: 'test.shop:page.two' },
      '[{"kind":"page","pageId":"test.shop:page.two"},"Two"]',
    ],
  ] as const;
  const { outsidePages } = outsidePageSchemas(CanonicalIdSchema);
  // As the worker reads a design: with whatever the schema adds.
  const stored = outsidePages.parse([
    {
      schemaVersion: 'v6',
      pageId: 'test.shop:page.one',
      address: 'one',
      title: 'One',
      audience: 'everyone',
      parts: fixed.map(([part]) => part),
    },
    {
      schemaVersion: 'v6',
      pageId: 'test.shop:page.two',
      address: 'two',
      title: 'Two',
      audience: 'customer',
      parts: [{ kind: 'words', text: 'Two' }],
    },
  ]);
  const signed = Object.values(
    outsideNoteOf({ outsidePages: stored }, new Map()).everyone,
  ).filter(({ kind }) => kind !== 'page');
  assert.deepEqual(
    signed.map(({ digest }) => digest),
    fixed.map(([, text]) => createHash('sha256').update(text).digest('hex')),
    why,
  );
  // A key that may be left out changes nothing yet, and is asked about here.
  const kinds = outsidePages.unwrap().element.shape.parts.element.options;
  assert.deepEqual(
    kinds.map(({ shape }) => Object.keys(shape).sort()),
    fixed.map(([part]) => Object.keys(part).sort()),
    why,
  );
});

const shown = (
  door: Partial<OutsideDoorShown['door']> = {},
): OutsideDoorShown => ({
  mayOpen: true,
  mayClose: true,
  door: {
    state: 'live',
    dark: null,
    openedAt: '2026-12-28T10:00:00Z',
    openedBy: 'Ana',
    stoppedAt: null,
    stoppedBy: null,
    stopReason: null,
    leftOut: [],
    ...door,
  },
});
const pressed = (words: OutsideDoorWords) =>
  words.buttons.map(({ press }) => press);

test('the preview says whether the pages are open, why not, and what can be pressed', () => {
  const never = outsideDoorWords({ ...shown(), door: null }, 'everyone');
  assert.match(never.said[0]!, /^Closed\. Nobody/u);
  assert.deepEqual(pressed(never), ['open']);
  const open = outsideDoorWords(shown(), 'everyone');
  assert.match(open.said[0]!, /^These pages are open: opened by Ana/u);
  assert.deepEqual(pressed(open), ['close']);
  const waits = outsideDoorWords(
    shown({ leftOut: [{ item: 'x', label: '<b>Size', why: 'waits' }] }),
    'everyone',
  );
  assert.match(waits.said[1]!, /^1 change waits for an owner’s yes/u);
  assert.deepEqual(
    waits.buttons.map(({ label }) => label),
    ['Sign as it stands now', 'Close now'],
  );
  const counted = (open: boolean) =>
    outsideDoorWords(shown(), 'everyone', undefined, {
      open,
      views: [
        { label: 'What we rent', records: 3 },
        { label: 'For sale', records: 0 },
      ],
    }).said[1];
  assert.equal(
    counted(true),
    'Records that go out now: “What we rent” 3, “For sale” 0.',
  );
  assert.match(counted(false)!, /^Records that would go out now: /u);
  const unknown = outsideDoorWords(shown(), 'everyone', undefined, 'unknown');
  assert.equal(
    unknown.said[1],
    'How many records go out is not known now. Look again in a moment.',
  );
  assert.deepEqual(pressed(unknown), ['close']);
  const elsewhere = [{ item: 'x', label: 'Your account', why: 'otherDoor' }];
  assert.match(
    outsideDoorWords(shown({ leftOut: elsewhere as never }), 'everyone')
      .said[1]!,
    /pages for customers that are not open: Your account/u,
  );
  for (const dark of ['checking', 'word', 'restored'] as const) {
    const words = outsideDoorWords(shown({ dark }), 'customer');
    assert.doesNotMatch(words.said[0]!, /are open/u);
    assert.ok(pressed(words).includes('close'), dark);
  }
  for (const reason of [
    'account',
    'seat',
    'company',
    'right',
    'archived',
  ] as const)
    // Written down, or found by the question before anything goes out.
    for (const door of [
      shown({ state: 'suspended', dark: 'closed', stopReason: reason }),
      shown({ dark: reason }),
    ])
      assert.match(
        outsideDoorWords(door, 'everyone').said[0]!,
        /^Closed.*They stay closed until an owner opens them\.$/u,
      );
  // Staff who are no owner read it and press nothing.
  assert.deepEqual(
    pressed(
      outsideDoorWords(
        { ...shown(), mayOpen: false, mayClose: false },
        'everyone',
      ),
    ),
    [],
  );
  for (const refusal of OUTSIDE_DOOR_REFUSALS)
    assert.ok(
      outsideDoorWords(shown(), 'everyone', { press: 'open', refusal }).said[0]!
        .length > 20,
      refusal,
    );
  const page = outsideDocument({ title: 'T' }, 'A company', [], {
    note: 'n',
    choices: [],
    back: '/',
    door: waits,
  });
  assert.match(page, /&lt;b&gt;Size/u);
  assert.doesNotMatch(page, /<b>Size/u);
  assert.match(page, /<form method="post"><button name="outsideDoor"/u);
});

test('where the band for staff has a button, a scanner presses none, and the page itself has no script', () => {
  const page = (door: OutsideDoorWords) =>
    outsideDocument(
      { title: 'T' },
      'A company',
      [{ kind: 'words', text: '# Hello' }],
      { note: 'n', choices: [], back: '/', door },
    );
  const pressable = page(outsideDoorWords(shown(), 'everyone'));
  const band = pressable.slice(0, pressable.indexOf('</aside>'));
  const script = `<script>${SURFACE_CLIENT_SCRIPT}</script>`;
  // The one script of our pages, as their policy names it, and once.
  assert.equal(band.split(script).length, 2);
  assert.ok(band.indexOf(script) > band.indexOf('data-outside-preview'));
  assert.doesNotMatch(pressable.replace(script, ''), /<script/u);
  // Who may press nothing has no button, and so no script.
  const reads = { ...shown(), mayOpen: false, mayClose: false };
  assert.doesNotMatch(page(outsideDoorWords(reads, 'everyone')), /<script/u);
});
