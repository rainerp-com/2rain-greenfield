/**
 * BUTTON-ACTS-1: the buttons an engine brings are written into its change while
 * it is drafted, and only copied when the change is applied again. Every draft,
 * publish and upgrade applies all recorded changes again and compares, so a
 * better word, one question more or an entry that goes must leave every design
 * that is there byte for byte as it is, and stop nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import {
  MOST_IN_A_PLACE,
  allPopupOptions,
  type PopupOption,
  type PopupRevision,
} from '../../packages/canonical-model/src/popup-actions.js';
import {
  STEP_CATALOG,
  type StepButton,
  type StepButtonEntry,
  type StepEngineKind,
} from '../../packages/canonical-model/src/step-catalog.js';
import {
  actsWithoutButton,
  addPlainButtons,
  applyCustomizationPatches,
  engineButtonsProblem,
  parseCustomizationPatch,
  recordsAsStored,
  withEngineButtons,
  withoutEngineButtons,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import {
  replayCustomizationPatches,
  replayReferencedIds,
} from '../../packages/customization/src/upgrade-replay.js';
import { SECTION_STEPS } from '../helpers/parts-by-section-steps.js';
import {
  composeSteps,
  type ThreeInOne,
} from '../helpers/three-in-one-setup.js';
import { correctionsAuthored } from '../helpers/time-corrections-fixture.js';

type Row = Record<string, unknown>;
const N = 'northstar.app:';
const KILNS = `${N}entity.custom_kiln_firings`;
/** A made-up trade: no line of the program knows of kilns. */
const kilns = composeSteps([
  {
    name: 'kilns',
    draft: () => ({
      kind: 'addRecordType',
      label: 'Kiln firings',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    }),
  },
  {
    name: 'numbers',
    draft: () => ({
      kind: 'declareNumbering',
      entity: KILNS,
      label: 'Firing number',
      prefix: 'KF',
      start: '0101',
      earlier: 'inOrder',
    }),
  },
]);
/** Each change that turns an engine on, and the acts it brings. */
const corrections = ((): ThreeInOne => {
  const { base, authored, patches } = correctionsAuthored();
  return {
    base,
    authored,
    changes: patches.map((patch, at) => ({ name: String(at), patch })),
  };
})();
const CASES: readonly (readonly [string, ThreeInOne, StepEngineKind[]])[] = [
  ['numbers', kilns, ['giveNumbers']],
  [
    'corrections of time',
    corrections,
    ['correctTime', 'removeTime', 'markSent', 'takeBackSent'],
  ],
  [
    'parts by section',
    composeSteps(SECTION_STEPS),
    ['moveLine', 'markSent', 'takeBackSent'],
  ],
];

const apply = (base: Row, chain: readonly CustomizationPatch[]): Row => {
  const outcome = applyCustomizationPatches(base, chain);
  assert.equal(
    outcome.status,
    'applied',
    JSON.stringify(outcome).slice(0, 900),
  );
  return (outcome as { authored: Row }).authored;
};
const parsed = (change: unknown): CustomizationPatch => {
  const outcome = parseCustomizationPatch(change);
  assert.equal(outcome.status, 'parsed', JSON.stringify(outcome).slice(0, 900));
  return (outcome as { patch: CustomizationPatch }).patch;
};
const bytes = (authored: Row, base: Row) =>
  canonicalize(
    normalizeApplicationPackage({
      ...authored,
      package: base.package,
    } as never),
  );
const optionsOf = (authored: Row) =>
  allPopupOptions(authored as unknown as LayoutDefinition);
const buttonsOf = (authored: Row): PopupRevision[] =>
  (authored.surfaces as Row[]).flatMap((surface) =>
    ((surface.popupActions ?? []) as PopupRevision[]).filter(
      ({ target }) => target.kind === 'engineAction',
    ),
  );
const actOf = ({ target }: PopupRevision) =>
  target.kind === 'engineAction' ? target.action : null;
const command = (option: PopupOption, prior: PopupRevision, more: Row) => ({
  option: popupOptionId(option),
  label: 'Our own word',
  inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
  actionId: prior.actionId,
  predecessor: prior.revisionId,
  ...more,
});
/** The company's next change, about something else. */
const other = parsed({
  kind: 'addRecordType',
  label: 'Glazes',
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});

/** The catalogue of a later version: every one of these acts called something
 * else, raised, and asking for one thing more; or gone altogether. */
function later<T>(
  kinds: readonly StepEngineKind[],
  gone: boolean,
  run: () => T,
): T {
  const catalog = STEP_CATALOG as unknown as Record<string, StepButtonEntry>;
  const before = kinds.map((kind) => [kind, catalog[kind]!] as const);
  for (const [kind, entry] of before)
    if (gone) delete catalog[kind];
    else
      catalog[kind] = {
        ...entry,
        button: {
          ...(entry.button as StepButton),
          version: entry.button.version + 1,
          label: `Better: ${entry.button.label}`,
          asks: [
            ...entry.button.asks,
            {
              id: 'more',
              label: 'One thing more',
              type: 'text',
              required: true,
              starts: 'empty',
            },
          ],
        },
      };
  try {
    return run();
  } finally {
    // Back in its place, or the order of the catalogue would be another.
    const all = { ...catalog };
    for (const kind of Object.keys(all)) delete catalog[kind];
    for (const kind of ORDER)
      catalog[kind] = before.find(([one]) => one === kind)?.[1] ?? all[kind]!;
  }
}
const ORDER = Object.keys(STEP_CATALOG);

for (const [name, { base, changes, authored }, kinds] of CASES) {
  const chain = changes.map(({ patch }) => patch);

  test(`${name}: written into the change once, for whoever reads it`, () => {
    assert.deepEqual(
      [...new Set(buttonsOf(authored).map(actOf))].sort(),
      [...kinds].sort(),
    );
    const stored = chain.flatMap((change) =>
      (change.kind === 'changeSet' ? change.patches : [change]).flatMap(
        (member) =>
          member.kind !== 'addPresentationRevision' && 'buttons' in member
            ? (member.buttons ?? [])
            : [],
      ),
    );
    // Two changes bring some here: the pages list them in another order.
    const inOrder = (buttons: readonly { readonly actionId: string }[]) =>
      [...buttons].sort((a, b) => a.actionId.localeCompare(b.actionId));
    assert.deepEqual(inOrder(stored), inOrder(buttonsOf(authored)));
    // Drafted again, by whoever checks it, the same bytes; and one an author
    // sent in is not taken.
    // The last one: a document's own posting is pinned by the worker as well.
    const at = chain.findLastIndex((one) => withoutEngineButtons(one) !== one);
    const [live, next] = [apply(base, chain.slice(0, at)), apply(base, chain)];
    assert.deepEqual(withEngineButtons(chain[at]!, live, next), chain[at]);
    const forged = structuredClone(chain[at]!) as unknown as {
      buttons?: { label: { text: string } }[];
      patches?: { buttons?: { label: { text: string } }[] }[];
    };
    const [button] =
      forged.buttons ??
      forged.patches!.find(({ buttons }) => buttons)!.buttons!;
    button!.label.text = 'Pay me';
    assert.deepEqual(withEngineButtons(forged as never, live, next), chain[at]);
    // The worker's second look at a stored change: only these very buttons.
    const [parent, candidate] = [live, next].map((one) =>
      normalizeApplicationPackage({ ...one, package: base.package } as never),
    );
    const second = (stored: CustomizationPatch) =>
      recordsAsStored(stored, stored, parent, candidate as never);
    assert.equal(second(chain[at]!), true);
    assert.equal(second(forged as never), false);
    assert.equal(second(withoutEngineButtons(chain[at]!)), false);
  });

  test(`${name}: a company that has it on from before keeps its bytes, takes its next change, and adds the buttons in one press`, () => {
    // As the version before stored it: nothing about buttons.
    const before = chain.map(withoutEngineButtons);
    const there = apply(base, before);
    assert.deepEqual(buttonsOf(there), []);
    // No word of today's catalogue is in it.
    assert.equal(
      later(kinds, true, () => bytes(apply(base, before), base)),
      bytes(there, base),
    );
    assert.deepEqual(buttonsOf(apply(base, [...before, other])), []);
    const missing = actsWithoutButton(optionsOf(there));
    assert.deepEqual(
      [...new Set(missing.map(({ engine }) => engine!.kind))]
        .filter((kind) => kinds.includes(kind as StepEngineKind))
        .sort(),
      [...kinds].sort(),
    );
    // One press adds as many as fit in one change; the rest is offered again.
    const presses: CustomizationPatch[] = [];
    let added = there;
    for (
      let rest = missing;
      rest.length;
      rest = actsWithoutButton(optionsOf(added))
    ) {
      const press = parsed(addPlainButtons(rest));
      const had = buttonsOf(added).length;
      presses.push(press);
      added = apply(base, [...before, ...presses]);
      assert.equal(engineButtonsProblem(press, added), null);
      assert.ok(buttonsOf(added).length > had, 'a press added nothing');
    }
    assert.equal(buttonsOf(added).length, missing.length);
  });

  test(`${name}: turned on, renamed and taken off, then a later catalogue: the same bytes, and an upgrade goes on`, () => {
    const [prior] = buttonsOf(authored);
    const option = optionsOf(authored).find(({ existing }) =>
      existing.some(({ actionId }) => actionId === prior!.actionId),
    )!;
    const renamed = parsed(popupCommand([option], command(option, prior!, {})));
    const mine = apply(base, [...chain, renamed]);
    const own = optionsOf(mine).find(
      ({ surface, engine }) =>
        surface === option.surface && engine === option.engine,
    )!;
    const [now] = own.existing;
    assert.equal(now!.label.text, 'Our own word');
    const off = parsed(
      popupCommand([own], command(own, now!, { retire: true })),
    );
    const whole = [...chain, renamed, off];
    const then = bytes(apply(base, whole), base);
    const renamedThen = bytes(mine, base);
    for (const gone of [false, true])
      later(kinds, gone, () => {
        assert.equal(bytes(apply(base, whole), base), then);
        const played = apply(base, [...chain, renamed]);
        assert.equal(bytes(played, base), renamedThen);
        // The way to a new version of the platform.
        const upgrade = replayCustomizationPatches(base as never, whole);
        assert.equal(
          upgrade.status,
          'applied',
          JSON.stringify(upgrade).slice(0, 900),
        );
        assert.equal(
          bytes((upgrade as unknown as { authored: Row }).authored, base),
          then,
        );
        // The next change, about something else.
        assert.equal(
          buttonsOf(apply(base, [...whole, other])).length > 0,
          true,
        );
      });
  });
}

test('what an entry or a field says is asked of a new button, never of a recorded one', () => {
  const { base, changes } = corrections;
  const chain = changes.map(({ patch }) => patch);
  const authored = apply(base, chain);
  const option = optionsOf(authored).find(
    ({ engine }) => engine?.kind === 'removeTime',
  )!;
  const [prior] = option.existing;
  const reason = option.fields.find(({ type }) => type === 'text')!;
  const made = parsed(
    popupCommand([option], {
      ...command(option, prior!, {}),
      inputs: [
        { binding: reason.id, source: 'constant', value: 'x'.repeat(150) },
      ],
    }),
  );
  const then = bytes(apply(base, [...chain, made]), base);
  // A later version takes 120 characters at most.
  const catalog = STEP_CATALOG as unknown as Record<string, StepButtonEntry>;
  const entry = catalog.removeTime!;
  catalog.removeTime = {
    ...entry,
    button: {
      ...(entry.button as StepButton),
      asks: entry.button.asks.map((ask) => ({ ...ask, maximumLength: 120 })),
    } as StepButtonEntry['button'],
  };
  try {
    const after = apply(base, [...chain, made]);
    assert.equal(bytes(after, base), then);
    assert.match(
      engineButtonsProblem(made, after)!,
      /constant does not fit the field/u,
    );
  } finally {
    catalog.removeTime = entry;
  }
});

test('a place that is full takes no button and turns the engine on all the same; what is there already is not written again', () => {
  const { base, changes } = kilns;
  const [type, numbers] = changes.map(({ patch }) => patch);
  const list = buttonsOf(kilns.authored)[0]!.surface;
  // As many acts above the list as a place takes, of an engine still to come.
  const before = apply(base, [type!]);
  const full = structuredClone(before);
  const page = (full.surfaces as Row[]).find(
    ({ surfaceId }) => surfaceId === list,
  )!;
  page.popupActions = Array.from({ length: MOST_IN_A_PLACE }, (_, at) => ({
    ...buttonsOf(kilns.authored)[0]!,
    actionId: `${N}action.custom_other_${String(at)}`,
    revisionId: `00000000-0000-4000-8000-${String(at).padStart(12, '0')}`,
    target: {
      ...buttonsOf(kilns.authored)[0]!.target,
      action: `other${String(at)}`,
    },
  }));
  const plain = withoutEngineButtons(numbers!);
  const next = apply(full, [plain]);
  assert.equal(withEngineButtons(plain, full, next), plain);
  assert.equal(
    actsWithoutButton(optionsOf(next)).some(
      ({ engine }) => engine?.kind === 'giveNumbers',
    ),
    false,
  );
  // Taken off by the company: another change of the engine leaves it so.
  const [button] = buttonsOf(kilns.authored);
  const option = optionsOf(kilns.authored).find(
    ({ engine }) => engine?.kind === 'giveNumbers',
  )!;
  const off = parsed(
    popupCommand([option], command(option, button!, { retire: true })),
  );
  const without = apply(base, [type!, numbers!, off]);
  const more = parsed({
    kind: 'declareNumbering',
    entity: KILNS,
    prefix: 'KF',
    start: '0201',
    earlier: 'inOrder',
  });
  assert.equal(withEngineButtons(more, without, apply(without, [more])), more);
  // From before the buttons: the next change of the engine brings them.
  const old = apply(base, [type!, plain]);
  assert.notEqual(withEngineButtons(more, old, apply(old, [more])), more);
});

test('looked at again with another button beside the same rows, the same buttons are written', () => {
  const { base, changes } = corrections;
  const at = changes.findIndex(
    ({ patch }) => patch.kind === 'declareTimeCorrections',
  );
  const live = apply(
    base,
    changes.slice(0, at).map(({ patch }) => patch),
  );
  const first = buttonsOf(corrections.authored).find(
    (button) => actOf(button) === 'correctTime',
  );
  const page = (live.surfaces as Row[]).find(
    ({ surfaceId }) => surfaceId === first!.surface,
  )!;
  page.popupActions = [
    {
      ...first!,
      actionId: `${N}action.custom_other`,
      revisionId: '00000000-0000-4000-8000-000000000001',
      target: { ...first!.target, action: 'other' },
    },
  ];
  const plain = withoutEngineButtons(changes[at]!.patch);
  const written = withEngineButtons(plain, live, apply(live, [plain]));
  const buttons = (written as { buttons?: readonly unknown[] }).buttons;
  assert.equal(buttons?.length, 2);
  assert.deepEqual(
    withEngineButtons(written, live, apply(live, [written])),
    written,
  );
});

test('one press adds what fits in one change, and the rest is offered again', () => {
  const offered = optionsOf(kilns.authored).filter(({ engine }) => engine);
  const option = offered.find(({ engine }) => !engine!.button.anywhere);
  // INTERCO-STOCK-1: an act that can stand on any page is there to choose, and
  // no page is said to be short of it.
  const anywhere = offered.filter(({ engine }) => engine!.button.anywhere);
  assert.ok(anywhere.length > 1);
  assert.deepEqual(actsWithoutButton(anywhere), []);
  const many = Array.from({ length: 300 }, (_, at) => ({
    ...option!,
    surface: `${N}surface.custom_type_${String(at)}_list`,
    existing: [],
  }));
  const change = addPlainButtons(many) as { patches: readonly unknown[] };
  assert.ok(Buffer.byteLength(JSON.stringify(change)) < 65_536);
  assert.ok(change.patches.length > 10 && change.patches.length <= 100);
  assert.equal(actsWithoutButton(many).length, 300);
  assert.equal(addPlainButtons([]), null);
});

test('an upgrade asks nothing of what a button rests on: it is idle where that went', () => {
  const { changes } = corrections;
  for (const { patch } of changes) {
    const ids = replayReferencedIds(patch);
    const plain = replayReferencedIds(withoutEngineButtons(patch));
    assert.deepEqual([...ids], [...plain]);
  }
  const [button] = buttonsOf(kilns.authored);
  const ids = replayReferencedIds({
    ...button,
    kind: 'addPopupActionRevision',
  });
  assert.ok(ids.has(button!.surface));
  for (const operationId of (button!.target as { operationIds: string[] })
    .operationIds)
    assert.equal(ids.has(operationId), false);
});
