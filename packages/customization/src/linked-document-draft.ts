import { isDeepStrictEqual } from 'node:util';
import {
  type V6AuthoredApplicationPackage,
  COMPANY_ACCESS_INDEX,
} from '@north-star/canonical-model';
import {
  isStaffLineValueType,
  type StaffLineValueType,
  isStaffLineFormat,
  isStaffStockPlan,
  STAFF_LINE_FORMATS,
  type StaffLineColumn,
  type StaffStockPlan,
  type StaffLineReference,
} from '../../canonical-model/src/record-members.js';
import { isLineEntity, linkTarget } from './apply/editor.js';
import {
  lineTableEntityId,
  slug,
  recordTypeEntityId,
  tierBoundary,
} from './apply/shared.js';
import { applyCustomizationPatches } from './apply.js';
import { lineStockTargets, draftLineStock } from './line-stock-draft.js';
import {
  parseCustomizationPatch,
  preparePatchForRecording,
  type CustomizationPatch,
} from './patch.js';

// Authored definitions can omit the default active lifecycle. Require a unique
// record and contextual Builder on the same get query and in the same module.
function hasBuilder(
  base: V6AuthoredApplicationPackage,
  target: string,
): boolean {
  if (
    !Array.isArray(base.queries) ||
    !Array.isArray(base.surfaces) ||
    tierBoundary(target)
  )
    return false;
  return base.queries.some((query) => {
    if (
      !query?.queryId ||
      query.queryType !== 'get' ||
      query.sourceEntity?.targetId !== target ||
      (query.lifecycle ?? 'active') !== 'active'
    )
      return false;
    const paired = base.surfaces.filter(
      (surface) =>
        surface?.dataSource?.targetId === query.queryId &&
        (surface.lifecycle ?? 'active') === 'active',
    );
    const records = paired.filter(
      (surface) =>
        surface.archetype === 'record' && surface.surfaceRole === 'record',
    );
    const builders = paired.filter(
      (surface) => surface.archetype === 'builder',
    );
    const builder = builders[0];
    return (
      builders.length === 1 &&
      records.length === 1 &&
      builder?.workspace?.membership === 'contextual' &&
      !!builder.module?.targetId &&
      builder.module.targetId === records[0]?.module?.targetId
    );
  });
}

// Store money against the header's currency so billing and reporting
// can read the same declared amount. Plain decimal fields stay unitless.
const lineFormats = {
  shortCode: { type: 'code', maximumLength: 32 },
  code: { type: 'code', maximumLength: 80 },
  exactDecimal: { type: 'exactDecimal', precision: 38, scale: 18 },
  money: {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
  },
} as const satisfies Record<StaffLineColumn['format'], object>;

// Keep both sides of the cap at the same precision. Stock accepts nine
// decimal places and progress allows twenty whole digits.
function requiredQuantity(label: string) {
  return {
    label,
    type: 'exactDecimal',
    precision: 29,
    scale: 9,
    required: true,
  } as const;
}

function requiredColumn({ label, format }: StaffLineColumn) {
  return { label: label.trim(), ...lineFormats[format], required: true };
}

// Use the editor's actual picker and page. Only a live, independent record
// type may be the target. The staff gateway checks each read permission too.
export function staffLineReferenceTargets(authored: unknown) {
  const base = authored as V6AuthoredApplicationPackage | null;
  if (
    !base?.package?.namespace ||
    !Array.isArray(base.entities) ||
    !Array.isArray(base.queries) ||
    !Array.isArray(base.surfaces) ||
    !Array.isArray(base.relations) ||
    !Array.isArray(base.fields)
  )
    return [];
  const source = base as unknown as Parameters<typeof linkTarget>[0];
  return base.entities
    .flatMap((entity) => {
      const target = entity.entityId;
      if (
        !entity.label ||
        (entity.lifecycle ?? 'active') !== 'active' ||
        tierBoundary(target) ||
        isLineEntity(source, target)
      )
        return [];
      const picker = linkTarget(source, target);
      if (!picker) return [];
      const queries = [
        ...new Set([picker.queryId, picker.getQueryId, picker.pageQueryId]),
      ];
      if (
        !queries.every((id) =>
          base.queries.some(
            (q) =>
              q.queryId === id &&
              (q.lifecycle ?? 'active') === 'active' &&
              q.sourceEntity.targetId === target &&
              q.queryType === (id === picker.queryId ? 'list' : 'get'),
          ),
        ) ||
        !base.surfaces.some(
          (page) =>
            page.surfaceId === picker.surfaceId &&
            (page.lifecycle ?? 'active') === 'active',
        )
      )
        return [];
      return [{ label: entity.label, target, queries }];
    })
    .sort(
      (a, b) =>
        a.label.localeCompare(b.label) || a.target.localeCompare(b.target),
    );
}

/** Build the entire change from owner-facing choices. Derive new IDs here. */
export function draftLinkedDocument(
  authored: unknown,
  target: string,
  label: string,
  fieldType: StaffLineValueType,
  document: {
    readonly linesLabel: string;
    readonly valueLabel: string;
    readonly columns?: readonly StaffLineColumn[];
    readonly headerReference?: StaffLineReference;
    readonly reference?: StaffLineReference;
    readonly stock?: true | 'withCost' | StaffStockPlan;
    readonly progressLabel?: string;
    readonly stockLimitLabel?: string;
  },
  // Existing proposals predate the return panel. Replaying them must not
  // add a surface the original approval never showed.
  showReturns = true,
): unknown {
  const base = authored as V6AuthoredApplicationPackage | null;
  if (
    !base?.package?.namespace ||
    !Array.isArray(base.entities) ||
    !isStaffLineValueType(fieldType) ||
    !hasBuilder(base, target)
  )
    return null;
  const columns = document.columns === undefined ? [] : document.columns;
  if (!Array.isArray(columns) || columns.length > 3) return null;
  for (const column of columns) {
    if (
      !column ||
      typeof column.label !== 'string' ||
      !isStaffLineFormat(column.format) ||
      Object.keys(column).some((key) => key !== 'label' && key !== 'format')
    )
      return null;
  }
  const parent = base.entities.find((entity) => entity?.entityId === target);
  if (!parent?.label || (parent.lifecycle ?? 'active') !== 'active')
    return null;
  const { headerReference, progressLabel, stockLimitLabel } = document;
  if (
    stockLimitLabel !== undefined &&
    (typeof stockLimitLabel !== 'string' ||
      !stockLimitLabel.trim() ||
      stockLimitLabel.length > 80 ||
      fieldType !== 'exactDecimal' ||
      (document.stock !== 'demandAndTake' &&
        document.stock !== 'demandAndTakeWithCost'))
  )
    return null;
  if (
    progressLabel !== undefined &&
    (typeof progressLabel !== 'string' ||
      !progressLabel.trim() ||
      fieldType !== 'exactDecimal' ||
      (document.stock !== 'supply' && document.stock !== 'demand'))
  )
    return null;
  for (const reference of [document.reference, headerReference]) {
    if (
      reference !== undefined &&
      (!reference ||
        typeof reference.label !== 'string' ||
        !reference.label.trim() ||
        Object.keys(reference).some(
          (key) => key !== 'target' && key !== 'label',
        ) ||
        !staffLineReferenceTargets(base).some(
          (choice) => choice.target === reference.target,
        ))
    )
      return null;
  }
  const reference = document.reference;
  const entity = recordTypeEntityId(base.package.namespace, label.trim());
  const change = {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: label.trim(),
        companyOwnership: 'entityOwned',
        companyAccessIndex: COMPANY_ACCESS_INDEX,
        fields: [
          { label: 'Name', type: 'text', required: true },
          ...(columns.some((column) => column.format === 'money')
            ? [{ label: 'Currency', type: 'currency', required: true }]
            : []),
        ],
      },
      {
        kind: 'addLink',
        entity,
        target,
        label: parent.label,
        required: true,
      },
      {
        kind: 'addLineTable',
        entity,
        label: document.linesLabel.trim(),
        fields: [
          { label: 'Description', type: 'text', required: true },
          fieldType === 'exactDecimal'
            ? requiredQuantity(document.valueLabel.trim())
            : { label: document.valueLabel.trim(), type: fieldType },
          ...columns.map(requiredColumn),
          ...(stockLimitLabel
            ? [requiredQuantity(stockLimitLabel.trim())]
            : []),
          ...(progressLabel
            ? [requiredColumn({ label: 'Unit', format: 'shortCode' })]
            : []),
        ],
      },
      ...(headerReference
        ? [
            {
              kind: 'addLink',
              entity,
              label: headerReference.label.trim(),
              target: headerReference.target,
              required: true,
            },
          ]
        : []),
      ...(reference
        ? [
            {
              kind: 'addLink',
              entity: lineTableEntityId(entity),
              label: reference.label.trim(),
              target: reference.target,
              required: true,
            },
          ]
        : []),
    ],
  };
  if (document.stock === undefined) return change;
  const planning = isStaffStockPlan(document.stock);
  const combined =
    document.stock === 'demandAndTake' ||
    document.stock === 'demandAndTakeWithCost';
  if (
    (!planning && document.stock !== true && document.stock !== 'withCost') ||
    !reference ||
    (fieldType !== 'number' && fieldType !== 'exactDecimal')
  )
    return null;
  const parsed = parseCustomizationPatch(change);
  if (parsed.status !== 'parsed') return null;
  const applied = applyCustomizationPatches(
    base as unknown as Record<string, unknown>,
    [parsed.patch],
    undefined,
    true,
  );
  if (applied.status !== 'applied') return null;
  const action = linkedDocumentStock(
    applied.authored,
    parsed.patch,
    document.stock === 'withCost' || document.stock === 'demandAndTakeWithCost'
      ? 'withCost'
      : true,
  );
  if (!action) return null;
  const limitPerSlip = stockLimitLabel
    ? lineTableEntityId(entity).replace(':entity.', ':field.') +
      '_' +
      slug(stockLimitLabel.trim())
    : undefined;
  const stock =
    combined || showReturns
      ? {
          ...action,
          returnPanel: true as const,
          ...(limitPerSlip && { limitPerSlip }),
        }
      : action;
  if (planning) {
    // Only open commitments count. Issuing stock requires a separate
    // explicit choice and never changes the planning lifecycle.
    const lifecycle = {
      kind: 'declareLifecycle',
      entity,
      initial: 'Draft',
      states: [
        { label: 'Draft' },
        { label: 'Open', role: 'inProgress' },
        { label: 'Closed', role: 'success' },
        { label: 'Cancelled', role: 'blocked' },
      ],
      transitions: [
        { label: 'Open', from: 'Draft', to: 'Open' },
        { label: 'Close', from: 'Open', to: 'Closed' },
        { label: 'Cancel', from: 'Open', to: 'Cancelled' },
      ],
    };
    const flow = {
      kind: 'declareItemFlow',
      schemaVersion: 'v6',
      label: label.trim(),
      direction: combined ? 'demand' : document.stock,
      recordType: entity,
      lines: stock.lines,
      item: stock.item,
      quantity: stock.quantity,
      settled: combined ? { kind: 'lineStock' } : { kind: 'none' },
      states: [entity.replace(':entity.', ':state.') + '_open'],
    };
    // The flow must resolve the issue and return actions already on these lines.
    if (combined)
      return {
        ...change,
        patches: [...change.patches, lifecycle, stock, flow],
      };
    const patches = [...change.patches, lifecycle, flow];
    if (!progressLabel) return { ...change, patches };
    // No posted stock or money is inferred from progress. Reuse the same
    // capped lifecycle and scoped relation as a separately authored record.
    const progressName = progressLabel.trim();
    const progress = recordTypeEntityId(base.package.namespace, progressName);
    const origin = lineTableEntityId(entity);
    const entries = lineTableEntityId(progress);
    const field = (type: string, suffix: string) =>
      type.replace(':entity.', ':field.') + '_' + suffix;
    return {
      ...change,
      patches: [
        ...patches,
        {
          kind: 'addRecordType',
          label: progressName,
          companyOwnership: 'entityOwned',
          companyAccessIndex: COMPANY_ACCESS_INDEX,
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
          kind: 'addLineTable',
          entity: progress,
          label: 'Entries',
          fields: [
            requiredQuantity('Quantity'),
            { label: 'Unit', type: 'text', required: true },
          ],
        },
        {
          kind: 'addLink',
          entity: entries,
          target: origin,
          label: 'Origin',
          required: true,
        },
        {
          kind: 'declareLifecycle',
          entity: progress,
          initial: 'Draft',
          states: [{ label: 'Draft' }, { label: 'Confirmed' }],
          transitions: [
            { label: 'Confirm', from: 'Draft', to: 'Confirmed' },
            { label: 'Reopen', from: 'Confirmed', to: 'Draft' },
          ],
          progress: {
            sourceLink: entries.replace(':entity.', ':relation.') + '_origin',
            quantity: field(entries, 'quantity'),
            unit: field(entries, 'unit'),
            apply: 'Confirm',
            undo: 'Reopen',
            cap: {
              kind: 'stored',
              quantity: flow.quantity,
              unit: field(origin, 'unit'),
            },
          },
        },
      ],
    };
  }
  return { ...change, patches: [...change.patches, stock] };
}

// Derive all roles from the newly applied document, using the existing
// catalog. The only quantity allowed here is the author's named number
// field. A generated line number is also an integer but never a quantity.
export function linkedDocumentStock(
  applied: unknown,
  change: CustomizationPatch,
  costing: true | 'withCost' = true,
) {
  if (change.kind !== 'changeSet') return null;
  const [header, link, lines, ...links] = change.patches;
  const reference = links.at(-1);
  const extra = links[0];
  if (
    header?.kind !== 'addRecordType' ||
    link?.kind !== 'addLink' ||
    lines?.kind !== 'addLineTable' ||
    (lines.fields[1]?.type !== 'number' &&
      lines.fields[1]?.type !== 'exactDecimal') ||
    (links.length !== 1 &&
      !(
        links.length === 2 &&
        extra?.kind === 'addLink' &&
        extra.entity === link.entity &&
        extra.required
      )) ||
    reference?.kind !== 'addLink' ||
    link.entity !== lines.entity ||
    reference.entity !== lineTableEntityId(link.entity)
  )
    return null;
  const candidates = lineStockTargets(applied).filter(
    (t) => t.recordType === link.entity,
  );
  const selected = candidates[0];
  const location = selected?.locations.filter((l) => l.on === 'header');
  // Both signed forms name the contextual parent as the stock location.
  // A second header reference must never silently supply that role.
  const parentLink =
    link.entity.replace(':entity.', ':relation.') + '_' + slug(link.label);
  const fieldId =
    reference.entity.replace(':entity.', ':field.') +
    '_' +
    slug(lines.fields[1].label);
  if (
    !selected ||
    candidates.length !== 1 ||
    selected.items.length !== 1 ||
    location?.length !== 1 ||
    location[0]?.id !== parentLink ||
    !selected.quantities.some((q) => q.id === fieldId)
  )
    return null;
  const draft = draftLineStock(candidates, {
    kind: 'declareLineStock',
    lineTable: selected.lines,
    item: selected.items[0]!.id,
    quantity: fieldId,
    location: { on: 'header', link: location[0]!.id },
  });
  return costing === 'withCost'
    ? { ...draft, costing: 'withCost' as const }
    : draft;
}

/** Reconstruct from the few choices the signed-in Builder allows and compare
 * the whole persisted change, including the generated ids and fixed fields. */
export function matchesLinkedDocument(
  authored: unknown,
  patch: unknown,
): boolean {
  const parsed = parseCustomizationPatch(patch);
  if (parsed.status !== 'parsed' || parsed.patch.kind !== 'changeSet')
    return false;
  const [header, link, lines, ...rest] = parsed.patch.patches;
  // Older proposals go directly to the line link. An additional header
  // reference has the new record as its source, never its lines.
  const first = rest[0];
  const headerReference =
    first?.kind === 'addLink' &&
    link?.kind === 'addLink' &&
    first.entity === link.entity
      ? first
      : undefined;
  const [reference, stock, next, following] = headerReference
    ? rest.slice(1)
    : rest;
  // Only the new order can express a commitment reduced by confirmed stock.
  // An older proposal counting the full quantity needs a fresh preview.
  const combined =
    stock?.kind === 'declareLifecycle' && next?.kind === 'declareLineStock'
      ? next.costing === 'withCost'
        ? 'demandAndTakeWithCost'
        : 'demandAndTake'
      : undefined;
  const flow = combined ? following : next;
  if (
    header?.kind !== 'addRecordType' ||
    link?.kind !== 'addLink' ||
    lines?.kind !== 'addLineTable' ||
    (reference !== undefined && reference.kind !== 'addLink')
  )
    return false;
  const value = lines.fields[1];
  if (!value || !isStaffLineValueType(value.type)) return false;
  const columns: StaffLineColumn[] = [];
  // The generated Unit is part of the progress option. Reconstruct and
  // compare the entire change below, including the cap, link and actions.
  const progressLabel =
    following?.kind === 'addRecordType' && next?.kind === 'declareItemFlow'
      ? following.label
      : undefined;
  // Only a binding to the final, generated quantity can be reconstructed.
  // The whole-patch comparison below catches substituted columns and IDs.
  const stockLimitLabel =
    combined &&
    next?.kind === 'declareLineStock' &&
    next.limitPerSlip !== undefined
      ? lines.fields.at(-1)?.label
      : undefined;
  for (const field of lines.fields.slice(
    2,
    progressLabel || stockLimitLabel ? -1 : undefined,
  )) {
    const format = STAFF_LINE_FORMATS.find((candidate) =>
      isDeepStrictEqual(
        field,
        requiredColumn({ label: field.label, format: candidate }),
      ),
    );
    if (!format) return false;
    columns.push({ label: field.label, format });
  }
  const draft = draftLinkedDocument(
    authored,
    link.target,
    header.label,
    value.type,
    {
      linesLabel: lines.label,
      valueLabel: value.label,
      ...(progressLabel && { progressLabel }),
      ...(stockLimitLabel && { stockLimitLabel }),
      columns,
      ...(headerReference && {
        headerReference: {
          label: headerReference.label,
          target: headerReference.target,
        },
      }),
      ...(stock && {
        stock:
          stock.kind === 'declareLifecycle' && flow?.kind === 'declareItemFlow'
            ? (combined ?? flow.direction)
            : stock.kind === 'declareLineStock' && stock.costing === 'withCost'
              ? ('withCost' as const)
              : (true as const),
      }),
      ...(reference && {
        reference: { label: reference.label, target: reference.target },
      }),
    },
    // The combined option always includes full returns. It has no legacy
    // proposals that predate the return panel.
    combined !== undefined ||
      (stock?.kind === 'declareLineStock' && stock.returnPanel === true),
  );
  // The saved stock operation and permission IDs are deterministic. Never
  // trust supplied IDs, a substituted quantity or different posting options.
  const rebuilt = parseCustomizationPatch(draft);
  const expected =
    rebuilt.status === 'parsed'
      ? preparePatchForRecording(rebuilt.patch)
      : null;
  return expected !== null && isDeepStrictEqual(expected, patch);
}
