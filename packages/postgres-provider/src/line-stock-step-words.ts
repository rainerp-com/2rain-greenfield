/**
 * TAKE-OFFER-1: the refusal of a Take or Put back at the wrong step names the
 * steps by their labels in the release ("Parts can be taken only while the
 * Job is Open."). Words only: the step check itself stays in the draft. A
 * state or record type is never named by its ID; without every label the
 * sentence names no step.
 */
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';

type Row = Record<string, unknown>;
const rows = (value: unknown): Row[] =>
  Array.isArray(value)
    ? (value.filter((v) => typeof v === 'object' && v !== null) as Row[])
    : [];

export function lineStockStepRefusal(
  view: RequestRuntimeView,
  binding: {
    readonly noun: string;
    readonly host: {
      readonly entity: string;
      readonly takeIn?:
        | { readonly field: string; readonly states: readonly string[] }
        | undefined;
    };
  },
  done: 'taken' | 'put back',
): string {
  const noun = binding.noun.charAt(0).toUpperCase() + binding.noun.slice(1);
  const takeIn = binding.host.takeIn!;
  const surfaces = rows(
    (view.projections.surface.payload as Row | null)?.surfaces,
  );
  const options = rows(
    surfaces
      .flatMap((surface) => rows(surface.fields))
      .find((field) => field.fieldId === takeIn.field)?.options,
  );
  // In the lifecycle's own order, not the order the owner ticked them.
  const words = options
    .filter((option) => takeIn.states.includes(String(option.optionId)))
    .map((option) => String(option.label));
  // A record page is labelled "<record type> detail".
  const page = surfaces.find(
    (surface) =>
      surface.surfaceRole === 'record' &&
      surface.dataSourceQueryId ===
        `${binding.host.entity.replace(':entity.', ':query.')}_get`,
  );
  const type =
    typeof page?.label === 'string'
      ? page.label.replace(/ detail$/u, '')
      : 'record';
  if (words.length !== takeIn.states.length)
    return done === 'taken'
      ? `${noun} can be taken from stock only at a later step of this ${type}.`
      : `${noun} can be put back only at a step where they can be taken.`;
  const steps =
    words.length > 1
      ? `${words.slice(0, -1).join(', ')} or ${words.at(-1)!}`
      : words[0]!;
  return `${noun} can be ${done} only while the ${type} is ${steps}.`;
}
