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
  refusal: {
    code: 'CUSTOMIZE_PERMISSION_BY_NAME_INVALID',
    repairable: false,
    rules: [
      'A permission given by name is a viewing (read) permission of a record type or block you built. Choose a listed permission. It is refused when the permission is not listed, is retired, is not a viewing permission, already has the chosen mark, or is one that is always given by name (such as reading cost rates).',
    ],
  },
  targets: { key: 'permissionByNameOffers', offers: byNameOffers },
  apply: (authored, patch) => applyPermissionByName(authored, patch),
  drafter: {
    input: PermissionByNamePatch,
    guidance: `Choose who sees something you built that not everyone should see (pay, cost or private notes). mark byName: ${BY_NAME_SENTENCE} The owner and any role that names the permission keep it. mark all: every role with all permissions sees it again. Only listed viewing permissions of things you built; it never gives anyone a new permission and never changes a role that names the permission.`,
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
                  label: 'Also everyone with a full role',
                },
              ]
            : [
                {
                  value: 'byName',
                  label:
                    'Only people given it by name (people with full roles will not see it until it is given to them by name)',
                },
              ],
      },
    ],
    offerInput: (offer) => ({
      permission: (offer as PermissionByNameOffer).permissionId,
    }),
    offerLabel: (offer) => (offer as PermissionByNameOffer).label,
  },
});
