import { compiledRoleReads } from '../../canonical-model/src/role-reads.js';
import { quantityEntries } from '../../canonical-model/src/quantity-entry.js';
import { KERNEL_MOVED_MACHINES } from './workflows.js';
import { physicalNameFor, postgresqlTypeFor } from './storage.js';
import { orderStockLinesMatch } from './order-stock-lines.js';
import { compiledCapabilityDeclarations } from '../../canonical-model/src/capability-moves.js';
import { compiledApprovalBindings } from '../../canonical-model/src/move-approval.js';
import { declaresOrderActions, orderActionCatalog, } from '../../canonical-model/src/order-action.js';
import { stockAccountingProblem } from '../../canonical-model/src/stock-accounting.js';
import { ledgerCostObjectCatalog } from '../../canonical-model/src/ledger-cost-object.js';
import { goodsLinksProblem, ledgerDimensionCatalog, personLinkProblem, } from '../../canonical-model/src/ledger-dimension.js';
import { documentStockDependencies, ownCostSources, receiveMembers, } from './document-stock-dependencies.js';
import { LINE_STOCK_DRAFT_CAPABILITY, lineStockDeclarationProblem, } from '../../canonical-model/src/line-stock.js';
import { structureCatalogTerms, structureDeclarationProblem, } from '../../canonical-model/src/structure.js';
import { guardableMachineIds } from './workflows.js';
import { canonicalize, } from '@north-star/canonical-model';
import { DOCUMENT_POSTING_ENGINES } from '../../canonical-model/src/document-posting-engines.js';
import { documentPostingDeclarationProblem, } from '../../canonical-model/src/document-posting.js';
import { postingRuleCatalog, postingRuleProblem, } from '../../canonical-model/src/posting-rule.js';
import { resolveLegalEntityFamily, resolveLegalEntityRelationSemantics, } from './conformance.js';
const record = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const rows = (value, key) => record(value) && Array.isArray(value[key]) ? value[key].filter(record) : [];
const familyOf = (revision) => (entityId) => {
    const entity = revision.entities.find((e) => e.entityId === entityId);
    const family = entity && resolveLegalEntityFamily(revision.package.packageId, entity);
    return family?.status === 'classified' ? family.classification : null;
};
/** ME-3a: the released dimension catalog, classified by the pinned family rules. */
export function ledgerDimensionCatalogOf(revision) {
    return ledgerDimensionCatalog(revision, familyOf(revision));
}
/** A progress allocation may only follow a stored key scoped to the company on both ends. */
export function storageRelationCarriesCompany(storage, id) {
    const relation = rows(storage, 'relations').find((r) => r.relationId === id);
    const fk = relation?.foreignKey;
    const owned = (entityId) => rows(storage, 'entities').some((e) => e.entityId === entityId && record(e.legalEntity));
    return (!!relation &&
        record(fk) &&
        Array.isArray(fk.sourceColumns) &&
        fk.sourceColumns.includes('legal_entity_id') &&
        Array.isArray(fk.targetColumns) &&
        fk.targetColumns.includes('legal_entity_id') &&
        owned(relation.sourceEntityId) &&
        owned(relation.targetEntityId));
}
// The allocation check follows the actual foreign keys. Compare each
// selected column with its declared identity, including a tenant-wide
// subject (which deliberately has no company column).
function progressReferencesStored(revision, storage) {
    if (revision.languageVersion !== 'v6' || storage === undefined)
        return true;
    for (const link of revision.progressLinks ?? []) {
        const match = link.referenceMatch;
        if (!match)
            continue;
        const measure = revision.progressMeasures?.find((m) => m.id === link.measureId);
        if (!measure)
            return false;
        const relations = rows(storage, 'relations');
        const entities = rows(storage, 'entities');
        const endpoint = (id, company) => {
            const matches = entities.filter((e) => e.entityId === id);
            const entity = matches[0];
            return (matches.length === 1 &&
                entity?.physicalTableName === physicalNameFor('table', id) &&
                record(entity.recordIdentity) &&
                entity.recordIdentity.column === 'record_id' &&
                (company
                    ? record(entity.legalEntity) &&
                        entity.legalEntity.column === 'legal_entity_id' &&
                        entity.legalEntity.nullable === false
                    : entity.legalEntity === undefined));
        };
        for (const id of [
            measure.sourceParentRelation,
            link.lineParentRelation,
            link.sourceRelation,
            match.headerRelation,
            match.sourceReference,
            match.targetReference,
        ]) {
            const declared = revision.relations.find((r) => r.relationId === id);
            const edges = relations.filter((r) => r.relationId === id);
            const edge = edges[0];
            if (!declared ||
                !edge ||
                edges.length !== 1 ||
                edge.sourceEntityId !== declared.sourceEntity.targetId ||
                edge.targetEntityId !== declared.targetEntity.targetId ||
                edge.ownership !== declared.ownership)
                return false;
            const target = revision.entities.find((e) => e.entityId === edge.targetEntityId);
            const family = target && resolveLegalEntityFamily(revision.package.packageId, target);
            if (family?.status !== 'classified')
                return false;
            const company = family.classification === 'entityOwned';
            const scope = [
                'tenant_id',
                'environment_id',
                ...(company ? ['legal_entity_id'] : []),
            ];
            const column = physicalNameFor('column', id + '/target-record-id');
            const fk = edge.foreignKey;
            const field = edge.relationColumn;
            if (!endpoint(declared.sourceEntity.targetId, true) ||
                !endpoint(declared.targetEntity.targetId, company) ||
                !record(field) ||
                field.nullable !== false ||
                field.origin !== undefined ||
                field.physicalName !== column ||
                field.postgresqlType !== 'uuid' ||
                !record(fk) ||
                fk.physicalName !==
                    physicalNameFor('constraint', id + '/foreign-key') ||
                fk.onDelete !== 'restrict' ||
                fk.onUpdate !== 'restrict' ||
                !Array.isArray(fk.sourceColumns) ||
                !Array.isArray(fk.targetColumns) ||
                canonicalize(fk.sourceColumns) !== canonicalize([...scope, column]) ||
                canonicalize(fk.targetColumns) !== canonicalize([...scope, 'record_id']))
                return false;
        }
    }
    return true;
}
function postingTerms(operations, queries, compiled, creditOperations, declarations, approvals) {
    const queryRows = rows(queries, 'queries');
    const restrictions = rows(operations, 'operationRoleNarrowings');
    return rows(operations, 'operations').flatMap((op) => {
        const written = record(op.effect) ? op.effect : {};
        // BILL-CONTROL-1: an approval on the act of an engine travels in its
        // compiled effect, so the definition's side carries the same two members.
        const act = typeof op.operationId === 'string' &&
            written.kind === 'registeredCapabilityEffect' &&
            approvals?.acts.get(op.operationId);
        const effect = act
            ? {
                ...written,
                approval: approvals?.moves.get(op.operationId),
                approvedMove: act,
            }
            : written;
        const capability = record(effect.capability) && effect.capability.targetId;
        const creditOperation = typeof op.operationId === 'string' &&
            creditOperations.has(op.operationId);
        if (!creditOperation &&
            !Object.hasOwn(op, 'stockBinding') &&
            !Object.hasOwn(op, 'documentPosting') &&
            !Object.hasOwn(op, 'orderAction') &&
            !Object.hasOwn(op, 'lineStock') &&
            capability !== LINE_STOCK_DRAFT_CAPABILITY &&
            !(effect.kind === 'registeredCapabilityEffect' &&
                DOCUMENT_POSTING_ENGINES.some((engine) => engine.capabilityId === capability)))
            return [];
        const queryId = compiled
            ? op.readBackQueryId
            : record(op.readBack) && op.readBack.targetId;
        const query = queryRows.find((q) => q.queryId === queryId);
        // The picker lists the source before the review reads it. Compare every
        // declared list for that entity, including plain enumeration fallbacks.
        // Keep all matches of any selected ID so duplicates cannot hide.
        const entityOf = (q) => compiled
            ? q.sourceEntityId
            : record(q.sourceEntity) && q.sourceEntity.targetId;
        const listIds = new Set(creditOperation && query
            ? queryRows
                .filter((q) => q.queryType === 'list' && entityOf(q) === entityOf(query))
                .map((q) => q.queryId)
            : []);
        const matchingReads = creditOperation
            ? queryRows.filter((q) => q.queryId === queryId || listIds.has(q.queryId))
            : [];
        const creditReads = creditOperation
            ? matchingReads.map((read) => [
                read.queryId,
                read.lifecycle,
                read.queryType,
                entityOf(read),
                compiled
                    ? read.permissionId
                    : record(read.permission) && read.permission.targetId,
                read.tier,
                read.filter,
                read.maximumResultCount,
                rows(read, 'selections').map((selection) => [
                    selection.selectionId,
                    selection.orderKey,
                    compiled
                        ? selection.fieldId
                        : record(selection.field) && selection.field.targetId,
                ]),
            ])
            : [];
        // A declared capability move compiles to a resolved `moves` entry; the
        // same transitions on both sides, sorted (PARTS-FROM-STOCK's draft).
        const moved = compiled
            ? Array.isArray(effect.moves)
                ? effect.moves.map((m) => (record(m) ? m.transitionId : null))
                : undefined
            : Array.isArray(effect.transitions)
                ? effect.transitions.map((t) => record(t) ? t.targetId : null)
                : undefined;
        moved?.sort();
        const { moves: _moves, transitions: _transitions, ...fixedEffect } = effect;
        void _moves;
        void _transitions;
        // Order actions may amend a gated field. Compare both the target and
        // the bound, and the full resolved state edge, to the pinned definition.
        // Losing a single excluded role would widen the operation's base grant.
        const exclusions = creditOperation || Object.hasOwn(op, 'orderAction')
            ? compiled
                ? (op.excludedRoleKeys ?? [])
                : restrictions
                    .filter((r) => r.operationId === op.operationId)
                    .map((r) => r.roleKey)
            : [];
        const declared = typeof op.operationId === 'string' && declarations?.get(op.operationId);
        const actionEffect = declared
            ? {
                kind: effect.kind,
                schemaVersion: effect.schemaVersion,
                capability: effect.capability,
                ...(declared.moves.length ? { moves: declared.moves } : {}),
                ...(declared.gatedWrites.length
                    ? { gatedWrites: declared.gatedWrites }
                    : {}),
            }
            : effect;
        return [
            [
                op.operationId,
                op.lifecycle,
                Object.hasOwn(op, 'orderAction')
                    ? actionEffect
                    : moved === undefined
                        ? effect
                        : { ...fixedEffect, moved },
                op.tier,
                op.confirmation,
                compiled
                    ? op.permissionId
                    : record(op.permission) && op.permission.targetId,
                op.precondition,
                queryId,
                query?.lifecycle,
                query?.queryType,
                creditReads,
                query && entityOf(query),
                Object.hasOwn(op, 'stockBinding') ? [op.stockBinding] : [],
                Object.hasOwn(op, 'documentPosting') ? [op.documentPosting] : [],
                exclusions,
                Object.hasOwn(op, 'orderAction') ? [op.orderAction] : [],
                Object.hasOwn(op, 'lineStock') ? [op.lineStock] : [],
            ].map((value) => value ?? null),
        ];
    });
}
/** Verify the executing catalog against the definition, including blockless routes.
 * At compilation and activation also check the materialized storage contract.
 * The request loader re-derives ownership from the pinned definition. */
export function documentPostingReleaseProblem(revision, operations, queries, storage) {
    if (!orderActionCatalog(revision, true) ||
        !orderActionCatalog(operations) ||
        (storage !== undefined && !orderStockLinesMatch(revision, storage)))
        return { operationId: revision.package.packageId, reason: 'orderAction' };
    // A target issue uses the application operation and the source issue's
    // read-back query. Check the same declaration-derived operation IDs on
    // both sides, including each issue that can supply the credit.
    const creditOperations = new Set();
    for (const application of rows(revision, 'openItemApplications')) {
        if (record(application.targetIssue) &&
            typeof application.applyOperationId === 'string')
            creditOperations.add(application.applyOperationId);
    }
    if (creditOperations.size)
        for (const item of rows(revision, 'openItems')) {
            if (record(item.issue) && typeof item.issue.operationId === 'string')
                creditOperations.add(item.issue.operationId);
        }
    const declared = postingTerms(revision, revision, false, creditOperations, declaresOrderActions(revision)
        ? compiledCapabilityDeclarations(revision).operations
        : undefined, compiledApprovalBindings(revision));
    const compiled = postingTerms(operations, queries, true, creditOperations);
    if (canonicalize(compiled) !== canonicalize(declared)) {
        return { operationId: revision.package.packageId, reason: 'catalog' };
    }
    const bound = new Set();
    for (const op of revision.operations) {
        if (!('stockBinding' in op) || !op.stockBinding)
            continue;
        const source = revision.queries.find((q) => q.queryId === op.readBack.targetId &&
            q.lifecycle === 'active' &&
            q.queryType === 'get');
        const reason = stockAccountingProblem(op, source?.sourceEntity.targetId ?? '');
        // A receipt and its return share the route's effect, each once.
        const key = [
            op.stockBinding.familyId,
            op.stockBinding.effect,
            'capability' in op.effect ? op.effect.capability.targetId : '',
        ].join('/');
        if (reason || bound.has(key))
            return {
                operationId: op.operationId,
                reason: reason ?? 'overlappingStockBinding',
            };
        bound.add(key);
    }
    // PARTS-FROM-STOCK: "Lines take stock" (L1-L15 at compile, activation and
    // load); the record's lifecycle must move only by its own moves (X3).
    const lineStock = lineStockDeclarationProblem(revision, guardableMachineIds(revision));
    if (lineStock)
        return lineStock;
    // BOM-3a: "Lines can contain another list" (compile, activation, load),
    // and the executing catalog carries exactly the declared bindings.
    const structure = structureDeclarationProblem(revision);
    if (structure)
        return structure;
    if (canonicalize(structureCatalogTerms(revision)) !==
        canonicalize(structureCatalogTerms(operations)))
        return { operationId: revision.package.packageId, reason: 'structure' };
    const costObjects = ledgerCostObjectCatalog(revision);
    if (canonicalize(costObjects ?? null) !==
        canonicalize((record(queries) && queries.ledgerCostObjects) || null))
        return {
            operationId: revision.package.packageId,
            reason: 'costObjectCatalog',
        };
    // SHOP-RESULT-2: what goods give a kind by.
    const goods = goodsLinksProblem(revision, familyOf(revision));
    if (goods !== undefined)
        return { operationId: goods, reason: 'goodsLinks' };
    const person = personLinkProblem(revision);
    if (person !== undefined)
        return { operationId: person, reason: 'personLink' };
    const dimensions = ledgerDimensionCatalogOf(revision);
    if (canonicalize(dimensions ?? null) !==
        canonicalize((record(queries) && queries.ledgerDimensions) || null))
        return {
            operationId: revision.package.packageId,
            reason: 'dimensionCatalog',
        };
    // POSTING-RULES-1: the kernel posts exactly the rules the definition
    // declares; a catalog that differs (or carries rules the definition does
    // not) is refused.
    if (canonicalize(postingRuleCatalog(revision) ?? null) !==
        canonicalize((record(queries) && queries.postingRules) || null))
        return {
            operationId: revision.package.packageId,
            reason: 'postingRuleCatalog',
        };
    // READ-SCOPE-1: a catalog without what the definition keeps from a role
    // would show it.
    if (canonicalize(compiledRoleReads(revision) ?? null) !==
        canonicalize((record(queries) && queries.roleReads) || null))
        return {
            operationId: revision.package.packageId,
            reason: 'roleReadCatalog',
        };
    if (!progressReferencesStored(revision, storage))
        return { operationId: revision.package.packageId, reason: 'dependencies' };
    const entity = (id) => revision.entities.find((e) => e.entityId === id);
    const owned = (id) => {
        const definition = entity(id);
        const family = definition &&
            resolveLegalEntityFamily(revision.package.packageId, definition);
        return (family?.status === 'classified' &&
            family.classification === 'entityOwned' &&
            (storage === undefined ||
                rows(storage, 'entities').some((e) => e.entityId === id &&
                    record(e.legalEntity) &&
                    e.legalEntity.familyClassification === 'entityOwned' &&
                    e.legalEntity.column === 'legal_entity_id' &&
                    e.legalEntity.nullable === false)));
    };
    if (costObjects &&
        (new Set(costObjects.types.map((t) => t.entityId)).size !==
            costObjects.types.length ||
            costObjects.types.some((t) => !owned(t.entityId) || !t.read?.labelFieldId) ||
            costObjects.sources.some((s) => !s.read || !s.headerRead || !s.lineRead)))
        return {
            operationId: revision.package.packageId,
            reason: 'costObjectRead',
        };
    // ME-3a: a company-owned kind is read in the entry company; a tenant-shared
    // kind needs shared storage (no company column) and an unscoped get.
    if (dimensions &&
        (new Set(dimensions.kinds.map((k) => k.entityId)).size !==
            dimensions.kinds.length ||
            dimensions.kinds.some((k) => !k.read?.labelFieldId ||
                (k.shared
                    ? storage !== undefined &&
                        !rows(storage, 'entities').some((e) => e.entityId === k.entityId && !('legalEntity' in e))
                    : !owned(k.entityId))) ||
            dimensions.sources.some((s) => !s.read || !s.headerRead || !s.lineRead)))
        return {
            operationId: revision.package.packageId,
            reason: 'dimensionRead',
        };
    const storedRelation = (id) => rows(storage, 'relations').find((r) => r.relationId === id);
    const context = {
        companyOwnedEntity: owned,
        targetFamily: (id) => {
            const target = entity(id);
            const family = target && resolveLegalEntityFamily(revision.package.packageId, target);
            return family?.status === 'classified' ? family.familyId : null;
        },
        storedLink: (link) => {
            if (storage === undefined)
                return true;
            const stored = storedRelation(link.relationId);
            return (stored?.sourceEntityId === link.sourceEntity.targetId &&
                stored.targetEntityId === link.targetEntity.targetId &&
                stored.ownership === link.ownership &&
                record(stored.relationColumn) &&
                stored.relationColumn.nullable === !link.required);
        },
        companyScopedRelation: (id) => {
            const link = revision.relations.find((r) => r.relationId === id);
            const source = link && entity(link.sourceEntity.targetId);
            const target = link && entity(link.targetEntity.targetId);
            if (!source ||
                !target ||
                !owned(source.entityId) ||
                !owned(target.entityId) ||
                resolveLegalEntityRelationSemantics(revision.package.packageId, source, target) !== 'sameEntity')
                return false;
            if (storage === undefined)
                return true;
            const stored = storedRelation(id);
            const fk = stored?.foreignKey;
            return (stored?.sourceEntityId === source.entityId &&
                stored.targetEntityId === target.entityId &&
                record(fk) &&
                Array.isArray(fk.sourceColumns) &&
                fk.sourceColumns.includes('legal_entity_id') &&
                Array.isArray(fk.targetColumns) &&
                fk.targetColumns.includes('legal_entity_id'));
        },
    };
    // POSTING-RULES-1: a posting rule is proved at compile (balance, roles,
    // stored amounts, named steps, company scope); the posting kernel reads its
    // catalog (compared above) on the named step (migration 0210).
    const rule = postingRuleProblem(revision, {
        ...context,
        // Fourth review: an engine-moved machine (its own state writer, outside
        // the posting kernel) never carries a rule.
        kernelMovedMachine: (machineId) => machineId.includes(':machine.') &&
            KERNEL_MOVED_MACHINES.includes(machineId.slice(machineId.indexOf(':machine.') + ':machine.'.length)),
    });
    if (rule)
        return { operationId: rule.ruleId, reason: rule.reason };
    if (declared.length === 0 && !costObjects && !dimensions)
        return undefined;
    const problem = documentPostingDeclarationProblem(revision, {
        ...context,
        engines: DOCUMENT_POSTING_ENGINES,
    });
    if (problem)
        return problem;
    const expected = documentStockDependencies(revision);
    // The confirmation uses the compiled get before the posting transaction
    // checks storage. Reject any ambiguous or substituted get at release.
    const gets = rows(queries, 'queries');
    // COST-HOME-1: nothing brings goods in at a cost, so nobody could be asked
    // whether they may see what a take costs.
    const unsourced = ownCostSources(revision)?.length === 0;
    for (const o of expected?.operations ?? []) {
        if (unsourced && o.block.costing === 'movingAverage')
            return { operationId: o.operationId, reason: 'dependencies' };
        const receive = o.block.effect === 'receive';
        if (o.block.effect === 'transfer' &&
            o.reads.some((r) => !r.queryId || !r.permissionId || !r.resourceId))
            return { operationId: o.operationId, reason: 'dependencies' };
        if (!receive && o.block.costing !== 'movingAverage')
            continue;
        for (const r of o.reads) {
            if (!r.queryId || !r.permissionId || !r.resourceId)
                return {
                    operationId: revision.package.packageId,
                    reason: 'dependencies',
                };
            if (!receive)
                continue;
            const declaredGet = revision.queries.find((q) => q.queryId === r.queryId);
            const matches = gets.filter((q) => q.queryId === r.queryId);
            const get = matches[0];
            // An actual receipt also reads the same unconditional cost lists
            // as a valued issue. Its own header and line gets must expose the
            // price operands that the reviewed posting will read from storage.
            const actual = o.block.costing === 'actual';
            const costList = actual && declaredGet?.queryType === 'list';
            if (matches.length !== 1 ||
                get?.lifecycle !== 'active' ||
                get.queryType !== (costList ? 'list' : 'get') ||
                get.tier !== (costList ? declaredGet.tier : 'q0') ||
                get.sourceEntityId !== r.entityId ||
                get.permissionId !== r.permissionId ||
                !declaredGet ||
                !('selections' in declaredGet) ||
                canonicalize(get.filter ?? null) !== canonicalize(declaredGet.filter) ||
                (actual &&
                    declaredGet.selections.some((selection) => !rows(get, 'selections').some((s) => s.fieldId === selection.field.targetId))))
                return {
                    operationId: revision.package.packageId,
                    reason: 'dependencies',
                };
        }
        // MAKE-STOCK-1: finished goods state no price; the ledger works it out.
        if (o.block.costing === 'actual' && !('gathers' in o.block)) {
            for (const id of [o.block.roles.unitCost, o.block.roles.currency]) {
                const field = revision.fields.find((f) => f.fieldId === id);
                const owner = field?.entity.targetId;
                const read = o.reads.find((r) => r.entityId === owner);
                const query = revision.queries.find((q) => q.queryId === read?.queryId);
                if (!field ||
                    !owner ||
                    query?.queryType !== 'get' ||
                    !query.selections.some((s) => s.field.targetId === id))
                    return { operationId: o.operationId, reason: 'dependencies' };
                if (storage === undefined)
                    continue;
                const source = rows(storage, 'entities').filter((e) => e.entityId === owner);
                const columns = rows(source[0], 'columns').filter((c) => c.canonicalFieldId === id);
                const column = columns[0];
                // INVENTORY-FOR-CUSTOM-APPS-1: only the conversion writes a measured
                // line's cost per stock unit; the stock read refuses it while empty.
                const converted = quantityEntries(revision).some((e) => e.entityId === owner && e.price?.fieldId === id);
                if (source.length !== 1 ||
                    source[0]?.physicalTableName !== physicalNameFor('table', owner) ||
                    columns.length !== 1 ||
                    column?.physicalName !== physicalNameFor('column', field.fieldId) ||
                    column.nullable !== converted ||
                    column.postgresqlType !== postgresqlTypeFor(field.fieldType) ||
                    !record(column.fieldContract) ||
                    column.fieldContract.fieldId !== id ||
                    column.fieldContract.fieldKind !== field.fieldType.kind ||
                    column.fieldContract.required !== !converted)
                    return { operationId: o.operationId, reason: 'dependencies' };
            }
        }
    }
    if (storage === undefined)
        return undefined;
    const receives = receiveMembers(expected);
    if (receives) {
        // The new movement and its companion must use their own enum members.
        // Check the concrete fields as well as the copy in the dependency set.
        for (const member of [receives.movement, receives.transaction]) {
            const columns = rows(storage, 'entities')
                .flatMap((entity) => rows(entity, 'columns'))
                .filter((c) => c.canonicalFieldId === member.field);
            const contract = columns[0]?.fieldContract;
            const ids = record(contract) ? contract.enumOptionIds : undefined;
            if (columns.length !== 1 ||
                !Array.isArray(ids) ||
                ids.filter((id) => id === member.receive).length !== 1)
                return {
                    operationId: revision.package.packageId,
                    reason: 'dependencies',
                };
        }
    }
    if (canonicalize(expected ?? null) !==
        canonicalize((record(storage) && storage.documentStock) || null))
        return { operationId: revision.package.packageId, reason: 'dependencies' };
    return undefined;
}
