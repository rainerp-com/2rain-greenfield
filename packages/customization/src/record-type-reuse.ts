import { canonicalize } from '@north-star/canonical-model';
import { slug } from '../../canonical-model/src/record-field.js';
import {
  MAX_CUSTOMIZATION_CHANGE_PATCHES,
  preparePatchForRecording,
  type CustomField,
  type CustomizationPatch,
  type SingleCustomizationPatch,
} from './patch.js';
import type {
  RecordTypeReuse,
  ReportedPart,
  ReusePart,
  ReusePartChoice,
  ReuseReport,
} from './record-type-reuse-schema.js';

/**
 * SHARED-RECORD-TYPE-1: "use an existing record type".
 *
 * Two business setups (a starter, an import, an AI-drafted set or a set
 * typed by hand) that each bring a record type with the same meaning share
 * one. The owner chooses per colliding type: use the existing type, or keep
 * both under different names. Nothing is merged without that choice.
 *
 * Resolution runs in phases so a part is only ever compared after every
 * type choice is known (review H2): (1) every incoming type's choice gives
 * the type-level identity map; (2) fields and line tables of every type are
 * compared and mapped; (3) links, whose targets are rewritten through the
 * maps of phase 1 and 2; (4) rules and every other member that names the
 * type, rewritten through the full map. Identities are mapped exactly, one
 * by one (entity, fields, links, line tables by position: a type's first
 * line table is always `<type>_lines`, review H1); only structural
 * identities the plan cannot list follow the type's local.
 *
 * Same kind and settings map; missing fields, links and line tables are
 * added as ordinary additive members; anything incompatible is named and
 * needs the owner's choice (map to another, add as new, leave out). A rule
 * that would change the existing type's lifecycle, approval, posting, stock
 * or layout is an explicit question naming the change: nothing is applied
 * by default (owner ruling 2). A member the comparison does not understand
 * is refused by name unless the chain already holds the identical member
 * (owner ruling 4). Every incoming part is in the report, and the report is
 * recorded with the resolved change (owner ruling 3).
 *
 * Pure: the existing types are read from the chain's own recorded members.
 */

type Member = SingleCustomizationPatch;
type Json = Record<string, unknown>;
type RecordMember = Extract<Member, { kind: 'addRecordType' }>;
type LinkMember = Extract<Member, { kind: 'addLink' }>;
type TableMember = Extract<Member, { kind: 'addLineTable' }>;

export type ReusePartKind = ReusePart['part'];
export type ReuseOutcome = ReportedPart['outcome'];

/** One part of an incoming type the owner must decide. */
export interface ReuseQuestion {
  readonly incoming: string;
  readonly part: ReusePartKind | 'recordType';
  readonly name: string;
  readonly reasons: readonly string[];
}

export type ReuseResolution =
  | {
      readonly status: 'resolved';
      readonly change: CustomizationPatch;
      readonly report: readonly ReuseReport[];
    }
  | {
      readonly status: 'refused';
      readonly code: 'CUSTOMIZE_REUSE_CHOICE_NEEDED';
      readonly message: string;
      readonly questions: readonly ReuseQuestion[];
    };

/** A proposal per colliding incoming type: what "use existing" would do. */
export interface ReuseProposal {
  readonly incoming: string;
  readonly entity: string;
  readonly label: string;
  /** What maps or is added, then the questions the owner must answer. */
  readonly parts: readonly (ReportedPart | ReuseQuestion)[];
  /** The existing type's fields and links a part can be mapped onto. */
  readonly targets: {
    readonly fields: readonly { readonly id: string; readonly label: string }[];
    readonly links: readonly { readonly id: string; readonly label: string }[];
  };
  /** The choice that resolves without questions, when there are none. */
  readonly reuse?: RecordTypeReuse;
}

const flatten = (change: CustomizationPatch): Member[] =>
  change.kind === 'changeSet' ? [...change.patches] : [change];

const local = (label: string) => `custom_${slug(label)}`;
const entityOf = (ns: string, label: string) => `${ns}:entity.${local(label)}`;
const localOfId = (id: string) =>
  (id.split(':')[1] ?? '').split('.').slice(1).join('.');
const str = (m: unknown, key: string): string | undefined => {
  const v = m && typeof m === 'object' ? (m as Json)[key] : undefined;
  return typeof v === 'string' ? v.trim() : undefined;
};
const ID = /^([a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+):([a-z][a-z0-9]*)\.(.+)$/u;

/**
 * The kinds the comparison understands as a rule of a record type: compared
 * whole (recorded-only pins removed) with the existing type's rule of the
 * same name. Every other member that names the type is refused by name
 * unless the chain holds the identical member.
 */
const UNDERSTOOD_RULES = new Set([
  'declareLifecycle',
  'extendLifecycle',
  'requireApproval',
  'addLinkedStep',
  'declareOpenItem',
  'declareOpenItemPosting',
  'declareDocumentTax',
  'declareDocumentMatch',
]);
/** Rules that bind to the type's lifecycle states and actions by label. */
const LIFECYCLE_DEPENDENTS = new Set([
  'extendLifecycle',
  'requireApproval',
  'addLinkedStep',
]);
/** Keys that name the record type a member is about. */
const SUBJECT_KEYS = [
  'entity',
  'recordType',
  'recordTypeId',
  'entityId',
  'source',
  'surface',
  'surfaceId',
  'enumField',
] as const;

/** The discriminator a rule is told apart by within its kind. */
const discriminator = (m: Member): string | undefined =>
  // STEPS-1: an action does several steps; each is told apart by what it does.
  (m.kind === 'addLinkedStep' && str(m, 'operation')
    ? [str(m, 'action'), str(m, 'link'), str(m, 'operation')].join(' ')
    : undefined) ??
  str(m, 'label') ??
  str(m, 'action') ??
  ((m as Json).changes === true ? 'changes' : undefined);

/** What a rule would do to an existing record type, in words. */
function ruleChange(m: Member): string {
  const r = m as Json;
  const what = str(m, 'action') ?? 'changes';
  switch (m.kind) {
    case 'requireApproval':
      return r.required === false
        ? `takes the approval on "${what}" off`
        : `puts an approval on "${what}"`;
    case 'addLinkedStep':
      if (r.opens) return `makes "${what}" open another record`;
      return r.remove === true
        ? `takes the linked step on "${what}" off`
        : `adds a linked step on "${what}"`;
    case 'extendLifecycle':
      return 'adds lifecycle states or actions';
    case 'declareLifecycle':
      return 'gives it a lifecycle';
    case 'declareOpenItem':
      return 'makes it an open item';
    case 'declareOpenItemPosting':
      return 'makes it post to the books';
    case 'declareDocumentTax':
      return 'adds tax to it';
    case 'declareDocumentMatch':
      return 'adds document matching to it';
    default:
      return `changes it (${m.kind})`;
  }
}

interface FieldPart {
  readonly id: string;
  readonly label: string;
  /** Absent when another kind of member built it (`builtBy`). */
  field?: CustomField;
  readonly builtBy?: string;
  /** The incoming member that carries it (addField), when one does. */
  readonly member?: Member;
  readonly index: number;
}
interface TablePart {
  readonly label: string;
  /** The line table's record type, by position (first: `<type>_lines`). */
  readonly entity: string;
  /** Null for the catalog-priced lines addRecordType makes. */
  member: TableMember | null;
  readonly origin?: Member;
}
interface RulePart {
  readonly name: string;
  readonly key: string;
  readonly member: Member;
}
interface TypeParts {
  readonly entity: string;
  readonly local: string;
  readonly label: string;
  readonly record: RecordMember;
  readonly ownership: string;
  readonly pricedLines: string;
  readonly fields: FieldPart[];
  readonly links: { readonly relation: string; readonly member: LinkMember }[];
  readonly tables: TablePart[];
  readonly rules: RulePart[];
  /** Members folded into a part (addChoice on its own field). */
  readonly folded: Member[];
}

/** The longest known type local an identity belongs to. */
type Owner = (s: string) => string | undefined;
function ownerFinder(ns: string, locals: Iterable<string>): Owner {
  const known = [...new Set(locals)].sort((a, b) => b.length - a.length);
  return (s) => {
    const match = ID.exec(s);
    if (!match || match[1] !== ns) return undefined;
    const rest = match[3]!;
    return known.find((l) => rest === l || rest.startsWith(`${l}_`));
  };
}

function subjects(m: Member): string[] {
  const out: string[] = [];
  for (const key of SUBJECT_KEYS) {
    const v = (m as Json)[key];
    if (typeof v === 'string') out.push(v);
  }
  const target = (m as Json).target;
  if (target && typeof target === 'object') {
    const id = (target as Json).recordTypeId;
    if (typeof id === 'string') out.push(id);
  }
  return out;
}

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (value && typeof value === 'object')
    for (const v of Object.values(value)) strings(v, out);
  return out;
}

/** Deep-map every string of a member. */
function mapStrings(value: unknown, fn: (s: string) => string): unknown {
  if (typeof value === 'string') return fn(value);
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)]),
    );
  return value;
}

/**
 * Whether a member that is not one of a type's own structural members is
 * about that type: a subject key (entity, recordType, surface, ...) names
 * the type or one of its line tables; a member with no subject key is about
 * the type when any identity in it is.
 */
function about(m: Member, typeLocal: string, owner: Owner): boolean {
  const named = subjects(m);
  const pool = named.length ? named : strings(m);
  return pool.some((s) => owner(s) === typeLocal);
}

/**
 * The parts of one record type as `members` (in order) build them: its
 * fields (also those other kinds build), links, line tables by position,
 * rules and every other member about it.
 */
function partsOf(
  ns: string,
  record: RecordMember,
  members: readonly Member[],
  owner: Owner,
): TypeParts {
  const entity = entityOf(ns, record.label);
  const typeLocal = local(record.label);
  const fieldId = (label: string) => `${ns}:field.${typeLocal}_${slug(label)}`;
  const parts: TypeParts = {
    entity,
    local: typeLocal,
    label: record.label.trim(),
    record,
    ownership: record.companyOwnership ?? 'tenantShared',
    pricedLines: canonicalize(record.pricedLines ?? null),
    fields: record.fields.map((field, index) => ({
      id: fieldId(field.label),
      label: field.label.trim(),
      // The first field names the record: always required (addRecordType).
      field: index === 0 ? { ...field, required: true } : { ...field },
      index,
    })),
    links: [],
    tables: record.pricedLines
      ? [
          {
            label: record.pricedLines.label,
            entity: `${entity}_lines`,
            member: null,
          },
        ]
      : [],
    rules: [],
    folded: [],
  };
  const tableOf = (id: string) => parts.tables.find((t) => t.entity === id);
  const seen = new Map<string, number>();
  for (const m of members) {
    if (m === record) continue;
    const subject = str(m, 'entity');
    if (m.kind === 'addField' && subject === entity) {
      parts.fields.push({
        id: fieldId(m.field.label),
        label: m.field.label.trim(),
        field: { ...m.field },
        member: m,
        index: parts.fields.length,
      });
      continue;
    }
    if (m.kind === 'addField' && subject && tableOf(subject)?.member) {
      // A later line field folds into the table compared (current form).
      const table = tableOf(subject)!;
      table.member = {
        ...table.member!,
        fields: [...table.member!.fields, m.field],
      } as TableMember;
      parts.folded.push(m);
      continue;
    }
    if (m.kind === 'addLink' && subject === entity) {
      parts.links.push({
        relation: `${ns}:relation.${typeLocal}_${slug(m.label)}`,
        member: m,
      });
      continue;
    }
    if (m.kind === 'addLineTable' && subject === entity) {
      parts.tables.push({
        label: m.label.trim(),
        entity: `${entity}_${m.key ?? (parts.tables.length ? slug(m.label) : 'lines')}`,
        member: m,
        origin: m,
      });
      continue;
    }
    if (m.kind === 'addChoice') {
      // A later choice on an own field is part of that field (current form).
      const field = parts.fields.find((f) => f.id === m.enumField);
      if (field?.field) {
        field.field = {
          ...field.field,
          options: [...(field.field.options ?? []), m.option],
        } as CustomField;
        parts.folded.push(m);
        continue;
      }
    }
    if (m.kind === 'addRecordType' || !about(m, typeLocal, owner)) continue;
    // A field another kind builds (date and time, address, document,
    // derived value) is a field of the type for comparison.
    const value = (m as Json).value as Json | undefined;
    const builtId = str(m, 'fieldId') ?? str(value, 'fieldId');
    const builtLabel = str(m, 'label') ?? str(value, 'label');
    if (builtId && builtLabel && owner(builtId) === typeLocal)
      parts.fields.push({
        id: builtId,
        label: builtLabel,
        builtBy: m.kind,
        member: m,
        index: parts.fields.length,
      });
    const disc = discriminator(m);
    const key = disc === undefined ? m.kind : `${m.kind} "${disc}"`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    parts.rules.push({ key, name: key, member: m });
  }
  // A keyless kind that occurs more than once is named by its position.
  for (const [key, n] of seen)
    if (n > 1) {
      let i = 0;
      for (const [index, rule] of parts.rules.entries())
        if (rule.key === key)
          parts.rules[index] = {
            ...rule,
            name:
              discriminator(rule.member) === undefined
                ? `${key} #${String(++i)}`
                : rule.name,
          };
    }
  return parts;
}

const norm = (field: CustomField) => ({
  type: field.type,
  unit: field.unit?.trim() ?? null,
  currency: canonicalize(field.currency ?? null),
  scale: field.scale ?? null,
  choices: canonicalize(field.options?.map((o) => o.trim()) ?? null),
  required: field.required === true,
  unique: field.unique ?? null,
});

/** The named settings in which two fields differ (empty: compatible). */
export function fieldDifferences(
  incoming: CustomField,
  existing: CustomField,
): string[] {
  const a = norm(incoming);
  const b = norm(existing);
  const named: [keyof typeof a, string][] = [
    ['type', 'kind'],
    ['unit', 'unit'],
    ['currency', 'currency'],
    ['scale', 'scale'],
    ['choices', 'choices'],
    ['required', 'required'],
    ['unique', 'unique'],
  ];
  return named.filter(([key]) => a[key] !== b[key]).map(([, name]) => name);
}

const describe = (field: CustomField | undefined, builtBy?: string) =>
  !field
    ? `built by ${String(builtBy)}`
    : [
        field.type,
        field.unit && `in ${field.unit}`,
        field.currency &&
          (field.currency.kind === 'stored'
            ? `currency from ${field.currency.fieldLabel ?? field.currency.fieldId ?? '?'}`
            : `currency ${canonicalize(field.currency)}`),
        field.scale !== undefined && `scale ${String(field.scale)}`,
        field.options && `choices ${field.options.join('/')}`,
        field.required && 'required',
        field.unique && 'unique',
      ]
        .filter(Boolean)
        .join(', ');

const differ = (reasons: readonly string[]) =>
  `${reasons.join(', ')} ${reasons.length === 1 ? 'differs' : 'differ'}`;

class Refusal extends Error {
  constructor(readonly questions: readonly ReuseQuestion[]) {
    super(
      questions
        .map(
          (q) =>
            `${q.incoming}: ${q.part === 'recordType' ? '' : `${q.part === 'lineTable' ? 'lines' : q.part} `}${q.name} (${q.reasons.join('; ')})`,
        )
        .join(' | '),
    );
  }
}

/** A rule as recorded, for comparison: recorded-only pins removed. */
function comparable(member: Member): string {
  const prepared = preparePatchForRecording(member) as Json;
  return canonicalize(
    Object.fromEntries(Object.entries(prepared).filter(([k]) => k !== 'shape')),
  );
}

interface Plan {
  readonly record: RecordMember;
  readonly mine: TypeParts;
  readonly choice: RecordTypeReuse;
  readonly target?: TypeParts;
  readonly toEntity: string;
  readonly toLabel: string;
  readonly parts: ReportedPart[];
  /** Incoming member -> what it is emitted as ([] when it is dropped). */
  readonly replaced: Map<Member, Member[]>;
  /** Members emitted at the incoming record's position. */
  readonly atRecord: Member[];
  /** Incoming field ID -> what it became (fields left out absent). */
  readonly fieldTo: Map<string, { id: string; label: string } | null>;
  lifecycleLeftOut: boolean;
}

interface Context {
  readonly ns: string;
  readonly members: readonly Member[];
  readonly existing: ReadonlyMap<string, TypeParts>;
  readonly ids: Map<string, string>;
  readonly locals: Map<string, string | null>;
  readonly forbidden: Map<string, string>;
  readonly owner: Owner;
  readonly questions: ReuseQuestion[];
  /** BATCH-247A (review F2): who made the draft's choices, for the report. */
  readonly chosenBy?: ReuseChooser;
}

/**
 * BATCH-247A (review F2): who sent the sharing choices: the person drafting
 * (Customize, an import) or the AI assistant on their behalf. The report
 * says so; the approver decides either way.
 */
export type ReuseChooser = 'person' | 'assistant';

const CHOSEN_BY: Readonly<Record<ReuseChooser, string>> = {
  person: 'chosen in this draft by the person who drafted it',
  assistant: 'chosen in this draft by the AI assistant',
};

/**
 * Resolve a change set's `reuse` choices into an ordinary change carrying
 * its report. Refused, naming every part that still needs the owner's
 * choice, when one is missing or a choice is incompatible.
 */
export function resolveRecordTypeReuse(input: {
  readonly namespace: string;
  readonly chain: readonly CustomizationPatch[];
  readonly change: CustomizationPatch;
  readonly chosenBy?: ReuseChooser;
}): ReuseResolution {
  try {
    return resolve(input);
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return Object.freeze({
      status: 'refused',
      code: 'CUSTOMIZE_REUSE_CHOICE_NEEDED',
      message: `Choose how to use the existing record type: ${error.message}`,
      questions: error.questions,
    });
  }
}

/** The record types the chain built in Customize, by entity ID. */
function existingTypes(
  ns: string,
  chain: readonly CustomizationPatch[],
  owner: Owner,
): Map<string, TypeParts> {
  const members = chain.flatMap(flatten);
  const types = new Map<string, TypeParts>();
  for (const [index, m] of members.entries())
    if (m.kind === 'addRecordType')
      types.set(
        entityOf(ns, m.label),
        partsOf(ns, m, members.slice(index + 1), owner),
      );
  return types;
}

function plan(input: {
  readonly namespace: string;
  readonly chain: readonly CustomizationPatch[];
  readonly change: CustomizationPatch;
  /** Proposal: a colliding type with no choice is planned as "use existing". */
  readonly propose?: boolean;
  readonly chosenBy?: ReuseChooser;
}): { readonly plans: Plan[]; readonly context: Context } {
  const { namespace: ns, chain, change } = input;
  const members = flatten(change);
  const choices = change.kind === 'changeSet' ? (change.reuse ?? []) : [];
  const incomingTypes = members.filter(
    (m): m is RecordMember => m.kind === 'addRecordType',
  );
  const chainRecords = chain
    .flatMap(flatten)
    .filter((m): m is RecordMember => m.kind === 'addRecordType');
  const keptLabels = choices.flatMap((c) =>
    c.use.kind === 'keepBoth' ? [c.use.label] : [],
  );
  const owner = ownerFinder(ns, [
    ...chainRecords.map((r) => local(r.label)),
    ...incomingTypes.map((r) => local(r.label)),
    ...keptLabels.map(local),
  ]);
  const existing = existingTypes(ns, chain, owner);
  const context: Context = {
    ns,
    members,
    existing,
    ids: new Map(),
    locals: new Map(),
    forbidden: new Map(),
    owner,
    questions: [],
    ...(input.chosenBy && { chosenBy: input.chosenBy }),
  };
  const { questions } = context;
  const ask = (q: ReuseQuestion) => questions.push(q);

  // Phase 0: every choice names one incoming type, once (review M5).
  for (const [index, choice] of choices.entries()) {
    if (!incomingTypes.some((t) => slug(t.label) === slug(choice.incoming)))
      ask({
        incoming: choice.incoming,
        part: 'recordType',
        name: choice.incoming,
        reasons: ['this change set adds no record type with that label'],
      });
    if (
      choices.findIndex((c) => slug(c.incoming) === slug(choice.incoming)) !==
      index
    )
      ask({
        incoming: choice.incoming,
        part: 'recordType',
        name: choice.incoming,
        reasons: ['chosen twice: give one choice per record type'],
      });
  }

  // Phase 1: the type-level identity map, for every choice first (H2).
  const plans: Plan[] = [];
  for (const record of incomingTypes) {
    const given = choices.find((c) => slug(c.incoming) === slug(record.label));
    const collides = existing.has(entityOf(ns, record.label));
    const choice: RecordTypeReuse | undefined =
      given ??
      (input.propose && collides
        ? {
            incoming: record.label.trim(),
            use: { kind: 'existing', entity: entityOf(ns, record.label) },
          }
        : undefined);
    if (!choice) {
      if (collides)
        ask({
          incoming: record.label,
          part: 'recordType',
          name: record.label,
          reasons: [
            'a record type with this name exists: use the existing one or keep both under a different name',
          ],
        });
      continue;
    }
    const mine = partsOf(ns, record, members, owner);
    if (choice.use.kind === 'keepBoth') {
      const keptAs = choice.use.label;
      const to = entityOf(ns, keptAs);
      if (
        existing.has(to) ||
        incomingTypes.some(
          (t) => t !== record && slug(t.label) === slug(keptAs),
        ) ||
        keptLabels.filter((l) => slug(l) === slug(keptAs)).length > 1
      ) {
        ask({
          incoming: record.label,
          part: 'recordType',
          name: record.label,
          reasons: [`"${keptAs}" is taken too: choose another name`],
        });
        continue;
      }
      plans.push(newPlan(record, mine, choice, undefined, to, keptAs));
      context.ids.set(mine.entity, to);
      context.locals.set(mine.local, local(keptAs));
      continue;
    }
    const target = existing.get(choice.use.entity);
    if (!target) {
      ask({
        incoming: record.label,
        part: 'recordType',
        name: record.label,
        reasons: [
          `${choice.use.entity} is not a record type built in Customize; only those can be used yet`,
        ],
      });
      continue;
    }
    if (mine.ownership !== target.ownership)
      ask({
        incoming: record.label,
        part: 'recordType',
        name: record.label,
        reasons: [
          `company ownership differs (${mine.ownership} here, ${target.ownership} on ${target.label}): keep both under a different name`,
        ],
      });
    plans.push(
      newPlan(record, mine, choice, target, target.entity, target.label),
    );
    context.ids.set(mine.entity, target.entity);
    context.locals.set(mine.local, target.local);
  }

  // Phase 2: fields and line tables of every type, then (3) links, then
  // (4) rules: each compared only after the earlier maps are complete.
  for (const p of plans) {
    checkPartChoices(p, ask);
    if (p.target) {
      planFields(context, p);
      planTables(context, p);
    } else keepBothParts(context, p);
  }
  for (const p of plans) if (p.target) planLinks(context, p);
  for (const p of plans) if (p.target) planRules(context, p);
  return { plans, context };
}

/** The report in the owner's reading order: fields, links, lines, rules. */
function ordered(p: Plan): ReportedPart[] {
  const order: Record<ReportedPart['part'], string[]> = {
    field: p.mine.fields.map((f) => f.label),
    link: p.mine.links.map((l) => l.member.label.trim()),
    lineTable: p.mine.tables.map((t) => t.label),
    rule: [...p.mine.rules.map((r) => r.name), 'catalog prices'],
  };
  const kinds = ['field', 'link', 'lineTable', 'rule'];
  const rank = (x: { part: string; name: string }) =>
    kinds.indexOf(x.part) * 1000 +
    (order[x.part as ReportedPart['part']] ?? []).indexOf(x.name);
  return [...p.parts].sort((a, b) => rank(a) - rank(b));
}

function newPlan(
  record: RecordMember,
  mine: TypeParts,
  choice: RecordTypeReuse,
  target: TypeParts | undefined,
  toEntity: string,
  toLabel: string,
): Plan {
  return {
    record,
    mine,
    choice,
    ...(target && { target }),
    toEntity,
    toLabel: toLabel.trim(),
    parts: [],
    replaced: new Map(),
    atRecord: [],
    fieldTo: new Map(),
    lifecycleLeftOut: false,
  };
}

function choiceFor(
  p: Plan,
  part: ReusePartKind,
  name: string,
): ReusePartChoice | undefined {
  if (p.choice.use.kind !== 'existing') return undefined;
  return p.choice.use.parts?.find(
    (c) => c.part === part && slug(c.name) === slug(name),
  )?.choice;
}

/** Every part choice names one incoming part, once (review M5). */
function checkPartChoices(p: Plan, ask: (q: ReuseQuestion) => void): void {
  if (p.choice.use.kind !== 'existing') return;
  const names: Record<ReusePartKind, string[]> = {
    field: p.mine.fields.map((f) => f.label),
    link: p.mine.links.map((l) => l.member.label),
    lineTable: p.mine.tables.map((t) => t.label),
    rule: [
      ...p.mine.rules.map((r) => r.name),
      ...(p.mine.pricedLines === 'null' ? [] : ['catalog prices']),
    ],
  };
  const given = p.choice.use.parts ?? [];
  for (const [index, c] of given.entries()) {
    if (!names[c.part].some((n) => slug(n) === slug(c.name)))
      ask({
        incoming: p.mine.label,
        part: c.part,
        name: c.name,
        reasons: [
          `this incoming ${p.mine.label} has no ${c.part === 'lineTable' ? 'line table' : c.part} with that name: check the spelling`,
        ],
      });
    if (
      given.findIndex(
        (o) => o.part === c.part && slug(o.name) === slug(c.name),
      ) !== index
    )
      ask({
        incoming: p.mine.label,
        part: c.part,
        name: c.name,
        reasons: ['chosen twice: give one choice per part'],
      });
  }
}

/** Keep both: the incoming type under a fresh label; every own identity mapped exactly (review M6). */
function keepBothParts(ctx: Context, p: Plan): void {
  const { ns } = ctx;
  const to = localOfId(p.toEntity);
  const from = p.mine.local;
  p.replaced.set(p.record, [{ ...p.record, label: p.toLabel }]);
  for (const f of p.mine.fields)
    if (f.field) ctx.ids.set(f.id, `${ns}:field.${to}_${slug(f.label)}`);
  for (const l of p.mine.links)
    ctx.ids.set(l.relation, `${ns}:relation.${to}_${slug(l.member.label)}`);
  for (const t of p.mine.tables) {
    const toTable = `${p.toEntity}${t.entity.slice(p.mine.entity.length)}`;
    mapTable(ctx, t, toTable);
  }
  ctx.locals.set(from, to);
  p.parts.push(
    ...p.mine.fields.map((f) => ({
      part: 'field' as const,
      name: f.label,
      outcome: 'added' as const,
      to: ctx.ids.get(f.id) ?? f.id,
    })),
  );
}

/** Exact identities of a line table (its entity, fields, parent link). */
function mapTable(ctx: Context, t: TablePart, toEntity: string): void {
  const { ns } = ctx;
  const from = localOfId(t.entity);
  const to = localOfId(toEntity);
  ctx.ids.set(t.entity, toEntity);
  ctx.ids.set(`${ns}:relation.${from}_parent`, `${ns}:relation.${to}_parent`);
  ctx.ids.set(
    `${ns}:field.${from}_line_number`,
    `${ns}:field.${to}_line_number`,
  );
  for (const f of t.member?.fields ?? [])
    ctx.ids.set(
      `${ns}:field.${from}_${slug(f.label)}`,
      `${ns}:field.${to}_${slug(f.label)}`,
    );
  ctx.locals.set(from, to);
}

function planFields(ctx: Context, p: Plan): void {
  const { ns } = ctx;
  const target = p.target!;
  const incoming = p.mine.label;
  const ask = (name: string, reasons: string[]) =>
    ctx.questions.push({ incoming, part: 'field', name, reasons });
  const toLocal = target.local;
  const newFieldId = (label: string) => `${ns}:field.${toLocal}_${slug(label)}`;
  const takenField = (label: string) =>
    target.fields.some((f) => slug(f.label) === slug(label)) ||
    [...p.fieldTo.values()].some(
      (t) => t !== null && t.id === newFieldId(label),
    );
  // Fields reading their currency by label are compared after the field
  // they read is resolved (review M2), so they go last.
  const byLabel = (f: FieldPart) =>
    f.field?.currency?.kind === 'stored' &&
    f.field.currency.fieldLabel !== undefined;
  const ordered = [
    ...p.mine.fields.filter((f) => !byLabel(f)),
    ...p.mine.fields.filter(byLabel),
  ];
  const onto = new Map<string, string>();
  for (const f of ordered) {
    if (f.builtBy) {
      // Built by another kind of member: handled with the rules.
      continue;
    }
    const field = f.field!;
    const name = f.label;
    const chosen = choiceFor(p, 'field', name);
    const same =
      target.fields.find((t) => slug(t.label) === slug(name)) ??
      (f.index === 0 ? target.fields[0] : undefined);
    const resolved = resolveCurrency(ctx, p, field, target);
    if (typeof resolved === 'string') {
      ask(name, [resolved]);
      continue;
    }
    const add = (label: string, optional: boolean) => {
      const { required, ...rest } = resolved;
      const added = {
        ...(f.index === 0 || optional || required === undefined
          ? rest
          : { ...rest, required }),
        label,
      } as CustomField;
      const member = {
        // screens and pickFrom of an incoming addField are kept.
        ...(f.member?.kind === 'addField' ? f.member : {}),
        kind: 'addField',
        entity: target.entity,
        field: added,
      } as Member;
      if (f.member) p.replaced.set(f.member, [member]);
      else p.atRecord.push(member);
      ctx.ids.set(f.id, newFieldId(label));
      p.fieldTo.set(f.id, { id: newFieldId(label), label });
      p.parts.push({
        part: 'field',
        name,
        outcome: 'added',
        to: newFieldId(label),
        toLabel: label,
        ...(optional && field.required && f.index !== 0
          ? { reasons: ['added as optional'] }
          : {}),
      });
    };
    const mapOnto = (t: FieldPart, outcome: 'same' | 'mapped') => {
      const prior = onto.get(t.id);
      if (prior !== undefined) {
        ask(name, [
          `${prior} already maps onto ${t.label}: two incoming fields cannot become one; add one as new or leave it out`,
        ]);
        return;
      }
      onto.set(t.id, name);
      ctx.ids.set(f.id, t.id);
      p.fieldTo.set(f.id, { id: t.id, label: t.label });
      if (f.member) p.replaced.set(f.member, []);
      p.parts.push({
        part: 'field',
        name,
        outcome,
        to: t.id,
        toLabel: t.label,
      });
    };
    const compare = (t: FieldPart): string[] =>
      t.field
        ? fieldDifferences(resolved, resolveExisting(t.field, target))
        : ['kind'];
    if (!chosen) {
      if (!same) {
        // Missing required field: an explicit question (review M4).
        if (field.required && f.index !== 0) {
          ask(name, [
            `required here, but ${target.label}'s records saved before have no value and its staff would have to fill it: add it as optional, or leave it out`,
          ]);
          continue;
        }
        add(name, false);
        continue;
      }
      const reasons = compare(same);
      if (reasons.length) {
        ask(name, [
          `${differ(reasons)}: ${describe(field)} here, ${describe(same.field, same.builtBy)} on ${target.label}; map to another field, add as new or leave out`,
        ]);
        continue;
      }
      mapOnto(same, same.id === f.id ? 'same' : 'mapped');
      continue;
    }
    if (chosen.kind === 'leaveOut') {
      ctx.forbidden.set(f.id, incoming);
      p.fieldTo.set(f.id, null);
      if (f.member) p.replaced.set(f.member, []);
      p.parts.push({ part: 'field', name, outcome: 'leftOut' });
      continue;
    }
    if (chosen.kind === 'add') {
      const label = chosen.label ?? name;
      if (takenField(label)) {
        ask(name, [
          `"${label}" is taken on ${target.label}: add it under another label`,
        ]);
        continue;
      }
      add(label, true);
      continue;
    }
    const t = target.fields.find((x) => x.id === chosen.to);
    if (!t) {
      ask(name, [`${chosen.to} is not a field of ${target.label}`]);
      continue;
    }
    // Never silently: a mapped field must be compatible in every setting.
    const reasons = compare(t);
    if (reasons.length) {
      ask(name, [
        `cannot map onto ${t.label}: ${differ(reasons)} (${describe(field)} here, ${describe(t.field, t.builtBy)} there)`,
      ]);
      continue;
    }
    mapOnto(t, 'mapped');
  }
  // The incoming record's own field list became the members above.
  p.replaced.set(p.record, p.atRecord);
}

/**
 * A stored currency named by label, resolved to what the label means after
 * the mapping (review M2): the label of a field mapped onto another becomes
 * that field's ID; a field added under another label, that label; a field
 * left out cannot be read.
 */
function resolveCurrency(
  ctx: Context,
  p: Plan,
  field: CustomField,
  target: TypeParts,
): CustomField | string {
  const c = field.currency;
  if (c?.kind !== 'stored' || c.fieldLabel === undefined) return field;
  const read = p.mine.fields.find((f) => slug(f.label) === slug(c.fieldLabel!));
  if (!read) return field;
  const to = p.fieldTo.get(read.id);
  if (to === null)
    return `reads its currency from ${read.label}, which was left out: leave this out too or map ${read.label}`;
  if (to === undefined) return field;
  // Compared by the identity it reads; recorded by that identity too.
  void ctx;
  return {
    ...field,
    currency: {
      kind: 'stored',
      ...(target.fields.some((f) => f.id === to.id)
        ? { fieldId: to.id }
        : { fieldLabel: to.label }),
    },
  } as CustomField;
}

/** An existing field's stored currency named by label, as its field ID. */
function resolveExisting(field: CustomField, target: TypeParts): CustomField {
  const c = field.currency;
  if (c?.kind !== 'stored' || c.fieldLabel === undefined) return field;
  const read = target.fields.find((f) => slug(f.label) === slug(c.fieldLabel!));
  return read
    ? ({
        ...field,
        currency: { kind: 'stored', fieldId: read.id },
      } as CustomField)
    : field;
}

function planTables(ctx: Context, p: Plan): void {
  const target = p.target!;
  const incoming = p.mine.label;
  const ask = (name: string, reasons: string[]) =>
    ctx.questions.push({ incoming, part: 'lineTable', name, reasons });
  let count = target.tables.length;
  const resultingEntity = (label: string) =>
    `${target.entity}_${count ? slug(label) : 'lines'}`;
  for (const table of p.mine.tables) {
    const name = table.label;
    if (!table.member) continue; // catalog-priced lines: compared as a rule
    const chosen = choiceFor(p, 'lineTable', name);
    const same = target.tables.find(
      (t) => t.member && slug(t.label) === slug(name),
    );
    const addTable = (label: string) => {
      const to = resultingEntity(label);
      if (
        target.tables.some((t) => t.entity === to) ||
        target.tables.some((t) => slug(t.label) === slug(label))
      ) {
        ask(name, [
          `"${label}" would be the same line table as one ${target.label} has: add it under another label`,
        ]);
        return;
      }
      count += 1;
      const fields = table.member!.fields.map((f) => {
        const r = resolveCurrency(ctx, p, f as CustomField, target);
        return typeof r === 'string' ? f : r;
      });
      // Any key is chosen again, for the type it is added to.
      const { key: _key, ...lines } = table.member!;
      void _key;
      p.replaced.set(table.origin!, [
        { ...lines, entity: target.entity, label, fields } as Member,
      ]);
      mapTable(ctx, table, to);
      p.parts.push({
        part: 'lineTable',
        name,
        outcome: 'added',
        to,
        toLabel: label,
      });
    };
    if (chosen?.kind === 'leaveOut') {
      ctx.forbidden.set(table.entity, incoming);
      ctx.locals.set(localOfId(table.entity), null);
      p.replaced.set(table.origin!, []);
      p.parts.push({ part: 'lineTable', name, outcome: 'leftOut' });
      continue;
    }
    if (chosen?.kind === 'map') {
      ask(name, [
        'line tables map only by the same label: add as new or leave out',
      ]);
      continue;
    }
    if (chosen?.kind === 'add') {
      addTable(chosen.label ?? name);
      continue;
    }
    if (!same) {
      addTable(name);
      continue;
    }
    const strip = (m: TableMember) =>
      canonicalize({
        fields: m.fields.map((f) => resolveExisting(f as CustomField, target)),
      });
    const mineFields = table.member.fields.map((f) => {
      const r = resolveCurrency(ctx, p, f as CustomField, target);
      return typeof r === 'string' ? null : r;
    });
    if (
      mineFields.includes(null) ||
      canonicalize({ fields: mineFields }) !== strip(same.member!)
    ) {
      ask(name, [
        'its fields differ from the existing lines: add as new or leave out',
      ]);
      continue;
    }
    p.replaced.set(table.origin!, []);
    mapTable(ctx, table, same.entity);
    p.parts.push({
      part: 'lineTable',
      name,
      outcome: 'same',
      to: same.entity,
      toLabel: same.label,
    });
  }
}

function planLinks(ctx: Context, p: Plan): void {
  const { ns } = ctx;
  const target = p.target!;
  const incoming = p.mine.label;
  const ask = (name: string, reasons: string[]) =>
    ctx.questions.push({ incoming, part: 'link', name, reasons });
  const relationOf = (label: string) =>
    `${ns}:relation.${target.local}_${slug(label)}`;
  const onto = new Map<string, string>();
  const describeTarget = (id: string) => {
    const t = [...ctx.existing.values()].find((x) => x.entity === id);
    return t ? t.label : id;
  };
  for (const { relation, member: link } of p.mine.links) {
    const name = link.label.trim();
    const chosen = choiceFor(p, 'link', name);
    const same = target.links.find((l) => slug(l.member.label) === slug(name));
    // Compared after every type choice is applied (review H2): the target
    // this link will really point at.
    const wanted = {
      ...link,
      entity: target.entity,
      target: rewriteExact(ctx, link.target),
    };
    const differences = (existing: LinkMember): string[] => {
      const out: string[] = [];
      if (wanted.target !== existing.target) out.push('target');
      if ((wanted.required ?? false) !== (existing.required ?? false))
        out.push('required');
      if ((wanted.recipientScope ?? null) !== (existing.recipientScope ?? null))
        out.push('recipient scope');
      return out;
    };
    const addLink = (label: string, optional: boolean) => {
      const to = relationOf(label);
      const { required, ...rest } = wanted;
      p.replaced.set(link, [
        {
          ...rest,
          label,
          ...(optional || required === undefined ? {} : { required }),
        } as Member,
      ]);
      ctx.ids.set(relation, to);
      p.parts.push({
        part: 'link',
        name,
        outcome: 'added',
        to,
        toLabel: `${label} (to ${describeTarget(wanted.target)})`,
        ...(optional && link.required
          ? { reasons: ['added as optional'] }
          : {}),
      });
    };
    const mapOnto = (
      l: (typeof target.links)[number],
      outcome: 'same' | 'mapped',
    ) => {
      const prior = onto.get(l.relation);
      if (prior !== undefined) {
        ask(name, [
          `${prior} already maps onto ${l.member.label}: two incoming links cannot become one`,
        ]);
        return;
      }
      onto.set(l.relation, name);
      ctx.ids.set(relation, l.relation);
      p.replaced.set(link, []);
      p.parts.push({
        part: 'link',
        name,
        outcome,
        to: l.relation,
        toLabel: `${l.member.label} (to ${describeTarget(l.member.target)})`,
      });
    };
    if (!chosen) {
      if (!same) {
        if (link.required) {
          ask(name, [
            `required here, but a link added to ${target.label} is optional: add it as optional or leave it out`,
          ]);
          continue;
        }
        addLink(name, false);
        continue;
      }
      const reasons = differences(same.member);
      if (reasons.length) {
        ask(name, [
          `${differ(reasons)} from the existing link (to ${describeTarget(wanted.target)} here, to ${describeTarget(same.member.target)} on ${target.label}); map to another link, add as new or leave out`,
        ]);
        continue;
      }
      mapOnto(same, same.relation === relation ? 'same' : 'mapped');
      continue;
    }
    if (chosen.kind === 'leaveOut') {
      ctx.forbidden.set(relation, incoming);
      p.replaced.set(link, []);
      p.parts.push({ part: 'link', name, outcome: 'leftOut' });
      continue;
    }
    if (chosen.kind === 'add') {
      const label = chosen.label ?? name;
      if (target.links.some((l) => slug(l.member.label) === slug(label))) {
        ask(name, [
          `"${label}" is taken on ${target.label}: add it under another label`,
        ]);
        continue;
      }
      addLink(label, true);
      continue;
    }
    const l = target.links.find((x) => x.relation === chosen.to);
    const reasons = l
      ? differences(l.member)
      : ['not a link of the existing type'];
    if (!l || reasons.length) {
      ask(name, [`cannot map onto ${chosen.to}: ${reasons.join(', ')}`]);
      continue;
    }
    mapOnto(l, 'mapped');
  }
}

/**
 * Rules and every other member about the type. The identical member
 * already there is listed `same`; a different rule of the same name is
 * never applied over the existing one; a rule the existing type does not
 * have changes it for everyone using it, so it is an explicit question
 * (owner ruling 2); a member the comparison does not understand is refused
 * by name (owner ruling 4).
 */
/** BATCH-247A (review F1): the last existing rule of a key, the one in force. */
function lastOfKey<T extends { readonly key: string }>(
  rules: readonly T[],
  key: string,
): T | undefined {
  for (let index = rules.length - 1; index >= 0; index -= 1)
    if (rules[index]!.key === key) return rules[index];
  return undefined;
}

function planRules(ctx: Context, p: Plan): void {
  const target = p.target!;
  const incoming = p.mine.label;
  const ask = (name: string, reasons: string[]) =>
    ctx.questions.push({ incoming, part: 'rule', name, reasons });
  const existingAll = target.rules.map((r) => ({
    ...r,
    comparable: comparable(r.member),
  }));
  const keys = new Set<string>();
  const lifecycle = p.mine.rules.find(
    (r) => r.member.kind === 'declareLifecycle',
  );
  if (lifecycle && choiceFor(p, 'rule', lifecycle.name)?.kind === 'leaveOut')
    p.lifecycleLeftOut = true;
  for (const rule of p.mine.rules) {
    const { name, member } = rule;
    if (keys.has(name)) {
      ask(name, [
        `${incoming} brings two rules named ${name}: keep one in the incoming set`,
      ]);
      continue;
    }
    keys.add(name);
    const chosen = choiceFor(p, 'rule', name);
    if (chosen?.kind === 'leaveOut') {
      p.parts.push({ part: 'rule', name, outcome: 'leftOut' });
      p.replaced.set(member, []);
      if (member.kind === 'declareLifecycle') p.lifecycleLeftOut = true;
      continue;
    }
    if (chosen?.kind === 'map') {
      ask(name, ['a rule cannot be mapped: apply it (add) or leave it out']);
      continue;
    }
    const mine = comparable(rewriteMember(ctx, member));
    const identical = existingAll.find((e) => e.comparable === mine);
    // BATCH-247A (review F1): only the last existing rule of a name is in
    // force; an identical earlier one may have been changed or taken off
    // since (an approval removed, a linked step removed). Not "already
    // there" then: a question.
    const inForce = identical && lastOfKey(existingAll, identical.key);
    if (identical && inForce && inForce.comparable !== mine) {
      ask(name, [
        `matches an earlier ${target.label} rule ${identical.name}, but a later change to it is in force: the existing one is never changed; leave this out`,
      ]);
      continue;
    }
    if (identical) {
      p.parts.push({
        part: 'rule',
        name,
        outcome: 'same',
        toLabel: `${target.label}'s ${identical.name}`,
      });
      p.replaced.set(member, []);
      continue;
    }
    if (!UNDERSTOOD_RULES.has(member.kind)) {
      ask(name, [
        `the sharing check does not compare ${member.kind}: leave it out (and add it to ${target.label} by hand afterwards), or keep both record types`,
      ]);
      continue;
    }
    const counterpart = existingAll.find(
      (e) =>
        e.key === rule.key &&
        (discriminator(member) !== undefined ||
          !['extendLifecycle'].includes(member.kind)),
    );
    if (counterpart) {
      ask(name, [
        `differs from ${target.label}'s ${counterpart.name}: the existing one is never changed; leave this out`,
      ]);
      continue;
    }
    if (chosen?.kind !== 'add') {
      ask(name, [
        `${ruleChange(member)} on the existing ${target.label}, for everyone using it: apply it (add) or leave it out`,
      ]);
      continue;
    }
    if (LIFECYCLE_DEPENDENTS.has(member.kind) && p.lifecycleLeftOut) {
      ask(name, [
        `binds to the incoming lifecycle's states and actions, which was left out: leave this out too`,
      ]);
      continue;
    }
    p.parts.push({
      part: 'rule',
      name,
      outcome: 'added',
      reasons: [
        `${ruleChange(member)} on the existing ${target.label} (${ctx.chosenBy ? CHOSEN_BY[ctx.chosenBy] : 'chosen in this draft'})`,
      ],
    });
  }
  if (p.mine.pricedLines !== 'null') {
    const chosen = choiceFor(p, 'rule', 'catalog prices');
    if (p.mine.pricedLines === target.pricedLines)
      p.parts.push({ part: 'rule', name: 'catalog prices', outcome: 'same' });
    else if (chosen?.kind === 'leaveOut')
      p.parts.push({
        part: 'rule',
        name: 'catalog prices',
        outcome: 'leftOut',
      });
    else
      ask('catalog prices', [
        'differ from the existing record type: leave out',
      ]);
  }
  for (const m of p.mine.folded) p.replaced.set(m, []);
}

/** Exact identities first, then the longest known local (structural IDs). */
function rewriteExact(ctx: Context, s: string): string {
  const exact = ctx.ids.get(s);
  if (exact !== undefined) return exact;
  const owner = ctx.owner(s);
  const lineOwner = lineLocalOf(ctx, s);
  const from = lineOwner ?? owner;
  const to = from === undefined ? undefined : ctx.locals.get(from);
  if (from === undefined || !to) return s;
  const match = ID.exec(s)!;
  return `${ctx.ns}:${match[2]!}.${to}${match[3]!.slice(from.length)}`;
}

/** The longest mapped line-table local an identity belongs to. */
function lineLocalOf(ctx: Context, s: string): string | undefined {
  const match = ID.exec(s);
  if (!match || match[1] !== ctx.ns) return undefined;
  const rest = match[3]!;
  let best: string | undefined;
  for (const l of ctx.locals.keys())
    if (
      (rest === l || rest.startsWith(`${l}_`)) &&
      (best === undefined || l.length > best.length)
    )
      best = l;
  // Only a local longer than the type that owns the identity (a line
  // table's): a shorter mapped local never claims a longer type's identity.
  const owner = ctx.owner(s);
  return best !== undefined &&
    (owner === undefined || best.length > owner.length)
    ? best
    : undefined;
}

function rewriteMember(ctx: Context, m: Member): Member {
  return mapStrings(m, (s) => rewriteExact(ctx, s)) as Member;
}

function resolve(input: {
  readonly namespace: string;
  readonly chain: readonly CustomizationPatch[];
  readonly change: CustomizationPatch;
  readonly chosenBy?: ReuseChooser;
}): ReuseResolution {
  const { plans, context: ctx } = plan(input);
  const { members, questions } = ctx;
  const replaced = new Map<Member, Member[]>();
  for (const p of plans)
    for (const [m, out] of p.replaced) replaced.set(m, out);
  // A member that refers to a part the owner left out is refused by name:
  // it would otherwise point at an existing part of that name. Checked
  // over every member that is emitted as itself.
  for (const m of members) {
    if (replaced.has(m)) continue;
    for (const s of strings(m)) {
      const line = lineLocalOf(ctx, s);
      const left =
        ctx.forbidden.get(s) ??
        (line !== undefined && ctx.locals.get(line) === null
          ? 'a line table'
          : undefined);
      if (left)
        questions.push({
          incoming: left,
          part: 'rule',
          name: m.kind,
          reasons: [
            `refers to ${s}, which was left out; leave this out too or choose another mapping`,
          ],
        });
    }
  }
  if (questions.length) throw new Refusal(questions);

  const gone = new Set(
    [...ctx.locals]
      .filter(([from, to]) => to !== null && from !== to)
      .map(([f]) => f),
  );
  const emitted: Member[] = [];
  for (const member of members) {
    const own = replaced.get(member);
    if (own) {
      emitted.push(...own);
      continue;
    }
    emitted.push(
      mapStrings(member, (s) => {
        const to = rewriteExact(ctx, s);
        // No reference may still point at an incoming type that became
        // another: an identity the maps did not move is refused by name.
        const owner = lineLocalOf(ctx, s) ?? ctx.owner(s);
        if (to === s && owner !== undefined && gone.has(owner))
          throw new Refusal([
            {
              incoming: owner,
              part: 'rule',
              name: member.kind,
              reasons: [
                `still refers to ${s} after the record type was mapped`,
              ],
            },
          ]);
        return to;
      }) as Member,
    );
  }
  const reports: ReuseReport[] = plans.map((p) => ({
    incoming: p.mine.label,
    use: p.target ? 'existing' : 'keepBoth',
    entity: p.toEntity,
    label: p.toLabel,
    parts: ordered(p),
  }));
  assertEveryPartListed(plans);
  if (!emitted.length)
    throw new Refusal(
      reports.map((r) => ({
        incoming: r.incoming,
        part: 'recordType' as const,
        name: r.incoming,
        reasons: ['nothing to add: the existing record type has every part'],
      })),
    );
  if (emitted.length > MAX_CUSTOMIZATION_CHANGE_PATCHES)
    throw new Refusal(
      reports.map((r) => ({
        incoming: r.incoming,
        part: 'recordType' as const,
        name: r.incoming,
        reasons: [
          `sharing gives ${String(emitted.length)} changes, more than ${String(MAX_CUSTOMIZATION_CHANGE_PATCHES)} at once: split the incoming set and share it in two steps`,
        ],
      })),
    );
  const resolved = {
    kind: 'changeSet',
    patches: emitted,
    reuseReport: reports,
  } as CustomizationPatch;
  return Object.freeze({
    status: 'resolved',
    change: resolved,
    report: Object.freeze(reports),
  });
}

/**
 * Every incoming field, link, line table and rule of a mapped type is in its
 * report exactly once: an incoming rule is never dropped unlisted.
 */
function assertEveryPartListed(plans: readonly Plan[]): void {
  for (const p of plans) {
    if (!p.target) continue;
    const expected = [
      ...p.mine.fields.filter((f) => !f.builtBy).map((f) => `field:${f.label}`),
      ...p.mine.links.map((l) => `link:${l.member.label.trim()}`),
      ...p.mine.tables
        .filter((t) => t.member)
        .map((t) => `lineTable:${t.label}`),
      ...p.mine.rules.map((r) => `rule:${r.name}`),
      ...(p.mine.pricedLines === 'null' ? [] : ['rule:catalog prices']),
    ].sort();
    const listed = p.parts.map((x) => `${x.part}:${x.name}`).sort();
    if (canonicalize(expected) !== canonicalize(listed))
      throw new Error(
        `SHARED-RECORD-TYPE-1: the report of ${p.mine.label} does not list every incoming part: expected ${expected.join(', ')}; listed ${listed.join(', ')}`,
      );
  }
}

/**
 * What "use existing" would do for every incoming type that collides with
 * a type the chain built, with no part choices: the parts that map or are
 * added, and the questions the owner must answer. Shown before choosing.
 */
export function proposeRecordTypeReuse(input: {
  readonly namespace: string;
  readonly chain: readonly CustomizationPatch[];
  readonly change: CustomizationPatch;
}): readonly ReuseProposal[] {
  const change =
    input.change.kind === 'changeSet'
      ? (Object.fromEntries(
          Object.entries(input.change).filter(([k]) => k !== 'reuse'),
        ) as CustomizationPatch)
      : input.change;
  const { plans, context } = plan({ ...input, change, propose: true });
  return Object.freeze(
    plans
      .filter((p) => p.target)
      .map((p) => {
        const questions = context.questions.filter(
          (q) => slug(q.incoming) === slug(p.mine.label),
        );
        const reuse: RecordTypeReuse = {
          incoming: p.mine.label,
          use: { kind: 'existing', entity: p.toEntity },
        };
        return {
          incoming: p.mine.label,
          entity: p.toEntity,
          label: p.toLabel,
          parts: [...ordered(p), ...questions],
          targets: {
            fields: p.target!.fields.map((f) => ({ id: f.id, label: f.label })),
            links: p.target!.links.map((l) => ({
              id: l.relation,
              label: l.member.label,
            })),
          },
          ...(questions.length ? {} : { reuse }),
        };
      }),
  );
}

/** The name a rule is listed and chosen by (first of its kind). */
export function ruleName(member: Member): string {
  const disc = discriminator(member);
  return disc === undefined ? member.kind : `${member.kind} "${disc}"`;
}

const SAID: Record<ReuseOutcome, string> = {
  same: 'already there as',
  mapped: 'mapped onto',
  added: 'added as',
  leftOut: 'left out',
};

/**
 * The report in plain words, one line per part, naming what each part
 * became (owner ruling 1): shown on the review page, appended to the
 * reviewed text bound to the approval, and on every route that offers
 * Approve.
 */
export function describeReuseReport(
  reports: readonly ReuseReport[],
): readonly { readonly heading: string; readonly lines: readonly string[] }[] {
  return reports.map((r) => ({
    heading:
      r.use === 'existing'
        ? `Incoming ${r.incoming} uses the existing record type ${r.label} (${r.entity})`
        : `Incoming ${r.incoming} is kept as a separate record type named ${r.label} (${r.entity})`,
    lines: r.parts.map((p) => {
      const what = `${p.part === 'lineTable' ? 'lines' : p.part} ${p.name}`;
      const onto =
        p.outcome === 'leftOut'
          ? ''
          : ` ${p.toLabel ?? p.to ?? r.label}${p.to && p.toLabel ? ` (${p.to})` : ''}`;
      const why = p.reasons?.length ? `: ${p.reasons.join('; ')}` : '';
      return `${what}: ${SAID[p.outcome]}${onto}${why}`;
    }),
  }));
}

/** The report as text appended to the reviewed diff. */
export function reuseReportText(reports: readonly ReuseReport[]): string {
  return [
    'Sharing a record type',
    ...describeReuseReport(reports).flatMap((r) => [
      r.heading,
      ...r.lines.map((l) => `- ${l}`),
    ]),
  ].join('\n');
}
