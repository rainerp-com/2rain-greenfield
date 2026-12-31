// postgres-suite: postgres-229 (estimate 408 s)
/**
 * BOOKING-EDGES-1, round 8. A rent takes a trailer out by its own action, its
 * booking exchanges it for another, and the booking is returned or cancelled
 * BEFORE the rent goes on: from the exchange until the rent's own action lets
 * go, the rent has the other one and moves that one, never the one it gave
 * back. The other one takes the stage into which the rent's own action put the
 * first, whatever became of the first since. And the exchange's page says what
 * the owner's own rules on that action say, before the yes.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';
import pg from 'pg';

import { NS } from '../agent/agent-world.js';
import * as customization from '../../packages/customization/src/index.js';
import { bookingRuleTargets } from '../../packages/customization/src/booking-rules.js';
import {
  draftSlotExchange,
  slotExchangeTargets,
} from '../../packages/customization/src/booking-slot-exchange.js';
import { answerCard } from '../helpers/approval-cards.js';
import { booked, holds, refused } from '../helpers/booking-edges-exchange.js';
import {
  edgesRelease,
  edgesWorld,
  op,
  pageOf,
} from '../helpers/booking-edges-world.js';
import { composeThreeInOne } from '../helpers/three-in-one-setup.js';
import { COMPANY } from '../agent/agent-world.js';
import { manager } from '../helpers/booking-slot-ui-world.js';
import { linkedStepSummary } from '../../apps/web/src/linked-step-review.js';
import {} from '../../apps/web/src/surface-runtime.js';

type Patch = customization.CustomizationPatch;
const entity = (type: string) => `${NS}:entity.${type}`;
const [TRAILER, RENT, PAPER] = [
  'custom_trailers',
  'custom_rents',
  'custom_papers',
] as const;
const CERTIFICATE = 'custom_certificates';
const state = (local: string) => `${NS}:state.${TRAILER}_${local}`;
const STOPPED = ['out', 'awaiting_check', 'cleaning', 'in_repair'];
/** Three links of a trailer to its papers: a rule of each kind reads one. */
const PAPERS = ['Inspection', 'Permit', 'Insurance'] as const;

function changes(): Patch[] {
  const { base, changes: own } = composeThreeInOne();
  const more: Patch[] = [];
  const add = (...patches: unknown[]) => more.push(...(patches as Patch[]));
  const now = () => {
    const applied = customization.applyCustomizationPatches(base, [
      ...own.map((change) => change.patch),
      ...more,
    ]);
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored as never;
  };
  const type = (
    label: string,
    local: string,
    stages: readonly string[],
    moves: readonly (readonly [label: string, from: string, to: string])[],
  ) =>
    add(
      {
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'declareLifecycle',
        entity: entity(local),
        initial: stages[0],
        states: stages.map((stage) => ({ label: stage, role: 'inProgress' })),
        transitions: moves.map(([action, from, to]) => ({
          label: action,
          from,
          to,
        })),
      },
    );
  type(
    'Papers',
    PAPER,
    ['Open', 'Passed'],
    [
      ['Pass', 'Open', 'Passed'],
      ['Reopen', 'Passed', 'Open'],
    ],
  );
  type(
    'Trailers',
    TRAILER,
    ['Available', 'Out', 'Awaiting check', 'Cleaning', 'In repair'],
    [
      ['Hand out', 'Available', 'Out'],
      ['Lend out', 'Available', 'Out'],
      ['Take back', 'Out', 'Available'],
      ['Take to check', 'Out', 'Awaiting check'],
      ['Checked', 'Awaiting check', 'Available'],
      ['Hold for check', 'Available', 'Awaiting check'],
      ['Take to cleaning', 'Out', 'Cleaning'],
      ['Cleaned', 'Cleaning', 'Available'],
      ['Take to repair', 'Out', 'In repair'],
      ['Send to repair', 'Available', 'In repair'],
      ['Back in service', 'In repair', 'Available'],
    ],
  );
  type(
    'Rents',
    RENT,
    ['Agreed', 'On hire', 'Checking', 'Washing', 'Signed', 'Closed', 'Vouched'],
    [
      ['Start', 'Agreed', 'On hire'],
      ['End', 'On hire', 'Checking'],
      ['Close', 'Checking', 'Closed'],
      ['Wash', 'On hire', 'Washing'],
      ['Finish', 'Washing', 'Closed'],
      ['Sign off', 'On hire', 'Signed'],
      ['Settle', 'Signed', 'Closed'],
      ['Vouch', 'On hire', 'Vouched'],
      ['File', 'Vouched', 'Closed'],
    ],
  );
  // OUTSIDE-1-A3: a certificate names the trailer it is for.
  type(
    'Certificates',
    CERTIFICATE,
    ['Open', 'Given'],
    [['Give', 'Open', 'Given']],
  );
  const link = (from: string, label: string, to: string) => ({
    kind: 'addLink',
    entity: entity(from),
    label,
    target: entity(to),
    required: false,
  });
  add(
    {
      kind: 'requireApproval',
      entity: entity(TRAILER),
      action: 'Hold for check',
    },
    ...['Sign off', 'Settle'].map((action) => ({
      kind: 'requireApproval',
      entity: entity(RENT),
      action,
    })),
    ...PAPERS.map((label) => link(TRAILER, label, PAPER)),
    link(RENT, 'Loader', TRAILER),
    link(CERTIFICATE, 'Trailer', TRAILER),
    {
      kind: 'guardMove',
      entity: entity(RENT),
      action: 'Vouch',
      requires: {
        kind: 'linkedHas',
        link: `${NS}:relation.${RENT}_loader`,
        named: `${NS}:relation.${CERTIFICATE}_trailer`,
        states: ['Given'],
      },
    },
  );
  const rule = (paper: string, more: object, otherwise?: 'warn') => ({
    kind: 'guardMove',
    entity: entity(TRAILER),
    action: 'Hand out',
    requires: {
      kind: 'linkedIn',
      link: `${NS}:relation.${TRAILER}_${paper}`,
      states: ['Passed'],
      ...more,
    },
    ...(otherwise ? { otherwise } : {}),
  });
  add(
    rule('inspection', { whenEmpty: 'allow' }, 'warn'),
    rule('permit', { whenEmpty: 'allow' }),
    // The older kind of rule: without a paper it refuses as well.
    rule('insurance', {}),
  );
  const resource = customization.draftBookableResource(
    customization.bookableResourceTargets(now()),
    {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: entity(TRAILER) },
    },
  );
  const slot = customization.draftBookingSlot(
    customization.bookableResourceTargets(now()),
    customization.bookingOwnerTargets(now()),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: entity(RENT),
        resourceEntityId: entity(TRAILER),
        role: 'loader',
        roleLabel: 'Loader',
        fulfilment: 'tracked',
        maxBackdateDays: 2,
      },
    },
    [resource],
  );
  add(resource, slot);
  add(
    customization.draftResourceBlock(bookingRuleTargets(now()), {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: entity(TRAILER),
        fieldId: `${NS}:derived_state_field.machine.${TRAILER}`,
        values: STOPPED.map(state),
      },
    }),
  );
  add(
    draftSlotExchange(slotExchangeTargets(now()), {
      action: 'allowExchange',
      slotId: (slot as { slotId: string }).slotId,
    }),
    ...(
      [
        ['Start', 'hand_out'],
        ['End', 'take_to_check', true],
        ['Close', 'checked'],
        ['Wash', 'take_to_cleaning', true],
        ['Finish', 'cleaned'],
        ['Sign off', 'take_to_check', true],
        ['Settle', 'checked'],
      ] as const
    ).map(([action, move, keeps]) => ({
      kind: 'addLinkedStep',
      entity: entity(RENT),
      action,
      link: `${NS}:relation.${RENT}_loader`,
      operation: op(`${TRAILER}_action_${move}`),
      ...(keeps ? { keeps } : {}),
    })),
    // OUTSIDE-1-A4: words before one of these is handed out.
    {
      kind: 'guardMove',
      entity: entity(TRAILER),
      action: 'Hand out',
      requires: {
        kind: 'wordsAgreed',
        title: 'Heavy load',
        text: 'Whoever hands it out has looked at its brakes.',
      },
      askedWhen: {
        kind: 'hasWords',
        schemaVersion: 'v6',
        operand: {
          kind: 'field',
          schemaVersion: 'v6',
          fieldId: `${NS}:field.${TRAILER}_name`,
          select: 'value',
        },
        words: 'heavy',
      },
    },
  );
  return more;
}

let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () =>
  (opened ??= edgesWorld(
    'booking-edges-exchange-return',
    edgesRelease(changes()),
  ));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
type Edges = Awaited<ReturnType<typeof edgesWorld>>;
const HELD = 'MODULE_RECORD_STILL_HELD';

/** A paper that is passed, or still open. */
async function paper(w: Edges, name: string, passed = true) {
  const { recordId } = await w.world.create(PAPER, { name }, {});
  if (passed) await w.move(PAPER, recordId, 'pass');
  return recordId;
}
async function trailers(
  w: Edges,
  code: string,
  papers: Readonly<Record<string, string>> = {},
  count = 2,
) {
  const insurance = await paper(w, `Insurance ${code}`);
  const units: string[] = [];
  for (let i = 1; i <= count; i += 1)
    units.push(
      (
        await w.world.create(
          TRAILER,
          { name: `Loader ${code}${String(i)}` },
          { insurance, ...(i > 1 ? papers : {}) },
        )
      ).recordId,
    );
  return units as [string, string, ...string[]];
}
/** A rent whose own Start took the first trailer out. */
async function started(w: Edges, code: string, first: string, handOver = true) {
  const rent = await booked(w, RENT, `Rent ${code}`, first);
  if (handOver) await rent.handOver();
  assert.deepEqual(await rent.act('start'), [first, 'move']);
  return rent;
}
/** The rent goes on to its end with `unit`, which is its own until then. */
async function endsWith(
  w: Edges,
  rent: Awaited<ReturnType<typeof booked>>,
  unit: string,
  why: string,
) {
  assert.deepEqual(await rent.act('end'), [unit, 'move'], why);
  assert.equal(await w.state(TRAILER, unit), 'awaiting_check');
  assert.equal(
    await refused(w.move(TRAILER, unit, 'checked')),
    HELD,
    'the loader that came back can be booked without its check',
  );
  assert.deepEqual(await rent.act('close'), [unit, 'move'], why);
  assert.equal(await w.state(TRAILER, unit), 'available');
  assert.equal((await holds(w, unit)).at(-1)!.until === null, false);
}

for (const back of [false, true])
  test(`returned before the rent ends: it ends with the loader it had last (the first ${back ? 'brought back' : 'still out'})`, async () => {
    const w = await shared();
    const code = back ? 'B' : 'A';
    const [first, second] = await trailers(w, code);
    const rent = await started(w, code, first);
    await rent.exchange(second);
    if (back) await w.move(TRAILER, first, 'take_back');
    await rent.giveBack();
    // The booking is over; the rent has not said so yet.
    assert.equal(
      await refused(w.move(TRAILER, second, 'take_back')),
      HELD,
      'the Return let go of the loader before the rent did',
    );
    await endsWith(w, rent, second, 'the rent took the loader it gave back');
    assert.equal(
      await w.state(TRAILER, first),
      back ? 'available' : 'out',
      'the rent moved the loader it gave back',
    );
  });

test('a booking cancelled after an exchange: the rent goes on with the other one until its own action lets go', async () => {
  const w = await shared();
  const [first, second] = await trailers(w, 'C');
  const rent = await started(w, 'C', first, false);
  await rent.exchange(second);
  assert.equal(await w.state(TRAILER, second), 'out');
  await rent.cancel();
  assert.equal(
    await refused(w.move(TRAILER, second, 'take_back')),
    HELD,
    'the cancelled booking let go of the loader before the rent did',
  );
  await w.move(TRAILER, first, 'take_back');
  await endsWith(w, rent, second, 'the rent took the loader it gave back');
  assert.equal(await w.state(TRAILER, first), 'available');
});

test('what has to name the loader names the one the rent has now, not the first', async () => {
  const w = await shared();
  const [first, second] = await trailers(w, 'V');
  const certified = async (trailer: string) => {
    const { recordId } = await w.world.create(
      CERTIFICATE,
      { name: 'Certificate' },
      { trailer },
    );
    await w.move(CERTIFICATE, recordId, 'give');
  };
  const rent = await started(w, 'V', first);
  await certified(first);
  await rent.exchange(second);
  assert.equal(
    await refused(w.move(RENT, rent.id, 'vouch')),
    'MODULE_TRANSITION_GUARD_REFUSED',
    'OUTSIDE-1-A3 the first loader was asked',
  );
  await certified(second);
  await w.move(RENT, rent.id, 'vouch');
  assert.equal(await w.state(RENT, rent.id), 'vouched');
});

test('returned before the rent starts: it starts with the loader it signed for, and goes on with that one', async () => {
  const w = await shared();
  const [first, second] = await trailers(w, 'K');
  const rent = await booked(w, RENT, 'Rent K', first);
  await rent.exchange(second);
  await rent.handOver();
  await rent.giveBack();
  assert.deepEqual(await rent.act('start'), [first, 'move']);
  await endsWith(
    w,
    rent,
    first,
    'the rent moved the loader of a booking that is over, not the one it has',
  );
  assert.equal(await w.state(TRAILER, second), 'available');
});

test('the other one goes where the rent’s own action put the first, not where the first is now', async () => {
  const w = await shared();
  const [first, second, third] = await trailers(w, 'D', {}, 3);
  const rent = await started(w, 'D', first);
  await w.move(TRAILER, first, 'take_to_repair');
  assert.equal(
    (await rent.stage(second))?.toStateId,
    state('out'),
    'a healthy loader goes out as In repair',
  );
  await rent.exchange(second);
  assert.equal(await w.state(TRAILER, second), 'out');
  assert.equal(await w.state(TRAILER, first), 'in_repair');
  await w.move(TRAILER, first, 'back_in_service');
  // The hold keeps that action through an exchange, too.
  await w.move(TRAILER, second, 'take_to_repair');
  await rent.exchange(third!);
  assert.equal(
    await w.state(TRAILER, third!),
    'out',
    'after one exchange the hold no longer says where the rent had it',
  );
  await rent.giveBack();
  await endsWith(w, rent, third!, 'the rent ended with another loader');
});

test('where no action leads there, or only one that cannot be pressed here, the exchange is refused and says which', async () => {
  const w = await shared();
  for (const [code, action, reached, notHere] of [
    ['E', 'wash', 'cleaning', undefined],
    ['F', 'end', 'awaiting_check', op(`${TRAILER}_action_hold_for_check`)],
  ] as const) {
    const [first, second] = await trailers(w, code);
    const rent = await started(w, code, first);
    assert.deepEqual(await rent.act(action), [first, 'move']);
    assert.equal(
      await rent.exchange(second).then(
        () => 'exchanged',
        (error: unknown) => (error as Error).message,
      ),
      'booking.exchangeNoStage',
      'the rent was given a loader its own next action cannot move',
    );
    const stage = await rent.stage(second);
    assert.equal(stage?.toStateId, state(reached));
    assert.equal(stage?.operationId, null);
    assert.equal(stage?.notHere, notHere);
    assert.equal(await w.state(TRAILER, second), 'available');
    assert.equal((await holds(w, first)).at(-1)!.until, null);
  }
});

test('of two actions that lead there, the one this person may press', async () => {
  const w = await shared();
  const [first, second] = await trailers(w, 'G');
  const rent = await started(w, 'G', first);
  await w.without(`${TRAILER}_action_hand_out`, async () => {
    const stage = await rent.stage(second);
    assert.deepEqual(
      [stage?.operationId, stage?.denied],
      [op(`${TRAILER}_action_lend_out`), undefined],
      'an exchange this person may do was refused',
    );
    await rent.exchange(second);
  });
  assert.equal(await w.state(TRAILER, second), 'out');
});

/** The exchange pressed on the rent's own page. */
function exchangePage(w: Edges, rent: string, other: string) {
  const page = pageOf(w.world, RENT, rent);
  const inputs = {
    [`${NS}:input.${RENT}_loader_exchange_other`]: other,
    [`${NS}:input.${RENT}_loader_exchange_reason`]: '',
  };
  return {
    async review() {
      await page.post('loader_exchange');
      return page.post('loader_exchange', { taskStage: 'prepare', ...inputs });
    },
    confirm: (review: string) =>
      page.post('loader_exchange', {
        taskStage: 'confirm',
        preparedId:
          /name="preparedId" value="([^"]+)"/u.exec(review)?.[1] ?? '',
        ...inputs,
      }),
  };
}

test('an exchange says what the owner’s rule on the action warns of, before the yes', async () => {
  const w = await shared();
  const [first, second] = await trailers(w, 'H', {
    inspection: await paper(w, 'Inspection H', false),
  });
  const rent = await started(w, 'H', first);
  const page = exchangePage(w, rent.id, second);
  const review = await page.review();
  assert.match(review, /data-task-prepared/u, review);
  assert.ok(
    review.includes(
      'data-move-warning>Papers Inspection H is Open, not Passed. You can still confirm.</p>',
    ),
    `the owner's warning was lost: ${review}`,
  );
  const done = await page.confirm(review);
  assert.equal(await w.state(TRAILER, second), 'out', done);
});

for (const [code, link, said] of [
  [
    'I',
    'permit',
    'Hand out is not possible now. Papers Permit I is Open, not Passed. Nothing was changed.',
  ],
  [
    'J',
    'insurance',
    'Loader J2 cannot hand out yet: Papers Insurance J is Open, not Passed.',
  ],
] as const)
  test(`an exchange that a rule refuses says the rule’s own words in the review, and at the press if it is met only then (${link})`, async () => {
    const w = await shared();
    const permit = await paper(
      w,
      `${link === 'permit' ? 'Permit' : 'Insurance'} ${code}`,
      false,
    );
    const [first, second] = await trailers(w, code, { [link]: permit });
    const rent = await started(w, code, first);
    const page = exchangePage(w, rent.id, second);
    const review = await page.review();
    assert.ok(
      review.includes('data-task-review-refusal') && review.includes(said),
      `the review did not say the owner's rule: ${review}`,
    );
    assert.doesNotMatch(review, /value="confirm"/u);
    // Met in the review, broken again before the yes.
    await w.move(PAPER, permit, 'pass');
    const free = await page.review();
    assert.match(free, /data-task-prepared/u, free);
    assert.doesNotMatch(free, /data-move-warning/u);
    await w.move(PAPER, permit, 'reopen');
    const pressed = await page.confirm(free);
    assert.ok(
      pressed.includes(said),
      `the page did not say the owner's rule: ${pressed}`,
    );
    assert.doesNotMatch(
      pressed,
      /MODULE_TRANSITION_GUARD_REFUSED|Retry same request|may have committed/u,
    );
    assert.equal(await w.state(TRAILER, second), 'available');
    assert.equal((await holds(w, first)).at(-1)!.until, null);
  });

test('an exchange says beforehand that words have to be agreed to, and offers no yes', async () => {
  const w = await shared();
  const [first] = await trailers(w, 'W');
  const { recordId: heavy } = await w.world.create(
    TRAILER,
    { name: 'Heavy loader' },
    { insurance: await paper(w, 'Insurance heavy') },
  );
  const rent = await started(w, 'W', first);
  const review = await exchangePage(w, rent.id, heavy).review();
  assert.ok(
    review.includes('data-task-review-refusal') &&
      /Hand out asks a person to agree to “Heavy load” first/u.test(review),
    `BATCH-302 the review did not say that words are asked: ${review}`,
  );
  assert.doesNotMatch(review, /value="confirm"/u);
  assert.equal(await w.state(TRAILER, heavy), 'available');
});

/**
 * BATCH-262, with ONE-DOOR-1: an action of the rent that needs an approval.
 * The person who decides reads the loader the rent has now and what becomes of
 * it; an approval covers that loader and no other.
 */
const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };
let mayDecide = false;
async function letBuyerDecide(w: Edges) {
  if (mayDecide) return;
  mayDecide = true;
  const admin = new pg.Pool({ connectionString: w.world.databaseUrl });
  try {
    const [tenant, environment, principal] = await w.world.runtime.entry.run(
      buyer,
      async (v) => [v.tenantId, v.environmentId, v.principalId],
    );
    const role = randomUUID();
    await admin.query(
      `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
       VALUES ($1,$2,$3,'rent-approver')`,
      [tenant, environment, role],
    );
    for (const [right, type] of [
      [`${RENT}_approve_sign_off`, RENT],
      [`${RENT}_approve_settle`, RENT],
      [`${RENT}_read`, RENT],
      [`${TRAILER}_read`, TRAILER],
    ] as const)
      await admin.query(
        `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
         VALUES ($1,$2,$3,$4,$5)`,
        [tenant, environment, role, `${NS}:permission.${right}`, entity(type)],
      );
    await admin.query(
      `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [tenant, environment, randomUUID(), principal, role, COMPANY],
    );
  } finally {
    await admin.end();
  }
}
/** Asks for the action, answers what the approver reads, and says yes. */
async function askAndApprove(w: Edges, rent: string, action: string) {
  await letBuyerDecide(w);
  const approvals = w.world.runtime.recordApprovals;
  const { revision } = await w.world.read(RENT, rent);
  const asked = await w.world.runtime.entry.run(manager, (view) =>
    approvals.submit(
      view,
      op(`${RENT}_action_${action}`),
      { recordId: rent, expectedRevision: revision },
      COMPANY,
    ),
  );
  return w.world.runtime.entry.run(buyer, async (view) => {
    const { html } = await answerCard(w.world.runtime, view, asked, COMPANY);
    assert.equal(
      await approvals.decide(view, asked, 'APPROVED', 'Checked'),
      'decided',
    );
    return html;
  });
}

test('an approval after an exchange: the approver reads the loader the rent has, and a yes for the first does not move the second', async () => {
  const w = await shared();
  const [first, second] = await trailers(w, 'Q');
  const rent = await started(w, 'Q', first);
  const before = await askAndApprove(w, rent.id, 'sign_off');
  assert.match(before, /“Take to check” on \w+ Loader Q1, from Out to/u);
  assert.match(before, /After it this record still has \w+ Loader Q1,/u);
  assert.ok((await w.review(RENT, rent.id, 'sign_off')).grant);

  await rent.exchange(second);
  const stale = await w.review(RENT, rent.id, 'sign_off');
  assert.equal(
    stale.review.needsApproval,
    true,
    'the yes for the first loader covers the second',
  );
  assert.equal(stale.grant, undefined);
  const now = await askAndApprove(w, rent.id, 'sign_off');
  assert.match(
    now,
    /“Take to check” on \w+ Loader Q2, from Out to/u,
    'the approver read of the loader the rent gave back',
  );
  assert.deepEqual(await rent.act('sign_off'), [second, 'move']);
  assert.equal(await w.state(TRAILER, second), 'awaiting_check');
  assert.equal(await w.state(TRAILER, first), 'out');

  const last = await askAndApprove(w, rent.id, 'settle');
  assert.match(last, /After it this record no longer has \w+ Loader Q2\./u);
  assert.deepEqual(await rent.act('settle'), [second, 'move']);
  assert.equal(await w.state(TRAILER, second), 'available');
});

test('an approved action whose step cannot be done as approved is refused in words, with the approval and without', async () => {
  const w = await shared();
  const [first] = await trailers(w, 'R');
  const rent = await started(w, 'R', first);
  await w.move(TRAILER, first, 'take_to_repair');
  const read = async () => {
    const reviewed = await w.review(RENT, rent.id, 'sign_off');
    assert.equal(
      reviewed.grant,
      undefined,
      'an approved action left the loader where it was not approved to stay',
    );
    assert.equal(
      reviewed.review.needsApproval,
      undefined,
      'a yes is asked for a step that cannot be done as approved',
    );
    assert.equal(reviewed.review.moveLines?.[0]?.outcome, 'notAsApproved');
    return linkedStepSummary(
      reviewed.review,
      () => assert.fail('no booking line'),
      () => ({
        step: 'Take to check',
        target: 'Trailer',
        targetName: 'R1',
        state: (id) => String(id).split(`${TRAILER}_`).at(-1)!,
      }),
    ).text;
  };
  const words =
    'This action needs an approval, and what is approved is that Trailer R1 goes from out to awaiting_check (Take to check). It is in_repair now. Bring it to out first, or ask whoever manages Customize to take the approval off this action.';
  assert.equal(await read(), words);
  await askAndApprove(w, rent.id, 'sign_off');
  assert.equal(await read(), words);
  // The same action without an approval goes on, as it always did.
  assert.deepEqual(await rent.act('end'), [first, 'goesOn']);
});
