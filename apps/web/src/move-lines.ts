import {
  isLineMove,
  MOVE_BACK,
  MOVED_INTO,
  MOVED_LINES,
  MOVED_NAME,
  NEW_RECORD,
} from '../../../packages/canonical-model/src/line-move.js';
import type { DocumentGenerationDeclaration } from '../../../packages/canonical-model/src/document-generation-schema.js';
import type { SurfaceComposition } from '../../../packages/canonical-model/src/index.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticOperationGateway } from '../../../packages/runtime/src/semantic-operation-gateway.js';

/**
 * LINES-MOVE-1: a button that moves chosen lines asks which, and where they
 * go. The lines are ticked and the record is picked from what the executor
 * offers this person (`previewTaskStep` without an answer); the inputs are the
 * page's own, as those of Take are (`take-quantities.ts`), so no published
 * design declares them. The review and the confirmed step work it out again.
 */
type Action = SurfaceComposition['actions'][number];
type Input = Action['inputs'][number];
type Typed = Readonly<Record<string, string>>;
/** What the form picks from: one of a list, or with `many` any number. */
export interface MoveOffers {
  readonly note: string;
  readonly inputs: Readonly<
    Record<
      string,
      {
        readonly many: boolean;
        readonly options: readonly {
          readonly value: string;
          readonly label: string;
          readonly stop?: string;
        }[];
      }
    >
  >;
}
/** Not a canonical ID, so no declared input can carry it. */
const ASK = 'move-lines.';
const LINES = `${ASK}${MOVED_LINES}`;
const INTO = `${ASK}${MOVED_INTO}`;
const NAME = `${ASK}${MOVED_NAME}`;
const asks = (action: Action, inputId: string) =>
  action.inputs.some((input) => (input.inputId as string) === inputId);

/** The declared button this one-step action presses, if it moves lines. */
const buttonOf = (view: RequestRuntimeView, operationId: string) =>
  (
    view.projections.surface.payload as {
      documentGenerations?: readonly DocumentGenerationDeclaration[];
    }
  ).documentGenerations?.find(
    (one) => one.operationId === operationId && isLineMove(one),
  );
export const movesLines = (view: RequestRuntimeView, operationId: string) =>
  !!buttonOf(view, operationId);

/** The step's action with what it asks; null for every other step. */
export async function offerMoveLines(
  view: RequestRuntimeView,
  gateway: Pick<SemanticOperationGateway, 'previewTaskStep'>,
  action: Action,
  company: string | null,
  record: { readonly recordId: string; readonly revision: number },
): Promise<{
  action: Action;
  inputs: Record<string, string>;
  offers?: MoveOffers;
} | null> {
  const [step, ...others] = action.steps;
  if (!step || others.length || action.inputs.length || action.rows || !company)
    return null;
  if (!buttonOf(view, step.operation.targetId)) return null;
  const preview = await gateway
    .previewTaskStep(view, step.operation.targetId, {
      recordId: record.recordId,
      expectedRevision: record.revision,
      company,
    })
    .catch(() => null);
  const offer = preview?.kind === 'refused' ? preview.lineMove : undefined;
  // Nothing to choose from: the page says why, and so does its review.
  if (!offer)
    return {
      action: {
        ...action,
        description:
          preview?.kind === 'refused'
            ? preview.message
            : 'The lines could not be read just now. Open this again.',
      },
      inputs: {},
    };
  const into = [
    { value: NEW_RECORD, label: 'Into a new one' },
    ...offer.records.map(({ id, label }) => ({ value: id, label })),
    ...(offer.back ? [{ value: MOVE_BACK, label: offer.back.label }] : []),
  ];
  const input = (
    inputId: string,
    label: string,
    required: boolean,
    orderKey: number,
  ) => ({
    inputId: inputId as Input['inputId'],
    label,
    type: 'text' as const,
    required,
    orderKey,
  });
  return {
    action: {
      ...action,
      inputs: [
        input(LINES, 'Which lines?', false, 10),
        input(INTO, 'Where do they go?', true, 20),
        ...(offer.name === null
          ? []
          : [
              input(
                NAME,
                `Name of the new one, if they go into a new one${offer.name ? ` (this one is ${offer.name})` : ''}`,
                false,
                30,
              ),
            ]),
      ],
    },
    inputs: {},
    offers: {
      note: offer.records.length
        ? 'Tick the lines and choose where they go. Nothing moves before you have read what goes along and what stays, and said yes.'
        : 'Tick the lines. There is no other open record that agrees with this one, so they can go into a new one. Nothing moves before you have read what goes along and what stays, and said yes.',
      inputs: {
        [LINES]: {
          many: true,
          options: offer.lines.map(({ id, label, stop }) => ({
            value: id,
            label,
            ...(stop !== null && { stop }),
          })),
        },
        [INTO]: { many: false, options: into },
      },
    },
  };
}

/** What is still to be said, by input. */
export function moveLinesProblems(
  action: Action,
  typed: Typed,
): ReadonlyMap<string, string> {
  const problems = new Map<string, string>();
  if (!asks(action, LINES) || typed[INTO] === MOVE_BACK) return problems;
  if (!typed[LINES]) problems.set(LINES, 'Tick at least one line.');
  if (typed[INTO] === NEW_RECORD && asks(action, NAME) && !typed[NAME])
    problems.set(NAME, 'Give the new one a name.');
  return problems;
}

/** What the step is asked, exactly as it was reviewed; null: another step. */
export function moveLinesAnswers(
  action: Action,
  typed: Typed,
): Readonly<Record<string, string>> | null {
  if (!asks(action, LINES)) return null;
  const into = typed[INTO] ?? '';
  const name = into === NEW_RECORD ? typed[NAME] : '';
  return {
    [MOVED_LINES]:
      into === MOVE_BACK
        ? ''
        : (typed[LINES] ?? '')
            .split(',')
            .map((one) => one.trim())
            .filter(Boolean)
            .join(','),
    [MOVED_INTO]: into,
    ...(name && { [MOVED_NAME]: name }),
  };
}

/** The choices by name, as the review repeats them. */
export function moveLinesShown(
  offers: MoveOffers,
  typed: Typed,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(offers.inputs).map(([inputId, { options }]) => [
      inputId,
      inputId === LINES && typed[INTO] === MOVE_BACK
        ? 'Those of the last move'
        : (typed[inputId] ?? '')
            .split(',')
            .map((one) => one.trim())
            .filter(Boolean)
            .map((one) => options.find((o) => o.value === one)?.label ?? one)
            .join(', '),
    ]),
  );
}
