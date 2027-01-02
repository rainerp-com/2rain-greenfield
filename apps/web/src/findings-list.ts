import { escapeHtml } from './html.js';

/**
 * GATE-1: a list of what was found, for every engine that finds something: a
 * sentence, what to do about it, and the page where that is done. It knows no
 * engine; whoever hands it rows has asked first who may read them, and has put
 * what weighs most first. What goes beyond a screen is folded away and counted.
 */
export interface FindingRow {
  readonly says: string;
  readonly cure?: string | undefined;
  /** An address of this application. */
  readonly page?: { readonly href: string; readonly label: string } | undefined;
  /** CURE-1: where fixes for it are looked for. */
  readonly fix?: { readonly href: string; readonly label: string } | undefined;
}

/** So many stand open: about one screen. */
export const FINDINGS_SHOWN = 6;

const rowHtml = ({ says, cure, page, fix }: FindingRow): string =>
  `<li data-finding><p>${escapeHtml(says)}</p>${
    cure || page
      ? `<p>${cure ? `<strong>What to do:</strong> ${escapeHtml(cure)}` : ''}${page ? ` <a href="${escapeHtml(page.href)}">${escapeHtml(page.label)}</a>` : ''}</p>`
      : ''
  }${fix ? `<p><a href="${escapeHtml(fix.href)}" data-look-for-fix>${escapeHtml(fix.label)}</a></p>` : ''}</li>`;

/** Nothing at all for no rows: what an empty list means is the caller's to say. */
export function findingsList(
  rows: readonly FindingRow[],
  shown = FINDINGS_SHOWN,
): string {
  const list = (some: readonly FindingRow[]) =>
    `<ul class="findings-list">${some.map(rowHtml).join('')}</ul>`;
  const rest = rows.slice(shown);
  return [
    rows.length ? list(rows.slice(0, shown)) : '',
    rest.length
      ? `<details data-findings-more><summary>${String(rest.length)} more</summary>${list(rest)}</details>`
      : '',
  ].join('');
}
