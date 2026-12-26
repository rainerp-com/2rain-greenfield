/**
 * PARTS-BY-SECTION-1: the page on which a saved line goes to another record
 * its parts are for: its address and words. Its markup is in the component
 * registry (`lineMoveBody`); what may move is the server's decision
 * (`line-cost-move.ts` of the provider).
 */
import {
  lineStockBindings,
  lineCostSetters,
} from '../../../packages/canonical-model/src/line-stock.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';

export const LINE_MOVE_PARAMETER = 'moveLine';

interface Side {
  readonly recordId: string;
  readonly label: string;
}
interface LineOf {
  readonly line: string | null;
  readonly company: string;
  readonly record: Side & { readonly entityId: string };
  readonly partEntity: string;
  readonly from: Side | null;
}
export type LineMoveAnswer =
  | {
      readonly kind: 'refused';
      readonly reason: string;
      readonly sentence?: string;
    }
  | (LineOf & { readonly kind: 'choose'; readonly choices: readonly Side[] })
  | (LineOf & {
      readonly kind: 'preview';
      readonly to: Side;
      readonly day: string;
      readonly cost:
        | readonly { readonly currency: string; readonly amount: string }[]
        | null;
      readonly waiting: number;
      readonly confirmation: {
        readonly token: string;
        readonly digest: string;
      };
    })
  | (LineOf & { readonly kind: 'moved'; readonly to: Side });

export interface LineMoveAsk {
  readonly entityId: string;
  readonly lineId: string;
  readonly to: string | null;
}
export interface LineMovePageGateway {
  preview(view: never, ask: LineMoveAsk): Promise<LineMoveAnswer>;
  confirm(
    view: never,
    ask: LineMoveAsk & {
      readonly token: string;
      readonly digest: string;
      readonly requestKey: string;
    },
  ): Promise<LineMoveAnswer>;
}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

/** The page's own address; each value may be given once. */
export function readLineMoveAsk(url: URL): LineMoveAsk | null {
  const one = (name: string) => {
    const all = url.searchParams.getAll(name);
    return all.length > 1 ? undefined : (all[0] ?? '');
  };
  const lineId = one(LINE_MOVE_PARAMETER);
  const entityId = one('type');
  const to = one('to');
  return lineId !== undefined &&
    UUID.test(lineId) &&
    entityId !== undefined &&
    /^[a-z0-9_.-]{1,120}:entity\.[a-z0-9_.-]{1,120}$/u.test(entityId) &&
    to !== undefined &&
    (to === '' || UUID.test(to))
    ? { entityId, lineId, to: to || null }
    : null;
}

export function lineMoveHref(ask: LineMoveAsk): string {
  return `/?${new URLSearchParams({
    [LINE_MOVE_PARAMETER]: ask.lineId,
    type: ask.entityId,
    ...(ask.to && { to: ask.to }),
  }).toString()}`;
}

/** The words of the button of these lines; null where the design has none. */
export function lineMoveLabel(
  view: RequestRuntimeView,
  lineEntityId: string,
): string | null {
  const catalog = view.projections.operation.payload;
  if (!lineCostSetters(catalog).size) return null;
  const setBy = lineStockBindings(catalog).find(
    ({ binding }) => binding.host.lineEntity === lineEntityId,
  )?.binding.host.costFor?.setBy;
  return (
    parsePinnedOperationCatalog(catalog).find(
      (op) => op.operationId === setBy && op.lifecycle === 'active',
    )?.label ?? null
  );
}

export const LINE_MOVE_REFUSALS: Readonly<Record<string, string>> = {
  unavailable: 'Lines of this kind cannot be moved to another record.',
  notFound: 'That line does not exist, or you cannot open its record.',
  notAllowed: 'You need the right to edit this line to move it.',
  archived: 'This line was removed, so it cannot be moved.',
  otherRecord:
    'That one does not belong to the same record, or you cannot open it. Nothing was changed.',
  already: 'The line stands there already. Nothing was changed.',
  state:
    'This line cannot be changed at the stage its record is in. Nothing was changed.',
  changed: 'Something changed since you looked. Nothing was moved.',
};

const longDay = (day: string) =>
  new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));

/** What a yes does, every effect in one sentence. */
export function lineMoveEffects(
  answer: Extract<LineMoveAnswer, { kind: 'preview' }>,
): readonly string[] {
  const { from, to, cost, waiting } = answer;
  const day = longDay(answer.day);
  const money = cost?.map((c) => `${c.currency} ${c.amount}`).join(' and ');
  const goes = from
    ? `leaves ${from.label} and comes to ${to.label}`
    : `comes to ${to.label}`;
  return [
    cost === null
      ? `What its parts have cost ${goes}. The amount is not shown to you.`
      : money
        ? `${money}, what its parts have cost so far, ${goes}.`
        : `Its parts have cost nothing yet. What they cost from now on counts for ${to.label}.`,
    ...(waiting
      ? [
          `${waiting === 1 ? '1 movement of it is' : `${String(waiting)} movements of it are`} not posted yet. ${waiting === 1 ? 'Its' : 'Their'} cost follows the line.`,
        ]
      : []),
    `It counts from ${day}. The months before stay as they are.`,
    `What comes back or costs more later counts for ${to.label}.`,
    `Nothing is posted: the cost stays on ${answer.record.label} in the books. Bills that were made do not change.`,
  ];
}
