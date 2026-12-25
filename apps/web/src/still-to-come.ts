import { randomUUID } from 'node:crypto';

import type { OrderedAtEnd } from '../../../packages/canonical-model/src/ordered-for.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { escapeHtml } from './html.js';
import { plainRefusalSentence } from './plain-refusals.js';
import type { SurfaceRuntimeGateways } from './surface-runtime.js';

/**
 * TAKEN-LINE-1 (d): what is still on order for a record that a move is about to
 * end. The confirmation asks: keep it, and what arrives is free stock (chosen
 * beforehand, as it always was), or take it off the order. Taking off is the
 * order line's own Update, down to what came, or its Remove when nothing did:
 * an ordinary change by the same person, after the move, as far as the order's
 * stage lets its lines be changed. What could not be done is said by name.
 */
export const STILL_TO_COME = 'stillToCome';
/** What the page showed, so a yes is to that and to nothing newer. */
export const STILL_TO_COME_SEEN = 'stillToComeSeen';

type Gateways = Pick<
  SurfaceRuntimeGateways,
  'operationGateway' | 'operationMediation' | 'orderedFor'
>;
type Line = OrderedAtEnd['lines'][number];
interface Way {
  readonly line: Line;
  readonly operationId: string | null;
  readonly humanRequired: boolean;
  /** Why it stays on the order. */
  readonly why: string | null;
}

const place = (line: Line) =>
  `${line.order}, line ${String(line.orderLineNumber)}`;
const count = (line: Line, quantity: string) =>
  `${quantity}${line.unit ? ` ${line.unit}` : ''}`;
const seenOf = (line: Line) => `${line.orderLineId}~${line.coming}`;

/** How each line can be taken off, by this person and as its order stands. */
async function waysOf(
  view: RequestRuntimeView,
  gateways: Gateways,
  company: string,
  atEnd: OrderedAtEnd,
): Promise<readonly Way[]> {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const allowed = new Map<string, boolean>();
  const ways: Way[] = [];
  for (const line of atEnd.lines) {
    // Nothing of it came: the line itself goes. Else it orders what came.
    const kind =
      line.received === '0' ? 'archiveRecordEffect' : 'updateRecordEffect';
    const operation = catalog.find(
      ({ lifecycle, effect }) =>
        lifecycle === 'active' &&
        effect.kind === kind &&
        effect.entity.targetId === atEnd.lineEntityId,
    );
    const id = operation?.operationId ?? null;
    if (id !== null && !allowed.has(id))
      allowed.set(
        id,
        (await gateways.operationGateway
          .previewTaskEligibility(view, [id], company)
          .catch(() => 'ineligible')) === 'eligible',
      );
    const actions = line.closedTo?.actions ?? [];
    ways.push({
      line,
      operationId: id,
      humanRequired: operation?.confirmation === 'humanRequired',
      why: line.closedTo
        ? `the order is ${line.closedTo.state}, and its lines cannot be changed there.${actions.length ? ` “${actions.join('” or “')}” on the order opens them.` : ''}`
        : id === null || !allowed.get(id)
          ? 'you may not change lines of this order.'
          : null,
    });
  }
  return ways;
}

const read = async (
  view: RequestRuntimeView,
  gateways: Gateways,
  move: {
    readonly operationId: string;
    readonly recordId: string | undefined;
    readonly company: string | undefined;
  },
): Promise<OrderedAtEnd | null> =>
  move.recordId && move.company
    ? ((await gateways.orderedFor
        ?.endsWith(view, move.company, move.operationId, move.recordId)
        .catch(() => null)) ?? null)
    : null;

/** The question on the confirmation; empty when nothing is still to come. */
export async function stillToComeFields(
  view: RequestRuntimeView,
  gateways: Gateways,
  move: Parameters<typeof read>[2],
): Promise<string> {
  const atEnd = await read(view, gateways, move);
  if (!atEnd) return '';
  const ways = await waysOf(view, gateways, move.company!, atEnd);
  const can = ways.filter(({ why }) => why === null);
  const stays = ways
    .filter(({ why }) => why !== null)
    .map(
      ({ line, why }) =>
        `<p>${escapeHtml(`${place(line)} stays on the order: ${why!}`)}</p>`,
    )
    .join('');
  if (!can.length) return `<section data-still-to-come>${stays}</section>`;
  const off = can
    .map(({ line }) =>
      line.received === '0'
        ? `${place(line)} is removed`
        : `${place(line)} goes from ${count(line, line.ordered)} to ${count(line, line.received)}`,
    )
    .join('; ');
  return `<fieldset data-still-to-come><legend>What is still on order</legend><label><input type="radio" name="${STILL_TO_COME}" value="keep" checked> Keep it on the order. What arrives is free stock.</label><label><input type="radio" name="${STILL_TO_COME}" value="off"> ${escapeHtml(`Take it off the order: ${off}.`)}</label>${
    atEnd.typedMoney && can.some(({ line }) => line.received !== '0')
      ? '<p>A price or an amount typed on that order line stays as it is. Check it on the order.</p>'
      : ''
  }${stays}<input type="hidden" name="${STILL_TO_COME_SEEN}" value="${escapeHtml(can.map(({ line }) => seenOf(line)).join(' '))}"></fieldset>`;
}

/** After the move: the lines the person chose to take off, and what became of
 * each. Only what the page showed, and only while it still stands so. */
export async function takeOffOrders(
  view: RequestRuntimeView,
  gateways: Gateways,
  move: Parameters<typeof read>[2],
  chosen: Readonly<Record<string, string | undefined>>,
): Promise<readonly string[]> {
  if (chosen[STILL_TO_COME] !== 'off') return [];
  const seen = new Set((chosen[STILL_TO_COME_SEEN] ?? '').split(' '));
  const atEnd = await read(view, gateways, move);
  if (!atEnd)
    return [
      'Nothing was taken off an order now: nothing is still to come, or it could not be read. Look at the order.',
    ];
  const notes: string[] = [];
  for (const { line, operationId, humanRequired, why } of await waysOf(
    view,
    gateways,
    move.company!,
    atEnd,
  )) {
    if (why !== null || operationId === null) {
      if (seen.has(seenOf(line)))
        notes.push(`${place(line)} stays on the order: ${why ?? ''}`);
      continue;
    }
    if (!seen.has(seenOf(line))) {
      notes.push(
        `${place(line)} was not changed: it is not as it was when you confirmed. Look at the order.`,
      );
      continue;
    }
    const input = {
      recordId: line.orderLineId,
      expectedRevision: line.revision,
      ...(line.received === '0'
        ? {}
        : { patch: { [atEnd.quantity]: line.received } }),
    };
    try {
      const result = await gateways.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: randomUUID(),
          confirmationGrant: humanRequired
            ? gateways.operationMediation.issueOrdinaryGrant(
                view,
                operationId,
                input,
              )
            : null,
        },
        gateways.operationMediation.issueInvocation(view, 'UI'),
      );
      if (result.outcome !== 'succeeded') throw new Error(result.outcome);
      notes.push(
        line.received === '0'
          ? `${place(line)} was taken off the order.`
          : `${place(line)} now orders ${count(line, line.received)}, what came. ${count(line, line.coming)} taken off.`,
      );
    } catch (error) {
      notes.push(
        `${place(line)} stays on the order, and what arrives is free stock. ${plainRefusalSentence(error) ?? 'The order did not take the change; open it to see why.'}`,
      );
    }
  }
  return notes;
}
