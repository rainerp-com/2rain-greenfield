import {
  valuationQueries,
  valuationSurfaces,
  VALUATION_CAPABILITY_ID,
  withShipmentValuation,
} from '../inventory/valuation.js';
import {
  invoiceWorkspace,
  salesWorkspace,
  salesWorkspaceQueries,
  packingWorkspace,
} from '../sales/workspace.js';
import { journalInquiryQueries } from '../bookkeeping/reports.js';
import { bookkeepingModuleDefinition } from '../bookkeeping/definition.js';
import {
  bookkeepingCompanyWorkspace,
  bookkeepingPostingAccountsWorkspace,
} from '../bookkeeping/workspace.js';
import { integrationHubModuleDefinition } from '../integrations/definition.js';
import { catalogModuleDefinition } from '../catalog/definition.js';
import { priceListWorkspace } from '../catalog/workspace.js';
import { inventoryModuleDefinition } from '../inventory/definition.js';
import { locationModuleDefinition } from '../location/definition.js';
import { partyModuleDefinition } from '../party/definition.js';
import { partyWorkspace } from '../party/workspace.js';
import { purchasingModuleDefinition } from '../purchasing/definition.js';
import { withPurchaseOrderApprovals } from '../purchasing/approvals.js';
import { withApprovalWorkspace } from '../purchasing/approval-workspace.js';
import {
  salesModuleDefinition,
  salesResolvedValues,
} from '../sales/definition.js';
import { orderEntrySurfaces } from './order-entry.js';
import {
  declareLists,
  worklistQueries,
  worklistSurfaces,
} from './list-declarations.js';
import {
  billWorkspace,
  purchasingWorkspace,
  receivingWorkspaceQueries,
} from '../purchasing/workspace.js';
import {
  inventoryDocumentWorkspace,
  stockCountWorkspaceQueries,
} from '../inventory/workspace.js';
import { itemStockWorkspace } from '../inventory/item-stock-workspace.js';
import { locationWorkspace } from '../location/workspace.js';
import { periodLockWorkspace } from '../inventory/period-lock-workspace.js';
import { warehouseSurface } from '../inventory/warehouse-workspace.js';
import { todaySurface } from './today.js';

const version = 'v6' as const;
const normalizationProfileVersion = 'northstar.normalization/v6' as const;

export const APPLICATION_NAMESPACE = 'northstar.app' as const;

const packageId = `${APPLICATION_NAMESPACE}:package.application`;

type CollectionName =
  | 'assertions'
  | 'entities'
  | 'fields'
  | 'operations'
  | 'permissions'
  | 'queries'
  | 'relations'
  | 'stateMachines'
  | 'storageMappings'
  | 'surfaces';

/**
 * THE ORDERED MODULE REGISTRY.
 *
 * Plan §7.2 assigned this to *"the first packet that mounts anything"*, and
 * §7.5's `PUR-1` row repeats it. Before this, `builder.ts` named every module
 * five times over — a factory list, a destructured tuple, a truthiness guard, a
 * hard-coded count in an error string, a re-listed array for module ordering,
 * and a second re-listed array for the capability comparison. Each mount had to
 * find all six and change the number in one of them.
 *
 * Order is the ONLY thing declared here, and it is load-bearing rather than
 * cosmetic: `orderKey` is derived from position, and the compiled navigation
 * tree groups by module in that order.
 */
const MODULE_REGISTRY = Object.freeze([
  Object.freeze({
    create: (namespace: string) =>
      salesModuleDefinition(namespace, `${namespace}:entity.party`),
    moduleName: 'sales',
  }),
  Object.freeze({
    create: (namespace: string) =>
      withPurchaseOrderApprovals(
        purchasingModuleDefinition(namespace, {
          commercialTerms: true,
          payables: true,
        }),
        namespace,
      ),
    moduleName: 'purchasing',
  }),
  Object.freeze({
    // Stock documents recorded like the other documents (INVENTORY-PARITY),
    // and a company's reorder rule (CATALOG-EXTRAS).
    create: (namespace: string) =>
      inventoryModuleDefinition(namespace, {
        companyReorderRule: true,
        listPricingPolicy: true,
        documentEntry: true,
      }),
    moduleName: 'inventory',
  }),
  Object.freeze({
    create: (namespace: string) =>
      partyModuleDefinition(namespace, { salesMasterData: true }),
    moduleName: 'party',
  }),
  Object.freeze({
    // Reorder points, a preferred location and standard costs (REPLENISHMENT);
    // aliases, an inventory policy and a reorder rule (CATALOG-EXTRAS);
    // lead time and preferred supplier for planning (BOM-6a).
    create: (namespace: string) =>
      catalogModuleDefinition(namespace, {
        catalogExtras: true,
        planning: true,
        replenishment: true,
        sellingPrices: true,
      }),
    moduleName: 'catalog',
  }),
  Object.freeze({
    // An inventory status with its reason, and the widened types (LOCATIONS).
    create: (namespace: string) =>
      locationModuleDefinition(namespace, {
        hierarchy: true,
        inventoryStatus: true,
      }),
    moduleName: 'location',
  }),
  Object.freeze({
    // Books by hand (ACCOUNTING-1 slice 1a-ii): ledger operations on a
    // company, the legal-entity record the inventory module declares.
    create: (namespace: string) =>
      bookkeepingModuleDefinition(namespace, {
        entityId: `${namespace}:entity.legal_entity`,
        getQueryId: `${namespace}:query.legal_entity_get`,
      }),
    moduleName: 'bookkeeping',
  }),
  Object.freeze({
    // The one Connections module (INT-1a, INTEGRATIONS design read amendment
    // 2), mounted empty: later INT packets declare its screens one at a time.
    create: (namespace: string) => integrationHubModuleDefinition(namespace),
    moduleName: 'integration_hub',
  }),
] as const);

/**
 * The menu group names an office person reads (LOOP-1), where a module's own
 * name is a developer's: the composed application's alone, so each module and
 * its standalone release keep theirs.
 */
const COMPOSED_MODULE_LABELS: Readonly<Record<string, string>> = Object.freeze({
  inventory: 'Stock',
  party: 'Contacts',
  // A one-destination group is shown as that destination: its plain name.
  location: 'Locations',
  integration_hub: 'Connections',
});

/** Each menu group's icon (LOOK-1), from the language's closed icon set. */
const COMPOSED_MODULE_ICONS: Readonly<Record<string, string>> = Object.freeze({
  sales: 'tag',
  purchasing: 'cart',
  inventory: 'boxes',
  party: 'users',
  catalog: 'box',
  location: 'location',
  bookkeeping: 'calculator',
  integration_hub: 'settings',
});

/**
 * Each destination's icon and, where its generated name is a developer's
 * ("Party role list", "Inventory period lock list"), the name an office
 * person reads (LOOK-1, owner ruling). Ids never change; only labels.
 */
const COMPOSED_DESTINATIONS: Readonly<
  Record<
    string,
    {
      readonly icon: string;
      readonly label?: string;
      /**
       * The menu group a destination is listed in when it is not its own
       * module's (LOOK-1 round 2): placement only, the language's
       * `navigationModuleId`.
       */
      readonly group?: string;
      /**
       * An occasional destination (LOOK-1 round 2): listed under its group's
       * More with the group's settings. Membership is placement only and
       * never authorization (ADR-0030).
       */
      readonly occasional?: true;
    }
  >
> = Object.freeze({
  sales_order_list: { icon: 'tag' },
  customer_invoice_list: { icon: 'invoice' },
  counter_sale_list: { icon: 'receipt' },
  purchase_order_list: { icon: 'cart' },
  expected_receipt_list: { icon: 'inbox' },
  vendor_bill_list: { icon: 'invoice' },
  inventory_today: { icon: 'home' },
  inventory_warehouse: { icon: 'building' },
  item_stock_list: { icon: 'boxes' },
  item_buying_list: { icon: 'alert' },
  inventory_transaction_list: { icon: 'wrench', occasional: true },
  posted_stock_balance_list: { icon: 'location', label: 'Stock by location' },
  inventory_movement_list: { icon: 'transfer', label: 'Stock movements' },
  stock_count_list: { icon: 'clipboard', label: 'Stock counts' },
  inventory_period_lock_list: { icon: 'lock', label: 'Period locks' },
  legal_entity_list: { icon: 'building', label: 'Companies', group: 'party' },
  inventory_value_list: { icon: 'chart', group: 'inventory' },
  party_list: { icon: 'users', label: 'Customers and suppliers' },
  party_role_list: { icon: 'users', label: 'Contact roles' },
  item_list: { icon: 'box', label: 'Items' },
  tax_code_list: { icon: 'calculator', label: 'Tax codes' },
  price_list_list: { icon: 'tag', label: 'Price lists' },
  location_list: { icon: 'location', label: 'Locations' },
});

/** Record surfaces presented as documents with their own lines and actions. */
const RECORD_COMPOSITIONS: Readonly<
  Record<string, (namespace: string) => Record<string, unknown>>
> = Object.freeze({
  party_detail: partyWorkspace,
  sales_order_detail: salesWorkspace,
  purchase_order_detail: (namespace) =>
    withApprovalWorkspace(namespace, purchasingWorkspace(namespace)),
  shipment_detail: packingWorkspace,
  customer_invoice_detail: invoiceWorkspace,
  vendor_bill_detail: billWorkspace,
  // A price list with its prices and customers (SALES-EXTRAS).
  price_list_detail: priceListWorkspace,
  inventory_transaction_detail: (namespace: string) =>
    inventoryDocumentWorkspace(namespace, 'inventory_transaction'),
  stock_count_detail: (namespace: string) =>
    inventoryDocumentWorkspace(namespace, 'stock_count'),
  // An item's stock by location and its movements (INVENTORY-PARITY).
  item_detail: itemStockWorkspace,
  // A location's type and inventory status, changed with a reason
  // (LOCATIONS).
  location_detail: locationWorkspace,
  // The period lock's Close and Reopen commands (WAREHOUSE-MODE).
  inventory_period_lock_detail: periodLockWorkspace,
  // A company's facts and its books-start command (ACCOUNTING-1 1a-ii): the
  // legal-entity record Inventory declares, with Books' ledger Task.
  legal_entity_detail: (namespace: string) =>
    bookkeepingCompanyWorkspace(namespace, {
      title: { field: `${namespace}:field.legal_entity_name`, label: 'Name' },
      facts: [
        { field: `${namespace}:field.legal_entity_code`, label: 'Code' },
        { field: `${namespace}:field.legal_entity_status`, label: 'Status' },
        {
          field: `${namespace}:field.legal_entity_is_default`,
          label: 'Default entity',
        },
        {
          field: `${namespace}:field.legal_entity_reorder_point_percent`,
          label: 'Reorder point % of reorder up to',
        },
      ],
    }),
});

/**
 * Commercial documents whose lines lead the page (ruling B): their details --
 * ship-to, terms, charges, carrier -- follow the line tables, so the lines are
 * on the first screen however many details a document carries.
 */
const LINES_LEAD: ReadonlySet<string> = new Set([
  'sales_order_detail',
  'purchase_order_detail',
  'customer_invoice_detail',
  'vendor_bill_detail',
]);

/** Workspaces that read their record through a read-model query. */
const RECORD_DATA_SOURCES: Readonly<Record<string, string>> = Object.freeze({
  sales_order_detail: 'commercial_order_get',
  vendor_bill_detail: 'bill_comparison_get',
  purchase_order_detail: 'commercial_purchase_order_get',
  // A customer's page states its credit (SALES-EXTRAS).
  party_detail: 'party_credit_get',
});

/**
 * Lists that read their rows through a read-model clone of their query, such
 * as purchase orders with their totals (ORDER-PARITY). Swapped after the
 * worklists are cut from their source Lists, which keep reading plain clones.
 */
const LIST_DATA_SOURCES: Readonly<Record<string, string>> = Object.freeze({
  purchase_order_list: 'commercial_purchase_order_list',
  // Only adjustments and transfers: no posting companion (STOCK-COUNTS).
  inventory_transaction_list: 'inventory_document_list',
});

/** The mounted module names, in composition order, for callers that assert on the set. */
export const COMPOSED_MODULE_NAMES = Object.freeze(
  MODULE_REGISTRY.map((entry) => entry.moduleName),
);

/**
 * The product application is one canonical package containing the same module
 * definitions their standalone harnesses compile. The factories are
 * instantiated under one package namespace; no definition body is copied and no
 * separately namespaced package is composed.
 *
 * Adding a module is ONE registry entry. Nothing below counts, destructures, or
 * re-lists them.
 */
export function composedApplicationDefinition(): Record<string, unknown> {
  const mounted = MODULE_REGISTRY.map((entry) => {
    const definition = entry.create(APPLICATION_NAMESPACE);
    if (!isRecord(definition)) {
      throw new TypeError(
        `module ${entry.moduleName} did not produce a definition`,
      );
    }
    return { definition, moduleName: entry.moduleName };
  });
  if (mounted.length === 0) {
    throw new TypeError(
      'the composed application requires at least one module',
    );
  }
  const definitions = mounted.map((entry) => entry.definition);

  const modules = mounted.map(({ definition, moduleName }, index) => {
    const [module] = collection(definition, 'modules');
    if (!isRecord(module)) {
      throw new TypeError(`module ${moduleName} declares no moduleDefinition`);
    }
    return {
      ...module,
      // The menu's plain names (LOOP-1): a group says what is in it.
      ...(COMPOSED_MODULE_LABELS[moduleName]
        ? { label: COMPOSED_MODULE_LABELS[moduleName] }
        : {}),
      ...(COMPOSED_MODULE_ICONS[moduleName]
        ? { icon: COMPOSED_MODULE_ICONS[moduleName] }
        : {}),
      orderKey: (index + 1) * 10,
      ownerPackageId: packageId,
    };
  });

  // The FIRST registry entry supplies the standard surface capability and every
  // other must match it exactly. Naming the first by position rather than by
  // module keeps this independent of which module leads the registry.
  const [lead, ...rest] = mounted;
  const sharedCapability = collection(
    lead!.definition,
    'capabilityRequirements',
  )[0];
  if (!isRecord(sharedCapability)) {
    throw new TypeError('the standard surface capability is missing');
  }
  for (const { definition, moduleName } of rest) {
    const capability = collection(definition, 'capabilityRequirements')[0];
    if (JSON.stringify(capability) !== JSON.stringify(sharedCapability)) {
      throw new TypeError(
        `module ${moduleName} surface capability requirements diverged`,
      );
    }
  }
  const moduleCapabilities = definitions.flatMap((definition) =>
    collection(definition, 'capabilityRequirements').slice(1),
  );

  const moduleQueries = salesWorkspaceQueries(
    APPLICATION_NAMESPACE,
    merged(definitions, 'queries') as Record<string, unknown>[],
  );
  const inquiries = journalInquiryQueries(
    APPLICATION_NAMESPACE,
    moduleQueries.find(
      (query) =>
        query.queryId === `${APPLICATION_NAMESPACE}:query.legal_entity_get`,
    )!,
    `${APPLICATION_NAMESPACE}:query.inventory_period_lock_get`,
  );
  const queries = [
    ...inquiries,
    // An item's value and cost, read in one company through Inventory's
    // valuation (VALUATION).
    ...valuationQueries(
      APPLICATION_NAMESPACE,
      merged(definitions, 'queries') as Record<string, unknown>[],
    ),
    ...moduleQueries,
    // A worklist reads its own clone of its source List's query.
    ...worklistQueries(APPLICATION_NAMESPACE, moduleQueries),
    // A receipt's lines with what each can still reverse (ORDER-PARITY).
    ...receivingWorkspaceQueries(
      APPLICATION_NAMESPACE,
      merged(definitions, 'queries') as Record<string, unknown>[],
    ),
    ...stockCountWorkspaceQueries(APPLICATION_NAMESPACE, moduleQueries),
  ];

  const application = withDeclaredLists({
    assertions: merged(definitions, 'assertions'),
    resolvedValues: salesResolvedValues(APPLICATION_NAMESPACE, {
      entityId: `${APPLICATION_NAMESPACE}:entity.legal_entity`,
      restrictFallbackFieldId: `${APPLICATION_NAMESPACE}:field.legal_entity_lists_only`,
    }),
    capabilityRequirements: [
      sharedCapability,
      ...moduleCapabilities,
      {
        capabilityId: VALUATION_CAPABILITY_ID,
        capabilityVersion: 1,
        declaredEffects: ['read'],
        kind: 'capabilityRequirement',
        requiredProjections: ['query', 'surface', 'agent', 'reporting'],
        schemaVersion: version,
        supportStatus: 'supported',
      },
    ],
    entities: merged(definitions, 'entities'),
    fields: merged(definitions, 'fields'),
    hashAlgorithm: 'sha256',
    impactAnalyses: [],
    kind: 'applicationPackageRevision',
    languageVersion: version,
    modules,
    normalizationProfileVersion,
    operations: merged(definitions, 'operations'),
    package: {
      kind: 'packageDefinition',
      namespace: APPLICATION_NAMESPACE,
      packageId,
      provenance: 'firstParty',
      schemaVersion: version,
      version: '1.0.0',
    },
    permissions: merged(definitions, 'permissions'),
    staffRoles: [
      {
        roleKey: 'admin',
        label: 'Admin',
        applicationPermissions: 'all',
        manageStaff: true,
      },
      {
        roleKey: 'mechanic-driver',
        label: 'Mechanic/Driver',
        applicationPermissions: [
          `${APPLICATION_NAMESPACE}:permission.legal_entity_read`,
        ],
        manageStaff: false,
      },
    ],
    queries,
    relations: merged(definitions, 'relations'),
    schemaVersion: version,
    stateMachines: merged(definitions, 'stateMachines'),
    storageMappings: merged(definitions, 'storageMappings'),
    surfaces: orderEntrySurfaces(
      APPLICATION_NAMESPACE,
      // Worklists join the workspace pass as Lists of their own.
      withWorklistSurfaces(merged(definitions, 'surfaces'), queries).map(
        (surface) => {
          if (!isRecord(surface))
            throw new TypeError('surface must be an object');
          const local = String(surface.surfaceId).split(':surface.')[1] ?? '';
          const composition = RECORD_COMPOSITIONS[local]?.(
            APPLICATION_NAMESPACE,
          );
          if (!composition) return surface;
          // A workspace may read its record with a read model's figures, such as
          // a sales order's totals; the record query stays the plain get.
          const dataSource = RECORD_DATA_SOURCES[local];
          const slots = surface.slots as Record<string, unknown>[];
          const slot = (name: string, suffix: string, orderKey: number) => ({
            kind: 'surfaceSlot',
            schemaVersion: version,
            slot: name,
            slotId: `${String(surface.surfaceId).replace(':surface.', ':slot.')}_${suffix}`,
            orderKey,
            content: {
              kind: 'opaqueSurfaceContentReference',
              schemaVersion: version,
              targetId: `${APPLICATION_NAMESPACE}:capability.standard_surface_content`,
            },
          });
          return {
            ...surface,
            ...(dataSource
              ? {
                  dataSource: {
                    kind: 'queryReference',
                    schemaVersion: version,
                    targetId: `${APPLICATION_NAMESPACE}:query.${dataSource}`,
                  },
                }
              : {}),
            composition,
            slots: [
              ...slots.map((slot) => ({
                ...slot,
                ...(slot.slot === 'keyFacts' ? { orderKey: 90 } : {}),
                ...(slot.slot === 'sections' && LINES_LEAD.has(local)
                  ? { orderKey: 70 }
                  : {}),
              })),
              // A composition renders its fields in `sections`; a read-only
              // document that never declared one gains it here.
              ...(slots.some((value) => value.slot === 'sections')
                ? []
                : [
                    slot(
                      'sections',
                      'sections',
                      LINES_LEAD.has(local) ? 70 : 50,
                    ),
                  ]),
              // ... and its record commands in the command bar, which a
              // read-only record never declared (the period lock's).
              ...(slots.some((value) => value.slot === 'commandBar') ||
              !(composition.actions as unknown[]).length
                ? []
                : [slot('commandBar', 'command_bar', 30)]),
              slot('childTables', 'children', 60),
            ],
          };
        },
      ),
      [
        ...(merged(definitions, 'queries') as Record<string, unknown>[]),
        ...valuationQueries(
          APPLICATION_NAMESPACE,
          merged(definitions, 'queries') as Record<string, unknown>[],
        ),
      ],
    ),
  });
  // Warehouse mode (WAREHOUSE-MODE): a launcher over the Lists above, declared
  // beside them with its own workspace; then internal cost facts on the
  // shipment and invoice pages (VALUATION).
  return withShipmentValuation(APPLICATION_NAMESPACE, {
    ...application,
    surfaces: [
      ...application.surfaces,
      fieldPreviewSurface(application.surfaces, 'location_detail'),
      postingAccountsSurface(application.surfaces),
      warehouseSurface(APPLICATION_NAMESPACE),
      // The landing page (LOOP-1): the day's work in the loop.
      todaySurface(APPLICATION_NAMESPACE),
    ].map(withDestinationPresentation),
  });
}

/**
 * ACCOUNT-MAP-1: the company's second page, over the same registered read as
 * its record page. Declared after it, so "the company's page" stays the first.
 */
function postingAccountsSurface(
  surfaces: readonly Record<string, unknown>[],
): Record<string, unknown> {
  const prefix = APPLICATION_NAMESPACE + ':surface.';
  const owner = surfaces.find(
    (surface) => surface.surfaceId === prefix + 'legal_entity_detail',
  );
  if (owner?.surfaceRole !== 'record')
    throw new TypeError('Missing company record');
  return {
    ...owner,
    surfaceId: prefix + 'legal_entity_posting_accounts',
    label: 'Posting accounts',
    composition: bookkeepingPostingAccountsWorkspace(APPLICATION_NAMESPACE, {
      field: APPLICATION_NAMESPACE + ':field.legal_entity_name',
      label: 'Name',
    }),
    slots: (owner.slots as Record<string, unknown>[]).map((slot) => ({
      ...slot,
      slotId: String(slot.slotId).replace(
        'legal_entity_detail',
        'legal_entity_posting_accounts',
      ),
    })),
  };
}

// Mount a contextual Builder over the exact same registered read as its
// record. Its slots use the standard content capability and carry no writes.
function fieldPreviewSurface(
  surfaces: readonly Record<string, unknown>[],
  record: string,
): Record<string, unknown> {
  const owner = surfaces.find(
    (surface) =>
      surface.surfaceId === APPLICATION_NAMESPACE + ':surface.' + record,
  );
  if (owner?.surfaceRole !== 'record')
    throw new TypeError('Missing preview record');
  const name = record + '_preview';
  return {
    archetype: 'builder',
    dataSource: owner.dataSource,
    kind: 'surfaceDefinition',
    label: 'Customize',
    module: owner.module,
    schemaVersion: version,
    statusRoles: [],
    surfaceId: APPLICATION_NAMESPACE + ':surface.' + name,
    workspace: { membership: 'contextual' },
    slots: [
      'modeSwitch',
      'selection',
      'properties',
      'draftBanner',
      'publishDiff',
    ].map((slot, index) => ({
      kind: 'surfaceSlot',
      schemaVersion: version,
      slot,
      slotId: APPLICATION_NAMESPACE + ':slot.' + name + '_' + index,
      orderKey: (index + 1) * 10,
      content: {
        kind: 'opaqueSurfaceContentReference',
        schemaVersion: version,
        targetId:
          APPLICATION_NAMESPACE + ':capability.standard_surface_content',
      },
    })),
  };
}

/** A composed destination's declared icon, by its surface's local id (LOOK-1). */
export function composedDestinationIcon(local: string): string | undefined {
  return Object.hasOwn(COMPOSED_DESTINATIONS, local)
    ? COMPOSED_DESTINATIONS[local]?.icon
    : undefined;
}

/** A composed destination's plain name, where it has one (LOOK-1). */
export function composedDestinationLabel(local: string): string | undefined {
  return Object.hasOwn(COMPOSED_DESTINATIONS, local)
    ? COMPOSED_DESTINATIONS[local]?.label
    : undefined;
}

/**
 * A composed destination's placement (LOOK-1 round 2): the menu group it is
 * listed in when not its own module's, and whether it is occasional.
 */
export function composedDestinationPlacement(local: string): {
  readonly navigationModuleId?: string;
  readonly occasional: boolean;
} {
  const destination = Object.hasOwn(COMPOSED_DESTINATIONS, local)
    ? COMPOSED_DESTINATIONS[local]
    : undefined;
  return {
    ...(destination?.group
      ? {
          navigationModuleId: `${APPLICATION_NAMESPACE}:module.${destination.group}`,
        }
      : {}),
    occasional: destination?.occasional === true,
  };
}

/** A navigation destination's declared icon and plain name (LOOK-1). */
function withDestinationPresentation(
  surface: Record<string, unknown>,
): Record<string, unknown> {
  if (!isRecord(surface.workspace)) return surface;
  const local = String(surface.surfaceId).split(':surface.')[1] ?? '';
  const destination = Object.hasOwn(COMPOSED_DESTINATIONS, local)
    ? COMPOSED_DESTINATIONS[local]
    : undefined;
  if (!destination) return surface;
  return {
    ...surface,
    ...(destination.label ? { label: destination.label } : {}),
    workspace: {
      ...surface.workspace,
      ...(destination.occasional ? { membership: 'setup' } : {}),
      ...(destination.group
        ? {
            navigationModuleId: `${APPLICATION_NAMESPACE}:module.${destination.group}`,
          }
        : {}),
      icon: destination.icon,
    },
  };
}

/** A worklist's List surface joins the composed surfaces beside its source. */
function withWorklistSurfaces(
  surfaces: unknown[],
  queries: readonly Record<string, unknown>[],
): unknown[] {
  return [
    ...surfaces,
    ...valuationSurfaces(
      APPLICATION_NAMESPACE,
      surfaces as Record<string, unknown>[],
    ),
    ...worklistSurfaces(
      APPLICATION_NAMESPACE,
      surfaces as Record<string, unknown>[],
      queries,
    ),
  ];
}

/** Declared Lists apply after the workspace pass, over the final surfaces. */
function withDeclaredLists<
  T extends {
    queries: Record<string, unknown>[];
    surfaces: Record<string, unknown>[];
  },
>(application: T): T {
  return {
    ...application,
    queries: application.queries.map((query) =>
      query.queryId === `${APPLICATION_NAMESPACE}:query.item_list`
        ? {
            ...query,
            listSumFields: ['cad', 'usd', 'eur'].map(
              (currency) =>
                `${APPLICATION_NAMESPACE}:field.item_price_${currency}`,
            ),
          }
        : query,
    ),
    surfaces: declareLists(
      APPLICATION_NAMESPACE,
      application.surfaces.map((surface) => {
        const local = String(surface.surfaceId).split(':surface.')[1] ?? '';
        const queryId = `${APPLICATION_NAMESPACE}:query.${LIST_DATA_SOURCES[local] ?? ''}`;
        // Only when the application composes the read-model query.
        return Object.hasOwn(LIST_DATA_SOURCES, local) &&
          application.queries.some((query) => query.queryId === queryId)
          ? {
              ...surface,
              dataSource: {
                kind: 'queryReference',
                schemaVersion: version,
                targetId: queryId,
              },
            }
          : surface;
      }),
    ),
  };
}

export const APPLICATION_IDS = Object.freeze({
  catalog: Object.freeze({
    createOperationId: `${APPLICATION_NAMESPACE}:operation.item_create`,
    fieldIds: Object.freeze({
      baseUnit: `${APPLICATION_NAMESPACE}:field.item_base_unit`,
      description: `${APPLICATION_NAMESPACE}:field.item_description`,
      name: `${APPLICATION_NAMESPACE}:field.item_name`,
      priceCad: `${APPLICATION_NAMESPACE}:field.item_price_cad`,
      priceEur: `${APPLICATION_NAMESPACE}:field.item_price_eur`,
      priceUsd: `${APPLICATION_NAMESPACE}:field.item_price_usd`,
      sku: `${APPLICATION_NAMESPACE}:field.item_sku`,
    }),
    formSurfaceId: `${APPLICATION_NAMESPACE}:surface.item_form`,
    listQueryId: `${APPLICATION_NAMESPACE}:query.item_list`,
    listSurfaceId: `${APPLICATION_NAMESPACE}:surface.item_list`,
  }),
  location: Object.freeze({
    createOperationId: `${APPLICATION_NAMESPACE}:operation.location_create`,
    fieldIds: Object.freeze({
      code: `${APPLICATION_NAMESPACE}:field.location_code`,
      locationType: `${APPLICATION_NAMESPACE}:field.location_type`,
      name: `${APPLICATION_NAMESPACE}:field.location_name`,
      status: `${APPLICATION_NAMESPACE}:field.location_status`,
      statusChangedAt: `${APPLICATION_NAMESPACE}:field.location_status_changed_at`,
      statusReason: `${APPLICATION_NAMESPACE}:field.location_status_reason`,
    }),
    statusOptionIds: Object.freeze({
      damaged: `${APPLICATION_NAMESPACE}:option.location_status_damaged`,
      inTransit: `${APPLICATION_NAMESPACE}:option.location_status_in_transit`,
      quarantine: `${APPLICATION_NAMESPACE}:option.location_status_quarantine`,
      returnPending: `${APPLICATION_NAMESPACE}:option.location_status_return_pending`,
      usable: `${APPLICATION_NAMESPACE}:option.location_status_usable`,
    }),
    formSurfaceId: `${APPLICATION_NAMESPACE}:surface.location_form`,
    listQueryId: `${APPLICATION_NAMESPACE}:query.location_list`,
    listSurfaceId: `${APPLICATION_NAMESPACE}:surface.location_list`,
  }),
  namespace: APPLICATION_NAMESPACE,
  packageId,
  taxCode: Object.freeze({
    createOperationId: `${APPLICATION_NAMESPACE}:operation.tax_code_create`,
    fieldIds: Object.freeze({
      code: `${APPLICATION_NAMESPACE}:field.tax_code_code`,
      name: `${APPLICATION_NAMESPACE}:field.tax_code_name`,
      ratePercent: `${APPLICATION_NAMESPACE}:field.tax_code_rate_percent`,
    }),
  }),
  party: Object.freeze({
    address: Object.freeze({
      createOperationId: `${APPLICATION_NAMESPACE}:operation.party_address_create`,
      fieldIds: Object.freeze({
        city: `${APPLICATION_NAMESPACE}:field.party_address_city`,
        country: `${APPLICATION_NAMESPACE}:field.party_address_country`,
        label: `${APPLICATION_NAMESPACE}:field.party_address_label`,
        postalCode: `${APPLICATION_NAMESPACE}:field.party_address_postal_code`,
        recipient: `${APPLICATION_NAMESPACE}:field.party_address_recipient`,
        region: `${APPLICATION_NAMESPACE}:field.party_address_region`,
        street: `${APPLICATION_NAMESPACE}:field.party_address_street`,
      }),
      partyRelationId: `${APPLICATION_NAMESPACE}:relation.party_address_party`,
    }),
    createOperationId: `${APPLICATION_NAMESPACE}:operation.party_create`,
    fieldIds: Object.freeze({
      contactSummary: `${APPLICATION_NAMESPACE}:field.party_contact_summary`,
      defaultCurrency: `${APPLICATION_NAMESPACE}:field.party_default_currency`,
      defaultSalespersonPartyId: `${APPLICATION_NAMESPACE}:field.party_default_salesperson_party_id`,
      defaultShipToAddressId: `${APPLICATION_NAMESPACE}:field.party_default_ship_to_address_id`,
      defaultTaxCodeId: `${APPLICATION_NAMESPACE}:field.party_default_tax_code_id`,
      name: `${APPLICATION_NAMESPACE}:field.party_name`,
      number: `${APPLICATION_NAMESPACE}:field.party_number`,
      paymentTerms: `${APPLICATION_NAMESPACE}:field.party_payment_terms`,
    }),
    currencyOptionIds: Object.freeze({
      cad: `${APPLICATION_NAMESPACE}:option.party_default_currency_cad`,
      eur: `${APPLICATION_NAMESPACE}:option.party_default_currency_eur`,
      usd: `${APPLICATION_NAMESPACE}:option.party_default_currency_usd`,
    }),
    paymentTermOptionIds: Object.freeze({
      dueOnReceipt: `${APPLICATION_NAMESPACE}:option.party_payment_terms_due_on_receipt`,
      net15: `${APPLICATION_NAMESPACE}:option.party_payment_terms_net_15`,
      net30: `${APPLICATION_NAMESPACE}:option.party_payment_terms_net_30`,
      net45: `${APPLICATION_NAMESPACE}:option.party_payment_terms_net_45`,
      net60: `${APPLICATION_NAMESPACE}:option.party_payment_terms_net_60`,
    }),
    formSurfaceId: `${APPLICATION_NAMESPACE}:surface.party_form`,
    listQueryId: `${APPLICATION_NAMESPACE}:query.party_list`,
    listSurfaceId: `${APPLICATION_NAMESPACE}:surface.party_list`,
    role: Object.freeze({
      createOperationId: `${APPLICATION_NAMESPACE}:operation.party_role_create`,
      fieldIds: Object.freeze({
        kind: `${APPLICATION_NAMESPACE}:field.party_role_kind`,
        status: `${APPLICATION_NAMESPACE}:field.party_role_status`,
      }),
      optionIds: Object.freeze({
        active: `${APPLICATION_NAMESPACE}:option.active`,
        customer: `${APPLICATION_NAMESPACE}:option.customer`,
        salesperson: `${APPLICATION_NAMESPACE}:option.salesperson`,
        supplier: `${APPLICATION_NAMESPACE}:option.supplier`,
      }),
      partyRelationId: `${APPLICATION_NAMESPACE}:relation.party_role_party`,
    }),
  }),
  purchasing: Object.freeze({
    cancelOperationId: `${APPLICATION_NAMESPACE}:operation.purchase_order_cancel`,
    createOperationId: `${APPLICATION_NAMESPACE}:operation.purchase_order_create`,
    detailSurfaceId: `${APPLICATION_NAMESPACE}:surface.purchase_order_detail`,
    entityIds: Object.freeze({
      purchaseOrder: `${APPLICATION_NAMESPACE}:entity.purchase_order`,
      purchaseOrderLine: `${APPLICATION_NAMESPACE}:entity.purchase_order_line`,
    }),
    fieldIds: Object.freeze({
      currency: `${APPLICATION_NAMESPACE}:field.purchase_order_currency`,
      expectedDate: `${APPLICATION_NAMESPACE}:field.purchase_order_expected_date`,
      itemId: `${APPLICATION_NAMESPACE}:field.purchase_order_line_item_id`,
      lineNumber: `${APPLICATION_NAMESPACE}:field.purchase_order_line_line_number`,
      notes: `${APPLICATION_NAMESPACE}:field.purchase_order_notes`,
      number: `${APPLICATION_NAMESPACE}:field.purchase_order_number`,
      orderDate: `${APPLICATION_NAMESPACE}:field.purchase_order_order_date`,
      orderedQuantity: `${APPLICATION_NAMESPACE}:field.purchase_order_line_ordered_quantity`,
      supplierPartyId: `${APPLICATION_NAMESPACE}:field.purchase_order_supplier_party_id`,
      unitPrice: `${APPLICATION_NAMESPACE}:field.purchase_order_line_unit_price`,
    }),
    formSurfaceId: `${APPLICATION_NAMESPACE}:surface.purchase_order_form`,
    lineCreateOperationId: `${APPLICATION_NAMESPACE}:operation.purchase_order_line_create`,
    lineDetailSurfaceId: `${APPLICATION_NAMESPACE}:surface.purchase_order_line_detail`,
    lineFormSurfaceId: `${APPLICATION_NAMESPACE}:surface.purchase_order_line_form`,
    lineListQueryId: `${APPLICATION_NAMESPACE}:query.purchase_order_line_list`,
    lineListSurfaceId: `${APPLICATION_NAMESPACE}:surface.purchase_order_line_list`,
    lineRelationId: `${APPLICATION_NAMESPACE}:relation.purchase_order_line_order`,
    lineUpdateOperationId: `${APPLICATION_NAMESPACE}:operation.purchase_order_line_update`,
    listQueryId: `${APPLICATION_NAMESPACE}:query.purchase_order_list`,
    listSurfaceId: `${APPLICATION_NAMESPACE}:surface.purchase_order_list`,
    releaseOperationId: `${APPLICATION_NAMESPACE}:operation.purchase_order_release`,
    // Materialized by normalization from the machine identity, not authored.
    // The composed application re-instantiates the module under
    // `northstar.app`, so the machine id -- and therefore this field id --
    // carry that namespace too.
    stateFieldId: `${APPLICATION_NAMESPACE}:derived_state_field.machine.purchase_order_lifecycle`,
    stateIds: Object.freeze({
      cancelled: `${APPLICATION_NAMESPACE}:state.purchase_order_cancelled`,
      draft: `${APPLICATION_NAMESPACE}:state.purchase_order_draft`,
      released: `${APPLICATION_NAMESPACE}:state.purchase_order_released`,
    }),
    updateOperationId: `${APPLICATION_NAMESPACE}:operation.purchase_order_update`,
  }),
  sales: Object.freeze({
    cancelOperationId: `${APPLICATION_NAMESPACE}:operation.sales_order_cancel`,
    createOperationId: `${APPLICATION_NAMESPACE}:operation.sales_order_create`,
    detailSurfaceId: `${APPLICATION_NAMESPACE}:surface.sales_order_detail`,
    entityIds: Object.freeze({
      salesOrder: `${APPLICATION_NAMESPACE}:entity.sales_order`,
      salesOrderLine: `${APPLICATION_NAMESPACE}:entity.sales_order_line`,
    }),
    fieldIds: Object.freeze({
      currency: `${APPLICATION_NAMESPACE}:field.sales_order_currency`,
      customerPartyId: `${APPLICATION_NAMESPACE}:field.sales_order_customer_party_id`,
      itemId: `${APPLICATION_NAMESPACE}:field.sales_order_line_item_id`,
      lineNumber: `${APPLICATION_NAMESPACE}:field.sales_order_line_line_number`,
      notes: `${APPLICATION_NAMESPACE}:field.sales_order_notes`,
      number: `${APPLICATION_NAMESPACE}:field.sales_order_number`,
      orderDate: `${APPLICATION_NAMESPACE}:field.sales_order_order_date`,
      orderedQuantity: `${APPLICATION_NAMESPACE}:field.sales_order_line_ordered_quantity`,
      requestedDate: `${APPLICATION_NAMESPACE}:field.sales_order_requested_date`,
      unitId: `${APPLICATION_NAMESPACE}:field.sales_order_line_unit_id`,
      unitPrice: `${APPLICATION_NAMESPACE}:field.sales_order_line_unit_price`,
    }),
    formSurfaceId: `${APPLICATION_NAMESPACE}:surface.sales_order_form`,
    lineCreateOperationId: `${APPLICATION_NAMESPACE}:operation.sales_order_line_create`,
    lineDetailSurfaceId: `${APPLICATION_NAMESPACE}:surface.sales_order_line_detail`,
    lineFormSurfaceId: `${APPLICATION_NAMESPACE}:surface.sales_order_line_form`,
    lineListQueryId: `${APPLICATION_NAMESPACE}:query.sales_order_line_list`,
    lineListSurfaceId: `${APPLICATION_NAMESPACE}:surface.sales_order_line_list`,
    lineRelationId: `${APPLICATION_NAMESPACE}:relation.sales_order_line_order`,
    lineUpdateOperationId: `${APPLICATION_NAMESPACE}:operation.sales_order_line_update`,
    listQueryId: `${APPLICATION_NAMESPACE}:query.sales_order_list`,
    listSurfaceId: `${APPLICATION_NAMESPACE}:surface.sales_order_list`,
    releaseOperationId: `${APPLICATION_NAMESPACE}:operation.sales_order_release`,
    stateFieldId: `${APPLICATION_NAMESPACE}:derived_state_field.machine.sales_order_lifecycle`,
    stateIds: Object.freeze({
      cancelled: `${APPLICATION_NAMESPACE}:state.sales_order_cancelled`,
      draft: `${APPLICATION_NAMESPACE}:state.sales_order_draft`,
      released: `${APPLICATION_NAMESPACE}:state.sales_order_released`,
    }),
    updateOperationId: `${APPLICATION_NAMESPACE}:operation.sales_order_update`,
  }),
});

function merged(
  definitions: readonly Record<string, unknown>[],
  name: CollectionName,
): unknown[] {
  return definitions.flatMap((definition) => collection(definition, name));
}

function collection(
  definition: Record<string, unknown>,
  name: CollectionName | 'capabilityRequirements' | 'modules',
): unknown[] {
  const value = definition[name];
  if (!Array.isArray(value)) {
    throw new TypeError(`module definition is missing ${name}`);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
