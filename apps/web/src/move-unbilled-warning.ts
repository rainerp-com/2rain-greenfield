import type { ChargesSoFar } from '../../../packages/canonical-model/src/billing-running-charge.js';
import { BillingPlansSchema } from '../../../packages/canonical-model/src/billing.js';
import { billedWithin } from '../../../packages/canonical-model/src/billing-family.js';
import { chargeStagesPrecondition } from '../../../packages/customization/src/charge-stages.js';
import { isGenerateCharges } from '../../../packages/canonical-model/src/charge-stages.js';
import { chargeStageRefusal } from '../../../packages/runtime/src/charge-stages.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView } from '../../../packages/runtime/src/semantic-query-gateway.js';
import { wayToEdit } from '../../../packages/runtime/src/way-to-edit.js';

/** True for everybody, so it is said without a figure. */
const NOTHING_MORE =
  'After this nothing more can be billed for this record: not time that falls due later, and not a draft invoice that is not issued yet.';

/** The same for a record not billed where it stands (a quote cancelled). */
const BILLING_ENDS = 'After this nothing more can be billed for this record.';

/**
 * BOOKED-STAGES-1: what a person reads when they confirm a move that ends the
 * billing of a record: one after which no action leaves (Close, Cancel), or
 * one from a stage where charges are generated to one that leads to none
 * (review B3). The latter is always said: the figure is only what Generate
 * would draft at this moment, so it is zero for time not due yet and for a
 * draft nobody issued, and both are lost. The figure is the record page's own
 * "Not yet billed", under this person's access. It warns and never refuses.
 */
/** SEVERAL-UNITS-1: the stages a line is billed in, when it is billed with its
 * record: its own rule names them, as the condition of a Generate does. */
function lineStages(view: RequestRuntimeView, entityId: string): unknown {
  const { billingPlans } = view.projections.surface.payload as {
    readonly billingPlans?: unknown;
  };
  if (billingPlans === undefined) return undefined;
  for (const plan of BillingPlansSchema.parse(billingPlans)) {
    const stages = billedWithin(plan)?.stages;
    if (
      stages &&
      registeredSemanticQueryFromPinnedView(view, plan.bindings!.quoteQueryId)
        ?.sourceEntityId === entityId
    )
      return chargeStagesPrecondition({
        stateField: stages.fieldId,
        states: stages.states,
      });
  }
  return undefined;
}

export async function moveUnbilledWarning(
  view: RequestRuntimeView,
  chargesSoFar:
    | {
        quoteFor(view: RequestRuntimeView, entityId: string): string | null;
        read(
          view: RequestRuntimeView,
          input: {
            readonly quoteQueryId: string;
            readonly records: readonly {
              readonly recordId: string;
              readonly revision: number;
            }[];
            readonly company: string | null;
            readonly anyStage?: boolean;
          },
        ): Promise<ChargesSoFar>;
      }
    | undefined,
  move: {
    readonly entityId: string;
    readonly operationId: string | undefined;
    readonly recordId: string | undefined;
    readonly revision: number;
    readonly company: string | undefined;
  },
): Promise<string | undefined> {
  const { entityId, recordId, revision, company } = move;
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).filter((o) => o.lifecycle === 'active');
  const effect = catalog.find(
    (o) => o.operationId === move.operationId,
  )?.effect;
  if (
    effect?.kind !== 'transitionStateEffect' ||
    effect.entity.targetId !== entityId
  )
    return undefined;
  // Whether its charges can be generated where it stands, and after the move.
  const generate = catalog.find(
    (o) =>
      isGenerateCharges(o) &&
      registeredSemanticQueryFromPinnedView(view, o.readBackQueryId)
        ?.sourceEntityId === entityId,
  );
  const limit = generate ? generate.precondition : lineStages(view, entityId);
  const stopped = (state: string) =>
    limit === undefined
      ? null
      : chargeStageRefusal(view, entityId, limit, state);
  const [here, after] = [
    stopped(effect.fromStateId),
    stopped(effect.toStateId),
  ];
  const lost = !here && after?.deadEnd === true;
  const ends = !catalog.some(
    (o) =>
      o.effect.kind === 'transitionStateEffect' &&
      o.effect.entity.targetId === entityId &&
      o.effect.fromStateId === effect.toStateId,
  );
  // A record that could not be billed any more before the move loses nothing.
  if (!lost && (!ends || here?.deadEnd)) return undefined;
  const said = (before: string) =>
    `${before ? before + ' ' : ''}${lost ? NOTHING_MORE + ' ' : ''}You can still confirm.`;
  const quoteQueryId = chargesSoFar?.quoteFor(view, entityId);
  if (!quoteQueryId || !recordId || !company || !Number.isInteger(revision))
    return lost ? said('') : undefined;
  const read = await chargesSoFar!
    .read(view, {
      quoteQueryId,
      records: [{ recordId, revision }],
      company,
      anyStage: true,
    })
    .catch(() => null);
  if (!read)
    return `Whether everything is billed could not be shown. Check the charges before you go on.${lost ? ' ' + NOTHING_MORE : ''}`;
  const charge = read.status === 'read' ? read.cells[recordId] : undefined;
  // Not billed where it stands, but it still could have come to such a stage.
  const over = !lost && after?.deadEnd === true;
  if (!charge)
    return lost
      ? said('')
      : over
        ? said(
            `Whether everything is billed is not shown to you. ${BILLING_ENDS}`,
          )
        : undefined;
  if (charge.status === 'refused') {
    const editable = (state: string) =>
      wayToEdit(view, entityId, { [effect.stateFieldId]: state });
    const locked =
      !after &&
      editable(effect.toStateId)?.length === 0 &&
      editable(effect.fromStateId)?.length !== 0;
    return said(
      `What is not billed yet could not be worked out: ${charge.reason}${over ? ' ' + BILLING_ENDS : ''}${locked ? ' After this the record can no longer be changed; if it has to be changed to be billed, do that first.' : ''}`,
    );
  }
  if (/^0(?:\.0+)?$/u.test(charge.unbilled) || charge.unbilled.startsWith('-'))
    return lost ? said('') : undefined;
  const next = lost
    ? 'Generate charges first and issue the invoice.'
    : after
      ? `Charges are generated only while this record is ${after.allowed}: after this it can never be billed.`
      : here
        ? 'Generate charges after this.'
        : 'Generate charges first, or after this.';
  return said(
    `Not billed yet: ${charge.currency} ${charge.unbilled} before tax${ofLines(charge.unbilledOn)}. ${next}`,
  );
}

/** SEVERAL-UNITS-1: which lines of a record are not billed yet; a long list
 * says how many it leaves out. */
const MOST_NAMED = 10;
const ofLines = (names: readonly string[] | undefined): string =>
  names?.length
    ? ` (${names.slice(0, MOST_NAMED).join('; ')}${names.length > MOST_NAMED ? `; and ${String(names.length - MOST_NAMED)} more` : ''})`
    : '';
