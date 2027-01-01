/**
 * Rebuild an ending on the same parent before relying on it. The release
 * digest alone cannot tell whether the right change ended. Two changes can
 * have the same effect today and different effects after the next upgrade.
 */
import { canonicalize } from '../../canonical-model/src/index.js';
import {
  fileImportDeclarations,
  importIdOf,
} from '../../canonical-model/src/file-import.js';
import { slug } from './apply/shared.js';
import { withoutEngineButtons } from './engine-button-draft.js';
import { parseCustomizationPatch } from './patch.js';
import { recordedChange, withoutWritten } from './recorded-change.js';
import { authoredFromStored } from './stored-set-replay.js';
import type { UpgradeAnswer } from './upgrade-answers.js';
import type { CustomizationPatch, SingleCustomizationPatch } from './patch.js';
import { standingMembers, whatStands, type LiveChange } from './what-stands.js';

/** Only the request is input. Recompute the description, companion changes,
 * what is left behind and every edit, including a packed difference. */
export async function reproducesLiveChange(
  stored: LiveChange,
  parent: NonNullable<Parameters<typeof recordedChange>[1]>,
  replay: (sent: LiveChange) => Promise<LiveChange | null>,
): Promise<boolean> {
  const { kind, of, member, old } = stored;
  const request: LiveChange = {
    kind,
    of,
    ...(member !== undefined && { member }),
    ...(old !== undefined && { old }),
  };
  if (stored.instead) {
    const parsed = parseCustomizationPatch(stored.instead);
    if (parsed.status !== 'parsed') return false;
    const authored = authoredFromStored(parsed.patch);
    if (
      !authored ||
      authored.kind === 'changeSet' ||
      authored.kind === 'declareLiveChange'
    )
      return false;
    request.instead = recordedChange(
      withoutEngineButtons(withoutWritten(authored)),
      parent,
    ) as unknown as Record<string, unknown>;
  }
  const made = await replay(request);
  return made !== null && canonicalize(made) === canonicalize(stored);
}

type Form = SingleCustomizationPatch;
type Design = NonNullable<Parameters<typeof recordedChange>[1]>;
type Row = Record<string, unknown>;

/** Some edits replace an earlier choice without deleting it. Ending a later
 * edit can expose the earlier choice at its original position. Compare the
 * last applicable form on each subject as well as the positions that changed.
 * Use the authored identities. Labels can be edited and are not row keys. */
function currentChoices(groups: readonly (readonly (Form | null)[])[]) {
  const latest = new Map<string, Form>();
  for (const members of groups)
    for (const form of members) {
      if (!form) continue;
      const keep = (...identity: unknown[]) =>
        latest.set(JSON.stringify([form.kind, ...identity]), form);
      switch (form.kind) {
        case 'saveStaffRole':
          keep(form.role.roleKey);
          break;
        case 'declareRoleReads':
          keep(form.roleKey, form.entity);
          break;
        case 'requireApproval':
          keep(form.entity, form.action && slug(form.action), form.changes);
          break;
        case 'declareMatching':
          keep(form.account);
          break;
        case 'declareStartingValue':
          keep(form.entity, form.fieldId);
          break;
        case 'declareRecordCodes':
          keep(form.entity);
          break;
        case 'declareRowRule':
          if (form.rule) keep(form.rule);
          break;
        case 'addReportRevision':
          keep(form.reportId);
          break;
        case 'addMeasureRevision':
          keep(form.measureId);
          break;
        case 'addDocumentTemplateRevision':
        case 'retireDocumentTemplate':
          latest.set(JSON.stringify(['template', form.templateId]), form);
          break;
      }
    }
  return latest;
}

/** An ending can turn off a whole set, put a replacement at an earlier
 * place, or bring back what a previous ending had left behind. Compare the
 * actual members at each place, including the concrete finishing changes.
 * A second copy at another place does not cancel a change at this one. */
export function endingMembers(
  chain: readonly CustomizationPatch[],
  ids: readonly string[],
  answers: readonly UpgradeAnswer[],
  ending: LiveChange,
) {
  const places = (
    rows: readonly CustomizationPatch[],
    keys: readonly (string | undefined)[],
  ) => {
    const positions = standingMembers(rows, keys, answers);
    for (const [index, entry] of whatStands(rows, keys, answers).endings)
      positions[index] = entry.stands ? [...entry.leaves] : [];
    return positions;
  };
  const before = places(chain, ids);
  const after = places([...chain, ending], [...ids, undefined]);
  const examined: Form[] = [];
  const applied: Form[] = [];
  for (const [index, group] of after.entries()) {
    const old = before[index] ?? [];
    for (let j = 0; j < Math.max(old.length, group.length); j++) {
      const was = old[j] ?? null;
      const current = group[j] ?? null;
      if (canonicalize(was) === canonicalize(current)) continue;
      if (was) examined.push(was);
      if (current) {
        examined.push(current);
        applied.push(current);
      }
    }
  }
  const current = currentChoices(before);
  for (const [identity, form] of currentChoices(after)) {
    if (
      applied.includes(form) ||
      canonicalize(current.get(identity) ?? null) === canonicalize(form)
    )
      continue;
    examined.push(form);
    applied.push(form);
  }
  return { examined, applied };
}

/** A later revision can hide the prior one without removing its place in
 * the chain. Only the compiled designs tell which workflow, calculation or
 * button is actually coming back. Check the candidate's own content. */
export function returningRevisions(
  parent: Design,
  candidate: Design,
): Form[] | null {
  const rows = (one: Row, key: string) => (one[key] ?? []) as Row[];
  const revisions = (definition: Design) => {
    const design = definition as unknown as Row;
    const all = new Map<string, Row>();
    for (const workflow of rows(design, 'workflows'))
      all.set('workflow:' + String(workflow.workflowId), {
        kind: 'saveWorkflow',
        workflow,
      });
    for (const block of rows(design, 'logicBlocks'))
      all.set('block:' + String(block.logicBlockId), {
        kind: 'saveLogicBlock',
        block,
      });
    for (const surface of rows(design, 'surfaces').filter(
      (one) => one.lifecycle !== 'retired',
    ))
      for (const one of rows(surface, 'popupActions'))
        if (one.status !== 'retired')
          all.set(JSON.stringify([surface.surfaceId, one.actionId]), {
            ...one,
            kind: 'addPopupActionRevision',
            surface: surface.surfaceId,
          });
    return all;
  };
  const prior = revisions(parent);
  const changes: Form[] = [];
  for (const [key, form] of revisions(candidate)) {
    if (canonicalize(prior.get(key) ?? null) === canonicalize(form)) continue;
    const parsed = parseCustomizationPatch(form);
    if (
      parsed.status !== 'parsed' ||
      parsed.patch.kind === 'changeSet' ||
      parsed.patch.kind !== form.kind
    )
      return null;
    changes.push(parsed.patch);
  }
  // Ending a simple removal can restore an entire import, including a
  // per-record step. Ask the ordinary draft check to inspect the actual
  // pages on this type. Only the entity and take flag select that check.
  const pages = new Map(
    fileImportDeclarations(parent).map((one) => [importIdOf(one), one]),
  );
  for (const page of fileImportDeclarations(candidate)) {
    if (
      canonicalize(pages.get(importIdOf(page)) ?? null) === canonicalize(page)
    )
      continue;
    changes.push({
      kind: 'declareFileImport',
      entity: page.entityId,
      take: true,
      ...(page.step && { step: page.step.operationId }),
    });
  }
  return changes;
}
