/** LINES-MOVE-1: the forms "Move chosen lines", one for each line table. */
import {
  lineMoveName,
  type LineMoveTarget,
} from '../../../packages/customization/src/line-move-draft.js';
import { escapeHtml } from './html.js';

const boxes = (
  prefix: string,
  all: readonly { readonly id: string; readonly label: string }[],
): string =>
  all
    .map(
      (one) =>
        `<label><input type="checkbox" name="${escapeHtml(`${prefix}:${one.id}`)}" value="1"> ${escapeHtml(one.label)}</label>`,
    )
    .join('');

export const lineMoveForms = (targets: readonly LineMoveTarget[]): string =>
  targets
    .map(
      (t) =>
        `<form method="post"><fieldset class="panel"><legend>Move chosen ${escapeHtml(t.linesLabel)} of ${escapeHtml(t.entityLabel)}</legend><p>A person ticks lines and moves them to another open ${escapeHtml(t.entityLabel)}, or into a new one.${t.along.map((l) => ` Its ${escapeHtml(l.label)}, by “${escapeHtml(l.byLabel)}”, go along.`).join('')}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><input type="hidden" name="moveLines" value="${escapeHtml(t.lines)}"><label>Button name <input name="label" maxlength="60" required value="${escapeHtml(lineMoveName)}"></label>${
          t.stages.length
            ? `<fieldset><legend>Both have to be in one of these stages</legend>${boxes('moveIn', t.stages)}</fieldset>`
            : ''
        }${
          t.choices.length
            ? `<fieldset><legend>Both have the same${t.always.length ? ` (${escapeHtml(t.always.join(', '))} always)` : ''}</legend>${boxes('moveSame', t.choices)}</fieldset><fieldset><legend>A new one also copies</legend>${boxes('moveCopy', t.choices)}</fieldset>`
            : ''
        }<button>Review button</button></fieldset></form>`,
    )
    .join('');

/** What was ticked, as the draft takes it. */
export function lineMoveSubmission(
  submission: Readonly<Record<string, unknown>>,
) {
  const ticked = (prefix: string) =>
    Object.keys(submission)
      .filter((key) => key.startsWith(`${prefix}:`))
      .map((key) => key.slice(prefix.length + 1));
  const [whenStates, same, copy] = ['moveIn', 'moveSame', 'moveCopy'].map(
    ticked,
  );
  return {
    lines: String(submission.moveLines),
    ...(whenStates!.length && { whenStates }),
    ...(same!.length && { same }),
    ...(copy!.length && { copy }),
  };
}
