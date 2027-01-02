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
import { mustBeGiven } from '../../../canonical-model/src/older-may-lack.js';
import { stateFieldIdOf } from '../../../canonical-model/src/record-fact.js';
import { copyEngineButtons } from './engine-buttons.js';
import {
  LINE_FILL_SENTENCES,
  deriveLineFillIds,
  fieldShape,
  isLineNumberField,
  isNumberField,
  lineFillGuarded,
  lineTableOf,
  type DeclareLineFill,
} from '../line-fill.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { relationLabels } from '../relation-labels.js';
import { isLineEntity } from './editor.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

const invalid = (message: string) =>
  refusal('CUSTOMIZE_LINE_FILL_INVALID', message);

const targetOf = (value: unknown): string | undefined =>
  value && typeof value === 'object'
    ? ((value as Json).targetId as string | undefined)
    : undefined;

const active = (row: Json | undefined): row is Json =>
  row !== undefined && row.lifecycle !== 'retired';

/**
 * COPY-RECORD-1: a required field or link of the lines that a new fill leaves
 * out, so that no line could ever be saved. Asked of the design a change leads
 * to while it is DRAFTED, never when a recorded one is applied again: one that
 * stands says it on its page instead.
 */
export function lineFillDraftProblem(
  authored: Readonly<Json>,
  members: readonly SingleCustomizationPatch[],
): string | null {
  const drafted = members.filter((one) => one.kind === 'declareLineFill');
  if (!drafted.length) return null;
  const design = authored as Json;
  const started = new Set(
    ((design.resolvedValues ?? []) as Json[])
      .filter(({ suggest }) => suggest !== true)
      .map(({ fieldId }) => String(fieldId)),
  );
  // A line with stages begins in its first one: the create gives it that.
  for (const machine of list(design, 'stateMachines'))
    if (active(machine)) started.add(stateFieldIdOf(machine));
  const { workedOut } = lineFillGuarded(design);
  const label = relationLabels(design);
  for (const patch of drafted) {
    const line = lineTableOf(
      {
        entities: list(design, 'entities'),
        relations: list(design, 'relations'),
      },
      patch.lines,
      patch.recordType,
    );
    const filled = new Set<string>(
      [...patch.map, ...(patch.amounts ?? [])].map(({ to }) => to),
    );
    const left = (id: string) => !filled.has(id) && !started.has(id);
    const missing = [
      ...list(design, 'fields').flatMap((f) =>
        active(f) &&
        targetOf(f.entity) === line &&
        mustBeGiven(f) &&
        !f.numbering &&
        !workedOut(String(f.fieldId)) &&
        left(String(f.fieldId))
          ? [String(f.label)]
          : [],
      ),
      ...list(design, 'relations').flatMap((r) =>
        active(r) &&
        r.ownership === 'reference' &&
        targetOf(r.sourceEntity) === line &&
        mustBeGiven(r) &&
        left(String(r.relationId))
          ? [label(String(r.relationId))]
          : [],
      ),
    ];
    if (missing.length)
      return `A line cannot be saved without ${missing.map((one) => `“${one}”`).join(', ')}, and this leaves ${missing.length === 1 ? 'it' : 'them'} out. Copy ${missing.length === 1 ? 'it' : 'them'} too, give ${missing.length === 1 ? 'it' : 'them'} a starting value, or let ${missing.length === 1 ? 'it' : 'them'} be empty.`;
  }
  return null;
}

export function declareLineFill(
  authored: Json,
  patch: DeclareLineFill,
): Outcome | null {
  const entities = list(authored, 'entities');
  const relations = list(authored, 'relations');
  const fields = list(authored, 'fields');
  const catalog = { entities, relations };
  const host = entities.find((e) => e.entityId === patch.recordType);
  if (
    !active(host) ||
    !isTenantId(patch.recordType) ||
    host.companyOwnership !== 'entityOwned'
  )
    return invalid(LINE_FILL_SENTENCES.recordType);
  if (isLineEntity(authored, patch.recordType))
    return invalid(LINE_FILL_SENTENCES.isLineTable);
  const targetLine = lineTableOf(catalog, patch.lines, patch.recordType);
  if (!targetLine) return invalid(LINE_FILL_SENTENCES.lines);
  const link = relations.find((r) => r.relationId === patch.sourceLink);
  const source = targetOf(link?.targetEntity);
  if (
    !active(link) ||
    link.ownership !== 'reference' ||
    targetOf(link.sourceEntity) !== patch.recordType ||
    !source ||
    source === patch.recordType ||
    !isTenantId(source) ||
    !active(entities.find((e) => e.entityId === source)) ||
    isLineEntity(authored, source)
  )
    return invalid(LINE_FILL_SENTENCES.sourceLink);
  // Design §3.4: the source belongs to one company, as the target does.
  if (
    entities.find((e) => e.entityId === source)?.companyOwnership !==
    'entityOwned'
  )
    return invalid(LINE_FILL_SENTENCES.sourceShared);
  const sourceLine = lineTableOf(catalog, patch.sourceLines, source);
  if (!sourceLine) return invalid(LINE_FILL_SENTENCES.sourceLines);
  const field = (fieldId: string, owner: string) =>
    fields.find(
      (f) => f.fieldId === fieldId && targetOf(f.entity) === owner && active(f),
    );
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
  const lineLink = (relationId: string, owner: string) =>
    relations.find(
      (r) =>
        r.relationId === relationId &&
        active(r) &&
        r.ownership === 'reference' &&
        targetOf(r.sourceEntity) === owner,
    );
  // BOM-2: in append mode the copied Customize line number continues after
  // the record's last line (binding `offset`); it is never multiplied.
  const lineNumber = fields.find(
    (f) =>
      targetOf(f.entity) === targetLine &&
      active(f) &&
      String(f.fieldId).endsWith('_line_number'),
  );
  const append = patch.mode === 'append';
  const offset =
    append && lineNumber
      ? patch.map.find((p) => p.to === lineNumber.fieldId)
      : undefined;
  if (offset?.scaled) return invalid(LINE_FILL_SENTENCES.appendLineNumber);
  const filled = new Set<string>();
  const guarded = lineFillGuarded(authored);
  for (const pair of patch.map) {
    if (filled.has(pair.to)) return invalid(LINE_FILL_SENTENCES.mapTwice);
    filled.add(pair.to);
    if (guarded.unwritable(pair.to) || guarded.measured(pair.from))
      return invalid(LINE_FILL_SENTENCES.unwritable);
    if (pair.scaled && isLineNumberField(pair.to, targetLine))
      return invalid(LINE_FILL_SENTENCES.lineNumber);
    const from = field(pair.from, sourceLine),
      to = field(pair.to, targetLine);
    if (from && to) {
      const a = fieldShape(from),
        b = fieldShape(to);
      if (
        a.unit !== b.unit ||
        (pair.scaled
          ? !isNumberField(from) || !isNumberField(to)
          : a.kind !== b.kind)
      )
        return invalid(LINE_FILL_SENTENCES.map);
      continue;
    }
    const a = lineLink(pair.from, sourceLine),
      b = lineLink(pair.to, targetLine);
    if (
      !a ||
      !b ||
      pair.scaled ||
      targetOf(a.targetEntity) !== targetOf(b.targetEntity)
    )
      return invalid(LINE_FILL_SENTENCES.map);
  }
  // JOB-GAPS-276: amounts have rules of their own.
  for (const pair of patch.amounts ?? []) {
    if (filled.has(pair.to)) return invalid(LINE_FILL_SENTENCES.mapTwice);
    filled.add(pair.to);
    const from = field(pair.from, sourceLine),
      to = field(pair.to, targetLine);
    if (!from || !to) return invalid(LINE_FILL_SENTENCES.map);
    const wrong = guarded.amountProblem(from, to);
    if (wrong) return invalid(LINE_FILL_SENTENCES[wrong]);
  }
  const machine = list(authored, 'stateMachines').find(
    (m) => targetOf(m.entity) === patch.recordType && active(m),
  );
  if (!machine) return invalid(LINE_FILL_SENTENCES.lifecycle);
  const states = new Set(
    (machine.states as Json[]).map((s) => String(s.stateId)),
  );
  if (
    patch.states.some((s) => !states.has(s)) ||
    new Set(patch.states).size !== patch.states.length
  )
    return invalid(LINE_FILL_SENTENCES.states);
  const derived = deriveLineFillIds(patch);
  if (patch.ids && patch.ids.fillId !== derived.fillId)
    return invalid(LINE_FILL_SENTENCES.catalog);
  const fillId = derived.fillId;
  const fills = (authored.lineFills ?? []) as Json[];
  if (
    fills.some((f) => f.id === fillId || f.sourceLink === patch.sourceLink) ||
    list(authored, 'operations').some((o) => o.operationId === fillId)
  )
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
