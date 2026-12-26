/**
 * LINK-SET-LATER S3: two trades in two companies. A distributor's order whose
 * lines are priced from the lists of its customer, whose delivery charge and
 * salesperson start from him; a repair shop's work order, which must name a
 * customer, and its units, which may get a home shop later. Test words only
 * (rule 17); every name and amount is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import {
  BUY_LINES,
  buyPrice,
  BUYS,
  cad,
  changeSet,
  entity,
  field,
  LINES,
  ORDERS,
  partPrice,
  PARTS,
  PRICE_RULES,
  PRICE_SETUP,
  relation,
  REPAIRS,
  worksOut,
} from './line-prices-fixture.js';
import { pricesWorld } from './line-prices-world.js';
import { mayChange } from './link-later-change.js';
import { linkLaterPages } from './link-later-world.js';
import * as follow from './record-follows-fixture.js';
import type { ProofWorld } from './proof-world.js';
import { typed } from './starting-values-world.js';
import { composeSteps, type Step } from './three-in-one-setup.js';
import { SCOPE, timeWorld, type Person } from './time-clock-world.js';

type Json = Record<string, unknown>;
const N = 'northstar.app:';
export {
  BUY_LINES,
  BUYS,
  changeSet,
  entity,
  field,
  LINES,
  ORDERS,
  PARTS,
  relation,
  REPAIRS,
};
export const PEOPLE = 'custom_people';
export const SHOPS = 'custom_shops';
export const UNITS = 'custom_units';
export const WORK = 'custom_work_orders';
export const CHAINS = 'custom_chains';
export const SHARED = ['party', 'item', PEOPLE, CHAINS, 'legal_entity'];
const CHARGE = field('custom_party_delivery_charge');

const step = (name: string, patch: unknown): Step => ({
  name,
  draft: () => patch,
});
const type = (label: string, companyOwnership = 'entityOwned') => ({
  kind: 'addRecordType',
  label,
  companyOwnership,
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const link = (of: string, to: string, label: string, required = false) => ({
  kind: 'addLink',
  entity: entity(of),
  target: entity(to),
  label,
  required,
});
const starts = (of: string, id: string, from: string) => ({
  kind: 'declareStartingValue',
  entity: entity(of),
  fieldId: id,
  from,
});
const ofCustomer = relation(`${ORDERS}_customer`);

/** Everything but the choice that a link may change. */
const shopSteps = (salesperson: Json): readonly Step[] => [
  ...PRICE_SETUP,
  step(
    'What a customer brings along',
    changeSet([
      {
        kind: 'addField',
        entity: entity('party'),
        field: cad('Delivery charge'),
      },
      {
        kind: 'addField',
        entity: entity('party'),
        field: { label: 'Access note', type: 'text' },
      },
    ]),
  ),
  step(
    'People, shops, units and work orders',
    changeSet([
      type('People', 'tenantShared'),
      type('Shops'),
      type('Units'),
      type('Work orders'),
      link('party', PEOPLE, 'Salesperson'),
      link(ORDERS, PEOPLE, 'Salesperson'),
      link(UNITS, SHOPS, 'Home shop'),
      link(WORK, 'party', 'Customer', true),
      link(WORK, PEOPLE, 'Mechanic'),
      { kind: 'addField', entity: entity(ORDERS), field: cad('Delivery') },
      {
        kind: 'addField',
        entity: entity(LINES),
        field: { label: 'Gate note', type: 'text' },
      },
    ]),
  ),
  ...PRICE_RULES.slice(0, 2),
  step(
    'What starts from the customer',
    changeSet([
      starts(ORDERS, field(`${ORDERS}_delivery`), `${ofCustomer} ${CHARGE}`),
      {
        ...starts(
          ORDERS,
          relation(`${ORDERS}_salesperson`),
          `${ofCustomer} ${relation('custom_party_salesperson')}`,
        ),
        ...salesperson,
      },
      starts(
        LINES,
        field(`${LINES}_gate_note`),
        `${relation(`${LINES}_parent`)} ${ofCustomer} ${field('custom_party_access_note')}`,
      ),
    ]),
  ),
];
export const SHOP_STEPS = shopSteps({});
/** The same trade, where the salesperson is a person's own choice, only
 * suggested, and agreed orders count against the customer's limit. */
export const CREDIT_STEPS: readonly Step[] = [
  ...shopSteps({ suggest: 'yes' }),
  step('An order is a draft, then open', {
    kind: 'declareLifecycle',
    entity: entity(ORDERS),
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Open' }, { label: 'Done' }],
    transitions: [
      { label: 'Open', from: 'Draft', to: 'Open' },
      { label: 'Finish', from: 'Open', to: 'Done' },
    ],
  }),
  step('An open order may still be edited', {
    kind: 'extendLifecycle',
    entity: entity(ORDERS),
    states: [],
    transitions: [],
    editableIn: ['Open'],
  }),
  step('Open orders count against the limit', {
    kind: 'guardMove',
    entity: entity(ORDERS),
    action: 'Open',
    requires: {
      kind: 'creditLimit',
      customer: ofCustomer,
      limit: field('party_credit_limit'),
      amount: {
        field: field(`${LINES}_amount`),
        lines: relation(`${LINES}_parent`),
      },
      agreed: ['Open'],
    },
  }),
];
/** A unit is checked on the day of its shop's round: a check follows it. */
export const ROUND_STEPS: readonly Step[] = [
  ...CREDIT_STEPS,
  step(
    'Rounds and checks',
    changeSet([
      {
        kind: 'addField',
        entity: entity(SHOPS),
        field: { label: 'Round on', type: 'date' },
      },
      {
        kind: 'addField',
        entity: entity(UNITS),
        field: { label: 'Checked on', type: 'date' },
      },
      follow.type('Check', [follow.date('On')]),
      follow.link('check', 'Unit', 'units'),
      follow.planned('check'),
    ]),
  ),
  step(
    'The day starts from the shop',
    starts(
      UNITS,
      field(`${UNITS}_checked_on`),
      `${relation(`${UNITS}_home_shop`)} ${field(`${SHOPS}_round_on`)}`,
    ),
  ),
  step(
    'Plan check',
    follow.button(
      'Plan check',
      'units',
      'check',
      ['units_checked_on', 'check_on'],
      {},
      'unit',
    ),
  ),
  step('A check follows the unit', {
    kind: 'declareFollower',
    entity: entity(UNITS),
    madeBy: follow.generate('units', 'check'),
    dateFrom: field(`${UNITS}_checked_on`),
    dateTo: field('custom_check_on'),
    callOff: [follow.act('check', 'call_off')],
  }),
];
/**
 * The repair shop: a repair has a customer, and "Prices as", the chain he
 * belongs to, which starts from him and which its parts are priced for. Open
 * repairs count against the customer's limit.
 */
export const CHAIN_STEPS: readonly Step[] = [
  ...PRICE_SETUP,
  step('A note on a customer', {
    kind: 'addField',
    entity: entity('party'),
    field: { label: 'Access note', type: 'text' },
  }),
  step(
    'Whose prices',
    changeSet([
      type('Chains', 'tenantShared'),
      link(CHAINS, 'party', 'Prices of'),
      link('party', CHAINS, 'Chain'),
      link(REPAIRS, 'party', 'Prices as'),
    ]),
  ),
  step('A repair is planned, then open', {
    kind: 'declareLifecycle',
    entity: entity(REPAIRS),
    initial: 'Planned',
    states: [{ label: 'Planned' }, { label: 'Open' }, { label: 'Done' }],
    transitions: [
      { label: 'Open', from: 'Planned', to: 'Open' },
      { label: 'Finish', from: 'Open', to: 'Done' },
    ],
  }),
  step('An open repair may still be edited', {
    kind: 'extendLifecycle',
    entity: entity(REPAIRS),
    states: [],
    transitions: [],
    editableIn: ['Open'],
  }),
  step('A part starts from the price lists', {
    ...partPrice,
    whose: relation(`${REPAIRS}_prices_as`),
  }),
  step(
    'What a part comes to',
    worksOut(PARTS, 'quantity', { savedRecords: 'keep' }),
  ),
  step(
    'Whose prices starts from the customer',
    starts(
      REPAIRS,
      relation(`${REPAIRS}_prices_as`),
      `${relation(`${REPAIRS}_customer`)} ${relation('custom_party_chain')} ${relation(`${CHAINS}_prices_of`)}`,
    ),
  ),
  step('Open repairs count against the limit', {
    kind: 'guardMove',
    entity: entity(REPAIRS),
    action: 'Open',
    requires: {
      kind: 'creditLimit',
      customer: relation(`${REPAIRS}_customer`),
      limit: field('party_credit_limit'),
      amount: {
        field: field(`${PARTS}_amount`),
        lines: relation(`${PARTS}_parent`),
      },
      agreed: ['Open'],
    },
  }),
  step('What is bought is priced by its supplier', buyPrice),
  step('The links of a repair', mayChange(REPAIRS, ['customer', 'prices_as'])),
  step('Whom it is bought from', mayChange(BUYS, ['supplier'])),
];
export const MAY_CHANGE: readonly Step[] = [
  step('The links of an order', mayChange(ORDERS, ['customer', 'salesperson'])),
  step('The home shop of a unit', mayChange(UNITS, ['home_shop'])),
  step('Whom a work order is for', mayChange(WORK, ['customer'])),
  step('Changes', {
    kind: 'declareChangeHistory',
    entity: entity(ORDERS),
    show: true,
  }),
];

export async function openLinkLaterShop(
  slug: string,
  steps: readonly Step[] = SHOP_STEPS,
) {
  const { authored } = composeSteps(
    steps === CHAIN_STEPS ? steps : [...steps, ...MAY_CHANGE],
  );
  authored.package = (
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Json
  ).package;
  const release = nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
  const w = await timeWorld(slug, release);
  const { runtime } = w.world;
  const press = async (
    operation: string,
    input: Json,
    { who = w.ana, company = COMPANY }: { who?: Person; company?: string } = {},
  ) =>
    w.run(who.actor, (view) => {
      const operationId = `${N}operation.${operation}`;
      return runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: input as never,
          idempotencyKey: randomUUID(),
          confirmationGrant: /_set_|_action_|_archive$/u.test(operation)
            ? runtime.operationMediation.issueConfirmationGrant(
                view,
                operationId,
                input as never,
              )
            : null,
        },
        runtime.operationMediation.issueInvocation(view, 'UI', company),
      );
    });
  const create = async (
    of: string,
    values: Json,
    links: Json = {},
    company: string = COMPANY,
  ) => {
    const recordId = randomUUID();
    const done = await press(
      `${of}_create`,
      {
        recordId,
        ...(SHARED.includes(of) ? {} : { legalEntityId: company }),
        values: Object.fromEntries(
          Object.entries(typed(values)).map(([key, value]) => [
            field(key.startsWith('custom_') ? key : `${of}_${key}`),
            value,
          ]),
        ),
        relations: Object.fromEntries(
          Object.entries(links).map(([key, id]) => [
            relation(key.startsWith('custom_') ? key : `${of}_${key}`),
            id,
          ]),
        ),
      },
      { company },
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return recordId;
  };
  const read = async (of: string, id: string, links: readonly string[] = []) =>
    (
      await w.run(w.ana.actor, (view) =>
        runtime.queryGateway.invoke(view, {
          schemaVersion: 'northstar.semantic-query-request/v1',
          queryId: `${N}query.${of}_get`,
          arguments: {
            recordId: id,
            ...(SHARED.includes(of) ? {} : { [SCOPE(of)]: COMPANY }),
            ...(links.length && {
              relationTargets: links.map((one) => relation(`${of}_${one}`)),
            }),
          },
        } as never),
      )
    ).records[0]!;
  /** The record a link names now. */
  const names = async (of: string, id: string, link: string) =>
    (await read(of, id, [link])).relationLabels?.[relation(`${of}_${link}`)]
      ?.recordId ?? null;
  const edit = async (of: string, id: string, values: Json) => {
    const done = await press(`${of}_update`, {
      recordId: id,
      expectedRevision: (await read(of, id)).revision,
      patch: Object.fromEntries(
        Object.entries(typed(values)).map(([key, value]) => [
          field(`${of}_${key}`),
          value,
        ]),
      ),
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  let parties = 0;
  const party = (name: string, more: Json = {}, links: Json = {}) =>
    create(
      'party',
      { number: `K-${String((parties += 1))}`, name, ...more },
      links,
    );
  const archive = async (of: string, id: string) => {
    const done = await press(`${of}_archive`, {
      recordId: id,
      expectedRevision: (await read(of, id)).revision,
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  const prices = pricesWorld({
    create,
    edit,
    press: (operation: string, input: Json) => press(operation, input),
    world: { read },
  } as unknown as ProofWorld);
  /** The lines of the history that this record's page tells. */
  const documents = async (id: string) =>
    (
      await w.admin.query<{ action: string }>(
        `SELECT action_id AS action FROM platform.trust_business_change_documents
          WHERE record_id=$1 ORDER BY stored_order`,
        [id],
      )
    ).rows.map(({ action }) => action.split(':operation.')[1]!);
  return {
    w,
    press,
    create,
    read,
    names,
    edit,
    party,
    archive,
    prices,
    documents,
    pages: linkLaterPages({ run: w.run, gateway: runtime.linkChanges }),
  };
}
