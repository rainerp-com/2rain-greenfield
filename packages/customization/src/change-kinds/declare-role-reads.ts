import { z } from 'zod';
import {
  forApp,
  hideableFields,
  markedUpPrices,
  personLinks,
  restrictableRoles,
  roleReadsOf,
} from '../../../canonical-model/src/role-reads.js';
import {
  bindRecordTrees,
  RECORD_TREE_LEVELS,
} from '../../../canonical-model/src/record-tree.js';
import { applyRoleReads } from '../apply/declare-role-reads.js';
import { relationLabels } from '../relation-labels.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Choice {
  readonly id: string;
  readonly label: string;
}
/** One role and one record type, with what may be kept from the role. */
export interface RoleReadsOffer {
  readonly roleKey: string;
  readonly roleLabel: string;
  readonly entity: string;
  readonly label: string;
  readonly fields: readonly Choice[];
  /** Links to a person who can sign in. */
  readonly people: readonly Choice[];
  /** Trees in which a record of the type stands in another. */
  readonly trees: readonly Choice[];
  /** Prices made of a cost and a mark-up. */
  readonly prices: readonly Choice[];
  /** What is kept from it now. */
  readonly hidden: readonly string[];
  /** The prices it sees now without the right to see the cost. */
  readonly shown: readonly string[];
  readonly ownBy?: string;
  readonly ownUnder?: string;
}

const stableRole = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u);
/**
 * READ-SCOPE-1. The persisted member, and the drafter's input as it is. It
 * states all that is kept from one role on one record type; nothing chosen
 * gives everything back.
 */
export const RoleReadsPatch = z.strictObject({
  kind: z.literal('declareRoleReads'),
  roleKey: stableRole,
  entity: draftId,
  /** Fields the company added to the type, which the role no longer sees. */
  hiddenFields: z.array(draftId).max(64),
  /** The link to a person: the role sees only records that name that person. */
  ownBy: draftId.optional(),
  /** RECORD-TREE-6: a tree in which what is the role's own passes down. */
  ownUnder: draftId.optional(),
  /** Prices made of a cost and a mark-up that the role sees without the cost. */
  shownPrices: z.array(draftId).max(64).optional(),
});

type Row = Record<string, unknown>;
export function roleReadsOffers(
  definition: Readonly<Record<string, unknown>>,
): RoleReadsOffer[] {
  const roles = restrictableRoles(definition);
  if (roles.length === 0) return [];
  const nameOfLink = relationLabels(definition as Row);
  const now = roleReadsOf(definition);
  const trees = bindRecordTrees(definition);
  const types = ((definition.entities ?? []) as readonly Row[])
    .filter((entity) => entity.lifecycle !== 'retired')
    .map((entity) => {
      const id = String(entity.entityId);
      const made = new Set(
        markedUpPrices(definition, id).map(({ fieldId }) => fieldId as string),
      );
      const priced = new Set([
        ...made,
        ...now
          .filter((one) => one.entityId === id)
          .flatMap((one) => one.shownFieldIds ?? []),
      ]);
      return {
        entity: id,
        label: String(entity.label),
        fields: hideableFields(definition, id).map(({ fieldId, label }) => ({
          id: fieldId,
          label,
        })),
        prices: hideableFields(definition, id)
          .filter(({ fieldId }) => priced.has(fieldId))
          .map(({ fieldId, label }) => ({ id: fieldId, label })),
        people: id.includes(':entity.custom_')
          ? personLinks(definition, id).map((link) => ({
              id: link,
              label: nameOfLink(link),
            }))
          : [],
        trees: id.includes(':entity.custom_')
          ? trees
              .filter(({ links }) => links.some(({ from }) => from === id))
              .map(({ treeId, label }) => ({ id: treeId, label }))
          : [],
      };
    })
    .filter(
      ({ fields, people, trees: stands }) =>
        fields.length || people.length || stands.length,
    );
  return roles
    .flatMap((role) =>
      types.map((type): RoleReadsOffer => {
        const entry = now.find(
          (one) => one.roleKey === role.roleKey && one.entityId === type.entity,
        );
        return {
          roleKey: role.roleKey,
          roleLabel: role.label,
          ...type,
          ...(forApp(definition, role.roleKey) && { people: [] }),
          hidden: entry?.hiddenFieldIds ?? [],
          shown: entry?.shownFieldIds ?? [],
          ...(entry?.ownRelationId && { ownBy: entry.ownRelationId }),
          ...(entry?.ownTreeId && { ownUnder: entry.ownTreeId }),
        };
      }),
    )
    .filter(({ fields, people }) => fields.length || people.length)
    .sort(
      (a, b) =>
        a.roleLabel.localeCompare(b.roleLabel) ||
        a.label.localeCompare(b.label),
    );
}

export const roleReadsKind = defineChangeKind({
  kind: 'declareRoleReads',
  upgrade: true,
  takenOff: { holds: ['right'] },
  refusal: {
    code: 'CUSTOMIZE_ROLE_READS_INVALID',
    repairable: true,
    rules: [
      'declareRoleReads names a listed role, a listed record type of that role, listed fields and, optionally, one listed link to a person and one listed tree. It states everything that is kept from the role on that record type; an empty hiddenFields, no ownBy and no ownUnder gives all of it back. ownUnder needs a record type above this one in the tree on which the same role has an ownBy; add that first or in the same set. shownPrices names listed prices only, and none that is in hiddenFields. It is refused when it changes nothing, and when a printed paper, a rule, an action or another part would still show a hidden field: take the field out of that part first.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'roleReadsOffers', offers: roleReadsOffers },
  apply: (authored, patch) => applyRoleReads(authored, patch),
  drafter: {
    input: RoleReadsPatch,
    guidance:
      'Use declareRoleReads when the owner wants to keep a field from a role, or to let a role see only its own records. For example: "technicians must not see the purchase price", "a technician sees only the jobs they are on". roleKey and entity are one listed pair; hiddenFields lists the field IDs the role no longer sees, on pages, lists, searches, reports, exports and through the assistant, together with everything worked out from them; ownBy is a listed link from that record type to a person, and the role then sees only records, and their lines, that name the signed-in person there. shownPrices lists prices (from prices) that are made of a cost and a mark-up and that this role is to see although it may not see the cost ("technicians may see the selling price, not what it cost us"); the cost, the mark-up and the note of where the price came from stay hidden. ownUnder is one of the listed trees: records that stand under an own record there are own as well ("a mechanic sees the engines of their machines"), and the role may do with them what it may do with its own. Leave it out unless the owner asks for that. State everything that is kept from the role on this record type, also what is kept already (hidden, ownBy, ownUnder) and the prices it is shown already (shown). It gives nobody a right.',
    examples: [
      {
        kind: 'declareRoleReads',
        roleKey: 'technician',
        entity: 'northstar.app:entity.custom_example',
        hiddenFields: ['northstar.app:field.custom_example_purchase_price'],
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `What a role does not see: “${label}”`,
    fields: [
      {
        name: 'hiddenFields',
        label:
          'Fields this role does not see, anywhere (tick everything that is to be hidden; none ticked shows them all)',
        control: 'checkboxes',
        options: (offer) =>
          (offer as RoleReadsOffer).fields.map((field) => ({
            value: field.id,
            label: (offer as RoleReadsOffer).hidden.includes(field.id)
              ? `${field.label} (hidden now)`
              : field.label,
          })),
      },
      {
        name: 'shownPrices',
        label:
          'Selling prices made of a cost that this role sees, although it may not see the cost (the cost, the mark-up and the note of where the price came from stay hidden from it)',
        control: 'checkboxes',
        options: (offer) =>
          (offer as RoleReadsOffer).prices.map((field) => ({
            value: field.id,
            label: (offer as RoleReadsOffer).shown.includes(field.id)
              ? `${field.label} (shown now)`
              : field.label,
          })),
      },
      {
        name: 'ownBy',
        label:
          'This role sees only the records, with their lines, that name the signed-in person as (leave empty for all records)',
        control: 'select',
        options: (offer) =>
          (offer as RoleReadsOffer).people.map((link) => ({
            value: link.id,
            label:
              (offer as RoleReadsOffer).ownBy === link.id
                ? `${link.label} (chosen now)`
                : link.label,
          })),
      },
      {
        name: 'ownUnder',
        label: `And those that stand under a record of their own in this tree, up to ${String(RECORD_TREE_LEVELS)} levels down: the role sees them and may do with them what it may do with its own, such as change or archive them (leave empty to pass nothing down)`,
        control: 'select',
        options: (offer) =>
          (offer as RoleReadsOffer).trees.map((tree) => ({
            value: tree.id,
            label:
              (offer as RoleReadsOffer).ownUnder === tree.id
                ? `${tree.label} (chosen now)`
                : tree.label,
          })),
        shown: (offer) => (offer as RoleReadsOffer).trees.length > 0,
      },
    ],
    offerInput: (offer) => ({
      roleKey: (offer as RoleReadsOffer).roleKey,
      entity: (offer as RoleReadsOffer).entity,
    }),
    offerLabel: (offer) => {
      const { label, roleLabel } = offer as RoleReadsOffer;
      return `${roleLabel}: ${label}`;
    },
    listed: true,
  },
});
