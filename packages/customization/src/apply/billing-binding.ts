/**
 * Customize patch application, bindRatePlan (BILLING-BINDINGS slice 1a; the
 * member is declared in `../billing-binding.ts`, the design is
 * `docs/design-notes/BILLING-BINDINGS.md` §3.1).
 *
 * The member writes, in order, what the hand-written fixtures wrote: the
 * terms field, the quote and terms grants, the quote query, the three price
 * actions, the plan's bindings and capability requirements, and with drafts
 * the two relaxed invoice fields, the Generate grant and action. Each check
 * here mirrors one the compiler makes, only to give the owner a sentence; the
 * compiler stays the authority (acceptance A8 holds the two together).
 *
 * Everything is written on a copy and committed only when every check
 * passes, so a refused binding leaves nothing behind.
 */
import {
  askedOfNobody,
  mustBeGiven,
} from '../../../canonical-model/src/older-may-lack.js';
import { isDeepStrictEqual } from 'node:util';
import {
  bindOpenItems,
  draftLinesProblem,
  isOpenItemIssue,
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import {
  BILLING_GENERATE_CAPABILITY,
  BILLING_QUOTE_CAPABILITY,
  BILLING_TERMS_CAPABILITY,
  BillingPlanSchema,
  rhythmProblem,
  type AuthoredBillingPlan,
} from '../../../canonical-model/src/billing.js';
import { RHYTHM_FIELDS } from '../../../canonical-model/src/billing-rhythm.js';
import { billingPlanRoles } from '../../../canonical-model/src/billing-role-sources.js';
import {
  PRICED_LINES_NOT_SUPPLIED,
  pricedLineEntities,
} from '../../../canonical-model/src/line-pricing.js';
import { documentGenerationsOf } from '../../../canonical-model/src/document-generation.js';
import { BOOKING_USAGE_BINDING } from '../../../canonical-model/src/booking.js';
import {
  SERVICE_USE_PROTOCOL,
  serviceUseProvider,
} from '../../../canonical-model/src/service-evidence.js';
import {
  isRequiredLink,
  resolveEngineRoleSource,
} from '../../../canonical-model/src/engine-role-source.js';
import {
  pausesUnseenBy,
  recordsPauses,
  stopsUndoneBy,
} from '../../../canonical-model/src/billing-pauses.js';
import { canonicalZone } from '../../../canonical-model/src/date-time-field.js';
import {
  otherCurrency,
  billedTwiceProblem,
  billedWork,
  bindingWords,
  deriveBindingIds,
  type BindRatePlan,
  type RecordedBindingIds,
} from '../billing-binding.js';
import {
  chargeStagesKnown,
  chargeStagesPrecondition,
} from '../charge-stages.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { BILLING_PARENT_QUERY_KEY } from '../../../canonical-model/src/billing-role-sources.js';
import { chargedTwiceProblem } from '../../../canonical-model/src/billing-family.js';
import { pricedByResolves } from '../../../canonical-model/src/billing-priced-by.js';
import { linkTarget, recordComposition } from './editor.js';
import { addField } from './field.js';
import { relationLabels } from '../relation-labels.js';
import { serviceEndProblem } from '../service-ends.js';
import {
  type Json,
  type Outcome,
  RECORD_ACTION_DISPLAY_LIMIT,
  isTenantId,
  localOf,
  nextOrder,
  refusal,
  version,
} from './shared.js';

const invalid = (message: string) =>
  refusal('CUSTOMIZE_BILLING_BINDING_INVALID', message);

const ref = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: version,
  targetId,
});

const rows = (authored: Json, key: string): Json[] =>
  Array.isArray(authored[key]) ? (authored[key] as Json[]) : [];

const targetOf = (value: unknown): string | undefined =>
  value && typeof value === 'object'
    ? ((value as Json).targetId as string | undefined)
    : undefined;

const capabilityRequirement = (capabilityId: string, effects: string[]) => ({
  capabilityId,
  capabilityVersion: 1,
  declaredEffects: effects,
  kind: 'capabilityRequirement',
  requiredProjections: [
    'storage',
    'policy',
    'query',
    'operation',
    'surface',
    'agent',
    'reporting',
    'verification',
  ],
  schemaVersion: version,
  supportStatus: 'supported',
});

/** The plan's billed record type: its quote's (or evidence's) source. */
function billedTypeOf(
  authored: Json,
  plan: Json,
): { entityId: string; label: string } | undefined {
  const bindings = plan.bindings as Json | undefined;
  if (!bindings) return undefined;
  const queryId = String(bindings.evidenceQueryId ?? bindings.quoteQueryId);
  const query = rows(authored, 'queries').find((q) => q.queryId === queryId);
  const entityId = targetOf(query?.sourceEntity);
  if (!entityId) return undefined;
  const entity = rows(authored, 'entities').find(
    (e) => e.entityId === entityId,
  );
  return { entityId, label: String(entity?.label ?? entityId) };
}

/** The refusal of a role the billing engine cannot read (R4, R5). */
function rolesProblem(
  def: VersionedNormalizedApplicationPackage,
  patch: BindRatePlan,
  billedLabel: string,
  counterparty: { entityId: string; label: string } | undefined,
): string | null {
  if (def.languageVersion !== 'v6') return 'Choose a rate plan version.';
  const resolve = (sourceId: string) =>
    resolveEngineRoleSource(def, patch.billedType, sourceId);
  // SEVERAL-UNITS-1: who pays, and in what currency, is the record's; every
  // other role is the line's own.
  const payers = (role: ReturnType<typeof resolve>): boolean =>
    role?.parentRelation?.relationId === patch.within?.relation;
  const customer = resolve(patch.roles.customer);
  const link =
    customer?.kind === 'link' &&
    payers(customer) &&
    isRequiredLink(customer.relation) &&
    customer.relation.ownership !== 'parentScopedChild'
      ? customer.relation
      : undefined;
  const requiredText =
    !patch.within &&
    customer?.kind === 'field' &&
    !customer.parentRelation &&
    customer.field.fieldType.kind === 'textFieldType' &&
    customer.field.presence === 'required';
  if (counterparty) {
    // Generate addresses the invoice to the linked record: a typed code is
    // never a party.
    if (!link || link.targetEntity.targetId !== counterparty.entityId)
      return `Choose a required customer link to the ${counterparty.label} the invoice is addressed to.`;
  } else if (!link && !requiredText)
    return `Choose a required customer link or a required customer text field on ${billedLabel}.`;
  const field = (sourceId: string) => {
    const resolved = resolve(sourceId);
    return resolved?.kind === 'field' && !resolved.parentRelation
      ? resolved.field
      : undefined;
  };
  const money = resolve(patch.roles.currency);
  const currency =
    money?.kind === 'field' && payers(money) ? money.field : undefined;
  const start = field(patch.roles.start);
  const end = field(patch.roles.end);
  if (
    currency?.fieldType.kind !== 'textFieldType' ||
    currency.fieldType.maximumLength !== 3 ||
    currency.presence !== 'required' ||
    start?.fieldType.kind !== 'dateTimeFieldType' ||
    end?.fieldType.kind !== 'dateTimeFieldType' ||
    patch.roles.start === patch.roles.end
  )
    return `Choose a currency field and a start and end date-time on ${billedLabel}.`;
  // R6: possession rates the quantity the booking holds; a record quantity
  // beside it would be declared and never read (the compiler's B7).
  if (
    patch.roles.quantity !== undefined &&
    patch.source.kind === 'bookingPossession'
  )
    return 'Booking possession bills the quantity booked; remove the quantity field.';
  if (patch.roles.quantity !== undefined) {
    const quantity = field(patch.roles.quantity);
    const type = quantity?.fieldType;
    if (
      quantity?.presence !== 'required' ||
      !(
        type?.kind === 'integerFieldType' ||
        type?.kind === 'exactDecimalFieldType' ||
        type?.kind === 'quantityFieldType'
      )
    )
      return `Choose a required number field on ${billedLabel} for the quantity.`;
  }
  if (canonicalZone(patch.roles.zone) !== patch.roles.zone)
    return `Choose a time zone by its full name, such as America/Edmonton.`;
  return null;
}

const pricedByProblem = (billedLabel: string) =>
  `Choose what the prices go by: something a tracked booking role of ${billedLabel} hands over, or a link of ${billedLabel}, to a record type with a list, a page and a name.`;
/** PRICE-KIND-1: the choice with the types, gets and name fields it reads. */
function pricedByOf(
  work: Json,
  { item, group, gaps }: NonNullable<BindRatePlan['pricedBy']>,
): Json | null {
  const linked = (relationId: string) =>
    targetOf(
      rows(work, 'relations').find((r) => r.relationId === relationId)
        ?.targetEntity,
    );
  const named = (entityId: string | undefined) => {
    const found = entityId === undefined ? null : linkTarget(work, entityId);
    return (
      found && {
        entityId,
        queryId: found.getQueryId,
        nameFieldId: found.fieldId,
      }
    );
  };
  const booked =
    item && 'slotId' in item
      ? rows(work, 'operations')
          .map((op) => op.booking as Json | undefined)
          .find((b) => b?.slotId === item.slotId)
      : undefined;
  const itemName =
    item &&
    named(
      'slotId' in item
        ? (booked?.resourceEntity as string | undefined)
        : linked(item.link),
    );
  const groupName = group === undefined ? undefined : named(linked(group));
  if (itemName === null || groupName === null) return null;
  return {
    ...(item && {
      item: {
        source:
          'slotId' in item
            ? { kind: 'booked', slotId: item.slotId }
            : { kind: 'link', relationId: item.link },
        ...itemName,
      },
    }),
    ...(group !== undefined && { group: { relationId: group, ...groupName } }),
    ...(gaps && { gaps }),
  };
}

/** RHYTHM-CUSTOMER-1: who is asked how often it is billed, with the fields it is
 * said in, made on each of them where they are not there yet. */
function rhythmOf(
  work: Json,
  patch: BindRatePlan,
  previous: readonly SingleCustomizationPatch[],
): Json | Outcome {
  const fieldOf = (
    entityId: string,
    label: string,
    type: 'number' | 'yesNo',
    kind: string,
  ): string | Outcome => {
    const find = () =>
      rows(work, 'fields').find(
        (f) =>
          targetOf(f.entity) === entityId &&
          f.lifecycle !== 'retired' &&
          String(f.label).toLowerCase() === label.toLowerCase(),
      );
    const there = find();
    if (there)
      return (there.fieldType as Json).kind === kind
        ? String(there.fieldId)
        : invalid(
            `“${label}” on ${String(rows(work, 'entities').find((e) => e.entityId === entityId)?.label ?? entityId)} holds something else. Rename that field first.`,
          );
    return (
      addField(
        work,
        { kind: 'addField', entity: entityId, field: { label, type } },
        previous,
      ) ?? String(find()?.fieldId)
    );
  };
  const says = (entityId: string, name: string): Json | Outcome => {
    const found: Record<string, string> = {};
    for (const [key, part, type, kind] of [
      ['daysFieldId', 'days', 'number', 'integerFieldType'],
      ['dayFieldId', 'day', 'number', 'integerFieldType'],
      ['doneFieldId', 'done', 'yesNo', 'booleanFieldType'],
      ...(patch.rhythm?.ahead
        ? ([['aheadFieldId', 'ahead', 'yesNo', 'booleanFieldType']] as const)
        : []),
    ] as const) {
      const id = fieldOf(entityId, RHYTHM_FIELDS[part], type, kind);
      if (typeof id !== 'string') return id;
      found[key] = id;
    }
    return { name, entityId, ...found };
  };
  const labelOf = (entityId: string) =>
    String(
      rows(work, 'entities').find((e) => e.entityId === entityId)?.label ??
        entityId,
    );
  const customer = targetOf(
    rows(work, 'relations').find((r) => r.relationId === patch.roles.customer)
      ?.targetEntity,
  );
  if (customer === undefined)
    return invalid(
      'How often it is billed can follow the customer only where the customer is a linked record, not a typed name.',
    );
  const records: Json[] = [];
  for (const entityId of [
    patch.billedType,
    ...(patch.within ? [patch.within.record] : []),
  ]) {
    const one = says(entityId, labelOf(entityId));
    if ('status' in one) return one;
    records.push(one);
  }
  const payer = says(customer, relationLabels(work)(patch.roles.customer));
  return 'status' in payer ? payer : { records, customer: payer };
}

export function bindRatePlan(
  authored: Json,
  patch: BindRatePlan,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  // 1. The plan version and the billed record type.
  const plans = rows(authored, 'billingPlans');
  const plan = plans.find(
    (p) => p.id === patch.plan.id && p.version === patch.plan.version,
  );
  if (!plan) return invalid('Choose a rate plan version you added.');
  const entities = rows(authored, 'entities');
  const billed = entities.find((e) => e.entityId === patch.billedType);
  const local = localOf(patch.billedType);
  const namespace = patch.billedType.split(':')[0]!;
  const generated = (kind: string, suffix: string) =>
    `${namespace}:${kind}.${local}_${suffix}`;
  const queries = rows(authored, 'queries');
  const operations = rows(authored, 'operations');
  const permissions = rows(authored, 'permissions');
  const get = queries.find((q) => q.queryId === generated('query', 'get'));
  const read = permissions.find(
    (p) => p.permissionId === generated('permission', 'read'),
  );
  const writeGrant = permissions.find(
    (p) => p.permissionId === generated('permission', 'update'),
  );
  const update = operations.find(
    (o) => o.operationId === generated('operation', 'update'),
  );
  // SEVERAL-UNITS-1: a line says which record it is billed with, and is
  // refused where the design says otherwise.
  const owners = rows(authored, 'relations').filter(
    (r) =>
      r.lifecycle !== 'retired' &&
      r.ownership === 'parentScopedChild' &&
      targetOf(r.sourceEntity) === patch.billedType,
  );
  const isLine = patch.within
    ? owners.length !== 1 ||
      owners[0]!.relationId !== patch.within.relation ||
      targetOf(owners[0]!.targetEntity) !== patch.within.record ||
      !isTenantId(patch.within.record)
    : owners.length > 0;
  /** The record type whose page has the one Generate, and its own read. */
  const record = patch.within?.record ?? patch.billedType;
  const recordGet = queries.find(
    (q) =>
      q.queryId === record.replace(':entity.', ':query.') + '_get' &&
      q.lifecycle !== 'retired',
  );
  if (
    !billed ||
    billed.lifecycle === 'retired' ||
    !isTenantId(patch.billedType) ||
    billed.companyOwnership !== 'entityOwned' ||
    isLine ||
    !recordGet ||
    !get ||
    !read ||
    !writeGrant ||
    !update
  )
    return invalid('Choose a company-owned record type you built.');
  const billedLabel = String(billed.label);
  const recordLabel = String(
    entities.find((e) => e.entityId === record)?.label ?? billedLabel,
  );

  // 2. Timing belongs to the price: only while the version is unbound (R14,
  // checked first so the owner hears why), then one binding per record type
  // and per plan id (R3).
  if (patch.timing && plan.bindings)
    return invalid(
      "Timing is part of the plan's price; add a new version of the plan with it.",
    );
  // BILLING-MANY-1: a record type may carry several named bindings, each
  // under its own plan; a second binding under the same name (the first is
  // unnamed) or the same plan is still refused, and so is one that would
  // bill the same time, meter or fee again (fix round 1, D1; round 2, N1). Every binding on
  // one type reads one customer and drafts onto one invoice type in one
  // currency, so one Generate charges drafts them onto one invoice.
  const named = (patch.ids ?? deriveBindingIds(patch)).quoteQueryId;
  const alreadyBills = (label: string, planId: string) =>
    `${label} already bills under rate plan ${planId}${patch.binding === undefined ? '' : ` as "${patch.binding}"`}. Changing a binding is not available yet.`;
  const siblings: Json[] = [];
  /** Every binding the one Generate of the record drafts, its lines' too. */
  const together: Json[] = [];
  const recordOf = (entityId: string | undefined) =>
    String(
      targetOf(
        rows(authored, 'relations').find(
          (r) =>
            r.lifecycle !== 'retired' &&
            r.ownership === 'parentScopedChild' &&
            targetOf(r.sourceEntity) === entityId,
        )?.targetEntity,
      ) ?? entityId,
    );
  let sameName: { id: string; label: string } | undefined;
  for (const other of plans) {
    if (!other.bindings) continue;
    const bills = billedTypeOf(authored, other);
    const sibling = bills?.entityId === patch.billedType;
    const label = bills?.label ?? billedLabel;
    if (other.id === patch.plan.id)
      return invalid(alreadyBills(label, String(other.id)));
    if (sibling || recordOf(bills?.entityId) === record) together.push(other);
    if (!sibling) continue;
    siblings.push(other);
    if ((other.bindings as Json).quoteQueryId === named)
      sameName = { id: String(other.id), label };
  }
  // A name already used is said first; a new or missing name never hides
  // that the work itself is billed already.
  if (sameName && patch.binding !== undefined)
    return invalid(alreadyBills(sameName.label, sameName.id));
  const twice = billedTwiceProblem(
    billedLabel,
    billedWork(plan),
    siblings.map((sibling) => billedWork(sibling)),
  );
  if (twice) return invalid(twice);
  if (sameName)
    return invalid(
      `${sameName.label} already bills under rate plan ${sameName.id}. Name this binding, such as "fees", to bill it a second way.`,
    );
  // The record type's one Generate charges, once a binding drafts.
  let sharedGenerateId: string | undefined;
  for (const sibling of together) {
    const bindings = sibling.bindings as Json;
    const interval = bindings.agreedInterval as Json | undefined;
    const drafted = bindings.drafts as Json | undefined;
    if (interval?.customerFieldId !== patch.roles.customer)
      return invalid(
        `Every binding on ${recordLabel} bills the same customer; choose the customer its other binding reads.`,
      );
    if (!drafted || !patch.drafts) continue;
    if (drafted.documentEntityId !== patch.drafts.documentType)
      return invalid(
        `Every binding on ${recordLabel} drafts onto one invoice type; choose the one its other binding drafts onto.`,
      );
    if (sibling.currency !== plan.currency)
      return invalid(otherCurrency(recordLabel, String(sibling.currency)));
    sharedGenerateId = String(drafted.generateOperationId);
  }

  // 3. The invoice type (R8), then the roles through the shared resolver.
  const before = normalizeApplicationPackage(
    authored,
  ) as VersionedNormalizedApplicationPackage;
  // RATED-SOURCES-2: one billing path per record type (the compiler refuses
  // it too, in `collectProblem`); said here so the owner hears it at apply.
  const collected = documentGenerationsOf(before).find(
    (g) =>
      g.target.kind === 'collect' &&
      g.target.sources.some((src) => src.entityId === patch.billedType),
  );
  if (collected)
    return invalid(
      `${billedLabel} is collected by ${collected.label} already; bill it one way.`,
    );
  let document:
    | {
        entityId: string;
        label: string;
        lineEntityId: string;
        counterparty: { entityId: string; label: string };
      }
    | undefined;
  if (patch.drafts) {
    const bound = bindOpenItems(before);
    const item =
      bound.status === 'bound'
        ? [...bound.binding.operations.values()].find(
            (binding) =>
              isOpenItemIssue(binding) &&
              binding.item.entityId === patch.drafts!.documentType,
          )
        : undefined;
    const declared = isOpenItemIssue(item) ? item.item : undefined;
    const relation =
      declared &&
      rows(authored, 'relations').find(
        (r) => r.relationId === declared.counterpartyRelationId,
      );
    if (
      !declared ||
      declared.direction !== 'receivable' ||
      declared.side !== 'debit' ||
      !declared.lines ||
      !relation
    )
      return invalid('Choose an invoice type: a receivable with lines.');
    const counterpartyId = String(targetOf(relation.targetEntity));
    document = {
      entityId: declared.entityId,
      label: String(
        entities.find((e) => e.entityId === declared.entityId)?.label ??
          declared.entityId,
      ),
      lineEntityId: declared.lines.entityId,
      counterparty: {
        entityId: counterpartyId,
        label: String(
          entities.find((e) => e.entityId === counterpartyId)?.label ??
            counterpartyId,
        ),
      },
    };
  }
  const roles = rolesProblem(
    before,
    patch,
    billedLabel,
    document?.counterparty,
  );
  if (roles) return invalid(roles);

  // 3b. Booking possession (slice 1b; R6 is a role check above): the slot
  // is a tracked role the billed type owns, in the plan's unit,
  // read through the owner's bookings read (R7). The check is the public
  // service-use provider's own, the one the compiler runs.
  let possession:
    { readonly usageQueryId: string; readonly slotId: string } | undefined;
  if (patch.source.kind === 'bookingPossession') {
    const usageQueryId = (patch.ids ?? deriveBindingIds(patch)).usageQueryId;
    const usage = before.queries.find((q) => q.queryId === usageQueryId);
    const model = usage && 'readModel' in usage ? usage.readModel : undefined;
    const provider = serviceUseProvider(BOOKING_USAGE_BINDING);
    if (
      !usage ||
      !model ||
      !provider ||
      usage.lifecycle !== 'active' ||
      model.binding !== BOOKING_USAGE_BINDING ||
      model.queries.owner?.targetId !== get.queryId ||
      usage.sourceEntity.targetId !== patch.billedType ||
      provider.subjectProblem(
        before,
        usage,
        patch.source.slotId,
        String(plan.serviceUnit),
      ) !== undefined
    )
      return invalid(
        `Choose a tracked booking slot that ${billedLabel} owns, in ${String(plan.serviceUnit)}.`,
      );
    possession = { usageQueryId: usage.queryId, slotId: patch.source.slotId };
  }

  /** The stages of the record that Generate is limited to. */
  const stages = patch.within ? patch.within.stages : patch.stages;

  // 4. Derived IDs: recorded ones are replayed verbatim, never re-derived.
  const ids: RecordedBindingIds = patch.ids ?? deriveBindingIds(patch);
  if (patch.drafts && (!ids.generateOperationId || !ids.generatePermissionId))
    return invalid('Rate plan binding IDs for Generate charges are missing.');
  const taken = (
    [
      ['Permission', 'permissions', 'permissionId', ids.quotePermissionId],
      ['Permission', 'permissions', 'permissionId', ids.termsPermissionId],
      ['Query', 'queries', 'queryId', ids.quoteQueryId],
      ['Action', 'operations', 'operationId', ids.publishOperationId],
      ['Action', 'operations', 'operationId', ids.overrideOperationId],
      ['Action', 'operations', 'operationId', ids.assignmentOperationId],
      ...(patch.drafts && sharedGenerateId === undefined
        ? ([
            [
              'Permission',
              'permissions',
              'permissionId',
              ids.generatePermissionId!,
            ],
            ['Action', 'operations', 'operationId', ids.generateOperationId!],
          ] as const)
        : []),
    ] as const
  ).find(([, table, key, value]) =>
    rows(authored, table).some((row) => row[key] === value),
  );
  if (taken)
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `${taken[0]} ${taken[3]} already exists.`,
    );

  // 5. Write on a copy. The terms field first, as a Customize text field is
  // created (field, list column, get selection), then widened to hold a
  // rate table; an existing field is reused only if it already can (R17).
  const work = structuredClone(authored);
  const termsField = rows(work, 'fields').find(
    (f) => f.fieldId === ids.termsFieldId,
  );
  if (termsField) {
    const type = termsField.fieldType as Json;
    if (
      targetOf(termsField.entity) !== patch.billedType ||
      type.kind !== 'textFieldType' ||
      Number(type.maximumLength) < 4000
    )
      return invalid(
        `${String(termsField.label)} on ${billedLabel} is too short to hold a rate table; it must allow 4000 characters.`,
      );
  } else {
    const added = addField(
      work,
      {
        kind: 'addField',
        entity: patch.billedType,
        field: {
          label:
            patch.binding === undefined
              ? 'Billing proposal'
              : `${bindingWords(patch.binding)} billing proposal`,
          type: 'text',
        },
        screens: 'record',
      },
      previous,
    );
    if (added) return added;
    const created = rows(work, 'fields').at(-1)!;
    if (created.fieldId !== ids.termsFieldId)
      return invalid(
        `${String(created.label)} on ${billedLabel} must have the ID ${ids.termsFieldId}.`,
      );
    (created.fieldType as Json).maximumLength = 4000;
  }
  const workPermissions = rows(work, 'permissions');
  const workQueries = rows(work, 'queries');
  const workOperations = rows(work, 'operations');
  const find = (table: Json[], key: string, value: string) =>
    table.find((row) => row[key] === value)!;
  const workGet = find(workQueries, 'queryId', String(get.queryId));
  // PAIRS-FIX-1: the price actions and Generate are copies of Edit without
  // its approval, which is about edits and stays on Edit.
  const workUpdate = {
    ...find(workOperations, 'operationId', String(update.operationId)),
  };
  delete workUpdate.changeApproval;
  // Dedicated grants: the quote reads under its own copy of the type's read
  // grant, the price actions write under their own copy of its update grant.
  workPermissions.push(
    {
      ...find(workPermissions, 'permissionId', String(read.permissionId)),
      permissionId: ids.quotePermissionId,
    },
    {
      ...find(workPermissions, 'permissionId', String(writeGrant.permissionId)),
      permissionId: ids.termsPermissionId,
    },
  );
  workQueries.push({
    ...workGet,
    queryId: ids.quoteQueryId,
    permission: ref('permissionReference', ids.quotePermissionId),
    selections: (workGet.selections as Json[]).map((s, i) => ({
      ...s,
      selectionId: `${namespace}:selection.custom_${ids.stem}_billing_quote_${String(i)}`,
    })),
    readModel: {
      capability: ref('capabilityReference', BILLING_QUOTE_CAPABILITY),
      binding: 'northstar.billing:read_model.quote',
      queries: {
        evidence: ref('queryReference', String(get.queryId)),
        ...(patch.within && {
          [BILLING_PARENT_QUERY_KEY]: ref(
            'queryReference',
            String(recordGet.queryId),
          ),
        }),
      },
      resultFields: {
        explanation: `${namespace}:metric.custom_${ids.stem}_billing_explanation`,
      },
    },
  });
  // A person confirms every price change, also when the assistant asks. Each
  // action carries the name the preview gives it, so the confirmation step
  // names it too.
  // A named binding's carry its words, so two bindings are told apart.
  const own =
    patch.binding === undefined
      ? ''
      : `${bindingWords(patch.binding).toLowerCase()} `;
  for (const [operationId, label] of [
    [ids.publishOperationId, `Publish ${own}prices`],
    [ids.overrideOperationId, `Override ${own}price`],
    [ids.assignmentOperationId, `Assign ${own}price`],
  ] as const)
    workOperations.push({
      ...workUpdate,
      operationId,
      label,
      tier: 'o1',
      confirmation: 'humanRequired',
      permission: ref('permissionReference', ids.termsPermissionId),
      readBack: ref('queryReference', String(get.queryId)),
      effect: {
        kind: 'registeredCapabilityEffect',
        schemaVersion: version,
        capability: ref('capabilityReference', BILLING_TERMS_CAPABILITY),
      },
    });
  const bound = rows(work, 'billingPlans').find(
    (p) => p.id === patch.plan.id && p.version === patch.plan.version,
  )!;
  bound.bindings = {
    quoteQueryId: ids.quoteQueryId,
    evidenceQueryId: String(get.queryId),
    agreedInterval: {
      customerFieldId: patch.roles.customer,
      currencyFieldId: patch.roles.currency,
      startFieldId: patch.roles.start,
      endFieldId: patch.roles.end,
      ...(patch.roles.quantity !== undefined && {
        quantityFieldId: patch.roles.quantity,
      }),
      zone: patch.roles.zone,
    },
    termsQueryId: String(get.queryId),
    termsFieldId: ids.termsFieldId,
    publishOperationId: ids.publishOperationId,
    overrideOperationId: ids.overrideOperationId,
    assignmentOperationId: ids.assignmentOperationId,
    arrearsSource: possession
      ? {
          kind: 'evidenceQuery',
          queryId: possession.usageQueryId,
          protocol: SERVICE_USE_PROTOCOL,
          subjectId: possession.slotId,
          ...(patch.source.kind === 'bookingPossession' &&
            patch.source.earlyReturn && {
              earlyReturn: patch.source.earlyReturn,
            }),
          ...(patch.source.kind === 'bookingPossession' &&
            patch.source.earlyHandOver && {
              earlyHandOver: patch.source.earlyHandOver,
            }),
        }
      : { kind: 'agreedInterval' },
  };
  if (patch.serviceEnds) {
    const problem = serviceEndProblem(
      authored,
      patch.billedType,
      billedLabel,
      patch.serviceEnds,
    );
    if (problem) return invalid(problem);
    bound.bindings = {
      ...(bound.bindings as Json),
      serviceEnds: patch.serviceEnds,
    };
    // The schema's own reasons, in words, before the design is compiled.
    const read = BillingPlanSchema.safeParse(bound);
    if (!read.success)
      return invalid(
        read.error.issues[0]?.message ?? 'This rule cannot end that way.',
      );
  }
  if (patch.pricedBy) {
    const pricedBy = pricedByOf(work, patch.pricedBy);
    if (!pricedBy) return invalid(pricedByProblem(billedLabel));
    bound.bindings = { ...(bound.bindings as Json), pricedBy };
  }
  if (patch.rhythm) {
    const rhythm = rhythmOf(work, patch, previous);
    if ('status' in rhythm) return rhythm as Outcome;
    bound.bindings = { ...(bound.bindings as Json), rhythm };
  }
  const requirements = rows(work, 'capabilityRequirements');
  const require = (capabilityId: string, effects: string[]) => {
    if (!requirements.some((c) => c.capabilityId === capabilityId))
      requirements.push(capabilityRequirement(capabilityId, effects));
  };
  require(BILLING_TERMS_CAPABILITY, ['recordMutation']);
  require(BILLING_QUOTE_CAPABILITY, ['read']);

  // 6. Generate charges: the two relaxed fields (§1.1), the dedicated grant
  // and the person-confirmed action that reads back the quote. One per record
  // type (BILLING-MANY-1 fix round 1, D2): a binding added beside one that
  // drafts joins its Generate, with no button, action or grant of its own.
  if (patch.drafts && document) {
    relaxDraftedDocumentFields(work, document.entityId, document.lineEntityId);
    bound.bindings = {
      ...(bound.bindings as Json),
      drafts: {
        generateOperationId: sharedGenerateId ?? ids.generateOperationId!,
        documentEntityId: document.entityId,
        ...(patch.drafts.lines && { lines: patch.drafts.lines }),
        ...(patch.drafts.wordsField && {
          wordsFieldId: patch.drafts.wordsField,
        }),
        ...(patch.within && {
          within: {
            relationId: patch.within.relation,
            ...(patch.stages && {
              stages: {
                fieldId: patch.stages.stateField,
                states: patch.stages.states,
              },
            }),
          },
        }),
      },
    };
  }
  if (patch.drafts && document && sharedGenerateId === undefined) {
    const create = permissions.find(
      (p) =>
        p.permissionId ===
        document.entityId.replace(':entity.', ':permission.') + '_create',
    );
    if (!create)
      return invalid('Choose an invoice type: a receivable with lines.');
    workPermissions.push({
      ...find(workPermissions, 'permissionId', String(create.permissionId)),
      permissionId: ids.generatePermissionId!,
    });
    const generateLabel = 'Generate charges';
    const generate: Json = {
      ...workUpdate,
      operationId: ids.generateOperationId!,
      label: generateLabel,
      tier: 'o1',
      confirmation: 'humanRequired',
      permission: ref('permissionReference', ids.generatePermissionId!),
      readBack: ref(
        'queryReference',
        patch.within ? String(recordGet.queryId) : ids.quoteQueryId,
      ),
      effect: {
        kind: 'registeredCapabilityEffect',
        schemaVersion: version,
        capability: ref('capabilityReference', BILLING_GENERATE_CAPABILITY),
      },
    };
    delete generate.precondition;
    if (stages) generate.precondition = chargeStagesPrecondition(stages);
    workOperations.push(generate);
    // The record Task on the billed type's page: one step bound to the
    // record and its revision, as Customize adds page actions (addLink,
    // declareLifecycle). The owner's command-bar button (a pop-up action)
    // is offered for exactly this Task. Its IDs follow Generate's recorded
    // operation ID, so replay never re-derives them.
    const detail = rows(work, 'surfaces').find(
      (s) =>
        s.surfaceId === record.replace(':entity.', ':surface.') + '_detail',
    );
    if (!detail || detail.surfaceRole !== 'record')
      return invalid('Choose a company-owned record type you built.');
    const actions = recordComposition(work, detail, record).actions as Json[];
    const taskId = ids.generateOperationId!.replace(':operation.', ':action.');
    if (actions.some((a) => a.actionId === taskId))
      return refusal(
        'CUSTOMIZE_DUPLICATE_LABEL',
        `Action ${taskId} already exists.`,
      );
    if (actions.length >= RECORD_ACTION_DISPLAY_LIMIT)
      return invalid(
        `The ${recordLabel} page already shows ${String(RECORD_ACTION_DISPLAY_LIMIT)} actions; ${generateLabel} needs one more.`,
      );
    actions.push({
      actionId: taskId,
      label: generateLabel,
      description: `Draft this ${recordLabel}'s charges onto a draft ${document.label}.`,
      orderKey: nextOrder(actions),
      conditions: [],
      inputs: [],
      steps: [
        {
          stepId: ids.generateOperationId!.replace(':operation.', ':step.'),
          operation: ref('operationReference', ids.generateOperationId!),
          bindings: [
            {
              path: ['recordId'],
              value: { source: 'record', field: 'recordId' },
            },
            {
              path: ['expectedRevision'],
              value: { source: 'record', field: 'revision' },
            },
          ],
        },
      ],
    });
    require(BILLING_GENERATE_CAPABILITY, ['recordMutation']);
  }
  // BOOKED-STAGES-1 (review B2): the one Generate of a record type takes the
  // stages the newest binding states; one that states none leaves its limit.
  // SEVERAL-UNITS-1: those are the record's; a line's own stand in its plan.
  if (
    patch.within &&
    patch.stages &&
    (!patch.drafts || !chargeStagesKnown(work, patch.billedType, patch.stages))
  )
    return invalid(
      `The stages ${billedLabel} can be billed in changed since this was drafted; draft it again.`,
    );
  if (stages) {
    if (!patch.drafts || !chargeStagesKnown(work, record, stages))
      return invalid(
        `The stages ${recordLabel} can be billed in changed since this was drafted; draft it again.`,
      );
    const shared = workOperations.find(
      (o) => o.operationId === sharedGenerateId,
    );
    const limit = chargeStagesPrecondition(stages);
    if (shared && !isDeepStrictEqual(shared.precondition, limit)) {
      // A placed button's contract carries the condition of its operation.
      const placed = rows(work, 'surfaces')
        .flatMap((s) => rows(s, 'popupActions'))
        .find(
          (p) =>
            p.status !== 'retired' &&
            (p.target as Json | undefined)?.kind !== 'tickedRows' &&
            (p.target as Json | undefined)?.operationId === sharedGenerateId,
        );
      if (placed)
        return invalid(
          `A button on ${recordLabel} runs Generate charges, which this change limits to stages. Remove that button first and place it again afterwards.`,
        );
      shared.precondition = limit;
    }
  }
  // 7. Timing, while the version is unbound (checked above).
  if (patch.timing) {
    const components = bound.components as Json[];
    for (const [componentId, timing] of Object.entries(patch.timing)) {
      const component = components.find((c) => c.id === componentId);
      if (!component)
        return invalid(
          `Rate plan ${patch.plan.id} has no component ${componentId}.`,
        );
      component.timing = timing;
    }
  }
  // PAUSE-RENT-1: a type that records down time is not billed past it.
  // Asked once the timing chosen with the binding stands in the plan.
  if (
    recordsPauses(work, patch.billedType) &&
    pausesUnseenBy(work, patch.billedType).includes(patch.plan.id)
  )
    return invalid(
      `A ${billedLabel} records when its booked record did not work, and that time is not charged. This rule would charge it by the agreed dates or in advance. Bill it from the hand-over to the return.`,
    );
  if (
    recordsPauses(work, patch.billedType, 'stops') &&
    stopsUndoneBy(work, patch.billedType).includes(patch.plan.id)
  )
    return invalid(
      `The charge of a ${billedLabel} can stop before the return. This rule charges to the agreed end or for a minimum term, whenever it comes back, so the two do not fit. Bill it to the return.`,
    );
  // 8. The bound plan parses (its rules depend on the bindings) (R15).
  const parsed = BillingPlanSchema.safeParse(bound);
  if (!parsed.success)
    return invalid(
      `Rate plan ${patch.plan.id}: ${parsed.error.issues[0]?.message ?? 'the plan does not parse'}`,
    );
  // RHYTHM-CUSTOMER-1: no answer typed later may be one the plan cannot follow.
  const unfollowed = rhythmProblem(parsed.data);
  if (unfollowed) return invalid(`Rate plan ${patch.plan.id}: ${unfollowed}.`);
  // The checks that need the written release: the roles as the compiler
  // reads them, the drafted lines' classifications (R9-R11) and the
  // invoice's remaining required fields (R12).
  const after = normalizeApplicationPackage(
    work,
  ) as VersionedNormalizedApplicationPackage;
  if (after.languageVersion !== 'v6') return invalid('Choose a v6 release.');
  const afterPlan = (after.billingPlans ?? []).find(
    (p) => p.id === patch.plan.id && p.version === patch.plan.version,
  ) as AuthoredBillingPlan | undefined;
  if (!afterPlan || !billingPlanRoles(after, afterPlan))
    return invalid(
      `Choose a currency field and a start and end date-time on ${billedLabel}.`,
    );
  // SEVERAL-UNITS-1: what a line's price and another way of billing would both
  // charge, in either order of adding them (the compiler asks the same).
  const twiceCharged = chargedTwiceProblem(after);
  if (twiceCharged) return invalid(twiceCharged);
  if (patch.pricedBy && !pricedByResolves(after, afterPlan, patch.billedType))
    return invalid(pricedByProblem(billedLabel));
  if (patch.drafts && document) {
    const bindingAfter = bindOpenItems(after);
    const item =
      bindingAfter.status === 'bound'
        ? [...bindingAfter.binding.operations.values()].find(
            (binding) =>
              isOpenItemIssue(binding) &&
              binding.item.entityId === document.entityId,
          )
        : undefined;
    if (!isOpenItemIssue(item))
      return invalid('Choose an invoice type: a receivable with lines.');
    // BILLING-RULES-REDO-1 fix lane: drafted charges write their amounts
    // directly, so a priced line type is refused here as the compiler does.
    if (pricedLineEntities(after).has(item.item.lines!.entityId))
      return invalid(PRICED_LINES_NOT_SUPPLIED);
    const classified = draftLinesProblem(after, afterPlan, item.item, item.tax);
    if ('message' in classified) return invalid(classified.message);
    const written = new Set([
      item.item.currencyFieldId,
      item.item.lines!.amountFieldId,
      item.item.stateFieldId,
      ...classified.written,
    ]);
    const writtenLinks = new Set([
      item.item.counterpartyRelationId,
      item.item.lines!.relationId,
    ]);
    const holders = new Map([
      [document.entityId, document.label],
      [
        document.lineEntityId,
        String(
          entities.find((e) => e.entityId === document.lineEntityId)?.label ??
            document.lineEntityId,
        ),
      ],
    ]);
    const unfilled =
      after.fields.find(
        (f) =>
          holders.has(f.entity.targetId) &&
          f.lifecycle === 'active' &&
          mustBeGiven(f) &&
          !written.has(f.fieldId),
      ) ??
      after.relations.find(
        (r) =>
          holders.has(r.sourceEntity.targetId) &&
          r.lifecycle === 'active' &&
          mustBeGiven(r) &&
          !writtenLinks.has(r.relationId),
      );
    if (unfilled) {
      const holder =
        'entity' in unfilled
          ? unfilled.entity.targetId
          : unfilled.sourceEntity.targetId;
      const label =
        'entity' in unfilled
          ? unfilled.label
          : String(
              rows(work, 'relations').find(
                (r) => r.relationId === unfilled.relationId,
              )?.label ?? unfilled.relationId,
            );
      return invalid(
        `Generate cannot fill ${label} on ${holders.get(holder) ?? holder}. Charges can be drafted only into an invoice type whose other fields are optional.`,
      );
    }
  }
  for (const key of Object.keys(work)) authored[key] = work[key];
  return null;
}

/**
 * The two invoice fields a supplier's draft cannot fill (BILLING-BINDINGS
 * §1.1, door D2): the invoice's first field (its name) and its line number
 * become optional. One function for every supplier: Generate charges
 * (`bindRatePlan`) and a billed generation (X5-DOCGEN slice 2, W4) relax the
 * same two fields, never a second rule.
 */
export function relaxDraftedDocumentFields(
  work: Json,
  documentEntityId: string,
  lineEntityId: string,
): void {
  const nameField = rows(work, 'fields')
    .filter(
      (f) =>
        targetOf(f.entity) === documentEntityId &&
        String(f.fieldId).includes(':field.'),
    )
    .sort((a, b) => Number(a.orderKey) - Number(b.orderKey))[0];
  const lineNumberId =
    lineEntityId.replace(':entity.', ':field.') + '_line_number';
  for (const f of rows(work, 'fields'))
    if (f === nameField || f.fieldId === lineNumberId) askedOfNobody(f);
}
