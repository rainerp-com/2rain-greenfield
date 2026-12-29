import { followsRole } from '../../canonical-model/src/booking-kind.js';
import { createHash } from 'node:crypto';
import {
  BOOKING_AVAILABILITY_CAPABILITY,
  BOOKING_CAPABILITY,
  BookingResourceBlocks,
  BookingResourceEligibility,
  BookingResourcePlan,
  CanonicalIdSchema,
  canonicalize,
  type BookingOperationBinding,
} from '@north-star/canonical-model';
import { z } from 'zod';
import type { CustomizationPatch, SingleCustomizationPatch } from './patch.js';
import { bookingAvailabilitySelectionId } from './booking-slot.js';
import { firstWord, takeOffBookingRule } from './booking-take-off.js';
import {
  askedStep,
  asksWhoHas,
  keepsQuestion,
  liveMoveSteps,
} from './linked-step.js';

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
/**
 * RESOURCE-ALLOCATION-1 (review fix): the block member is widened with a
 * resource's `plan` (working calendar, days off, capacity, overbooking;
 * BookingResourcePlan). A status block alone keeps its bytes.
 */
/**
 * BOOKING-EDGES-1 (round 6): a status that stops bookings decides what a
 * linked step means for who has the resource. For each action that already
 * does a step between two of these statuses, the owner's answer: does its
 * record still have the resource afterwards? Absent in a rule made before.
 */
const stepAnswers = z
  .array(
    z.strictObject({
      entity: id,
      action: z.string().trim().min(1).max(80),
      link: id,
      keeps: z.boolean(),
    }),
  )
  .min(1)
  .max(60);
export type StepAnswer = z.infer<typeof stepAnswers>[number];
const blockChoices = contract
  .extend({
    predicate: BookingResourceBlocks.optional(),
    plan: BookingResourcePlan.optional(),
    steps: stepAnswers.optional(),
  })
  .refine(
    (c) => c.predicate !== undefined || c.plan !== undefined,
    'A resource rule names a blocking status or a plan.',
  );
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
    z.strictObject({
      action,
      resourceEntity: id,
      /** A required choice field (or the state) and the values that block. */
      fieldId: id.optional(),
      values: BookingResourceBlocks.shape.values.optional(),
      /** HIRE-RIGHT-1: of `values`, those that let a booking for later be
       * made; the hand-over still waits. */
      later: BookingResourceBlocks.shape.later,
      /** RESOURCE-ALLOCATION-1: working hours, days off, capacity, overbooking. */
      plan: BookingResourcePlan.optional(),
      /** The answer for each listed step that asks (`steps` of the resource). */
      steps: stepAnswers.optional(),
    }),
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
  stateMachines?: readonly Row[];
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
  // The answers for steps in use are not part of a rule's identity: a later
  // step changes who asks, and taking the rule off must still name it.
  const identity = { ...choices } as Row;
  delete identity.steps;
  const digest = createHash('sha256')
    .update(canonicalize([kind, targetId, identity]))
    .digest('hex');
  return targetId.split(':')[0] + ':revision.booking_rule_' + digest;
}

/** Why a status is not offered for later bookings. */
export const LATER_NOT_OFFERED = (status: string) =>
  `“${status}” cannot be booked for later: no action leads out of it, so what is in it stays there.`;

/**
 * HIRE-RIGHT-1: the stages a unit can come back from. One without a way out
 * ("written off") keeps it for good, so nothing is booked on it for later;
 * which of the others really pass is the owner's to say. A choice field has no
 * ways out to look at, so it offers none.
 */
function passingStates(source: Catalog, resourceEntity: string): string[] {
  return (source.stateMachines ?? [])
    .filter((m) => active(m) && target(m.entity) === resourceEntity)
    .flatMap((m) => {
      const left = new Set(
        ((m.transitions ?? []) as Row[])
          .filter(active)
          .map((move) => target(move.fromState)),
      );
      return (m.states as Row[])
        .map((state) => String(state.stateId))
        .filter((state) => left.has(state));
    });
}

/** The materialized state field of a lifecycle (apply/lifecycle.ts). */
export function lifecycleStateField(machineId: string) {
  const [namespace, local] = machineId.split(':');
  return `${namespace}:derived_state_field.${local}`;
}

/**
 * RESOURCE-ALLOCATION-1 (review fix): record types that can keep a resource's
 * days off: a link to the resource and two date fields (from, to), each
 * offered with its label. Whole days in the business time zone.
 */
function timeOffSources(source: Catalog, resourceEntity: string) {
  const label = (entity: string) =>
    String(source.entities.find((e) => e.entityId === entity)?.label ?? entity);
  return (source.relations ?? [])
    .filter(
      (r) =>
        active(r) &&
        r.cardinality === 'manyToOne' &&
        target(r.targetEntity) === resourceEntity &&
        target(r.sourceEntity) !== resourceEntity,
    )
    .flatMap((r) => {
      const entityId = target(r.sourceEntity);
      const dates = source.fields
        .filter(
          (f) =>
            active(f) &&
            target(f.entity) === entityId &&
            (f.fieldType as Row).kind === 'dateFieldType',
        )
        .map((f) => ({ fieldId: String(f.fieldId), label: String(f.label) }));
      return dates.length >= 2
        ? [
            {
              entityId,
              label: label(entityId),
              relationId: String(r.relationId),
              dates,
            },
          ]
        : [];
    });
}

/** The live steps that move a record of this type, whose meaning its rule
 * decides. `answered`: the present rule asks about it, and this is its answer. */
function blockSteps(source: Catalog, resourceEntity: string) {
  return liveMoveSteps(source)
    .filter((step) => step.targetEntityId === resourceEntity && !step.cancels)
    .map((step) => ({
      entity: step.entity,
      record: step.record,
      action: step.action,
      link: step.link,
      operationLabel: step.operationLabel,
      target: step.target,
      from: step.edge.from,
      to: step.edge.to,
      ...(asksWhoHas(step) ? { answered: step.keeps } : {}),
      laterFrom: step.laterFrom,
    }));
}
type BlockStep = ReturnType<typeof blockSteps>[number];

/** The steps a rule with these statuses must have an answer for. */
export function askedByBlock(
  { steps }: { readonly steps: readonly BlockStep[] },
  predicate: { readonly values: readonly string[] } | undefined,
): readonly BlockStep[] {
  const stopped = new Set(predicate?.values ?? []);
  return steps.filter((s) => stopped.has(s.from) && stopped.has(s.to));
}
/** What is proposed for a step the new list asks about: that its record keeps
 * the resource, only when a later action of it moves it on from a stage of
 * that very list. */
export const proposesToKeep = (
  { laterFrom }: Pick<BlockStep, 'laterFrom'>,
  predicate: { readonly values: readonly string[] } | undefined,
): boolean => laterFrom.some((from) => predicate?.values.includes(from));
const answers = (
  a: Pick<StepAnswer, 'entity' | 'action' | 'link'>,
  b: typeof a,
) =>
  a.entity === b.entity &&
  a.link === b.link &&
  a.action.trim().toLowerCase() === b.action.trim().toLowerCase();

/** The answers of a rule: given now, or as the live rule already has them.
 * A step without one stops the change, by name. */
function answersFor(
  t: { readonly label: string; readonly steps: readonly BlockStep[] },
  predicate: z.infer<typeof BookingResourceBlocks> | undefined,
  given: readonly StepAnswer[] = [],
): StepAnswer[] | undefined {
  const asked = askedByBlock(t, predicate);
  const idle = given.find((g) => !asked.some((step) => answers(g, step)));
  if (idle)
    throw new Error(
      `“${idle.action}” does not go between two of the stages in which ${t.label} cannot be booked, so there is nothing to say about who has the ${t.label} afterwards.`,
    );
  const open = asked.filter(
    (step) =>
      step.answered === undefined && !given.some((g) => answers(g, step)),
  );
  if (open.length) throw new Error(unansweredSteps(t.label, open));
  return asked.length
    ? asked
        .map((step) => ({
          entity: step.entity,
          action: step.action,
          link: step.link,
          keeps:
            given.find((g) => answers(g, step))?.keeps ??
            step.answered === true,
        }))
        .sort((a, b) =>
          `${a.entity} ${a.action} ${a.link}`.localeCompare(
            `${b.entity} ${b.action} ${b.link}`,
          ),
        )
    : undefined;
}

export const unansweredSteps = (
  label: string,
  steps: readonly Parameters<typeof askedStep>[0][],
) =>
  `This changes what ${steps.length === 1 ? 'an action' : 'some actions'} in use ${steps.length === 1 ? 'does' : 'do'}: ${steps.map(askedStep).join('; ')}. ${steps.length === 1 ? 'It goes' : 'Each goes'} between two stages in which ${label} cannot be booked. Say yes or no for ${steps.length === 1 ? 'it' : 'each'}. ${keepsQuestion(label)}`;

export function bookingRuleTargets(source: Catalog) {
  const operations = (source.operations ?? [])
    .filter(active)
    .flatMap((op) => {
      const b = op.booking as BookingOperationBinding | undefined;
      // X17-S4b1 (§2.4, amendment 9): an exact-set root carries no rule, so
      // it is never a block or eligibility anchor; its members are.
      if (
        !b ||
        target((op.effect as Row)?.capability) !== BOOKING_CAPABILITY ||
        b.bindingVersion === 'booking.exactSet/v1'
      )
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

  // UNIT-DOWN-1. A block reads a required choice field or, from G1, the
  // record type's lifecycle state (a required enum once materialized, v5+).
  const blockFields = (entity: string, readers: Row[] | null) => [
    ...source.fields
      .filter(
        (f) =>
          active(f) &&
          target(f.entity) === entity &&
          f.presence === 'required' &&
          ['internal', 'public'].includes(String(f.classification)) &&
          (f.fieldType as Row).kind === 'enumFieldType' &&
          (readers ?? []).every((q) => selects(q, String(f.fieldId))),
      )
      .map((f) => ({
        fieldId: String(f.fieldId),
        label: String(f.label),
        values: ((f.fieldType as Row).options as Row[]).map((o) => ({
          valueId: String(o.optionId),
          label: String(o.label),
        })),
      })),
    ...(source.stateMachines ?? [])
      .filter((m) => active(m) && target(m.entity) === entity)
      .map((m) => ({
        fieldId: lifecycleStateField(String(m.machineId)),
        label: 'State',
        values: (m.states as Row[]).map((state) => ({
          valueId: String(state.stateId),
          label: String(state.label),
        })),
      }))
      .filter((f) => (readers ?? []).every((q) => selects(q, f.fieldId))),
  ];
  // A unit's availability reads grow a missing selection when its block is
  // applied (G2), so a field added after the role is offered too.
  const units = [
    ...new Set(operations.map(({ b }) => b.resourceEntity)),
  ].flatMap((resourceEntity) => {
    const qs = availability(resourceEntity);
    if (!qs.length) return [];
    const ops = operations.filter(
      ({ b }) => b.resourceEntity === resourceEntity,
    );
    // The rule's anchor is the operation carrying its status block, else
    // (a plan alone) the Hold carrying the plan; the plan is read from a
    // unit Hold either way (every unit Hold carries it).
    const planned = ops.find(
      ({ b }) =>
        b.bindingVersion === 'booking.commitment/v1' &&
        b.resourcePlan &&
        !b.overbook,
    );
    const current = ops.find(({ b }) => b.resourceBlocks) ?? planned;
    const plan =
      planned?.b.bindingVersion === 'booking.commitment/v1'
        ? planned.b.resourcePlan
        : undefined;
    return [
      {
        resourceEntity,
        steps: blockSteps(source, resourceEntity),
        carrier: 'resourceBlocks' as const,
        label: label(resourceEntity),
        anchors: ops.map((o) => o.binding),
        availability: reads(qs),
        fields: blockFields(resourceEntity, null),
        // RESOURCE-ALLOCATION-1 (review fix): what a plan can use. A plan
        // alone is anchored on the first unit Hold (it carries the plan).
        planAnchor: ops.find(
          ({ b }) =>
            b.bindingVersion === 'booking.commitment/v1' &&
            b.operation === 'hold' &&
            b.kind === 'unit' &&
            !b.overbook,
        )?.binding.operationId,
        canPlan: ops.some(
          ({ b }) =>
            b.bindingVersion === 'booking.commitment/v1' &&
            b.operation === 'hold' &&
            b.kind === 'unit',
        ),
        // HIRE-RIGHT-1: only where every booking names the one it takes.
        laterValues: ops.every(({ b }) => b.kind === 'unit')
          ? passingStates(source, resourceEntity)
          : [],
        capacityFields: source.fields
          .filter(
            (f) =>
              active(f) &&
              target(f.entity) === resourceEntity &&
              (f.fieldType as Row).kind === 'integerFieldType',
          )
          .map((f) => ({ fieldId: String(f.fieldId), label: String(f.label) })),
        timeOffSources: timeOffSources(source, resourceEntity),
        current: current && {
          operationId: current.binding.operationId,
          ...(current.b.resourceBlocks && {
            predicate: current.b.resourceBlocks,
          }),
          ...(plan && { plan }),
        },
      },
    ];
  });
  // G4 (OR-1): a class-only member needs no availability query. Its status
  // is read inside the solver under the member's Q0 get grant, which must
  // select the field. A member type that is also booked by named record uses
  // the unit block above, which the class solver already reads.
  const members = [
    ...new Set(
      operations.flatMap(({ b }) =>
        b.bindingVersion === 'booking.class/v1' ? [b.memberEntity] : [],
      ),
    ),
  ]
    .filter((m) => !units.some((u) => u.resourceEntity === m))
    .flatMap((memberEntity) => {
      const ops = operations.filter(
        ({ b }) =>
          b.bindingVersion === 'booking.class/v1' &&
          b.memberEntity === memberEntity,
      );
      const permissions = new Set(
        ops.map(({ b }) =>
          b.bindingVersion === 'booking.class/v1' ? b.memberReadPermission : '',
        ),
      );
      const gets = queries.filter(
        (q) =>
          plain(q) &&
          q.queryType === 'get' &&
          target(q.sourceEntity) === memberEntity &&
          permissions.has(target(q.permission)),
      );
      if (!gets.length) return [];
      const current = ops.find(
        ({ b }) => b.bindingVersion === 'booking.class/v1' && b.memberBlocks,
      );
      return [
        {
          resourceEntity: memberEntity,
          steps: blockSteps(source, memberEntity),
          carrier: 'memberBlocks' as const,
          label: label(memberEntity),
          anchors: ops.map((o) => o.binding),
          availability: reads(gets),
          fields: blockFields(memberEntity, gets),
          // A class member carries no plan (named resources only).
          planAnchor: undefined as string | undefined,
          canPlan: false,
          laterValues: [] as string[],
          capacityFields: [] as { fieldId: string; label: string }[],
          timeOffSources: [] as ReturnType<typeof timeOffSources>,
          current:
            current?.b.bindingVersion === 'booking.class/v1' &&
            current.b.memberBlocks
              ? {
                  operationId: current.binding.operationId,
                  predicate: current.b.memberBlocks,
                }
              : undefined,
        },
      ];
    });
  const blocks = [...units, ...members];
  const holds = operations.filter(
    ({ b }) =>
      b.bindingVersion === 'booking.commitment/v1' &&
      b.operation === 'hold' &&
      !followsRole(source, b),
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
  // G3: the drafter names why an optional choice field is not offered.
  const optionalChoices = source.fields
    .filter(
      (f) =>
        active(f) &&
        f.presence !== 'required' &&
        (f.fieldType as Row).kind === 'enumFieldType',
    )
    .map((f) => ({
      fieldId: String(f.fieldId),
      entity: target(f.entity),
      label: String(f.label),
    }));
  return { blocks, eligibility, optionalChoices };
}
export type BookingRuleTargets = ReturnType<typeof bookingRuleTargets>;

function invalidBlockField(
  offer: BookingRuleTargets['blocks'][number],
  predicate: z.infer<typeof BookingResourceBlocks>,
) {
  const field = offer.fields.find((f) => f.fieldId === predicate.fieldId);
  if (!field) return predicate.fieldId;
  return [...predicate.values, ...(predicate.later ?? [])].find(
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
  predicate: z.infer<typeof BookingResourceBlocks> | undefined,
  plan?: z.infer<typeof BookingResourcePlan>,
  steps?: readonly StepAnswer[],
) {
  return {
    anchors: [op],
    availability: t.availability,
    ...(predicate && {
      predicate: {
        fieldId: predicate.fieldId,
        values: ordered(predicate.values),
        ...(predicate.later && { later: ordered(predicate.later) }),
      },
    }),
    ...(plan && { plan }),
    ...(steps?.length && { steps: [...steps] }),
  };
}

/** The first plan choice the resource cannot use, or undefined. */
function invalidPlan(
  t: BookingRuleTargets['blocks'][number],
  plan: z.infer<typeof BookingResourcePlan>,
): string | undefined {
  if (!t.canPlan) return t.resourceEntity;
  if (
    plan.capacityFieldId &&
    !t.capacityFields.some((f) => f.fieldId === plan.capacityFieldId)
  )
    return plan.capacityFieldId;
  if (plan.overbook && !plan.capacityFieldId) return 'overbook';
  const off = plan.timeOff;
  if (off) {
    const source = t.timeOffSources.find(
      (x) => x.entityId === off.entityId && x.relationId === off.relationId,
    );
    if (!source) return off.relationId;
    for (const f of [off.fromFieldId, off.toFieldId])
      if (!source.dates.some((d) => d.fieldId === f)) return f;
    if (off.fromFieldId === off.toFieldId) return off.toFieldId;
  }
  return undefined;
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
  const pred: z.infer<typeof BookingResourceBlocks> | undefined =
    d.action === 'retire'
      ? t.current!.predicate
      : d.fieldId !== undefined || d.values !== undefined
        ? BookingResourceBlocks.parse({
            fieldId: d.fieldId,
            values: d.values,
            ...(d.later && { later: d.later }),
          })
        : undefined;
  const plan =
    d.action === 'retire'
      ? (t.current as { plan?: z.infer<typeof BookingResourcePlan> }).plan
      : d.plan;
  if (!pred && !plan)
    throw new Error(
      `Say what makes ${t.label} unavailable: a status, working hours, days off or a capacity.`,
    );
  const planProblem = plan && invalidPlan(t, plan);
  if (planProblem)
    throw new Error(
      `${t.label} cannot use that plan: choose working days and hours, a listed days-off record type with its link and two dates, or a listed whole-number field as its capacity (overbooking needs a capacity). Unavailable: ${planProblem}`,
    );
  const problem = pred ? invalidBlockField(t, pred) : undefined;
  const optional =
    pred && problem === pred.fieldId
      ? offers.optionalChoices?.find(
          (f) => f.fieldId === pred.fieldId && f.entity === t.resourceEntity,
        )
      : undefined;
  if (optional)
    throw new Error(
      `${optional.label} can be left empty, so it cannot decide whether ${t.label} is down. Make it required, or use ${t.label}'s status.`,
    );
  if (pred?.later && d.action === 'declare') {
    const lasting = pred.later.find((v) => !t.laterValues.includes(v));
    if (lasting !== undefined) {
      const name =
        t.fields.flatMap((f) => f.values).find((v) => v.valueId === lasting)
          ?.label ?? 'That';
      throw new Error(LATER_NOT_OFFERED(name));
    }
  }
  if (problem)
    throw new Error(
      'Choose an offered field and its choice value IDs. Unavailable ID: ' +
        problem,
    );
  const op =
    t.anchors.find((a) => a.operationId === t.current?.operationId) ??
    (pred
      ? undefined
      : t.anchors.find((a) => a.operationId === t.planAnchor)) ??
    t.anchors[0]!;
  const choices = blockChoicesFor(
    t,
    op,
    pred,
    plan,
    d.action === 'retire' ? undefined : answersFor(t, pred, d.steps),
  );
  return {
    kind: blockKind,
    targetId: t.resourceEntity,
    declarationRevision: revision(blockKind, t.resourceEntity, choices),
    choices: d.action === 'declare' ? choices : null,
  };
}
/**
 * RESOURCE-ALLOCATION-1 (review fix): the "When is {resource} available?"
 * form. A resource's status block and its plan are one rule, so a new plan
 * (or none) retires the current rule and declares it again in the same
 * change, keeping the status block on its own anchor. `plan` undefined takes
 * the plan off: the status block stays, or the rule is retired when there is
 * none.
 */
export function draftResourcePlanChange(
  offers: BookingRuleTargets,
  resourceEntity: string,
  plan: z.infer<typeof BookingResourcePlan> | undefined,
): z.infer<typeof ResourceBlockPatch>[] {
  return draftResourceRuleChange(offers, resourceEntity, (current) => ({
    predicate: current?.predicate,
    plan,
  }));
}

/**
 * BOOKING-EDGES-1 (round 6): "When can {resource} not be booked?": the status
 * block alone, its plan kept. A live step whose meaning the new list leaves
 * open needs `steps` (askedByBlock lists them); one that asked before keeps
 * its answer unless a new one is given, so an answer is changed here too.
 */
export function draftResourceStatusChange(
  offers: BookingRuleTargets,
  resourceEntity: string,
  predicate: z.infer<typeof BookingResourceBlocks> | undefined,
  steps?: readonly StepAnswer[],
): z.infer<typeof ResourceBlockPatch>[] {
  return draftResourceRuleChange(
    offers,
    resourceEntity,
    (current) => ({ predicate, plan: current?.plan }),
    steps,
  );
}

interface RuleTerms {
  readonly predicate?: z.infer<typeof BookingResourceBlocks> | undefined;
  readonly plan?: z.infer<typeof BookingResourcePlan> | undefined;
}
function draftResourceRuleChange(
  offers: BookingRuleTargets,
  resourceEntity: string,
  next: (current: RuleTerms | undefined) => RuleTerms,
  steps?: readonly StepAnswer[],
): z.infer<typeof ResourceBlockPatch>[] {
  const t = offers.blocks.find((b) => b.resourceEntity === resourceEntity);
  if (!t) throw new Error('Choose an offered resource.');
  const current = t.current as
    (RuleTerms & { readonly operationId: string }) | undefined;
  const { predicate, plan } = next(current);
  if (!current && !plan && !predicate)
    throw new Error(`${t.label} has no availability rule to retire.`);
  const declare = (targets: BookingRuleTargets) =>
    draftResourceBlock(targets, {
      kind: blockKind,
      resourceBlock: {
        action: 'declare',
        resourceEntity,
        ...(predicate && {
          fieldId: predicate.fieldId,
          values: [...predicate.values],
          ...(predicate.later && { later: [...predicate.later] }),
        }),
        ...(plan && { plan }),
        ...(steps?.length && { steps: [...steps] }),
      },
    });
  if (!current) return [declare(offers)];
  const retired = draftResourceBlock(offers, {
    kind: blockKind,
    resourceBlock: { action: 'retire', resourceEntity },
  });
  if (!plan && !predicate) return [retired];
  // The declaration again, as if the rule were already retired; the status
  // block keeps the anchor it had.
  const anchors = [
    ...t.anchors.filter((a) => a.operationId === current.operationId),
    ...t.anchors.filter((a) => a.operationId !== current.operationId),
  ];
  const free = {
    ...offers,
    blocks: offers.blocks.map((b) =>
      b === t ? { ...b, current: undefined, anchors } : b,
    ),
  } as BookingRuleTargets;
  return [retired, declare(free)];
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
  if (!p.choices) {
    if (!prior?.choices || prior.declarationRevision !== p.declarationRevision)
      return p.declarationRevision;
    takeOffBookingRule(authored, prior as never, previous);
    if ('steps' in prior.choices)
      for (const answer of prior.choices.steps ?? [])
        saySteps(authored, answer, (operation) =>
          firstWord(answer, operation, previous),
        );
    return null;
  }
  if (
    prior?.choices ||
    revision(p.kind, p.targetId, p.choices) !== p.declarationRevision
  )
    return p.declarationRevision;
  if (retired) {
    // RESOURCE-ALLOCATION-1 (review fix): a retired plan stamps nothing,
    // but an Overbook action it minted is retired, never dropped: its
    // operation and permission stay in the catalog with lifecycle 'retired'
    // (a later plan with overbooking brings them back).
    if (p.kind === blockKind && p.choices.plan?.overbook)
      retireOverbookTwins(authored, p.targetId, p.choices.plan);
    return null;
  }
  const source = authored as unknown as Catalog;
  if (p.kind === blockKind) {
    // W3 (A11 iii): losing the anchor never frees a unit. On replay the only
    // way an applied rule's anchor is gone is the removal of the role or
    // class that carries it, which is refused here in plain words.
    const anchor = p.choices.anchors[0]!;
    if (
      !(source.operations ?? []).some(
        (op) => active(op) && op.operationId === anchor.operationId,
      )
    ) {
      const name = (entity: string) =>
        String(
          source.entities.find((e) => e.entityId === entity)?.label ?? entity,
        );
      return `The booking of ${name(anchor.resourceEntity)} carries the rule that blocks ${name(p.targetId)}. Remove that rule first, then remove the booking.`;
    }
  }
  const offers = bookingRuleTargets(source);
  if (p.kind === blockKind) {
    const t = offers.blocks.find((t) => t.resourceEntity === p.targetId);
    if (!t || t.current) return p.targetId;
    const op = t.anchors.find(
      (a) => a.operationId === p.choices!.anchors[0]!.operationId,
    );
    if (!op) return p.choices.anchors[0]!.operationId;
    const pred = p.choices.predicate;
    const problem = pred ? invalidBlockField(t, pred) : undefined;
    if (problem) return problem;
    const planProblem = p.choices.plan && invalidPlan(t, p.choices.plan);
    if (planProblem) return planProblem;
    const { steps } = p.choices;
    if (
      canonicalize(blockChoicesFor(t, op, pred, p.choices.plan, steps)) !==
      canonicalize(p.choices)
    )
      return op.operationId;
    try {
      // An answer names a step that asks; one that is missing is refused
      // where the change is saved (`undecidedSteps`), never on a replay.
      if (steps) answersFor({ ...t, steps: answeredAll(t.steps) }, pred, steps);
    } catch (error) {
      return (error as Error).message;
    }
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
  const carrier =
    p.kind !== blockKind
      ? 'resourceEligibility'
      : offers.blocks.find((t) => t.resourceEntity === p.targetId)!.carrier;
  const predicate = p.choices.predicate;
  if (predicate) {
    for (const { operationId } of p.choices.anchors) {
      const binding = ops.find((op) => op.operationId === operationId)!
        .booking as Row;
      binding[carrier] = predicate;
    }
    if (carrier === 'resourceBlocks')
      growAvailability(authored, p.targetId, predicate.fieldId);
    if ('steps' in p.choices)
      for (const answer of p.choices.steps ?? []) saySteps(authored, answer);
  }
  if ('plan' in p.choices && p.choices.plan)
    return applyResourcePlan(authored, p.targetId, p.choices.plan);
  return null;
}

const answeredAll = (steps: readonly BlockStep[]) =>
  steps.map((step) => ({ ...step, answered: step.answered ?? false }));
/**
 * The owner's word on the step of one action: it says `keeps`, or nothing.
 * `before` is asked instead when a rule is taken off (undefined: leave it).
 */
export function saySteps(
  authored: Row,
  said: StepAnswer,
  before?: (operation: unknown) => boolean | undefined,
) {
  for (const machine of authored.stateMachines as Row[]) {
    if (!active(machine) || target(machine.entity) !== said.entity) continue;
    for (const move of machine.transitions as Row[])
      if (answers({ ...said, action: String(move.label) }, said))
        for (const step of (move.linkedSteps ?? []) as Row[]) {
          // STEPS-1: a hand-over over the same link says nothing of it.
          if (step.operationKind !== 'move' || step.relationId !== said.link)
            continue;
          const answer = {
            keeps: before ? before(step.operationId) : said.keeps,
          };
          if (answer.keeps === undefined) continue;
          delete step.keeps;
          if (answer.keeps) step.keeps = true;
        }
  }
}

/**
 * The steps a change of the rules leaves unsaid: they go between two stages
 * that stop bookings since this change, and neither the rule nor the action's
 * own change says who has the resource afterwards. One that was so before the
 * change is as it was: a live design is never in the way.
 */
export function undecidedSteps(
  before: ReadonlySet<string>,
  authored: unknown,
  p: Patch,
): string | null {
  if (p.kind !== blockKind || !p.choices?.predicate) return null;
  const given = p.choices.steps ?? [];
  const open = liveMoveSteps(authored).filter(
    (step) =>
      step.targetEntityId === p.targetId &&
      asksWhoHas(step) &&
      !before.has(stepKey(step)) &&
      !given.some((g) => answers(g, step)),
  );
  return open.length ? unansweredSteps(open[0]!.target, open) : null;
}
const stepKey = (step: { stepId: string; operation: string }) =>
  `${step.stepId} ${step.operation}`;
/** The steps that ask in this design, whether or not anybody was asked. */
export const askingSteps = (authored: unknown): ReadonlySet<string> =>
  new Set(
    liveMoveSteps(authored)
      .filter((step) => asksWhoHas(step))
      .map(stepKey),
  );

/**
 * RESOURCE-ALLOCATION-1 (review fix): the plan rides every unit Hold of the
 * resource type (the booking writer reads it from each booking row,
 * migration 0197). With `overbook`, each such Hold gains an Overbook twin:
 * the same binding with `overbook: true`, under its own permission (a copy of
 * the owner's edit permission). Customize grants it to no role; an owner
 * grants it to the people who may overbook.
 */
function applyResourcePlan(
  authored: Row,
  resourceEntity: string,
  plan: z.infer<typeof BookingResourcePlan>,
): string | null {
  const holds = planHolds(authored, resourceEntity);
  if (!holds.length) return resourceEntity;
  for (const hold of holds) {
    (hold.booking as Row).resourcePlan = JSON.parse(
      JSON.stringify(plan),
    ) as Row;
    if (!plan.overbook) continue;
    const problem = placeOverbookTwin(authored, hold, plan, 'active');
    if (problem) return problem;
  }
  return null;
}

/** Every active unit Hold of the resource type (never an Overbook twin). */
function planHolds(authored: Row, resourceEntity: string) {
  return (authored.operations as Row[]).filter((op) => {
    const b = op.booking as Row | undefined;
    return (
      active(op) &&
      b?.bindingVersion === 'booking.commitment/v1' &&
      b.operation === 'hold' &&
      b.kind === 'unit' &&
      b.resourceEntity === resourceEntity &&
      b.overbook === undefined
    );
  });
}

/** The Overbook twins a retired plan minted, their operations written with
 * lifecycle 'retired'. */
function retireOverbookTwins(
  authored: Row,
  resourceEntity: string,
  plan: z.infer<typeof BookingResourcePlan>,
) {
  for (const hold of planHolds(authored, resourceEntity))
    placeOverbookTwin(authored, hold, plan, 'retired');
}

/**
 * The Hold's Overbook twin and its permission. An active twin brings back a
 * retired one in place (a plan retired, then declared again with
 * overbooking); a retired twin is written only where none exists.
 */
function placeOverbookTwin(
  authored: Row,
  hold: Row,
  plan: z.infer<typeof BookingResourcePlan>,
  lifecycle: 'active' | 'retired',
): string | null {
  const ops = authored.operations as Row[];
  const permissions = authored.permissions as Row[];
  const operationId = String(hold.operationId) + '_overbook';
  const permissionId =
    String(hold.operationId).replace(':operation.', ':permission.') +
    '_overbook';
  const opIndex = ops.findIndex((op) => op.operationId === operationId);
  const permissionIndex = permissions.findIndex(
    (x) => x.permissionId === permissionId,
  );
  if (lifecycle === 'retired') {
    if (opIndex >= 0 || permissionIndex >= 0) return null;
  } else if (
    (opIndex >= 0 && active(ops[opIndex]!)) ||
    (permissionIndex >= 0 && opIndex < 0)
  )
    return operationId;
  const write = permissions.find(
    (x) => active(x) && x.permissionId === target(hold.permission),
  );
  if (!write) return lifecycle === 'retired' ? null : target(hold.permission);
  const role = String(hold.label ?? '').replace(/^Hold /u, '');
  // The permission stays active under a retired twin, as a retired booking
  // set's roots keep theirs: a booking operation, retired too, names an
  // active edit permission of its owner (bookingDeclarationProblem). No
  // active operation uses it, and "every permission" never includes it.
  const permission = { ...write, permissionId, label: 'Overbook ' + role };
  const operation = {
    ...(JSON.parse(JSON.stringify(hold)) as Row),
    operationId,
    label: 'Overbook ' + role,
    permission: { ...(hold.permission as Row), targetId: permissionId },
    // A person confirms an overbooking (it exceeds the capacity).
    confirmation: 'humanRequired',
    booking: {
      ...(JSON.parse(JSON.stringify(hold.booking)) as Row),
      resourcePlan: JSON.parse(JSON.stringify(plan)) as Row,
      overbook: true,
    },
    ...(lifecycle === 'retired' ? { lifecycle } : {}),
  };
  if (permissionIndex >= 0) permissions[permissionIndex] = permission;
  else permissions.push(permission);
  if (opIndex >= 0) ops[opIndex] = operation;
  else ops.push(operation);
  return null;
}

/** G2: the one sanctioned growth of a minted availability read. A unit block
 * reads its field through every availability query of the unit, so a field
 * declared after the role (or a lifecycle state, which lifecycle never adds
 * to a read-model query) gets one selection there. `availabilityIntact`
 * compares permission, scope and read model, never selections. */
function growAvailability(authored: Row, entity: string, fieldId: string) {
  for (const q of authored.queries as Row[]) {
    if (
      !active(q) ||
      target(q.sourceEntity) !== entity ||
      target((q.readModel as Row | undefined)?.capability) !==
        BOOKING_AVAILABILITY_CAPABILITY ||
      selects(q, fieldId)
    )
      continue;
    const selections = ((q.selections as Row[] | undefined) ?? []).slice();
    const taken = new Set(selections.map((x) => String(x.selectionId)));
    let index = selections.length;
    while (taken.has(bookingAvailabilitySelectionId(entity, index))) index++;
    selections.push({
      field: {
        kind: 'fieldReference',
        schemaVersion: String(q.schemaVersion ?? 'v6'),
        targetId: fieldId,
      },
      kind: 'querySelection',
      orderKey:
        Math.max(0, ...selections.map((x) => Number(x.orderKey ?? 0))) + 10,
      schemaVersion: String(q.schemaVersion ?? 'v6'),
      selectionId: bookingAvailabilitySelectionId(entity, index),
    });
    q.selections = selections;
  }
}
