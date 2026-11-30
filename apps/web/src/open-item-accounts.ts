import {
  REPORT_READER_POLICY,
  reportHash,
} from '../../../packages/runtime/src/declared-report.js';
import type { OpenItemAccountsResult } from '../../../packages/canonical-model/src/open-item-detail.js';
import { DEFAULT_AGE_BANDS } from '../../../packages/canonical-model/src/grouped-aggregate-v2.js';
import { escapeHtml as h } from './html.js';

export function openItemAccountsHtml(
  result: OpenItemAccountsResult,
  url: URL,
  link: (entity: string, id: string) => string | null,
  companyLabel?: string,
) {
  if (result.kind !== 'accounts')
    return (
      '<p role="alert">' +
      (result.kind === 'narrow' ? 'Narrow the filter' : 'View not available') +
      '</p>'
    );
  const { accounts, horizon } = result;
  const context =
    '<p>' +
    h(companyLabel ?? result.coverage.company) +
    ' · Declared open items · ' +
    h(horizon.businessDate) +
    ' · ' +
    h(horizon.zone) +
    ' · day starts ' +
    h(horizon.boundary) +
    '</p><p>Balances cover the released open-item sources. Legacy and opening balances require reconciliation for this company.</p>';
  const href = (
    party: string | null,
    currency: string | null,
    overdue: boolean,
  ) => {
    const p = new URLSearchParams(url.searchParams);
    for (const name of [
      'account',
      'currency',
      'overdue',
      'balancePage',
      'balanceRevision',
    ])
      p.delete(name);
    if (party) {
      p.set('account', party);
      p.set('currency', currency ?? '');
    }
    if (overdue) p.set('overdue', 'yes');
    return h('?' + p.toString());
  };
  const selected = url.searchParams.get('account');
  const code = (c: string | null) => h(c ?? 'No currency');
  if (selected) {
    const account = accounts.find(
      (a) =>
        a.partyId === selected &&
        (a.currency ?? '') === url.searchParams.get('currency'),
    );
    if (!account) return '<p role="alert">Account view not available</p>';
    const { partyTitle, currency, details, bands } = account;
    const age = (n: number | null) =>
      n === null
        ? 'No due date'
        : n === 0
          ? 'Due today'
          : n > 0
            ? String(n) + ' days overdue'
            : 'Not yet due';
    return (
      context +
      '<a href="' +
      href(null, null, false) +
      '">All balances</a><h2>' +
      h(partyTitle) +
      ' · ' +
      code(currency) +
      '</h2>' +
      '<dl><dt>Open charges</dt><dd>' +
      h(account.debit) +
      '</dd><dt>Unapplied credit</dt><dd>' +
      h(account.credit) +
      '</dd><dt>Net owed</dt><dd>' +
      h(account.net) +
      (account.net.startsWith('-') ? ' (credit on account)' : '') +
      '</dd><dt>Overdue charges</dt><dd>' +
      h(account.overdue) +
      '</dd></dl>' +
      '<h3>Age of open charges</h3><dl>' +
      bands
        .map(
          (b) =>
            '<dt>' +
            h(
              DEFAULT_AGE_BANDS.find((d) => d.bandId === b.bandId)?.label ??
                'No due date',
            ) +
            '</dt><dd>' +
            h(b.value) +
            '</dd>',
        )
        .join('') +
      '</dl>' +
      '<table><caption>Items explaining the balance</caption><thead><tr><th>Document</th><th>Document date</th><th>Due</th><th>Original</th><th>Applied</th><th>Still open</th></tr></thead><tbody>' +
      details
        .map((r) => {
          const target = link(r.entityId, r.recordId),
            title = h(r.label + ' ' + r.number);
          return (
            '<tr><th scope="row">' +
            (target ? '<a href="' + h(target) + '">' + title + '</a>' : title) +
            '</th><td>' +
            h(r.documentDate ?? '—') +
            '</td><td>' +
            h(r.dueDate ?? '—') +
            (r.side === 'debit' ? ' · ' + h(age(r.age)) : '') +
            '</td><td>' +
            h(r.total) +
            '</td><td>' +
            h(r.applied) +
            '</td><td>' +
            h(r.residual) +
            ' ' +
            r.side +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table>'
    );
  }
  const overdue = url.searchParams.get('overdue') === 'yes';
  const visible = accounts.filter((a) => !overdue || /[1-9]/u.test(a.overdue));
  const size = REPORT_READER_POLICY.page;
  const revision = reportHash([
    result.coverage,
    horizon.calendarId,
    horizon.calendarVersion,
    horizon.businessDate,
    overdue,
    visible,
  ]);
  const page = Number(url.searchParams.get('balancePage') ?? 1);
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    (page > 1 &&
      ((page - 1) * size >= visible.length ||
        url.searchParams.get('balanceRevision') !== revision))
  )
    return (
      context +
      '<p role="alert">Balances changed. <a href="' +
      href(null, null, overdue) +
      '">Refresh balances</a></p>'
    );
  const pageLink = (n: number, text: string) => {
    const params = new URLSearchParams(url.searchParams);
    params.set('balancePage', String(n));
    params.set('balanceRevision', revision);
    return '<a href="?' + h(params.toString()) + '">' + text + '</a>';
  };
  const pager =
    visible.length > size
      ? '<nav aria-label="Balance pages">' +
        (page > 1 ? pageLink(page - 1, 'Previous') + ' ' : '') +
        (page * size < visible.length ? pageLink(page + 1, 'Next') : '') +
        '</nav>'
      : '';
  return (
    context +
    '<nav aria-label="Balance views"><a href="' +
    href(null, null, false) +
    '">All balances</a> · <a href="' +
    href(null, null, true) +
    '">Overdue charges</a></nav>' +
    (visible.length
      ? '<table><thead><tr><th>Customer</th><th>Currency</th><th>Open charges</th><th>Unapplied credit</th><th>Net owed</th><th>Overdue charges</th></tr></thead><tbody>' +
        visible
          .slice((page - 1) * size, page * size)
          .map(
            (a) =>
              '<tr><th scope="row"><a href="' +
              href(a.partyId, a.currency, overdue) +
              '">' +
              h(a.partyTitle) +
              '</a></th><td>' +
              code(a.currency) +
              '</td><td>' +
              h(a.debit) +
              '</td><td>' +
              h(a.credit) +
              '</td><td>' +
              h(a.net) +
              (a.net.startsWith('-') ? ' (credit on account)' : '') +
              '</td><td>' +
              h(a.overdue) +
              '</td></tr>',
          )
          .join('') +
        '</tbody></table>' +
        pager
      : '<p>No open items in this view.</p>')
  );
}
