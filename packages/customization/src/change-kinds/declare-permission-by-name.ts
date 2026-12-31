import { z } from 'zod';
import {
  BY_NAME_SENTENCE,
  applyPermissionByName,
  byNameOffers,
} from '../apply/declare-permission-by-name.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A viewing permission of something the owner built, with its current mark. */
export interface PermissionByNameOffer {
  readonly permissionId: string;
  readonly label: string;
  /** True when it is already given by name only. */
  readonly byName: boolean;
  /** Every permission the mark covers, by label (owner ruling 4). */
  readonly covers: readonly string[];
}

/**
 * LABOUR-COST-1 part 1. The persisted member, and the drafter input (the
 * model emits it as is): `byName` marks the viewing permission given by name
 * only, `all` removes the mark so every role with all permissions holds it.
 */
export const PermissionByNamePatch = z.strictObject({
  kind: z.literal('declarePermissionByName'),
  permission: draftId,
  mark: z.enum(['byName', 'all']),
});

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const permissionByNameKind = defineChangeKind({
  kind: 'declarePermissionByName',
  upgrade: true,
  takenOff: { holds: ['right'] },
  refusal: {
    code: 'CUSTOMIZE_PERMISSION_BY_NAME_INVALID',
    repairable: false,
    rules: [
      'Choose the viewing (read) permission of a record type you built; the mark covers every permission of that record type, of its lines and of the stock slip and return types its stock links made (view, add, change, archive, restore, its moves, its bookings view, take from stock and put back). It is refused when the permission is not listed, is retired, is not the viewing permission of a record type you built (a lines table is covered by its record type), or already has the chosen mark. Only a person who holds every permission an unmark opens may author the unmark.',
    ],
  },
  targets: { key: 'permissionByNameOffers', offers: byNameOffers },
  apply: (authored, patch) => applyPermissionByName(authored, patch),
  drafter: {
    input: PermissionByNamePatch,
    guidance: `Choose who may see and work with a record type you built that not everyone should (pay, cost or private notes). The member names the record type's viewing permission; the mark covers all of its permissions, its lines' and those of its stock slips and returns. mark byName: ${BY_NAME_SENTENCE} People who already hold a role with all permissions lose them when it goes live. The owner and any role that names a permission keep it. mark all: nobody gains anything when it goes live; a person given a role with all permissions from then on holds them. Only a person who holds every one of those permissions may author mark all. Only listed viewing permissions of record types you built; it never gives anyone a new permission and never changes a role that names the permission.`,
    examples: [
      {
        kind: 'declarePermissionByName',
        permission: 'northstar.app:permission.custom_example_read',
        mark: 'byName',
      },
    ],
  },
  builder: {
    reviewLabel: () => 'Who sees it',
    fields: [
      {
        name: 'mark',
        label: 'Who sees it',
        control: 'select',
        required: true,
        options: (offer) =>
          (offer as PermissionByNameOffer).byName
            ? [
                {
                  value: 'all',
                  label:
                    'Also everyone given a full role from now on (nobody gains it when this goes live)',
                },
              ]
            : [
                {
                  value: 'byName',
                  label:
                    'Only people given it by name (people with full roles lose it when this goes live and will not see, add, change or archive these records until they are given it by name)',
                },
              ],
      },
    ],
    offerInput: (offer) => ({
      permission: (offer as PermissionByNameOffer).permissionId,
    }),
    offerLabel: (offer) => {
      const { label, covers } = offer as PermissionByNameOffer;
      return covers.length > 1
        ? `${label} (covers ${covers.join(', ')})`
        : label;
    },
  },
});
