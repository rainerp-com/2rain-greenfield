import { createHash } from 'node:crypto';

import { canonicalize } from './canonicalize.js';
import {
  erasingPartKey,
  type Erasing,
  type ErasingPart,
} from './erasing-schema.js';
import { recordNumberFieldIds } from './linked-names.js';

/**
 * OUTSIDE-1, piece E: how long the words and files of a record are kept. One
 * optional v6 key, `erasings`. It is a CHOICE and nothing goes by it: a rule
 * counts only with the yes of one or two people (migration `erasing_rules`),
 * and this version has nothing that erases.
 *
 * It names no type, no trade and no page. What may never be chosen is asked of
 * the kind of a field and of what the rest of the design does with it.
 */
export * from './erasing-schema.js';

/** An older reader would not know the rules, so their page would not open. */
export const ERASING_SURFACE_READER = 417;
type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const found = (def as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);
const active = (row: Row) => row.lifecycle !== 'retired';

export const erasingsOf = (def: unknown) =>
  rows(def, 'erasings') as unknown as readonly Erasing[];
export const declaresErasings = (def: unknown): boolean =>
  erasingsOf(def).length > 0;

/** The kinds of field that hold words, a place or a day somebody typed. Money,
 * quantities and numbers are never erased. */
const WORDS: Readonly<Record<string, true>> = {
  textFieldType: true,
  enumFieldType: true,
  addressFieldType: true,
  dateFieldType: true,
  dateTimeFieldType: true,
  timeFieldType: true,
};
const DATES: Readonly<Record<string, true>> = {
  dateFieldType: true,
  dateTimeFieldType: true,
};
/** A stage is kept as a field too, and is none that a person fills in. */
const isWord = (field: Row) =>
  Object.hasOwn(WORDS, kindOf(field)) &&
  !String(field.fieldId).includes(':derived_state_field.');
const kindOf = (field: Row) =>
  String((field.fieldType as Row | undefined)?.kind);

/**
 * The parts of a design that only keep, show, find, print or send a field, or
 * copy it into another one. Every other part that names a field reads it to
 * decide or to work something out, also one that is made after today: a new key
 * is a reader until it stands here.
 */
const ONLY_SHOWS: ReadonlySet<string> = new Set(
  `assertions calculatedDisplayFields canonicalizationProfileVersion capabilityRequirements catalogPricing
  changeHistories companyLook connectorBindings createOnlyFields customerLinks dateTimeFields documentCategories
  documentEmails documentFields documentTemplatePointers documentTemplateRevisions entities erasings fields
  fileImports firstPages hashAlgorithm impactAnalyses kind languageVersion lineFills logicalFields mapPlacements
  modules normalizationProfileVersion outsidePages outsideViews ownPages package permissions queries recordCodes
  relations resolvedValues roleReads schemaVersion staffRoles storageMappings surfaces`
    .trim()
    .split(/\s+/u),
);
/** What asks a field before a step may be taken. Where the rule names only
 * stages no step leads out of, nothing asks any more. */
const GATES: Readonly<Record<string, string>> = {
  formulaRules: 'a check on the record',
  logicBlocks: 'a rule of the company',
  operations: 'what an action needs first',
  stateMachines: 'what a step needs first',
  workflows: 'a workflow',
};
const READERS: Readonly<Record<string, string>> = {
  billingPlans: 'a price',
  documentGenerations: 'what a button makes or bills',
  documentTaxes: 'a tax',
  dueRules: 'what is due again',
  openItemPostings: 'a booking in the books',
  openItems: 'what is still to pay',
  postingRules: 'a booking in the books',
  recordFollowers: 'a date that follows',
  stepDeadlines: 'by when a stage must be done',
};

/** Where a node names this field, but for what is only carried from one field to
 * another: that copy is a field of its own, and is not followed. */
function names(node: unknown, fieldId: string): boolean {
  if (typeof node === 'string') return node === fieldId;
  if (Array.isArray(node)) return node.some((one) => names(one, fieldId));
  if (typeof node !== 'object' || node === null) return false;
  const row = node as Row;
  const copied = typeof row.from === 'string' && typeof row.to === 'string';
  return Object.entries(row).some(
    ([key, one]) =>
      !(copied && (key === 'from' || key === 'to')) &&
      key !== 'words' &&
      names(one, fieldId),
  );
}

/** What of this design reads the field to decide something, in words; null:
 * nothing. `settled`: the rule names only stages that no step leads out of. */
export function erasingReaderOf(
  def: unknown,
  fieldId: string,
  settled: boolean,
): string | null {
  const field = rows(def, 'fields').find((one) => one.fieldId === fieldId);
  if (field?.numbering !== undefined || field?.businessKey !== undefined)
    return 'the number of the record';
  for (const [key, part] of Object.entries((def ?? {}) as Row)) {
    if (ONLY_SHOWS.has(key)) continue;
    // An action asks a field first, or works with it: stock, a booking, a price.
    if (key === 'operations') {
      for (const operation of rows(def, key))
        for (const [what, one] of Object.entries(operation)) {
          const gate = what === 'precondition' || what === 'changeApproval';
          if (!(settled && gate) && names(one, fieldId))
            return gate ? GATES.operations! : 'what an action works with';
        }
      continue;
    }
    if (!(settled && Object.hasOwn(GATES, key)) && names(part, fieldId))
      return GATES[key] ?? READERS[key] ?? 'another part of the design';
  }
  return null;
}

interface Stages {
  readonly stateField: string;
  readonly states: readonly { readonly id: string; readonly label: string }[];
  /** No step leads out of these. */
  readonly last: ReadonlySet<string>;
}
export function erasingStagesOf(def: unknown, entityId: string): Stages | null {
  const machine = rows(def, 'stateMachines').find(
    (one) => active(one) && ref(one.entity) === entityId,
  );
  if (!machine) return null;
  const states = rows(machine, 'states').map((one) => ({
    id: String(one.stateId),
    label: String(one.label),
  }));
  const left = new Set(
    rows(machine, 'transitions')
      .filter(active)
      .map((one) => ref(one.fromState)),
  );
  return {
    stateField: String(machine.machineId).replace(':', ':derived_state_field.'),
    states,
    last: new Set(states.map(({ id }) => id).filter((id) => !left.has(id))),
  };
}

/** The types whose records are lines of this one, the nearest first. */
export function erasingLinesOf(def: unknown, entityId: string) {
  const found: {
    readonly entityId: string;
    readonly relationId: string;
    readonly of: string;
  }[] = [];
  const seen = new Set([entityId]);
  for (let at = [entityId]; at.length;) {
    const next: string[] = [];
    for (const relation of rows(def, 'relations')) {
      const line = ref(relation.sourceEntity);
      const of = ref(relation.targetEntity);
      if (
        !active(relation) ||
        relation.ownership !== 'parentScopedChild' ||
        !at.includes(of) ||
        seen.has(line)
      )
        continue;
      seen.add(line);
      next.push(line);
      found.push({
        entityId: line,
        relationId: String(relation.relationId),
        of,
      });
    }
    at = next;
  }
  return found;
}

export interface ErasingChoice {
  readonly value: string;
  readonly label: string;
  readonly part: ErasingPart;
}
const labelOf = (def: unknown, entityId: string) =>
  String(
    rows(def, 'entities').find((one) => one.entityId === entityId)?.label ??
      entityId,
  );
/** A word somebody can type over: no number of another record. */
const wordField = (def: unknown, entityId: string) => {
  const numbers = recordNumberFieldIds(def as never);
  return (field: Row) =>
    active(field) &&
    ref(field.entity) === entityId &&
    isWord(field) &&
    !numbers.has(String(field.fieldId));
};

/** What a rule of this type can name. What a price or a booking reads is not
 * offered; what a gate reads is, and asks for last stages. */
export function erasingChoices(
  def: unknown,
  entityId: string,
): readonly ErasingChoice[] {
  const choice = (part: ErasingPart, label: string): ErasingChoice => ({
    value: erasingPartKey(part),
    label,
    part,
  });
  const free = (field: Row) =>
    erasingReaderOf(def, String(field.fieldId), true) === null;
  return [
    ...rows(def, 'fields')
      .filter(wordField(def, entityId))
      .filter(free)
      .map((field) =>
        choice(
          { kind: 'field', fieldId: String(field.fieldId) },
          String(field.label),
        ),
      ),
    ...erasingLinesOf(def, entityId).flatMap((line) =>
      rows(def, 'fields')
        .filter(wordField(def, line.entityId))
        .filter(free)
        .map((field) =>
          choice(
            {
              kind: 'line',
              relationId: line.relationId,
              fieldId: String(field.fieldId),
            },
            `${labelOf(def, line.entityId)}: ${String(field.label)}`,
          ),
        ),
    ),
    ...rows(def, 'documentFields')
      .filter(
        (field) =>
          active(field) &&
          field.entityId === entityId &&
          field.type === 'files',
      )
      .map((field) =>
        choice(
          { kind: 'files', fieldId: String(field.fieldId) },
          `${String(field.label)} (files)`,
        ),
      ),
    choice({ kind: 'notes' }, 'The notes on time'),
    choice({ kind: 'workLog' }, 'The work log'),
  ];
}
/** The dates the days can count from. */
export const erasingDates = (def: unknown, entityId: string) =>
  rows(def, 'fields')
    .filter(
      (field) =>
        active(field) &&
        ref(field.entity) === entityId &&
        Object.hasOwn(DATES, kindOf(field)),
    )
    .map((field) => ({
      id: String(field.fieldId),
      label: String(field.label),
    }));

/** A type a rule can be made for: one with a list of its own, and no line. */
export const erasingTypes = (def: unknown) => {
  const lines = new Set(
    rows(def, 'relations')
      .filter((one) => active(one) && one.ownership === 'parentScopedChild')
      .map((one) => ref(one.sourceEntity)),
  );
  return rows(def, 'entities')
    .filter((one) => active(one) && !lines.has(String(one.entityId)))
    .filter((one) => readOf(def, String(one.entityId)) !== null)
    .map((one) => ({ id: String(one.entityId), label: String(one.label) }));
};

const settledRule = (rule: Erasing, stages: Stages | null) =>
  stages !== null &&
  rule.stages?.kind === 'named' &&
  rule.stages.stateIds.every((id) => stages.last.has(id));

/** The one check of the block; Customize apply and the compiler call it. What a
 * later block reads is not asked here: that stops the rule, never the design
 * (`erasingNoteOf`, `readBy`). `asked`: the rule that is being saved. */
export function erasingProblem(
  def: unknown,
  asked?: string,
): { readonly rule: string; readonly subject: string } | null {
  for (const rule of erasingsOf(def)) {
    const no = (words: string, subject = rule.erasingId) => ({
      subject,
      rule: `“${rule.title}”: ${words}`,
    });
    if (!erasingTypes(def).some(({ id }) => id === rule.entityId))
      return no(
        'choose a record type of its own, not a line of another one.',
        rule.entityId,
      );
    const type = labelOf(def, rule.entityId);
    const stages = erasingStagesOf(def, rule.entityId);
    if (stages && !rule.stages)
      return no(
        `say in which stages of ${type}, or tick “In every stage”. Without that it is not clear what goes.`,
      );
    if (!stages && rule.stages)
      return no(`${type} has no stages, so none can be named.`);
    const known = new Set(stages?.states.map(({ id }) => id));
    if (rule.stages?.kind === 'named') {
      const stray = rule.stages.stateIds.find((id) => !known.has(id));
      if (stray !== undefined)
        return no(`choose from the stages of ${type}.`, stray);
    }
    if (rule.after.kind === 'stage' && !known.has(rule.after.stateId))
      return no(`choose a stage of ${type}.`, rule.after.stateId);
    const from = rule.after.kind === 'date' ? rule.after.fieldId : undefined;
    if (
      from !== undefined &&
      !erasingDates(def, rule.entityId).some(({ id }) => id === from)
    )
      return no(`choose a date on ${type}.`, from);
    // The same choices, whether or not something reads them now.
    const every = new Map(
      possible(def, rule.entityId).map((one) => [erasingPartKey(one), one]),
    );
    for (const part of rule.parts) {
      const fieldId = 'fieldId' in part ? part.fieldId : rule.erasingId;
      if (!every.has(erasingPartKey(part)))
        return no(
          'one of the fields is not there, or holds an amount, a quantity, a number, a stage or a link. Those are never erased.',
          fieldId,
        );
      if (fieldId === from)
        return no(
          'the date the days count from cannot go with them. Choose another date, or leave it.',
          fieldId,
        );
      if (rule.erasingId !== asked || part.kind === 'files') continue;
      const reader =
        'fieldId' in part
          ? erasingReaderOf(def, part.fieldId, settledRule(rule, stages))
          : null;
      if (reader !== null)
        return no(
          `“${fieldLabel(def, part)}” is read by ${reader}, so it cannot go${
            erasingReaderOf(def, fieldId, true) === null
              ? ' in these stages. Name only stages that nothing leads out of'
              : ''
          }.`,
          fieldId,
        );
    }
  }
  return null;
}
const possible = (def: unknown, entityId: string): ErasingPart[] => [
  ...rows(def, 'fields')
    .filter(wordField(def, entityId))
    .map((one) => ({ kind: 'field' as const, fieldId: String(one.fieldId) })),
  ...erasingLinesOf(def, entityId).flatMap(({ entityId: line, relationId }) =>
    rows(def, 'fields')
      .filter(wordField(def, line))
      .map((one) => ({
        kind: 'line' as const,
        relationId,
        fieldId: String(one.fieldId),
      })),
  ),
  ...rows(def, 'documentFields')
    .filter(
      (one) => active(one) && one.entityId === entityId && one.type === 'files',
    )
    .map((one) => ({ kind: 'files' as const, fieldId: String(one.fieldId) })),
  { kind: 'notes' },
  { kind: 'workLog' },
];

const fieldOf = (def: unknown, fieldId: string) =>
  rows(def, 'fields').find((one) => one.fieldId === fieldId) ??
  rows(def, 'documentFields').find((one) => one.fieldId === fieldId);
const fieldLabel = (def: unknown, part: ErasingPart): string =>
  part.kind === 'notes'
    ? 'The notes on time'
    : part.kind === 'workLog'
      ? 'The work log'
      : String(fieldOf(def, part.fieldId)?.label ?? part.fieldId);
export const erasingPartLabel = (
  def: unknown,
  entityId: string,
  part: ErasingPart,
): string => possibleLabel(def, entityId, part) ?? fieldLabel(def, part);
const possibleLabel = (def: unknown, entityId: string, part: ErasingPart) =>
  part.kind === 'line'
    ? `${labelOf(
        def,
        erasingLinesOf(def, entityId).find(
          ({ relationId }) => relationId === part.relationId,
        )?.entityId ?? '',
      )}: ${fieldLabel(def, part)}`
    : undefined;

/** The days count from this, as people say it. */
export const erasingAfterLabel = (def: unknown, rule: Erasing): string => {
  switch (rule.after.kind) {
    case 'made':
      return 'the record was made';
    case 'changed':
      return 'it was last changed';
    case 'stage': {
      const { stateId } = rule.after;
      return `it last came into the stage “${
        erasingStagesOf(def, rule.entityId)?.states.find(
          ({ id }) => id === stateId,
        )?.label ?? stateId
      }”`;
    }
    case 'date':
      return `the day in “${String(fieldOf(def, rule.after.fieldId)?.label ?? rule.after.fieldId)}”`;
  }
};
export const erasingStagesLabel = (def: unknown, rule: Erasing): string => {
  if (!rule.stages) return 'it has no stages';
  if (rule.stages.kind === 'every') return 'in every stage';
  const { stateIds } = rule.stages;
  return (erasingStagesOf(def, rule.entityId)?.states ?? [])
    .filter(({ id }) => stateIds.includes(id))
    .map(({ label }) => label)
    .join(', ');
};

/** What a field is, but for where it stands: it is another one when this moves. */
const digestOf = (value: unknown) =>
  createHash('sha256').update(canonicalize(value)).digest('hex');
const fieldDigest = (def: unknown, fieldId: string): string => {
  const field = Object.entries((fieldOf(def, fieldId) ?? {}) as Row);
  return digestOf([
    Object.fromEntries(field.filter(([key]) => key !== 'orderKey')),
    rows(def, 'logicalFields').find((one) => one.fieldId === fieldId) ?? null,
  ]);
};
function readOf(def: unknown, entityId: string): readonly string[] | null {
  const own = rows(def, 'queries').find(
    (one) =>
      active(one) &&
      one.queryId === `${entityId.replace(':entity.', ':query.')}_list`,
  );
  const permissionId = own && ref(own.permission);
  const permission = rows(def, 'permissions').find(
    (one) => one.permissionId === permissionId,
  );
  return permission ? [String(permissionId), ref(permission.resource)] : null;
}

/** What one release says of its rules (migration `erasing_rules`,
 * `erasing_notes.note`). SQL decides with it; nothing here can widen a yes. */
export function erasingNoteOf(def: unknown) {
  // Of every field such a rule could name, so that one that left the rule is not
  // taken for one that left the design.
  const digests = Object.fromEntries(
    [...new Set(erasingsOf(def).map(({ entityId }) => entityId))].flatMap(
      (entityId) =>
        possible(def, entityId).flatMap((part) =>
          'fieldId' in part
            ? [[part.fieldId, fieldDigest(def, part.fieldId)] as const]
            : [],
        ),
    ),
  );
  return {
    types: Object.fromEntries(
      rows(def, 'entities')
        .filter(active)
        .map((one) => {
          const entityId = String(one.entityId);
          return [
            entityId,
            {
              label: String(one.label),
              read: readOf(def, entityId),
              lines: erasingLinesOf(def, entityId),
            },
          ];
        }),
    ),
    rules: Object.fromEntries(
      erasingsOf(def).map((rule) => {
        const stages = erasingStagesOf(def, rule.entityId);
        const settled = settledRule(rule, stages);
        const readers = rule.parts.flatMap((part) => {
          if (!('fieldId' in part)) return [];
          const reader =
            part.kind === 'files'
              ? null
              : erasingReaderOf(def, part.fieldId, settled);
          return reader === null
            ? []
            : [`“${fieldLabel(def, part)}” is read by ${reader}`];
        });
        const after = rule.after;
        return [
          rule.erasingId,
          {
            entityId: rule.entityId,
            type: labelOf(def, rule.entityId),
            title: rule.title,
            parts: Object.fromEntries(
              rule.parts.map((part) => [
                erasingPartKey(part),
                {
                  kind: part.kind,
                  label: erasingPartLabel(def, rule.entityId, part),
                  ...('fieldId' in part && {
                    fieldId: part.fieldId,
                    digest: digests[part.fieldId],
                  }),
                  ...(part.kind === 'files' &&
                    part.noProof && { noProof: true }),
                },
              ]),
            ),
            after: { ...after, label: erasingAfterLabel(def, rule) },
            days: rule.days,
            ...(rule.atLeast !== undefined && { atLeast: rule.atLeast }),
            ...(stages && { stateField: stages.stateField }),
            ...(rule.stages && {
              stages:
                rule.stages.kind === 'every' ? 'every' : rule.stages.stateIds,
              stagesSaid: erasingStagesLabel(def, rule),
            }),
            lines: erasingLinesOf(def, rule.entityId),
            // The days count from another thing when this moves.
            dueDigest: digestOf([
              after,
              after.kind === 'date' ? fieldDigest(def, after.fieldId) : null,
              after.kind === 'stage'
                ? (stages?.states.find(({ id }) => id === after.stateId) ??
                  null)
                : null,
            ]),
            ...(readers.length && { readBy: readers.join('; ') }),
          },
        ];
      }),
    ),
    digests,
  };
}
export type ErasingNote = ReturnType<typeof erasingNoteOf>;

/** A field a design has, that could hold words: what a rollback leaves behind. */
export interface ErasingField {
  readonly entityId: string;
  readonly fieldId: string;
  readonly type: string;
  readonly label: string;
  readonly kind: 'field' | 'files';
}
export function erasingFieldsOf(def: unknown): readonly ErasingField[] {
  const types = new Map(
    rows(def, 'entities')
      .filter(active)
      .map((one) => [String(one.entityId), String(one.label)] as const),
  );
  return [
    ...rows(def, 'fields')
      .filter((one) => active(one) && isWord(one))
      .map((one) => ({ one, entityId: ref(one.entity), kind: 'field' })),
    ...rows(def, 'documentFields')
      .filter((one) => active(one) && one.type === 'files')
      .map((one) => ({ one, entityId: String(one.entityId), kind: 'files' })),
  ].flatMap(({ one, entityId, kind }) =>
    types.has(entityId)
      ? [
          {
            entityId,
            fieldId: String(one.fieldId),
            type: types.get(entityId)!,
            label: String(one.label),
            kind: kind as ErasingField['kind'],
          },
        ]
      : [],
  );
}
