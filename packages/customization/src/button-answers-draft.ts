import { z } from 'zod';

import {
  createdLists,
  type DocumentGenerationDeclaration,
} from '../../canonical-model/src/document-generation-schema.js';
import {
  DeclareDocumentGenerationSchema,
  type DeclareDocumentGeneration,
} from './document-generation.js';

/**
 * OUTSIDE-1-A5: what the answers of a choice become that a button copies
 * already. A company adds an answer first; then it says its partner here. The
 * button, what it makes and who may press it stay as they are.
 */
export const ButtonAnswers = z.strictObject({
  button: z.string().min(1).max(180),
  /** The copied choice of the new record or of its line. */
  to: z.string().min(1).max(180),
  map: z
    .array(
      z.strictObject({
        from: z.string().min(1).max(180),
        to: z.string().min(1).max(180),
      }),
    )
    .max(100),
});

interface Answer {
  readonly id: string;
  readonly label: string;
}
export interface AnswerButton {
  readonly button: string;
  readonly source: string;
  readonly label: string;
  readonly description: string;
  readonly from: string;
  readonly to: string;
  readonly toLabel: string;
  /** Each answer and what it becomes now; none for one that was added. */
  readonly answers: readonly (Answer & { readonly now?: string })[];
  readonly into: readonly Answer[];
}

type Row = Readonly<Record<string, unknown>>;

export function answerButtons(source: unknown): AnswerButton[] {
  const design = (source ?? {}) as {
    readonly entities?: readonly Row[];
    readonly fields?: readonly Row[];
    readonly documentGenerations?: readonly DocumentGenerationDeclaration[];
  };
  const field = (id: string) =>
    design.fields?.find((one) => one.fieldId === id);
  const answers = (id: string): Answer[] =>
    (
      ((field(id)?.fieldType as Row | undefined)?.options ??
        []) as readonly Row[]
    ).map((one) => ({ id: String(one.optionId), label: String(one.label) }));
  return (design.documentGenerations ?? []).flatMap((one) => {
    const { target } = one;
    if (target.kind !== 'create') return [];
    const type = design.entities?.find(
      ({ entityId }) => entityId === one.sourceEntityId,
    )?.label;
    return [
      ...target.header,
      ...createdLists(target).flatMap(({ map }) => map),
    ].flatMap(({ from, to, options }) =>
      options
        ? [
            {
              button: one.operationId,
              source: one.sourceEntityId,
              label: one.label,
              description: `${String(type ?? one.sourceEntityId)} · ${one.label} · ${String(field(from)?.label ?? from)}`,
              from,
              to,
              toLabel: String(field(to)?.label ?? to),
              answers: answers(from).map((answer) => {
                const now = options.find((pair) => pair.from === answer.id)?.to;
                return { ...answer, ...(now && { now }) };
              }),
              into: answers(to),
            },
          ]
        : [],
    );
  });
}

export function draftButtonAnswers(
  buttons: readonly AnswerButton[],
  { button, to, map }: z.infer<typeof ButtonAnswers>,
): DeclareDocumentGeneration {
  const found = buttons.find((one) => one.button === button && one.to === to);
  if (!found) throw new Error('Choose a listed button and choice.');
  const open = found.answers.filter(
    (one) => !map.some(({ from }) => from === one.id),
  );
  if (open.length)
    throw new Error(
      `Say what ${open.map((one) => `“${one.label}”`).join(', ')} becomes in ${found.toLabel}: ${found.into.map((one) => one.label).join(', ')}.`,
    );
  return DeclareDocumentGenerationSchema.parse({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: found.label,
    source: found.source,
    target: {
      kind: 'answers',
      button: found.button,
      answers: [{ from: found.from, to: found.to, map }],
    },
  });
}
