/**
 * BOM-1: apply "Fill lines from a linked record" (`declareLineFill`,
 * `docs/design-notes/BOM-PLANNING.md` §3.1, §3.4).
 *
 * The member writes one `lineFills` entry, the X29 binding the runtime
 * already serves, and nothing else: no operation, permission or rule is
 * minted (the fill runs under the record type's own edit permission). Apply
 * says in a sentence what the compiler's binder would refuse, reading the
 * binder's own sets of unwritable and measured fields (`lineFillGuarded`);
 * the binder (`canonical-model/src/line-fill.ts`) stays the authority for
 * the rest (frozen states, priced lines, readers).
 */
import { copyEngineButtons } from './engine-buttons.js';
import { LINE_FILL_SENTENCES, deriveLineFillIds, fieldShape, isLineNumberField, isNumberField, lineFillGuarded, lineTableOf, } from '../line-fill.js';
import { isLineEntity } from './editor.js';
import { isTenantId, list, refusal, } from './shared.js';
const invalid = (message) => refusal('CUSTOMIZE_LINE_FILL_INVALID', message);
const targetOf = (value) => value && typeof value === 'object'
    ? value.targetId
    : undefined;
const active = (row) => row !== undefined && row.lifecycle !== 'retired';
export function declareLineFill(authored, patch) {
    const entities = list(authored, 'entities');
    const relations = list(authored, 'relations');
    const fields = list(authored, 'fields');
    const catalog = { entities, relations };
    const host = entities.find((e) => e.entityId === patch.recordType);
    if (!active(host) ||
        !isTenantId(patch.recordType) ||
        host.companyOwnership !== 'entityOwned')
        return invalid(LINE_FILL_SENTENCES.recordType);
    if (isLineEntity(authored, patch.recordType))
        return invalid(LINE_FILL_SENTENCES.isLineTable);
    const targetLine = lineTableOf(catalog, patch.lines, patch.recordType);
    if (!targetLine)
        return invalid(LINE_FILL_SENTENCES.lines);
    const link = relations.find((r) => r.relationId === patch.sourceLink);
    const source = targetOf(link?.targetEntity);
    if (!active(link) ||
        link.ownership !== 'reference' ||
        targetOf(link.sourceEntity) !== patch.recordType ||
        !source ||
        source === patch.recordType ||
        !isTenantId(source) ||
        !active(entities.find((e) => e.entityId === source)) ||
        isLineEntity(authored, source))
        return invalid(LINE_FILL_SENTENCES.sourceLink);
    // Design §3.4: the source belongs to one company, as the target does.
    if (entities.find((e) => e.entityId === source)?.companyOwnership !==
        'entityOwned')
        return invalid(LINE_FILL_SENTENCES.sourceShared);
    const sourceLine = lineTableOf(catalog, patch.sourceLines, source);
    if (!sourceLine)
        return invalid(LINE_FILL_SENTENCES.sourceLines);
    const field = (fieldId, owner) => fields.find((f) => f.fieldId === fieldId && targetOf(f.entity) === owner && active(f));
    const quantity = field(patch.quantity, patch.recordType);
    if (!quantity || !isNumberField(quantity))
        return invalid(LINE_FILL_SENTENCES.quantity);
    if (patch.batch !== undefined) {
        const batch = field(patch.batch, source);
        if (!batch || !isNumberField(batch))
            return invalid(LINE_FILL_SENTENCES.batch);
        if (fieldShape(batch).unit !== fieldShape(quantity).unit)
            return invalid(LINE_FILL_SENTENCES.unit);
    }
    const lineLink = (relationId, owner) => relations.find((r) => r.relationId === relationId &&
        active(r) &&
        r.ownership === 'reference' &&
        targetOf(r.sourceEntity) === owner);
    // BOM-2: in append mode the copied Customize line number continues after
    // the record's last line (binding `offset`); it is never multiplied.
    const lineNumber = fields.find((f) => targetOf(f.entity) === targetLine &&
        active(f) &&
        String(f.fieldId).endsWith('_line_number'));
    const append = patch.mode === 'append';
    const offset = append && lineNumber
        ? patch.map.find((p) => p.to === lineNumber.fieldId)
        : undefined;
    if (offset?.scaled)
        return invalid(LINE_FILL_SENTENCES.appendLineNumber);
    const filled = new Set();
    const guarded = lineFillGuarded(authored);
    for (const pair of patch.map) {
        if (filled.has(pair.to))
            return invalid(LINE_FILL_SENTENCES.mapTwice);
        filled.add(pair.to);
        if (guarded.unwritable(pair.to) || guarded.measured(pair.from))
            return invalid(LINE_FILL_SENTENCES.unwritable);
        if (pair.scaled && isLineNumberField(pair.to, targetLine))
            return invalid(LINE_FILL_SENTENCES.lineNumber);
        const from = field(pair.from, sourceLine), to = field(pair.to, targetLine);
        if (from && to) {
            const a = fieldShape(from), b = fieldShape(to);
            if (a.unit !== b.unit ||
                (pair.scaled
                    ? !isNumberField(from) || !isNumberField(to)
                    : a.kind !== b.kind))
                return invalid(LINE_FILL_SENTENCES.map);
            continue;
        }
        const a = lineLink(pair.from, sourceLine), b = lineLink(pair.to, targetLine);
        if (!a ||
            !b ||
            pair.scaled ||
            targetOf(a.targetEntity) !== targetOf(b.targetEntity))
            return invalid(LINE_FILL_SENTENCES.map);
    }
    // JOB-GAPS-276: amounts have rules of their own.
    for (const pair of patch.amounts ?? []) {
        if (filled.has(pair.to))
            return invalid(LINE_FILL_SENTENCES.mapTwice);
        filled.add(pair.to);
        const from = field(pair.from, sourceLine), to = field(pair.to, targetLine);
        if (!from || !to)
            return invalid(LINE_FILL_SENTENCES.map);
        const wrong = guarded.amountProblem(from, to);
        if (wrong)
            return invalid(LINE_FILL_SENTENCES[wrong]);
    }
    const machine = list(authored, 'stateMachines').find((m) => targetOf(m.entity) === patch.recordType && active(m));
    if (!machine)
        return invalid(LINE_FILL_SENTENCES.lifecycle);
    const states = new Set(machine.states.map((s) => String(s.stateId)));
    if (patch.states.some((s) => !states.has(s)) ||
        new Set(patch.states).size !== patch.states.length)
        return invalid(LINE_FILL_SENTENCES.states);
    const derived = deriveLineFillIds(patch);
    if (patch.ids && patch.ids.fillId !== derived.fillId)
        return invalid(LINE_FILL_SENTENCES.catalog);
    const fillId = derived.fillId;
    const fills = (authored.lineFills ?? []);
    if (fills.some((f) => f.id === fillId || f.sourceLink === patch.sourceLink) ||
        list(authored, 'operations').some((o) => o.operationId === fillId))
        return invalid(LINE_FILL_SENTENCES.duplicate);
    authored.lineFills = fills;
    fills.push({
        id: fillId,
        targetEntity: patch.recordType,
        targetLines: patch.lines,
        sourceLink: patch.sourceLink,
        sourceLines: patch.sourceLines,
        scale: {
            targetQuantityField: patch.quantity,
            ...(patch.batch === undefined ? {} : { sourceBatchField: patch.batch }),
        },
        map: patch.map.map((p) => ({ from: p.from, to: p.to, scaled: p.scaled })),
        allowedStates: [...patch.states],
        ...(append ? { mode: 'append' } : {}),
        ...(patch.round === 'up' ? { round: 'up' } : {}),
        ...(offset ? { offset: offset.to } : {}),
        ...(patch.amounts
            ? { amounts: patch.amounts.map(({ from, to }) => ({ from, to })) }
            : {}),
    });
    copyEngineButtons(authored, patch.buttons);
    return null;
}
