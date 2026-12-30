import { CALENDAR_READER, calendarSelfProblem, canonicalize, SurfaceCalendarSchema, SURFACE_SLOTS, } from '@north-star/canonical-model';
const row = (v) => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
const rows = (v) => (Array.isArray(v) ? v.map(row) : []);
const calendars = (value) => rows(row(value).surfaces).filter((s) => Object.hasOwn(s, 'calendar') ||
    (s.archetype === 'calendar' && !Object.hasOwn(s, 'calendarResourceRows')));
export const hasCalendarDeclaration = (definition) => calendars(definition).length > 0;
export function calendarDeclarationProblem(definition, manifest, floor) {
    const bindings = (model) => calendars(model)
        .map((s) => [s.surfaceId, s.archetype, s.lifecycle, s.calendar])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'en'));
    const declared = bindings(definition);
    if ((declared.length && floor < CALENDAR_READER) ||
        canonicalize(declared) !== canonicalize(bindings(manifest)))
        return 'Calendar declarations and the surface manifest disagree.';
    return null;
}
export function calendarBindingsProblem(manifest, floor, queries) {
    const declarations = calendars(manifest);
    if ((declarations.length && floor < CALENDAR_READER) ||
        (!declarations.length && floor === CALENDAR_READER))
        return 'Calendar bindings and the surface reader floor disagree.';
    for (const surface of declarations) {
        const parsed = SurfaceCalendarSchema.safeParse(surface.calendar);
        if (surface.archetype !== 'calendar' || !parsed.success)
            return 'Malformed Calendar definition.';
        if (calendarSelfProblem(parsed.data))
            return 'Malformed Calendar definition.';
        const { body } = parsed.data;
        if (row(surface.workspace).membership !== 'contextual' ||
            row(surface.workspace).ownerSurfaceId !== body.listSurfaceId ||
            surface.dataSourceQueryId !== body.listQuery.queryId ||
            rows(surface.slots)
                .map((s) => s.slot)
                .join() !== SURFACE_SLOTS.calendar.join())
            return 'The Calendar record, columns or query bindings differ from the release.';
        // ADR-0086 item 5: a retired Calendar is not served and its bindings are not checked.
        if (surface.lifecycle === 'retired')
            continue;
        const byId = (id) => rows(row(manifest).surfaces).find((s) => s.surfaceId === id);
        const list = byId(body.listSurfaceId), record = byId(body.recordSurfaceId);
        const query = (id) => rows(row(queries).queries).find((q) => q.queryId === id && q.sourceEntityId === body.entityId);
        const listQuery = query(body.listQuery.queryId), getQuery = query(body.getQueryId);
        const source = body.sources[0];
        const points = source.kind === 'pair' ? [source.start, source.end] : [source];
        const selected = new Set(rows(listQuery?.selections).map((s) => s.fieldId));
        if (list?.archetype !== 'list' ||
            (list.dataSourceQueryId !== body.listQuery.queryId &&
                row(row(list.workspace).entry).authorizationQueryId !==
                    body.listQuery.queryId) ||
            list.lifecycle !== 'active' ||
            record?.lifecycle !== 'active' ||
            listQuery?.lifecycle !== 'active' ||
            getQuery?.lifecycle !== 'active' ||
            listQuery?.tier !== body.listQuery.tier ||
            (listQuery.tier === 'q1' && !listQuery.filterPlan) ||
            (row(listQuery?.legalEntityScope).cardinality ?? 'none') !==
                body.listQuery.companyScope ||
            listQuery?.readModel ||
            Number(listQuery?.maximumResultCount) < 1 ||
            record?.surfaceRole !== 'record' ||
            record.dataSourceQueryId !== body.getQueryId ||
            listQuery?.queryType !== 'list' ||
            getQuery?.queryType !== 'get' ||
            ![
                body.title.fieldId,
                ...points.map((f) => f.fieldId),
                ...body.facts.map((f) => f.fieldId),
            ].every((id) => selected.has(id)))
            return 'The Calendar record, columns or query bindings differ from the release.';
        const manifestFields = rows(surface.fields);
        const types = [
            body.title,
            ...body.facts,
            ...points.map((p) => ({
                fieldId: p.fieldId,
                fieldType: p.granularity === 'date' ? 'dateFieldType' : 'dateTimeFieldType',
            })),
        ];
        if (types.some((f) => !manifestFields.some((c) => c.fieldId === f.fieldId && c.kind === f.fieldType)))
            return 'Calendar field contracts differ from the surface manifest.';
        if (points.some((p) => row(manifestFields.find((f) => f.fieldId === p.fieldId)?.temporal)
            .timezoneSemantics !==
            (p.granularity === 'date' ? 'calendarDate' : 'utcInstant')))
            return 'Calendar endpoint granularity differs from the surface manifest.';
        const bindings = rows(row(queries).dateTimeBindings);
        for (const point of points) {
            const binding = bindings.find((d) => d.fieldId === point.fieldId);
            if (source.kind === 'typedPoint') {
                if (!binding ||
                    binding.entityId !== body.entityId ||
                    canonicalize({
                        logicalType: binding.logicalType,
                        zoneSource: binding.zoneSource,
                    }) !== canonicalize(source.expectedContract))
                    return 'The Calendar typed field contract changed.';
            }
            else if (binding)
                return 'The Calendar endpoint contract changed.';
        }
    }
    return null;
}
