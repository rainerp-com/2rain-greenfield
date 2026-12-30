import { randomUUID } from 'node:crypto';
import { BOARD_MEMBER_VERSION, BoardBodySchema, boardBindingConflicts, boardDigest, boardSelfProblem, canonicalizeAndHash, CanonicalIdSchema, companyScopeOf, derivedStateFieldId, fieldTypeKindOf, moveContractDigest, selectedFieldIds, SURFACE_SLOTS, } from '@north-star/canonical-model';
import { z } from 'zod';
/**
 * Board v2 patch member (ADR-0086, view revision member shape). It records the
 * author's choices by stable ID, and every other binding once with its closed
 * contract. The v1 shape carries no `version` and is refused by this parser.
 */
export const BoardViewRevisionSchema = z.strictObject({
    kind: z.literal('addBoardViewRevision'),
    schemaVersion: z.literal('v6'),
    version: z.literal(BOARD_MEMBER_VERSION),
    surfaceId: CanonicalIdSchema,
    label: z.string().trim().min(1).max(240),
    lifecycle: z.enum(['active', 'retired']),
    revisionId: z.uuid(),
    predecessor: z.uuid().nullable(),
    body: BoardBodySchema,
    resultDigest: z.string().regex(/^[a-f0-9]{64}$/u),
});
const target = (ref) => ref?.targetId;
const live = (row) => !!row && row.lifecycle !== 'retired';
const byCodeUnits = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** The live single-record queries of one type, found once for all its uses. */
const getQueriesOf = (def, entityId) => new Set(def.queries
    .filter((q) => q.queryType === 'get' &&
    live(q) &&
    target(q.sourceEntity) === entityId)
    .map((q) => q.queryId));
/**
 * The authoring eligibility gates. They run when an author drafts, and again
 * only on that authoring base when the patch applies. Normalization, serving
 * admission and replay on another base never call this.
 */
export function collectionOffer(def, listSurfaceId) {
    const owner = def.surfaces.find((s) => s.surfaceId === listSurfaceId);
    const list = owner?.list;
    if (!live(owner) || !list || owner.archetype !== 'list')
        return null;
    const ownerQuery = def.queries.find((q) => q.queryId === target(owner.dataSource));
    // A List with supplementary figures may name its governed record collection
    // in its workspace entry. Keep the same entity, permission, filter and scope.
    const sourceId = ownerQuery?.readModel
        ? owner.workspace?.entry?.authorizationQueryId
        : ownerQuery?.queryId;
    const query = def.queries.find((q) => q.queryId === sourceId && q.queryType === 'list' && live(q));
    const entityId = target(query?.sourceEntity);
    const hash = (v) => canonicalizeAndHash(v ?? null).contentHash;
    if (!query ||
        !live(ownerQuery) ||
        !entityId ||
        query.readModel ||
        (query.tier !== 'q0' && query.tier !== 'q1') ||
        query.maximumResultCount < 1 ||
        target(ownerQuery.sourceEntity) !== entityId ||
        target(ownerQuery.permission) !== target(query.permission) ||
        hash(ownerQuery.filter) !== hash(query.filter) ||
        companyScopeOf(ownerQuery) !== companyScopeOf(query) ||
        hash(selectedFieldIds(ownerQuery)) !== hash(selectedFieldIds(query)))
        return null;
    const scope = query.legalEntityScope;
    if (query.parameters?.some((p) => p.parameterId !== scope?.operand.parameterId))
        return null;
    const gets = getQueriesOf(def, entityId);
    const records = def.surfaces.filter((s) => s.surfaceRole === 'record' && live(s) && gets.has(target(s.dataSource)));
    const record = records.find((s) => s.workspace
        ?.ownerSurfaceId === listSurfaceId) ?? (records.length === 1 ? records[0] : undefined);
    const title = list.columns.find((c) => c.role === 'title');
    const selected = selectedFieldIds(query);
    const titleType = title && fieldTypeKindOf(def, title.field);
    if (!record || !title || !titleType || !selected.includes(title.field))
        return null;
    // Any field of this type that the list query selects can be a fact. Hiding,
    // reordering or relabelling its List column later changes nothing here.
    const facts = selected.flatMap((fieldId) => {
        const field = def.fields?.find((f) => f.fieldId === fieldId);
        const fieldType = fieldTypeKindOf(def, fieldId);
        if (!live(field) ||
            !fieldType ||
            target(field.entity) !== entityId ||
            fieldId === title.field ||
            fieldType === 'addressFieldType')
            return [];
        const column = list.columns.find((c) => c.field === fieldId);
        return [
            {
                fieldId,
                fieldType,
                label: String(column?.label ?? field.label ?? fieldId),
            },
        ];
    });
    const composition = record.composition;
    const headerFacts = (composition?.presentation?.header?.facts ?? []).map((cid) => composition?.fields.find((f) => f.columnId === cid)?.field);
    const eligible = list.columns.filter((c) => c.role === 'value' && selected.includes(c.field) && !c.relation);
    eligible.sort((a, b) => a.priority - b.priority || a.orderKey - b.orderKey);
    const defaultFacts = [
        ...new Set([...headerFacts, ...eligible.map((c) => c.field)]),
    ]
        .filter((fid) => facts.some((f) => f.fieldId === fid))
        .slice(0, 3);
    return {
        listLabel: String(owner.label),
        maximumResultCount: Number(query.maximumResultCount),
        frame: {
            entityId,
            listSurfaceId,
            listQuery: {
                queryId: String(query.queryId),
                tier: query.tier,
                companyScope: companyScopeOf(query),
            },
            recordSurfaceId: String(record.surfaceId),
            getQueryId: String(target(record.dataSource)),
            title: { fieldId: title.field, fieldType: titleType },
        },
        facts,
        defaultFacts,
        list,
        selected,
    };
}
export function boardOffer(def, listSurfaceId) {
    const offer = collectionOffer(def, listSurfaceId);
    if (!offer ||
        offer.maximumResultCount < 2 ||
        offer.frame.listQuery.tier !== 'q0')
        return null;
    const { frame, list, selected, defaultFacts } = offer;
    const { entityId } = frame;
    const machine = def.stateMachines?.find((m) => target(m.entity) === entityId && live(m));
    if (!machine)
        return null;
    const machineId = String(machine.machineId);
    const stateFieldId = derivedStateFieldId(machineId);
    const status = list.columns.find((c) => c.field === stateFieldId && c.role === 'status');
    const stateType = fieldTypeKindOf(def, stateFieldId);
    if (!status || !stateType || !selected.includes(stateFieldId))
        return null;
    const facts = offer.facts.filter((f) => f.fieldId !== stateFieldId);
    const transitions = machine.transitions;
    const gets = getQueriesOf(def, entityId);
    const moving = (def.operations ?? []).filter((op) => op.effect?.kind === 'transitionStateEffect');
    const moves = transitions
        .flatMap((t) => moving
        .filter((op) => op.tier === 'o0' &&
        live(op) &&
        gets.has(target(op.readBack)) &&
        target(op.effect.transition) === t.transitionId)
        .map((op) => {
        const move = {
            operationId: String(op.operationId),
            effectKind: 'transitionStateEffect',
            transitionId: t.transitionId,
            fromStateId: t.fromState.targetId,
            toStateId: t.toState.targetId,
            tier: 'o0',
        };
        return {
            ...move,
            contractDigest: moveContractDigest(move),
            label: String(op.label ?? t.label ?? t.transitionId),
        };
    }))
        .sort((a, b) => byCodeUnits(a.operationId, b.operationId));
    const states = [
        ...machine.states,
    ].sort((a, b) => a.orderKey - b.orderKey || byCodeUnits(a.stateId, b.stateId));
    return {
        listLabel: offer.listLabel,
        frame: {
            version: BOARD_MEMBER_VERSION,
            ...frame,
            listQuery: { ...frame.listQuery, tier: 'q0' },
            grouping: {
                kind: 'lifecycleState',
                version: BOARD_MEMBER_VERSION,
                machineId,
                state: { fieldId: stateFieldId, fieldType: stateType },
            },
        },
        stages: states.map((s) => ({
            stateId: s.stateId,
            label: s.label ?? s.stateId,
        })),
        moves,
        facts,
        defaultFacts,
    };
}
/** The body for explicit choices on the offer's base, or why they are not offered. */
export function boardBodyFor(offer, choices) {
    const { stateIds, operationIds, factFieldIds } = choices;
    if (!stateIds.length ||
        new Set(stateIds).size !== stateIds.length ||
        stateIds.some((sid) => !offer.stages.some((s) => s.stateId === sid)))
        return 'Choose distinct stages from this lifecycle.';
    if (factFieldIds.length > 3 ||
        new Set(factFieldIds).size !== factFieldIds.length ||
        factFieldIds.some((fid) => !offer.facts.some((f) => f.fieldId === fid)))
        return 'Choose up to three distinct key facts the List reads.';
    const moves = operationIds.map((oid) => offer.moves.find((m) => m.operationId === oid &&
        stateIds.includes(m.fromStateId) &&
        stateIds.includes(m.toStateId)));
    if (new Set(operationIds).size !== operationIds.length ||
        moves.some((m) => !m))
        return 'Choose moves between the chosen stages.';
    return BoardBodySchema.parse({
        ...offer.frame,
        grouping: {
            ...offer.frame.grouping,
            stages: stateIds.map((stateId) => ({ stateId })),
            moves: moves.map((m) => ({
                operationId: m.operationId,
                effectKind: m.effectKind,
                transitionId: m.transitionId,
                fromStateId: m.fromStateId,
                toStateId: m.toStateId,
                tier: m.tier,
                contractDigest: m.contractDigest,
            })),
        },
        facts: factFieldIds.map((fid) => {
            const fact = offer.facts.find((f) => f.fieldId === fid);
            return { fieldId: fact.fieldId, fieldType: fact.fieldType };
        }),
    });
}
export const choicesOf = (body) => ({
    stateIds: body.grouping.stages.map((s) => s.stateId),
    operationIds: body.grouping.moves.map((m) => m.operationId),
    factFieldIds: body.facts.map((f) => f.fieldId),
});
export function boardTargets(def) {
    return def.surfaces.flatMap((list) => {
        if (!list.list)
            return [];
        const listSurfaceId = String(list.surfaceId);
        const views = def.surfaces.flatMap((surface) => {
            const board = surface.board;
            return board?.body.listSurfaceId === listSurfaceId
                ? [
                    {
                        surfaceId: String(surface.surfaceId),
                        label: String(surface.label),
                        revisionId: board.revisionId,
                        lifecycle: String(surface.lifecycle ?? 'active'),
                        body: board.body,
                    },
                ]
                : [];
        });
        const offer = boardOffer(def, listSurfaceId);
        if (offer)
            return [{ ...offer, views }];
        // Keep a way out: an existing Board on a List that no longer qualifies can
        // still be retired, which checks identity and predecessor only.
        const body = views.find((v) => v.lifecycle === 'active')?.body;
        if (!body)
            return [];
        const { grouping } = body;
        return [
            {
                listLabel: String(list.label),
                frame: {
                    version: body.version,
                    entityId: body.entityId,
                    listSurfaceId: body.listSurfaceId,
                    listQuery: body.listQuery,
                    recordSurfaceId: body.recordSurfaceId,
                    getQueryId: body.getQueryId,
                    title: body.title,
                    grouping: {
                        kind: grouping.kind,
                        version: grouping.version,
                        machineId: grouping.machineId,
                        state: grouping.state,
                    },
                },
                stages: grouping.stages.map((s) => ({
                    stateId: s.stateId,
                    label: s.stateId,
                })),
                moves: [],
                facts: [],
                defaultFacts: [],
                views,
                retireOnly: true,
            },
        ];
    });
}
/** The builder's default offer: the stages, every move between them, default facts. */
export function defaultBoardChoices(offer, stateIds = offer.stages.map((s) => s.stateId)) {
    return {
        stateIds,
        operationIds: offer.moves
            .filter((m) => stateIds.includes(m.fromStateId) && stateIds.includes(m.toStateId))
            .map((m) => m.operationId),
        factFieldIds: offer.defaultFacts,
    };
}
export function draftBoardRevision(offer, label, choices, previous, lifecycle = 'active') {
    // A retirement keeps the predecessor's recorded body; it binds nothing new.
    const body = lifecycle === 'retired' && previous
        ? previous.body
        : boardBodyFor(offer, choices);
    if (typeof body === 'string')
        throw new Error(body);
    const namespace = body.listSurfaceId.split(':')[0];
    return BoardViewRevisionSchema.parse({
        kind: 'addBoardViewRevision',
        schemaVersion: 'v6',
        version: BOARD_MEMBER_VERSION,
        label,
        lifecycle,
        surfaceId: previous?.surfaceId ??
            namespace + ':surface.custom_board_' + randomUUID(),
        revisionId: randomUUID(),
        predecessor: previous?.revisionId ?? null,
        body,
        resultDigest: boardDigest(body),
    });
}
export function applyBoardRevision(def, patch, check) {
    const { surfaceId, revisionId, predecessor, resultDigest, body } = patch;
    const listSurfaceId = body.listSurfaceId;
    const current = def.surfaces.find((s) => s.surfaceId === surfaceId);
    const prior = current?.board;
    const namespace = listSurfaceId.split(':')[0];
    const refuse = (message, conflicts = []) => ({ message, conflicts });
    const self = boardSelfProblem({
        revisionId,
        predecessor,
        body,
        resultDigest,
    });
    if (self)
        return refuse(self);
    if (!surfaceId.startsWith(namespace + ':surface.custom_board_') ||
        (current && (!prior || prior.body.listSurfaceId !== listSurfaceId)) ||
        (prior?.revisionId ?? null) !== predecessor ||
        (patch.lifecycle === 'retired' &&
            (!prior || boardDigest(prior.body) !== resultDigest)))
        return refuse('The Board identity or predecessor has changed.');
    if (patch.lifecycle === 'active' && check !== 'identity') {
        if (check === 'authoring') {
            const offer = boardOffer(def, listSurfaceId);
            const expected = offer
                ? boardBodyFor(offer, choicesOf(body))
                : 'Choose a List with the declared lifecycle and an accessible Record.';
            if (typeof expected === 'string')
                return refuse(expected);
            if (boardDigest(expected) !== resultDigest)
                return refuse('The Board digest does not match its recorded IDs and contracts on this base.');
        }
        const conflicts = boardBindingConflicts(def, body);
        if (conflicts.length)
            return refuse('The Board binding ' + conflicts[0].subject + ' has changed.', conflicts);
    }
    const owner = def.surfaces.find((s) => s.surfaceId === listSurfaceId);
    const slotContent = (surface) => surface?.slots?.[0]?.content;
    const content = slotContent(owner) ?? slotContent(current);
    if (!content)
        return refuse('The List has no registered slot content.');
    const local = surfaceId.split(':surface.')[1];
    const entry = (owner ?? current)?.workspace?.entry;
    const next = {
        kind: 'surfaceDefinition',
        schemaVersion: 'v6',
        archetype: 'board',
        surfaceId,
        label: patch.label,
        lifecycle: patch.lifecycle,
        module: owner?.module ?? current?.module,
        dataSource: {
            kind: 'queryReference',
            schemaVersion: 'v6',
            targetId: body.listQuery.queryId,
        },
        workspace: {
            membership: 'contextual',
            ownerSurfaceId: listSurfaceId,
            ...(entry ? { entry } : {}),
        },
        slots: SURFACE_SLOTS.board.map((slot, index) => ({
            kind: 'surfaceSlot',
            schemaVersion: 'v6',
            slot,
            orderKey: 10 * (index + 1),
            slotId: namespace + ':slot.' + local + '_' + slot.toLowerCase(),
            content,
        })),
        statusRoles: [],
        board: { body, revisionId, predecessor, resultDigest },
    };
    if (current)
        def.surfaces[def.surfaces.indexOf(current)] = next;
    else
        def.surfaces.push(next);
    return null;
}
/** A later revision supersedes earlier bindings on the same editor or Board. */
export function supersededBoardRevisions(chain, kind = 'addBoardViewRevision') {
    const latest = new Map();
    const all = [];
    for (const change of chain) {
        const members = (change.kind === 'changeSet' ? (change.patches ?? []) : [change]);
        for (const m of members) {
            // A Map view revision is keyed by its surface, like a Board.
            const matches = m.kind === kind ||
                (kind === 'addBoardViewRevision' &&
                    (m.kind === 'addMapViewRevision' ||
                        m.kind === 'addCalendarViewRevision' ||
                        m.kind === 'addCalendarResourceRowsRevision' ||
                        m.kind === 'addTimelineViewRevision' ||
                        m.kind === 'addWorkPlan'));
            if (!matches || !m.revisionId)
                continue;
            latest.set(String(kind === 'addBoardViewRevision' ? m.surfaceId : m.body?.formId), m.revisionId);
            all.push(m.revisionId);
        }
    }
    const heads = new Set(latest.values());
    return new Set(all.filter((id) => !heads.has(id)));
}
