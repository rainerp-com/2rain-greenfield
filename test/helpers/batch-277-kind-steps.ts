/**
 * BATCH-277: KIND-COUNT-1 beside its neighbours, on the order whose lines each
 * book a machine. Drafts only, by the functions of Customize's forms. Machines
 * and yards are test cases only (rule 17).
 */
import { randomUUID } from 'node:crypto';

import {
  draftSlotExchange,
  draftSlotStock,
  slotExchangeTargets,
  slotStockTargets,
} from '../../packages/customization/src/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { outcome } from './billing-drafts-world.js';
import { askByKind, KIND_STEPS } from './kind-count-steps.js';
import { LOST_OF_SEVERAL } from './lost-of-several-steps.js';
import { N, type ProofWorld } from './proof-world.js';
import { PUMP, SLOT } from './several-units-steps.js';
import {
  entity,
  link,
  recordType,
  relation,
  set,
  type Step,
} from './three-in-one-setup.js';

const named = { label: 'Name', type: 'text', required: true };
export const SIZE = 'custom_sizes';

/** EXCHANGE-ASKS-1: only one of the same size, and with a reason. */
export const exchangeAsks = (short: 'stop' | 'warn'): readonly Step[] => [
  ...KIND_STEPS(short),
  {
    name: 'Each machine is of a size',
    draft: () =>
      set([
        recordType('Sizes', [named]),
        link(entity(PUMP), 'Size', entity(SIZE), false),
      ]),
  },
  {
    name: 'An exchange takes one of the same size, and says why',
    draft: (authored) =>
      draftSlotExchange(slotExchangeTargets(authored), {
        action: 'allowExchange',
        slotId: SLOT,
        sameLink: relation(`${PUMP}_size`),
        askReason: true,
      }),
  },
];

/** LOST-UNIT-2 and MOVE-IN-BOOKS-1: one can be lost, and be kept elsewhere. */
const keptLater: Step = {
  name: 'Where a machine is kept may be changed later',
  draft: (authored) =>
    draftSlotStock(slotStockTargets(authored), {
      action: 'linkStock',
      slotId: SLOT,
      item: relation(`${PUMP}_stock_item`),
      location: relation(`${PUMP}_kept_at`),
      outLocation: relation(`${PUMP}_out_at`),
      placeChanges: true,
    })[0],
};
export const LOST_AND_MOVED: readonly Step[] = [
  ...LOST_OF_SEVERAL.flatMap((step) =>
    /move the pump in stock$/u.test(step.name) ? [step, keptLater] : [step],
  ),
  { name: 'Kinds', draft: () => recordType('Kinds', [named]) },
  askByKind('stop', false),
];
/** The same where nothing is stock: a hand-over and a loss move no goods, and
 * no line of what is lost stands on the order. */
export const LOST_WITHOUT_STOCK: readonly Step[] = LOST_AND_MOVED.filter(
  (step) =>
    !/in stock$|[Ll]osses|from stock|: Issue$|changed later/u.test(step.name),
);

/** "Change place" on a machine's own page, which names its company. */
export const keptElsewhere = async (
  w: ProofWorld,
  pump: string,
  target: string,
): Promise<string> =>
  outcome(
    w.app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      async (view) => {
        const { operationGateway, operationMediation } = w.app.runtime;
        const operationId = `${N}operation.${PUMP}_kept_at_change_place`;
        const input = { ...(await w.onRecord(PUMP, pump)), target } as never;
        return operationGateway.invoke(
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
          operationMediation.issueInvocation(view, 'UI', COMPANY),
        );
      },
    ),
  );
