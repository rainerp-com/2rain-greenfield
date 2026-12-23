// postgres-suite: postgres-296 (estimate 170 s)
/**
 * GREEN-TAG-1 (review round 3) with UNIT-EXCHANGE-1: the unit that comes back
 * in an exchange gets its check in the same transaction, about that unit and
 * not the one the record signed for; and a record's own action after an
 * exchange opens its check about the unit it has now, which takes it over. The
 * same with a role that moves stock and with one that does not.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  askedByBlock,
  bookingRuleTargets,
  draftResourceStatusChange,
} from '../../packages/customization/src/booking-rules.js';
import { NS } from '../agent/agent-world.js';
import { booked, holds } from '../helpers/booking-edges-exchange.js';
import {
  BOOKS,
  changes,
  HIRES,
  loaders,
  STOPPED,
  type Hire,
} from '../helpers/booking-edges-hires.js';
import {
  edgesRelease,
  edgesWorld,
  op,
} from '../helpers/booking-edges-world.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';
import { opening } from '../helpers/returned-unit-setup.js';
import { composeThreeInOne, TYPES } from '../helpers/three-in-one-setup.js';

const entity = (type: string) => `${NS}:entity.${type}`;
const CHECKS = {
  custom_hires: 'custom_hire_checks',
  custom_loans: 'custom_loan_checks',
} as const;
const LABELS = {
  custom_hires: 'Hire checks',
  custom_loans: 'Loan checks',
} as const;

/** The hires of the exchange tests, whose owner lets a check be opened. */
function withChecks(): CustomizationPatch[] {
  const { base, changes: own } = composeThreeInOne();
  const more = changes();
  const now = () => {
    const applied = applyCustomizationPatches(base, [
      ...own.map((change) => change.patch),
      ...more,
    ]);
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored as never;
  };
  const add = (...patches: unknown[]) =>
    more.push(...(patches as CustomizationPatch[]));
  // The stages in which a loader cannot be booked; the hire passes it on.
  const offers = bookingRuleTargets(now());
  const block = offers.blocks.find(
    (one) => one.resourceEntity === entity(TYPES.unit),
  )!;
  const stops = {
    fieldId: block.current!.predicate!.fieldId,
    values: ['in_repair', ...STOPPED].map(
      (stage) => `${NS}:state.${TYPES.unit}_${stage}`,
    ) as [string, ...string[]],
  };
  add({
    kind: 'changeSet',
    patches: draftResourceStatusChange(
      offers,
      entity(TYPES.unit),
      stops,
      askedByBlock(block, stops).map(({ entity: of, action, link }) => ({
        entity: of,
        action,
        link,
        keeps: false,
      })),
    ),
  });
  for (const type of HIRES) {
    const check = CHECKS[type];
    const link = (label: string, target: string) => ({
      kind: 'addLink',
      entity: entity(check),
      label,
      target: entity(target),
      required: false,
    });
    add(
      {
        kind: 'addRecordType',
        label: LABELS[type],
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      link('Hire', type),
      link('Loader', BOOKS[type]),
      {
        kind: 'declareLifecycle',
        entity: entity(check),
        initial: 'New',
        states: ['New', 'Checking', 'Done', 'Written off'].map((label) => ({
          label,
          role: 'inProgress',
        })),
        transitions: [
          { label: 'Begin check', from: 'New', to: 'Checking' },
          { label: 'Pass', from: 'Checking', to: 'Done' },
          { label: 'Write off', from: 'New', to: 'Written off' },
        ],
      },
      ...(
        [
          // From one stage that stops bookings into another: it keeps it.
          ['Begin check', 'take_to_check', true],
          ['Pass', 'checked', undefined],
        ] as const
      ).map(([action, move, keeps]) => ({
        kind: 'addLinkedStep',
        entity: entity(check),
        action,
        link: `${NS}:relation.${check}_loader`,
        operation: op(`${BOOKS[type]}_action_${move}`),
        ...(keeps && { keeps }),
      })),
    );
    for (const step of [
      opening({
        from: type,
        action: /^Exchange/u,
        opens: check,
        copies: { Name: 'Name' },
        moves: ['Begin check'],
      }),
      opening({
        from: type,
        action: 'End',
        opens: check,
        copies: { Name: 'Name', Loader: 'Loader' },
      }),
    ])
      add(step.draft(now()));
  }
  return more;
}

let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () =>
  (opened ??= edgesWorld('returned-unit-exchange', edgesRelease(withChecks())));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
type Edges = Awaited<ReturnType<typeof edgesWorld>>;
const stocked = (type: Hire) => type === HIRES[0];
const said = (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => (error as Error).message,
  );
const checksOf = async (w: Edges, type: Hire, name: string) =>
  (await w.world.list(`${NS}:query.${CHECKS[type]}_list`)).filter(
    (row) => row.values[`${NS}:field.${CHECKS[type]}_name`] === name,
  );

for (const type of HIRES)
  test(`the unit that comes back in an exchange gets its check, and the record ends with a check of the one it has (${stocked(type) ? 'stock moves too' : 'no stock'})`, async () => {
    const w = await shared();
    const code = stocked(type) ? 'R' : 'Q';
    const UNIT = BOOKS[type];
    const CHECK = CHECKS[type];
    const [first, second, third] = (await loaders(w, type, code, 3)) as [
      string,
      string,
      string,
    ];
    const hire = await booked(w, type, `Hire ${code}`, third, stocked(type));
    // Before the hand-over nothing comes back, so nothing is checked.
    assert.equal(
      await hire.exchangeTwice(first),
      null,
      'a check was opened for a unit that was never out',
    );
    assert.equal((await checksOf(w, type, `Hire ${code}`)).length, 0);
    await hire.handOver();
    await hire.act('start');
    assert.equal(await w.state(UNIT, first), 'out');

    const check = await onPoolOfOne('an exchange that opens a check', () =>
      hire.exchangeTwice(second),
    );
    assert.ok(check, 'the unit came back without a check');
    assert.equal((await checksOf(w, type, `Hire ${code}`)).length, 1);
    assert.equal(await w.state(CHECK, check), 'checking');
    assert.deepEqual(
      [await w.state(UNIT, first), await w.state(UNIT, second)],
      ['awaiting_check', 'out'],
    );
    const now = async (unit: string) =>
      (await holds(w, unit)).filter((r) => !r.until).map((r) => r.holder);
    assert.deepEqual(
      [await now(first), await now(second)],
      [[check], [hire.id]],
    );
    assert.match(
      (await said(w.move(UNIT, first, 'checked'))) ?? 'free',
      new RegExp(`${LABELS[type]} Hire ${code} still holds it`, 'u'),
    );
    const press = async (of: string, record: string, action: string) =>
      w.confirm(of, action, await w.review(of, record, action));
    await press(CHECK, check, 'pass');
    assert.equal(await w.state(UNIT, first), 'available');

    // The hire still names the unit it signed for; it ends with the other.
    const kind = stocked(type) ? 'Fleet units' : 'Trailers';
    assert.deepEqual(await w.warnings(type, hire.id, 'end'), [
      `The ${LABELS[type]} record it opens then has ${kind} Loader ${code}2, and this record no longer has it.`,
    ]);
    const reviewed = await w.review(type, hire.id, 'end');
    const last = (await w.confirm(type, 'end', reviewed)).opened!.recordId;
    assert.equal(await w.state(UNIT, second), 'awaiting_check');
    assert.deepEqual(await now(second), [last]);
    // It counts only while the check's own link names that very unit.
    assert.match(
      (await said(w.move(UNIT, second, 'checked'))) ?? 'free',
      new RegExp(`${LABELS[type]} Hire ${code} still holds it`, 'u'),
      'the check is about the unit the record signed for',
    );
    const [was, is] = (await holds(w, second)).slice(-2);
    assert.deepEqual([was!.holder, is!.source], [hire.id, 'opened']);
    assert.equal(was!.until, is!.from, 'the unit was nobody’s for a moment');
    // Written off without a step of its own: the unit is brought back by hand.
    await w.move(CHECK, last, 'write_off');
    assert.deepEqual(await now(second), []);
    assert.equal(await said(w.move(UNIT, second, 'checked')), null);
    assert.equal(await w.state(UNIT, second), 'available');
  });
