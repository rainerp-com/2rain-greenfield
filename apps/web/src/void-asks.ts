/**
 * MONEY-ASKS-1: what a person is asked and shown before a document is voided,
 * what its page says afterwards, and what a record says of work that a void
 * left as not to be billed.
 */
import {
  BILL_AGAIN_LABEL,
  isLetGo,
  VOID_AGAIN_LABEL,
  VOID_REASON_MAXIMUM,
  type LetGo,
  type VoidAgain,
  type VoidSaid,
} from '../../../packages/canonical-model/src/open-item-void.js';
import type {
  OpenItemVoids,
  VoidDue,
} from '../../../packages/postgres-provider/src/open-item-voids.js';
import { escapeHtml } from './html.js';

export type ItemVoidsGateway = OpenItemVoids;

/** The posted fields of the question. */
export const VOID_REASON_FIELD = 'voidReason';
export const VOID_AGAIN_FIELD = 'voidAgain';

const amountText = (amount: string) => {
  const [whole, fraction] = amount.split('.');
  return `${whole!.replace(/\B(?=(\d{3})+$)/gu, ',')}${fraction ? `.${fraction}` : ''}`;
};
const totalOf = (due: Extract<VoidDue, { status: 'ready' }>) => {
  const scale = Math.max(
    0,
    ...due.lines.map((line) => line.amount.split('.')[1]?.length ?? 0),
  );
  const units = due.lines.reduce((sum, { amount }) => {
    const negative = amount.startsWith('-');
    const [whole, fraction = ''] = amount.replace('-', '').split('.');
    const one = BigInt(whole! + fraction.padEnd(scale, '0'));
    return negative ? sum - one : sum + one;
  }, 0n);
  const digits = String(units < 0n ? -units : units).padStart(scale + 1, '0');
  return `${units < 0n ? '-' : ''}${digits.slice(0, digits.length - scale)}${scale ? `.${digits.slice(-scale)}` : ''}`;
};

/** Each line that the void would make due again, and the lines it would not. */
export function voidDueHtml(due: VoidDue): string {
  if (due.status === 'none') return '';
  if (due.status === 'notShown')
    return '<p data-void-due="not-shown">Work on this document may become due to be billed again. Its lines cannot be shown to you: you may not read all of them, or they could not be read just now.</p>';
  return (
    `<section data-void-due="ready"><h2>What would be due to be billed again</h2><table><thead><tr><th scope="col">Line</th><th scope="col">Amount before tax</th></tr></thead><tbody>${due.lines
      .map(
        (line, k) =>
          `<tr><td>${escapeHtml(line.words ?? `Line ${String(k + 1)}`)}</td><td>${escapeHtml(`${due.currency} ${amountText(line.amount)}`)}</td></tr>`,
      )
      .join(
        '',
      )}</tbody><tfoot><tr><th scope="row">Together</th><td>${escapeHtml(`${due.currency} ${amountText(totalOf(due))}`)}</td></tr></tfoot></table>` +
    (due.byHand
      ? `<p>${due.byHand === 1 ? 'One line was' : `${String(due.byHand)} lines were`} typed by hand and ${due.byHand === 1 ? 'does' : 'do'} not come back by itself. Type it on a new document if it is still owed.</p>`
      : '') +
    '</section>'
  );
}

/** The question: why, and whether the work is billed again. */
export function voidQuestionHtml(input: {
  readonly due: VoidDue;
  readonly reason: string;
  readonly again: VoidAgain | null;
  readonly problem: string | null;
}): string {
  const choice = (again: VoidAgain, words: string) =>
    `<p><label><input type="radio" name="${VOID_AGAIN_FIELD}" value="${again}"${input.again === again ? ' checked' : ''} required> ${VOID_AGAIN_LABEL[again]}</label><br><small>${words}</small></p>`;
  return (
    (input.problem ? `<p role="alert">${escapeHtml(input.problem)}</p>` : '') +
    voidDueHtml(input.due) +
    `<div class="form-fields"><label><span>Why is it voided?</span><input name="${VOID_REASON_FIELD}" maxlength="${String(VOID_REASON_MAXIMUM)}" autocomplete="off" value="${escapeHtml(input.reason)}" required></label></div>` +
    (input.due.status === 'none'
      ? ''
      : `<fieldset><legend>What happens to the work on it?</legend>${choice('bill', 'Its lines are due again: the next press of the billing button bills them.')}${choice('notBilled', 'Its lines stay marked as not to be billed, with your name and this reason. That can be taken back on this document’s page.')}</fieldset>`)
  );
}

/** What was answered, as the person reads it before the yes. */
export function voidAnswerWords(
  due: VoidDue,
  reason: string,
  again: VoidAgain,
): string {
  const what =
    due.status === 'none'
      ? ''
      : due.status === 'notShown'
        ? again === 'bill'
          ? ' Work on it becomes due to be billed again.'
          : ' The work on it is not billed again.'
        : again === 'bill'
          ? ` ${due.currency} ${amountText(totalOf(due))} becomes due to be billed again.`
          : ` ${due.currency} ${amountText(totalOf(due))} is not billed again. That can be taken back on this document’s page.`;
  return `This document is voided and nothing is owed on it. Reason: ${reason}.${what}`;
}

const byWhom = (name: string | null) => name || 'a person without a staff name';
export const voidSaidWords = (said: VoidSaid) =>
  `Voided by ${byWhom(said.by)} on ${said.on}: ${said.reason}`;

/** On the page of the voided document itself. */
export function voidSaidPanel(input: {
  readonly said: VoidSaid | undefined;
  readonly mayBillAgain: boolean;
  readonly path: string;
  readonly revision: number;
}): string {
  const { said } = input;
  if (!said) return '';
  const undone = said.undone
    ? `<p>${escapeHtml(`Billed again since ${said.undone.on}, by ${byWhom(said.undone.by)}: ${said.undone.reason}`)}</p>`
    : '';
  const mark = isLetGo(said)
    ? '<p data-void-let-go><strong>Its lines are marked as not to be billed again.</strong></p>' +
      (input.mayBillAgain
        ? `<details><summary>${BILL_AGAIN_LABEL}</summary><form method="post" action="${escapeHtml(input.path)}"><input type="hidden" name="voidAction" value="review"><input type="hidden" name="expectedRevision" value="${String(input.revision)}"><div class="form-fields"><label><span>Why is it billed after all?</span><input name="${VOID_REASON_FIELD}" maxlength="${String(VOID_REASON_MAXIMUM)}" autocomplete="off" required></label></div><button type="submit">Review ${BILL_AGAIN_LABEL.toLowerCase()}</button></form></details>`
        : '<p>Only somebody who may void this document can take that back.</p>')
    : '';
  return `<section class="panel" aria-label="Void" data-void-said="${said.again}"><h2>Void</h2><p>${escapeHtml(voidSaidWords(said))}</p>${undone}${mark}</section>`;
}

/** On the page of the record whose work it was. */
export function letGoPanel(
  /** Null: there is some that this person may not read; undefined: not read. */
  found: readonly LetGo[] | null | undefined,
  hrefOf: (one: LetGo) => string | null,
): string {
  const section = (body: string) =>
    `<section class="panel" aria-label="Not to be billed" data-let-go><h2>Not to be billed</h2>${body}</section>`;
  if (found === undefined)
    return section(
      '<p>Whether work of this record was left as not to be billed cannot be shown now. Try again.</p>',
    );
  if (found === null)
    return section(
      '<p>Some work of this record is on a voided invoice you may not read, so whether it is billed again cannot be shown to you.</p>',
    );
  if (!found.length) return '';
  return section(
    `<ul>${found
      .map((one) => {
        const href = hrefOf(one);
        const number = escapeHtml(one.number || 'the voided invoice');
        return `<li><strong>${escapeHtml(`${one.currency} ${amountText(one.amount)}`)}</strong> on ${href ? `<a href="${escapeHtml(href)}">${number}</a>` : number}. ${escapeHtml(voidSaidWords(one.said))}</li>`;
      })
      .join(
        '',
      )}</ul><p>No button bills it. To bill it after all, open that invoice and choose “${BILL_AGAIN_LABEL}”.</p>`,
  );
}
