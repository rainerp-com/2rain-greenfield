// postgres-suite: postgres-558 (estimate 178 s)
/**
 * BATCH-270 on PostgreSQL: where two of its pieces meet. A tick, a hidden
 * field and "own records only" hold in the list of changes, in the figures of
 * a credit limit and when old records get their numbers. Machines, jobs,
 * visits and deals are a test case only (rule 17).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { stepPage } from '../../apps/web/src/step-button.js';
import { numbersOf } from '../helpers/engine-press.js';
import {
  roleChoiceGrants,
  type RoleChoice,
} from '../../packages/canonical-model/src/index.js';
import type { RecordChanges } from '../../packages/canonical-model/src/change-history.js';
import { FIGURES_SEEN } from '../../packages/canonical-model/src/credit-limit.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  DEAL,
  JOB_NUMBER,
  joinedRelease,
  PHASE,
  RATING,
  RULE,
  SUPPLY,
  VISIT_NUMBER,
} from '../helpers/batch-270-fixture.js';
import { words } from '../helpers/proof-world.js';
import {
  entity,
  field,
  JOB,
  MACHINE,
  PRICE,
  TECHNICIAN,
  VISIT,
} from '../helpers/role-reads-fixture.js';
import { COMPANY, roleReadsWorldOf } from '../helpers/role-reads-world.js';
import type { Person } from '../helpers/time-clock-world.js';

const N = 'northstar.app:';
let shared: ReturnType<typeof open> | undefined;
const world = () => (shared ??= open());
async function open() {
  const w = await roleReadsWorldOf('batch-270-joined', joinedRelease());
  const live = (
    await w.admin.query<{ app: Record<string, unknown> }>(
      'SELECT platform.document_app($1,$2) AS app',
      [w.tenant, w.environment],
    )
  ).rows[0]!.app;
  /** One more role with nothing but these ticks and `reads`. */
  const ticked = async (
    who: Person,
    choices: readonly RoleChoice[],
    reads: readonly string[] = [],
    key = 'clerk',
  ) => {
    const role = randomUUID();
    const named = reads.map((type) => `${N}permission.${type}_read`);
    await w.admin.query(
      `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
       VALUES ($1, $2, $3::uuid, 'staff-business:' || $4 || ':' || $3::text)`,
      [w.tenant, w.environment, role, key],
    );
    for (const [permission, resource] of [
      ...['query', 'operation'].map((one) => [
        `northstar.runtime:permission.semantic-${one}-boundary`,
        `northstar.runtime:gateway.semantic-${one}`,
      ]),
      [
        'northstar.runtime:permission.legal-entity-read-scope',
        'northstar.runtime:scope.legal-entity',
      ],
      ...(
        live.permissions as {
          permissionId: string;
          resource: { targetId: string };
        }[]
      )
        .filter((one) => named.includes(one.permissionId))
        .map((one) => [one.permissionId, one.resource.targetId]),
      ...roleChoiceGrants(live, { applicationPermissions: named, choices }),
    ])
      await w.admin.query(
        'INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1,$2,$3,$4,$5)',
        [w.tenant, w.environment, role, permission, resource],
      );
    await w.admin.query(
      `INSERT INTO platform.current_policy_memberships
         (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
       VALUES ($1, $2, gen_random_uuid(), $3, $4, NULL)`,
      [w.tenant, w.environment, who.principal, role],
    );
  };
  /** Ben as every test here starts: a technician who may do all else. */
  const technician = () =>
    w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true });
  const changes = async (who: Person, type: string, recordId: string) => {
    const found = await w.run(who.actor, (view) =>
      w.world.runtime.recordChanges(view, COMPANY, {
        entityId: entity(type),
        recordId,
      }),
    );
    assert.ok(found && found !== 'withheld', `${type}: ${String(found)}`);
    return found;
  };
  const customer = async (values: Record<string, string> = {}) => {
    const recordId = randomUUID();
    const done = await w.world.invoke('party_create', {
      recordId,
      values: {
        [field('party_name')]: 'Zinnia Trading',
        [field('party_number')]: `C-${recordId.slice(0, 8)}`,
        [field('party_contact_summary')]: 'By phone',
        ...values,
      },
      relations: {},
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return recordId;
  };
  const revision = async (type: string, recordId: string) =>
    (await w.world.read(type, recordId)).revision;
  /** An action of the design that a person confirms, as its page presses it. */
  const setRule = async (recordId: string, target: string) => {
    const operationId = `${N}operation.party_set_supply_rule`;
    const input = {
      recordId,
      expectedRevision: await revision('party', recordId),
      target,
    };
    const { operationGateway, operationMediation } = w.world.runtime;
    const done = await w.run(w.ana.actor, (view) =>
      operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: randomUUID(),
          confirmationGrant: operationMediation.issueConfirmationGrant(
            view,
            operationId,
            input,
          ),
        },
        operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  /** As the records were before their type was numbered. */
  const unnumber = async (
    type: string,
    fieldId: string,
    ids: readonly string[],
  ) =>
    w.admin.query(
      `UPDATE north_star_module.${physicalNameFor('table', entity(type))}
          SET ${physicalNameFor('column', fieldId)} = NULL WHERE record_id = ANY($1::uuid[])`,
      [ids],
    );
  const offer = (who: Person, type: string) =>
    w.run(who.actor, (view) =>
      numbersOf(w.world.runtime, type, COMPANY).offer(view),
    );
  const give = (who: Person, type: string) =>
    w.run(who.actor, (view) =>
      numbersOf(w.world.runtime, type, COMPANY).give(view),
    );
  return {
    ...w,
    ticked,
    technician,
    changes,
    customer,
    revision,
    setRule,
    unnumber,
    offer,
    give,
  };
}
const texts = (found: RecordChanges) =>
  found.changes.flatMap(({ what }) =>
    what.kind === 'value'
      ? [
          [
            what.label,
            ...[what.from, what.to].map((one) =>
              one === null
                ? null
                : 'text' in one
                  ? one.text
                  : /^\d+\.\d+$/u.test(String(one.value))
                    ? String(Number(one.value))
                    : String(one.value),
            ),
          ],
        ]
      : [],
  );

test('"Changes" of a customer read by a tick alone tells nothing of a link the company added', async () => {
  const w = await world();
  const rule = async (name: string) => {
    const recordId = randomUUID();
    const done = await w.world.invoke(`${RULE}_create`, {
      recordId,
      values: { [field(`${RULE}_name`)]: name },
      relations: {},
    });
    assert.equal(done.outcome, 'succeeded');
    return recordId;
  };
  const [normal, stop] = [await rule('Normal'), await rule('Do not supply')];
  const zinnia = await w.customer();
  await w.setRule(zinnia, normal);
  await w.setRule(zinnia, stop);
  await w.world.invoke('party_update', {
    recordId: zinnia,
    expectedRevision: await w.revision('party', zinnia),
    patch: { [field('party_contact_summary')]: 'By letter' },
  });
  const whole = await w.changes(w.ana, 'party', zinnia);
  assert.deepEqual(texts(whole).slice(0, 2), [
    ['Contact summary', 'By phone', 'By letter'],
    ['Supply rule', 'Normal', 'Do not supply'],
  ]);
  // Ben may read every supply rule, and the customers only by the tick.
  await w.holdsOnly(w.ben);
  await w.ticked(w.ben, ['customers'], [RULE]);
  const told = await w.changes(w.ben, 'party', zinnia);
  assert.deepEqual(texts(told), [['Contact summary', 'By phone', 'By letter']]);
  assert.equal(told.leftOut, true);
  const said = JSON.stringify(told);
  for (const hidden of ['Do not supply', 'Supply rule', SUPPLY, normal, stop])
    assert.ok(!said.includes(hidden), hidden);
});

test('"Changes" shows neither the old nor the new value of a hidden field', async () => {
  const w = await world();
  await w.technician();
  const machine = await w.made(MACHINE, {
    name: 'Loader',
    purchase_price: '85.25',
    sell_price: '300',
  });
  for (const patch of [
    { [PRICE]: '90.75' },
    { [field(`${MACHINE}_sell_price`)]: '310' },
  ])
    await w.act(w.ana, MACHINE, 'update', machine, { patch });
  const seen = JSON.stringify(texts(await w.changes(w.ana, MACHINE, machine)));
  assert.match(seen, /"Purchase price","85\.25","90\.75"/u);
  const told = await w.changes(w.ben, MACHINE, machine);
  assert.deepEqual(texts(told), [['Sell price', '300', '310']]);
  assert.equal(told.leftOut, true);
  assert.doesNotMatch(
    JSON.stringify(told),
    /85\.25|90\.75|214\.75|209\.25|219\.25|purchase_price/iu,
  );
});

test('a role that only ticks a list lifts nothing another role is kept from', async () => {
  const w = await world();
  const zinnia = await w.customer({ [RATING]: 'Pays late' });
  const rating = async () =>
    (await w.ask(w.ben, 'party_get', { recordId: zinnia })).records[0]!.values;
  await w.technician();
  assert.ok(!(RATING in (await rating())));
  await w.ticked(w.ben, ['customers', 'openFiles', 'reportFigures']);
  const both = await rating();
  assert.equal(both[field('party_name')], 'Zinnia Trading');
  assert.ok(!(RATING in both), 'the tick of a second role shows the field');
  // The same second role with the right itself lifts it: rights add up.
  await w.ticked(w.ben, [], ['party'], 'buyer');
  assert.equal((await rating())[RATING], 'Pays late');
});

test('who sees only their own jobs gives no numbers and is told of nobody else’s', async (t) => {
  const w = await world();
  await w.technician();
  const job = (technician: string) =>
    w.made(JOB, { name: 'Old job', value: '1' }, { technician });
  const ids = [
    await job(w.ana.worker),
    await job(w.ana.worker),
    await job(w.ben.worker),
  ];
  await w.unnumber(JOB, JOB_NUMBER, ids);
  const seen = await w.offer(w.ana, JOB);
  assert.ok(seen && seen !== 'notAllowed');
  assert.equal(seen.count, 3);
  assert.match(String(seen.first), /^J-\d+$/u);
  assert.equal(await w.offer(w.ben, JOB), 'notAllowed');
  assert.equal(await w.give(w.ben, JOB), 'notAllowed');
  const numbers = async () =>
    Promise.all(
      ids.map(async (id) => (await w.get(w.ana, JOB, id))!.values[JOB_NUMBER]),
    );
  assert.deepEqual(await numbers(), [null, null, null]);

  // One record that is refused is left out; the press goes on past it.
  const gateway = w.world.runtime.operationGateway;
  const invoke = gateway.invoke.bind(gateway);
  const denied = t.mock.method(
    gateway,
    'invoke',
    (...asked: Parameters<typeof gateway.invoke>) => {
      const [view, request] = asked;
      const { input, operationId } = request as {
        input: { recordId: string };
        operationId: string;
      };
      if (input.recordId === ids[0])
        return Promise.reject(
          new SemanticOperationPolicyDeniedError(operationId, view),
        );
      return invoke(...asked);
    },
  );
  const first = await w.give(w.ana, JOB);
  denied.mock.restore();
  assert.ok(first && typeof first === 'object');
  assert.deepEqual(
    [first.given, first.leftOut, first.stopped],
    [2, { refused: 1 }, undefined],
  );
  const rest = await w.give(w.ana, JOB);
  assert.ok(rest && typeof rest === 'object');
  assert.equal(rest.given, 1);
  assert.equal(new Set(await numbers()).size, 3);
  assert.ok((await numbers()).every((one) => /^J-\d+$/u.test(String(one))));
});

test('a number hidden from the role: two old records get two numbers, and neither is told', async () => {
  const w = await world();
  await w.technician();
  const ids = [
    await w.made(VISIT, { name: 'Old one' }),
    await w.made(VISIT, { name: 'Old two' }),
  ];
  await w.unnumber(VISIT, VISIT_NUMBER, ids);
  const shown = await w.offer(w.ana, VISIT);
  assert.match(JSON.stringify(shown), /"first":"VI-\d+","last":"VI-\d+"/u);
  const offered = await w.offer(w.ben, VISIT);
  assert.ok(offered && offered !== 'notAllowed');
  assert.deepEqual(
    [offered.count, offered.first, offered.last],
    [2, null, null],
    'the offer tells a hidden number',
  );
  const { press } = numbersOf(w.world.runtime, VISIT, COMPANY);
  const page = (who: Person) =>
    w.run(who.actor, async (view) =>
      words(
        stepPage(
          (await w.world.runtime.stepButtons.read(view, press, null))!,
          { rowId: null, answers: {}, search: {} },
          {
            url: '/',
            link: () => null,
            changes: () => [],
            requestKey: randomUUID(),
          },
        ).html,
      ),
    );
  assert.match(
    await page(w.ana),
    /Number none VI-\d+ to VI-\d+, the oldest record first/u,
  );
  const told = await page(w.ben);
  assert.match(
    told,
    /2 records of “Visits”.*Number none the next ones, the oldest record first/u,
  );
  assert.doesNotMatch(told, /VI-\d/u);
  const done = await w.give(w.ben, VISIT);
  assert.ok(done && typeof done === 'object');
  assert.deepEqual(
    [done.given, done.first, done.last, done.leftOut, done.stopped],
    [2, null, null, {}, undefined],
  );
  const given = await Promise.all(
    ids.map(
      async (id) => (await w.get(w.ana, VISIT, id))!.values[VISIT_NUMBER],
    ),
  );
  assert.ok(given.every((one) => /^VI-\d+$/u.test(String(one))));
  assert.notEqual(given[0], given[1]);
});

const HIDDEN =
  /goes over the credit limit of its customer\. You cannot see the figures\. Ask somebody who may\./u;
test('a credit limit counts everybody’s deals and tells who sees only their own no amount and no name', async () => {
  const w = await world();
  await w.technician();
  const zinnia = await w.customer({
    [field('party_default_currency')]: `${N}option.party_default_currency_cad`,
    [field('party_credit_limit')]: '5000',
  });
  const deal = async (name: string, seller: string, price: string) => {
    const id = await w.made(
      DEAL,
      { name, why: 'Agreed by phone' },
      { seller, customer: zinnia },
    );
    const line = await w.made(
      PHASE,
      { line_number: '1', phase: 'All', price },
      { parent: id },
    );
    return { id, line };
  };
  const press = async (who: Person, id: string, action = 'agree', more = {}) =>
    w.said(w.act(who, DEAL, `action_${action}`, id, more));
  const ana = await deal('Hush deal', w.ana.worker, '4800');
  assert.equal(await press(w.ana, ana.id), 'succeeded');
  const over = await deal('Mine', w.ben.worker, '600');
  const asked = (action: string) =>
    [`${N}operation.${DEAL}_action_${action}`, over.id, COMPANY] as const;
  const { operationGateway } = w.world.runtime;
  const stop = (who: Person) =>
    w.run(who.actor, (view) =>
      operationGateway.previewMoveStop(view, ...asked('agree')),
    );
  const figures = async (who: Person) =>
    (await w.run(who.actor, (view) =>
      operationGateway.previewCreditFigures(view, ...asked('agree_anyway')),
    ))!;
  assert.match(String(await stop(w.ana)), /agreed and not billed CAD 4,800/u);
  assert.match(String((await figures(w.ana)).sentence), /CAD 5,400\.00/u);

  // Ben's own small deal passes; making it larger does not.
  const small = await deal('Small', w.ben.worker, '100');
  assert.equal(await press(w.ben, small.id), 'succeeded');
  const looked = await figures(w.ben);
  const refusals = {
    review: String(await stop(w.ben)),
    refusal: await press(w.ben, over.id),
    warning: String(looked.sentence),
    line: await w.said(
      w.act(w.ben, PHASE, 'update', small.line, {
        patch: { [field(`${PHASE}_price`)]: '700' },
      }),
    ),
  };
  for (const [where, said] of Object.entries(refusals)) {
    assert.match(said, HIDDEN, where);
    assert.doesNotMatch(said, /CAD|\d,\d|Hush|Zinnia/u, where);
  }
  const through = await press(w.ben, over.id, 'agree_anyway', {
    [FIGURES_SEEN]: looked.seen,
  });
  assert.match(through, /you cannot see the figures\. Somebody who may/u);
  assert.doesNotMatch(through, /CAD|\d,\d|Hush|Zinnia/u);

  // The built-in order counts the same deals; how much is over tells them.
  const { recordId: order } = await w.world.create('sales_order', {
    customer_party_id: zinnia,
    order_date: new Date().toISOString(),
    currency: 'CAD',
    ship_to_street: '1 Main Street',
    ship_to_city: 'Halifax',
    ship_to_postal_code: 'B3H 1A1',
    ship_to_country: 'Canada',
  });
  const item = randomUUID();
  const stocked = await w.world.invoke('item_create', {
    recordId: item,
    values: {
      [field('item_sku')]: 'JOINED-1',
      [field('item_name')]: 'Rope',
      [field('item_base_unit')]: 'EA',
      [field('item_inventory_policy')]:
        `${N}option.item_inventory_policy_stocked`,
    },
    relations: {},
  });
  assert.equal(stocked.outcome, 'succeeded', JSON.stringify(stocked));
  await w.world.create(
    'sales_order_line',
    {
      item_id: item,
      unit_id: 'EA',
      line_number: '1',
      ordered_quantity: '1',
      unit_price: '600',
      list_price: '600',
      tax_code_id: 'NONE',
      tax_rate_percent: '0',
    },
    { order },
  );
  const confirm = async (who: Person) =>
    w.said(
      w.invokeAs(who, 'sales_order_release', {
        recordId: order,
        expectedRevision: await w.revision('sales_order', order),
      }),
    );
  // 4,800.00 of Ana's and 100.00 of Ben's are agreed.
  assert.match(await confirm(w.ana), /credit limit by 500\.00 CAD/u);
  const built = await confirm(w.ben);
  assert.match(
    built,
    /would exceed the customer's credit limit\. You cannot see by how much\./u,
    'the built-in order',
  );
  assert.doesNotMatch(built, /\d|CAD/u);

  // A colleague's deal without a price is not named either.
  await w.admin.query(
    `UPDATE north_star_module.${physicalNameFor('table', entity(PHASE))}
        SET ${physicalNameFor('column', field(`${PHASE}_price`))} = NULL WHERE record_id = $1`,
    [ana.line],
  );
  assert.match(String(await stop(w.ana)), /Hush deal/u);
  const unknown = [String(await stop(w.ben)), await press(w.ben, over.id)];
  for (const said of unknown) {
    assert.match(said, /cannot be worked out/u);
    assert.doesNotMatch(said, /Hush|CAD|\d,\d/u);
  }
});
