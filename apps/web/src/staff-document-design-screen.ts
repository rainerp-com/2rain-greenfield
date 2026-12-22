import type { DocumentTemplateTarget } from '../../../packages/customization/src/targets.js';
import type { DocumentDesignPreview } from '../../../packages/runtime/src/document-gateway.js';
import type { DesignOutcome } from './staff-document-design-result.js';
import { documentTemplateForm, renderPage } from './customize-screen.js';
import { escapeHtml } from './html.js';

/**
 * OWNER-PRINT-1: the document design page of the signed-in Customize
 * (`/?customize=document-design`), opened from a record. It carries the
 * form's plain choices from step to step; the provider rebuilds the change
 * from them every time.
 */

/** Everything the form may send; any other name is refused. */
const CHOICES =
  /^(?:label|documentKind|identity|heading|body|closing|currencyField|tableLabel|lineCurrency|locale|timeZone|currency|dateStyle|pageSize|numberGrouping|pageNumbers|previousRevisionId|field_\d{1,2}|column_\d{1,2}|total_\d{1,2})$/u;
const CONTROLS = ['designStep', 'designSave', 'designReview'];

export type DesignSubmission =
  | {
      readonly choices: Readonly<Record<string, string>>;
      readonly step: 'preview' | 'edit';
    }
  | {
      readonly choices: Readonly<Record<string, string>>;
      readonly step: 'save' | 'review';
      readonly token: string;
    };

/** The posted form, or null when it is not one this page made. */
export function designSubmission(
  form: Readonly<Record<string, string>>,
): DesignSubmission | null {
  const names = Object.keys(form);
  if (names.some((name) => !CHOICES.test(name) && !CONTROLS.includes(name)))
    return null;
  const choices = Object.fromEntries(
    Object.entries(form)
      .filter(([name, value]) => CHOICES.test(name) && value !== '')
      // A text area posts CRLF; the document and its hidden copy use LF.
      .map(([name, value]) => [name, value.replaceAll('\r\n', '\n')]),
  );
  const { designStep: step, designSave: save, designReview: review } = form;
  if (names.filter((name) => CONTROLS.includes(name)).length !== 1) return null;
  if (save !== undefined) return { choices, step: 'save', token: save };
  if (review !== undefined) return { choices, step: 'review', token: review };
  return step === 'preview' || step === 'edit' ? { choices, step } : null;
}

export interface DesignPage {
  readonly target: DocumentTemplateTarget;
  readonly back: string;
  /** This page's own address, without a revision. */
  readonly href: string;
  readonly revisionId: string | null;
  readonly choices?: Readonly<Record<string, string>>;
  readonly refusal?: string;
  readonly shown?: DocumentDesignPreview | { readonly unavailable: string };
  /** Offered on the preview: save this design. */
  readonly save?: string;
  readonly outcome?: DesignOutcome;
}

/** The document in plain text blocks; every value is escaped here. */
function documentPreview(shown: DocumentDesignPreview) {
  const h = escapeHtml;
  const lines = (value: string) => h(value).replaceAll('\n', '<br>');
  return `<section class="panel" data-document-design-preview aria-label="Document preview"><h2>${h(shown.name)}</h2>${shown.blocks
    .map((block) =>
      block.kind === 'heading'
        ? `<h3>${h(block.text)}</h3>`
        : block.kind === 'text'
          ? `<p>${lines(block.text)}</p>`
          : `<div class="data-table-wrap"><table><caption>${h(block.title)}</caption><thead><tr>${block.columns.map((column) => `<th scope="col">${h(column)}</th>`).join('')}</tr></thead><tbody>${block.rows.map((row) => `<tr>${row.map((cell) => `<td>${lines(cell)}</td>`).join('')}</tr>`).join('')}</tbody>${block.totals ? `<tfoot><tr>${block.totals.map((cell) => `<td><strong>${h(cell)}</strong></td>`).join('')}</tr></tfoot>` : ''}</table></div>`,
    )
    .join('')}</section>`;
}

/** A record type the form cannot print yet, said plainly. */
export function renderNoDocumentDesign(back: string, stylesheetHref: string) {
  const title = 'Document design';
  return renderPage(
    stylesheetHref,
    title,
    `<header class="surface-heading customize-heading"><a class="secondary-action" href="${escapeHtml(back)}">Back to record</a><div><h1>${title}</h1></div></header><p class="panel" role="status">This record type cannot be printed from a design yet.</p>`,
  );
}

export function renderDocumentDesign(page: DesignPage, stylesheetHref: string) {
  const h = escapeHtml;
  const title = 'Document design for ' + page.target.label;
  const heading = `<header class="surface-heading customize-heading"><a class="secondary-action" href="${h(page.back)}">Back to record</a><div><h1>${h(title)}</h1></div></header>`;
  const { choices = {}, outcome } = page;
  const kept = Object.entries(choices)
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${h(name)}" value="${h(value)}">`,
    )
    .join('');
  const step = (name: string, value: string, label: string, primary = true) =>
    `<form method="post">${kept}<input type="hidden" name="${name}" value="${h(value)}"><button class="${primary ? 'primary' : 'secondary'}-action" type="submit">${label}</button></form>`;
  const status = (text: string, name: string) =>
    `<p class="panel" role="status" data-document-design="${name}">${h(text)}</p>`;
  const alert = (text: string) =>
    `<section class="panel" role="alert" data-document-design="refused"><p>${h(text)}</p></section>`;
  const statusCode =
    page.refusal || outcome?.status === 'refused'
      ? 422
      : outcome?.status === 'notSent'
        ? 409
        : 200;

  let body: string;
  if (outcome?.status === 'submitted')
    body = status(
      'Sent for review. It prints nothing until it is approved on Decisions; Customize lists the request.',
      'submitted',
    );
  else if (outcome && 'reviewToken' in outcome)
    body =
      status('Draft saved for review.', 'saved') +
      step('designReview', outcome.reviewToken, 'Send for review');
  else if (outcome && 'withheld' in outcome)
    body = status('Draft saved. ' + outcome.withheld, 'saved');
  else if (page.save && page.shown) {
    body =
      (outcome && 'message' in outcome ? alert(outcome.message) : '') +
      ('unavailable' in page.shown
        ? alert(
            'This record cannot be shown as this document: ' +
              page.shown.unavailable,
          )
        : `<p class="panel">This is what this record would print. The issued copy also carries its number.</p>${documentPreview(page.shown)}`) +
      step('designSave', page.save, 'Save draft') +
      step('designStep', 'edit', 'Change the design', false);
  } else {
    // A refused Send for review lands here with its reason and the choices.
    const message =
      page.refusal ??
      (outcome && 'message' in outcome ? outcome.message : undefined);
    body =
      (message ? alert(message) : '') +
      documentTemplateForm(page.target, page.revisionId, {
        href: page.href,
        ...(page.choices && { choices: page.choices }),
      });
  }
  return renderPage(stylesheetHref, title, heading + body, '', statusCode);
}
