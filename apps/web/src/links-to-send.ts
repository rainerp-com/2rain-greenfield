import type { EndedCustomerLink } from '../../../packages/runtime/src/document-gateway.js';
import { escapeHtml } from './html.js';

/**
 * LINK-DAYS-1, "Links to send again": beside the list of a record type whose
 * customers may answer for days, every link a published change ended before the
 * customer answered. Nothing is sent by itself: each button opens the staff
 * page for that one link, filled in, where the sender confirms it.
 */
export const LINKS_TO_SEND = 'linksEnded';
export const LINKS_TO_SEND_TITLE = 'Links to send again';

export function renderLinksToSend(
  links: readonly EndedCustomerLink[],
  at: {
    readonly record: (recordId: string) => string;
    readonly send: (link: EndedCustomerLink & { versionId: string }) => string;
    readonly list: { readonly href: string; readonly label: string };
  },
): string {
  const row = (link: EndedCustomerLink) =>
    `<li><a href="${escapeHtml(at.record(link.recordId))}">${escapeHtml(link.record)}</a> · ${escapeHtml(link.recipient)} · ${escapeHtml(link.label)} ${
      link.versionId
        ? `<a class="secondary-action" href="${escapeHtml(at.send({ ...link, versionId: link.versionId }))}">Send a new link</a>`
        : 'It has changed since. Open it, make the document again, then send that.'
    }</li>`;
  return `<section class="panel"><h1>${LINKS_TO_SEND_TITLE}</h1>${
    links.length
      ? `<p>A change that went live ended these links before the customer answered. The customer gets nothing until you hand over the new link.</p><ul>${links.map(row).join('')}</ul>`
      : '<p>No link has to be sent again.</p>'
  }<p><a href="${escapeHtml(at.list.href)}">Back to ${escapeHtml(at.list.label)}</a></p></section>`;
}
