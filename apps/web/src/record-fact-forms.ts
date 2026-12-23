/**
 * FACTS-1: the forms for what an action waits for beyond the record itself:
 * the records that link to it, and a count of its lines.
 */
import type { GuardMoveTarget } from '../../../packages/customization/src/guard-move.js';
import type { RecordFactRequirement } from '../../../packages/customization/src/record-fact-draft.js';
import { escapeHtml } from './html.js';

/** What was chosen on one of the forms, or null when it is not on offer. */
export function recordFactSubmission(
  target: GuardMoveTarget,
  form: Readonly<Record<string, unknown>>,
): RecordFactRequirement | null {
  if (form.requires === 'countedInFull') {
    const count = target.counts?.find((one) => one.measureId === form.count);
    return count ? { kind: 'countedInFull', count: count.measureId } : null;
  }
  const from =
    form.requires === 'linkedHereIn'
      ? target.linkedHere?.find((one) => one.relationId === form.linkedHere)
      : undefined;
  const states = (from?.states ?? []).filter(
    (state) => form[`stage:${state.id}`] !== undefined,
  );
  return from && states.length
    ? {
        kind: 'linkedHereIn',
        link: from.relationId,
        states: states.map((state) => state.label),
        ...(form.whenNone === 'allow' ? { whenNone: 'allow' as const } : {}),
      }
    : null;
}

export function recordFactForms(
  target: GuardMoveTarget,
  otherwise: string,
): string[] {
  const form = (
    legend: string,
    about: string,
    requires: RecordFactRequirement['kind'],
    body: string,
  ) =>
    `<form method="post"><fieldset class="panel"><legend>Rule on an action: ${escapeHtml(legend)}</legend><p>${escapeHtml(about)} Every action into the same stage is looked at too.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="guardMove"><input type="hidden" name="entityId" value="${escapeHtml(target.entityId)}"><input type="hidden" name="requires" value="${requires}"><label>Action <select name="operationId">${target.moves.map((m) => `<option value="${escapeHtml(m.operationId)}">${escapeHtml(m.label)} (to ${escapeHtml(m.to)})</option>`).join('')}</select></label>${body}${otherwise}<button>Add rule on an action</button></fieldset></form>`;
  return [
    ...(target.linkedHere ?? []).map((from) =>
      form(
        `${target.label} waits for every ${from.label} record`,
        `Before an action on ${target.label}, every ${from.label} record that links to it is looked at. The ones in another stage are named only to a person who may read them.`,
        'linkedHereIn',
        `<input type="hidden" name="linkedHere" value="${escapeHtml(from.relationId)}"><p>Every ${escapeHtml(from.label)} record must be:</p>${from.states.map((state) => `<label><input type="checkbox" name="${escapeHtml(`stage:${state.id}`)}"> ${escapeHtml(state.label)}</label>`).join(' ')}<label><input type="checkbox" name="whenNone" value="allow"> A ${escapeHtml(target.label)} without any ${escapeHtml(from.label)} record may still go ahead</label>`,
      ),
    ),
    ...(target.counts ?? []).map((count) =>
      form(
        `${target.label} waits until its ${count.linesLabel} are counted in full`,
        `Before an action on ${target.label}, what is left on each line is looked at, as counted by ${count.countedBy}. What is left is named only to a person who may read all that decides it; for anybody else it counts as not finished.`,
        'countedInFull',
        `<input type="hidden" name="count" value="${escapeHtml(count.measureId)}">`,
      ),
    ),
  ];
}
