import { canonicalize } from '@north-star/canonical-model';
import { slug } from '../../canonical-model/src/record-field.js';
import {
  preparePatchForRecording,
  type CustomField,
  type CustomizationPatch,
  type SingleCustomizationPatch,
} from './patch.js';
import type {
  RecordTypeReuse,
  ReusePart,
  ReusePartChoice,
} from './record-type-reuse-schema.js';

/**
 * SHARED-RECORD-TYPE-1: "use an existing record type".
 *
 * Two business setups (a starter, an import, an AI-drafted set or a set
 * typed by hand) that each bring a record type with the same meaning share
 * one. The owner chooses per colliding type: use the existing type, or keep
 * both under different names. Nothing is merged without that choice.
 *
 * For "use existing" every incoming field, link, line table and rule of the
 * type is compared with what the chain already built for the existing type.
 * Same kind and settings map; missing parts are added as ordinary members
 * (addField, addLink, addLineTable); anything incompatible is named and
 * needs the owner's choice (map to another, add as new, leave out). An
 * existing field, lifecycle, permission or binding is never changed: only
 * additive members are emitted. Every incoming part is listed in the
 * report, so no incoming rule is dropped unlisted. The remaining incoming
 * members are rewritten to the existing identities, and the result is an
 * ordinary change: the same preview, independent approval and release.
 * Stored records are never touched (the emitted members only add).
 *
 * Pure: the existing types are read from the chain's own recorded members.
 */

type Member = SingleCustomizationPatch;
type Json = Record<string, unknown>;

export type ReusePartKind = ReusePart['part'];
export type ReuseOutcome = 'same' | 'mapped' | 'added' | 'leftOut';

export interface ReportedPart {
  readonly part: ReusePartKind;
  readonly name: string;
  readonly outcome: ReuseOutcome;
  /** The existing (or added) identity it became. */
  readonly to?: string;
  /** Why it differs, when the owner chose (named settings). */
  readonly reasons?: readonly string[];
}

export interface ReuseReport {
  readonly incoming: string;
  readonly use: 'existing' | 'keepBoth';
  readonly entity: string;
  readonly parts: readonly ReportedPart[];
}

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
  /** The choice that resolves without questions, when there are none. */
  readonly reuse?: RecordTypeReuse;
}

const flatten = (change: CustomizationPatch): Member[] =>
  change.kind === 'changeSet' ? [...change.patches] : [change];

const local = (label: string) => `custom_${slug(label)}`;
const entityOf = (ns: string, label: string) => `${ns}:entity.${local(label)}`;
const localOfId = (id: string) =>
  (id.split(':')[1] ?? '').split('.').slice(1).join('.');
const entityField = (m: Member): string | undefined =>
  typeof (m as { entity?: unknown }).entity === 'string'
    ? (m as { entity: string }).entity
    : undefined;
const labelOf = (m: Member): string | undefined =>
  typeof (m as { label?: unknown }).label === 'string'
    ? String((m as { label: string }).label).trim()
    : undefined;

/** The name a rule is listed and chosen by. */
export function ruleName(member: Member): string {
  const label = labelOf(member);
  return label === undefined ? member.kind : `${member.kind} "${label}"`;
}

interface TypeParts {
  readonly entity: string;
  readonly label: string;
  readonly ownership: string;
  readonly pricedLines: string;
  readonly fields: { readonly id: string; readonly field: CustomField }[];
  readonly links: Map<string, Extract<Member, { kind: 'addLink' }>>;
  readonly lineTables: Map<string, Extract<Member, { kind: 'addLineTable' }>>;
  readonly rules: Map<string, Member>;
}

function partsOf(
  ns: string,
  record: Extract<Member, { kind: 'addRecordType' }>,
  members: readonly Member[],
): TypeParts {
  const entity = entityOf(ns, record.label);
  const fieldId = (label: string) =>
    `${ns}:field.${local(record.label)}_${slug(label)}`;
  const parts: TypeParts = {
    entity,
    label: record.label.trim(),
    ownership: record.companyOwnership ?? 'tenantShared',
    pricedLines: canonicalize(record.pricedLines ?? null),
    fields: record.fields.map((field, index) => ({
      id: fieldId(field.label),
      // The first field names the record: always required (addRecordType).
      field: index === 0 ? { ...field, required: true } : field,
    })),
    links: new Map(),
    lineTables: new Map(),
    rules: new Map(),
  };
  for (const m of members) {
    if (entityField(m) !== entity) continue;
    if (m.kind === 'addField')
      parts.fields.push({ id: fieldId(m.field.label), field: m.field });
    else if (m.kind === 'addLink') parts.links.set(slug(m.label), m);
    else if (m.kind === 'addLineTable') parts.lineTables.set(slug(m.label), m);
    else parts.rules.set(ruleName(m), m);
  }
  return parts;
}

/** The record types the chain built in Customize, by entity ID. */
function existingTypes(
  ns: string,
  chain: readonly CustomizationPatch[],
): Map<string, TypeParts> {
  const members = chain.flatMap(flatten);
  const types = new Map<string, TypeParts>();
  for (const m of members)
    if (m.kind === 'addRecordType')
      types.set(entityOf(ns, m.label), partsOf(ns, m, members));
  return types;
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

const describe = (field: CustomField) =>
  [
    field.type,
    field.unit && `in ${field.unit}`,
    field.currency && `currency ${canonicalize(field.currency)}`,
    field.required && 'required',
  ]
    .filter(Boolean)
    .join(' ');

function linkDifferences(
  incoming: Extract<Member, { kind: 'addLink' }>,
  existing: Extract<Member, { kind: 'addLink' }>,
): string[] {
  const out: string[] = [];
  if (incoming.target !== existing.target) out.push('target');
  if ((incoming.required ?? false) !== (existing.required ?? false))
    out.push('required');
  if ((incoming.recipientScope ?? null) !== (existing.recipientScope ?? null))
    out.push('recipient scope');
  return out;
}

function lineTableDifferences(
  incoming: Extract<Member, { kind: 'addLineTable' }>,
  existing: Extract<Member, { kind: 'addLineTable' }>,
): string[] {
  const strip = (m: Json) =>
    canonicalize(
      Object.fromEntries(Object.entries(m).filter(([k]) => k !== 'entity')),
    );
  return strip(incoming as Json) === strip(existing as Json) ? [] : ['fields'];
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

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (value && typeof value === 'object')
    for (const v of Object.values(value)) strings(v, out);
  return out;
}

const ID = /^([a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+):([a-z][a-z0-9]*)\.(.+)$/u;

class Refusal extends Error {
  constructor(readonly questions: readonly ReuseQuestion[]) {
    super(
      questions
        .map(
          (q) =>
            `${q.incoming}: ${q.part === 'recordType' ? '' : `${q.part} `}${q.name} (${q.reasons.join('; ')})`,
        )
        .join(' | '),
    );
  }
}

interface Plan {
  readonly report: ReuseReport;
  /** Members emitted in place of the incoming type's own members. */
  readonly replaced: ReadonlyMap<Member, readonly Member[]>;
  /** Exact incoming identity -> identity it becomes. */
  readonly ids: ReadonlyMap<string, string>;
  /** Incoming identities left out: a reference to one is refused. */
  readonly forbidden: ReadonlyMap<string, string>;
  /**
   * Incoming local -> local it becomes (prefix rewrite): the type's own and
   * its line tables'; null for a line table left out (a reference is refused).
   */
  readonly locals: readonly (readonly [string, string | null])[];
}

/**
 * Resolve a change set's `reuse` choices into an ordinary change. Refused,
 * naming every part that still needs the owner's choice, when one is
 * missing or a choice is incompatible.
 */
export function resolveRecordTypeReuse(input: {
  readonly namespace: string;
  readonly chain: readonly CustomizationPatch[];
  readonly change: CustomizationPatch;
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

function resolve(input: {
  readonly namespace: string;
  readonly chain: readonly CustomizationPatch[];
  readonly change: CustomizationPatch;
}): ReuseResolution {
  const { namespace: ns, chain, change } = input;
  const members = flatten(change);
  const choices = change.kind === 'changeSet' ? (change.reuse ?? []) : [];
  const existing = existingTypes(ns, chain);
  const incomingTypes = members.filter(
    (m): m is Extract<Member, { kind: 'addRecordType' }> =>
      m.kind === 'addRecordType',
  );
  const questions: ReuseQuestion[] = [];
  const plans: Plan[] = [];
  for (const choice of choices)
    if (!incomingTypes.some((t) => slug(t.label) === slug(choice.incoming)))
      questions.push({
        incoming: choice.incoming,
        part: 'recordType',
        name: choice.incoming,
        reasons: ['this change set adds no record type with that label'],
      });
  for (const record of incomingTypes) {
    const choice = choices.find((c) => slug(c.incoming) === slug(record.label));
    const collides = existing.has(entityOf(ns, record.label));
    if (!choice) {
      if (collides)
        questions.push({
          incoming: record.label,
          part: 'recordType',
          name: record.label,
          reasons: [
            'a record type with this name exists: use the existing one or keep both under a different name',
          ],
        });
      continue;
    }
    try {
      plans.push(
        choice.use.kind === 'keepBoth'
          ? keepBoth(ns, record, members, choice.use.label, existing, [
              ...incomingTypes,
            ])
          : useExisting(ns, record, members, choice, existing),
      );
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      questions.push(...error.questions);
    }
  }
  if (questions.length) throw new Refusal(questions);

  // Exact identities first, then the longest known local prefix.
  const ids = new Map(plans.flatMap((p) => [...p.ids]));
  const forbidden = new Map(plans.flatMap((p) => [...p.forbidden]));
  const locals = new Map(plans.flatMap((p) => p.locals));
  const known = [
    ...new Set([
      ...locals.keys(),
      ...[...existing.values()].flatMap((t) => [
        localOfId(t.entity),
        ...[...t.lineTables.values()].map(
          (l) => `${localOfId(t.entity)}_${slug(l.label)}`,
        ),
      ]),
      ...incomingTypes.map((t) => local(t.label)),
    ]),
  ].sort((a, b) => b.length - a.length);
  const ownerOf = (s: string) => {
    const match = ID.exec(s);
    if (!match || match[1] !== ns) return undefined;
    const rest = match[3]!;
    const owner = known.find((l) => rest === l || rest.startsWith(`${l}_`));
    return owner === undefined ? undefined : { kind: match[2]!, rest, owner };
  };
  const rewrite = (s: string): string => {
    const exact = ids.get(s);
    if (exact !== undefined) return exact;
    const found = ownerOf(s);
    const to = found && locals.get(found.owner);
    return found && to
      ? `${ns}:${found.kind}.${to}${found.rest.slice(found.owner.length)}`
      : s;
  };
  const replaced = new Map(plans.flatMap((p) => [...p.replaced]));
  const emitted: Member[] = [];
  for (const member of members) {
    const own = replaced.get(member);
    const out = own ?? [member];
    for (const m of out) {
      // A member that refers to a part the owner left out is refused by
      // name: it would otherwise point at an existing part of that name.
      if (!own)
        for (const s of strings(m)) {
          const owner = ownerOf(s)?.owner;
          const left =
            forbidden.get(s) ??
            (owner !== undefined && locals.get(owner) === null
              ? 'a line table'
              : undefined);
          if (left)
            throw new Refusal([
              {
                incoming: left,
                part: 'rule',
                name: ruleName(m),
                reasons: [
                  `refers to ${s}, which was left out; leave this out too or choose another mapping`,
                ],
              },
            ]);
        }
      emitted.push(
        mapStrings(m, rewrite) as unknown as SingleCustomizationPatch,
      );
    }
  }
  // No reference may still point at an incoming type that became another.
  const gone = [...locals].filter(([from, to]) => to !== null && from !== to);
  for (const m of emitted)
    for (const s of strings(m)) {
      const match = ID.exec(s);
      const rest = match?.[1] === ns ? match[3]! : undefined;
      const stale =
        rest === undefined
          ? undefined
          : gone.find(
              ([from]) =>
                (rest === from || rest.startsWith(`${from}_`)) &&
                known.find((l) => rest === l || rest.startsWith(`${l}_`)) ===
                  from,
            );
      if (stale)
        throw new Refusal([
          {
            incoming: stale[0],
            part: 'rule',
            name: ruleName(m),
            reasons: [`still refers to ${s} after the record type was mapped`],
          },
        ]);
    }
  const reports = plans.map((p) => p.report);
  assertEveryPartListed(ns, members, reports, plans);
  if (!emitted.length)
    throw new Refusal(
      reports.map((r) => ({
        incoming: r.incoming,
        part: 'recordType' as const,
        name: r.incoming,
        reasons: ['nothing to add: the existing record type has every part'],
      })),
    );
  const resolved: CustomizationPatch =
    emitted.length === 1
      ? emitted[0]!
      : ({ kind: 'changeSet', patches: emitted } as CustomizationPatch);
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
function assertEveryPartListed(
  ns: string,
  members: readonly Member[],
  reports: readonly ReuseReport[],
  plans: readonly Plan[],
): void {
  for (const [index, report] of reports.entries()) {
    if (report.use !== 'existing') continue;
    const record = members.find(
      (m): m is Extract<Member, { kind: 'addRecordType' }> =>
        m.kind === 'addRecordType' && slug(m.label) === slug(report.incoming),
    )!;
    const parts = partsOf(ns, record, members);
    const expected = [
      ...parts.fields.map((f) => `field:${f.field.label.trim()}`),
      ...[...parts.links.values()].map((l) => `link:${l.label.trim()}`),
      ...[...parts.lineTables.values()].map(
        (t) => `lineTable:${t.label.trim()}`,
      ),
      ...[...parts.rules.keys()].map((name) => `rule:${name}`),
      ...(parts.pricedLines === 'null' ? [] : ['rule:catalog prices']),
    ].sort();
    const listed = report.parts.map((p) => `${p.part}:${p.name}`).sort();
    if (canonicalize(expected) !== canonicalize(listed))
      throw new Error(
        `SHARED-RECORD-TYPE-1: the report of ${report.incoming} does not list every incoming part (${String(plans[index] ? 'planned' : 'unplanned')}): expected ${expected.join(', ')}; listed ${listed.join(', ')}`,
      );
  }
}

function keepBoth(
  ns: string,
  record: Extract<Member, { kind: 'addRecordType' }>,
  members: readonly Member[],
  label: string,
  existing: ReadonlyMap<string, TypeParts>,
  incoming: readonly Extract<Member, { kind: 'addRecordType' }>[],
): Plan {
  const entity = entityOf(ns, label);
  if (
    existing.has(entity) ||
    incoming.some((t) => t !== record && slug(t.label) === slug(label))
  )
    throw new Refusal([
      {
        incoming: record.label,
        part: 'recordType',
        name: record.label,
        reasons: [`"${label}" is taken too: choose another name`],
      },
    ]);
  const renamed = { ...record, label };
  const parts = partsOf(ns, record, members);
  return {
    report: {
      incoming: record.label.trim(),
      use: 'keepBoth',
      entity,
      parts: [],
    },
    replaced: new Map([[record, [renamed]]]),
    ids: new Map(),
    forbidden: new Map(),
    locals: [[localOfId(parts.entity), local(label)]],
  };
}

function choiceFor(
  choice: RecordTypeReuse,
  part: ReusePartKind,
  name: string,
): ReusePartChoice | undefined {
  if (choice.use.kind !== 'existing') return undefined;
  return choice.use.parts?.find(
    (p) => p.part === part && slug(p.name) === slug(name),
  )?.choice;
}

function useExisting(
  ns: string,
  record: Extract<Member, { kind: 'addRecordType' }>,
  members: readonly Member[],
  choice: RecordTypeReuse,
  existing: ReadonlyMap<string, TypeParts>,
): Plan {
  const { plan, questions } = planExisting(
    ns,
    record,
    members,
    choice,
    existing,
  );
  if (questions.length) throw new Refusal(questions);
  return plan;
}

function planExisting(
  ns: string,
  record: Extract<Member, { kind: 'addRecordType' }>,
  members: readonly Member[],
  choice: RecordTypeReuse,
  existing: ReadonlyMap<string, TypeParts>,
): { readonly plan: Plan; readonly questions: readonly ReuseQuestion[] } {
  if (choice.use.kind !== 'existing') throw new Error('unreachable');
  const incoming = record.label.trim();
  const target = existing.get(choice.use.entity);
  const ask = (
    part: ReuseQuestion['part'],
    name: string,
    reasons: string[],
  ): ReuseQuestion => ({ incoming, part, name, reasons });
  if (!target)
    throw new Refusal([
      ask('recordType', incoming, [
        `${choice.use.entity} is not a record type built in Customize; only those can be used yet`,
      ]),
    ]);
  const mine = partsOf(ns, record, members);
  const questions: ReuseQuestion[] = [];
  if (mine.ownership !== target.ownership)
    questions.push(
      ask('recordType', incoming, [
        `company ownership differs (${mine.ownership} here, ${target.ownership} on ${target.label}): keep both under a different name`,
      ]),
    );
  const fromLocal = localOfId(mine.entity);
  const toLocal = localOfId(target.entity);
  const lineLocals: [string, string | null][] = [];
  const reLocal = swapLocal(ns, fromLocal, toLocal);
  const parts: ReportedPart[] = [];
  const emitted: Member[] = [];
  const ids = new Map<string, string>([[mine.entity, target.entity]]);
  const forbidden = new Map<string, string>();
  const replaced = new Map<Member, readonly Member[]>();
  const takenField = (label: string) =>
    target.fields.some((f) => slug(f.field.label) === slug(label)) ||
    emitted.some(
      (m) => m.kind === 'addField' && slug(m.field.label) === slug(label),
    );
  const newFieldId = (label: string) => `${ns}:field.${toLocal}_${slug(label)}`;

  // Fields.
  for (const [index, { id, field }] of mine.fields.entries()) {
    const name = field.label.trim();
    const chosen = choiceFor(choice, 'field', name);
    const same =
      target.fields.find((f) => slug(f.field.label) === slug(name)) ??
      (index === 0 ? target.fields[0] : undefined);
    const asAdded = Object.fromEntries(
      Object.entries(field).filter(([k]) => k !== 'required'),
    ) as CustomField;
    const add = (label: string) => {
      emitted.push({
        kind: 'addField',
        entity: target.entity,
        field: { ...(index === 0 ? asAdded : field), label },
      } as Member);
      ids.set(id, newFieldId(label));
      parts.push({
        part: 'field',
        name,
        outcome: 'added',
        to: newFieldId(label),
      });
    };
    if (!chosen) {
      if (!same) {
        add(name);
        continue;
      }
      const reasons = fieldDifferences(field, same.field);
      if (reasons.length) {
        questions.push(
          ask('field', name, [
            `${reasons.join(', ')} differ: ${describe(field)} here, ${describe(same.field)} on ${target.label}; map to another field, add as new or leave out`,
          ]),
        );
        continue;
      }
      ids.set(id, same.id);
      parts.push({
        part: 'field',
        name,
        outcome: same.id === id ? 'same' : 'mapped',
        to: same.id,
      });
      continue;
    }
    if (chosen.kind === 'leaveOut') {
      forbidden.set(id, incoming);
      parts.push({ part: 'field', name, outcome: 'leftOut' });
      continue;
    }
    if (chosen.kind === 'add') {
      const label = chosen.label ?? name;
      if (takenField(label)) {
        questions.push(
          ask('field', name, [
            `"${label}" is taken on ${target.label}: add it under another label`,
          ]),
        );
        continue;
      }
      add(label);
      continue;
    }
    const onto = target.fields.find((f) => f.id === chosen.to);
    if (!onto) {
      questions.push(
        ask('field', name, [`${chosen.to} is not a field of ${target.label}`]),
      );
      continue;
    }
    // Never silently: a mapped field must be compatible in every setting.
    const reasons = fieldDifferences(field, onto.field);
    if (reasons.length) {
      questions.push(
        ask('field', name, [
          `cannot map onto ${onto.field.label}: ${reasons.join(', ')} differ (${describe(field)} here, ${describe(onto.field)} there)`,
        ]),
      );
      continue;
    }
    ids.set(id, onto.id);
    parts.push({
      part: 'field',
      name,
      outcome: 'mapped',
      to: onto.id,
      reasons: [],
    });
  }

  // Links.
  for (const link of mine.links.values()) {
    const name = link.label.trim();
    const relationId = `${ns}:relation.${fromLocal}_${slug(name)}`;
    const chosen = choiceFor(choice, 'link', name);
    const same = target.links.get(slug(name));
    const wanted = {
      ...link,
      entity: target.entity,
      target: reLocal(link.target),
    };
    const addLink = (label: string, optional: boolean) => {
      const to = `${ns}:relation.${toLocal}_${slug(label)}`;
      const { required, ...rest } = wanted;
      emitted.push({
        ...rest,
        label,
        ...(optional ? {} : required === undefined ? {} : { required }),
      } as Member);
      ids.set(relationId, to);
      parts.push({
        part: 'link',
        name,
        outcome: 'added',
        to,
        ...(optional && link.required
          ? { reasons: ['added as optional'] }
          : {}),
      });
    };
    if (!chosen) {
      if (!same) {
        // A link added to a type that already has records is optional.
        if (link.required) {
          questions.push(
            ask('link', name, [
              `required here, but a link added to ${target.label} is optional: add it as optional or leave it out`,
            ]),
          );
          continue;
        }
        addLink(name, false);
        continue;
      }
      const reasons = linkDifferences(wanted, same);
      if (reasons.length) {
        questions.push(
          ask('link', name, [
            `${reasons.join(', ')} differ from the existing link; map to another link, add as new or leave out`,
          ]),
        );
        continue;
      }
      const to = `${ns}:relation.${toLocal}_${slug(same.label)}`;
      ids.set(relationId, to);
      parts.push({
        part: 'link',
        name,
        outcome: to === relationId ? 'same' : 'mapped',
        to,
      });
      continue;
    }
    if (chosen.kind === 'leaveOut') {
      forbidden.set(relationId, incoming);
      parts.push({ part: 'link', name, outcome: 'leftOut' });
      continue;
    }
    if (chosen.kind === 'add') {
      const label = chosen.label ?? name;
      if (target.links.has(slug(label))) {
        questions.push(
          ask('link', name, [
            `"${label}" is taken on ${target.label}: add it under another label`,
          ]),
        );
        continue;
      }
      addLink(label, true);
      continue;
    }
    const onto = [...target.links.values()].find(
      (l) => `${ns}:relation.${toLocal}_${slug(l.label)}` === chosen.to,
    );
    const reasons = onto
      ? linkDifferences(wanted, onto)
      : ['not a link of the existing type'];
    if (reasons.length) {
      questions.push(
        ask('link', name, [
          `cannot map onto ${chosen.to}: ${reasons.join(', ')}`,
        ]),
      );
      continue;
    }
    ids.set(relationId, chosen.to);
    parts.push({ part: 'link', name, outcome: 'mapped', to: chosen.to });
  }

  // Line tables: the same lines map; different lines are added under
  // another label or left out; missing lines are added.
  for (const table of mine.lineTables.values()) {
    const name = table.label.trim();
    const lineLocal = `${fromLocal}_${slug(name)}`;
    const chosen = choiceFor(choice, 'lineTable', name);
    const same = target.lineTables.get(slug(name));
    const addTable = (label: string) => {
      emitted.push({ ...table, entity: target.entity, label } as Member);
      parts.push({
        part: 'lineTable',
        name,
        outcome: 'added',
        to: `${ns}:entity.${toLocal}_${slug(label)}`,
      });
      return `${toLocal}_${slug(label)}`;
    };
    if (chosen?.kind === 'leaveOut') {
      forbidden.set(`${ns}:entity.${lineLocal}`, incoming);
      parts.push({ part: 'lineTable', name, outcome: 'leftOut' });
      lineLocals.push([lineLocal, null]);
      continue;
    }
    if (chosen?.kind === 'map') {
      questions.push(
        ask('lineTable', name, [
          'line tables map only by the same label: add as new or leave out',
        ]),
      );
      continue;
    }
    if (chosen?.kind === 'add') {
      const label = chosen.label ?? name;
      if (target.lineTables.has(slug(label))) {
        questions.push(
          ask('lineTable', name, [
            `"${label}" is taken on ${target.label}: add it under another label`,
          ]),
        );
        continue;
      }
      lineLocals.push([lineLocal, addTable(label)]);
      continue;
    }
    if (!same) {
      lineLocals.push([lineLocal, addTable(name)]);
      continue;
    }
    const reasons = lineTableDifferences(table, same);
    if (reasons.length) {
      questions.push(
        ask('lineTable', name, [
          `its ${reasons.join(', ')} differ from the existing lines: add as new or leave out`,
        ]),
      );
      continue;
    }
    parts.push({
      part: 'lineTable',
      name,
      outcome: 'same',
      to: `${ns}:entity.${toLocal}_${slug(same.label)}`,
    });
    lineLocals.push([lineLocal, `${toLocal}_${slug(same.label)}`]);
  }

  // Rules (lifecycle, open item, posting, stock and every other member that
  // names the type): the same rule is already there; a rule of the same name
  // that differs is never applied over the existing one.
  for (const [name, rule] of mine.rules) {
    const chosen = choiceFor(choice, 'rule', name);
    const rewritten = mapStrings(
      rule,
      (s) => ids.get(s) ?? reLocal(s),
    ) as Member;
    const same = target.rules.get(name);
    if (chosen?.kind === 'leaveOut') {
      parts.push({ part: 'rule', name, outcome: 'leftOut' });
      replaced.set(rule, []);
      continue;
    }
    if (chosen) {
      questions.push(
        ask('rule', name, ['a rule can only be left out or kept as it is']),
      );
      continue;
    }
    if (!same) {
      parts.push({ part: 'rule', name, outcome: 'added' });
      continue;
    }
    if (comparable(rewritten) === comparable(same)) {
      parts.push({ part: 'rule', name, outcome: 'same' });
      replaced.set(rule, []);
      continue;
    }
    questions.push(
      ask('rule', name, [
        `differs from the existing ${target.label}'s ${name}: the existing one is never changed; leave this out`,
      ]),
    );
  }
  if (mine.pricedLines !== 'null') {
    const chosen = choiceFor(choice, 'rule', 'catalog prices');
    if (mine.pricedLines === target.pricedLines)
      parts.push({ part: 'rule', name: 'catalog prices', outcome: 'same' });
    else if (chosen?.kind === 'leaveOut')
      parts.push({ part: 'rule', name: 'catalog prices', outcome: 'leftOut' });
    else
      questions.push(
        ask('rule', 'catalog prices', [
          'differ from the existing record type: leave out',
        ]),
      );
  }

  // The incoming type's own field, link and line-table members become the
  // emitted additive members; its addRecordType carries the added fields.
  const own = members.filter(
    (m) =>
      m === record ||
      (entityField(m) === mine.entity &&
        (m.kind === 'addField' ||
          m.kind === 'addLink' ||
          m.kind === 'addLineTable')),
  );
  for (const m of own) replaced.set(m, m === record ? emitted : []);
  // A line table left out: references to its lines are refused; a mapped
  // or added one carries its own local.
  return {
    plan: {
      report: { incoming, use: 'existing', entity: target.entity, parts },
      replaced,
      ids,
      forbidden,
      locals: [[fromLocal, toLocal], ...lineLocals],
    },
    questions,
  };
}

/** Rewrite an ID of one local (or a local it prefixes) to another local. */
function swapLocal(ns: string, from: string, to: string) {
  return (s: string): string => {
    const match = ID.exec(s);
    if (!match || match[1] !== ns) return s;
    const rest = match[3]!;
    return rest === from || rest.startsWith(`${from}_`)
      ? `${ns}:${match[2]!}.${to}${rest.slice(from.length)}`
      : s;
  };
}

/** A rule as recorded, for comparison: recorded-only pins removed. */
function comparable(member: Member): string {
  const prepared = preparePatchForRecording(member) as Json;
  return canonicalize(
    Object.fromEntries(Object.entries(prepared).filter(([k]) => k !== 'shape')),
  );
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
  const { namespace: ns, chain, change } = input;
  const members = flatten(change);
  const existing = existingTypes(ns, chain);
  const out: ReuseProposal[] = [];
  for (const record of members)
    if (record.kind === 'addRecordType') {
      const entity = entityOf(ns, record.label);
      const target = existing.get(entity);
      if (!target) continue;
      const reuse: RecordTypeReuse = {
        incoming: record.label.trim(),
        use: { kind: 'existing', entity },
      };
      const { plan, questions } = planExisting(
        ns,
        record,
        members,
        reuse,
        existing,
      );
      out.push({
        incoming: record.label.trim(),
        entity,
        label: target.label,
        parts: [...plan.report.parts, ...questions],
        ...(questions.length ? {} : { reuse }),
      });
    }
  return Object.freeze(out);
}
