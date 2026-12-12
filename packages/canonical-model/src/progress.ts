import { canonicalize } from './canonicalize.js';
import { guardRefusesState } from './document-posting.js';
import { headerReadingFieldIds } from './header-reads.js';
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
  const governedTypes = new Set([
    ...sourceTypes,
    ...links.flatMap((l) => [l.targetHeaderType, l.targetLineType]),
  ]);
  for (const op of revision.operations) {
    if (
      op.lifecycle !== 'active' ||
      op.effect.kind !== 'registeredCapabilityEffect'
    )
      continue;
    const readBack = revision.queries.find(
      (q) => q.queryId === op.readBack.targetId,
    );
    const permission = revision.permissions.find(
      (p) => p.permissionId === op.permission.targetId,
    );
    if (
      (readBack && governedTypes.has(readBack.sourceEntity.targetId)) ||
      (permission && governedTypes.has(permission.resource.targetId))
    )
      return refuse(
        '$.operations',
        op.operationId,
        'A capability writer of a progress record requires a posting seat with the progress block.',
      );
  }
  return { status: 'bound', operations };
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
