import type { VersionedNormalizedApplicationPackage } from '@north-star/canonical-model';
import {
  BILLING_GENERATE_CAPABILITY,
  BILLING_QUOTE_CAPABILITY,
  BILLING_TERMS_CAPABILITY,
  billingEvidenceQuery,
  type AuthoredBillingPlan,
} from '../../canonical-model/src/billing.js';
import { TAX_CODE_PATTERN } from '../../canonical-model/src/document-tax.js';
import {
  bindOpenItems,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import type { DocumentTaxBinding } from '../../canonical-model/src/document-tax.js';
import { resolveEngineRoleSource } from '../../canonical-model/src/engine-role-source.js';
import {
  BILLING_PARENT_QUERY_KEY,
  billingPlanRoles,
} from '../../canonical-model/src/billing-role-sources.js';
import { serviceUseProvider } from '../../canonical-model/src/service-evidence.js';

// Quote declarations can be compiled before sources attach. A live binding
// must resolve every dependency to a scoped, permissioned release member.
export function billingBindingProblem(
  def: VersionedNormalizedApplicationPackage,
) {
  if (def.languageVersion !== 'v6') return;
  const plans = def.billingPlans ?? [];
  const owners = new Set<string>(),
    publishers = new Set<string>();
  // Every bound plan's quote query and terms writes sit inside the Billing
  // grants: several plans may share one grant pair, as the old names forced.
  const boundQuotes = new Set<string>(),
    boundWrites = new Set<string>(),
    boundGenerates = new Set<string>(),
    generators = new Set<string>();
  for (const { bindings } of plans)
    if (bindings) {
      boundQuotes.add(bindings.quoteQueryId);
      boundWrites
        .add(bindings.publishOperationId)
        .add(bindings.overrideOperationId)
        .add(bindings.assignmentOperationId);
      if (bindings.drafts)
        boundGenerates.add(bindings.drafts.generateOperationId);
    }
  for (const p of plans) {
    const b = p.bindings;
    if (!b) continue;
    const outer = def.queries.find((q) => q.queryId === b.quoteQueryId);
    const source = def.queries.find((q) => q.queryId === b.evidenceQueryId);
    const terms = def.queries.find((q) => q.queryId === b.termsQueryId);
    const writes = [
      b.publishOperationId,
      b.overrideOperationId,
      b.assignmentOperationId,
    ];
    const model = outer && 'readModel' in outer ? outer.readModel : null;
    const selectedField = (q: typeof source, fieldId: string) =>
      q?.queryType === 'get' &&
      q.legalEntityScope?.cardinality === 'exactlyOne' &&
      !q.readModel &&
      q.lifecycle === 'active' &&
      q.selections.some((s) => s.field.targetId === fieldId)
        ? def.fields.find(
            (f) =>
              f.fieldId === fieldId &&
              f.entity.targetId === q.sourceEntity.targetId,
          )
        : undefined;
    // Permissions are bound by their declared role, never by name: the quote
    // reads the billed record type under its own read grant (not the source
    // query's), and the three terms writes share one write grant on the terms
    // record type that is not a read.
    const declared = (permissionId: string) =>
      def.permissions.find(
        (a) => a.permissionId === permissionId && a.lifecycle === 'active',
      );
    // Each grant is dedicated, as the old names forced: no active query but a
    // bound quote reads under the quote grant, and no operation but a bound
    // plan's terms writes holds the terms grant.
    const quotePermission = (permissionId: string) =>
      declared(permissionId)?.action === 'read' &&
      declared(permissionId)?.resource.targetId ===
        source?.sourceEntity.targetId &&
      permissionId !== source?.permission.targetId &&
      !def.queries.some(
        (q) =>
          !boundQuotes.has(q.queryId) &&
          q.lifecycle === 'active' &&
          q.permission.targetId === permissionId,
      );
    const termsPermissionId = def.operations.find(
      (o) => o.operationId === b.publishOperationId,
    )?.permission.targetId;
    const termsPermission = (permissionId: string) =>
      permissionId === termsPermissionId &&
      ['create', 'update', 'transition'].includes(
        declared(permissionId)?.action ?? 'read',
      ) &&
      declared(permissionId)?.resource.targetId ===
        terms?.sourceEntity.targetId &&
      !def.operations.some(
        (o) =>
          !boundWrites.has(o.operationId) &&
          o.lifecycle === 'active' &&
          o.permission.targetId === permissionId,
      );
    const arrears = b.arrearsSource;
    if (arrears?.kind === 'periodMeter') {
      const boundFields = [
        arrears.openingReadingFieldId,
        arrears.closingReadingFieldId,
        arrears.openingInstantFieldId,
        arrears.closingInstantFieldId,
      ];
      if (
        new Set(boundFields).size !== 4 ||
        ![arrears.openingReadingFieldId, arrears.closingReadingFieldId].every(
          (id) => {
            const type = selectedField(source, id)?.fieldType;
            return (
              type?.kind === 'quantityFieldType' &&
              type.baseUnit.targetId === arrears.unit &&
              type.scale <= 9 &&
              type.precision - type.scale <= 18
            );
          },
        ) ||
        ![arrears.openingInstantFieldId, arrears.closingInstantFieldId].every(
          (id) =>
            selectedField(source, id)?.fieldType.kind === 'dateTimeFieldType',
        ) ||
        !p.components.some((c) => c.kind === 'meter') ||
        p.components.some(
          (c) =>
            c.kind === 'time' ||
            (c.kind === 'meter' &&
              (c.allowanceBasis.kind !== 'perCycle' ||
                c.streamId !== arrears.streamId ||
                c.unit !== arrears.unit)),
        )
      )
        return 'BILLING_METER_SOURCE_REQUIRED';
      // A meter rates readings: it has no commercial quantity to multiply by.
      if (p.components.some((c) => c.kind === 'fixed' && c.perQuantity))
        return 'BILLING_METER_SOURCE_REQUIRED';
    }
    // BILLING-G8: cumulative readings beside an interval or service-use
    // source, as reading and instant pairs on the billed record. A reading is
    // an exact quantity in its stream's unit, its instant a date-time; every
    // bound field is distinct and selected by the evidence query. The parse
    // already ties each declared stream to exactly one meter.
    const readings = b.meterReadings;
    if (readings) {
      const fields = readings.flatMap((m) =>
        m.readings.flatMap((r) => [r.readingFieldId, r.instantFieldId]),
      );
      // Under service use the return moves and the agreed end does not, so
      // a reading stamped with the agreed end would sit in the wrong cycle
      // (build review finding 4).
      if (
        arrears?.kind === 'periodMeter' ||
        (billingEvidenceQuery(arrears) !== undefined &&
          readings.some((m) =>
            m.readings.some(
              (r) => r.instantFieldId === b.agreedInterval?.endFieldId,
            ),
          )) ||
        new Set(fields).size !== fields.length ||
        readings.some((m) =>
          m.readings.some((r) => {
            const type = selectedField(source, r.readingFieldId)?.fieldType;
            return (
              type?.kind !== 'quantityFieldType' ||
              type.baseUnit.targetId !== m.unit ||
              type.scale > 9 ||
              type.precision - type.scale > 18 ||
              selectedField(source, r.instantFieldId)?.fieldType.kind !==
                'dateTimeFieldType'
            );
          }),
        )
      )
        return 'BILLING_METER_SOURCE_REQUIRED';
    }
    const evidence = billingEvidenceQuery(arrears);
    if (evidence) {
      // Any read model that implements the declared service-use protocol can
      // supply actual use. The protocol's provider checks its own subject.
      const usage = def.queries.find((q) => q.queryId === evidence.queryId);
      const model = usage && 'readModel' in usage ? usage.readModel : null;
      const provider = serviceUseProvider(model?.binding);
      if (
        !usage ||
        !model ||
        !provider ||
        usage.queryType !== 'get' ||
        usage.legalEntityScope?.cardinality !== 'exactlyOne' ||
        model.queries.owner?.targetId !== source?.queryId ||
        usage.sourceEntity.targetId !== source?.sourceEntity.targetId ||
        provider.subjectProblem(def, usage, evidence.subjectId, p.serviceUnit)
      )
        return 'BILLING_EVIDENCE_SOURCE_REQUIRED';
    }
    const interval = b.agreedInterval;
    // B7: a record quantity is read only where the agreed band is billed. An
    // evidence source rates its legs' quantity and a meter its readings, so a
    // record quantity bound beside either would be declared and never read.
    if (
      interval?.quantityFieldId !== undefined &&
      arrears !== undefined &&
      arrears.kind !== 'agreedInterval'
    )
      return 'BILLING_SOURCE_FIELDS_REQUIRED';
    // The plan declares which source holds each commercial role, resolved
    // by declaration through the shared engine-role resolver, never by name:
    // a required text or a required link for the customer, one ISO 4217 code
    // for the currency, an instant (stored or logical) for each bound, on the
    // billed record or its parent. An optional free-text field such as notes
    // cannot bind.
    if (
      b.evidenceFieldId ||
      !interval ||
      outer?.queryType !== 'get' ||
      !billingPlanRoles(def, p) ||
      (arrears?.kind !== 'periodMeter' &&
        !readings &&
        p.components.some((c) => c.kind === 'meter'))
    )
      return 'BILLING_SOURCE_FIELDS_REQUIRED';
    if (
      owners.has(b.quoteQueryId) ||
      publishers.has(b.publishOperationId) ||
      outer.lifecycle !== 'active' ||
      outer.legalEntityScope?.cardinality !== 'exactlyOne' ||
      !quotePermission(outer.permission.targetId) ||
      model?.capability.targetId !== BILLING_QUOTE_CAPABILITY ||
      model.queries.evidence?.targetId !== b.evidenceQueryId ||
      !model.resultFields.explanation ||
      Object.keys(model.queries).some(
        (key) => key !== 'evidence' && key !== BILLING_PARENT_QUERY_KEY,
      ) ||
      Object.keys(model.resultFields).length !== 1 ||
      outer.sourceEntity.targetId !== source?.sourceEntity.targetId ||
      selectedField(terms, b.termsFieldId)?.fieldType.kind !==
        'textFieldType' ||
      new Set(writes).size !== 3 ||
      writes.some((id) => {
        const op = def.operations.find((o) => o.operationId === id);
        return (
          publishers.has(id) ||
          op?.effect.kind !== 'registeredCapabilityEffect' ||
          op.effect.capability.targetId !== BILLING_TERMS_CAPABILITY ||
          op.lifecycle !== 'active' ||
          !termsPermission(op.permission.targetId) ||
          op.readBack.targetId !== terms?.queryId
        );
      })
    )
      return 'Billing requires distinct registered operations and exact scoped source, terms and explanation queries under the Billing grants.';
    owners.add(b.quoteQueryId);
    writes.forEach((id) => publishers.add(id));
    if (b.drafts) {
      if (generators.has(b.drafts.generateOperationId))
        return 'BILLING_DRAFT_TARGET_INVALID';
      generators.add(b.drafts.generateOperationId);
      const problem = billingDraftProblem(def, p, boundGenerates);
      if (problem) return problem;
    }
  }
  for (const op of def.operations)
    if (
      op.effect.kind === 'registeredCapabilityEffect' &&
      op.effect.capability.targetId === BILLING_GENERATE_CAPABILITY &&
      !generators.has(op.operationId)
    )
      return 'Unbound billing generate operation';
  for (const q of def.queries)
    if (
      'readModel' in q &&
      q.readModel?.capability.targetId === BILLING_QUOTE_CAPABILITY &&
      !owners.has(q.queryId)
    )
      return 'Unbound billing quote query';
  for (const op of def.operations)
    if (
      op.effect.kind === 'registeredCapabilityEffect' &&
      op.effect.capability.targetId === BILLING_TERMS_CAPABILITY &&
      !publishers.has(op.operationId)
    )
      return 'Unbound billing terms operation';
}

type V6 = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;

/**
 * BILLING-1 s3b: a plan's drafts bind to a declared receivable document type
 * with lines, resolved through its compiled issue binding (never by name).
 * Billing writes a draft's company, counterparty, currency and state, and a
 * line's parent and amount, nothing else, so every other required field or
 * link would refuse each draft at insert. The customer must be a required
 * link to the counterparty's record type: a typed code is never a party.
 * Generate is a registered operation of the generate capability that reads
 * back the plan's quote, under a dedicated create grant on the document type
 * that no other operation holds (a transition's grant is a holder too, R4).
 */
function billingDraftProblem(
  def: V6,
  p: AuthoredBillingPlan,
  boundGenerates: ReadonlySet<string>,
): string | undefined {
  const invalid = 'BILLING_DRAFT_TARGET_INVALID';
  const b = p.bindings!;
  const drafts = b.drafts!;
  const bound = bindOpenItems(def);
  if (bound.status !== 'bound') return invalid;
  const item = [...bound.binding.operations.values()].find(
    (binding) =>
      binding.bindingVersion === 'openItem.issue/v1' &&
      binding.item.entityId === drafts.documentEntityId,
  );
  const document =
    item?.bindingVersion === 'openItem.issue/v1' ? item.item : undefined;
  if (
    !document ||
    document.direction !== 'receivable' ||
    document.side !== 'debit' ||
    !document.lines
  )
    return invalid;
  const lines = document.lines;
  const classified = draftLinesProblem(
    def,
    p,
    document,
    item?.bindingVersion === 'openItem.issue/v1' ? item.tax : undefined,
  );
  if ('message' in classified) return `${invalid}: ${classified.message}`;
  const counterparty = def.relations.find(
    (r) => r.relationId === document.counterpartyRelationId,
  );
  const source = def.queries.find((q) => q.queryId === b.evidenceQueryId);
  const customer =
    source && b.agreedInterval
      ? resolveEngineRoleSource(
          def,
          source.sourceEntity.targetId,
          b.agreedInterval.customerFieldId,
        )
      : undefined;
  if (
    !counterparty ||
    customer?.kind !== 'link' ||
    !customer.relation.required ||
    customer.relation.targetEntity.targetId !==
      counterparty.targetEntity.targetId
  )
    return invalid;
  const written = new Set([
    document.currencyFieldId,
    lines.amountFieldId,
    document.stateFieldId,
    ...classified.written,
  ]);
  const writtenLinks = new Set([
    document.counterpartyRelationId,
    lines.relationId,
  ]);
  const entities = new Set([document.entityId, lines.entityId]);
  if (
    def.fields.some(
      (f) =>
        entities.has(f.entity.targetId) &&
        f.lifecycle === 'active' &&
        f.presence === 'required' &&
        !written.has(f.fieldId),
    ) ||
    def.relations.some(
      (r) =>
        entities.has(r.sourceEntity.targetId) &&
        r.lifecycle === 'active' &&
        r.required &&
        !writtenLinks.has(r.relationId),
    )
  )
    return invalid;
  const op = def.operations.find(
    (o) => o.operationId === drafts.generateOperationId,
  );
  const permission = def.permissions.find(
    (a) =>
      a.permissionId === op?.permission.targetId && a.lifecycle === 'active',
  );
  if (
    !op ||
    op.lifecycle !== 'active' ||
    op.effect.kind !== 'registeredCapabilityEffect' ||
    op.effect.capability.targetId !== BILLING_GENERATE_CAPABILITY ||
    op.readBack.targetId !== b.quoteQueryId ||
    permission?.action !== 'create' ||
    permission.resource.targetId !== document.entityId ||
    def.operations.some(
      (o) =>
        o.lifecycle === 'active' &&
        !boundGenerates.has(o.operationId) &&
        o.permission.targetId === permission.permissionId,
    )
  )
    return invalid;
  return undefined;
}

/**
 * BILLING-SUPPLY-SEAM: the classifications a drafted line carries. The
 * supplier writes every one the document type declares, per component:
 * the posting role when the type has a line role field (a role in its
 * allowed set; none when it has no such field, so a role is never dropped),
 * and the tax code when the type is taxed (a catalog-grammar literal, or a
 * stored text field of the billed record; none when untaxed). A supplied
 * classification field has no default: the activation backfill would fill
 * a blank line without moving its revision, past the issue fence (design
 * read amendment 1). Returns the fields the supplier then writes.
 */
function draftLinesProblem(
  def: V6,
  p: AuthoredBillingPlan,
  document: OpenItemTypeBinding,
  tax: DocumentTaxBinding | undefined,
): { readonly message: string } | { readonly written: readonly string[] } {
  const declared = p.bindings!.drafts!.lines ?? [];
  const lineEntityId = document.lines!.entityId;
  const roleFieldId = document.posting?.counterRole.lineRoleFieldId;
  const allowed = new Set(document.posting?.counterRole.allowedRoleIds ?? []);
  const codeFieldId = tax?.lineTaxCodeFieldId;
  const lineField = (fieldId: string) =>
    def.fields.find(
      (f) => f.fieldId === fieldId && f.entity.targetId === lineEntityId,
    );
  for (const fieldId of [
    roleFieldId,
    codeFieldId,
    tax?.lineExemptionReasonFieldId,
    tax?.lineExemptComponentsFieldId,
  ])
    if (fieldId !== undefined) {
      const field = lineField(fieldId);
      if (field && 'defaultValue' in field && field.defaultValue !== undefined)
        return { message: 'a supplied line classification has no default' };
    }
  const components = new Set(p.components.map((c) => c.id));
  const seen = new Set<string>();
  for (const entry of declared) {
    if (!components.has(entry.componentId) || seen.has(entry.componentId))
      return {
        message: 'each drafted line names one distinct plan component',
      };
    seen.add(entry.componentId);
  }
  const entryOf = (componentId: string) =>
    declared.find((entry) => entry.componentId === componentId);
  const evidence = def.queries.find(
    (q) => q.queryId === p.bindings!.evidenceQueryId,
  );
  for (const component of p.components) {
    const entry = entryOf(component.id);
    if (roleFieldId !== undefined) {
      if (entry?.roleId === undefined || !allowed.has(entry.roleId))
        return {
          message:
            'every component names a posting role the document type allows',
        };
    } else if (entry?.roleId !== undefined)
      return {
        message: 'a posting role needs a line role field on the document type',
      };
    const code = entry?.taxCode;
    if (codeFieldId !== undefined) {
      if (!code)
        return {
          message: 'every component on a taxed document names a tax code',
        };
      if ('code' in code && !TAX_CODE_PATTERN.test(code.code))
        return { message: 'a literal tax code is a catalog code' };
      if ('fieldId' in code) {
        const field = def.fields.find(
          (f) =>
            f.fieldId === code.fieldId &&
            f.entity.targetId === evidence?.sourceEntity.targetId,
        );
        if (
          !field ||
          field.lifecycle !== 'active' ||
          field.fieldType.kind !== 'textFieldType'
        )
          return {
            message:
              'a tax code field is an active text field of the billed record',
          };
        if (
          evidence?.queryType !== 'get' ||
          !evidence.selections.some((s) => s.field.targetId === code.fieldId)
        )
          return {
            message:
              'a tax code field is selected by the billing evidence query',
          };
      }
    } else if (code !== undefined)
      return { message: 'a tax code needs a taxed document type' };
  }
  return {
    written: [
      ...(roleFieldId !== undefined ? [roleFieldId] : []),
      ...(codeFieldId !== undefined ? [codeFieldId] : []),
    ],
  };
}
