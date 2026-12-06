import { escapeHtml } from './html.js';
import {
  draftCustomerUploadLink,
  type CustomerUploadTarget,
} from '../../../packages/customization/src/customer-link.js';

// X14 slice 2 · Customize: ask a named contact for files. One form per files
// field with customer categories; each checked category is one slot.
export function customerUploadForm(target: CustomerUploadTarget): string {
  const h = escapeHtml;
  return `<form method="post"><fieldset class="panel"><legend>Request files from a contact</legend>
  <p>${h(target.label)} · ${h(target.fieldLabel)}</p>
  <input type="hidden" name="kind" value="declareCustomerLink"><input type="hidden" name="action" value="draft">
  <input type="hidden" name="fieldId" value="${h(target.fieldId)}">
  ${target.categories
    .slice(0, 4)
    .map(
      (c, index) =>
        `<label><input type="checkbox" name="slot${String(index)}" value="${h(c.id)}" checked> ${h(c.label)}</label>`,
    )
    .join('')}
  <label>Action label <input name="label" maxlength="80" required></label>
  <label>Named recipient <select name="contactRelationId">${target.recipients
    .map(
      (r) =>
        `<option value="${h(r.relationId)}">${h(r.label + ' · ' + r.relationId)}</option>`,
    )
    .join('')}</select></label>
  <label>Expires after (hours) <input name="maximumLifetimeHours" type="number" min="1" max="24" value="8" required></label>
  <button>Review file request</button></fieldset></form>`;
}

export function customerUploadSubmission(
  targets: readonly CustomerUploadTarget[],
  form: Readonly<Record<string, string>>,
) {
  return draftCustomerUploadLink(targets, {
    kind: 'declareCustomerLink',
    label: form.label ?? '',
    fieldId: form.fieldId ?? '',
    categoryIds: [0, 1, 2, 3].flatMap((index) => {
      const value = form['slot' + String(index)];
      return value ? [value] : [];
    }),
    contactRelationId: form.contactRelationId ?? '',
    maximumLifetimeHours: Number(form.maximumLifetimeHours),
  });
}
