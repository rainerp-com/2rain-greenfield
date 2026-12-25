/**
 * AI-NEW-RECORD-1: one set of choices of the signed-in Builder's "New record
 * with lines", written twice: as the form posts them (`typed`) and as a model
 * answers the drafting tool (`asSelection`). A scripted model only: no key, no
 * network, no spend.
 */
import type { StaffLineValueType } from '../../packages/canonical-model/src/record-members.js';
import {
  DRAFT_CUSTOMIZATION_TOOL,
  type DraftingModel,
  type LinkedDocumentChoice,
} from '../../packages/customization/src/index.js';

export interface TypedDocument {
  readonly label: string;
  readonly fieldType: StaffLineValueType;
  readonly document: LinkedDocumentChoice;
}

/** The typed choices in the words of the drafting tool. */
export function asSelection({ label, fieldType, document }: TypedDocument) {
  const { stock, ...rest } = document;
  return {
    kind: 'linkedDocument',
    label,
    valueType: fieldType,
    ...rest,
    ...(stock !== undefined && {
      stock: stock === true ? 'take' : stock === 'withCost' ? 'valued' : stock,
    }),
  };
}

type Turn = Parameters<DraftingModel['next']>[0];

/** Answers each turn with the next selection; `turns` holds what it was told. */
export function selectionModel(
  answers: readonly unknown[],
  turns: Turn[] = [],
): DraftingModel {
  let index = 0;
  return {
    modelId: 'new-record-scripted',
    next(turn) {
      turns.push(structuredClone(turn) as Turn);
      const selection = answers[Math.min(index, answers.length - 1)];
      index += 1;
      return Promise.resolve({
        text: '',
        toolCalls: [
          {
            id: `c${String(index)}`,
            name: DRAFT_CUSTOMIZATION_TOOL,
            input: { kind: 'changeSet', selection },
          },
        ],
      });
    },
  };
}
