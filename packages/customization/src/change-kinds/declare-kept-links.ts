import { z } from 'zod';
import {
  MAX_KEPT_LINKS,
  endingLinks,
} from '../../../canonical-model/src/kept-records.js';
import { applyKeptLinks } from '../apply/declare-kept-links.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type the owner built, and the links that may outlast a record. */
export interface KeptLinksOffer {
  readonly entityId: string;
  readonly label: string;
  readonly links: readonly { readonly id: string; readonly label: string }[];
}

/**
 * JOB-RIGHT-1. The persisted member (and the drafter input: the model emits it
 * as is). It states every link that stays: none takes the rule off.
 */
export const KeptLinksPatch = z.strictObject({
  kind: z.literal('declareKeptLinks'),
  entity: draftId,
  links: z.array(draftId).max(MAX_KEPT_LINKS),
});

type Row = Record<string, unknown>;
export function keptLinksOffers(
  definition: Readonly<Record<string, unknown>>,
): KeptLinksOffer[] {
  const entities = (definition.entities ?? []) as readonly Row[];
  const nameOf = (id: unknown) =>
    String(entities.find((e) => e.entityId === id)?.label ?? id);
  return entities
    .filter((entity) => entity.lifecycle !== 'retired')
    .flatMap((entity) => {
      const entityId = String(entity.entityId);
      const links = endingLinks(definition, entityId).map((relation) => {
        const source = (relation.sourceEntity as Row).targetId;
        const id = String(relation.relationId);
        const local = String(source).split(':entity.')[1] ?? '';
        const name = (id.split(':relation.')[1] ?? id)
          .replace(`${local}_`, '')
          .replaceAll('_', ' ');
        // The lines of a record are named with the record they belong to.
        const parent = ((definition.relations ?? []) as readonly Row[]).find(
          (r) =>
            r.ownership === 'parentScopedChild' &&
            (r.sourceEntity as Row).targetId === source,
        );
        const of = parent
          ? `, ${nameOf((parent.targetEntity as Row).targetId)}`
          : '';
        return { id, label: `${nameOf(source)}${of} (${name})` };
      });
      return links.length
        ? [{ entityId, label: String(entity.label), links }]
        : [];
    })
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const keptLinksKind = defineChangeKind({
  kind: 'declareKeptLinks',
  upgrade: true,
  takenOff: { holds: ['check'] },
  refusal: {
    code: 'CUSTOMIZE_KEPT_LINKS_INVALID',
    repairable: true,
    rules: [
      'declareKeptLinks names a listed record type you built and the listed links that stay when a record of it is archived; no link at all takes the rule off again. A record type that is booked, and a link that a posting, a stock slip, a count, a linked step or a rule on an action rests on, is not listed. It is refused when it changes nothing.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'keptLinksOffers', offers: keptLinksOffers },
  apply: (authored, patch) => applyKeptLinks(authored, patch),
  drafter: {
    input: KeptLinksPatch,
    guidance:
      'Use declareKeptLinks when a record type people choose from must be able to end without its old work. That is "a labour type is no longer offered" or "a course we no longer give". Archiving a record of the type is then allowed while the records behind the listed links still name it; those keep it, with its name and what they read from it, and can still be edited, and nobody can choose it for a new one. Restore offers it again. links is the whole list of listed link IDs that stay; an empty list takes the rule off. Publishing adds no permissions and archives nothing by itself.',
    examples: [
      {
        kind: 'declareKeptLinks',
        entity: 'northstar.app:entity.custom_example',
        links: ['northstar.app:relation.custom_example_parts_example'],
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      `No longer offered, old records keep it: “${label}”`,
    fields: [
      {
        name: 'links',
        label:
          'Can be archived (no longer offered) while these still name it. They keep it; nobody can choose it for a new one. None ticked: it cannot be archived while something names it',
        control: 'checkboxes',
        options: (offer) =>
          (offer as KeptLinksOffer).links.map((link) => ({
            value: link.id,
            label: link.label,
          })),
      },
    ],
    offerInput: (offer) => ({ entity: (offer as KeptLinksOffer).entityId }),
    offerLabel: (offer) => (offer as KeptLinksOffer).label,
    listed: true,
  },
});
