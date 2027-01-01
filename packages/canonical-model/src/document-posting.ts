import { mustBeGiven } from './older-may-lack.js';
import { kindsNameTheirMembers } from './booking-kind.js';
import { inspectPredicateForExecution } from './predicate-kernel.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import { workedArrivalField } from './worked-arrival.js';

/**
 * The general document-posting binding (DOCUMENT-POSTING slice 1). An
 * operation that hands a staged document -- a header record with its line
 * records -- to a posting engine carries this block. It names, by canonical
 * ID only, the header entity, the line relation, the header's state field
 * with the state the post reads (`from`) and the state the engine's definer
 * moves it to (`to`), and which field fills each role the engine declares.
 * `options` binds the engine's choice roles (debit/credit, manual/opening) to
 * the bound enum's option IDs, so no engine reads an option's name.
 *
 * Nothing here names an engine: engines register a declaration (their
 * capability ID and roles) and the compiler checks a block against the
 * registered declaration of its engine. The ledger is the first engine; the
 * inventory posting kernel and invoices are later users of the same block.
 */
export {
  DOCUMENT_POSTING_BINDING_VERSION,
  DocumentPostingBinding,
} from './document-posting-schema.js';
import {
  DocumentPostingBinding,
  type StockTransferBinding,
} from './document-posting-schema.js';

/**
 * The operation-catalog reader that understands the block. Assigned at merge
 * (charter rungs rule): the next free operation reader, above the open-item
 * reader (9 OPEN-ITEM-1 s1, 10 OPEN-ITEM-1 s2); provisional 11 at the rejoin
 * after TRAIN-AB (10 at the dropped TRAIN-AA merge).
 */
export const DOCUMENT_POSTING_OPERATION_READER = 11;

/** The value a role accepts, independent of any one engine. */
export type DocumentPostingValueClass =
  | 'exactNumber'
  | 'currencyCode'
  | 'calendarDate'
  | 'text'
  | 'integer'
  | 'choice'
  | 'instant'
  | 'link';

export interface DocumentPostingRole {
  readonly scope: 'header' | 'line' | 'headerOrLine';
  readonly targetFamily?: string;
  readonly companyOwnedTarget?: true;
  readonly maximumDecimal?: {
    readonly integerDigits: number;
    readonly scale: number;
  };
  readonly decimal?: { readonly precision: number; readonly scale: number };
  readonly valueClass: DocumentPostingValueClass;
  readonly required: boolean;
  /** An optional role a binding may leave out; an earlier binding stays valid
   * when the engine adds it (REVERSE-1 `reverseOn`). Never with `required`. */
  readonly omittable?: true;
  /** For a choice: the option role keys every binding must bind. */
  readonly options?: readonly string[];
}

/** What an engine registers: its capability and the roles it reads. */
export interface LegacyPostingOperation {
  readonly operationId: string;
  readonly readBackQueryId: string;
  readonly permissionId: string;
  readonly confirmation: string;
  readonly tier: string;
}

export interface DocumentPostingEngine {
  readonly bindingVersion: DocumentPostingBinding['bindingVersion'];
  readonly legacyRoute?: (
    operation: LegacyPostingOperation,
    sourceEntityId: string,
    hasField: (id: string, entityId: string) => boolean,
  ) => string | undefined;
  /** The field that an operation of the engine from before the binding is
   * dated by: what the binding says with a role. */
  readonly legacyPostsBy?: (
    operation: LegacyPostingOperation,
    sourceEntityId: string,
  ) => string | undefined;
  /** The guarded state update records a transition in the posting transaction. */
  readonly recordsTransitions?: true;
  readonly capabilityId: string;
  readonly returnRoles?: Readonly<Record<string, DocumentPostingRole>>;
  readonly roles: Readonly<Record<string, DocumentPostingRole>>;
}

/**
 * An exact number staged on a document before an engine converts it: decimal
 * precision 18, scale 4 (below 10^14, and times 10^4 inside a bigint). The
 * engine, never the document, decides what a value may be (for money, whole
 * minor units of the currency).
 */
export const DOCUMENT_POSTING_EXACT_NUMBER = Object.freeze({
  precision: 18,
  scale: 4,
});

export interface DocumentPostingProblem {
  readonly operationId: string;
  readonly reason: string;
}

export interface DocumentPostingContext {
  readonly targetFamily: (entityId: string) => string | null;
  readonly storedLink: (relation: Pkg['relations'][number]) => boolean;
  readonly companyOwnedEntity: (entityId: string) => boolean;
  readonly engines: readonly DocumentPostingEngine[];
  /**
   * True when the compiled storage gives the line relation a foreign key that
   * carries the company (`legal_entity_id`), so a line's company is its
   * header's by construction.
   */
  readonly companyScopedRelation: (relationId: string) => boolean;
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

type Pkg = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Operation = Pkg['operations'][number];
type Field = Pkg['fields'][number];

function fieldMatches(field: Field, role: DocumentPostingRole) {
  const type = field.fieldType as Record<string, unknown>;
  switch (role.valueClass) {
    case 'exactNumber':
      return (
        type.kind === 'exactDecimalFieldType' &&
        (!role.maximumDecimal ||
          (typeof type.scale === 'number' &&
            typeof type.precision === 'number' &&
            type.scale <= role.maximumDecimal.scale &&
            type.precision - type.scale <=
              role.maximumDecimal.integerDigits)) &&
        (!role.decimal ||
          (type.precision === role.decimal.precision &&
            type.scale === role.decimal.scale))
      );
    case 'instant':
      return (
        type.kind === 'dateTimeFieldType' &&
        type.timezoneSemantics === 'utcInstant'
      );
    case 'link':
      return false;
    case 'currencyCode':
      return (
        type.kind === 'textFieldType' &&
        type.maximumLength === 3 &&
        field.collation === 'binary'
      );
    case 'calendarDate':
      return type.kind === 'dateFieldType';
    case 'text':
      return type.kind === 'textFieldType';
    case 'integer':
      return type.kind === 'integerFieldType';
    case 'choice':
      return type.kind === 'enumFieldType';
  }
}

function enumOptionIds(field: Field): readonly string[] {
  const type = field.fieldType as Record<string, unknown>;
  return Array.isArray(type.options)
    ? type.options.flatMap((option) =>
        record(option) && typeof option.optionId === 'string'
          ? [option.optionId]
          : [],
      )
    : [];
}

/**
 * Whether a header guard is false while the header is in `state`, for every
 * stored row: evaluated by the one predicate kernel on the state field alone.
 * A guard that compares any other field, or that the kernel cannot evaluate,
 * is treated as not proved false.
 */
export function guardRefusesState(
  precondition: unknown,
  fieldId: string,
  state: string,
): boolean {
  try {
    const receipt = inspectPredicateForExecution(precondition, {
      bindingPosition: 'operationPrecondition',
      resolveComparison: (comparison) => {
        // A comparison on any other field could hold for some stored row,
        // so the guard is not proved false by the state alone.
        if (comparison.field.targetId !== fieldId)
          throw new TypeError('guard compares a field other than the state');
        const value = comparison.value as { value?: unknown };
        if (comparison.operator === 'equals')
          return { presence: 'present', result: value.value === state };
        if (comparison.operator === 'notEquals')
          return { presence: 'present', result: value.value !== state };
        throw new TypeError('state comparison is not an equality');
      },
    });
    return receipt.outcome === 'evaluated' && receipt.result === false;
  } catch {
    return false;
  }
}

/**
 * Every document-posting block in a revision is checked against its engine's
 * registered declaration. Refuses (naming the operation and the reason)
 * unless the operation is the engine's confirmation-class capability
 * operation, every role is bound to an active field of its value class on the
 * header or the line, the line relation is a required parent-scoped child of
 * the header that carries the company, the post reads a state of the header's
 * machine and the engine moves it to a terminal state no declared transition
 * reaches or leaves, and every header edit is refused in every state except
 * the machine's initial one, so lines freeze once the document leaves it.
 */
export function documentPostingDeclarationProblem(
  revision: VersionedNormalizedApplicationPackage,
  context: DocumentPostingContext,
): DocumentPostingProblem | undefined {
  const engineIds = new Set(context.engines.map((e) => e.capabilityId));
  for (const operation of revision.operations as readonly Operation[]) {
    const hasBlock =
      'documentPosting' in operation && operation.documentPosting !== undefined;
    const namesEngine =
      operation.effect.kind === 'registeredCapabilityEffect' &&
      engineIds.has(operation.effect.capability.targetId);
    if (!hasBlock && !namesEngine) continue;
    const refuse = (reason: string): DocumentPostingProblem => ({
      operationId: operation.operationId,
      reason,
    });
    if (!hasBlock && operation.effect.kind === 'registeredCapabilityEffect') {
      const capability = operation.effect.capability.targetId;
      const engine = context.engines.find((e) => e.capabilityId === capability);
      if (engine?.legacyRoute) {
        const query = revision.queries.find(
          (q) => q.queryId === operation.readBack.targetId,
        );
        if (
          query?.lifecycle === 'active' &&
          query.queryType === 'get' &&
          engine.legacyRoute(
            {
              ...operation,
              readBackQueryId: query.queryId,
              permissionId: operation.permission.targetId,
            },
            query.sourceEntity.targetId,
            (id, entityId) =>
              revision.fields.some(
                (f) =>
                  f.fieldId === id &&
                  f.entity.targetId === entityId &&
                  f.lifecycle === 'active',
              ),
          )
        )
          continue;
        return refuse('legacyRoute');
      }
    }
    if (revision.languageVersion !== 'v6') return refuse('languageVersion');
    if (operation.lifecycle !== 'active' && !hasBlock) continue;
    const pkg = revision as Pkg;
    const parsed = DocumentPostingBinding.safeParse(
      hasBlock
        ? (operation as { documentPosting?: unknown }).documentPosting
        : undefined,
    );
    if (!parsed.success) return refuse('binding');
    const b = parsed.data;
    const candidates = context.engines.filter(
      (e) => e.capabilityId === b.engine,
    );
    const engine = candidates.find(
      (e) => e.bindingVersion === b.bindingVersion,
    );
    if (!candidates.length) return refuse('engineUnregistered');
    if (!engine) return refuse('bindingVersion');
    // 1. The engine's own confirmation-class capability operation.
    if (
      operation.effect.kind !== 'registeredCapabilityEffect' ||
      operation.effect.capability.targetId !== b.engine
    )
      return refuse('effect');
    if (
      !pkg.capabilityRequirements.some(
        (c) =>
          c.capabilityId === b.engine &&
          c.lifecycle === 'active' &&
          c.supportStatus === 'supported',
      )
    )
      return refuse('capabilityRequirement');
    if (operation.confirmation !== 'humanRequired')
      return refuse('confirmation');
    if (operation.tier !== 'o1') return refuse('tier');
    const header = pkg.entities.find(
      (e) => e.entityId === b.header.entity && e.lifecycle === 'active',
    );
    if (!header) return refuse('header');
    let lineEntityId = header.entityId;
    let roles = engine.roles;
    if ('custody' in b) {
      // UNIT-STOCK-2: a retired transfer rides no role any more; its binding
      // is still checked, as every retired block is.
      const problem =
        operation.lifecycle === 'active'
          ? stockTransferProblem(pkg, b, operation, context)
          : undefined;
      if (problem) return refuse(problem);
    } else if ('issueOperation' in b) {
      const original = pkg.operations.find(
        (o) => o.operationId === b.issueOperation && o.lifecycle === 'active',
      );
      const issue =
        original &&
        'documentPosting' in original &&
        DocumentPostingBinding.safeParse(original.documentPosting);
      const link = pkg.relations.find(
        (r) => r.relationId === b.roles.originalIssue,
      );
      if (
        !engine.returnRoles ||
        !issue ||
        !issue.success ||
        !('effect' in issue.data) ||
        issue.data.effect !== 'issue' ||
        issue.data.costing !== b.costing ||
        issue.data.engine !== b.engine ||
        issue.data.header.entity === header.entityId ||
        link?.targetEntity.targetId !== issue.data.header.entity
      )
        return refuse('originalIssue');
      roles = engine.returnRoles;
      if ('lines' in b) {
        const originalLines = issue.data.lines.relation;
        const problem = partReturnLinesProblem(
          pkg,
          b.lines,
          header.entityId,
          pkg.relations.find((r) => r.relationId === originalLines)
            ?.sourceEntity.targetId,
          issue.data.roles.quantity,
          engine.roles.quantity,
          context,
        );
        if (problem) return refuse(problem);
      }
    } else if (b.bindingVersion === 'documentStock/v8') {
      // SUPPLIER-CREDIT-1: a return names one priced arrival, and goods come in
      // again out of one return: another record type of the same engine, that
      // the document's own link names.
      const operationId =
        'receiveOperation' in b ? b.receiveOperation : b.sendBackOperation;
      const originalOf = (id: string) => {
        const found = pkg.operations.find(
          (o) => o.operationId === id && o.lifecycle === 'active',
        );
        const block =
          found &&
          'documentPosting' in found &&
          DocumentPostingBinding.safeParse(found.documentPosting);
        return block && block.success && 'effect' in block.data
          ? block.data
          : undefined;
      };
      const original = originalOf(operationId);
      const arrival =
        original?.effect === 'sendBack'
          ? originalOf(original.receiveOperation)
          : original;
      const link = pkg.relations.find(
        (r) => r.relationId === b.roles.originalReceipt,
      );
      if (
        !engine.returnRoles ||
        !original ||
        original.effect !==
          ('receiveOperation' in b ? 'receive' : 'sendBack') ||
        arrival?.effect !== 'receive' ||
        arrival.costing !== 'actual' ||
        original.engine !== b.engine ||
        original.header.entity === header.entityId ||
        link?.targetEntity.targetId !== original.header.entity
      )
        return refuse('originalReceipt');
      roles = engine.returnRoles;
      const originalLines = original.lines.relation;
      const problem = partReturnLinesProblem(
        pkg,
        b.lines,
        header.entityId,
        pkg.relations.find((r) => r.relationId === originalLines)?.sourceEntity
          .targetId,
        original.effect === 'sendBack'
          ? original.lines.quantity
          : arrival.roles.quantity,
        engine.roles.quantity,
        context,
      );
      if (problem) return refuse(problem);
    } else {
      const relation = pkg.relations.find(
        (r) => r.relationId === b.lines.relation && r.lifecycle === 'active',
      );
      // 3. Lines: a required, parent-scoped child of the header that carries
      // the header's company.
      if (
        !relation ||
        relation.ownership !== 'parentScopedChild' ||
        relation.required !== true ||
        relation.targetEntity.targetId !== header.entityId ||
        relation.sourceEntity.targetId === header.entityId ||
        !context.companyScopedRelation(relation.relationId)
      )
        return refuse('lines');
      lineEntityId = relation.sourceEntity.targetId;
      if (
        !pkg.entities.some(
          (e) => e.entityId === lineEntityId && e.lifecycle === 'active',
        )
      )
        return refuse('lines');
    }
    if ('costObject' in b) {
      const link = pkg.relations.find(
        (r) => r.relationId === b.costObject.relationId,
      );
      if (
        !link ||
        link.lifecycle !== 'active' ||
        link.cardinality !== 'manyToOne' ||
        link.ownership !== 'reference' ||
        !context.storedLink(link) ||
        !context.companyScopedRelation(link.relationId) ||
        link.sourceEntity.targetId !==
          (b.costObject.scope === 'header' ? header.entityId : lineEntityId) ||
        !pkg.costObjects?.some(
          (type) => type.entityId === link.targetEntity.targetId,
        )
      )
        return refuse('costObject');
    }
    // COST-OBJECT-SOURCES-1: a valued issue names its own record link (the
    // costObject role, already a company-owned stored reference) as the
    // cost-of-sales line's record. Only a moving-average issue has a cost
    // to record, and only a declared cost-object type may be named.
    if ('costObjectLink' in b && b.costObjectLink !== undefined) {
      const link = pkg.relations.find((r) => r.relationId === b.costObjectLink);
      if (
        b.costing !== 'movingAverage' ||
        b.roles.costObject !== b.costObjectLink ||
        !link ||
        link.lifecycle !== 'active' ||
        !pkg.costObjects?.some(
          (type) => type.entityId === link.targetEntity.targetId,
        )
      )
        return refuse('costObjectLink');
    }
    // MAKE-STOCK-1: the record finished goods were made on carries a cost, and
    // says itself which item it makes and how many.
    if ('gathers' in b) {
      const named = pkg.relations.find(
        (r) => r.relationId === b.roles.costObject,
      );
      const order = named?.targetEntity.targetId;
      const item = pkg.relations.find((r) => r.relationId === b.gathers.item);
      const quantity = pkg.fields.find((f) => f.fieldId === b.gathers.quantity);
      const received = pkg.relations.find((r) => r.relationId === b.roles.item);
      const type = quantity?.fieldType as
        { kind: string; scale?: number; precision?: number } | undefined;
      if (
        !order ||
        !pkg.costObjects?.some((row) => row.entityId === order) ||
        item?.lifecycle !== 'active' ||
        item.sourceEntity.targetId !== order ||
        item.targetEntity.targetId !== received?.targetEntity.targetId ||
        item.cardinality !== 'manyToOne' ||
        item.ownership !== 'reference' ||
        !context.storedLink(item) ||
        quantity?.lifecycle !== 'active' ||
        quantity.entity.targetId !== order ||
        (type?.kind !== 'exactDecimalFieldType' &&
          type?.kind !== 'integerFieldType')
      )
        return refuse('gathers');
      const used = pkg.fields.find((f) => f.fieldId === b.gathers.usedFor);
      const adds = pkg.operations.find(
        (o) => o.operationId === b.gathers.addCost,
      ) as { lifecycle: string; stockCost?: { act?: string } } | undefined;
      if (
        used?.lifecycle !== 'active' ||
        used.entity.targetId !== header.entityId ||
        (used.fieldType as { kind: string }).kind !== 'exactDecimalFieldType' ||
        adds?.lifecycle !== 'active' ||
        adds.stockCost?.act !== 'add'
      )
        return refuse('gathers');
    }
    // ME-3a: one to four kinds, strictly sorted, each a declared kind (the
    // cost object keeps X21's company-owned rule), each a stored to-one link
    // from the header or the line. The schema caps a release at four kinds.
    if ('dimensions' in b) {
      // A v3 binding reads its sources from the ledgerDimensions catalog: a
      // release without one is refused here, never on every review.
      if (!pkg.ledgerDimensions) return refuse('dimensions');
      for (const [index, d] of b.dimensions.entries()) {
        const previous = b.dimensions[index - 1];
        const link = pkg.relations.find((r) => r.relationId === d.relationId);
        const declared =
          d.dimensionId === 'costObject'
            ? pkg.costObjects?.some(
                (type) => type.entityId === link?.targetEntity.targetId,
              ) && context.companyScopedRelation(d.relationId)
            : pkg.ledgerDimensions?.some(
                (kind) =>
                  kind.dimensionId === d.dimensionId &&
                  kind.entityId === link?.targetEntity.targetId,
              );
        if (
          (previous && !(previous.dimensionId < d.dimensionId)) ||
          !link ||
          !declared ||
          link.lifecycle !== 'active' ||
          link.cardinality !== 'manyToOne' ||
          link.ownership !== 'reference' ||
          !context.storedLink(link) ||
          !context.companyOwnedEntity(link.sourceEntity.targetId) ||
          link.sourceEntity.targetId !==
            (d.scope === 'header' ? header.entityId : lineEntityId)
        )
          return refuse('dimensions');
        // SHOP-RESULT-1A: the header's link stands in for the line's, so it is
        // another link to the same list.
        if (d.otherwise !== undefined) {
          const own = pkg.relations.find((r) => r.relationId === d.otherwise);
          if (
            d.scope !== 'line' ||
            d.dimensionId === 'costObject' ||
            own?.lifecycle !== 'active' ||
            own.cardinality !== 'manyToOne' ||
            own.ownership !== 'reference' ||
            mustBeGiven(own) ||
            !context.storedLink(own) ||
            own.sourceEntity.targetId !== header.entityId ||
            own.targetEntity.targetId !== link.targetEntity.targetId
          )
            return refuse('dimensions');
        }
      }
    }
    // SALES-TAX-T7A: two optional fields of the journal's own lines, beside
    // every role: a text for the tax and a choice of exactly the two uses.
    if ('handTax' in b && b.handTax) {
      const { taxFieldId, useFieldId, claimedBackOptionId, paymentOptionId } =
        b.handTax;
      const [name, use] = [taxFieldId, useFieldId].map((fieldId) =>
        pkg.fields.find(
          (f) =>
            f.fieldId === fieldId &&
            f.lifecycle === 'active' &&
            !mustBeGiven(f) &&
            f.entity.targetId === lineEntityId &&
            !Object.values(b.roles).includes(fieldId),
        ),
      );
      if (
        engine.capabilityId !== 'northstar.ledger:capability.general_ledger' ||
        lineEntityId === header.entityId ||
        name?.fieldType.kind !== 'textFieldType' ||
        !use ||
        [...enumOptionIds(use)].sort().join(' ') !==
          [claimedBackOptionId, paymentOptionId].sort().join(' ') ||
        claimedBackOptionId === paymentOptionId
      )
        return refuse('handTax');
    }
    // 2. Roles: exactly the engine's set (less omittable roles left out),
    // each an active field of its value class, required where the role is;
    // every option bound, distinct, and an option of its own field.
    const declared = Object.keys(roles)
      .filter((key) => Object.hasOwn(b.roles, key) || !roles[key]!.omittable)
      .sort();
    const boundRoles = b.roles as Readonly<Record<string, string>>;
    const bound = Object.keys(boundRoles).sort();
    if (JSON.stringify(declared) !== JSON.stringify(bound))
      return refuse('roles');
    const boundSources = new Set<string>();
    const optionKeys: string[] = [];
    for (const key of declared) {
      const role = roles[key]!;
      const owner = role.scope === 'header' ? header.entityId : lineEntityId;
      if (role.valueClass === 'link') {
        const link = pkg.relations.find(
          (r) => r.relationId === boundRoles[key],
        );
        const target =
          link &&
          pkg.entities.find(
            (e) =>
              e.entityId === link.targetEntity.targetId &&
              e.lifecycle === 'active',
          );
        if (
          !link ||
          !target ||
          !context.storedLink(link) ||
          link.lifecycle !== 'active' ||
          link.cardinality !== 'manyToOne' ||
          (role.required && !link.required) ||
          link.ownership !== 'reference' ||
          (link.sourceEntity.targetId !== owner &&
            !(
              role.scope === 'headerOrLine' &&
              link.sourceEntity.targetId === header.entityId
            )) ||
          (role.targetFamily &&
            context.targetFamily(target.entityId) !== role.targetFamily) ||
          (role.companyOwnedTarget &&
            (!context.companyOwnedEntity(target.entityId) ||
              !context.companyScopedRelation(link.relationId))) ||
          boundSources.has(link.relationId)
        )
          return refuse(`role.${key}`);
        boundSources.add(link.relationId);
        continue;
      }
      const field = pkg.fields.find(
        (f) => f.fieldId === boundRoles[key] && f.lifecycle === 'active',
      );
      if (
        !field ||
        field.entity.targetId !== owner ||
        !fieldMatches(field, role) ||
        (role.valueClass === 'currencyCode' &&
          !pkg.logicalFields?.some(
            (d) =>
              d.logicalType === 'currencyCode' &&
              d.entityId === owner &&
              d.fieldId === field.fieldId,
          )) ||
        (role.required &&
          field.presence !== 'required' &&
          !convertedOutput(pkg, key, lineEntityId, field.fieldId) &&
          // GOODS-ODD-1: what is refused is taken off by a formula of the line.
          !(
            b.bindingVersion === 'documentStock/v5' &&
            workedArrivalField(pkg, key, lineEntityId, field.fieldId)
          )) ||
        boundSources.has(field.fieldId) ||
        ('state' in b && field.fieldId === b.state.field)
      )
        return refuse(`role.${key}`);
      boundSources.add(field.fieldId);
      if (role.valueClass === 'choice') {
        const own = new Set(enumOptionIds(field));
        for (const option of role.options ?? []) {
          optionKeys.push(option);
          const optionId = b.options[option];
          if (!optionId || !own.has(optionId))
            return refuse(`option.${option}`);
        }
      }
    }
    if (
      JSON.stringify([...optionKeys].sort()) !==
        JSON.stringify(Object.keys(b.options).sort()) ||
      new Set(Object.values(b.options)).size !== optionKeys.length
    )
      return refuse('options');
    if (!('custody' in b)) {
      const lifecycle = postedLifecycleProblem(pkg, b, header.entityId);
      if (lifecycle) return refuse(lifecycle);
    }
    // 7. Permission: a transition permission on the header.
    const permission = pkg.permissions.find(
      (p) => p.permissionId === operation.permission.targetId,
    );
    if (
      !permission ||
      permission.lifecycle !== 'active' ||
      permission.action !== 'transition' ||
      permission.resource.targetId !== header.entityId
    )
      return refuse('permission');
    const readBack = pkg.queries.find(
      (q) => q.queryId === operation.readBack.targetId,
    );
    if (
      !readBack ||
      readBack.queryType !== 'get' ||
      readBack.sourceEntity.targetId !== header.entityId
    )
      return refuse('readBack');
  }
  return undefined;
}

/** NaN, which no comparison accepts, for anything but an exact decimal. */
function scaleOf(field: Field | undefined): number {
  const type = field?.fieldType as Record<string, unknown> | undefined;
  return typeof type?.scale === 'number' ? type.scale : Number.NaN;
}

/** RETURN-PART-1: a return line is a required child of the return, links one
 * line of the original issue and states an exact quantity. Nothing else about
 * the movement is read from it. */
function partReturnLinesProblem(
  pkg: Pkg,
  lines: Extract<
    DocumentPostingBinding,
    { lines: { entity: string } }
  >['lines'],
  headerEntityId: string,
  originalLineEntityId: string | undefined,
  originalQuantityId: string | undefined,
  role: DocumentPostingRole | undefined,
  context: DocumentPostingContext,
): string | undefined {
  const link = (relationId: string) =>
    pkg.relations.find(
      (r) =>
        r.relationId === relationId &&
        r.lifecycle === 'active' &&
        r.cardinality === 'manyToOne' &&
        r.required === true &&
        r.sourceEntity.targetId === lines.entity &&
        context.companyScopedRelation(r.relationId),
    );
  const parent = link(lines.relation);
  const original = link(lines.originalLine);
  if (
    !pkg.entities.some(
      (e) => e.entityId === lines.entity && e.lifecycle === 'active',
    ) ||
    lines.entity === headerEntityId ||
    !parent ||
    parent.ownership !== 'parentScopedChild' ||
    parent.targetEntity.targetId !== headerEntityId
  )
    return 'lines';
  if (
    !original ||
    original.ownership !== 'reference' ||
    !context.storedLink(original) ||
    !originalLineEntityId ||
    original.targetEntity.targetId !== originalLineEntityId
  )
    return 'lines.originalLine';
  // RETURN-PART-2: only a return of an issue may name a place of its own.
  const placeId = 'place' in lines ? lines.place : undefined;
  if (placeId !== undefined) {
    const place = pkg.relations.find((r) => r.relationId === placeId);
    if (
      !place ||
      place.lifecycle !== 'active' ||
      place.cardinality !== 'manyToOne' ||
      place.ownership !== 'reference' ||
      place.sourceEntity.targetId !== lines.entity ||
      !context.storedLink(place) ||
      context.targetFamily(place.targetEntity.targetId) !== 'location'
    )
      return 'lines.place';
  }
  const quantity = pkg.fields.find(
    (f) => f.fieldId === lines.quantity && f.lifecycle === 'active',
  );
  if (
    !role ||
    !quantity ||
    quantity.entity.targetId !== lines.entity ||
    quantity.presence !== 'required' ||
    !fieldMatches(quantity, role) ||
    // A finer return could leave a remainder the issue could never state.
    !(
      scaleOf(quantity) <=
      scaleOf(pkg.fields.find((f) => f.fieldId === originalQuantityId))
    )
  )
    return 'lines.quantity';
  return undefined;
}

type StatefulBinding = Exclude<DocumentPostingBinding, StockTransferBinding>;

/** Sections 4 to 6: the posted state is terminal, only the engine reaches it,
 * and the document is frozen once it leaves its first state. */
function postedLifecycleProblem(
  pkg: Pkg,
  b: StatefulBinding,
  headerEntityId: string,
): string | undefined {
  // 4. State: the header's active machine and its state field; `to` is
  // terminal and some transition enters `from`.
  const machine = pkg.stateMachines.find(
    (m) =>
      m.lifecycle === 'active' &&
      m.entity.targetId === headerEntityId &&
      m.stateField.fieldId === b.state.field,
  );
  if (!machine) return 'state';
  const states = new Map<string, (typeof machine.states)[number]>(
    machine.states.map((s) => [s.stateId, s]),
  );
  const from = states.get(b.state.from);
  const to = states.get(b.state.to);
  if (
    !from ||
    !to ||
    from === to ||
    to.terminal !== true ||
    to.stateId === machine.initialState.targetId ||
    !machine.transitions.some((t) => t.toState.targetId === b.state.from)
  )
    return 'state';
  // 5. Posted protection: only the engine's definer reaches `to`.
  if (
    machine.transitions.some(
      (t) =>
        t.toState.targetId === b.state.to ||
        t.fromState.targetId === b.state.to,
    )
  )
    return 'postedReachable';
  // 6. Freeze: every header update, archive and restore is refused in every
  // state except the initial one (proved by the predicate kernel); the line
  // writers inherit the update guard through the declared relation.
  const initial = machine.initialState.targetId;
  if (initial === b.state.from) return 'freeze';
  const headerEdits = pkg.operations.filter(
    (o) =>
      o.lifecycle === 'active' &&
      'entity' in o.effect &&
      o.effect.entity.targetId === headerEntityId &&
      (o.effect.kind === 'updateRecordEffect' ||
        o.effect.kind === 'archiveRecordEffect' ||
        o.effect.kind === 'restoreRecordEffect'),
  );
  if (!headerEdits.some((o) => o.effect.kind === 'updateRecordEffect'))
    return 'freeze';
  const frozen = machine.states
    .map((s) => s.stateId)
    .filter((s) => s !== initial);
  for (const edit of headerEdits)
    if (
      frozen.some(
        (state) => !guardRefusesState(edit.precondition, b.state.field, state),
      )
    )
      return 'freeze';
  return undefined;
}

/**
 * UNIT-STOCK-1 (ruling K1, slice 1): a stock transfer rides one tracked unit
 * role. Its Hand over and Return name it back, both records are the same
 * company's, and nothing else on the role can hand the unit over, exchange it
 * or rewrite its use without the stock engine. Its one Exchange, if it has one,
 * names the same stock operation (UNIT-EXCHANGE-1).
 */
function stockTransferProblem(
  pkg: Pkg,
  b: StockTransferBinding,
  operation: Operation,
  context: DocumentPostingContext,
): string | undefined {
  if (!context.companyOwnedEntity(b.header.entity))
    return 'A unit whose stock moves belongs to one company.';
  if (b.custody.out === b.custody.back)
    return 'Hand over and Return are two operations.';
  const active = (pkg.operations as readonly Operation[]).filter(
    (o) => o.lifecycle === 'active',
  );
  const bookingOf = (o: Operation | undefined) =>
    o && 'booking' in o ? o.booking : undefined;
  for (const [phase, verb] of [
    ['out', 'start'],
    ['back', 'return'],
  ] as const) {
    const booking = bookingOf(
      active.find((o) => o.operationId === b.custody[phase]),
    );
    if (
      booking?.bindingVersion !== 'booking.fulfilment/v1' ||
      booking.operation !== verb ||
      booking.kind !== 'unit' ||
      booking.fulfilmentMode !== 'tracked' ||
      booking.slotId !== b.custody.slotId ||
      booking.resourceEntity !== b.header.entity ||
      booking.stock?.operationId !== operation.operationId
    )
      return 'Stock moves with the Hand over and Return of one tracked role of single units.';
    if (!context.companyOwnedEntity(booking.ownerEntity))
      return 'A unit whose stock moves is booked by a record of one company.';
  }
  const slot = active.filter((o) => bookingOf(o)?.slotId === b.custody.slotId);
  /** The stock operation a booking operation runs with, if it names one. */
  const movedBy = (o: Operation) => {
    const booking = bookingOf(o);
    return booking?.bindingVersion === 'booking.fulfilment/v1'
      ? booking.stock?.operationId
      : undefined;
  };
  /** PAUSE-RENT-1: it takes back a pause: nobody else has the unit for it. */
  const correctsUse = (o: Operation) => {
    const booking = bookingOf(o);
    return (
      booking?.operation === 'correctActuals' &&
      !(
        'records' in booking &&
        ['pauses', 'losses', 'moments'].includes(String(booking.records))
      )
    );
  };
  /** LOST-UNIT-1B: nothing comes back, so no transfer goes with it: the issue
   * that takes the unit out is asked for at commit (0347). */
  const saysLost = (o: Operation) => {
    const booking = bookingOf(o);
    return !!booking && 'records' in booking && booking.records === 'losses';
  };
  if (slot.filter((o) => bookingOf(o)!.operation === 'swap').length > 1)
    return 'A role whose unit is stock has one Exchange.';
  if (slot.filter(correctsUse).length > 1)
    return 'A role whose unit is stock has one correction.';
  if (
    slot.some(
      (o) =>
        ['changeQuantity', 'recordExisting'].includes(
          bookingOf(o)!.operation,
        ) ||
        ((bookingOf(o)!.operation === 'swap' || correctsUse(o)) &&
          movedBy(o) !== operation.operationId),
    )
  )
    return 'A role whose unit is stock cannot exchange a unit, change its quantity, correct its use or import a booking.';
  if (
    slot.some(
      (o) =>
        ['start', 'return'].includes(bookingOf(o)!.operation) &&
        !saysLost(o) &&
        o.operationId !== b.custody.out &&
        o.operationId !== b.custody.back,
    )
  )
    return 'A role whose unit is stock has one Hand over and one Return.';
  if (
    active.some((o) => {
      const booking = bookingOf(o);
      return (
        booking?.bindingVersion === 'booking.fulfilment/v1' &&
        (['start', 'recordExisting', 'swap'].includes(booking.operation) ||
          correctsUse(o)) &&
        booking.resourceEntity === b.header.entity &&
        !booking.stock
      );
    })
  )
    return 'Every role that hands this unit over moves its stock: another role cannot hand it over, import it as in use, exchange it or correct its use.';
  const slotIds = new Set<string>(slot.map((o) => o.operationId));
  if (
    active.some((o) => {
      const booking = bookingOf(o);
      return (
        (booking?.bindingVersion === 'booking.kit/v1' ||
          booking?.bindingVersion === 'booking.exactSet/v1') &&
        booking.memberOperations.some((id) => slotIds.has(id))
      );
    })
  )
    return 'A role whose unit is stock cannot be part of a kit or a set.';
  // KIND-COUNT-1: unless the kind books whatever is picked by its name.
  if (!kindsNameTheirMembers(active, b.header.entity))
    return 'A unit whose stock moves cannot be a member of a class.';
  if (
    active.some(
      (o) =>
        o.operationId !== operation.operationId &&
        'documentPosting' in o &&
        o.documentPosting !== undefined &&
        'custody' in o.documentPosting &&
        o.documentPosting.custody.slotId === b.custody.slotId,
    )
  )
    return 'A role moves its unit through one stock operation.';
  return undefined;
}

/**
 * The block of each catalog operation that carries one, as [operationId,
 * block] pairs: read from a definition or from a compiled operation catalog,
 * so the compiler and the release loader can require them byte-equal.
 */
export function documentPostingCatalogTerms(
  value: unknown,
): [unknown, unknown][] {
  if (!record(value) || !Array.isArray(value.operations)) return [];
  return value.operations.flatMap((operation) =>
    record(operation) && Object.hasOwn(operation, 'documentPosting')
      ? [[operation.operationId, operation.documentPosting]]
      : [],
  );
}

export function hasDocumentPosting(value: unknown): boolean {
  return documentPostingCatalogTerms(value).length > 0;
}

/**
 * COST-OBJECT-SOURCES-1: a valued stock issue whose cost-of-sales line stores
 * its record. A runtime below this rung would post the issue's cost without
 * the record, so a release declaring one is refused below it.
 */
export const STOCK_COST_OBJECT_OPERATION_READER = 138;

/** True when any stock issue names its record as the cost line's record. */
export function declaresStockCostObject(value: unknown): boolean {
  return documentPostingCatalogTerms(value).some(
    ([, block]) => record(block) && block.costObjectLink !== undefined,
  );
}

/**
 * INVENTORY-FOR-CUSTOM-APPS-1: a measured line's stock unit and cost per
 * stock unit are optional fields only the conversion writes, beside a
 * required stock quantity; the quantity entry admits the binding itself,
 * and the stock read refuses a line whose figure is still empty.
 * This relaxation is safe only because `invalidQuantityEntry` refuses any
 * posting that names a measured line's group unless `stockConsumer` holds
 * (quantity-entry.ts): change the two together.
 */
function convertedOutput(
  pkg: unknown,
  role: string,
  lineEntityId: string,
  fieldId: string,
): boolean {
  const entries = (
    pkg as {
      quantityEntries?: readonly {
        entityId: string;
        baseCodeId: string;
        price?: { fieldId: string };
      }[];
    }
  ).quantityEntries;
  return (entries ?? []).some(
    (e) =>
      e.entityId === lineEntityId &&
      ((role === 'unit' && e.baseCodeId === fieldId) ||
        (role === 'unitCost' && e.price?.fieldId === fieldId)),
  );
}
