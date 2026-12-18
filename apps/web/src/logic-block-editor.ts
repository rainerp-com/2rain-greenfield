import type { LogicBlockForm } from '../../../packages/customization/src/logic-block-draft.js';
import { canonicalize } from '../../../packages/canonical-model/src/canonicalize.js';
import { escapeHtml } from './html.js';

/**
 * SANDBOXED-LOGIC-1: the Customize form for a calculation. The owner (or the
 * assistant's proposal, opened here) edits the description, inputs, outputs,
 * code and examples; "Run examples" checks them in the sandbox without
 * recording anything; "Draft calculation" records the change for a different
 * person to review and approve.
 */
export interface LogicBlockExampleView {
  readonly label: string;
  readonly passed: boolean;
  readonly expected: Readonly<Record<string, unknown>>;
  readonly actual:
    | { readonly values: Readonly<Record<string, unknown>> }
    | { readonly message: string };
}

export type LogicBlockCheckView =
  | {
      readonly status: 'passed' | 'failed';
      readonly examples: readonly LogicBlockExampleView[];
    }
  | { readonly status: 'refused'; readonly message: string };

const EMPTY: LogicBlockForm = {
  id: '',
  label: '',
  description: '',
  inputs: '',
  outputs: '',
  body: '',
  examples: '',
};

function results(check: LogicBlockCheckView): string {
  if (check.status === 'refused')
    return `<section class="panel" aria-label="Example results" data-logic-check="refused"><p role="alert">${escapeHtml(check.message)}</p></section>`;
  const rows = check.examples
    .map(
      (example) =>
        `<tr data-example-passed="${String(example.passed)}"><td>${escapeHtml(example.label)}</td><td>${example.passed ? 'Passed' : 'Failed'}</td><td><code>${escapeHtml(canonicalize(example.expected))}</code></td><td>${
          'values' in example.actual
            ? `<code>${escapeHtml(canonicalize(example.actual.values))}</code>`
            : escapeHtml(example.actual.message)
        }</td></tr>`,
    )
    .join('');
  return `<section class="panel" aria-label="Example results" data-logic-check="${check.status}"><p role="status">${check.status === 'passed' ? 'Every example passed.' : 'An example failed. Fix the code or the example and run them again; a failing example cannot be drafted or approved.'}</p><table><thead><tr><th>Example</th><th>Result</th><th>Expected</th><th>Returned</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

export function logicBlockEditor(
  form: Partial<LogicBlockForm> = {},
  check?: LogicBlockCheckView,
  problem?: string,
): string {
  const value = { ...EMPTY, ...form };
  const field = (name: keyof LogicBlockForm) => escapeHtml(value[name]);
  return `<h1>Add a calculation</h1><p>A calculation the settings do not cover, written as a small piece of code with examples. It only reads the inputs you list and only returns the outputs you list; it cannot save, post or approve anything. Money is a whole number of the smallest unit (cents).</p>${
    problem
      ? `<p role="alert" data-logic-problem>${escapeHtml(problem)}</p>`
      : ''
  }${check ? results(check) : ''}<form class="panel" method="post" data-customize-form="logicBlock"><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="saveLogicBlock"><label>Name <input name="label" required maxlength="80" value="${field('label')}" placeholder="Rental charge"></label><label>Short ID <input name="id" required pattern="[a-z][a-z0-9-]{0,63}" value="${field('id')}" placeholder="rental-charge"></label><label>What it calculates <textarea name="description" required rows="3">${field('description')}</textarea></label><label>Inputs (one per line: key | integer, text, boolean, date or rows | Label; a list's columns indented under it) <textarea name="inputs" required rows="6">${field('inputs')}</textarea></label><label>Outputs (same form) <textarea name="outputs" required rows="4">${field('outputs')}</textarea></label><label>Code (the inside of compute(input), returning the outputs) <textarea name="body" required rows="12" spellcheck="false">${field('body')}</textarea></label><label>Examples (one per line: Label | {inputs} | {expected outputs}) <textarea name="examples" required rows="6" spellcheck="false">${field('examples')}</textarea></label><p><button name="intent" value="check">Run examples</button> <button class="primary-action" name="intent" value="draft">Draft calculation</button></p></form>`;
}
