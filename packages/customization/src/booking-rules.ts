import { createHash } from 'node:crypto';
import {
  BOOKING_AVAILABILITY_CAPABILITY,
  BOOKING_CAPABILITY,
  BookingResourceBlocks,
  BookingResourceEligibility,
  CanonicalIdSchema,
  canonicalize,
  type BookingOperationBinding,
} from '@north-star/canonical-model';
import { z } from 'zod';
import type { CustomizationPatch, SingleCustomizationPatch } from './patch.js';

const id: z.ZodType<string, string> = CanonicalIdSchema;
const blockKind = 'declareResourceBlock';
const eligibilityKind = 'declareResourceEligibility';
const anchor = z.strictObject({
  operationId: id,
  declarationRevision: id,
  slotId: id,
  slotRevision: id,
  ownerEntity: id,
  resourceEntity: id,
  ownerReadPermission: id,
  resourceReadPermission: id,
  writePermission: id,
  ownerQueryId: id,
});
const read = z.strictObject({ queryId: id, permissionId: id });
const contract = z.strictObject({
  anchors: z.array(anchor).nonempty(),
  availability: z.array(read).nonempty(),
});
const header = { targetId: id, declarationRevision: id };
const blockChoices = contract.extend({ predicate: BookingResourceBlocks });
const eligibilityChoices = contract.extend({
  candidateEntity: id,
  candidateReadPermission: id,
  relatedReadPermission: id.nullable(),
  predicate: BookingResourceEligibility,
});
export const ResourceBlockPatch = z.strictObject({
  kind: z.literal(blockKind),
  ...header,
  choices: blockChoices.nullable(),
});
export const ResourceEligibilityPatch = z
  .strictObject({
    kind: z.literal(eligibilityKind),
    ...header,
    choices: eligibilityChoices.nullable(),
  })
  .describe(
    'Match stored work to a resource. When all work values of a required condition are blank, no candidate is eligible. Related conditions are advisory.',
  );
const action = z.literal('declare');
const retire = z.literal('retire');
export const ResourceBlockDraft = z.strictObject({
  kind: z.literal(blockKind),
  resourceBlock: z.discriminatedUnion('action', [
    BookingResourceBlocks.extend({ action, resourceEntity: id }),
    z.strictObject({ action: retire, resourceEntity: id }),
  ]),
});
export const ResourceEligibilityDraft = z.strictObject({
  kind: z.literal(eligibilityKind),
  eligibility: z.discriminatedUnion('action', [
    z.strictObject({
      action,
      holdOperationId: id,
      condition: BookingResourceEligibility,
    }),
    z.strictObject({ action: retire, holdOperationId: id }),
  ]),
});

type Row = Record<string, unknown>;
type Catalog = {
  entities: readonly Row[];
  fields: readonly Row[];
  queries: readonly Row[];
  operations?: readonly Row[];
  relations?: readonly Row[];
};
type Patch =
  z.infer<typeof ResourceBlockPatch> | z.infer<typeof ResourceEligibilityPatch>;
type Bind = z.infer<typeof anchor>;
const active = (row: Row) => row.lifecycle !== 'retired';
const target = (value: unknown) => String((value as Row | undefined)?.targetId);
const plain = (q: Row) =>
  q.tier === 'q0' &&
  !q.readModel &&
  (!q.filter ||
    ((q.filter as Row).kind === 'booleanPredicate' &&
      (q.filter as Row).value === true));
const selects = (q: Row, fieldId: string) =>
  (q.selections as Row[] | undefined)?.some((s) => target(s.field) === fieldId);
const ordered = (values: string[]) => [...values].sort();
function revision(
  kind: Patch['kind'],
  targetId: string,
  choices: NonNullable<Patch['choices']>,
) {
  const digest = createHash('sha256')
    .update(canonicalize([kind, targetId, choices]))
    .digest('hex');
  return targetId.split(':')[0] + ':revision.booking_rule_' + digest;
}

export function bookingRuleTargets(source: Catalog) {
  const operations = (source.operations ?? [])
    .filter(active)
    .flatMap((op) => {
      const b = op.booking as BookingOperationBinding | undefined;
      if (!b || target((op.effect as Row)?.capability) !== BOOKING_CAPABILITY)
        return [];
      const {
        declarationRevision,
        slotId,
        slotRevision,
        ownerEntity,
        resourceEntity,
        ownerReadPermission,
        resourceReadPermission,
      } = b;
      const binding: Bind = {
        declarationRevision,
        slotId,
        slotRevision,
        ownerEntity,
        resourceEntity,
        ownerReadPermission,
        resourceReadPermission,
        operationId: String(op.operationId),
        ownerQueryId: target(op.readBack),
        writePermission: target(op.permission),
      };
      return [{ binding, b }];
    })
    .sort((a, b) => a.binding.operationId.localeCompare(b.binding.operationId));
  const queries = source.queries.filter(active);
  const availability = (entity: string) =>
    queries.filter(
      (q) =>
        target(q.sourceEntity) === entity &&
        target((q.readModel as Row | undefined)?.capability) ===
          BOOKING_AVAILABILITY_CAPABILITY,
    );
  const reads = (qs: Row[]) =>
    qs
      .map((q) => ({
        queryId: String(q.queryId),
        permissionId: target(q.permission),
      }))
      .sort((a, b) => a.queryId.localeCompare(b.queryId));
  const label = (entity: string) =>
    String(source.entities.find((e) => e.entityId === entity)?.label ?? entity);
  const scalarFields = (entity: string, qs: Row[]) =>
    source.fields
      .filter(
        (f) =>
          active(f) &&
          target(f.entity) === entity &&
          ['internal', 'public'].includes(String(f.classification)) &&
          qs.some((q) => selects(q, String(f.fieldId))) &&
          ['textFieldType', 'enumFieldType'].includes(
            String((f.fieldType as Row).kind),
          ),
      )
      .map((f) => ({
        fieldId: String(f.fieldId),
        label: String(f.label),
        type: String((f.fieldType as Row).kind),
      }));

  const blocks = [
    ...new Set(operations.map(({ b }) => b.resourceEntity)),
  ].flatMap((resourceEntity) => {
    const qs = availability(resourceEntity);
    if (!qs.length) return [];
    const ops = operations.filter(
      ({ b }) => b.resourceEntity === resourceEntity,
    );
    const current = ops.find(({ b }) => b.resourceBlocks);
    const fields = source.fields
      .filter(
        (f) =>
          active(f) &&
          target(f.entity) === resourceEntity &&
          f.presence === 'required' &&
          ['internal', 'public'].includes(String(f.classification)) &&
          (f.fieldType as Row).kind === 'enumFieldType' &&
          qs.every((q) => selects(q, String(f.fieldId))),
      )
      .map((f) => ({
        fieldId: String(f.fieldId),
        label: String(f.label),
        values: ((f.fieldType as Row).options as Row[]).map((o) => ({
          valueId: String(o.optionId),
          label: String(o.label),
        })),
      }));
    return [
      {
        resourceEntity,
        label: label(resourceEntity),
        anchors: ops.map((o) => o.binding),
        availability: reads(qs),
        fields,
        current: current?.b.resourceBlocks && {
          operationId: current.binding.operationId,
          predicate: current.b.resourceBlocks,
        },
      },
    ];
  });
  const holds = operations.filter(
    ({ b }) =>
      b.bindingVersion === 'booking.commitment/v1' && b.operation === 'hold',
  );
  const eligibility = holds.flatMap(({ binding, b }) => {
    const member = operations
      .map((o) => o.b)
      .find(
        (m) =>
          m.bindingVersion === 'booking.class/v1' &&
          m.resourceEntity === b.resourceEntity &&
          m.declarationRevision === b.declarationRevision,
      );
    const candidate =
      b.kind !== 'class'
        ? { entity: b.resourceEntity, permission: b.resourceReadPermission }
        : member?.bindingVersion === 'booking.class/v1'
          ? {
              entity: member.memberEntity,
              permission: member.memberReadPermission,
            }
          : undefined;
    if (!candidate) return [];
    const qs = availability(b.resourceEntity),
      memberQs = availability(candidate.entity);
    if (!qs.length || !memberQs.length) return [];
    const aliases = holds.filter(
      ({ b: other }) =>
        other.ownerEntity === b.ownerEntity &&
        other.resourceEntity === b.resourceEntity &&
        other.slotId === b.slotId &&
        other.kind === b.kind,
    );
    const detail = queries.filter(
      (q) =>
        plain(q) &&
        q.queryType === 'get' &&
        target(q.sourceEntity) === candidate.entity &&
        target(q.permission) === candidate.permission,
    );
    const related = (source.relations ?? [])
      .filter(
        (r) =>
          active(r) &&
          r.cardinality === 'manyToOne' &&
          r.joinEligibility === 'query' &&
          target(r.targetEntity) === candidate.entity &&
          !source.relations?.some(
            (other) =>
              active(other) &&
              other.ownership === 'parentScopedChild' &&
              other.relationId !== r.relationId &&
              target(other.sourceEntity) === target(r.sourceEntity),
          ),
      )
      .flatMap((r) =>
        queries
          .filter(
            (q) =>
              plain(q) &&
              q.queryType === 'list' &&
              target(q.sourceEntity) === target(r.sourceEntity),
          )
          .map((q) => ({
            relationId: String(r.relationId),
            queryId: String(q.queryId),
            permissionId: target(q.permission),
            label: label(target(r.sourceEntity)),
            fields: scalarFields(target(r.sourceEntity), [q]),
          })),
      );
    const ownerQuery = queries.find((q) => q.queryId === binding.ownerQueryId);
    return [
      {
        holdOperationId: binding.operationId,
        owner: label(b.ownerEntity),
        resource: label(b.resourceEntity),
        candidate: label(candidate.entity),
        candidateEntity: candidate.entity,
        candidateReadPermission: candidate.permission,
        anchors: aliases.map((o) => o.binding),
        availability: reads([...new Set([...qs, ...memberQs])]),
        workFields: scalarFields(b.ownerEntity, ownerQuery ? [ownerQuery] : []),
        fields: scalarFields(candidate.entity, detail),
        related,
        current: b.resourceEligibility,
      },
    ];
  });
  return { blocks, eligibility };
}
export type BookingRuleTargets = ReturnType<typeof bookingRuleTargets>;

function invalidBlockField(
  offer: BookingRuleTargets['blocks'][number],
  predicate: z.infer<typeof BookingResourceBlocks>,
) {
  const field = offer.fields.find((f) => f.fieldId === predicate.fieldId);
  if (!field) return predicate.fieldId;
  return predicate.values.find(
    (id) => !field.values.some((v) => v.valueId === id),
  );
}

function relatedList(
  offer: BookingRuleTargets['eligibility'][number],
  predicate: z.infer<typeof BookingResourceEligibility>,
) {
  return predicate.source === 'related'
    ? offer.related.find(
        (r) =>
          r.relationId === predicate.relationId &&
          r.queryId === predicate.queryId,
      )
    : undefined;
}
function invalidEligibilityField(
  offer: BookingRuleTargets['eligibility'][number],
  predicate: z.infer<typeof BookingResourceEligibility>,
) {
  const related = relatedList(offer, predicate);
  if (predicate.source === 'related' && !related) return predicate.relationId;
  const field = (related?.fields ?? offer.fields).find(
    (f) => f.fieldId === predicate.fieldId,
  );
  if (!field) return predicate.fieldId;
  return predicate.workFields.find(
    (id) =>
      !offer.workFields.some((f) => f.fieldId === id && f.type === field.type),
  );
}

function blockChoicesFor(
  t: BookingRuleTargets['blocks'][number],
  op: Bind,
  predicate: z.infer<typeof BookingResourceBlocks>,
) {
  return {
    anchors: [op],
    availability: t.availability,
    predicate: {
      fieldId: predicate.fieldId,
      values: ordered(predicate.values),
    },
  };
}
function eligibilityChoicesFor(
  t: BookingRuleTargets['eligibility'][number],
  predicate: z.infer<typeof BookingResourceEligibility>,
) {
  return {
    anchors: t.anchors,
    availability: t.availability,
    candidateEntity: t.candidateEntity,
    candidateReadPermission: t.candidateReadPermission,
    relatedReadPermission: relatedList(t, predicate)?.permissionId ?? null,
    predicate: { ...predicate, workFields: ordered(predicate.workFields) },
  };
}
export function draftResourceBlock(
  offers: BookingRuleTargets,
  input: unknown,
): z.infer<typeof ResourceBlockPatch> {
  const { resourceBlock: d } = ResourceBlockDraft.parse(input);
  const t = offers.blocks.find((t) => t.resourceEntity === d.resourceEntity);
  if (!t || (d.action === 'retire' ? !t.current : !!t.current))
    throw new Error(
      'Choose an offered resource with the requested rule state.',
    );
  const pred = d.action === 'retire' ? t.current!.predicate : d;
  const problem = invalidBlockField(t, pred);
  if (problem)
    throw new Error(
      'Choose an offered field and its choice value IDs. Unavailable ID: ' +
        problem,
    );
  const op =
    t.anchors.find((a) => a.operationId === t.current?.operationId) ??
    t.anchors[0]!;
  const choices = blockChoicesFor(t, op, pred);
  return {
    kind: blockKind,
    targetId: t.resourceEntity,
    declarationRevision: revision(blockKind, t.resourceEntity, choices),
    choices: d.action === 'declare' ? choices : null,
  };
}
export function draftResourceEligibility(
  offers: BookingRuleTargets,
  input: unknown,
): z.infer<typeof ResourceEligibilityPatch> {
  const { eligibility: d } = ResourceEligibilityDraft.parse(input);
  const t = offers.eligibility.find(
    (t) => t.holdOperationId === d.holdOperationId,
  );
  if (!t || (d.action === 'retire' ? !t.current : !!t.current))
    throw new Error('Choose an offered hold with the requested rule state.');
  const pred = d.action === 'declare' ? d.condition : t.current!;
  const problem = invalidEligibilityField(t, pred);
  if (problem)
    throw new Error(
      'Choose comparable fields from the work and candidate or related list. Unavailable ID: ' +
        problem,
    );
  const choices = eligibilityChoicesFor(t, pred);
  const targetId = t.anchors[0]!.operationId;
  return {
    kind: eligibilityKind,
    targetId,
    declarationRevision: revision(eligibilityKind, targetId, choices),
    choices: d.action === 'declare' ? choices : null,
  };
}

export function isBookingRule(p: SingleCustomizationPatch): p is Patch {
  return p.kind === blockKind || p.kind === eligibilityKind;
}
/** Only a retirement of this exact tenant revision releases its field and authority dependencies. */
export function retiredBookingRules(chain: readonly CustomizationPatch[]) {
  const latest = new Map<string, Patch>();
  const retired = new Set<Patch>();
  for (const change of chain)
    for (const p of change.kind === 'changeSet' ? change.patches : [change]) {
      if (!isBookingRule(p)) continue;
      const key = p.kind + '/' + p.targetId,
        prior = latest.get(key);
      if (
        !p.choices &&
        prior?.choices &&
        prior.declarationRevision === p.declarationRevision
      )
        retired.add(prior);
      latest.set(key, p);
    }
  return retired;
}

export function applyBookingRule(
  authored: Row,
  p: Patch,
  previous: readonly SingleCustomizationPatch[],
  retired: boolean,
): string | null {
  const prior = previous.findLast(
    (a): a is Patch =>
      a.kind === p.kind && isBookingRule(a) && a.targetId === p.targetId,
  );
  if (!p.choices)
    return prior?.choices && prior.declarationRevision === p.declarationRevision
      ? null
      : p.declarationRevision;
  if (
    prior?.choices ||
    revision(p.kind, p.targetId, p.choices) !== p.declarationRevision
  )
    return p.declarationRevision;
  if (retired) return null;
  const offers = bookingRuleTargets(authored as unknown as Catalog);
  if (p.kind === blockKind) {
    const t = offers.blocks.find((t) => t.resourceEntity === p.targetId);
    if (!t || t.current) return p.targetId;
    const op = t.anchors.find(
      (a) => a.operationId === p.choices!.anchors[0]!.operationId,
    );
    if (!op) return p.choices.anchors[0]!.operationId;
    const pred = p.choices.predicate;
    const problem = invalidBlockField(t, pred);
    if (problem) return problem;
    if (canonicalize(blockChoicesFor(t, op, pred)) !== canonicalize(p.choices))
      return op.operationId;
  } else {
    const t = offers.eligibility.find((t) => t.holdOperationId === p.targetId);
    if (!t || t.current) return p.targetId;
    const pred = p.choices.predicate;
    if (t.anchors[0]!.operationId !== p.targetId) return p.targetId;
    const problem = invalidEligibilityField(t, pred);
    if (problem) return problem;
    if (
      canonicalize(eligibilityChoicesFor(t, pred)) !== canonicalize(p.choices)
    )
      return p.targetId;
  }
  const ops = authored.operations as Row[];
  for (const { operationId } of p.choices.anchors) {
    const binding = ops.find((op) => op.operationId === operationId)!
      .booking as Row;
    binding[p.kind === blockKind ? 'resourceBlocks' : 'resourceEligibility'] =
      p.choices.predicate;
  }
  return null;
}
