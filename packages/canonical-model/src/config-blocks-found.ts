/**
 * KIND-1: what is looked up, copied and counted. Each says what it asks for as it
 * works today; beside each refusal stands the line of the program it was read
 * from (`module-runtime-interpreter.ts` where no file is named).
 */
import {
  actsOfMove,
  effectOf,
  fieldLabel,
  keptFields,
  labelOf,
  linkFrom,
  linkTo,
  live,
  machineOf,
  narrowings,
  needOf,
  person,
  readOf,
  rightsOf,
  rowOf,
  writersOf,
} from './config-blocks.js';
import {
  asksNothing,
  registerConfigBlock,
  type Act,
  type Nature,
  type Need,
  type Statement,
  type Want,
  type Where,
} from './config-contract.js';
import { guardRefusesState } from './document-posting.js';
import {
  active,
  rows,
  stateFieldIdOf,
  target,
  type Json,
} from './record-fact.js';

const PLAIN = { money: false, stock: false, givesRight: false } as const;
type Needs = NonNullable<Statement['needs']>[number][];
const text = (value: unknown) => String(value ?? '');

/**
 * A value that starts from another record, a price or an earlier choice. Where
 * nothing is found, or two prices are equally close, it is refused only while
 * nobody types it (11090, 11140, 11289, 11414; `starting-prices.ts` 225, 299):
 * so it needs a box, and that box may stay empty.
 */
registerConfigBlock({
  block: 'looked up',
  nature: {
    ...PLAIN,
    money: true,
    changed: { by: ['declareStartingValue'] },
    takenOff: { by: ['declareStartingValue'] },
  },
  reads: {
    resolvedValues: 'kind=start entityId fieldId lifecycle bands(entityId)',
    entities: 'entityId companyOwnership',
    createOnlyFields: 'fieldId',
  },
  quiet: {
    'where it is looked for, and what is taken; none of it has to be there': {
      resolvedValues: `relationId through sourceFieldId percent atLeastFieldId
        next(relationId through fieldId)
        otherwise(kind=fixed|linked relationId through fieldId value)
        bands(upToFieldId percentFieldId) referenceValueFieldId basisFieldId
        prices(source(kind=lists|offers relationId itemFieldId minimumFieldId
          range(fromFieldId toFieldId) rankFieldId nameFieldId currencyFieldId
          match(fieldId value)
          assignment(relationId partyFieldId range(fromFieldId toFieldId))
          own(code fieldId) onlyLists(entityId fieldId) itemRelationId
          partyRelationId numberFieldId daysFieldId lastPaid)
          quantityFieldId unitFieldId party(via relationId) day(via fieldId)
          currency(via fieldId))
        remembers(same(via fieldId) notIn day(via fieldId) guess) suggest
        names(source next otherwise bands upTo atLeast same)`,
    },
    'of a price that a supplied document looks up, said at its lists': {
      resolvedValues: `referenceFieldId parentRelationId referenceQueryId
        sourceByHeader(headerFieldId cases(value sourceFieldId))
        sourceRowFieldId tableFieldId actorFieldId
        basis(ranked fallback override)
        selectionPolicy(headerDateFieldId frozenDateFieldId
          sourceRevisionFieldId rowRange(fromFieldId toFieldId)
          assignmentRange(fromFieldId toFieldId) companyEntityId
          restrictFallbackFieldId overridePermissionId maximumReductionPercent
          refusals(overlap ambiguous belowFloor unresolved))`,
    },
    // `derived-value-admission.ts` 111: read when a release begins or ends the
    // rule, and by no save.
    'records saved before the rule keep what was typed on them': {
      derivedDecimals: 'keepsSaved',
      createOnlyFields: 'keepsSaved',
    },
  },
  open: {
    'resolvedValues.tiers':
      'a price that a supplied document looks up: who may type another one',
  },
  states: (design): Statement => {
    const fixed = new Set(
      rows(design, 'createOnlyFields').map(({ fieldId }) => text(fieldId)),
    );
    const needs: Needs = [];
    const owned = (entityId: string) =>
      rowOf(design, 'entities', 'entityId', entityId)?.companyOwnership ===
      'entityOwned';
    for (const rule of live(design, 'resolvedValues')) {
      if (rule.kind !== 'start') continue;
      const fieldId = text(rule.fieldId);
      const entityId = text(rule.entityId);
      const name = `“${fieldLabel(design, fieldId)}”`;
      const asks: Need[] = [
        needOf(
          'looked up',
          `${name} is looked up, and where that gives no answer somebody has to be able to type it`,
          { kind: 'filled', value: fieldId, asked: false },
          `Show ${name} on the form of ${labelOf(design, entityId)}.`,
        ),
      ];
      // 12886: a table of one company, and a record of none.
      const table = text((rule.bands as Json | undefined)?.entityId);
      if (table && owned(table) && !owned(entityId)) {
        const why = `“${labelOf(design, table)}” belongs to one company and ${labelOf(design, entityId)} to none: it is refused as soon as there is something to mark up.`;
        asks.push(
          needOf(
            'looked up',
            `${name} is marked up by a table`,
            { kind: 'open', why },
            'Let the table be shared by every company.',
          ),
        );
      }
      for (const actId of writersOf(design, entityId, [
        'createRecordEffect',
        // Fixed when the record is made, it is looked up then alone (11245).
        ...(fixed.has(fieldId) ? [] : ['updateRecordEffect']),
      ]))
        needs.push(...asks.map((need) => ({ actId, need })));
    }
    return { needs };
  },
});

/** Read when an owner makes a priced line of their own, and by nobody after
 * that: the line then says itself how it is looked up (`resolvedValues`). */
asksNothing(
  'catalogPricing',
  'what a priced line is made from in Customize; the line states itself',
  `basis(ranked fallback override)
    currency(defaultValue options(label sourceFieldId value) sourceFieldId)
    customer(detailFieldIds getQueryId labelFieldIds queryId
      eligibility(filters(fieldId value) queryId relationId))
    item(detailFieldIds getQueryId labelFieldIds queryId)
    rows(minimumFieldId queryId referenceFieldId relationId valueFieldId)
    selectionPolicy(assignmentRange(fromFieldId toFieldId) companyEntityId
      maximumReductionPercent
      refusals(ambiguous belowFloor overlap unresolved) restrictFallbackFieldId
      rowRange(fromFieldId toFieldId))
    tables(assignment(queryId fieldId relationId) currencyFieldId
      getQueryId labelFieldId match(fieldId value) queryId rankFieldId)`,
  {
    ...PLAIN,
    changed: {
      none: 'It is written with the catalog, by no change of its own.',
    },
    takenOff: {
      none: 'It is written with the catalog, by no change of its own.',
    },
  } satisfies Nature,
);

/** A button that adds lines from the lines of a linked record. */
registerConfigBlock({
  block: 'line fill',
  nature: {
    ...PLAIN,
    changed: { none: 'No change alters it on a live design.' },
    takenOff: { none: 'No change takes it off a live design.' },
  },
  reads: {
    lineFills: `id lifecycle targetEntity targetLines sourceLink sourceLines
      scale(targetQuantityField sourceBatchField) map(from to scaled)
      allowedStates mode=append`,
    fields: 'fieldId entity@ref label lifecycle=active|retired presence',
    relations: `relationId sourceEntity@ref targetEntity@ref required
      lifecycle=active|retired`,
    formulaRules: 'boundOperationIds lifecycle',
    resolvedValues: 'fieldId',
    operations: `changeApproval
      effect:archiveRecordEffect(entity@ref keeps(whileLinked))`,
  },
  quiet: {
    'how it rounds, and which numbers go on where the last one stopped': {
      lineFills: 'round=up offset',
    },
    // `line-fill.ts` filledAmount: left empty and told, and never a must.
    'an amount in another currency is left empty, and that may be': {
      lineFills: 'amounts(from to)',
    },
  },
  states: (design): Statement => {
    const kept = keptFields(design);
    const started = new Set(
      live(design, 'resolvedValues').map(({ fieldId }) => text(fieldId)),
    );
    return {
      acts: live(design, 'lineFills').flatMap((fill): Act[] => {
        const entityId = text(fill.targetEntity);
        const link = text(fill.sourceLink);
        const source = linkTo(design, link);
        const from = linkFrom(design, text(fill.sourceLines));
        const to = linkFrom(design, text(fill.targetLines));
        const writer = (of: string, kind: string) =>
          live(design, 'operations').find(
            (op) =>
              effectOf(op).kind === kind && target(effectOf(op).entity) === of,
          );
        const update = writer(entityId, 'updateRecordEffect');
        const create = writer(to, 'createRecordEffect');
        const machine = machineOf(design, entityId);
        if (!update || !create || !machine) return [];
        const scale = fill.scale as Json;
        const map = rows(fill, 'map');
        const name = (id: string) => `“${fieldLabel(design, id)}”`;
        const over: Where = { at: 'linked', relationId: link };
        const needs: Need[] = [];
        const ask = (says: string, want: Want, cure: string, where?: Where) =>
          needs.push(needOf('line fill', says, want, cure, where));
        // 3555: with no record named there is nothing to fill from.
        ask(
          `${name(link)} has to be filled in, because the lines come from there`,
          { kind: 'filled', value: link },
          `Let ${name(link)} be a must, or let it be filled in later.`,
        );
        // `line-fill.ts` 103, 110: asked also where nothing is scaled.
        const times = text(scale.targetQuantityField);
        const batch = text(scale.sourceBatchField);
        for (const [id, where] of [
          [times, undefined],
          ...(batch ? [[batch, over] as const] : []),
        ] as const)
          ask(
            `${name(id)} has to be filled in, because the lines are scaled by it`,
            { kind: 'filled', value: id },
            `Make ${name(id)} a must.`,
            where,
          );
        ask(
          `${batch ? `${name(batch)} has to be above zero, and ` : ''}no line may come to nothing, or to more than its box takes`,
          { kind: 'limit', values: [] },
          'Choose other numbers there, or let the box take more.',
        );
        // 9472 to 9487: the same lines are never added twice.
        ask(
          fill.mode === 'append'
            ? 'the same lines are added only once'
            : 'it fills only while no line of an earlier fill is there',
          { kind: 'limit', values: [] },
          'Take the lines off first that were added before.',
        );
        ask(
          'every record that the lines name has to be there still',
          { kind: 'limit', values: [] },
          `Let the lines of ${labelOf(design, source)} name records that are there.`,
        );
        // `line-fill-action.ts` 190 to 223, and 103 for one that is scaled.
        const always = (id: string) =>
          !kept.has(id) &&
          (rowOf(design, 'fields', 'fieldId', id)?.presence === 'required' ||
            rowOf(design, 'relations', 'relationId', id)?.required === true);
        const notSaid = (id: string) =>
          `${name(id)} may stay empty on the lines of ${labelOf(design, source)}, and the lines are refused then; which of them have it is not followed.`;
        const gives = new Map(
          map.map((pair) => [text(pair.to), text(pair.from)]),
        );
        const loose = new Set(
          map
            .filter(({ scaled }) => scaled === true)
            .map((pair) => text(pair.from))
            .filter((id) => !always(id)),
        );
        const musts = [
          ...live(design, 'fields')
            .filter((one) => target(one.entity) === to)
            .filter(({ presence }) => presence === 'required')
            .map(({ fieldId }) => text(fieldId))
            .filter((id) => !kept.has(id)),
          ...live(design, 'relations')
            .filter((one) => target(one.sourceEntity) === to)
            .filter(({ required }) => required === true)
            .map(({ relationId }) => text(relationId)),
        ].filter((id) => id !== text(fill.targetLines) && !started.has(id));
        for (const id of musts) {
          const copied = gives.get(id);
          if (copied !== undefined && !always(copied)) loose.add(copied);
          if (copied === undefined)
            ask(
              `each new line needs ${name(id)}`,
              {
                kind: 'never',
                why: 'It is not copied, so not one line can be saved.',
              },
              `Copy ${name(id)} too, or make it optional on ${labelOf(design, to)}.`,
            );
        }
        for (const id of loose)
          ask(
            `${name(id)} is copied to a box that has to be filled in`,
            { kind: 'open', why: notSaid(id) },
            `Make ${name(id)} a must on the lines of ${labelOf(design, source)}.`,
          );
        if (
          live(design, 'formulaRules').some((rule) =>
            (rule.boundOperationIds as string[] | undefined)?.includes(
              text(create.operationId),
            ),
          )
        )
          ask(
            `each new line passes the checks of ${labelOf(design, to)}`,
            {
              kind: 'open',
              why: 'Whether what is copied passes them is not followed.',
            },
            'Let those checks take what is copied.',
          );
        // Both are asked of the record and of each line inside the press.
        const held = live(design, 'operations').some(
          (op) =>
            target(effectOf(op).entity) === entityId &&
            rows(effectOf(op).keeps, 'whileLinked').length > 0,
        );
        if (held || update.changeApproval)
          ask(
            `${labelOf(design, entityId)} may be changed there`,
            {
              kind: 'open',
              why: `${labelOf(design, entityId)} ${held ? 'stays as it is while a linked record stands so' : 'is changed with a yes'}; what that does to lines that are filled in is not followed.`,
            },
            'Let the lines be filled in before.',
          );
        const own = person(design, update, narrowings(design));
        const makes = person(design, create, narrowings(design));
        const stateField = stateFieldIdOf(machine);
        return [
          {
            actId: text(fill.id),
            block: 'line fill',
            label: `Fill lines from ${fieldLabel(design, link)}`,
            entityId,
            by: {
              ...own,
              rights: rightsOf(
                ...own.rights.map(
                  ({ permissionId, to: does }) => [permissionId, does] as const,
                ),
                ...makes.rights.map(
                  ({ permissionId, to: does }) => [permissionId, does] as const,
                ),
                // `semantic-operation-gateway.ts` 5500: whatever it reads.
                ...[
                  source,
                  from,
                  ...map.flatMap(
                    (pair) => linkTo(design, text(pair.from)) || [],
                  ),
                ].map(
                  (of) =>
                    [target(readOf(design, of)?.permission), 'read'] as const,
                ),
              ),
              notRoles: [...(own.notRoles ?? []), ...(makes.notRoles ?? [])],
              ...(own.shared || makes.shared ? { shared: true as const } : {}),
            },
            from: (fill.allowedStates as string[]).filter(
              (one) => !guardRefusesState(update.precondition, stateField, one),
            ),
            shows: [],
            fills: [],
            needs,
            // What is copied stands on the lines of another record.
            alsoMakes: [{ entityId: to }],
          },
        ];
      }),
    };
  },
});

/** The act of a move, as the walk knows it. */
const movesOf = (design: unknown, ids: readonly string[]) => [
  ...new Set(ids.flatMap((id) => actsOfMove(design, id))),
];
/**
 * Lines that count what a line of another record asked for (0149). The compiler
 * lets a record count only from the stage it is made in, back into that very
 * stage, with its lines closed in between (`progress.ts` 412, 640): so what is
 * too much can always be put right where it is refused.
 */
registerConfigBlock({
  block: 'count',
  nature: {
    ...PLAIN,
    stock: true,
    changed: { none: 'No change alters a count of a live design.' },
    takenOff: { none: 'No change takes a count off a live design.' },
  },
  reads: {
    progressLinks: `id measureId kind=reduce lineParentRelation
      quantityField unitField applyTransition undoTransition
      referenceMatch(headerRelation)`,
    progressMeasures: `id sourceLineType sourceParentRelation unitField
      cap(kind=link|storedField fieldId linkIds reduceLinkIds)`,
    fields: 'fieldId presence',
  },
  quiet: {
    'nothing may stand there': { progressLinks: 'lineClass' },
    'said again by its links, and read there': {
      progressLinks: `targetHeaderType targetLineType sourceRelation
        referenceMatch(sourceReference targetReference)`,
    },
  },
  states: (design): Statement => {
    const kept = keptFields(design);
    const links = rows(design, 'progressLinks').filter(active);
    const needs: Needs = [];
    const name = (id: string) => `“${fieldLabel(design, id)}”`;
    const add = (
      actIds: readonly string[],
      says: string,
      want: Want,
      cure: string,
      where?: Where,
    ) => {
      const need = needOf('count', says, want, cure, where);
      needs.push(...actIds.map((actId) => ({ actId, need })));
    };
    const undone = (some: readonly Json[]) =>
      movesOf(
        design,
        some.map((one) => text(one.undoTransition)),
      );
    for (const measure of rows(design, 'progressMeasures')) {
      const line = text(measure.sourceLineType);
      const parent = linkTo(design, text(measure.sourceParentRelation));
      const cap = measure.cap as Json;
      const own = links.filter(({ measureId }) => measureId === measure.id);
      const most = cap.kind === 'storedField' ? text(cap.fieldId) : '';
      const unit = text(measure.unitField);
      const cure = 'Give somebody the action that takes the count back.';
      if (own.length) {
        // 0149, PROGRESS_SOURCE_FLOOR: a line that is counted keeps its unit, and
        // asks for no less than was counted; it is not put away.
        add(
          writersOf(design, line, ['updateRecordEffect']),
          `${[most, unit].filter(Boolean).map(name).join(' and ')} may not go below what is counted on it already`,
          { kind: 'limit', values: most ? [most] : [] },
          cure,
        );
        for (const of of [line, parent])
          add(
            writersOf(design, of, ['archiveRecordEffect']),
            'nothing may be counted on it any more',
            { kind: 'settled', by: undone(own) },
            cure,
          );
      }
      // The first of the others that lower what this one may count to.
      const fed = (ids: unknown) =>
        links.filter(({ id }) =>
          ((ids as string[] | undefined) ?? []).includes(text(id)),
        );
      for (const link of own) {
        const reduces = link.kind === 'reduce';
        const over = text(link.lineParentRelation);
        const here: Where = { at: 'here', relationId: over, none: 'meets' };
        const apply = movesOf(design, [text(link.applyTransition)]);
        const undo = movesOf(design, [text(link.undoTransition)]);
        const quantity = text(link.quantityField);
        // PROGRESS_LINES_REQUIRED
        add(
          apply,
          'it needs at least one line to count',
          { kind: 'some' },
          'Let lines be added before that action.',
          { at: 'here', relationId: over },
        );
        // PROGRESS_UNIT_MISMATCH, PROGRESS_QUANTITY_INVALID
        for (const id of [quantity, text(link.unitField)])
          add(
            apply,
            `${name(id)} has to be filled in on every line, because it is counted`,
            { kind: 'filled', value: id },
            `Make ${name(id)} a must on those lines.`,
            here,
          );
        const match = link.referenceMatch as Json | undefined;
        // PROGRESS_QUANTITY_EXCEEDED, PROGRESS_FLOOR_BELOW_CONSUMED; and 0167.
        // One value is held against one of another record, and the contract has
        // no word for that: “anything of its kind” on both was refused.
        const counted = labelOf(design, line);
        const fits = `every line counts above zero, in the unit of the ${counted} it names, and ${reduces ? 'gives back no more than was counted' : 'takes no more than is left there'}${match ? `; that one stands on the ${name(text(match.headerRelation))} it names itself, for the same thing` : ''}`;
        add(
          apply,
          fits,
          {
            kind: 'open',
            why: `What stands on the line is compared with what stands on the ${counted}, and that is not followed.`,
          },
          'Correct the lines, or take the count back that used it up.',
        );
        for (const id of [most, unit].filter(Boolean))
          if (
            kept.has(id) ||
            rowOf(design, 'fields', 'fieldId', id)?.presence !== 'required'
          ) {
            const why = `${name(id)} may stay empty on ${labelOf(design, line)}, and then nothing can be counted on it; which of them have it is not followed.`;
            add(
              apply,
              `${name(id)} has to be filled in on what it counts`,
              { kind: 'open', why },
              `Make ${name(id)} a must on ${labelOf(design, line)}.`,
            );
          }
        const lowers = rows(design, 'progressMeasures').flatMap((one) =>
          fed((one.cap as Json).reduceLinkIds).includes(link)
            ? links.filter(({ measureId }) => measureId === one.id)
            : [],
        );
        if (lowers.length)
          add(
            apply,
            'what others counted on top of it has to be taken back first, where too little would be left',
            { kind: 'settled', by: undone(lowers) },
            cure,
          );
        // Taken back, it may leave less than others counted on top of it.
        const after = reduces
          ? own.filter((one) => one.kind !== 'reduce')
          : [
              ...own.filter((one) => one.kind === 'reduce'),
              ...rows(design, 'progressMeasures').flatMap((one) =>
                fed((one.cap as Json).linkIds).includes(link)
                  ? links.filter(({ measureId }) => measureId === one.id)
                  : [],
              ),
            ];
        if (after.length)
          add(
            undo,
            'what others counted on top of it has to be taken back first',
            { kind: 'settled', by: undone(after) },
            cure,
          );
      }
    }
    return { needs };
  },
});
