/**
 * SETUP-CHECK-1: what the blocks there are today state about themselves, one
 * entry each, read from what they already declare. A new block states itself
 * beside its own definition with `registerConfigBlock`, or says with
 * `notKnownYet` in one line why it cannot yet.
 *
 * What a block cannot say from its declaration it says as `open`, and the
 * check then answers "not known": the inside of an engine, a company's own code
 * without a ring (`code-ring.ts`).
 */
import './config-blocks-list.js';
import './config-blocks-shown.js';
import { statedCredit } from './config-blocks-back.js';
import { billGap, statedBill } from './config-blocks-bills.js';
import { statedBookingAct } from './config-blocks-booking.js';
import { statedClockAct } from './config-blocks-clock.js';
import {
  filledOnEach,
  filledWhileThere,
  readForChecks,
} from './config-blocks-checks.js';
import { runNeeds, statedMake } from './config-blocks-flow.js';
import { inBooks, statedTakeBack } from './config-blocks-stock-books.js';
import { statedGoodsAct } from './config-blocks-goods.js';
import { statedLedgerAct } from './config-blocks-ledger.js';
import { statedLinesAct, writtenByTakes } from './config-blocks-lines.js';
import { statedPaperAct } from './config-blocks-papers.js';
import './config-blocks-alone.js';
import './config-blocks-found.js';
import './config-blocks-outside.js';
import './config-blocks-buttons.js';
import './config-blocks-keys.js';
import './config-blocks-limits.js';
import './config-blocks-looks.js';
import './config-blocks-marks.js';
import './config-blocks-made.js';
import './config-blocks-unsaid.js';
import {
  CALENDAR,
  notKnownYet,
  OWN,
  registerConfigBlock,
  together,
  type Act,
  type ActRight,
  type Approver,
  type ConfigBlock,
  type Gives,
  type Nature,
  type Need,
  type Statement,
  type Want,
  type Where,
} from './config-contract.js';
import { documentSendPermission } from './documents.js';
import { mustBeGiven } from './older-may-lack.js';
import { ownLineRoles } from './own-lines.js';
import {
  active,
  linkedHereBy,
  rows,
  stateFieldIdOf,
  takenBillingOf,
  takeOperationOf,
  target,
  type Json,
} from './record-fact.js';
import type { MoveConditionDefinition } from './move-condition.js';
import {
  sharedRecordPermissionId,
  STOCK_COST_UNSEEN_PERMISSION_ID,
} from './role-choices.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { operandsOf } from './config-condition.js';
import { linksKeptAfterArchive } from './kept-records.js';
import { blockedStatesOf } from './record-hold.js';
import { hasStageMeaning, isCalledOff } from './bill-stages.js';
import {
  codeQuarrels,
  codeRingProblem,
  neededByCode,
  type CodeRing,
} from './code-ring.js';
import type { LogicBlockDefinition } from './logic-block.js';
import { waitsEnd, type WorkflowStates } from './workflow-ring.js';
import { guardRefusesState } from './document-posting.js';

/** What is refused without it; on the own record, where nothing else is said. */
export const needOf = (
  block: string,
  says: string,
  want: Want,
  cure: string,
  where: Where = OWN,
): Need => ({ block, says, where, want, otherwise: 'refuse', cure });
/** Neither money nor stock, and nobody may do more through it. */
const PLAIN = { money: false, stock: false, givesRight: false } as const;
const SAME = (...by: readonly string[]) => ({
  changed: { by },
  takenOff: { by },
});
const NODE = { schemaVersion: 'v6' } as const;
/** One row by its ID. The IDs of a section are read once for as many rows as it
 * has, and always from the rows themselves: a design may be changed between two
 * questions. */
const indexes = new WeakMap<
  readonly Json[],
  { readonly size: number; readonly by: ReadonlyMap<string, Json> }
>();
export const rowOf = (
  design: unknown,
  section: string,
  key: string,
  id: string,
): Json | undefined => {
  const all = rows(design, section);
  let known = indexes.get(all);
  if (known?.size !== all.length) {
    // The first of two rows with one ID counts, as in a search.
    known = {
      size: all.length,
      by: new Map([...all].reverse().map((row) => [String(row[key]), row])),
    };
    indexes.set(all, known);
  }
  const found = known.by.get(id);
  return found && String(found[key]) === id ? found : undefined;
};
export const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
export const labelOf = (design: unknown, entityId: string) =>
  String(rowOf(design, 'entities', 'entityId', entityId)?.label ?? entityId);
export const fieldLabel = (design: unknown, id: string): string => {
  const field = rowOf(design, 'fields', 'fieldId', id);
  if (field) return String(field.label);
  const link = rowOf(design, 'relations', 'relationId', id);
  return link ? labelOf(design, target(link.targetEntity)) : id;
};
const entityOfValue = (design: unknown, id: string): string =>
  target(
    rowOf(design, 'fields', 'fieldId', id)?.entity ??
      rowOf(design, 'relations', 'relationId', id)?.sourceEntity,
  );
export const effectOf = (op: Json) => op.effect as Json;
export const entityOfOp = (design: unknown, op: Json): string =>
  target(effectOf(op).entity) ||
  target(
    rowOf(design, 'queries', 'queryId', target(op.readBack))?.sourceEntity,
  );
export const machineOf = (design: unknown, entityId: string) =>
  live(design, 'stateMachines').find((m) => target(m.entity) === entityId);
/** A line table's link to the record its lines stand on. */
export const parentOf = (design: unknown, entityId: string) =>
  live(design, 'relations').find(
    (r) =>
      r.ownership === 'parentScopedChild' &&
      target(r.sourceEntity) === entityId,
  );
export const rightsOf = (
  ...all: readonly (readonly [permissionId: string, to: ActRight['to']])[]
): ActRight[] =>
  together(all.map(([permissionId, to]) => ({ permissionId, to })));
export const withRights = <T extends { readonly rights: readonly ActRight[] }>(
  by: T,
  more: readonly (string | ActRight)[],
  as: ActRight['to'] = 'read',
): T => ({
  ...by,
  rights: together([
    ...by.rights,
    ...more.map((one) =>
      typeof one === 'string' ? { permissionId: one, to: as } : one,
    ),
  ]),
});
/** The plain read of one record of a type. */
export const readOf = (design: unknown, entityId: string) =>
  live(design, 'queries').find(
    (q) =>
      q.queryType === 'get' &&
      q.tier === 'q0' &&
      !q.readModel &&
      target(q.sourceEntity) === entityId,
  );
/** A workflow does one thing with nobody there: it makes a record
 * (`workflow-gateway.ts`, “confirmation-required” for all else). */
const unattended = (op: Json) =>
  op.tier === 'o0' &&
  op.confirmation === 'none' &&
  effectOf(op).kind === 'createRecordEffect'
    ? { unattended: true as const }
    : {};
/** What a press changed is read back in its company, or in none: then every
 * company shares it (`idleRoleRights`, ROLE-SHARED-1). */
const sharedOp = (design: unknown, op: Json): boolean => {
  const query = rowOf(design, 'queries', 'queryId', target(op.readBack));
  return query !== undefined && !query.legalEntityScope;
};
/** Whoever does something with a record has to be able to read it: the page
 * opens it first, and what came of the press is read back. */
export const person = (
  design: unknown,
  op: Json,
  narrowed: readonly Json[],
) => ({
  kind: 'person' as const,
  ...ownOnly(design, op, narrowed),
  rights: rightsOf(
    [target(op.permission), 'press'],
    [
      target(
        rowOf(design, 'queries', 'queryId', target(op.readBack))?.permission,
      ),
      'read',
    ],
  ),
  notRoles: narrowed
    .filter((one) => one.operationId === op.operationId && !one.own)
    .map((one) => String(one.roleKey)),
  ...(sharedOp(design, op) ? { shared: true as const } : {}),
});
/** A role that may change only lines it made itself has to be able to make one. */
const ownOnly = (design: unknown, op: Json, narrowed: readonly Json[]) => {
  const roles = narrowed.some(({ own }) => own)
    ? ownLineRoles(design).get(String(op.operationId))
    : undefined;
  const maker =
    roles &&
    live(design, 'operations').find(
      (one) =>
        effectOf(one).kind === 'createRecordEffect' &&
        target(effectOf(one).entity) === entityOfOp(design, op),
    );
  return roles
    ? { ownOnly: { roles, makes: [target(maker?.permission)] } }
    : {};
};
export const narrowings = (design: unknown) =>
  rows(design, 'operationRoleNarrowings');

const archiveOf = (design: unknown, entityId: string) =>
  String(
    live(design, 'operations').find(
      (op) =>
        effectOf(op).kind === 'archiveRecordEffect' &&
        target(effectOf(op).entity) === entityId,
    )?.operationId,
  );

/** Every field a formula reads, by its label. */
const readBy = (design: unknown, expression: unknown): string => {
  const found = new Set<string>();
  const visit = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    for (const [key, one] of Object.entries(value))
      if (key === 'fieldId') found.add(`“${fieldLabel(design, String(one))}”`);
      else visit(one);
  };
  visit(expression);
  return found.size ? ` from ${[...found].join(' and ')}` : '';
};
/** Values no person types, and what each says of what it may be. */
export function keptFields(design: unknown): ReadonlyMap<string, Gives> {
  const kept = new Map<string, Gives>();
  const add = (id: unknown, how: string) =>
    id ? void kept.set(String(id), { kind: 'notFollowed', how }) : undefined;
  for (const one of live(design, 'rollups')) {
    const source = one.source as Json | undefined;
    const of = linkFrom(design, String(one.relationId));
    add(
      one.fieldId,
      `is ${one.operator === 'count' ? 'counted' : 'added up'} over ${source ? 'what an engine keeps' : `“${labelOf(design, of)}”`}${one.filter ? ', and only some of them count' : ''}`,
    );
  }
  for (const section of [
    'derivedTotals',
    'derivedDecimals',
    'calculatedDisplayFields',
  ])
    for (const one of live(design, section))
      add(one.fieldId, `is worked out${readBy(design, one.expression)}`);
  for (const one of live(design, 'resolvedValues'))
    for (const key of ['referenceValueFieldId', 'basisFieldId'] as const)
      add(one[key], 'is looked up');
  for (const field of live(design, 'fields')) {
    const { assignOn, onMoves } = (field.numbering ?? {}) as Json;
    if (assignOn !== undefined || onMoves !== undefined)
      add(field.fieldId, 'is empty until an action gives the number');
    else if (field.numbering)
      kept.set(String(field.fieldId), { kind: 'number' });
  }
  for (const machine of live(design, 'stateMachines'))
    add(stateFieldIdOf(machine), 'is the stage');
  // An open item's own columns are written by its engine alone.
  for (const item of live(design, 'openItems'))
    for (const key of [
      'numberFieldId',
      'subtotalFieldId',
      'totalFieldId',
      'appliedFieldId',
      'balanceFieldId',
    ])
      add(item[key], 'is written by the engine of open items');
  return kept;
}

/** Fields a form of the type leaves out. */
function omitted(design: unknown, entityId: string): ReadonlySet<string> {
  const queries = new Set(
    live(design, 'queries')
      .filter((q) => target(q.sourceEntity) === entityId)
      .map((q) => String(q.queryId)),
  );
  return new Set(
    live(design, 'surfaces').flatMap((s) =>
      s.form && queries.has(target(s.dataSource))
        ? (((s.form as Json).omit as string[] | undefined) ?? [])
        : [],
    ),
  );
}

/** Records, fields and links: what the forms of a type show and fill in. */
registerConfigBlock({
  block: 'record',
  nature: {
    ...PLAIN,
    // A new record type brings rights that “everything” holds at once.
    givesRight: true,
    changed: {
      by: ['addField', 'addChoice', 'arrangeLayout'],
      but: 'whether a live box or link is a must',
    },
    takenOff: {
      none: 'No change takes a record type or a box off a live design.',
    },
  },
  // CHANGE-MUST: creates use mustBeGiven for new-only fields and links.
  // Edit-time marks remain open until the whole edit refusal is stated too.
  reads: {
    entities: 'entityId label lifecycle=active|retired',
    fields: `fieldId entity@ref label lifecycle=active|retired
      presence=optional|required olderMayLack=newOnly numbering(assignOn onMoves)
      defaultValue
      fieldType(kind=addressFieldType|booleanFieldType|dateFieldType|dateTimeFieldType|enumFieldType|exactDecimalFieldType|integerFieldType|moneyFieldType|quantityFieldType|textFieldType|timeFieldType
        maximumLength options(optionId label lifecycle=active|retired))`,
    relations: `relationId sourceEntity@ref targetEntity@ref required olderMayLack=newOnly
      lifecycle=active|retired ownership=parentScopedChild|reference
      archiveBehavior=restrict|retainReference`,
    operations: `operationId label lifecycle=active|retired permission@ref
      readBack@ref tier=o0|o1 confirmation=none|humanRequired precondition@guard
      effect:createRecordEffect(entity@ref) effect:updateRecordEffect(entity@ref)
      effect:archiveRecordEffect(entity@ref keeps(afterArchive))
      effect:restoreRecordEffect(entity@ref)`,
    queries: `queryId permission@ref sourceEntity@ref legalEntityScope
      queryType=aggregate|get|list|resolve|search tier=q0|q1|q2 readModel
      lifecycle=active|retired`,
    surfaces: 'dataSource@ref lifecycle=active|retired form(omit)',
    createOnlyFields: 'fieldId',
    logicalFields: 'fieldId allowedValues lifecycle',
  },
  quiet: {
    'where it stands and is kept': {
      entities: `kind=entityDefinition orderKey module@ref storage@ref
        companyOwnership=entityOwned|tenantShared
        companyAccessIndex=scopeRecordId/v1`,
      fields: `kind=fieldDefinition orderKey fieldType(options(kind=enumOption orderKey))
        storageEvolution(kind=backfillEvolution
          residualReadSemantics=coalesceAtRead|declaredDefault|requiresCompleteness)`,
      relations: `kind=relationDefinition orderKey cardinality=manyToOne
        foreignKeyActions(onDelete=restrict onUpdate=restrict)
        joinEligibility=none|query`,
      operations: 'kind=operationDefinition module@ref stagedChangeWriter@ref',
      createOnlyFields: 'entityId',
      logicalFields: `entityId unitLabel
        logicalType=currencyCode|decimal|longText|money|quantity|text`,
    },
    'how a value is written and shown': {
      fields: `businessKey=none classification=confidential|internal|public|restricted
        collation=binary|unicodeCaseInsensitive reportable searchable
        defaultSemantics=coalesceAtRead|declaredDefault|none|nullable
        defaultValue(kind=booleanValue|dateTimeValue|dateValue|exactDecimalValue|integerValue|moneyValue|quantityValue|textValue|timeValue
          value baseUnit@ref currencyCode=CAD|USD minorUnit)
        numbering(kind=documentSequence sequenceId start prefix minimumDigits
          scope=legalEntity|tenant)
        fieldType(baseUnit@ref calendar=iso8601 currencyCode=CAD|USD minorUnit
          precision=millisecond|second representation=canonicalString scale
          timezoneSemantics=calendarDate|localWallTime|offsetDateTime|utcInstant)`,
      entities: `reportSource(version=report-source/v1
        amounts(fieldId currency(kind=fixed|stored codes=CAD|EUR|USD
          currencyCode=CAD|USD fieldId via))
        dates(basis=civilDate|instant fieldId))`,
    },
    'the assistant lets a person read it first': {
      entities: 'requiresAssistantConfirmation',
      fields: 'requiresAssistantConfirmation',
    },
    'a read: who may read is a right, and that is read': {
      queries: `kind=queryDefinition module@ref exportMaximumResultCount
        maximumResultCount listSumFields filter@guard
        aggregate(kind=queryAggregateSelection field@ref operator=sum selectionId)
        legalEntityScope(kind=queryLegalEntityScope
          cardinality=exactlyOne|nonEmptySet
          operand(kind=queryParameterReference parameterId))
        parameters(kind=queryParameterDefinition orderKey parameterId)
        readModel(binding capability@ref queries(*(kind=queryReference targetId required))
          resultFields(*))
        resolveMatchKeys(kind=resolveMatchKey authority=advisory|identifier
          field@ref matchKeyId orderKey)
        selections(kind=querySelection field@ref orderKey selectionId)`,
    },
  },
  open: {
    'fields.olderMayLack=whenEdited':
      'what editing an older record is refused for',
    'relations.olderMayLack=whenEdited':
      'what editing an older record is refused for',
    'fields.tellsFieldId': 'who does not see that other value',
    'relations.recipientScope': 'which company’s records can be chosen',
    'operations.effect:registeredCapabilityEffect.gatedWrites':
      'which value an engine writes there',
    'operations.effect:deleteRecordEffect':
      'nothing of ours takes a record away',
    'operations.effect:destroyRecordEffect':
      'nothing of ours takes a record away',
    'operations.effect:purgeRecordEffect':
      'nothing of ours takes a record away',
    'operations.orderAction': 'engine: what an order asks for',
    'operations.stockBinding': 'engine: accounts and values of a stock move',
    'operations.custody': 'engine: who has it, and how much',
    'queries.generationSource': 'engine: what a made document reads there',
    'operations.generationTarget': 'engine: what a made document takes over',
  },
  states: (design): Statement => {
    const kept = keptFields(design);
    const neededOnCreate = neededByCode(design, 'create');
    const neededOnEdit = neededByCode(design);
    const narrowed = narrowings(design);
    const createOnly = new Set(
      rows(design, 'createOnlyFields').map((one) => String(one.fieldId)),
    );
    const entities = new Set(
      live(design, 'entities').map((e) => String(e.entityId)),
    );
    const byEntity = new Map<string, Json[]>();
    for (const f of live(design, 'fields')) {
      const of = target(f.entity);
      byEntity.set(of, [...(byEntity.get(of) ?? []), f]);
    }
    const links = new Map<string, Json[]>();
    for (const r of live(design, 'relations')) {
      const of = target(r.sourceEntity);
      links.set(of, [...(links.get(of) ?? []), r]);
    }
    const written = writtenByTakes(design);
    const acts: Act[] = [];
    for (const op of live(design, 'operations')) {
      const { kind } = effectOf(op) as { kind: string };
      if (
        ![
          'createRecordEffect',
          'updateRecordEffect',
          'archiveRecordEffect',
          'restoreRecordEffect',
        ].includes(kind)
      )
        continue;
      const entityId = target(effectOf(op).entity);
      if (!entities.has(entityId)) continue;
      // A button of an engine writes these, and nobody by hand.
      if (kind !== 'archiveRecordEffect' && written.has(entityId)) continue;
      const making = kind === 'createRecordEffect';
      const needed = making ? neededOnCreate : neededOnEdit;
      const editing = kind === 'updateRecordEffect';
      const machine = machineOf(design, entityId);
      const hidden = omitted(design, entityId);
      const fixed = (byEntity.get(entityId) ?? [])
        .map((f) => String(f.fieldId))
        .filter((one) => createOnly.has(one));
      const boxes =
        making || editing
          ? [
              ...(byEntity.get(entityId) ?? [])
                .filter(
                  (f) =>
                    !kept.has(String(f.fieldId)) &&
                    !hidden.has(String(f.fieldId)) &&
                    (making || !createOnly.has(String(f.fieldId))),
                )
                .map((f) => ({
                  value: String(f.fieldId),
                  // RING-1: or a program says so, and then the form marks it.
                  must:
                    (making || f.olderMayLack === 'whenEdited'
                      ? mustBeGiven(f)
                      : f.presence === 'required') ||
                    needed.has(String(f.fieldId)),
                })),
              ...(links.get(entityId) ?? [])
                // An edit never takes a link: `parseMutationInput` gives it none.
                // One that may change later has an act of its own below.
                .filter((r) => making && !hidden.has(String(r.relationId)))
                .map((r) => ({
                  value: String(r.relationId),
                  must: mustBeGiven(r),
                })),
            ]
          : [];
      const needs: Need[] = [];
      const given = (id: string, label: string) =>
        needOf(
          'record',
          `“${label}” has to be filled in`,
          { kind: 'filled', value: id },
          `Show “${label}” on the form of ${labelOf(design, entityId)}, give it a starting value, or make it optional.`,
        );
      // What is worked out may stay empty, must or not: it is saved.
      if (making)
        for (const field of byEntity.get(entityId) ?? [])
          if (mustBeGiven(field) && !kept.has(String(field.fieldId)))
            needs.push(given(String(field.fieldId), String(field.label)));
      const musts = (links.get(entityId) ?? []).filter(
        (link) => making && mustBeGiven(link),
      );
      for (const { relationId, targetEntity } of musts) {
        const label = labelOf(design, target(targetEntity));
        const read = readOf(design, target(targetEntity));
        // A required link asks for a record to choose.
        needs.push(
          given(String(relationId), label),
          needOf(
            'record',
            `there has to be a ${label} to choose`,
            { kind: 'some' },
            `Let somebody make a ${label}, or make the link optional.`,
            { at: 'linked', relationId: String(relationId) },
          ),
        );
        // What every company shares a role sees only by a tick of its own.
        if (read && !read.legalEntityScope && rows(design, 'staffRoles').length)
          needs.push(
            needOf(
              'record',
              `whoever makes one has to be able to see a ${label}, which every company shares`,
              { kind: 'limit', values: [] },
              'Give the role the tick that shows them.',
            ),
          );
      }
      // The stages in which the platform lets the record be edited; a line is
      // edited wherever its record is (`opened-stages.ts`).
      let from: string[] | undefined;
      if (editing && machine && op.precondition) {
        const stateField = stateFieldIdOf(machine);
        from = rows(machine, 'states')
          .map((s) => String(s.stateId))
          .filter((s) => !guardRefusesState(op.precondition, stateField, s));
      }
      const parent = parentOf(design, entityId);
      const over = parent && target(parent.targetEntity);
      const head = over ? machineOf(design, over) : undefined;
      const headUpdate =
        head &&
        live(design, 'operations').find(
          (one) =>
            effectOf(one).kind === 'updateRecordEffect' &&
            target(effectOf(one).entity) === over,
        );
      // `restrict`: whatever links to it keeps it, its own lines too.
      if (kind === 'archiveRecordEffect')
        for (const r of live(design, 'relations'))
          if (
            target(r.targetEntity) === entityId &&
            r.archiveBehavior === 'restrict' &&
            // One that stays then keeps nothing from its archive (KIND-1).
            !linksKeptAfterArchive(design).has(String(r.relationId))
          )
            needs.push(
              needOf(
                'record',
                `no ${labelOf(design, target(r.sourceEntity))} may still link to it`,
                { kind: 'none' },
                'Let what links to it be archived first.',
                { at: 'here', relationId: String(r.relationId) },
              ),
            );
      if (head && headUpdate?.precondition) {
        const stateField = stateFieldIdOf(head);
        const open = rows(head, 'states')
          .map((s) => String(s.stateId))
          .filter(
            (s) => !guardRefusesState(headUpdate.precondition, stateField, s),
          );
        needs.push(
          needOf(
            'record',
            `the lines of ${labelOf(design, over!)} can be written only while it can be edited`,
            { kind: 'stage', stateIds: open },
            `Open one more stage of ${labelOf(design, over!)} for editing.`,
            { at: 'linked', relationId: String(parent!.relationId) },
          ),
        );
      }
      const verb = making
        ? 'New'
        : editing
          ? 'Edit'
          : kind === 'archiveRecordEffect'
            ? 'Archive'
            : 'Restore';
      acts.push({
        actId: String(op.operationId),
        block: 'record',
        label: String(op.label ?? `${verb} ${labelOf(design, entityId)}`),
        entityId,
        by: making
          ? withRights(
              person(design, op, narrowed),
              // Whoever has to choose a record has to be able to see one.
              musts
                .filter(({ ownership }) => ownership !== 'parentScopedChild')
                .map((r) => readOf(design, target(r.targetEntity)))
                .filter((read) => read?.legalEntityScope)
                .map((read) => target(read!.permission))
                // Its checks look at other records, by the eyes of whoever saves.
                .concat(
                  readForChecks(design, op.operationId).map((id) =>
                    target(readOf(design, id)?.permission),
                  ),
                ),
            )
          : person(design, op, narrowed),
        ...unattended(op),
        ...(making ? { makes: true as const } : {}),
        ...(making || editing ? {} : { unasked: true as const }),
        ...(kind === 'restoreRecordEffect'
          ? { after: archiveOf(design, entityId) }
          : {}),
        ...(from ? { from } : {}),
        shows: boxes,
        // Fixed once: whatever writes there later is refused.
        ...(editing && fixed.length
          ? {
              refuses: fixed.map((value) => ({
                value,
                refusal: 'MODULE_CREATE_ONLY_FIELD',
              })),
            }
          : {}),
        fills: making
          ? (byEntity.get(entityId) ?? [])
              .filter((f) => f.defaultValue !== undefined)
              .map((f) => ({
                value: String(f.fieldId),
                with: 'its starting value',
                from: [],
                mayFail: false,
              }))
          : [],
        needs,
      });
    }
    return {
      acts,
      keeps: [...kept].map(([value, gives]) => ({
        ...{ value, gives },
        only: true as const,
      })),
    };
  },
});

/** A link that may be changed or filled in on a saved record: its own act. */
registerConfigBlock({
  block: 'link later',
  nature: { ...PLAIN, givesRight: true, ...SAME('declareLinkLater') },
  reads: {
    operations: 'effect:setRelationEffect(entity@ref relationId later)',
  },
  states: (design): Statement => ({
    open: live(design, 'operations').flatMap((op) => {
      const effect = effectOf(op);
      return effect.kind === 'setRelationEffect' && effect.later !== true
        ? [
            {
              block: 'link later',
              entityId: target(effect.entity),
              subject: String(op.operationId),
              why: `Something sets “${fieldLabel(design, String(effect.relationId))}” by itself; when, is stated by no declaration.`,
            },
          ]
        : [];
    }),
    acts: live(design, 'operations').flatMap((op): Act[] => {
      const effect = effectOf(op);
      if (effect.kind !== 'setRelationEffect' || effect.later !== true)
        return [];
      const entityId = target(effect.entity);
      const machine = machineOf(design, entityId);
      const update = live(design, 'operations').find(
        (one) =>
          effectOf(one).kind === 'updateRecordEffect' &&
          target(effectOf(one).entity) === entityId,
      );
      const guards = [op.precondition, update?.precondition].filter(Boolean);
      const from =
        machine && guards.length
          ? rows(machine, 'states')
              .map((s) => String(s.stateId))
              .filter((s) =>
                guards.every(
                  (one) => !guardRefusesState(one, stateFieldIdOf(machine), s),
                ),
              )
          : undefined;
      const own = person(design, op, narrowings(design));
      const to = target(
        rowOf(design, 'relations', 'relationId', String(effect.relationId))
          ?.targetEntity,
      );
      const read = readOf(design, to);
      return [
        {
          actId: String(op.operationId),
          block: 'link later',
          label: String(op.label),
          entityId,
          // Whoever chooses the other record has to be able to open it; one
          // that every company shares no role can (`sharedOp`).
          by: {
            ...own,
            rights: rightsOf(
              ...own.rights.map(
                ({ permissionId, to: does }) => [permissionId, does] as const,
              ),
              [target(read?.permission), 'read'],
            ),
            ...(read && !read.legalEntityScope
              ? { shared: true as const }
              : {}),
          },
          ...(from ? { from } : {}),
          ...unattended(op),
          shows: [{ value: String(effect.relationId), must: false }],
          fills: [],
          needs: [],
        },
      ];
    }),
  }),
});

/** No page sets it today, so none is named. */
const SET_UP_CURE =
  'Have the business calendar of the company set up before anybody works there.';
/** Values that start by themselves, are worked out, numbered or looked up. */
registerConfigBlock({
  block: 'filler',
  nature: {
    ...PLAIN,
    changed: {
      by: ['declareStartingValue', 'declareNumbering'],
      but: 'a value that is worked out',
    },
    takenOff: {
      by: ['declareStartingValue', 'declareNumbering'],
      but: 'a value that is worked out',
    },
  },
  reads: {
    // What each may be is read for the words of “not known” (`keptFields`).
    rollups: `fieldId lifecycle relationId operator=count|max|min|sum source
      filter@condition label maximumLines`,
    derivedTotals: 'fieldId lifecycle expression@expression',
    derivedDecimals: `fieldId lifecycle entityId expression@expression
      pricing(amountOffFieldId percentOffFieldId)`,
    calculatedDisplayFields: 'fieldId lifecycle expression',
    resolvedValues: 'fieldId referenceValueFieldId basisFieldId lifecycle',
    dateTimeFields:
      'entityId fieldId zoneSource(kind=companyBusinessCalendar|perRecordIana)',
  },
  quiet: {
    'which action gives it: it is empty until then, whichever that is': {
      fields: 'numbering(assignOn(transitionId))',
    },
    'how it is worked out: what comes of it is not known wherever something asks':
      {
        rollups: `entityId aggregandFieldId materialize=onRead|stored scale
        source(kind=booking|made|timeEntries count=days|months|weeks entityId slotId)
        window(fieldId from(fieldId inclusive shift(amount unit=days|hours|minutes))
          to(fieldId inclusive shift(amount unit=days|hours|minutes)))`,
        derivedTotals: `label entityId absentAs(fieldId value)
        gives=date|text|yesNo precision scale typed
        rounding=halfAwayFromZero`,
        derivedDecimals: `absentAs(fieldId value) pricing(noChargeFieldId)
        typed rounding=halfAwayFromZero|halfEven`,
        calculatedDisplayFields: `kind=calculatedDisplayField label entityId
        displaySinks(kind=list|record surfaceId)
        resultType(currency=CAD|USD precision scale unit)
        expression(kind=decimalArithmetic operator=add|multiply|subtract
          left(kind=decimalLiteral|field fieldId value
            decimalType(currency=CAD|USD precision scale unit))
          right(kind=decimalLiteral|field fieldId value
            decimalType(currency=CAD|USD precision scale unit)))`,
      },
    'how a moment is written': {
      dateTimeFields: 'logicalType=dateTime zoneSource(version=v1)',
    },
  },
  open: {
    quantityEntries:
      'a unit that is changed into another: what if none is known',
  },
  states: (design): Statement => {
    const needs: NonNullable<Statement['needs']>[number][] = [];
    /** Asked of whoever makes such a record, and of whoever changes one. */
    const ask = (
      entityId: string,
      says: string,
      want: Want,
      cure: string,
      more: Partial<Need> & { readonly kinds?: string[] } = {},
    ) => {
      const { kinds, ...rest } = more;
      const need = { ...needOf('filler', says, want, cure), ...rest };
      for (const actId of writersOf(design, entityId, kinds))
        needs.push({ actId, need });
    };
    for (const one of live(design, 'rollups')) {
      const id = String(one.relationId);
      if (rowOf(design, 'relations', 'relationId', id))
        ask(
          linkFrom(design, id),
          `“${String(one.label)}” takes at most ${String(one.maximumLines)} of them on one ${labelOf(design, linkTo(design, id))}`,
          { kind: 'limit', values: [] },
          'Let the total take more of them.',
          { kinds: ['createRecordEffect'] },
        );
    }
    for (const one of live(design, 'derivedDecimals')) {
      ask(
        String(one.entityId),
        `“${fieldLabel(design, String(one.fieldId))}” is worked out, and what comes of it has to fit its box`,
        { kind: 'limit', values: [] },
        'Make the box larger.',
      );
      const { amountOffFieldId, percentOffFieldId } = (one.pricing ??
        {}) as Json;
      const values = [amountOffFieldId, percentOffFieldId].filter(
        (id): id is string => typeof id === 'string',
      );
      if (values.length)
        ask(
          String(one.entityId),
          `${values.map((id) => `“${fieldLabel(design, id)}”`).join(' and ')} may not take off more than there is`,
          { kind: 'limit', values },
          'Take off less: at most 100 percent, and no more than the line.',
        );
    }
    // Written in the zone of the company: without a calendar it has none.
    for (const { entityId, fieldId, zoneSource } of live(
      design,
      'dateTimeFields',
    )) {
      const field = rowOf(design, 'fields', 'fieldId', String(fieldId));
      if (
        (zoneSource as Json).kind === 'companyBusinessCalendar' &&
        field &&
        active(field)
      )
        ask(
          String(entityId),
          `“${String(field.label)}” is written by the business calendar of the company`,
          { kind: 'filled', value: CALENDAR.id },
          SET_UP_CURE,
          // Left empty, it asks for none.
          field.presence === 'required' ? {} : { sometimes: true },
        );
    }
    return {
      needs,
      values: [CALENDAR],
      keeps: live(design, 'resolvedValues').flatMap((one) =>
        one.fieldId !== undefined
          ? [
              {
                value: String(one.fieldId),
                gives: { kind: 'notFollowed' as const, how: 'is looked up' },
              },
            ]
          : [],
      ),
    };
  },
});

/** Which act makes a move of a lifecycle: its own, or an engine's. */
function movers(design: unknown): ReadonlyMap<string, readonly Json[]> {
  const by = new Map<string, Json[]>();
  const add = (transitionId: string, op: Json) =>
    by.set(transitionId, [...(by.get(transitionId) ?? []), op]);
  const operations = live(design, 'operations');
  for (const op of operations) {
    const effect = effectOf(op);
    if (target(effect.transition)) add(target(effect.transition), op);
    for (const one of rows(effect, 'transitions')) add(target(one), op);
  }
  for (const item of live(design, 'openItems'))
    for (const act of [item.issue, item.void] as (Json | undefined)[]) {
      const op = operations.find((o) => o.operationId === act?.operationId);
      if (op && !by.get(String(act!.transitionId))?.includes(op))
        add(String(act!.transitionId), op);
    }
  return by;
}

/** What an engine states of its own act; nothing: it does not yet. */
const statedOf = (design: unknown, op: Json) =>
  statedPaperAct(design, String(op.operationId)) ??
  inBooks(
    ...([design, op] as const),
    statedGoodsAct(design, op) ??
      statedLinesAct(design, op) ??
      statedTakeBack(design, op),
  ) ??
  statedBookingAct(design, op) ??
  statedClockAct(design, op) ??
  statedLedgerAct(design, op);
/** Of one that is stated: who makes the moves of its own documents with it. */
const ownSteps = (stated: ReturnType<typeof statedOf>): string | undefined =>
  stated && 'steps' in stated && typeof stated.steps === 'string'
    ? stated.steps
    : undefined;
/** The type an act is done on, and whether it makes moves of its own documents that
 * nobody presses: what it is read back as may be another one (a slip). */
export const doneOn = (
  design: unknown,
  op: Json,
): { readonly entityId: string; readonly moves: boolean } => {
  const stated = statedOf(design, op);
  return {
    entityId:
      stated && 'act' in stated ? stated.act.entityId : entityOfOp(design, op),
    moves: ownSteps(stated) === undefined,
  };
};
/** The act that makes this move. One operation of an engine may make several, so
 * each has a name of its own; one that is stated makes the one move it names. */
const actOfMove = (design: unknown, op: Json, transitionId: string): string => {
  const stated = statedOf(design, op);
  return effectOf(op).kind === 'transitionStateEffect' ||
    (stated && !ownSteps(stated))
    ? String(op.operationId)
    : `${String(op.operationId)} ${transitionId}`;
};

/** Stages and the actions between them, with the values an action asks for. */
registerConfigBlock({
  block: 'stage',
  nature: {
    ...PLAIN,
    givesRight: true,
    changed: { by: ['extendLifecycle'], but: 'what is there already' },
    takenOff: {
      none: 'No change takes a stage or an action off a live design.',
    },
  },
  reads: {
    surfaces:
      'lifecycle=active|retired list(columns(statusRoles(role=blocked value)))',
    stateMachines: `machineId entity@ref initialState@ref lifecycle=active|retired
      stateField(fieldId) states(stateId label terminal)
      transitions(transitionId label fromState@ref toState@ref meaning=cancels
        argumentFields@ref approval(argumentFields@ref))`,
    operations: `effect:transitionStateEffect(transition@ref)
      effect:registeredCapabilityEffect(transitions@ref)`,
    openItems: `entityId issue(operationId transitionId)
      void(operationId transitionId) states(open partiallySettled settled)
      numberFieldId subtotalFieldId totalFieldId appliedFieldId balanceFieldId
      lifecycle`,
    openItemApplications: 'applyOperationId lifecycle',
  },
  quiet: {
    'where it stands and is kept': {
      stateMachines: `kind=stateMachineDefinition
        stateField(kind=derivedStateField valueKind=stateId)
        states(kind=stateDefinition orderKey)
        transitions(kind=transitionDefinition orderKey)`,
    },
    'said again by the action itself, and read there': {
      stateMachines: 'states(editing=locked) transitions(permission@ref)',
    },
  },
  states: (design): Statement => {
    const by = movers(design);
    const narrowed = narrowings(design);
    const acts: Act[] = [];
    const open: NonNullable<Statement['open']>[number][] = [];
    for (const machine of live(design, 'stateMachines')) {
      const entityId = target(machine.entity);
      for (const t of rows(machine, 'transitions')) {
        const id = String(t.transitionId);
        const ops = by.get(id) ?? [];
        // Its own action was taken off: nobody and nothing does it any more.
        const off = rows(design, 'operations').some(
          (op) => !active(op) && target(effectOf(op).transition) === id,
        );
        if (!ops.length && !off) {
          // Something moves it, or the stage would not be there: it helps.
          acts.push({
            actId: id,
            block: 'stage',
            label: String(t.label),
            entityId,
            by: { kind: 'step', says: 'an engine' },
            from: [target(t.fromState)],
            to: target(t.toState),
            shows: [],
            fills: [],
            needs: [],
          });
          open.push({
            block: 'stage',
            entityId,
            subject: id,
            why: `Nothing of the design says who or what does “${String(t.label)}” on ${labelOf(design, entityId)}.`,
          });
        }
        const asks = [
          ...rows(t, 'argumentFields'),
          ...rows(t.approval, 'argumentFields'),
        ].map(target);
        for (const op of ops) {
          const stated = statedOf(design, op);
          const inside =
            stated && 'inside' in stated ? stated.inside : undefined;
          const own = effectOf(op).kind === 'transitionStateEffect';
          const steps = ownSteps(stated);
          if (
            !own &&
            !inside &&
            !steps &&
            !open.some((one) => one.subject === `engine ${entityId}`)
          )
            open.push({
              block: 'stage',
              entityId,
              subject: `engine ${entityId}`,
              why: `${labelOf(design, entityId)}: an engine makes some of its moves, such as “${String(t.label)}”; what it asks for inside is stated by no declaration yet.`,
            });
          acts.push({
            actId: actOfMove(design, op, id),
            block: 'stage',
            label: String(t.label),
            entityId,
            by: steps
              ? { kind: 'step', says: steps }
              : withRights(
                  person(design, op, narrowed),
                  // A check before it looks at other records, by the same eyes.
                  readForChecks(design, op.operationId).map((id) =>
                    target(readOf(design, id)?.permission),
                  ),
                ),
            from: [target(t.fromState)],
            to: target(t.toState),
            ...(t.meaning === 'cancels' ? { cancels: true as const } : {}),
            ...unattended(op),
            shows: [...new Set(asks)].map((one) => ({
              value: one,
              must: true,
            })),
            fills: [],
            needs: [],
            ...(inside ? { inside } : {}),
          });
        }
      }
    }
    // The stages an open item goes through when it is paid.
    for (const item of live(design, 'openItems')) {
      const states = item.states as Record<string, string>;
      const applies = [
        ...live(design, 'openItemApplications').flatMap((one) =>
          [one.applyOperationId].filter(Boolean).map(String),
        ),
      ];
      for (const [from, to] of [
        ['open', 'partiallySettled'],
        ['open', 'settled'],
        ['partiallySettled', 'settled'],
        ['partiallySettled', 'open'],
        ['settled', 'open'],
      ] as const)
        if (states[from] && states[to])
          acts.push({
            actId: `${String(item.entityId)} ${from} ${to}`,
            block: 'stage',
            label: 'Paid',
            entityId: String(item.entityId),
            by: { kind: 'step', says: 'a payment that is used for it' },
            from: [states[from]],
            to: states[to],
            shows: [],
            fills: [],
            needs: [
              needOf(
                'stage',
                'a payment has to be used for it',
                { kind: 'settled', by: applies },
                'Add the record that uses a payment for it.',
              ),
            ],
          });
    }
    return {
      acts,
      open,
      stages: live(design, 'stateMachines').map((machine) => {
        // As in raised_over, only live changes of stage can free a press.
        const moves = rows(machine, 'transitions')
          .filter((move) =>
            by
              .get(String(move.transitionId))
              ?.some((op) => effectOf(op).kind === 'transitionStateEffect'),
          )
          .map((move) => ({
            from: target(move.fromState),
            to: target(move.toState),
            cancels: move.meaning === 'cancels',
          }))
          .filter(({ from, to }) => from !== to);
        const initial = target(machine.initialState);
        const surfaces = live(design, 'surfaces');
        return {
          entityId: target(machine.entity),
          initial,
          states: rows(machine, 'states').map((s) => {
            const stateId = String(s.stateId);
            const calledOff =
              moves.some(({ to }) => to === stateId) &&
              isCalledOff(
                stateId,
                moves,
                hasStageMeaning(surfaces, stateId, 'blocked'),
                initial,
              );
            return {
              stateId,
              label: String(s.label),
              ...(s.terminal === true ? { end: true as const } : {}),
              ...(calledOff ? { calledOff: true as const } : {}),
            };
          }),
        };
      }),
    };
  },
});

/** Acts of engines: whose they are is said here, what they ask inside is not. */
const ENGINE_KEYS = [
  'booking',
  'documentPosting',
  'timeClock',
  'lineStock',
  'stockCost',
  'gatheredCost',
  'structure',
] as const;
registerConfigBlock({
  block: 'engine act',
  nature: {
    ...{ money: true, stock: true, givesRight: true },
    changed: { none: 'Each engine is changed by changes of its own.' },
    takenOff: { none: 'Each engine is taken off by changes of its own.' },
  },
  reads: {
    operations: 'effect:registeredCapabilityEffect(entity@ref capability@ref)',
    documentGenerations: 'operationId',
  },
  open: {
    ...Object.fromEntries(
      // What a document of stock, lines that take it, a booking and a clock ask
      // for stands with them (`goods that come in`, `lines that take stock`,
      // `booking`, `clock`).
      ENGINE_KEYS.filter(
        (key) =>
          !['documentPosting', 'lineStock', 'booking', 'timeClock'].includes(
            key,
          ),
      ).map((key) => [`operations.${key}`, 'engine: what it asks for inside']),
    ),
  },
  states: (design): Statement => {
    const narrowed = narrowings(design);
    const acts: Act[] = [];
    /** By type, the acts of engines that are stated. */
    const said = new Map<string, readonly string[]>();
    const inside = new Map<
      string,
      { key: string; entityId: string; labels: Set<string> }
    >();
    for (const op of live(design, 'operations')) {
      if (effectOf(op).kind !== 'registeredCapabilityEffect') continue;
      const stated = statedOf(design, op);
      if (stated) {
        const of = entityOfOp(design, op);
        const label = String(op.label ?? op.operationId);
        said.set(of, [...(said.get(of) ?? []), `“${label}”`]);
        // One that makes a move stands once, where that does (`stage`).
        if (!('act' in stated)) continue;
        const { unseen = [] } = stated as {
          readonly unseen?: readonly string[];
        };
        const by = withRights(
          person(design, op, narrowed),
          stated.sees.map((one): ActRight => {
            // `withTick`: where goods move, the tick of a role that opens such a
            // record stands in for the right to read it, and so does the one
            // for not seeing what goods cost.
            const mark = op.documentPosting
              ? (sharedRecordPermissionId(one) ??
                (unseen.includes(one) ? STOCK_COST_UNSEEN_PERMISSION_ID : null))
              : null;
            return {
              permissionId: target(readOf(design, one)?.permission),
              to: 'read',
              ...(mark === null ? {} : { or: [mark] }),
            };
          }),
        );
        acts.push({
          ...{ actId: String(op.operationId), block: stated.block },
          ...{ shows: [], fills: [], needs: [], ...stated.act },
          by,
        });
        continue;
      }
      const entityId = entityOfOp(design, op);
      const booking = op.booking as Json | undefined;
      const posting = op.documentPosting as Json | undefined;
      const state = posting?.state as Json | undefined;
      const generation = rows(design, 'documentGenerations').some(
        (one) => one.operationId === op.operationId,
      );
      if (generation) continue;
      const key: string =
        ENGINE_KEYS.find((one) => op[one] !== undefined) ??
        target(effectOf(op).capability);
      const label = String(op.label ?? op.operationId);
      const of = String(booking?.ownerEntity ?? entityId);
      {
        const at = `${key} ${of}`;
        const known = inside.get(at) ?? {
          key,
          entityId: of,
          labels: new Set<string>(),
        };
        known.labels.add(label);
        inside.set(at, known);
      }
      acts.push({
        actId: String(op.operationId),
        block: 'engine act',
        label,
        entityId: of,
        by: person(design, op, narrowed),
        ...unattended(op),
        ...(state ? { from: [String(state.from)], to: String(state.to) } : {}),
        shows: [],
        fills: [],
        needs: [],
      });
    }
    return {
      acts,
      open: [...inside.values()].map(({ key, entityId, labels }) => ({
        block: 'engine act',
        entityId,
        subject: `${key} ${entityId}`,
        why: `${labelOf(design, entityId)}: what these acts of the engine “${key}” ask for inside is stated by no declaration yet: ${[...labels].map((one) => `“${one}”`).join(', ')}.${said.has(entityId) ? ` Stated is ${said.get(entityId)!.join(', ')}.` : ''}`,
      })),
    };
  },
});

/** The operations that make this move, as acts of the walk. */
export const actsOfMove = (
  design: unknown,
  transitionId: string,
  by = movers(design),
): string[] =>
  (by.get(transitionId) ?? []).map((op) => actOfMove(design, op, transitionId));
const eachMove = <T>(
  design: unknown,
  each: (machine: Json, transition: Json, actIds: readonly string[]) => T[],
): T[] => {
  const by = movers(design);
  return live(design, 'stateMachines').flatMap((machine) =>
    rows(machine, 'transitions').flatMap((t) =>
      each(machine, t, actsOfMove(design, String(t.transitionId), by)),
    ),
  );
};

/** One entry for each condition of an action: a new one is one line here. */
type Kind = MoveConditionDefinition['kind'];
type Of<K extends Kind> = Extract<MoveConditionDefinition, { kind: K }>;
interface Asks {
  /** Values it cannot be asked without. */
  readonly over?: readonly string[];
  readonly where: Where;
  readonly want: Want;
  readonly says: string;
  readonly cure: string;
  readonly same?: Need['same'] & object;
}
const operationsWith = (
  design: unknown,
  test: (op: Json) => boolean,
): string[] =>
  live(design, 'operations')
    .filter(test)
    .map((op) => String(op.operationId));
/** Whatever makes, or writes, a record of a type. */
export const writersOf = (
  design: unknown,
  entityId: string,
  kinds = ['createRecordEffect', 'updateRecordEffect'],
) =>
  operationsWith(
    design,
    (op) =>
      kinds.includes(String(effectOf(op).kind)) &&
      target(effectOf(op).entity) === entityId,
  );
export const stageNames = (design: unknown, stateIds: readonly string[]) =>
  stateIds
    .map((id) =>
      String(
        rows(design, 'stateMachines')
          .flatMap((m) => rows(m, 'states'))
          .find((s) => s.stateId === id)?.label ?? id,
      ),
    )
    .join(' or ');
export const linkTo = (design: unknown, relationId: string) =>
  target(rowOf(design, 'relations', 'relationId', relationId)?.targetEntity);
export const linkFrom = (design: unknown, relationId: string) =>
  target(rowOf(design, 'relations', 'relationId', relationId)?.sourceEntity);
const optionLabel = (design: unknown, optionId: string) =>
  String(
    live(design, 'fields')
      .flatMap((field) => rows(field.fieldType, 'options'))
      .find((one) => one.optionId === optionId)?.label ?? optionId,
  );
const changedLater = (design: unknown, relationId: string) =>
  live(design, 'operations').some(
    (op) =>
      effectOf(op).kind === 'setRelationEffect' &&
      effectOf(op).relationId === relationId,
  );
export const CONDITION_ASKS: {
  readonly [K in Kind]?: (design: unknown, entityId: string, c: Of<K>) => Asks;
} = {
  linkedIn: (design, _entityId, c) => ({
    where: { at: 'linked', relationId: c.relationId },
    want: { kind: 'stage', stateIds: c.stateIds },
    says: `the linked ${labelOf(design, linkTo(design, c.relationId))} has to be ${stageNames(design, c.stateIds)}`,
    cure: 'Ask for a stage the linked record can reach, or let the rule only warn.',
  }),
  linkedHereIn: (design, entityId, c) => {
    const from = linkedHereBy(design, entityId, c);
    return {
      where: {
        at: 'here',
        relationId: c.throughLines
          ? `${c.relationId} ${from?.throughLines?.parentRelationId ?? ''}`
          : c.relationId,
        ...(c.whenNone ? { none: 'meets' as const } : {}),
      },
      want: { kind: 'stage', stateIds: c.stateIds },
      says: `every ${from?.label ?? 'record'} that links to it has to be ${stageNames(design, c.stateIds)}`,
      cure: 'Ask for a stage those records can reach, or let the rule only warn.',
    };
  },
  linesIn: (design, _entityId, c) => ({
    where: {
      at: 'here',
      relationId: c.relationId,
      ...(c.whenNone || c.whenFieldId ? { none: 'meets' as const } : {}),
    },
    want: { kind: 'answer', value: c.fieldId, values: c.values },
    says: `every line needs one of the asked answers in “${fieldLabel(design, c.fieldId)}”`,
    cure: `Let “${fieldLabel(design, c.fieldId)}” be filled in on the lines while the record stands there, or let the rule only warn.`,
  }),
  hasLine: (_design, _entityId, c) => ({
    where: { at: 'here', relationId: c.relationId },
    want: { kind: 'some' },
    says: 'it needs at least one line',
    cure: 'Let lines be added in that stage, or in one before it.',
  }),
  textGiven: (design, _entityId, c) => ({
    where: OWN,
    want: { kind: 'filled', value: c.fieldId },
    says: `“${fieldLabel(design, c.fieldId)}” has to be filled in`,
    cure: `Show “${fieldLabel(design, c.fieldId)}” where the record can still be edited, open that stage for editing, or let the action ask for it itself.`,
  }),
  notBooked: (design, entityId) => ({
    where: OWN,
    want: {
      kind: 'settled',
      by: operationsWith(design, (op) => {
        const b = op.booking as Json | undefined;
        return (
          (b?.resourceEntity === entityId || b?.memberEntity === entityId) &&
          ['cancel', 'return'].includes(String(b.operation))
        );
      }),
    },
    says: 'nothing may have it booked',
    cure: 'Give somebody the action that returns or cancels the booking.',
  }),
  partsTaken: (design, entityId) => ({
    where: OWN,
    want: {
      kind: 'settled',
      by: [takeOperationOf(design, entityId)].filter((one) => one !== null),
    },
    says: 'what its lines ask for has to be taken from stock',
    cure: 'Give somebody the action that takes the lines from stock.',
  }),
  partsBack: (design, entityId) => ({
    where: OWN,
    want: {
      kind: 'settled',
      by: live(design, 'operations').flatMap((op) => {
        const stock = op.lineStock as Json | undefined;
        const back = (stock?.return as Json | undefined)?.returnOperation;
        return (stock?.host as Json | undefined)?.entity === entityId && back
          ? [String(back)]
          : [];
      }),
    },
    says: 'nothing taken from stock may still be out',
    cure: 'Give somebody the action that puts it back.',
  }),
  partsBilled: (design, entityId) => ({
    where: OWN,
    want: {
      kind: 'settled',
      by: rows(design, 'documentGenerations')
        .filter(
          (one) =>
            one.sourceEntityId === entityId &&
            takenBillingOf(design, entityId).some(
              ({ label }) => label === one.label,
            ),
        )
        .map((one) => String(one.operationId)),
    },
    says: 'what was taken from stock has to be billed',
    cure: 'Give somebody the button that bills it.',
  }),
  clocksStopped: (design, entityId) => ({
    where: OWN,
    want: {
      kind: 'settled',
      by: operationsWith(design, (op) => {
        const clock = op.timeClock as Json | undefined;
        return clock?.operation === 'clockOut' && clock.entityId === entityId;
      }),
    },
    says: 'nobody may be clocked in on it',
    cure: 'Give somebody the action that clocks out.',
  }),
  countedInFull: (design, _entityId, c) => ({
    where: OWN,
    want: {
      kind: 'settled',
      by: rows(design, 'progressLinks')
        .filter((l) => l.measureId === c.measureId && l.kind !== 'reduce')
        .flatMap((l) => actsOfMove(design, String(l.applyTransition))),
    },
    says: 'its lines have to be counted in full',
    cure: 'Give somebody the action that counts them.',
  }),
  linkedActive: (design, _entityId, c) => ({
    where: { at: 'linked', relationId: c.relationId },
    want: c.line
      ? {
          kind: 'line',
          relationId: c.line.relationId,
          answers: c.line.answers,
        }
      : { kind: 'some' },
    says: c.line
      ? `the linked ${labelOf(design, linkTo(design, c.relationId))} needs a line with ${c.line.answers.map(({ fieldId, value }) => `“${optionLabel(design, value)}” in “${fieldLabel(design, fieldId)}”`).join(' and ')}`
      : `the linked ${labelOf(design, linkTo(design, c.relationId))} has to be there still`,
    cure: 'Let another record be chosen, or let the rule only warn.',
  }),
  linksAgree: (design, _entityId, c) => ({
    where: OWN,
    // Asked at every save too, and theirs is fixed: they agree for good.
    want:
      c.saves && !changedLater(design, c.theirRelationId)
        ? { kind: 'filled', value: c.ownRelationId, asked: false }
        : {
            kind: 'changed',
            values: [c.ownRelationId, c.relationId, c.theirRelationId],
          },
    same: {
      ...{ own: c.ownRelationId, over: c.relationId },
      theirs: c.theirRelationId,
    },
    says: `“${fieldLabel(design, c.ownRelationId)}” has to be the one that “${fieldLabel(design, c.relationId)}” names`,
    cure: 'Let one of the links be changed in that stage, or let the rule only warn.',
  }),
  noOther: (_design, _entityId, c) => ({
    // One that says nothing is refused as well.
    over: [...c.fieldIds, ...c.relationIds],
    where: OWN,
    want: {
      ...{ kind: 'changed', values: [...c.fieldIds, ...c.relationIds] },
      others: c.stateIds,
    },
    says: 'no other record may say the same',
    cure: 'Let what has to differ be corrected in that stage, or give the record a way back.',
  }),
  creditLimit: (_design, _entityId, c) => ({
    over: [c.relationId],
    where: OWN,
    want: {
      kind: 'changed',
      values: [c.limitFieldId, c.amount.fieldId, c.relationId],
    },
    says: 'the customer has to stay within the credit limit',
    cure: 'Let somebody change the limit, or let the rule only warn on one action.',
  }),
  billsPaid: (design) => ({
    where: OWN,
    want: {
      kind: 'settled',
      by: live(design, 'openItemApplications').map((one) =>
        String(one.applyOperationId),
      ),
    },
    says: 'its bills have to be paid',
    cure: 'Add the record that uses a payment for a bill.',
  }),
};
/** The keys each of them reads. */
const CONDITION_READS: { readonly [K in Kind]?: string } = {
  linkedIn: 'relationId stateIds',
  linkedHereIn: 'relationId throughLines stateIds whenNone=allow',
  linesIn: 'relationId fieldId values whenFieldId whenNone=allow',
  ...{
    hasLine: 'relationId',
    textGiven: 'fieldId',
    countedInFull: 'measureId',
  },
  linkedActive: 'relationId line(relationId answers(fieldId value))',
  linksAgree: 'relationId theirRelationId ownRelationId saves',
  noOther: 'fieldIds relationIds stateIds',
  creditLimit: 'relationId limitFieldId amount(fieldId)',
  ...{ notBooked: '', partsTaken: '', partsBack: '', partsBilled: '' },
  ...{ clocksStopped: '', billsPaid: '' },
};
const CONDITIONS = 'stateMachines.transitions.conditions';
const CONDITION_REST: Pick<ConfigBlock, 'quiet' | 'open'> = {
  quiet: {
    'which others count: it is looked at as if one did': {
      [`${CONDITIONS}:creditLimit`]: 'agreedStateIds amount(relationId)',
    },
  },
  open: {
    [`${CONDITIONS}:linesIn.stays`]: 'it holds the lines there afterwards',
    [`${CONDITIONS}:linkedHereIn.stays`]:
      'it holds the others there afterwards',
    [`${CONDITIONS}:notBooked.nobodyHas`]: 'engine: who has it now',
    [`${CONDITIONS}:notBooked.stockLeaves`]: 'engine: how its stock leaves',
    [`${CONDITIONS}:billsPaid.share`]: 'how much of a bill is enough',
    [`${CONDITIONS}:billsPaid.held`]: 'engine: which held money counts',
    [`${CONDITIONS}:billsPaid.atOut`]: 'engine: it is asked again later',
    ...Object.fromEntries(
      Object.keys(CONDITION_ASKS).map((kind) => [
        `${CONDITIONS}:${kind}.askedWhen`,
        'it is asked only of some records',
      ]),
    ),
  },
};
/** Which of them stop something for money or stock; a new one has to say. */
const CONDITION_LOOKS_AT: {
  readonly [K in Kind]?: Partial<Pick<Nature, 'money' | 'stock'>>;
} = {
  ...{ linkedIn: {}, linkedHereIn: {}, linesIn: {}, hasLine: {} },
  ...{ textGiven: {}, linkedActive: {}, linksAgree: {}, noOther: {} },
  ...{ clocksStopped: {}, notBooked: { stock: true } },
  ...{ partsTaken: { stock: true }, partsBack: { stock: true } },
  ...{ partsBilled: { money: true, stock: true }, countedInFull: {} },
  ...{ creditLimit: { money: true }, billsPaid: { money: true } },
};
for (const kind of Object.keys(CONDITION_ASKS) as Kind[])
  registerConfigBlock({
    block: `condition ${kind}`,
    nature: {
      ...{ ...PLAIN, ...CONDITION_LOOKS_AT[kind] },
      changed: { none: 'No change alters a condition of a live action.' },
      takenOff: { none: 'No change takes a condition off a live action.' },
    },
    reads: {
      [`stateMachines.transitions.conditions:${kind}`]: `otherwise=refuse|warn ${CONDITION_READS[kind]}`,
    },
    ...CONDITION_REST,
    states: (design): Statement => ({
      needs: eachMove(design, (machine, t, actIds) =>
        rows(t, 'conditions')
          // One that is asked only of some records stops nobody for sure.
          .filter((c) => c.kind === kind && c.askedWhen === undefined)
          .flatMap((c) => {
            const { over, ...asks } = CONDITION_ASKS[kind]!(
              design,
              target(machine.entity),
              c as never,
            );
            const link = (over ?? []).map((id): Asks => ({
              where: OWN,
              want: { kind: 'filled', value: id },
              says: `“${fieldLabel(design, id)}” has to be filled in, because the rule looks there`,
              cure: `Make “${fieldLabel(design, id)}” a must, or let the rule only warn.`,
            }));
            return actIds.flatMap((actId) =>
              [asks, ...link].map((one) => ({
                actId,
                need: {
                  ...one,
                  block: `condition ${kind}`,
                  otherwise: c.otherwise as 'refuse' | 'warn',
                },
              })),
            );
          }),
      ),
    }),
  });

/** A record that stays as it is while the one it links to stands so
 * (`kept-records.ts`). */
registerConfigBlock({
  block: 'kept while',
  nature: { ...PLAIN, ...SAME('declareKeptWhile') },
  reads: {
    operations: `effect:archiveRecordEffect(entity@ref keeps(whileLinked(
      relationId linkedStateIds stateIds transitionIds)))`,
  },
  states: (design): Statement => {
    const needs: NonNullable<Statement['needs']>[number][] = [];
    for (const op of live(design, 'operations'))
      for (const kept of rows(effectOf(op).keeps, 'whileLinked')) {
        const entityId = target(effectOf(op).entity);
        const relationId = String(kept.relationId);
        const linked = linkTo(design, relationId);
        const [inside, linkedIn, named] = [
          kept.stateIds as string[],
          kept.linkedStateIds as string[],
          (kept.transitionIds as string[] | undefined) ?? [],
        ];
        const stateIds = rows(machineOf(design, linked), 'states')
          .map((one) => String(one.stateId))
          .filter((one) => !linkedIn.includes(one));
        const moves = rows(machineOf(design, entityId), 'transitions');
        const crosses = (t: Json) =>
          inside.includes(target(t.fromState)) !==
          inside.includes(target(t.toState));
        const need = needOf(
          'kept while',
          `it stays as it is while the linked ${labelOf(design, linked)} is ${stageNames(design, linkedIn)}`,
          { kind: 'stage', stateIds },
          'Name the action as one that may change it there, or let it be done before.',
          { at: 'linked', relationId },
        );
        for (const t of moves)
          if (crosses(t) && !named.includes(String(t.transitionId)))
            for (const actId of actsOfMove(design, String(t.transitionId)))
              needs.push({ actId, need });
        // An action that lets a record in from outside lets a new one in too.
        const lets = moves.some(
          (t) =>
            named.includes(String(t.transitionId)) &&
            inside.includes(target(t.toState)) &&
            crosses(t),
        );
        for (const one of live(design, 'operations')) {
          const { kind } = effectOf(one) as { kind: string };
          if (target(effectOf(one).entity) !== entityId) continue;
          if (kind === 'createRecordEffect' && !lets)
            needs.push({ actId: String(one.operationId), need });
          else if (
            ['updateRecordEffect', 'archiveRecordEffect'].includes(kind) ||
            (kind === 'setRelationEffect' && effectOf(one).later === true)
          )
            needs.push({
              actId: String(one.operationId),
              need: { ...need, whileIn: inside },
            });
        }
      }
    return { needs };
  },
});

/** A check of the owner's own, at a save or before an action. */
registerConfigBlock({
  block: 'rule',
  nature: {
    ...PLAIN,
    changed: { none: 'No change alters a check of a live design.' },
    takenOff: { none: 'No change takes a check off a live design.' },
  },
  reads: {
    formulaRules: `message boundOperationIds predicate@condition effect=refuse
      lifecycle taken`,
  },
  quiet: {
    'where the message stands, and how the check was tried': {
      formulaRules: `kind=validationRule ruleId targetId fieldAnchors
        absence(kind=validationThreeValued)
        trigger(kind=afterDefaultsOrChangedFields)
        existingRecords=grandfather examples(passes(*) refused(*))`,
    },
  },
  open: { 'formulaRules.askedWhen': 'it is asked only of some records' },
  states: (design): Statement => {
    const moves = new Set(
      live(design, 'operations')
        .filter((op) => effectOf(op).kind === 'transitionStateEffect')
        .map((op) => String(op.operationId)),
    );
    /** A link that is changed on a page of its own is a save like an edit. */
    const saves = (bound: readonly string[]): readonly string[] => {
      const of = rows(design, 'operations')
        .filter(
          (op) =>
            bound.includes(String(op.operationId)) &&
            effectOf(op).kind === 'updateRecordEffect',
        )
        .map((op) => target(effectOf(op).entity));
      return live(design, 'operations')
        .filter((op) => {
          const { kind, later, entity } = effectOf(op);
          return (
            kind === 'setRelationEffect' &&
            later === true &&
            of.includes(target(entity))
          );
        })
        .map((op) => String(op.operationId));
    };
    return {
      needs: live(design, 'formulaRules')
        // One that is asked only of some records stops nobody for sure; one on what
        // others take is asked on both sides, and stated there (`taken limit`).
        .filter(({ askedWhen, taken }) => askedWhen === undefined && !taken)
        .flatMap((rule) =>
          [
            ...((rule.boundOperationIds as string[] | undefined) ?? []),
            ...saves((rule.boundOperationIds as string[] | undefined) ?? []),
          ].map((actId) => ({
            actId,
            need: {
              block: 'rule',
              says: `the check “${String(rule.message)}” has to pass`,
              where: OWN,
              want: {
                kind: 'holds' as const,
                predicate: rule.predicate,
                // X3: a check before an action takes a plain yes alone.
                strict: moves.has(actId),
              },
              otherwise:
                rule.effect === 'refuse'
                  ? ('refuse' as const)
                  : ('warn' as const),
              cure: 'Change the check so that a record can pass it, or take it off.',
            },
          })),
        ),
    };
  },
});

const stepsOf = (approval: Json): readonly Approver[] => {
  const own = [
    ...(approval.lines ? [(approval.lines as Json).approver as Approver] : []),
    ...rows(approval, 'steps').map((one) => one.approver as Approver),
    ...rows(approval.inOrder, 'steps').map((one) =>
      one.when === undefined
        ? (one.approver as Approver)
        : { ...(one.approver as Approver), when: one.when },
    ),
  ];
  if (own.length) return own;
  return [(approval.approver as Approver | undefined) ?? { kind: 'anybody' }];
};
/** Somebody else says yes first. */
registerConfigBlock({
  block: 'approval',
  nature: { ...PLAIN, givesRight: true, ...SAME('requireApproval') },
  reads: {
    stateMachines: `transitions(approval(decider@ref requesterMayDecide
      approver(kind=role roleKey) steps(approver(kind=owner|role roleKey))
      lines(approver(kind=owner|role roleKey))
      inOrder(severalByOne steps(when@condition
        approver(kind=owner|role roleKey)))))`,
    operations: `changeApproval(decider@ref requesterMayDecide whileIn@ref
      approver(kind=role roleKey))`,
  },
  quiet: {
    'how it is written down': {
      stateMachines: 'transitions(approval(kind=moveApproval))',
      operations: 'changeApproval(kind=changeApproval)',
    },
    'when a step is asked: each is looked at as if it were': {
      stateMachines: `transitions(approval(steps(above)
        inOrder(steps(onlyWhatItReads withPrevious))))`,
    },
  },
  open: {
    'stateMachines.transitions.approval.amount':
      'which total the steps go by, and who fills it in',
    'stateMachines.transitions.approval.lines.checks':
      'what a line is compared with, and what if that is empty',
    'stateMachines.transitions.approval.lines.relationId':
      'which lines are compared',
  },
  states: (design): Statement => {
    const need = (approval: Json, label: string): Need => ({
      block: 'approval',
      says: `“${label}” needs a yes from somebody who may give it`,
      where: OWN,
      want: {
        kind: 'yes',
        permissionId: target(approval.decider),
        steps: stepsOf(approval),
        alone: approval.requesterMayDecide === true,
        ...((approval.inOrder as Json | undefined)?.severalByOne === true
          ? { severalByOne: true as const }
          : {}),
      },
      otherwise: 'refuse',
      cure: 'Give the right to approve to a role that somebody else holds, name another approver, or let whoever asks approve as well.',
    });
    /** A yes for a change opens no stage that is closed for editing: the
     * program refuses to take the change at all (pressed). */
    const proposed = live(design, 'operations').flatMap((op): Act[] => {
      if (!op.changeApproval) return [];
      const entityId = target(effectOf(op).entity);
      const machine = machineOf(design, entityId);
      const from = rows(op.changeApproval, 'whileIn')
        .map(target)
        .filter(
          (one) =>
            machine &&
            op.precondition &&
            guardRefusesState(op.precondition, stateFieldIdOf(machine), one),
        );
      return from.length
        ? [
            {
              actId: `propose ${String(op.operationId)}`,
              block: 'approval',
              label: `Change ${labelOf(design, entityId)}`,
              entityId,
              by: person(design, op, narrowings(design)),
              from,
              ...{ shows: [], fills: [] },
              needs: [
                needOf(
                  'approval',
                  `a change while it is ${stageNames(design, from)} needs a yes`,
                  {
                    kind: 'never',
                    why: 'It is closed for editing there, and a yes does not open it.',
                  },
                  `Let ${labelOf(design, entityId)} be edited in that stage, or take the stage off the approval.`,
                ),
              ],
            },
          ]
        : [];
    });
    /** What decides who has to say yes stays as it was agreed, until the record
     * stands again where it was asked for (`approved-amount.ts`). */
    const agreed = eachMove(design, (machine, t) => {
      const by = rows((t.approval as Json | undefined)?.inOrder, 'steps')
        .flatMap(({ when }) => (when === undefined ? [] : operandsOf(when)))
        .filter(({ kind }) => kind !== 'path')
        .map(({ fieldId, relationId }) => String(fieldId ?? relationId));
      if (!by.length) return [];
      const from = target(t.fromState);
      const after = new Set([target(t.toState)]);
      for (const at of after)
        for (const one of rows(machine, 'transitions'))
          if (target(one.fromState) === at && target(one.toState) !== from)
            after.add(target(one.toState));
      return live(design, 'operations')
        .filter(
          (op) =>
            effectOf(op).kind === 'updateRecordEffect' &&
            target(effectOf(op).entity) === target(machine.entity),
        )
        .map((op) => ({
          actId: String(op.operationId),
          need: {
            ...needOf(
              'approval',
              `what the yes to “${String(t.label)}” went by (${[...new Set(by)].map((id) => `“${fieldLabel(design, id)}”`).join(', ')}) stays as it was agreed`,
              { kind: 'limit', values: [...new Set(by)], stays: true },
              'Let the record go back to where the yes is asked for.',
            ),
            whileIn: [...after],
          },
        }));
    });
    return {
      acts: proposed,
      needs: [
        ...agreed,
        ...eachMove(design, (_machine, t, actIds) =>
          t.approval
            ? actIds.map((actId) => ({
                actId,
                need: need(t.approval as Json, String(t.label)),
              }))
            : [],
        ),
        ...live(design, 'operations').flatMap((op) =>
          op.changeApproval
            ? [
                {
                  actId: String(op.operationId),
                  need: {
                    ...need(op.changeApproval as Json, 'Changes'),
                    whileIn: rows(op.changeApproval, 'whileIn').map(target),
                  },
                },
              ]
            : [],
        ),
      ],
    };
  },
});

/** A step, on an action or in a rule of the company. */
const STEP_READS = `operationId operationKind=action|move relationId
  whenLinkEmpty=stop whenRefused=goOn stepId madeBy setField(fieldId value:today()
  value:fixed(value) value:field(fieldId))`;
const STEP_QUIET = 'kind=linkedStep time=confirmation';
const stepsOpen = (place: string) =>
  Object.fromEntries(
    Object.entries({
      addLine: 'engine: which values of a booking the new line takes over',
      booked: 'engine: it acts on what the record has booked',
      keeps: 'engine: who has the other one afterwards',
      onDay: 'on which day an engine books it',
      undoes: 'it takes an earlier press back',
      whenNothing: 'engine: when there is nothing to do',
    }).map(([key, why]) => [`${place}.${key}`, why]),
  );
/** What an action does as well, its own steps and those a rule may ask for. */
registerConfigBlock({
  block: 'linked step',
  nature: {
    ...{ money: true, stock: true, givesRight: true },
    ...SAME('addLinkedStep'),
  },
  reads: {
    stateMachines: `transitions(linkedSteps(${STEP_READS}))`,
  },
  quiet: {
    'when it is done, and where it stands': {
      stateMachines: `transitions(linkedSteps(${STEP_QUIET}))`,
    },
  },
  open: {
    ...stepsOpen('stateMachines.transitions.linkedSteps'),
  },
  states: (design): Statement => {
    const merged = mergedSteps(design);
    const made = new Set(
      rows(design, 'documentGenerations')
        .filter(
          (one) =>
            (one.target as Json).kind === 'create' ||
            billGap(design, one) === null,
        )
        .map((one) => String(one.operationId)),
    );
    return {
      open: live(merged, 'stateMachines').flatMap((machine) =>
        rows(machine, 'transitions').flatMap((t) => {
          const step = stepsOfMove(merged, t).find(
            (one) =>
              one.operationKind !== 'move' &&
              !one.setField &&
              !made.has(one.operationId) &&
              // A move of what an earlier step made is a move all the same.
              effectOf(
                rowOf(design, 'operations', 'operationId', one.operationId) ?? {
                  effect: {},
                },
              ).kind !== 'transitionStateEffect',
          );
          return step
            ? [
                {
                  block: 'linked step',
                  entityId: target(machine.entity),
                  subject: String(t.transitionId),
                  why: `“${String(t.label)}” also presses a button of an engine; what that asks for inside is stated by no declaration yet.`,
                },
              ]
            : [];
        }),
      ),
    };
  },
});
type Step = ReturnType<typeof stepsOfMove>[number];
/** Of a step that takes a record which can be booked, or lets it go: the stages
 * in which nobody books that one. Whoever has it can always finish, wherever it
 * stands, and nobody else sets it free (`record-hold.ts`). */
const heldBy = (
  design: unknown,
  { relationId, operationId, operationKind, rule }: Step,
): {
  readonly entityId: string;
  readonly stopped: readonly string[];
} | null => {
  if (!relationId || operationKind !== 'move' || rule) return null;
  const entityId = linkTo(design, relationId);
  const machine = machineOf(design, entityId);
  const op = rowOf(design, 'operations', 'operationId', operationId);
  const move = rows(machine, 'transitions').find(
    (t) => t.transitionId === target(effectOf(op ?? {}).transition),
  );
  if (!machine || !move) return null;
  const stopped = [
    ...blockedStatesOf(
      rows(design, 'operations'),
      entityId,
      stateFieldIdOf(machine),
    ),
  ];
  return [move.fromState, move.toState].some((one) =>
    stopped.includes(target(one)),
  )
    ? { entityId, stopped }
    : null;
};
/** What a step writes: a fixed value, a copy of the own record's, or the day. */
const setsOf = ({ fieldId, value }: Step['setField'] & object) => ({
  sets: fieldId,
  ...(value.kind === 'fixed'
    ? { to: value.value }
    : value.kind === 'field'
      ? { copies: value.fieldId }
      : { today: true as const }),
});
/** The steps of every action, for the walk (`also`). */
export function alsoOf(
  design: unknown,
): ReadonlyMap<string, NonNullable<Act['also']>> {
  const merged = mergedSteps(design);
  return new Map(
    eachMove(design, (machine, t, actIds) => {
      const own = rows(merged, 'stateMachines').find(
        (m) => m.machineId === machine.machineId,
      )!;
      const move = rows(own, 'transitions').find(
        (one) => one.transitionId === t.transitionId,
      );
      const steps = stepsOfMove(merged, move);
      return steps.length
        ? actIds.map(
            (actId) =>
              [
                actId,
                steps.map((step) => ({
                  actId: step.operationId,
                  where: step.relationId
                    ? { at: 'linked' as const, relationId: step.relationId }
                    : OWN,
                  ...(step.rule ? { ifSaid: step.rule.logicBlockId } : {}),
                  ...(heldBy(design, step) ? { holds: true as const } : {}),
                  ...(step.setField ? setsOf(step.setField) : {}),
                  ...(step.madeBy
                    ? {
                        madeBy: String(
                          steps.find(({ stepId }) => stepId === step.madeBy)
                            ?.operationId,
                        ),
                      }
                    : {}),
                  ...(step.whenRefused === 'goOn' || step.rule
                    ? { mayStay: true as const }
                    : {}),
                })),
              ] as const,
          )
        : [];
    }),
  );
}
/** A copy asks for what it copies, and the day of the press for a calendar. */
const writes = (
  design: unknown,
  { fieldId, value }: Step['setField'] & object,
  goesOn: boolean,
): Need => {
  const from = value.kind === 'field' ? value.fieldId : CALENDAR.id;
  const day = from === CALENDAR.id;
  return {
    ...needOf(
      'step over a link',
      day
        ? `the action writes the day it is for “${fieldLabel(design, fieldId)}”, by the business calendar of the company`
        : `“${fieldLabel(design, from)}” has to be filled in, because the action copies it to “${fieldLabel(design, fieldId)}”`,
      { kind: 'filled', value: from },
      day
        ? SET_UP_CURE
        : `Make “${fieldLabel(design, from)}” a must, or let it be filled in where the action begins.`,
    ),
    ...(goesOn ? { otherwise: 'warn' as const } : {}),
  };
};
const SET_FREE = 'Let the one that holds it finish, or call that one off.';
registerConfigBlock({
  block: 'step over a link',
  nature: { ...PLAIN, ...SAME('addLinkedStep') },
  reads: {
    stateMachines: `transitions(linkedSteps(relationId whenLinkEmpty=stop
      whenRefused=goOn setField(fieldId value:field(fieldId))))`,
  },
  states: (design): Statement => ({
    needs: eachMove(mergedSteps(design), (_machine, t, actIds) => [
      ...stepsOfMove(mergedSteps(design), t).flatMap((step) => {
        const held = heldBy(design, step);
        const free = rows(
          machineOf(design, held?.entityId ?? ''),
          'transitions',
        )
          .filter(
            (one) =>
              held!.stopped.includes(target(one.fromState)) &&
              !held!.stopped.includes(target(one.toState)),
          )
          .flatMap((one) => actsOfMove(design, String(one.transitionId)));
        const why = `“${fieldLabel(design, String(step.relationId))}” can hold it, and as long as it does nobody else sets it free. Which one holds it is not followed.`;
        return free.map((actId) => ({
          actId,
          need: needOf('held', why, { kind: 'open', why }, SET_FREE),
        }));
      }),
      ...stepsOfMove(mergedSteps(design), t).flatMap(({ setField, ...step }) =>
        setField && setField.value.kind !== 'fixed'
          ? actIds.map((actId) => ({
              actId,
              need: writes(
                design,
                setField,
                step.whenRefused === 'goOn' || step.rule !== undefined,
              ),
            }))
          : [],
      ),
      ...stepsOfMove(mergedSteps(design), t)
        .filter((step) => step.relationId && step.whenLinkEmpty === 'stop')
        .flatMap((step) =>
          actIds.map((actId) => ({
            actId,
            need: {
              ...needOf(
                'step over a link',
                `“${fieldLabel(design, String(step.relationId))}” has to be filled in, because ${step.rule ? 'a rule of the company may do' : 'the action also does'} something there`,
                { kind: 'filled', value: String(step.relationId) },
                'Let the link be a must when the record is made, or take the step off the action.',
              ),
              // A rule may answer no: that is never the same as “never asks”.
              ...(step.rule ? { sometimes: true as const } : {}),
            },
          })),
        ),
    ]),
  }),
});

const pairOf = ({ from, to }: Json) => ({ from: String(from), to: String(to) });
/** A button that makes a record out of this one. */
registerConfigBlock({
  block: 'button',
  nature: {
    ...{ money: true, stock: true, givesRight: true },
    changed: {
      by: ['declareDocumentGeneration'],
      but: 'what it copies and where to',
    },
    takenOff: { none: 'No change takes a button off a live design.' },
  },
  reads: {
    documentGenerations: `operationId label lifecycle sourceEntityId gateStateIds
      gateWhen(facts(kind=choice|field|link|yes field link is=empty|filled options))
      target:create(entityId repeat=eachPress|once backLinkRelationId header(from to) stampFieldIds
        mark(fieldId optionId) perLinked(relationId stateIds) perLine(relationId)
        lines(fromRelationId toRelationId
          backLinkRelationId map(from to)))
`,
  },
  quiet: {
    'its words': { documentGenerations: 'gateWhen(message)' },
  },
  open: {
    ...Object.fromEntries(
      [...['correctedTime', 'unusedTime']].map((kind) => [
        `documentGenerations.target:${kind}`,
        'engine: what a document of the books, of hours or of stock needs',
      ]),
    ),
    'documentGenerations.rules': 'what is asked of the figures it takes over',
  },
  states: (design): Statement => {
    const narrowed = narrowings(design);
    const acts: Act[] = [];
    const open: NonNullable<Statement['open']>[number][] = [];
    for (const one of live(design, 'documentGenerations')) {
      const op = live(design, 'operations').find(
        (o) => o.operationId === one.operationId,
      );
      if (!op) continue;
      const goal = one.target as Json;
      const entityId = String(one.sourceEntityId);
      const facts = rows(one.gateWhen, 'facts').map((fact): unknown => {
        const field = {
          ...NODE,
          kind: 'field',
          fieldId: fact.field,
          select: 'value',
        };
        const asked =
          fact.kind === 'link'
            ? { ...NODE, kind: 'link', relationId: fact.link }
            : field;
        const given = { ...NODE, kind: 'required', operand: asked };
        const is = (value: unknown, kind: string) => ({
          ...NODE,
          kind: 'comparison',
          operator: 'equal',
          left: field,
          right: { ...NODE, kind: 'literal', scalar: { kind, value } },
        });
        return fact.kind === 'choice'
          ? {
              ...NODE,
              kind: 'any',
              terms: (fact.options as string[]).map((id) => is(id, 'text')),
            }
          : fact.kind === 'yes'
            ? is(true, 'boolean')
            : fact.is === 'filled'
              ? given
              : { ...NODE, kind: 'not', term: given };
      });
      const there = filledWhileThere(one);
      const makes = String(goal.entityId ?? goal.documentEntityId ?? '');
      const bill:
        | (Pick<Act, 'from'> & NonNullable<ReturnType<typeof statedCredit>>)
        | null = statedBill(design, one) ?? statedCredit(design, one);
      const make = statedMake(design, one);
      // One record for each that links here: their values are copied then.
      const each = (goal.perLinked ?? goal.perLine) as Json | undefined;
      const eachOf = each && linkFrom(design, String(each.relationId));
      const copiedFrom = (id: string): Where =>
        each && entityOfValue(design, id) === eachOf
          ? { at: 'here', relationId: String(each.relationId), none: 'meets' }
          : OWN;
      const lined = goal.kind === 'create' ? (goal.lines as Json) : undefined;
      const linesTo = linkFrom(design, String(lined?.toRelationId));
      const required = (id: string) =>
        mustBeGiven(
          rowOf(design, 'fields', 'fieldId', id) ??
            rowOf(design, 'relations', 'relationId', id),
        );
      const label = `“${String(one.label)}”`;
      const needs: Need[] = [];
      const ask = (says: string, want: Want, cure: string, where?: Where) =>
        needs.push(needOf('button', says, want, cure, where));
      if (facts.length)
        ask(
          `the button ${label} is there only when its own condition holds`,
          {
            ...{ kind: 'holds', strict: true, there: true },
            predicate:
              facts.length === 1
                ? facts[0]
                : { ...NODE, kind: 'all', terms: facts },
          },
          'Change when the button is there, or let the record get those values.',
        );
      if (goal.repeat === 'once')
        ask(
          `${label} can be pressed once on one ${labelOf(design, entityId)}`,
          { kind: 'limit', values: [] },
          'Let it be pressed as often as it is needed.',
        );
      // What the new record has to have is copied from here, so it has to be
      // filled in here first, wherever that is.
      for (const { from, to } of rows(goal, 'header').map(pairOf))
        if (required(to))
          ask(
            `“${fieldLabel(design, from)}” has to be filled in, because the new ${labelOf(design, makes)} needs it`,
            copiedFrom(from).at === 'here'
              ? filledOnEach(design, from)
              : {
                  ...{ kind: 'filled', value: from },
                  // Empty, the button is not there: then it asks nobody.
                  ...(there.has(from) ? { asked: false } : {}),
                },
            copiedFrom(from).at === 'here'
              ? `Let a check of the company ask for “${fieldLabel(design, from)}” on each ${labelOf(design, eachOf!)}.`
              : `Let ${label} be there only while “${fieldLabel(design, from)}” is filled in.`,
            copiedFrom(from),
          );
      // And so for each line it copies.
      // Where only some of them are copied, none is asked for sure.
      for (const { from, to } of rows(
        lined?.only === undefined ? lined : undefined,
        'map',
      ).map(pairOf))
        if (required(to))
          ask(
            `“${fieldLabel(design, from)}” has to be filled in on every line, because each new ${labelOf(design, linesTo)} needs it`,
            filledOnEach(design, from),
            `Let a check of the company ask for “${fieldLabel(design, from)}” on those lines.`,
            {
              ...{ at: 'here', none: 'meets' },
              relationId: String(lined!.fromRelationId),
            },
          );
      // One is made for each that stands so: some have to get there.
      const stateIds = (each?.stateIds ?? []) as string[];
      if (each && stateIds.length)
        ask(
          `it makes one for each ${labelOf(design, eachOf ?? '')} that is ${stageNames(design, stateIds)}`,
          { kind: 'stage', stateIds, one: true },
          'Choose a stage those records get to.',
          { at: 'here', relationId: String(each.relationId), none: 'meets' },
        );
      const act: Act = {
        actId: String(one.operationId),
        block: 'button',
        label: String(one.label),
        entityId,
        by: withRights(
          withRights(
            person(design, op, narrowed),
            [...(make?.sees ?? []), ...(bill?.sees ?? [])].map((id) =>
              target(readOf(design, id)?.permission),
            ),
          ),
          make?.inside ?? [],
          'inside',
        ),
        ...unattended(op),
        ...(one.gateStateIds
          ? { from: [...(one.gateStateIds as string[])] }
          : bill?.from
            ? { from: bill.from }
            : {}),
        shows: [],
        fills: [],
        needs: [...needs, ...(bill?.needs ?? []), ...(make?.needs ?? [])],
        ...(bill ? { alsoMakes: bill.alsoMakes } : {}),
        ...(makes && !bill
          ? {
              alsoMakes: [
                {
                  entityId: makes,
                  // Only a new record says all it puts in; what an engine puts
                  // on a bill is its own.
                  ...(make?.record.copies
                    ? {
                        copies: make?.record.copies ?? [],
                        gives: [
                          ...(make?.record.gives ?? []),
                          ...[
                            goal.backLinkRelationId,
                            ...((goal.stampFieldIds as string[] | undefined) ??
                              []),
                          ]
                            .filter((to) => typeof to === 'string')
                            .map((to) => ({ to })),
                          ...(goal.mark
                            ? [
                                {
                                  to: String((goal.mark as Json).fieldId),
                                  answer: String((goal.mark as Json).optionId),
                                },
                              ]
                            : []),
                        ],
                        ...(each
                          ? {
                              each: String(each.relationId),
                              ...(stateIds.length ? { eachIn: stateIds } : {}),
                              ...(typeof goal.backLinkRelationId === 'string'
                                ? { eachBack: goal.backLinkRelationId }
                                : {}),
                            }
                          : {}),
                        ...(typeof goal.backLinkRelationId === 'string' && !each
                          ? {
                              back: goal.backLinkRelationId,
                              ...(goal.repeat === 'once'
                                ? { once: true as const }
                                : {}),
                            }
                          : {}),
                      }
                    : {}),
                },
                ...(linesTo
                  ? [
                      {
                        entityId: linesTo,
                        ...(make?.line.copies
                          ? { copies: make.line.copies }
                          : {}),
                        // The new record, the line it came from, and its number.
                        gives: [
                          ...[lined!.toRelationId, lined!.backLinkRelationId]
                            .filter((to) => typeof to === 'string')
                            .map((to) => ({ to })),
                          ...live(design, 'fields')
                            .filter(
                              (one) =>
                                target(one.entity) === linesTo &&
                                String(one.fieldId).endsWith('_line_number'),
                            )
                            .map((one) => ({ to: String(one.fieldId) })),
                          ...(make?.line.gives ?? []),
                        ],
                        each: String(lined!.fromRelationId),
                      },
                    ]
                  : []),
                ...(make?.alsoMakes ?? []),
              ],
            }
          : make?.alsoMakes.length
            ? { alsoMakes: make.alsoMakes }
            : {}),
        ...(make?.tells?.length ? { tells: make.tells } : {}),
      };
      acts.push(act);
      // What it can do beside takes more, and is asked as an act of its own.
      if (make?.apart && act.by.kind === 'person')
        acts.push({
          ...act,
          actId: `${act.actId} apart`,
          label: make.apart.label,
          by: withRights(
            withRights(act.by, make.apart.inside, 'inside'),
            make.apart.sees.map((id) => target(readOf(design, id)?.permission)),
          ),
          needs: [...act.needs, ...make.apart.needs],
          alsoMakes: [...(act.alsoMakes ?? []), ...make.apart.alsoMakes],
        });
      if (!make && !bill)
        open.push({
          block: 'button',
          entityId,
          subject: String(one.operationId),
          why: `“${String(one.label)}” reads what an engine keeps (“${String(goal.kind)}”); what it asks for inside is stated by no declaration yet.`,
        });
    }
    return { acts, open };
  },
});

/** Workflows: what starts one, and what it may do or propose. */
registerConfigBlock({
  block: 'workflow',
  nature: {
    ...{ money: true, stock: true, givesRight: true },
    ...SAME('saveWorkflow'),
  },
  reads: {
    workflows: `workflowId
      grants(operations proposes states(fills(act always perhaps)
        waits(for=answer|day|record|time atMostDays untilDay)))
      trigger:recordCreated(recordTypeId)
      trigger:recordTransitioned(recordTypeId toStateId)`,
  },
  quiet: {
    'what it may read, and its code by its number': {
      workflows: 'bodyDigest grants(queries reads)',
    },
    'it only starts it less often: it is looked at as if it always did': {
      workflows: `trigger:recordCreated(triggerVersion=v1)
        trigger:recordTransitioned(fromStateId triggerVersion=v1)`,
    },
  },
  open: {
    'workflows.trigger=*': 'engine: what starts it',
  },
  states: (design): Statement => {
    const asks = runNeeds(design);
    return {
      runs: rows(design, 'workflows').map((one) => {
        const trigger = one.trigger as Json | string;
        const grants = one.grants as {
          operations: string[];
          proposes?: string[];
          states?: WorkflowStates;
        };
        const at = typeof trigger === 'string' ? undefined : trigger;
        return {
          runId: String(one.workflowId),
          block: 'workflow',
          label: String(one.workflowId),
          startedBy:
            at?.kind === 'recordCreated'
              ? { makes: String(at.recordTypeId) }
              : at?.kind === 'recordTransitioned'
                ? {
                    entersStage: String(at.toStateId),
                    entityId: String(at.recordTypeId),
                  }
                : {
                    other: at ? String(at.kind) : String(trigger),
                    // The record that a value or a day of its own starts it by.
                    ...(typeof at?.recordTypeId === 'string'
                      ? { entityId: at.recordTypeId }
                      : {}),
                  },
          ...(asks.has(String(one.workflowId))
            ? { needs: asks.get(String(one.workflowId))! }
            : {}),
          does: grants.operations,
          proposes: grants.proposes ?? [],
          ...(grants.states && { fills: grants.states.fills }),
          decides: true,
        };
      }),
      open: rows(design, 'workflows')
        .filter((one) => (one.grants as Json).proposes !== undefined)
        // RING-1: one that states its waits, and every one of them ends.
        .filter((one) => {
          const states = (one.grants as Json).states as
            WorkflowStates | undefined;
          return !states || !waitsEnd(states);
        })
        .map((one) => ({
          block: 'workflow',
          subject: String(one.workflowId),
          entityIds: [String((one.trigger as Json).recordTypeId ?? '')].filter(
            Boolean,
          ),
          why: `The workflow “${String(one.workflowId)}” may wait for an answer; ${(one.grants as Json).states ? 'it states that it goes on waiting until there is one' : 'for how long stands in its own code and in no declaration'}.`,
        })),
    };
  },
});

/** A paper that goes out by email: to whom, and which paper. */
registerConfigBlock({
  block: 'sent paper',
  nature: {
    ...PLAIN,
    money: true,
    givesRight: true,
    ...SAME('declareDocumentEmail'),
  },
  reads: {
    documentEmails: `entityId templateId customerRelationId
      final(stateIds)`,
    openItems: 'entityId states(open partiallySettled settled)',
    staffRoles: 'choices=sendPapers',
  },
  quiet: {
    'what the paper and its reminders say': {
      documentEmails: 'subject words reminders(days subject words)',
    },
    'the action that makes it final: its stages say when that is': {
      documentEmails: 'final(operationId)',
    },
  },
  open: {
    'documentEmails.addressFieldId': 'who fills in the address it goes to',
  },
  states: (design): Statement => ({
    acts: rows(design, 'documentEmails').map((one): Act => {
      const entityId = String(one.entityId);
      const final = one.final as Json | undefined;
      const states = live(design, 'openItems').find(
        (item) => item.entityId === entityId,
      )?.states as Json | undefined;
      const from = final
        ? (final.stateIds as string[])
        : states
          ? ['open', 'partiallySettled', 'settled']
              .map((key) => states[key])
              .filter((id): id is string => typeof id === 'string')
          : undefined;
      return {
        actId: `send ${String(one.templateId)} ${entityId}`,
        block: 'sent paper',
        label: 'Send by email',
        entityId,
        // A role sends papers only by a tick of its own, which takes no other
        // right (`document_email_stored`, 0379), but to see the paper.
        by: {
          kind: 'person',
          rights: rightsOf(
            [documentSendPermission(entityId), 'press'],
            [target(readOf(design, entityId)?.permission), 'read'],
          ),
        },
        ...(from ? { from } : {}),
        shows: [],
        fills: [],
        needs: one.customerRelationId
          ? [
              needOf(
                'sent paper',
                `“${fieldLabel(design, String(one.customerRelationId))}” has to be filled in, because the paper goes there`,
                { kind: 'filled', value: String(one.customerRelationId) },
                'Make the link to the customer required, or let it be filled in before the paper is final.',
              ),
            ]
          : [],
      };
    }),
  }),
});

/** A company's own code at a save: what it reads has to be there. */
registerConfigBlock({
  block: 'own code',
  nature: {
    ...{ money: true, stock: true, givesRight: false },
    changed: { by: ['saveLogicBlock'] },
    takenOff: { by: ['removeCompanyRule', 'saveLogicBlock'] },
  },
  reads: {
    logicBlocks: `logicBlockId label
      inputs(key optional) outputs(key type)
      uses(entityId inputs(port fieldId link=filled)
        sets(port fieldId decimals when=always|whenEmpty)
        proposes(transitionId position steps(port step(${STEP_READS}))))
      ring(reads needs answers(*(kind=between|day|oneOf|text|yesNo least most values empty))
        reasonPort refuses(reason says helps:act(actId) helps:change(fieldIds))
        asksYes)`,
  },
  quiet: {
    'what the program is, and how it was tried': {
      logicBlocks: `description body compiled(executable)
        examples(label input@any output@any)
        inputs(label type=boolean|date|integer|rows|text columns(key label optional type=boolean|date|integer|text))
        outputs(label type=boolean|date|integer|picture|rows|text
          columns(key label optional type=boolean|date|integer|text))`,
    },
    'where it refuses: its ring says what helps, or it is not known': {
      logicBlocks: 'uses(guards(port message))',
    },
    'when it is done, and where it stands': {
      logicBlocks: `uses(proposes(steps(step(${STEP_QUIET}))))`,
    },
    'it draws a picture, and changes nothing': {
      logicBlocks: `draws(surfaceId viewId rows today
        columns(columnId decimals hidden port)
        height(narrow=large|long|medium|small|veryLong
          wide=large|long|medium|small|veryLong))`,
    },
  },
  open: {
    ...stepsOpen('logicBlocks.uses.proposes.steps.step'),
    'logicBlocks.looksUp':
      'what it finds elsewhere, and what if that is nothing',
    'logicBlocks.uses.inputs.decimals': 'a number it may not be able to read',
    'logicBlocks.uses.sets.minimum': 'what if its answer is under this',
    'logicBlocks.uses.sets.maximum': 'what if its answer is over this',
  },
  states: (design): Statement => {
    const needs: NonNullable<Statement['needs']>[number][] = [];
    const keeps: NonNullable<Statement['keeps']>[number][] = [];
    const open: NonNullable<Statement['open']>[number][] = [];
    for (const block of rows(design, 'logicBlocks'))
      for (const use of rows(block, 'uses')) {
        const entityId = String(use.entityId);
        const actIds = use.proposes
          ? actsOfMove(design, String((use.proposes as Json).transitionId))
          : writersOf(design, entityId);
        // One that only fills in what is empty runs when a record is made, and
        // only where that value was left empty (`logic-block-binding.ts` 264).
        const spare =
          !use.proposes &&
          rows(use, 'sets').length > 0 &&
          !rows(use, 'guards').length &&
          rows(use, 'sets').every((set) => set.when === 'whenEmpty');
        const made = writersOf(design, entityId, ['createRecordEffect']);
        for (const input of rows(use, 'inputs')) {
          const port = rows(block, 'inputs').find((p) => p.key === input.port);
          if (!port || port.optional === true || input.link) continue;
          for (const actId of spare ? made : actIds)
            needs.push({
              actId,
              need: {
                ...needOf(
                  'own code',
                  `“${fieldLabel(design, String(input.fieldId))}” has to be filled in, because “${String(block.label)}” reads it`,
                  { kind: 'filled', value: String(input.fieldId) },
                  `Make “${fieldLabel(design, String(input.fieldId))}” a must on the form, or let “${String(block.label)}” work without it.`,
                ),
                ...(spare && {
                  sometimes: true as const,
                  whenAnyBlank: rows(use, 'sets').map((set) =>
                    String(set.fieldId),
                  ),
                }),
              },
            });
        }
        const ring = block.ring as unknown as CodeRing | undefined;
        for (const set of rows(use, 'sets')) {
          const said = ring?.answers[String(set.port)];
          keeps.push({
            value: String(set.fieldId),
            by: String(block.label),
            ...(set.when === 'always' ? { only: true as const } : {}),
            gives: said
              ? {
                  kind: 'stated',
                  answers:
                    said.kind === 'between' && Number(set.decimals) > 0
                      ? { ...said, places: Number(set.decimals) }
                      : said,
                }
              : {
                  kind: 'notFollowed',
                  how: `is given by the program “${String(block.label)}”, which does not say what it may answer`,
                },
          });
        }
        if (use.proposes) continue; // a rule that fails is gone on without
        if (!ring) {
          open.push({
            block: 'own code',
            entityId,
            subject: String(block.logicBlockId),
            why: `“${String(block.label)}” can refuse a save, and it does not say what helps then.`,
          });
          continue;
        }
        const wrong = codeRingProblem(
          block as unknown as LogicBlockDefinition,
          ring,
        );
        const add = (want: Want, says: string, cure: string) =>
          needs.push(
            ...actIds.map((actId) => ({
              actId,
              need: needOf('own code', says, want, cure),
            })),
          );
        if (wrong)
          add(
            { kind: 'never', why: wrong },
            `“${String(block.label)}” has to state what it may answer`,
            'Let the program state it, and save it again.',
          );
        for (const { says, helps } of ring.refuses)
          if (helps.kind === 'act')
            add(
              { kind: 'settled', by: [helps.actId] },
              `“${String(block.label)}” may answer “${says}”, and what helps then has to be possible`,
              'Name something that somebody can do, or give somebody the right to do it.',
            );
          else
            for (const id of helps.fieldIds)
              add(
                { kind: 'filled', value: id, asked: false },
                `“${String(block.label)}” may answer “${says}”, and “${fieldLabel(design, id)}” has to be there to change`,
                'Show that field on the form, or name another way to help.',
              );
      }
    for (const { fieldId, entityId, first, second, kind } of codeQuarrels(
      design,
    )) {
      const box = `“${fieldLabel(design, fieldId)}”`;
      const why =
        kind === 'both'
          ? `“${first}” and “${second}” both give ${box} a value at every save, and not the same one: only what “${second}” says is kept`
          : `“${first}” may leave ${box} empty, and “${second}” cannot do without it`;
      for (const actId of writersOf(design, entityId))
        needs.push({
          actId,
          need: needOf(
            'own code',
            `two programs want different things of ${box}`,
            { kind: 'never', why },
            kind === 'both'
              ? `Let only one of them fill in ${box}.`
              : `Let “${first}” always answer, or “${second}” work without it.`,
          ),
        });
    }
    return { needs, keeps, open };
  },
});

/** Rights and roles are read by the walk itself (WHO). */
registerConfigBlock({
  block: 'role',
  nature: {
    ...PLAIN,
    givesRight: true,
    changed: {
      by: ['saveStaffRole', 'narrowPermission', 'unNarrowPermission'],
    },
    takenOff: {
      none: 'No change takes a role off a live design; it is taken from people.',
    },
  },
  reads: {
    permissions: 'permissionId lifecycle=active|retired byNameOnly',
    staffRoles: 'roleKey label applicationPermissions',
    operationRoleNarrowings: 'operationId roleKey own',
  },
  quiet: {
    'its name and its place': {
      permissions: `kind=permissionDefinition label resource@ref
        action=archive|create|read|restore|transition|update`,
      modules: `kind=moduleDefinition moduleId label icon orderKey
        lifecycle=active|retired ownerPackageId
        composition(kind=compositionSeam status=unsupported)`,
    },
    'rights on pages of ours, which no action of the design takes': {
      staffRoles: `manageStaff
        choices=addFiles|addParties|customers|holdStock|items|locations|makePapers|openFiles|ownResult|prepareMonth|releaseStock|reportFigures`,
    },
  },
  open: {
    'staffRoles.sharedNames': 'which records of all companies it may change',
  },
  states: () => ({}),
});

/**
 * Places nobody has stated yet, each with what it would take. The check says
 * "not known" of every design that has one, and each counts as money, as stock
 * and as a right until it says otherwise. Whoever states one takes its line off.
 */
for (const [place, because] of [
  [
    'billingPlans',
    'engine: what a price rule needs of a record before it bills',
  ],
  ['connectorBindings', 'an outside service that fills an address'],
  ['customerLinks', 'a customer who answers over a link; it ends by itself'],
  ['documentFields', 'a file or a signature: who gives it, and in which stage'],
  ['documentTaxes', 'engine: the tax code of a line before it is issued'],
  ['fileImports', 'which boxes a file fills in'],
  ['operations.opens', 'a step that opens a record: its required values'],
  ['operations.workLog', 'engine: what a log entry needs'],
  ['ownCompanyBills', 'engine: a bill between two companies of one owner'],
  ['recordFollowers', 'a record that moves when another one does'],
  ['roleReads', 'what a role does not see, and so cannot fill in'],
  ['cardCollections', 'cards that gather records; nobody has tried it'],
  ['documentMatches', 'engine: which papers have to agree, and by how much'],
  ['mapPlacements', 'where a map stands; nobody has tried it'],
  ['ownPages', 'what each part of a page of its own offers to do'],
  ['stockBack', 'within how many days goods may come back'],
] as const)
  notKnownYet(place, because);
