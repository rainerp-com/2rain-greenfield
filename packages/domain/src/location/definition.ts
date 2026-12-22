import {
  applyFirstPartyChain,
  type SourcePackage,
} from '../app/first-party-chain.js';

export const LOCATION_NAMESPACE = 'northstar.location' as const;

function ids(namespace: string) {
  return {
    contentCapabilityId: `${namespace}:capability.standard_surface_content`,
    entityIds: {
      location: `${namespace}:entity.location`,
    },
    fieldIds: {
      code: `${namespace}:field.location_code`,
      locationType: `${namespace}:field.location_type`,
      name: `${namespace}:field.location_name`,
      // What the stock held here may be used for, and why it last changed
      // (LOCATIONS): an attribute of the location, never a stock dimension.
      status: `${namespace}:field.location_status`,
      statusChangedAt: `${namespace}:field.location_status_changed_at`,
      statusReason: `${namespace}:field.location_status_reason`,
    },
    moduleId: `${namespace}:module.location`,
    namespace,
    statusOptionIds: {
      damaged: `${namespace}:option.location_status_damaged`,
      inTransit: `${namespace}:option.location_status_in_transit`,
      quarantine: `${namespace}:option.location_status_quarantine`,
      returnPending: `${namespace}:option.location_status_return_pending`,
      usable: `${namespace}:option.location_status_usable`,
    },
  } as const;
}

/**
 * A location's inventory status (LOCATIONS, owner ruling L-A): only stock in a
 * usable location counts as usable or available. Quarantine, damaged, in
 * transit and return pending hold stock that is on hand but not to be sold.
 * Option ids carry the field's name: a type and a status may share a word.
 */
const STATUSES = [
  ['location_status_usable', 'Usable'],
  ['location_status_quarantine', 'Quarantine'],
  ['location_status_damaged', 'Damaged'],
  ['location_status_in_transit', 'In transit'],
  ['location_status_return_pending', 'Return pending'],
] as const;

/**
 * The location types beside a warehouse and a store (owner ruling L-B),
 * appended so the released constraint widens (`widenEnumDomain`, ADR-0064)
 * and no stored type changes meaning.
 */
const WIDENED_TYPES = [
  ['location_type_storage', 'Storage'],
  ['location_type_receiving', 'Receiving'],
  ['location_type_shipping', 'Shipping'],
  ['location_type_quarantine', 'Quarantine'],
  ['location_type_in_transit', 'In transit'],
  ['location_type_scrap', 'Scrap'],
  ['location_type_yard', 'Yard'],
] as const;

const { contentCapabilityId, entityIds, fieldIds, moduleId, statusOptionIds } =
  ids(LOCATION_NAMESPACE);

export const LOCATION_IDS = Object.freeze({
  contentCapabilityId,
  entityIds,
  fieldIds,
  moduleId,
  namespace: LOCATION_NAMESPACE,
  statusOptionIds,
});

/** The same package is mounted under northstar.app or built on its own. */
export function firstPartyLocation(
  namespace: string,
  options: { readonly inventoryStatus?: boolean; readonly hierarchy?: boolean },
): SourcePackage {
  const { fieldIds, entityIds, statusOptionIds } = ids(namespace);
  const entity = entityIds.location;
  const types = [
    ['warehouse', 'Warehouse'],
    ['store', 'Store'],
    ...(options.inventoryStatus ? WIDENED_TYPES : []),
  ] as const;
  const optionId = (local: string) => namespace + ':option.' + local;
  const members: Exclude<
    SourcePackage['members'][number],
    { kind: 'addRecordType' }
  >[] = [];
  const placement: SourcePackage['placement'][number][] = [
    {
      fieldId: fieldIds.code,
      maximumLength: 40,
      resolve: { localId: 'code', authority: 'identifier' },
    },
    {
      fieldId: fieldIds.name,
      resolve: { localId: 'name', authority: 'advisory' },
    },
    {
      fieldId: fieldIds.locationType,
      optionIds: types.map(([key]) => optionId(key)),
    },
  ];
  if (options.inventoryStatus) {
    members.push(
      {
        kind: 'addField',
        entity,
        field: {
          label: 'Inventory status',
          type: 'choice',
          options: STATUSES.map(([, label]) => label),
        },
      },
      {
        kind: 'addField',
        entity,
        field: { label: 'Status reason', type: 'text' },
      },
    );
    placement.push(
      {
        fieldId: fieldIds.status,
        optionIds: STATUSES.map(([key]) => optionId(key)),
        defaultOptionId: statusOptionIds.usable,
      },
      { fieldId: fieldIds.statusReason, maximumLength: 1000 },
    );
  }
  if (options.hierarchy)
    members.push({
      kind: 'addLink',
      entity,
      target: entity,
      label: 'Parent',
      required: false,
    });
  return {
    local: 'location',
    members: [
      {
        kind: 'addRecordType',
        label: 'Location',
        fields: [
          { label: 'Code', type: 'text', required: true, unique: 'everywhere' },
          { label: 'Location name', type: 'text', required: true },
          {
            label: 'Location type',
            type: 'choice',
            required: true,
            options: types.map(([, label]) => label),
          },
        ],
      },
      ...members,
    ],
    placement,
    ...(options.inventoryStatus
      ? {
          recordedAt: {
            fieldId: fieldIds.statusChangedAt,
            label: 'Status changed',
          },
        }
      : {}),
  };
}

/**
 * The complete Location module is definition data. Compiler projections and the
 * generic platform press own storage, queries, operations, surfaces, agent
 * discovery, reporting, policy, verification, and runtime execution.
 */
export function locationModuleDefinition(
  namespace: string = LOCATION_NAMESPACE,
  options: {
    /**
     * A location's inventory status with the reason and time it last
     * changed, and the widened location types (LOCATIONS). Only the product
     * application mounts them; the standalone harness keeps the Location it
     * has always compiled.
     */
    readonly inventoryStatus?: boolean;
    /**
     * The location that contains this one -- a warehouse holding its bins
     * (LOCATIONS slice 2). Chosen when the location is created; a location
     * can only name one that already exists, so the containment never loops.
     */
    readonly hierarchy?: boolean;
  } = {},
): Record<string, unknown> {
  return applyFirstPartyChain(
    namespace,
    firstPartyLocation(namespace, options),
  );
}
