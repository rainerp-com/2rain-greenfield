/**
 * Customize patch application, declareDocumentGeneration (X5-DOCGEN slice 1;
 * the member is declared in `../document-generation.ts`, the design is
 * `docs/design-notes/X5-DOCGEN.md` §2.3).
 *
 * Slice 1 applies the `create` target (Raise) and refuses `bill` by name. It
 * writes, on a copy committed only when every check passes: the
 * `documentGenerations` entry, a dedicated grant copied from the target's
 * create grant, the generate action (registered capability, reading back the
 * source's get, confirmed as the target's own create is), the capability
 * requirement, and a record Task on the source's page bound to the record and
 * its revision. The refusal sentences come from the same binder the compiler
 * calls (`documentGenerationProblem`), so an applied generation compiles.
 */
import { askedOfNobody } from '../../../canonical-model/src/older-may-lack.js';
import { buttonCondition, factOffers } from '../when-then.js';
import type { BillRules } from '../../../canonical-model/src/bill-rules.js';
import { withoutPartner } from '../../../canonical-model/src/created-lists.js';
import {
  billRulesProblem,
  readyStagesProblem,
} from '../../../canonical-model/src/document-generation.js';
import {
  DOCGEN_CAPABILITY,
  docgenLineUnit,
  toldApart,
  docgenLineNumberFieldId,
  documentGenerationProblem,
  canonicalize,
  createdLists,
  type DocumentGenerationCreateLines,
  type DocumentGenerationCreateMapping,
  lineStockBindings,
  normalizeApplicationPackage,
  TAKE_BACK_REASON,
  type DocumentGenerationDeclaration,
  type DocumentGenerationLineWords,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import {
  DeclareDocumentGenerationSchema,
  deriveGenerationIds,
  generationLineTables,
  type CreateLinesMember,
  type DeclareDocumentGeneration,
  type LineWords,
} from '../document-generation.js';
import { relaxDraftedDocumentFields } from './billing-binding.js';
import { recordComposition } from './editor.js';
import {
  type Json,
  type Outcome,
  RECORD_ACTION_DISPLAY_LIMIT,
  localOf,
  nextOrder,
  refusal,
  version,
} from './shared.js';

const invalid = (message: string) =>
  refusal('CUSTOMIZE_DOCUMENT_GENERATION_INVALID', message);

const ref = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: version,
  targetId,
});

const rows = (authored: Json, key: string): Json[] =>
  Array.isArray(authored[key]) ? (authored[key] as Json[]) : [];

/** Kept for the drafter's refusal list (slice 1 refused bill by name). */
export const BILL_NOT_YET =
  'Billing lines onto an invoice is not available yet; a later version adds it.';

export function declareDocumentGeneration(
  authored: Json,
  patch: DeclareDocumentGeneration,
): Outcome | null {
  return buildGeneration(authored, patch, false);
}

// The live target catalog reads a parsed, normalized release. Re-normalizing
// those rows as authored input is invalid. This probe runs the same binder
// against a private proposed copy and never writes to the serving definition.
export function generationChoiceProblem(
  definition: VersionedNormalizedApplicationPackage,
  patch: DeclareDocumentGeneration,
): Outcome | null {
  return buildGeneration(definition as unknown as Json, patch, true);
}

/**
 * CLOCK-FIX-1: the button that gives back clocked time corrected after it was
 * invoiced. It comes only with "Correct time" (declareTimeCorrections), never
 * by itself, and is otherwise the button for time not used.
 */
export function declareCorrectedTimeCredit(
  authored: Json,
  button: {
    readonly source: string;
    readonly document: string;
    readonly describe?: string | undefined;
  },
): Outcome | null {
  const { source, document, describe } = button;
  const stem = `${localOf(source).replace(/^custom_/u, '')}_time_back`;
  const namespace = source.split(':')[0]!;
  return buildGeneration(
    authored,
    DeclareDocumentGenerationSchema.parse({
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: CORRECTED_TIME_LABEL,
      source,
      target: {
        kind: 'unusedTime',
        document,
        ...(describe && { describe }),
      },
      ids: {
        stem,
        operationId: `${namespace}:operation.custom_${stem}_generate`,
        permissionId: `${namespace}:permission.custom_${stem}_generate`,
      },
    }),
    false,
    true,
  );
}
export const CORRECTED_TIME_LABEL = 'Draft a credit for corrected time';

/**
 * APP-SIZE-1: what trying one pair writes, copied, and nothing else: the whole
 * design was copied for every pair of record types, so the offers of a large
 * company took most of a minute. Added rows, the presence of a field, and the
 * actions and slots of the source's page. The rest stays the served release's
 * own, which is frozen: a write that is forgotten here throws.
 */
function probedCopy(authored: Json, detailId: string): Json {
  const copy = (table: string) => [...rows(authored, table)];
  return {
    ...authored,
    permissions: copy('permissions'),
    operations: copy('operations'),
    capabilityRequirements: copy('capabilityRequirements'),
    documentGenerations: copy('documentGenerations'),
    fields: rows(authored, 'fields').map((field) => ({ ...field })),
    surfaces: rows(authored, 'surfaces').map((surface) =>
      surface.surfaceId === detailId ? structuredClone(surface) : surface,
    ),
  };
}

function buildGeneration(
  authored: Json,
  patch: DeclareDocumentGeneration,
  probe: boolean,
  corrected = false,
): Outcome | null {
  const target = patch.target;
  if (target.kind === 'words') return setLineWords(authored, patch, target);
  if (target.kind === 'ready') return setReadyStages(authored, patch, target);
  if (target.kind === 'dated') return setBillDay(authored, patch, target);
  if (target.kind === 'condition')
    return setButtonCondition(authored, patch, target);
  if (target.kind === 'answers') return setAnswers(authored, patch, target);
  if (target.kind === 'files') return setFiles(authored, patch, target);
  if (target.kind === 'rules') return setBillRules(authored, patch, target);
  // The record the grant and the confirmation are copied from: the created
  // type's, or (bill) the invoice type's.
  // BILLABLE-SOURCES-1: a collect button sits on the invoice type itself.
  const made =
    target.kind === 'create'
      ? target.entity
      : target.kind === 'bill' ||
          target.kind === 'credit' ||
          target.kind === 'unusedTime'
        ? target.document
        : patch.source;
  const entities = rows(authored, 'entities');
  const source = entities.find((e) => e.entityId === patch.source);
  const created = entities.find((e) => e.entityId === made);
  if (!source || !created)
    return invalid(
      target.kind === 'create'
        ? 'Choose two company-owned record types you built.'
        : 'Choose a company-owned record type you built and an invoice type.',
    );
  const namespace = patch.source.split(':')[0]!;
  const generated = (entityId: string, kind: string, suffix: string) =>
    `${entityId.split(':')[0]}:${kind}.${localOf(entityId)}_${suffix}`;
  const operations = rows(authored, 'operations');
  const permissions = rows(authored, 'permissions');
  const get = rows(authored, 'queries').find(
    (q) => q.queryId === generated(patch.source, 'query', 'get'),
  );
  const createOp = operations.find(
    (o) => o.operationId === generated(made, 'operation', 'create'),
  );
  const createGrant = permissions.find(
    (p) => p.permissionId === generated(made, 'permission', 'create'),
  );
  const update = operations.find(
    (o) => o.operationId === generated(patch.source, 'operation', 'update'),
  );
  if (!get || !createOp || !createGrant || !update)
    return invalid('Choose two company-owned record types you built.');
  const sourceLabel = String(source.label);
  const builtInTarget =
    target.kind === 'create' && !/:entity\.custom_/u.test(target.entity);
  const admission = (createOp.generationTarget ?? undefined) as
    { stamp?: string[] } | undefined;

  // Derived IDs: recorded ones are replayed verbatim, never re-derived.
  const ids =
    patch.ids ??
    deriveGenerationIds(patch, (id) =>
      operations.some((o) => o.operationId === id),
    );
  if (target.kind === 'create') {
    // What says more than from and to stands under its own key, where the
    // reviewer and the database look for it.
    const plain = new Set<string>(
      [
        target.header,
        target.lines?.map,
        ...(target.moreLines ?? []).map((l) => l.map),
      ]
        .flatMap((map) => map ?? [])
        .map(({ from }) => from),
    );
    for (const { fieldId, fieldType, label: name } of rows(
      authored,
      'fields',
    )) {
      const kind = (fieldType as Json | undefined)?.kind;
      if (!plain.has(String(fieldId)) || builtInTarget) continue;
      if (kind === 'dateTimeFieldType')
        return invalid(
          `${String(name)} has a time. List it among the dates that are copied with a time.`,
        );
      if (kind === 'addressFieldType')
        return invalid(
          `${String(name)} is an address. List it among the addresses.`,
        );
    }
    const many = [target, target.lines, ...(target.moreLines ?? [])].some(
      (one) => one && copiesOf(one).length > 24,
    );
    if (many)
      return invalid(
        `${patch.label} copies at most 24 values into the record, and 24 into each of its lists.`,
      );
    const empty = [target.lines, ...(target.moreLines ?? [])].some(
      (one) => one && !copiesOf(one).length,
    );
    if (empty)
      return invalid(
        `${patch.label} copies nothing into a list. Choose at least one value for each list.`,
      );
  }
  const beside = besideProblem(authored, patch, made, {
    source: sourceLabel,
    created: String(created.label),
  });
  if (beside) return beside;
  const twice = probe ? billedOntoAnotherType(authored, patch) : null;
  if (twice) return invalid(twice);
  // START-UNDO-1: whoever may press it may undo it, and nobody else: the undo
  // takes the right of the press, and brings none of its own.
  const undone =
    target.kind === 'takeBack'
      ? operations.find(
          (o) => o.operationId === target.press && o.lifecycle !== 'retired',
        )
      : // LINES-MOVE-1: whoever may edit the record; its lines and a new one
        // are asked for by their own doors.
        target.kind === 'moveLines'
        ? update
        : undefined;
  if (target.kind === 'takeBack' && !undone)
    return invalid(
      `Choose a button of ${sourceLabel} that makes records, or an action of it that does.`,
    );
  const taken = (
    [
      ['Permission', 'permissions', 'permissionId', ids.permissionId],
      ['Action', 'operations', 'operationId', ids.operationId],
    ] as const
  ).find(([, table, key, value]) =>
    rows(authored, table).some((row) => row[key] === value),
  );
  if (taken)
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      target.kind === 'takeBack'
        ? `${taken[0]} ${taken[3]} already exists. ${sourceLabel} already has a button that undoes “${String(undone?.label)}”.`
        : target.kind === 'moveLines'
          ? `${taken[0]} ${taken[3]} already exists. ${sourceLabel} already has a button that moves these lines.`
          : `${taken[0]} ${taken[3]} already exists. ${sourceLabel} already has a button that creates a ${String(created.label)}.`,
    );

  const detailId = `${namespace}:surface.${localOf(patch.source)}_detail`;
  const work = probe
    ? probedCopy(authored, detailId)
    : structuredClone(authored);
  const find = (table: Json[], key: string, value: string) =>
    table.find((row) => row[key] === value)!;
  if (!undone)
    rows(work, 'permissions').push({
      ...find(
        rows(work, 'permissions'),
        'permissionId',
        String(createGrant.permissionId),
      ),
      permissionId: ids.permissionId,
    });
  const operation: Json = {
    ...find(
      rows(work, 'operations'),
      'operationId',
      String(update.operationId),
    ),
    operationId: ids.operationId,
    label: patch.label,
    tier: 'o1',
    // Q4: Raise is confirmed as the target's own create is; Bill always by
    // a person (§4, D7).
    // X5-DOCGEN-3b: a raise into a built-in record type (a purchase order)
    // is always confirmed by a person (design note §Walk, assistant).
    confirmation:
      target.kind !== 'create' || builtInTarget || target.perLinked
        ? 'humanRequired'
        : (createOp.confirmation ?? 'none'),
    permission: undone
      ? structuredClone(undone.permission)
      : ref('permissionReference', ids.permissionId),
    readBack: ref('queryReference', String(get.queryId)),
    effect: {
      kind: 'registeredCapabilityEffect',
      schemaVersion: version,
      capability: ref('capabilityReference', DOCGEN_CAPABILITY),
    },
  };
  delete operation.precondition;
  // PAIRS-FIX-1: Edit's own approval stays on Edit; it is about edits.
  delete operation.changeApproval;
  rows(work, 'operations').push(operation);
  const requirements = (work.capabilityRequirements ??= []) as Json[];
  if (!requirements.some((c) => c.capabilityId === DOCGEN_CAPABILITY))
    requirements.push({
      capabilityId: DOCGEN_CAPABILITY,
      capabilityVersion: 1,
      declaredEffects: ['recordMutation'],
      kind: 'capabilityRequirement',
      requiredProjections: [
        'storage',
        'policy',
        'query',
        'operation',
        'surface',
        'agent',
        'reporting',
        'verification',
      ],
      schemaVersion: version,
      supportStatus: 'supported',
    });
  let declaration: DocumentGenerationDeclaration;
  if (target.kind === 'create')
    declaration = {
      schemaVersion: 'v6',
      operationId: ids.operationId,
      label: patch.label,
      sourceEntityId: patch.source,
      ...(patch.gate && { gateStateIds: patch.gate.states }),
      target: {
        kind: 'create',
        entityId: target.entity,
        ...(target.backLink && { backLinkRelationId: target.backLink }),
        ...(builtInTarget &&
          admission?.stamp?.length && { stampFieldIds: admission.stamp }),
        ...(!builtInTarget &&
          target.stamp && { stampFieldIds: [target.stamp] }),
        header: copiesOf(target),
        ...(target.lines && { lines: listOf(target.lines) }),
        ...(target.moreLines && { moreLines: target.moreLines.map(listOf) }),
        ...(target.ownLine && {
          ownLine: {
            toRelationId: target.ownLine.to,
            map: target.ownLine.map,
            ...(target.ownLine.unit && {
              unit: {
                toFieldId: target.ownLine.unit.into,
                itemRelationId: target.ownLine.unit.item,
                baseUnitFieldId: `${patch.source.split(':')[0]!}:field.item_base_unit`,
              },
            }),
          },
        }),
        ...(target.perLine && {
          perLine: { relationId: target.perLine.relation },
        }),
        ...(target.perLinked && {
          perLinked: {
            relationId: target.perLinked.link,
            stateIds: target.perLinked.states,
          },
        }),
        repeat: target.repeat,
        ...(target.mark && {
          mark: { fieldId: target.mark.field, optionId: target.mark.option },
        }),
      },
    };
  else if (target.kind === 'collect') {
    const collect = collectDeclaration(work, patch, target);
    if (typeof collect === 'string') return invalid(collect);
    declaration = {
      schemaVersion: 'v6',
      operationId: ids.operationId,
      label: patch.label,
      sourceEntityId: patch.source,
      ...(patch.gate && { gateStateIds: patch.gate.states }),
      target: collect.target,
    };
    // Collected lines carry no line number, as billed lines do not.
    const lineNumberId = docgenLineNumberFieldId(collect.lineEntityId);
    for (const f of rows(work, 'fields'))
      if (f.fieldId === lineNumberId) askedOfNobody(f);
  } else if (target.kind === 'credit') {
    declaration = {
      schemaVersion: 'v6',
      operationId: ids.operationId,
      label: patch.label,
      sourceEntityId: patch.source,
      ...(patch.gate && { gateStateIds: patch.gate.states }),
      target: {
        kind: 'credit',
        documentEntityId: target.document,
        takeOperationId: target.take,
        quantityFieldId: target.quantity,
        ...(target.describe && { describeFieldId: target.describe }),
      },
    };
  } else if (target.kind === 'unusedTime') {
    declaration = {
      schemaVersion: 'v6',
      operationId: ids.operationId,
      label: patch.label,
      sourceEntityId: patch.source,
      ...(patch.gate && { gateStateIds: patch.gate.states }),
      target: {
        kind: corrected ? 'correctedTime' : 'unusedTime',
        documentEntityId: target.document,
        ...(target.describe && { describeFieldId: target.describe }),
      },
    };
  } else if (target.kind === 'takeBack') {
    declaration = {
      schemaVersion: 'v6',
      operationId: ids.operationId,
      label: patch.label,
      sourceEntityId: patch.source,
      ...(patch.gate && { gateStateIds: patch.gate.states }),
      target: {
        kind: 'takeBack',
        pressOperationId: target.press,
        ...(target.back && { backOperationId: target.back }),
      },
    };
  } else if (target.kind === 'moveLines') {
    declaration = {
      schemaVersion: 'v6',
      operationId: ids.operationId,
      label: patch.label,
      sourceEntityId: patch.source,
      ...(patch.gate && { gateStateIds: patch.gate.states }),
      target: {
        kind: 'moveLines',
        linesRelationId: target.lines,
        ...(target.along && {
          along: target.along.map(({ lines, by }) => ({
            relationId: lines,
            byRelationId: by,
          })),
        }),
        ...(target.same && { sameIds: target.same }),
        ...(target.copy && { copyIds: target.copy }),
      },
    };
  } else {
    const bill = billDeclaration(work, patch, target);
    if (typeof bill === 'string') return invalid(bill);
    declaration = {
      schemaVersion: 'v6',
      operationId: ids.operationId,
      label: patch.label,
      sourceEntityId: patch.source,
      ...(patch.gate && { gateStateIds: patch.gate.states }),
      target: bill.target,
    };
    // W4, door D2: the invoice's name and line number, as Billing relaxes them.
    relaxDraftedDocumentFields(work, target.document, bill.lineEntityId);
  }
  // BUILTIN-LINKS-2 (review S1): the unit check the press needs is derived
  // from both modules' declarations, never chosen by hand (the binder
  // compares it below).
  if (declaration.target.kind === 'create' && declaration.target.lines) {
    const drafted = declaration;
    const counted = (
      list: DocumentGenerationCreateLines,
    ): DocumentGenerationCreateLines => {
      const need = docgenLineUnit(
        work as unknown as VersionedNormalizedApplicationPackage,
        drafted,
        list,
      );
      return typeof need !== 'string' && need.unit
        ? { ...list, unit: need.unit }
        : list;
    };
    const { lines, moreLines } = declaration.target;
    declaration = {
      ...declaration,
      target: {
        ...declaration.target,
        lines: counted(lines),
        ...(moreLines && { moreLines: moreLines.map(counted) }),
      },
    };
  }
  // RECORD-FOLLOWS-2: the first button writes its own choice from now on.
  if (target.kind === 'create' && target.mark?.first) {
    const { field: fieldId, first: optionId } = target.mark;
    work.documentGenerations = rows(work, 'documentGenerations').map((one) =>
      unmarkedTwin(one, patch.source, target.entity)
        ? {
            ...one,
            target: { ...(one.target as Json), mark: { fieldId, optionId } },
          }
        : one,
    );
  }
  ((work.documentGenerations ??= []) as Json[]).push(
    declaration as unknown as Json,
  );

  // The record Task on the source's page: one step bound to the record and
  // its revision, as Generate charges is placed (bindRatePlan).
  const detail = rows(work, 'surfaces').find((s) => s.surfaceId === detailId);
  if (!detail || detail.surfaceRole !== 'record')
    return invalid('Choose a company-owned record type you built.');
  const actions = recordComposition(work, detail, patch.source)
    .actions as Json[];
  const taskId = ids.operationId.replace(':operation.', ':action.');
  // START-UNDO-1: a person says why.
  const reasonInput =
    target.kind === 'takeBack'
      ? `${ids.operationId.replace(':operation.', ':input.')}_reason`
      : undefined;
  if (actions.some((a) => a.actionId === taskId))
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `Action ${taskId} already exists.`,
    );
  if (actions.length >= RECORD_ACTION_DISPLAY_LIMIT)
    return invalid(
      `The ${sourceLabel} page already shows ${String(RECORD_ACTION_DISPLAY_LIMIT)} actions; ${patch.label} needs one more.`,
    );
  actions.push({
    actionId: taskId,
    label: patch.label,
    description:
      target.kind === 'create'
        ? target.perLinked
          ? `Create a ${String(created.label)} for each linked record of this ${sourceLabel} that has none yet.`
          : `Create a ${String(created.label)} from this ${sourceLabel}.`
        : target.kind === 'bill'
          ? target.lines.kind === 'taken'
            ? `Bill what this ${sourceLabel} took from stock and has not billed yet, onto a draft ${String(created.label)}.`
            : target.lines.kind === 'time'
              ? `Bill the time clocked on this ${sourceLabel} that is not billed yet, onto a draft ${String(created.label)}.`
              : `Bill this ${sourceLabel}'s lines onto an ${String(created.label)}.`
          : target.kind === 'credit'
            ? `Draft a ${String(created.label)} for billed goods of this ${sourceLabel} that came back. A person reads it and issues it.`
            : target.kind === 'unusedTime'
              ? corrected
                ? `Draft a ${String(created.label)} for clocked time of this ${sourceLabel} that was corrected after it was invoiced. A person reads it and issues it.`
                : `Draft a ${String(created.label)} for time of this ${sourceLabel} that was billed ahead and not used. A person reads it and issues it.`
              : target.kind === 'takeBack'
                ? `Call off everything the last “${String(undone?.label)}” of this ${sourceLabel} made, while nothing has happened with it.`
                : target.kind === 'moveLines'
                  ? `Tick lines of this ${sourceLabel} and move them to another open ${sourceLabel}, or into a new one.`
                  : `Add every open billable record for this ${sourceLabel}'s customer and period, one line each.`,
    orderKey: nextOrder(actions),
    conditions: [],
    inputs: reasonInput
      ? [
          {
            inputId: reasonInput,
            label: 'Reason',
            orderKey: 1,
            required: true,
            type: 'text',
          },
        ]
      : [],
    steps: [
      {
        stepId: ids.operationId.replace(':operation.', ':step.'),
        operation: ref('operationReference', ids.operationId),
        bindings: [
          {
            path: ['recordId'],
            value: { source: 'record', field: 'recordId' },
          },
          {
            path: ['expectedRevision'],
            value: { source: 'record', field: 'revision' },
          },
          ...(reasonInput
            ? [
                {
                  path: ['arguments', TAKE_BACK_REASON],
                  value: { source: 'input', inputId: reasonInput },
                },
              ]
            : []),
        ],
      },
    ],
  });

  // The same binder the compiler runs, over the written release (D11).
  const after = probe
    ? (work as unknown as VersionedNormalizedApplicationPackage)
    : (normalizeApplicationPackage(
        work,
      ) as VersionedNormalizedApplicationPackage);
  const problem = documentGenerationProblem(after, declaration);
  if (problem) return invalid(problem);
  const open = partnersProblem(work, declaration);
  if (open) return invalid(open);
  if (!probe) for (const key of Object.keys(work)) authored[key] = work[key];
  return null;
}

/** Every copy of the record or of one list, in the order they are written. */
const copiesOf = (
  one: Pick<CreateLinesMember, 'moments' | 'answers'> & {
    readonly addresses?: CreateLinesMember['moments'];
    readonly header?: CreateLinesMember['map'];
    readonly map?: CreateLinesMember['map'];
  },
): readonly DocumentGenerationCreateMapping[] => [
  ...(one.header ?? []),
  ...(one.map ?? []),
  ...(one.moments ?? []),
  ...(one.addresses ?? []),
  ...(one.answers ?? []).map(({ from, to, map }) => ({
    from,
    to,
    options: map,
  })),
];
const listOf = (lines: CreateLinesMember): DocumentGenerationCreateLines => ({
  fromRelationId: lines.from,
  toRelationId: lines.to,
  ...(lines.backLink && { backLinkRelationId: lines.backLink }),
  map: copiesOf(lines),
  ...(lines.only && {
    only: { fieldId: lines.only.field, optionIds: lines.only.options },
  }),
  ...(lines.short && {
    shortfall: {
      neededFieldId: lines.short.needed,
      haveFieldId: lines.short.have,
      toFieldId: lines.short.into,
    },
  }),
});

/** OUTSIDE-1-A5: a new or changed button leaves no answer without a partner. */
function partnersProblem(
  authored: Json,
  declaration: DocumentGenerationDeclaration,
): string | null {
  const [open] = withoutPartner(rows(authored, 'fields'), declaration);
  return open
    ? `${declaration.label} does not say what ${open.answers.map((one) => `“${one}”`).join(', ')} of ${open.choice} becomes. Give every answer a partner.`
    : null;
}

/** OUTSIDE-1-A6: the files a live button takes along; what else it copies, whom
 * it lets and what it makes stay as they are. */
function setFiles(
  authored: Json,
  patch: DeclareDocumentGeneration,
  asked: Extract<DeclareDocumentGeneration['target'], { kind: 'files' }>,
): Outcome | null {
  const buttons = (authored.documentGenerations ??
    []) as unknown as DocumentGenerationDeclaration[];
  const at = buttons.findIndex(
    (one) =>
      one.operationId === asked.button &&
      one.sourceEntityId === patch.source &&
      one.label === patch.label,
  );
  const button = buttons[at];
  if (button?.target.kind !== 'create')
    return invalid('Choose a button that makes a record.');
  const place = (one: (typeof asked.files)[number]['from']) => ({
    fieldId: one.field,
    ...(one.kind && { categoryId: one.kind }),
  });
  const { files: before, ...target } = button.target;
  const files = asked.files.length
    ? {
        places: asked.files.map(({ from, to }) => ({
          from: place(from),
          to: place(to),
        })),
        whenLeft: asked.whenLeft,
      }
    : undefined;
  if (canonicalize(before ?? null) === canonicalize(files ?? null))
    return invalid(
      `“${button.label}” already says that. Choose something else.`,
    );
  const after: DocumentGenerationDeclaration = {
    ...button,
    target: { ...target, ...(files && { files }) },
  };
  const documentGenerations = buttons.with(
    at,
    after,
  ) as unknown as Json['documentGenerations'];
  const problem = documentGenerationProblem(
    normalizeApplicationPackage(
      structuredClone({ ...authored, documentGenerations }),
    ) as VersionedNormalizedApplicationPackage,
    after,
  );
  if (problem) return invalid(problem);
  authored.documentGenerations = documentGenerations;
  return null;
}

/** OUTSIDE-1-A5: new partners for choices a live button copies already; what it
 * copies, whom it lets and what it makes stay as they are. */
function setAnswers(
  authored: Json,
  patch: DeclareDocumentGeneration,
  asked: Extract<DeclareDocumentGeneration['target'], { kind: 'answers' }>,
): Outcome | null {
  const buttons = (authored.documentGenerations ??
    []) as unknown as DocumentGenerationDeclaration[];
  const at = buttons.findIndex(
    (one) =>
      one.operationId === asked.button &&
      one.sourceEntityId === patch.source &&
      one.label === patch.label,
  );
  const button = buttons[at];
  if (button?.target.kind !== 'create')
    return invalid('Choose a button that makes a record.');
  const wanted = new Map(
    asked.answers.map((one) => [`${one.from} ${one.to}`, one.map]),
  );
  const met = new Set<string>();
  const renewed = (map: readonly DocumentGenerationCreateMapping[]) =>
    map.map((pair) => {
      const key = `${pair.from} ${pair.to}`;
      const options = pair.options && wanted.get(key);
      if (!options) return pair;
      met.add(key);
      return { ...pair, options };
    });
  const { target } = button;
  const list = (one: DocumentGenerationCreateLines) => ({
    ...one,
    map: renewed(one.map),
  });
  const after: DocumentGenerationDeclaration = {
    ...button,
    target: {
      ...target,
      header: renewed(target.header),
      ...(target.lines && { lines: list(target.lines) }),
      ...(target.moreLines && { moreLines: target.moreLines.map(list) }),
    },
  };
  if (met.size !== wanted.size)
    return invalid(`Choose a choice that “${button.label}” copies.`);
  if (JSON.stringify(after) === JSON.stringify(button))
    return invalid(
      `“${button.label}” already says that. Choose something else.`,
    );
  const documentGenerations = buttons.with(
    at,
    after,
  ) as unknown as Json['documentGenerations'];
  const problem =
    documentGenerationProblem(
      normalizeApplicationPackage(
        structuredClone({ ...authored, documentGenerations }),
      ) as VersionedNormalizedApplicationPackage,
      after,
    ) ?? partnersProblem(authored, after);
  if (problem) return invalid(problem);
  authored.documentGenerations = documentGenerations;
  return null;
}

/** RECORD-FOLLOWS-2: the button there already that makes one record of the
 * type from the whole of the same one, and writes no choice yet. */
function unmarkedTwin(one: Json, source: string, made: string): boolean {
  const { sourceEntityId, target } =
    one as unknown as DocumentGenerationDeclaration;
  return (
    sourceEntityId === source &&
    target.kind === 'create' &&
    target.entityId === made &&
    !target.lines &&
    !target.ownLine &&
    !target.perLine &&
    !target.perLinked &&
    !target.mark
  );
}

/**
 * MANY-MAKERS-1: a second button between the same two types reads a line table
 * of its own and has a name of its own. One that reads the same lines, or
 * none, would make the same thing twice.
 */
function besideProblem(
  authored: Json,
  patch: DeclareDocumentGeneration,
  made: string,
  label: { readonly source: string; readonly created: string },
): Outcome | null {
  const { target: asked } = patch;
  // Clocked time is no line table: it stands beside a button for lines.
  if (
    (asked.kind !== 'create' && asked.kind !== 'bill') ||
    (asked.kind === 'bill' && asked.lines.kind === 'time')
  )
    return null;
  const there = (
    (authored.documentGenerations ??
      []) as unknown as DocumentGenerationDeclaration[]
  ).filter(
    ({ sourceEntityId, target, operationId }) =>
      sourceEntityId === patch.source &&
      operationId !== patch.ids?.operationId &&
      (target.kind === 'create' ? target.entityId : madeBy(target)) === made,
  );
  const own = generationLineTables(asked);
  // Both raise one record from the whole of this one: then each says by its
  // lines what it raised, and a button without any says all of it (0274).
  const whole = (target: {
    readonly perLine?: unknown;
    readonly perLinked?: unknown;
  }) => !target.perLine && !target.perLinked;
  const mark = asked.kind === 'create' ? asked.mark : undefined;
  const bare = there.find((g) =>
    unmarkedTwin(g as unknown as Json, patch.source, made),
  );
  if (mark?.first && !bare)
    return invalid(
      `No button of ${label.source} that creates a ${label.created} writes nothing yet. Say only what this one writes.`,
    );
  const twin = there.find((g) => {
    if (
      mark &&
      g.target.kind === 'create' &&
      toldApart(
        g === bare && mark.first
          ? {
              ...g.target,
              mark: { fieldId: mark.field, optionId: mark.first },
            }
          : g.target,
        {
          ...g.target,
          mark: { fieldId: mark.field, optionId: mark.option },
        },
      )
    )
      return false;
    const theirs = tablesOf(g);
    return (
      g.target.kind !== asked.kind ||
      theirs.some((table) => own.includes(table)) ||
      ((!theirs.length || !own.length) &&
        whole(g.target as object) &&
        whole(asked as object))
    );
  });
  if (twin && mark)
    return invalid(
      twin === bare
        ? `“${twin.label}” makes a ${label.created} from the same ${label.source} and writes nothing yet. Say what it writes too, and another choice than this one.`
        : `“${twin.label}” makes a ${label.created} from the same ${label.source}. Let this button write another choice into the same field.`,
    );
  if (twin)
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `Permission ${twin.operationId.replace(':operation.', ':permission.')} already exists. ${label.source} already has a button that creates a ${label.created}.`,
    );
  const name = (text: string) => text.trim().toLowerCase();
  const named = there.find((g) => name(g.label) === name(patch.label));
  return named
    ? refusal(
        'CUSTOMIZE_DUPLICATE_LABEL',
        `${label.source} already has a button called ${named.label} that creates a ${label.created}. Give this one a name of its own, so people can tell them apart.`,
      )
    : null;
}

/**
 * MANY-MAKERS-1: a line is billed whole once, whatever type of invoice it
 * goes on, so its table is not given a second button onto another type. Asked
 * of a change that is being saved; what is live stays, and the database
 * refuses the second bill (0275).
 */
export function billedOntoAnotherType(
  authored: Json,
  patch: { readonly kind: string },
): string | null {
  const { target } = patch as DeclareDocumentGeneration;
  if (
    patch.kind !== 'declareDocumentGeneration' ||
    target.kind !== 'bill' ||
    target.lines.kind !== 'relation'
  )
    return null;
  const { relation, share } = target.lines;
  const other = (
    (authored.documentGenerations ??
      []) as unknown as DocumentGenerationDeclaration[]
  ).find(
    (g) =>
      g.target.kind === 'bill' &&
      g.target.lines.kind === 'relation' &&
      g.target.lines.relationId === relation &&
      g.target.documentEntityId !== target.document &&
      // EVERY-LINKED-1: two that bill shares add up to one line at most.
      !(share && g.target.lines.share),
  );
  if (!other) return null;
  const line = rows(authored, 'relations').find(
    (r) => r.relationId === relation,
  )?.sourceEntity as Json | undefined;
  const label = rows(authored, 'entities').find(
    (e) => e.entityId === line?.targetId,
  )?.label;
  return `${String(label ?? 'These lines')} are billed by ${other.label} already, onto another type of invoice, and a line is billed once. Choose lines of another table.`;
}

/** The invoice type a live bill of lines makes; clocked time is left out. */
const madeBy = (target: DocumentGenerationDeclaration['target']) =>
  target.kind === 'bill' && target.lines.kind !== 'time'
    ? target.documentEntityId
    : undefined;

/** The line table a live button reads line by line, if it reads one. */
const tablesOf = ({
  target,
}: DocumentGenerationDeclaration): readonly string[] => {
  const one = target.kind === 'create' && (target.perLine ?? target.perLinked);
  return target.kind === 'create'
    ? one
      ? [one.relationId]
      : createdLists(target).map(({ fromRelationId }) => fromRelationId)
    : target.kind === 'bill' && target.lines.kind !== 'time'
      ? [target.lines.relationId]
      : [];
};

type BillMember = Extract<
  DeclareDocumentGeneration['target'],
  { kind: 'bill' }
>;

/**
 * The compiled `bill` target from the member: the role map's choices named
 * by label or ID are recorded by option ID; the gate states are the default
 * hold states (N5). Everything else is checked by the shared binder.
 */
function billDeclaration(
  work: Json,
  patch: DeclareDocumentGeneration,
  bill: BillMember,
):
  | string
  | {
      readonly target: Extract<
        DocumentGenerationDeclaration['target'],
        { kind: 'bill' }
      >;
      readonly lineEntityId: string;
    } {
  if (bill.gatherFrom !== undefined)
    return 'Gathering onto one invoice is not available yet; a later version adds it.';
  const item = rows(work, 'openItems').find(
    (i) => i.entityId === bill.document,
  );
  const docLines = item?.lines as Json | undefined;
  const lineRelation =
    docLines &&
    rows(work, 'relations').find((r) => r.relationId === docLines.relationId);
  const lineEntityId = (lineRelation?.sourceEntity as Json | undefined)
    ?.targetId;
  if (typeof lineEntityId !== 'string')
    return 'Choose an invoice type: a receivable with lines.';
  const holdStates = bill.holdStates ?? patch.gate?.states;
  const shared = {
    kind: 'bill' as const,
    documentEntityId: bill.document,
    counterpartyRelationId: bill.counterparty,
    currency: bill.currency,
  };
  const fence = bill.fence?.length ? { fenceFieldIds: bill.fence } : {};
  if (bill.lines.kind === 'time') {
    const { rate, approved, describe, ...time } = bill.lines;
    // Approved time stays billed only while the record stays approved.
    const held = bill.holdStates ?? approved?.states ?? patch.gate?.states;
    return {
      lineEntityId,
      target: {
        ...shared,
        lines: {
          ...time,
          rate:
            'table' in rate
              ? {
                  kind: 'lookup',
                  tableEntityId: rate.table,
                  valueFieldId: rate.value,
                  ...(rate.person && { personRelationId: rate.person }),
                  ...(rate.match && {
                    match: rate.match.map((m) => ({
                      tableKey: m.table,
                      recordKey: m.record,
                    })),
                  }),
                }
              : 'via' in rate
                ? {
                    kind: 'linked',
                    relationId: rate.via,
                    fieldId: rate.fieldId,
                  }
                : { kind: 'field', fieldId: rate.fieldId },
          ...(approved && { approvedStateIds: approved.states }),
          describeFieldId: describe,
        },
        earned: bill.earned,
        ...fence,
        ...(held?.length && { holdStateIds: held }),
      },
    };
  }
  const role = bill.lines.role;
  let compiledRole:
    | { roleId: string }
    | { fieldId: string; map: { optionId: string; roleId: string }[] }
    | undefined;
  if (role && 'fieldId' in role) {
    const field = rows(work, 'fields').find((f) => f.fieldId === role.fieldId);
    const fieldType = field?.fieldType as Json | undefined;
    if (fieldType?.kind !== 'enumFieldType') {
      const line = rows(work, 'entities').find(
        (e) => e.entityId === (field?.entity as Json | undefined)?.targetId,
      );
      return `Choose a choice field of ${String(line?.label ?? 'the lines')} for the posting role.`;
    }
    const options = (fieldType.options ?? []) as Json[];
    const map: { optionId: string; roleId: string }[] = [];
    for (const entry of role.map) {
      const option = options.find(
        (o) => o.optionId === entry.value || o.label === entry.value,
      );
      if (!option)
        return `${entry.value} is not a choice of ${String(field?.label ?? 'that field')}.`;
      map.push({ optionId: String(option.optionId), roleId: entry.roleId });
    }
    compiledRole = { fieldId: role.fieldId, map };
  } else if (role) compiledRole = { roleId: role.roleId };
  const extras = {
    ...(compiledRole && { role: compiledRole }),
    ...(bill.lines.taxCode && { taxCode: bill.lines.taxCode }),
    ...(bill.lines.copy?.length && { copy: bill.lines.copy }),
  };
  let compiledLines: Extract<
    DocumentGenerationDeclaration['target'],
    { kind: 'bill' }
  >['lines'];
  if (bill.lines.kind === 'taken') {
    // The one live Take of this line table; the binder checks it again.
    const relation = bill.lines.relation;
    const take = lineStockBindings(work).find(
      ({ binding }) => binding.host.lines === relation,
    );
    if (!take)
      return 'These lines do not take from stock; choose lines that do.';
    compiledLines = {
      kind: 'taken',
      takeOperationId: take.operationId,
      relationId: relation,
      priceFieldId: bill.lines.price,
      ...(bill.lines.total && { totalFieldId: bill.lines.total }),
      ...(bill.lines.describe && { describeFieldId: bill.lines.describe }),
      ...extras,
    };
  } else
    compiledLines = {
      kind: 'relation',
      relationId: bill.lines.relation,
      amountFieldId: bill.lines.amount,
      ...extras,
      ...wordsDeclaration(bill.lines.words),
      ...(bill.lines.share && {
        share: {
          ...(bill.lines.share.deposit && {
            depositFieldId: bill.lines.share.deposit,
          }),
          describeFieldId: bill.lines.share.describe,
        },
      }),
      ...(bill.lines.eachCustomer && { eachCustomer: true as const }),
      ...(bill.lines.lock && { lock: bill.lines.lock }),
    };
  return {
    lineEntityId,
    target: {
      ...shared,
      lines: compiledLines,
      earned: bill.earned,
      ...fence,
      ...(holdStates?.length && { holdStateIds: holdStates }),
    },
  };
}

/** INVOICE-WORDS-1: the words choice as the release stores it, or nothing. */
const wordsDeclaration = (
  words: LineWords | undefined,
): { words?: DocumentGenerationLineWords } =>
  words
    ? {
        words: {
          toFieldId: words.into,
          ...(words.own && { ownFieldId: words.own }),
          ...(words.link && {
            link: {
              relationId: words.link.relation,
              nameFieldId: words.link.name,
              ...(words.link.code && { codeFieldId: words.link.code }),
            },
          }),
        },
      }
    : {};

/**
 * INVOICE-WORDS-1: the words of a button that is already live, replaced or
 * taken off. Nothing else of it changes: not its right, its amount, its tax
 * nor where it is offered. Lines it drafted before say the new words at the
 * next press, and an issued invoice never changes.
 */
function setLineWords(
  authored: Json,
  patch: DeclareDocumentGeneration,
  asked: Extract<DeclareDocumentGeneration['target'], { kind: 'words' }>,
): Outcome | null {
  const work = structuredClone(authored);
  const button = (
    (work.documentGenerations ??
      []) as unknown as DocumentGenerationDeclaration[]
  ).find(
    (g) =>
      g.operationId === asked.button &&
      g.sourceEntityId === patch.source &&
      g.label === patch.label,
  );
  const { target } = button ?? {};
  const holder =
    target?.kind === 'collect'
      ? target.sources.find((src) => src.entityId === asked.billed)
      : target?.kind === 'bill' &&
          target.lines.kind === 'relation' &&
          target.lines.relationId === asked.billed
        ? target.lines
        : undefined;
  if (!button || !holder)
    return invalid('Choose a button that bills lines or collects records.');
  const { words } = wordsDeclaration(asked.words ?? undefined);
  const now = holder as { words?: DocumentGenerationLineWords };
  if (words) now.words = words;
  else delete now.words;
  const problem = documentGenerationProblem(
    normalizeApplicationPackage(work) as VersionedNormalizedApplicationPackage,
    button,
  );
  if (problem) return invalid(problem);
  authored.documentGenerations = work.documentGenerations;
  return null;
}

/** FACTS-OF-DATES-1: what must hold of the record for a button to be there. */
function setButtonCondition(
  authored: Json,
  patch: DeclareDocumentGeneration,
  asked: Extract<DeclareDocumentGeneration['target'], { kind: 'condition' }>,
): Outcome | null {
  const buttons = (authored.documentGenerations ??
    []) as unknown as DocumentGenerationDeclaration[];
  const at = buttons.findIndex(
    (one) =>
      one.operationId === asked.button &&
      one.sourceEntityId === patch.source &&
      one.label === patch.label,
  );
  const button = buttons[at];
  if (!button) return invalid('Choose a button that makes a record.');
  const { gateWhen: before, ...rest } = button;
  const gateWhen = asked.facts.length
    ? buttonCondition(
        factOffers(authored as Parameters<typeof factOffers>[0], patch.source),
        button.label,
        asked.facts,
      )
    : undefined;
  if (typeof gateWhen === 'string') return invalid(gateWhen);
  if (JSON.stringify(before?.facts) === JSON.stringify(gateWhen?.facts))
    return invalid(
      `“${button.label}” already says that. Choose something else.`,
    );
  authored.documentGenerations = buttons.with(at, {
    ...rest,
    ...(gateWhen && { gateWhen }),
  }) as unknown as Json['documentGenerations'];
  return null;
}

/** PICK-1: who types the day of a bill. What it bills, its amounts and its right
 * stay as they are, and so does every draft that is there. */
function setBillDay(
  authored: Json,
  patch: DeclareDocumentGeneration,
  asked: Extract<DeclareDocumentGeneration['target'], { kind: 'dated' }>,
): Outcome | null {
  const work = structuredClone(authored);
  const button = (
    (work.documentGenerations ??
      []) as unknown as DocumentGenerationDeclaration[]
  ).find(
    (g) =>
      g.operationId === asked.button &&
      g.sourceEntityId === patch.source &&
      g.label === patch.label,
  );
  if (button?.target.kind !== 'bill')
    return invalid('Choose a button that drafts a bill of a record.');
  const now = button.target as { dated?: 'pressDay' };
  if ((now.dated !== undefined) === (asked.day !== null))
    return invalid(
      `“${button.label}” already does that. Choose the other one.`,
    );
  if (asked.day) now.dated = 'pressDay';
  else delete now.dated;
  const problem = documentGenerationProblem(
    normalizeApplicationPackage(work) as VersionedNormalizedApplicationPackage,
    button,
  );
  if (problem) return invalid(problem);
  authored.documentGenerations = work.documentGenerations;
  return null;
}

/** SMALL-GAPS-275: the button, its amounts and its right stay as they are. */
function setReadyStages(
  authored: Json,
  patch: DeclareDocumentGeneration,
  asked: Extract<DeclareDocumentGeneration['target'], { kind: 'ready' }>,
): Outcome | null {
  const work = structuredClone(authored);
  const button = (
    (work.documentGenerations ??
      []) as unknown as (DocumentGenerationDeclaration & {
      readyStateIds?: string[];
    })[]
  ).find(
    (g) =>
      g.operationId === asked.button &&
      g.sourceEntityId === patch.source &&
      g.label === patch.label,
  );
  if (!button)
    return invalid('Choose a button that bills the lines of a record.');
  const same = (a: readonly string[], b: readonly string[]) =>
    JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  if (same(asked.states, button.readyStateIds ?? []))
    return invalid(
      `“${button.label}” already says that. Choose other stages for “Ready to bill”.`,
    );
  if (asked.states.length) button.readyStateIds = [...asked.states];
  else delete button.readyStateIds;
  const problem = readyStagesProblem(
    normalizeApplicationPackage(work) as VersionedNormalizedApplicationPackage,
    button,
  );
  if (problem) return invalid(problem);
  authored.documentGenerations = work.documentGenerations;
  return null;
}

/** STAGE-BILLS-1: the button, its amounts and its right stay as they are. What a
 * line is holds for the line, so every button that bills the same lines says
 * the same. */
function setBillRules(
  authored: Json,
  patch: DeclareDocumentGeneration,
  asked: Extract<DeclareDocumentGeneration['target'], { kind: 'rules' }>,
): Outcome | null {
  const work = structuredClone(authored);
  const buttons = (work.documentGenerations ??
    []) as unknown as (DocumentGenerationDeclaration & { rules?: BillRules })[];
  const button = buttons.find(
    (g) =>
      g.operationId === asked.button &&
      g.sourceEntityId === patch.source &&
      g.label === patch.label,
  );
  if (button?.target.kind !== 'bill')
    return invalid('Choose a button that bills a record.');
  if (
    JSON.stringify(asked.rules ?? null) === JSON.stringify(button.rules ?? null)
  )
    return invalid(`“${button.label}” already says that.`);
  if (asked.rules) button.rules = asked.rules;
  else delete button.rules;
  // Clocked time has no lines of its own: nothing is marked there.
  const relationId =
    button.target.lines.kind === 'time'
      ? undefined
      : button.target.lines.relationId;
  const { marks } = asked.rules ?? {};
  for (const other of buttons) {
    if (
      other === button ||
      other.target.kind !== 'bill' ||
      other.target.lines.kind === 'time' ||
      other.target.lines.relationId !== relationId
    )
      continue;
    const rules = { ...other.rules };
    delete rules.marks;
    if (marks) rules.marks = marks;
    if (Object.keys(rules).length) other.rules = rules;
    else delete other.rules;
  }
  const def = normalizeApplicationPackage(
    work,
  ) as VersionedNormalizedApplicationPackage;
  for (const one of buttons) {
    const problem = billRulesProblem(def, one);
    if (problem) return invalid(problem);
  }
  authored.documentGenerations = work.documentGenerations;
  return null;
}

type CollectMember = Extract<
  DeclareDocumentGeneration['target'],
  { kind: 'collect' }
>;

/**
 * BILLABLE-SOURCES-1: the compiled `collect` target from the member. Each
 * source's choices are carried as authored; the shared binder checks them.
 */
function collectDeclaration(
  work: Json,
  patch: DeclareDocumentGeneration,
  collect: CollectMember,
):
  | string
  | {
      readonly target: Extract<
        DocumentGenerationDeclaration['target'],
        { kind: 'collect' }
      >;
      readonly lineEntityId: string;
    } {
  const item = rows(work, 'openItems').find((i) => i.entityId === patch.source);
  const docLines = item?.lines as Json | undefined;
  const lineRelation =
    docLines &&
    rows(work, 'relations').find((r) => r.relationId === docLines.relationId);
  const lineEntityId = (lineRelation?.sourceEntity as Json | undefined)
    ?.targetId;
  if (typeof lineEntityId !== 'string')
    return 'Put the collect button on an invoice type: a receivable with lines.';
  return {
    lineEntityId,
    target: {
      kind: 'collect',
      periodFromFieldId: collect.period.from,
      periodToFieldId: collect.period.to,
      sources: collect.sources.map((src) => ({
        entityId: src.entity,
        counterpartyRelationId: src.counterparty,
        currency: src.currency,
        billableStateIds: src.states,
        earnedFieldId: src.earned,
        quantity:
          'fieldId' in src.quantity
            ? { kind: 'field', fieldId: src.quantity.fieldId }
            : {
                kind: 'duration',
                startFieldId: src.quantity.start,
                endFieldId: src.quantity.end,
              },
        price:
          'expression' in src.price
            ? {
                kind: 'calculated',
                expression: src.price.expression,
                ...(src.price.lookups && {
                  lookups: src.price.lookups.map((l) => ({
                    tableEntityId: l.table,
                    valueFieldId: l.value,
                    ...(l.from !== undefined && {
                      band: {
                        fromFieldId: l.from,
                        ...(l.on !== undefined && { measureFieldId: l.on }),
                      },
                    }),
                    ...(l.match && {
                      match: l.match.map((m) => ({
                        tableKey: m.table,
                        recordKey: m.record,
                      })),
                    }),
                  })),
                }),
              }
            : 'via' in src.price
              ? {
                  kind: 'linked',
                  relationId: src.price.via,
                  fieldId: src.price.fieldId,
                }
              : { kind: 'field', fieldId: src.price.fieldId },
        ...(src.roleId && { role: { roleId: src.roleId } }),
        ...(src.taxCode && { taxCode: src.taxCode }),
        ...(src.copy?.length && { copy: src.copy }),
        ...wordsDeclaration(src.words),
      })),
    },
  };
}
