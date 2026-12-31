import {
  applyTimeCorrections,
  correctionHosts,
  creditsForTime,
  hasTimeCorrections,
} from '../apply/declare-time-corrections.js';
import { defineChangeKind } from './descriptor.js';
import { TimeCorrectionsPatch } from '../clock-patches.js';

/** A record type with time entries, and whether they can be corrected yet. */
export interface TimeCorrectionsOffer {
  readonly entityId: string;
  readonly label: string;
  readonly declared: boolean;
  /** Credit note types that take back lines of the invoice its time is billed
   * onto, without a button for it yet. */
  readonly credits: readonly { readonly id: string; readonly label: string }[];
}

export function timeCorrectionsOffers(
  definition: Readonly<Record<string, unknown>>,
): TimeCorrectionsOffer[] {
  return (
    correctionHosts(definition)
      .map((entity) => ({
        entityId: String(entity.entityId),
        label: String(entity.label),
        declared: hasTimeCorrections(definition, String(entity.entityId)),
        credits: creditsForTime(definition, String(entity.entityId)).map(
          ({ entityId, label }) => ({ id: entityId, label }),
        ),
      }))
      // Nothing is left to add once both are there.
      .filter((offer) => !offer.declared || offer.credits.length > 0)
      .sort((left, right) => left.label.localeCompare(right.label))
  );
}

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const timeCorrectionsKind = defineChangeKind({
  kind: 'declareTimeCorrections',
  upgrade: true,
  // Billed time that was corrected waits for its credit by that button.
  takenOff: {
    holds: ({ credit }) => (credit ? ['right', 'money'] : ['right']),
  },
  refusal: {
    code: 'CUSTOMIZE_TIME_CORRECTIONS_INVALID',
    repairable: true,
    rules: [
      'declareTimeCorrections names a listed record type with time entries. credit names a listed credit note type of that record type; leave it out when none is listed. For a type that can be corrected already (declared), only a credit can be added. It is refused when it adds nothing, or when the page shows the most actions.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'timeCorrectionsOffers', offers: timeCorrectionsOffers },
  brings: (patch) => ({
    entityId: patch.entity,
    acts: [{ action: 'correctTime' }, { action: 'removeTime' }],
  }),
  apply: (authored, patch, { correctedTimeCredit }) =>
    applyTimeCorrections(authored, patch, correctedTimeCredit),
  drafter: {
    input: TimeCorrectionsPatch.omit({ buttons: true }),
    guidance:
      'Use declareTimeCorrections when an owner wants somebody to correct, add or remove clocked time on a record type. For example "fix a forgotten clock-out", "add the hours nobody clocked". It adds one permission, "Correct <Type> time", that nobody receives by itself: no role with all permissions and not the owner; a person holds it only through a role that names it, which is a separate change (saveStaffRole). Every correction needs a reason and is a new version of the entry; the old one stays readable. An issued invoice never changes: more time goes on the next bill, and for less time credit adds the button “Draft a credit for corrected time”, onto a listed credit note type. It does not let people correct their own time without that permission, and it changes no pay rate. The type needs time entries first (addTimeEntries).',
    examples: [
      {
        kind: 'declareTimeCorrections',
        entity: 'northstar.app:entity.custom_example',
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label ? `Correct time on “${label}”` : 'Correct time',
    fields: [
      {
        name: 'credit',
        label:
          'Draft credits for time corrected after it was invoiced onto (none: credit it by hand)',
        control: 'select',
        options: (offer) =>
          (offer as TimeCorrectionsOffer).credits.map((credit) => ({
            value: credit.id,
            label: credit.label,
          })),
      },
    ],
    offerInput: (offer) => ({
      entity: (offer as TimeCorrectionsOffer).entityId,
    }),
    offerLabel: (offer) => {
      const { label, declared } = offer as TimeCorrectionsOffer;
      return declared ? `${label} (add the credit button)` : label;
    },
    listed: true,
  },
});
