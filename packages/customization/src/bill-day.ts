import { documentGenerationsOf } from '../../canonical-model/src/document-generation.js';
import { documentGenerationProblem } from '../../canonical-model/src/index.js';
import {
  normalizeApplicationPackage,
  VersionedNormalizedApplicationPackageSchema,
  type VersionedNormalizedApplicationPackage,
} from '../../canonical-model/src/index.js';
import {
  DeclareDocumentGenerationSchema,
  type DeclareDocumentGeneration,
} from './document-generation.js';

/**
 * PICK-1: who types the day of a bill (`MAKE_BILL`, the choice `day`): somebody,
 * before it is issued, or nobody, and the bill has the day on which it is made.
 * One listed button at a time; what it bills does not change.
 */
export interface BillDayButton {
  readonly button: string;
  readonly source: string;
  readonly label: string;
  readonly description: string;
  readonly now: 'press' | 'asked';
}

export function billDayButtons(source: unknown): BillDayButton[] {
  const parsed = VersionedNormalizedApplicationPackageSchema.safeParse(source);
  const def = (
    parsed.success ? parsed.data : normalizeApplicationPackage(source)
  ) as VersionedNormalizedApplicationPackage;
  return documentGenerationsOf(def).flatMap((button) => {
    const { target } = button;
    if (target.kind !== 'bill') return [];
    const dated = { ...target, dated: 'pressDay' as const };
    return documentGenerationProblem(def, { ...button, target: dated }) === null
      ? [
          {
            button: button.operationId,
            source: button.sourceEntityId,
            label: button.label,
            description: `${def.entities.find((e) => e.entityId === button.sourceEntityId)?.label ?? button.sourceEntityId} · ${button.label}`,
            now: target.dated ? ('press' as const) : ('asked' as const),
          },
        ]
      : [];
  });
}

/** What the form, the approver and the assistant read. */
export const billDaySentence = (button: string, press: boolean): string =>
  press
    ? `A bill that “${button}” makes has the day on which it is made, as the company counts days. Nobody has to type it. It can still be changed until the bill is issued, and a draft that is there already keeps what it has.`
    : `The day of a bill that “${button}” makes is empty again until somebody types it. It has to be there before the bill is issued. A draft that is there already keeps what it has.`;

export function draftBillDay(
  buttons: readonly BillDayButton[],
  wanted: { readonly button: string; readonly day: 'press' | null },
): DeclareDocumentGeneration {
  const found = buttons.find((one) => one.button === wanted.button);
  if (!found)
    throw new Error('Choose a listed button that drafts a bill of a record.');
  if (found.now === (wanted.day ?? 'asked'))
    throw new Error(
      `“${found.label}” already does that. Choose the other one.`,
    );
  return DeclareDocumentGenerationSchema.parse({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: found.label,
    source: found.source,
    target: { kind: 'dated', button: found.button, day: wanted.day },
  });
}
