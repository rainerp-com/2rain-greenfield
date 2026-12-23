import { chargeStagesOf } from '../../canonical-model/src/charge-stages.js';
import { parsePinnedOperationCatalog } from './semantic-operation-gateway.js';
import type { RequestRuntimeView } from './request-runtime-view.js';

type Json = Record<string, unknown>;
const rows = (value: unknown): Json[] =>
  Array.isArray(value) ? (value as Json[]) : [];

export interface ChargeStageRefusal {
  /** The stages that may be charged, by name. */
  readonly allowed: string;
  /** Why not here, and the way on. */
  readonly sentence: string;
  /** No line of actions leads to a stage that may be charged. */
  readonly deadEnd: boolean;
}

const either = (names: readonly string[]) =>
  names.length > 1
    ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)!}`
    : (names[0] ?? 'another stage');

/**
 * BOOKED-STAGES-1 (review B2): whether a record in this stage may be charged
 * by this Generate, and the words when it may not. `null`: it may, or the
 * release limits nothing. The way on is the shortest line of released actions
 * from its stage to one that may be charged. It reads the release only and
 * grants nothing.
 */
export function chargeStageRefusal(
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
  precondition: unknown,
  state: unknown,
): ChargeStageRefusal | null {
  const limit = chargeStagesOf(precondition);
  if (limit === null) return null;
  // A limit this program cannot read, or a stage it cannot tell, is refused.
  if (limit && typeof state === 'string' && limit.states.includes(state))
    return null;
  const { surfaces } = view.projections.surface.payload as {
    readonly surfaces?: unknown;
  };
  const options = rows(
    rows(surfaces)
      .flatMap((surface) => rows(surface.fields))
      .find((field) => field.fieldId === limit?.fieldId)?.options,
  );
  const named = (id: unknown) => {
    const label = options.find((option) => option.optionId === id)?.label;
    return typeof label === 'string' ? `“${label}”` : 'another stage';
  };
  // In the lifecycle's own order: a compiled condition keeps none.
  const place = (id: string) =>
    options.findIndex((option) => option.optionId === id);
  const allowed = either(
    [...(limit?.states ?? [])].sort((a, b) => place(a) - place(b)).map(named),
  );
  const moves = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).flatMap(({ effect, label, lifecycle }) =>
    lifecycle === 'active' &&
    effect.kind === 'transitionStateEffect' &&
    effect.entity.targetId === entityId
      ? [
          {
            from: effect.fromStateId,
            to: effect.toStateId,
            label: `“${label ?? 'the next action'}”`,
          },
        ]
      : [],
  );
  const ways = new Map<unknown, readonly string[]>([[state, []]]);
  let way: readonly string[] | undefined;
  for (const [at, taken] of ways) {
    if (limit?.states.includes(at as string)) {
      way = taken;
      break;
    }
    for (const move of moves)
      if (move.from === at && !ways.has(move.to))
        ways.set(move.to, [...taken, move.label]);
  }
  return {
    allowed,
    deadEnd: !way?.length,
    sentence:
      `Charges are generated only while this record is ${allowed}; it is ${named(state)}. ` +
      (way?.length
        ? `Press ${way.join(', then ')} first, ${way.length > 1 ? 'each ' : ''}with the approval or signature it asks for.`
        : 'No action takes it to such a stage, so its charges can no longer be generated.'),
  };
}
