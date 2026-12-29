import { canonicalize } from './canonicalize.js';
import { guardRefusesState } from './document-posting.js';
import { headerReadingFieldIds } from './header-reads.js';
import {
  BILLING_GENERATE_CAPABILITY,
  BILLING_TERMS_CAPABILITY,
} from './billing.js';
import { BOOKING_CAPABILITY } from './booking.js';
import { DOCGEN_CAPABILITY } from './document-generation.js';
import { TIME_CAPABILITY } from './time-clock.js';
import { WORK_LOG_CAPABILITY } from './work-log.js';
import {
  STOCK_RECEIVE_BINDING_VERSION,
  STOCK_SEND_BACK_BINDING_VERSION,
  STOCK_PRICED_RECEIVE_BINDING_VERSION,
} from './document-posting-schema.js';
import { INVENTORY_DOCUMENT_POSTING_ENGINE } from './inventory-document-posting.js';
import { type ProgressOperation } from './progress-schema.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

export { ProgressOperation } from './progress-schema.js';
export const PROGRESS_OPERATION_READER = 35;

/**
 * P2P-2 PROGRESS-CHAIN (`docs/design-notes/PROCURE-TO-PAY.md` §3.1 and design
 * read amendment 8, both on `packet/PROCURE-TO-PAY-DESIGN` until it merges): a
 * cap that is other links' net (`cap.kind = 'link'`) and
 * a `reduce` link. Operation family; next above the base's top, renumbered at
 * merge. A runtime below this rung reads neither shape (its schema admits only
 * a stored-field cap and a consuming link), so a release declaring one asks
 * for this rung and an older reader refuses it.
 */
export const PROGRESS_CHAIN_OPERATION_READER = 112;

// A prior reader cannot bind the identities checked at allocation.
export const PROGRESS_REFERENCE_MATCH_OPERATION_READER = 124;

export function declaresProgressReferenceMatch(value: unknown): boolean {
  return (
    object(value) &&
    Array.isArray(value.progressLinks) &&
    value.progressLinks.some(
      (link) => object(link) && Object.hasOwn(link, 'referenceMatch'),
    )
  );
}

/** A revision opts into chained caps or reduce links (and nothing else does). */
export function declaresProgressChain(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const measures = (value as { progressMeasures?: unknown }).progressMeasures;
  const links = (value as { progressLinks?: unknown }).progressLinks;
  return (
    (Array.isArray(measures) &&
      measures.some(
        (m) =>
          typeof m === 'object' &&
          m !== null &&
          (m as { cap?: { kind?: unknown } }).cap?.kind === 'link',
      )) ||
    (Array.isArray(links) &&
      links.some(
        (l) =>
          typeof l === 'object' &&
          l !== null &&
          (l as { kind?: unknown }).kind === 'reduce',
      ))
  );
}

type Revision = VersionedNormalizedApplicationPackage;
type Binding =
  | { status: 'bound'; operations: Map<string, ProgressOperation> }
  | { status: 'refused'; path: string; subjectId: string; message: string };

export function declaresProgress(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    (Object.hasOwn(value, 'progressMeasures') ||
      Object.hasOwn(value, 'progressLinks'))
  );
}

/**
 * The record types whose quantities other records count: the lines a measure
 * reads with their record, and the documents its links count them on.
 */
export function progressTypes(
  revision: Pick<Revision, 'relations'> & {
    readonly progressMeasures?:
      | readonly {
          readonly sourceLineType: string;
          readonly sourceParentRelation: string;
        }[]
      | undefined;
    readonly progressLinks?:
      | readonly {
          readonly targetHeaderType: string;
          readonly targetLineType: string;
        }[]
      | undefined;
  },
): ReadonlySet<string> {
  return new Set([
    ...(revision.progressMeasures ?? []).flatMap((measure) => {
      const parent = revision.relations.find(
        (r) => r.relationId === measure.sourceParentRelation,
      );
      return [
        measure.sourceLineType,
        ...(parent ? [parent.targetEntity.targetId as string] : []),
      ];
    }),
    ...(revision.progressLinks ?? []).flatMap((l) => [
      l.targetHeaderType,
      l.targetLineType,
    ]),
  ]);
}

/**
 * PAIRS-FIX-1: of those, the record types that DO the counting (a delivery and
 * its lines). No clock, log or other action writes on them; the counted order
 * takes them (`besideCountedOrder`).
 */
export function countingTypes(revision: {
  readonly progressLinks?:
    | readonly {
        readonly targetHeaderType: string;
        readonly targetLineType: string;
      }[]
    | undefined;
}): ReadonlySet<string> {
  return new Set(
    (revision.progressLinks ?? []).flatMap((l) => [
      l.targetHeaderType,
      l.targetLineType,
    ]),
  );
}

/**
 * LINE-HOST-1, PAIRS-FIX-1: why a record type whose lines count another
 * record's quantities takes no clock, no work log and no other action that
 * writes on it by itself.
 */
export const PROGRESS_HOST_SENTENCES = {
  clock: (label: string) =>
    `People cannot clock in on ${label}: its lines count the quantities of another record, and nothing else writes on it. Let people clock in on that other record.`,
  log: (label: string) =>
    `${label} cannot have a work log: its lines count the quantities of another record, and nothing else writes on it. Keep the log on that other record.`,
  other: (label: string, action: string) =>
    `“${action}” cannot stand on ${label}, because quantities are counted there and this action could change one without the count. Put it on another record type, or take the counting off first.`,
} as const;

/**
 * PAIRS-FIX-1: what counting protects on the order side is the ordered
 * quantity and unit, the line's record and the line itself. Each capability
 * here writes only rows of its own, or cells of the order that are none of
 * these: bookings (and the stage the order moves to), published prices (their
 * own text field), the drafts charges and lines are billed onto, clocked time
 * and the work log. The ordinary edit and archive of the order keep their
 * floor. A capability that is not named here stays refused.
 */
const besideCountedOrder = (): ReadonlySet<string> =>
  // Read when asked: these modules import one another.
  new Set([
    BOOKING_CAPABILITY,
    BILLING_TERMS_CAPABILITY,
    BILLING_GENERATE_CAPABILITY,
    DOCGEN_CAPABILITY,
    TIME_CAPABILITY,
    WORK_LOG_CAPABILITY,
  ]);

export function bindProgress(
  revision: Revision,
  scoped?: (relationId: string) => boolean,
): Binding {
  const operations = new Map<string, ProgressOperation>();
  if (revision.languageVersion !== 'v6' || !declaresProgress(revision))
    return { status: 'bound', operations };
  const measures = revision.progressMeasures ?? [];
  const links = revision.progressLinks ?? [];
  const refuse = (
    path: string,
    subjectId: string,
    message: string,
  ): Binding => ({ status: 'refused', path, subjectId, message });
  const companyOwned = (type: string) =>
    revision.entities.some(
      (e) =>
        e.entityId === type &&
        e.lifecycle === 'active' &&
        e.companyOwnership === 'entityOwned',
    );
  const fieldType = (owner: string, id: string) =>
    revision.fields.find(
      (f) =>
        f.lifecycle === 'active' &&
        f.entity.targetId === owner &&
        f.fieldId === id,
    )?.fieldType;
  // A child rollup can move when its child is edited, outside the source
  // line operation; so can a value reading its header, when the header is
  // edited (G16-LINKED-READS-S2 fix round 2, item 5: a header edit would
  // lower a cap below its done quantity with no floor). A monetary decimal
  // carries an extra currency dimension.
  const excludedQuantities = new Set([
    ...headerReadingFieldIds(revision),
    ...(revision.rollups ?? []).map((r) => r.fieldId),
    ...(revision.derivedTotals ?? []).map((r) => r.fieldId),
    ...(revision.logicalFields ?? [])
      .filter((f) => f.logicalType === 'money')
      .map((f) => f.fieldId),
    ...revision.entities.flatMap(
      (e) => e.reportSource?.amounts?.map((a) => a.fieldId) ?? [],
    ),
  ]);
  const exact = (owner: string, id: string) => {
    const type = fieldType(owner, id);
    return (
      !excludedQuantities.has(id) &&
      (type?.kind === 'exactDecimalFieldType' ||
        type?.kind === 'quantityFieldType') &&
      type.precision - type.scale <= 20
    );
  };
  const unit = (owner: string, id: string) =>
    ['textFieldType', 'enumFieldType'].includes(
      fieldType(owner, id)?.kind ?? '',
    );
  const relation = (
    id: string,
    source: string,
    ownership: 'reference' | 'parentScopedChild',
  ) =>
    revision.relations.find(
      (r) =>
        r.relationId === id &&
        r.lifecycle === 'active' &&
        r.required &&
        r.sourceEntity.targetId === source &&
        r.ownership === ownership &&
        companyOwned(source) &&
        companyOwned(r.targetEntity.targetId) &&
        (!scoped || scoped(id)),
    );
  const ids = new Set<string>();
  const sourceTypes = new Set<string>();
  for (const measure of measures) {
    const problem = (message: string) =>
      refuse('$.progressMeasures', measure.id, message);
    const parent = relation(
      measure.sourceParentRelation,
      measure.sourceLineType,
      'parentScopedChild',
    );
    if (ids.has(measure.id))
      return problem('Duplicate progress measure or link ID.');
    ids.add(measure.id);
    if (!parent || parent.targetEntity.targetId === measure.sourceLineType)
      return problem(
        'A source line requires a company-scoped parent relation.',
      );
    sourceTypes.add(measure.sourceLineType);
    sourceTypes.add(parent.targetEntity.targetId);
    if (
      (measure.cap.kind === 'storedField' &&
        !exact(measure.sourceLineType, measure.cap.fieldId)) ||
      !unit(measure.sourceLineType, measure.unitField)
    )
      return problem(
        'A measure requires a stored exact quantity and a stored unit identity on its source line.',
      );
    for (const op of revision.operations) {
      if (
        op.lifecycle !== 'active' ||
        (op.effect.kind !== 'updateRecordEffect' &&
          op.effect.kind !== 'archiveRecordEffect') ||
        (op.effect.entity.targetId !== measure.sourceLineType &&
          !(
            op.effect.kind === 'archiveRecordEffect' &&
            op.effect.entity.targetId === parent.targetEntity.targetId
          ))
      )
        continue;
      const block = operations.get(op.operationId);
      if (block?.action === 'floor') block.measures.push(measure);
      else
        operations.set(op.operationId, {
          action: 'floor',
          measures: [measure],
        });
    }
  }
  const matchedCaps = new Set<string>();
  const receiptSeats = new Set<string>();
  for (const link of links) {
    const problem = (message: string, subject = link.id) =>
      refuse('$.progressLinks', subject, message);
    if (ids.has(link.id))
      return problem('Duplicate progress measure or link ID.');
    ids.add(link.id);
    const measure = measures.find((m) => m.id === link.measureId);
    if (!measure)
      return problem('The progress link requires a declared source measure.');
    if (
      sourceTypes.has(link.targetLineType) ||
      sourceTypes.has(link.targetHeaderType) ||
      link.targetLineType === link.targetHeaderType
    )
      return problem(
        'A declared transition can consume progress only on a leaf target.',
      );
    if (
      relation(
        link.lineParentRelation,
        link.targetLineType,
        'parentScopedChild',
      )?.targetEntity.targetId !== link.targetHeaderType ||
      relation(link.sourceRelation, link.targetLineType, 'reference')
        ?.targetEntity.targetId !== measure.sourceLineType
    )
      return problem(
        'Both target relations must be required, company-scoped links to their declared records.',
      );
    if (
      !exact(link.targetLineType, link.quantityField) ||
      !unit(link.targetLineType, link.unitField)
    )
      return problem(
        'A target line requires a stored exact consumed quantity and a stored unit identity.',
      );
    const machine = revision.stateMachines.find(
      (m) =>
        m.lifecycle === 'active' &&
        m.entity.targetId === link.targetHeaderType &&
        m.transitions.some((t) => t.transitionId === link.applyTransition),
    );
    const apply = machine?.transitions.find(
      (t) => t.transitionId === link.applyTransition,
    );
    const undo = machine?.transitions.find(
      (t) => t.transitionId === link.undoTransition,
    );
    if (
      !machine ||
      !apply ||
      !undo ||
      apply.fromState.targetId !== machine.initialState.targetId ||
      apply.toState.targetId === machine.initialState.targetId ||
      undo.fromState.targetId !== apply.toState.targetId ||
      undo.toState.targetId !== apply.fromState.targetId
    )
      return problem(
        'Apply and undo must be reverse transitions between draft and counted on the target header.',
      );
    const counted = apply.toState.targetId;
    if (link.referenceMatch) {
      const match = link.referenceMatch;
      // One named allocation authority per stored quantity. Reusing it
      // through another measure would create a second independent ceiling.
      if (
        measure.cap.kind !== 'storedField' ||
        link.kind === 'reduce' ||
        links.some(
          (other) =>
            other !== link &&
            // SUPPLIER-CREDIT-1: goods of this arrival that go back, or come
            // in again, count under the same ceiling and never raise it.
            !(
              other.measureId === link.measureId &&
              goodsBackSeat(revision, other)?.arrival === link.targetHeaderType
            ) &&
            (other.measureId === link.measureId ||
              other.targetHeaderType === link.targetHeaderType ||
              other.targetLineType === link.targetLineType),
        )
      )
        return problem('Match one consuming link to a stored source quantity.');
      const capKey = measure.sourceLineType + '|' + measure.cap.fieldId;
      if (matchedCaps.has(capKey))
        return problem(
          'A source quantity already has a matched progress link.',
        );
      matchedCaps.add(capKey);

      const parent = relation(
        measure.sourceParentRelation,
        measure.sourceLineType,
        'parentScopedChild',
      );
      const header = relation(
        match.headerRelation,
        link.targetHeaderType,
        'reference',
      );
      if (
        !parent ||
        header?.cardinality !== 'manyToOne' ||
        header.targetEntity.targetId !== parent.targetEntity.targetId
      )
        return problem(
          'The document must reference the company record that owns the source line.',
        );

      // The subject may be shared across the tenant (for example, an item).
      const subject = (id: string, source: string) => {
        const reference = revision.relations.find(
          (r) =>
            r.relationId === id &&
            r.lifecycle === 'active' &&
            r.required &&
            r.cardinality === 'manyToOne' &&
            r.ownership === 'reference' &&
            r.sourceEntity.targetId === source,
        );
        if (!reference) return undefined;
        const target = reference.targetEntity.targetId;
        if (companyOwned(target) && scoped && !scoped(id)) return undefined;
        return revision.entities.find(
          (e) => e.entityId === target && e.lifecycle === 'active',
        )?.entityId;
      };
      const sourceSubject = subject(
        match.sourceReference,
        measure.sourceLineType,
      );
      if (
        !sourceSubject ||
        match.targetReference === link.sourceRelation ||
        subject(match.targetReference, link.targetLineType) !== sourceSubject
      )
        return problem(
          'Require matching references from both lines to the same record type.',
        );

      // A stock receipt can follow the counted state without changing the
      // allocation. Only the inverse draft move can release the hold, and
      // neither it nor any ordinary transition can leave a posted receipt.
      const receipts = revision.operations.filter(
        (op) =>
          op.lifecycle === 'active' &&
          op.documentPosting?.header.entity === link.targetHeaderType,
      );
      if (receipts.length) {
        const op = receipts[0]!;
        const block = op.documentPosting!;
        if (
          receipts.length !== 1 ||
          (block.bindingVersion !== STOCK_RECEIVE_BINDING_VERSION &&
            block.bindingVersion !== STOCK_PRICED_RECEIVE_BINDING_VERSION) ||
          block.engine !== INVENTORY_DOCUMENT_POSTING_ENGINE.capabilityId ||
          op.effect.kind !== 'registeredCapabilityEffect' ||
          op.effect.capability.targetId !== block.engine ||
          op.confirmation !== 'humanRequired' ||
          block.lines.relation !== link.lineParentRelation ||
          block.roles.costObject !== match.headerRelation ||
          block.roles.item !== match.targetReference ||
          block.roles.quantity !== link.quantityField ||
          block.roles.unit !== link.unitField ||
          block.state.field !== machine.stateField.fieldId ||
          block.state.from !== counted ||
          block.state.to === machine.initialState.targetId ||
          !machine.states.some(
            (s) => s.stateId === block.state.to && s.terminal,
          ) ||
          machine.transitions.some(
            (t) =>
              t.toState.targetId === block.state.to ||
              t.fromState.targetId === block.state.to,
          ) ||
          !revision.queries.some(
            (q) =>
              q.queryId === op.readBack.targetId &&
              q.lifecycle === 'active' &&
              q.queryType === 'get' &&
              q.sourceEntity.targetId === link.targetHeaderType,
          ) ||
          !revision.permissions.some(
            (p) =>
              p.permissionId === op.permission.targetId &&
              p.lifecycle === 'active' &&
              p.action === 'transition' &&
              p.resource.targetId === link.targetHeaderType,
          )
        )
          return problem(
            'Only the confirmed stock receipt for these counted lines may post from their counted state.',
            op.operationId,
          );
        receiptSeats.add(op.operationId);
      }
    }
    const seat = goodsBackSeat(revision, link);
    if (seat) {
      const { operation: op, block } = seat;
      if (
        link.referenceMatch ||
        (link.kind === 'reduce') !== (block.effect === 'sendBack') ||
        !links.some(
          (l) =>
            l.measureId === link.measureId &&
            l.referenceMatch &&
            l.targetHeaderType === seat.arrival,
        ) ||
        op.effect.kind !== 'registeredCapabilityEffect' ||
        op.effect.capability.targetId !== block.engine ||
        op.confirmation !== 'humanRequired' ||
        block.lines.relation !== link.lineParentRelation ||
        block.lines.entity !== link.targetLineType ||
        block.lines.quantity !== link.quantityField ||
        block.state.field !== machine.stateField.fieldId ||
        block.state.from !== counted ||
        block.state.to === machine.initialState.targetId ||
        machine.transitions.some(
          (t) =>
            t.toState.targetId === block.state.to ||
            t.fromState.targetId === block.state.to,
        )
      )
        return problem(
          'Goods that go back count against the order line of the arrival they came in with, from their counted state.',
          op.operationId,
        );
      receiptSeats.add(op.operationId);
    }
    if (
      machine.transitions.some(
        (t) =>
          (t.fromState.targetId === counted &&
            t.transitionId !== undo.transitionId) ||
          (t.toState.targetId === counted &&
            t.transitionId !== apply.transitionId),
      )
    )
      return problem(
        'Every transition into or out of the counted state must carry the progress block.',
      );
    // The interpreter takes the parent update guard FOR SHARE on every line
    // create, update, archive and restore. With no update there is no guard.
    const headerWrites = revision.operations.filter(
      (op) =>
        op.lifecycle === 'active' &&
        'entity' in op.effect &&
        op.effect.entity.targetId === link.targetHeaderType,
    );
    if (!headerWrites.some((op) => op.effect.kind === 'updateRecordEffect'))
      return problem(
        'Target line writers require a draft-only header update guard.',
      );
    for (const op of headerWrites) {
      if (op.effect.kind === 'createRecordEffect') continue;
      if (
        machine.states.some(
          (state) =>
            state.stateId !== machine.initialState.targetId &&
            !guardRefusesState(
              op.precondition,
              machine.stateField.fieldId,
              state.stateId,
            ),
        )
      )
        return problem(
          'Target header and line writes require a draft-only update, archive and restore guard.',
          op.operationId,
        );
    }
    for (const action of ['apply', 'undo'] as const) {
      const transitionId =
        action === 'apply' ? link.applyTransition : link.undoTransition;
      const seats = revision.operations.filter(
        (op) =>
          op.lifecycle === 'active' &&
          op.effect.kind === 'transitionStateEffect' &&
          op.effect.transition.targetId === transitionId,
      );
      if (!seats.length)
        return problem(
          'Both progress transitions require a declared transition operation.',
          transitionId,
        );
      for (const seat of seats) {
        const block = operations.get(seat.operationId);
        if (block && block.action !== action)
          return problem(
            'A single transition must have one progress direction.',
            seat.operationId,
          );
        if (block?.action === action) block.links.push({ link, measure });
        else
          operations.set(seat.operationId, {
            action,
            links: [{ link, measure }],
          });
      }
    }
  }
  // BILL-FIRST-1: goods go back uncounted only where their arrival counts on
  // no order; otherwise the order line would stay closed without a word.
  const back = revision.operations.find((op) => {
    const header = op.documentPosting?.header.entity;
    const arrival =
      op.lifecycle === 'active' &&
      op.documentPosting?.bindingVersion === STOCK_SEND_BACK_BINDING_VERSION &&
      goodsBackSeat(revision, { targetHeaderType: header! })?.arrival;
    return (
      arrival &&
      links.some((l) => l.referenceMatch && l.targetHeaderType === arrival) &&
      !links.some((l) => l.targetHeaderType === header)
    );
  });
  if (back)
    return refuse(
      '$.progressLinks',
      back.operationId,
      'Goods that go back count against the order line of the arrival they came in with, from their counted state.',
    );
  // A chained cap names consuming links of OTHER measures on the same source
  // line, each once, with no measure reachable from itself.
  const byId = new Map(measures.map((m) => [m.id, m]));
  const linkById = new Map(links.map((l) => [l.id, l]));
  const feeds = (measure: (typeof measures)[number]) =>
    measure.cap.kind === 'link'
      ? [...measure.cap.linkIds, ...(measure.cap.reduceLinkIds ?? [])]
      : [];
  for (const measure of measures) {
    if (measure.cap.kind !== 'link') continue;
    const named = feeds(measure);
    if (new Set(named).size !== named.length)
      return refuse(
        '$.progressMeasures',
        measure.id,
        'A chained cap names each link once.',
      );
    for (const linkId of named) {
      const fed = linkById.get(linkId);
      const fedMeasure = fed && byId.get(fed.measureId);
      if (
        !fed ||
        !fedMeasure ||
        fed.kind === 'reduce' ||
        !!fed.referenceMatch ||
        fed.measureId === measure.id ||
        fedMeasure.sourceLineType !== measure.sourceLineType ||
        fedMeasure.sourceParentRelation !== measure.sourceParentRelation ||
        fedMeasure.unitField !== measure.unitField
      )
        return refuse(
          '$.progressMeasures',
          measure.id,
          'A chained cap requires consuming links of another measure on the same source line and unit.',
        );
    }
    // The cap counts each named measure whole (every live row of it, reduce
    // rows included, 0149 progress_chain_measures), so it names every
    // consuming link of that measure, and all of them on one side.
    const sides = new Map<string, Set<'link' | 'reduce'>>();
    for (const [side, ids] of [
      ['link', measure.cap.linkIds],
      ['reduce', measure.cap.reduceLinkIds ?? []],
    ] as const)
      for (const linkId of ids) {
        const fedId = linkById.get(linkId)!.measureId;
        sides.set(fedId, (sides.get(fedId) ?? new Set()).add(side));
      }
    for (const [fedId, side] of sides) {
      if (side.size > 1)
        return refuse(
          '$.progressMeasures',
          measure.id,
          'A chained cap names the links of one measure on one side.',
        );
      if (
        links.some(
          (l) =>
            l.measureId === fedId &&
            l.kind !== 'reduce' &&
            !named.includes(l.id),
        )
      )
        return refuse(
          '$.progressMeasures',
          measure.id,
          'A chained cap names every consuming link of a measure it reads.',
        );
    }
  }
  const visiting = new Set<string>();
  const done = new Set<string>();
  const cyclic = (measureId: string): boolean => {
    if (done.has(measureId)) return false;
    if (visiting.has(measureId)) return true;
    visiting.add(measureId);
    const measure = byId.get(measureId);
    const found =
      measure !== undefined &&
      feeds(measure).some((linkId) => {
        const fed = linkById.get(linkId);
        return fed !== undefined && cyclic(fed.measureId);
      });
    visiting.delete(measureId);
    done.add(measureId);
    return found;
  };
  for (const measure of measures)
    if (cyclic(measure.id))
      return refuse(
        '$.progressMeasures',
        measure.id,
        'A chained cap cannot depend on itself.',
      );
  const governedTypes = progressTypes(revision);
  // SUPPLIER-CREDIT-1: a button that makes a new draft of another record type
  // goes through that type's own create and writes nothing on this record.
  const raises = new Set(
    (revision.documentGenerations ?? []).flatMap((g) =>
      g.target.kind === 'create' ? [g.operationId] : [],
    ),
  );
  // PAIRS-FIX-1: on the ORDER side (the counted lines and their record) the
  // named writers stand beside counting. On the delivery side nothing does.
  const counts = countingTypes(revision);
  const beside = besideCountedOrder();
  const label = (entityId: string | undefined) =>
    String(
      revision.entities.find((e) => e.entityId === entityId)?.label ?? entityId,
    );
  for (const op of revision.operations) {
    if (
      op.lifecycle !== 'active' ||
      op.effect.kind !== 'registeredCapabilityEffect' ||
      receiptSeats.has(op.operationId) ||
      raises.has(op.operationId)
    )
      continue;
    const readBack = revision.queries.find(
      (q) => q.queryId === op.readBack.targetId,
    );
    const permission = revision.permissions.find(
      (p) => p.permissionId === op.permission.targetId,
    );
    const governed = [
      readBack?.sourceEntity.targetId as string | undefined,
      permission?.resource.targetId as string | undefined,
    ].filter((type) => type !== undefined && governedTypes.has(type));
    if (!governed.length) continue;
    if (
      beside.has(op.effect.capability.targetId) &&
      !governed.some((type) => counts.has(type!))
    )
      continue;
    const on = label(governed.find((type) => counts.has(type!)) ?? governed[0]);
    return refuse(
      '$.operations',
      op.operationId,
      op.timeClock
        ? PROGRESS_HOST_SENTENCES.clock(on)
        : op.workLog
          ? PROGRESS_HOST_SENTENCES.log(on)
          : PROGRESS_HOST_SENTENCES.other(on, String(op.label)),
    );
  }
  return { status: 'bound', operations };
}

/** The stock action of a return or take back that a link counts, if it is one. */
function goodsBackSeat(
  revision: Extract<Revision, { languageVersion: 'v6' }>,
  link: { readonly targetHeaderType: string },
) {
  const blockOf = (id: string) =>
    revision.operations.find(
      (op) => op.operationId === id && op.lifecycle === 'active',
    )?.documentPosting;
  for (const operation of revision.operations) {
    const block = operation.documentPosting;
    if (
      operation.lifecycle !== 'active' ||
      block?.bindingVersion !== STOCK_SEND_BACK_BINDING_VERSION ||
      block.header.entity !== link.targetHeaderType
    )
      continue;
    const sent =
      block.effect === 'takeBack' ? blockOf(block.sendBackOperation) : block;
    const arrival =
      sent && 'receiveOperation' in sent
        ? blockOf(sent.receiveOperation)?.header.entity
        : undefined;
    return arrival ? { operation, block, arrival } : undefined;
  }
  return undefined;
}

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function matchesProgressEffect(
  revision: Revision,
  block: ProgressOperation,
  effect: unknown,
) {
  if (!object(effect) || !object(effect.entity)) return false;
  const owner = effect.entity.targetId;
  if (block.action === 'floor')
    return (
      (effect.kind === 'updateRecordEffect' ||
        effect.kind === 'archiveRecordEffect') &&
      block.measures.every(
        (measure) =>
          measure.sourceLineType === owner ||
          (effect.kind === 'archiveRecordEffect' &&
            revision.relations.some(
              (r) =>
                r.relationId === measure.sourceParentRelation &&
                r.targetEntity.targetId === owner,
            )),
      )
    );
  if (effect.kind !== 'transitionStateEffect' || !object(effect.transition))
    return false;
  const transitionId = effect.transition.targetId;
  const machine = revision.stateMachines.find(
    (m) =>
      m.entity.targetId === owner &&
      m.stateField.fieldId === effect.stateFieldId,
  );
  const move = machine?.transitions.find(
    (t) => t.transitionId === transitionId,
  );
  return (
    move !== undefined &&
    move.fromState.targetId === effect.fromStateId &&
    move.toState.targetId === effect.toStateId &&
    block.links.every(
      ({ link }) =>
        link.targetHeaderType === owner &&
        (block.action === 'apply'
          ? link.applyTransition
          : link.undoTransition) === transitionId,
    )
  );
}

export function progressCatalogMatches(
  revision: Revision,
  catalog: unknown,
  scoped?: (relationId: string) => boolean,
) {
  const expected = bindProgress(revision, scoped);
  if (expected.status !== 'bound') return false;
  const entries: unknown[] =
    catalog &&
    typeof catalog === 'object' &&
    'operations' in catalog &&
    Array.isArray(catalog.operations)
      ? catalog.operations
      : [];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object' || !('progress' in entry)) continue;
    if (
      !('operationId' in entry) ||
      typeof entry.operationId !== 'string' ||
      seen.has(entry.operationId)
    )
      return false;
    const binding = expected.operations.get(entry.operationId);
    if (
      !binding ||
      !('effect' in entry) ||
      !matchesProgressEffect(revision, binding, entry.effect) ||
      canonicalize(binding) !== canonicalize(entry.progress)
    )
      return false;
    seen.add(entry.operationId);
  }
  return seen.size === expected.operations.size;
}
