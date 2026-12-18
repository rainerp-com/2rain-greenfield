import { canonicalizeAndHash } from '@north-star/canonical-model';
import {
  changeKindFormInput,
  changeKindOffers,
  type AnyChangeKindDescriptor,
  type CustomizationTargets,
} from '@north-star/customization';
import { escapeHtml as h } from './html.js';

/**
 * CHANGE-KIND-SCAFFOLD-1: the declarative Customize form of a change kind
 * whose descriptor lists `builder.fields`. It is opened on one listed offer
 * (`/?customize&changeKind=<kind>&offer=<n>`), carries the offer's content
 * hash so a changed release is refused, and submits the same drafter input
 * the AI drafter would emit (changeKindFormInput).
 */
export function renderChangeKindForm(
  descriptor: AnyChangeKindDescriptor,
  targets: CustomizationTargets,
  offerIndex: number,
): string {
  const offers = changeKindOffers(descriptor, targets);
  const offer = offers[offerIndex];
  const fields = descriptor.builder.fields ?? [];
  if (offer === undefined || fields.length === 0)
    return '<p>This change is not available here.</p>';
  const name =
    descriptor.builder.offerLabel?.(offer) ?? `Choice ${offerIndex + 1}`;
  const hidden = (key: string, value: string) =>
    `<input type="hidden" name="${h(key)}" value="${h(value)}">`;
  const controls = fields
    .map((field) => {
      const options = field.options?.(offer) ?? [];
      if (field.control === 'checkboxes')
        return `<fieldset><legend>${h(field.label)}</legend>${options
          .map(
            (o) =>
              `<label><input type="checkbox" name="${h(`${field.name}:${o.value}`)}" value="yes"> ${h(o.label)}</label>`,
          )
          .join('')}</fieldset>`;
      if (field.control === 'select')
        return `<label>${h(field.label)} <select name="${h(field.name)}"${field.required ? ' required' : ''}><option value="">Choose…</option>${options
          .map((o) => `<option value="${h(o.value)}">${h(o.label)}</option>`)
          .join('')}</select></label>`;
      return `<label>${h(field.label)} <input name="${h(field.name)}"${field.required ? ' required' : ''}${field.maxLength ? ` maxlength="${field.maxLength}"` : ''}></label>`;
    })
    .join('');
  return `<form method="post" class="panel" aria-label="${h(name)}">${hidden('action', 'draft')}${hidden('kind', descriptor.kind)}${hidden('offer', String(offerIndex))}${hidden('source', canonicalizeAndHash(offer).contentHash)}<p>${h(name)}</p>${controls}<button class="primary-action">Draft change</button></form>`;
}

/** The drafter input a submitted declarative form stands for. */
export function changeKindSubmission(
  descriptor: AnyChangeKindDescriptor,
  targets: CustomizationTargets,
  form: Readonly<Record<string, string>>,
): Record<string, unknown> {
  const offer = changeKindOffers(descriptor, targets)[Number(form.offer)];
  if (
    offer === undefined ||
    canonicalizeAndHash(offer).contentHash !== form.source
  )
    throw new Error('The record type changed. Reopen the form.');
  return changeKindFormInput(descriptor, offer, form);
}
