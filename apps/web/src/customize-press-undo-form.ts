/** START-UNDO-1: the forms "Undo what a press made", one for each press. */
import {
  pressUndoName,
  type PressUndoTarget,
} from '../../../packages/customization/src/press-undo-draft.js';
import { escapeHtml } from './html.js';

export const pressUndoForms = (targets: readonly PressUndoTarget[]): string =>
  targets
    .map(
      (t) =>
        `<form method="post"><fieldset class="panel"><legend>Undo what “${escapeHtml(t.pressLabel)}” on ${escapeHtml(t.entityLabel)} made</legend><p>${escapeHtml(t.says)}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><input type="hidden" name="undoPress" value="${escapeHtml(t.press)}"><label>Button name <input name="label" maxlength="60" required value="${escapeHtml(pressUndoName)}"></label>${
          t.backs.length > 1
            ? `<label>The ${escapeHtml(t.entityLabel)} goes back by <select name="undoBack" required><option value="">Choose...</option>${t.backs.map((one) => `<option value="${escapeHtml(one.id)}">${escapeHtml(one.label)}</option>`).join('')}</select></label>`
            : ''
        }<button>Review button</button></fieldset></form>`,
    )
    .join('');
