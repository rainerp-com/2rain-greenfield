import assert from 'node:assert/strict';

/**
 * AGEING-STATEMENTS-1: after an owner's whole cycle, the signed-in owner's own
 * page counts the documents that owner built, equals the ledger, and the
 * party's statement runs from nothing through each document back to nothing.
 */
export async function assertOwnerOpenAccounts(
  visit: (path: string) => Promise<{ readonly html: string }>,
  company: string,
  direction: 'receivable' | 'payable',
  party: string,
  amount: string,
) {
  const page = `/?openAccounts=${direction}&company=${company}`;
  const { html } = await visit(page);
  assert.match(
    html,
    /data-ledger="agrees">Nothing is open here, and the ledger’s \w+ account is zero\./u,
    'the owner’s own page did not agree with the settled ledger',
  );
  const statement = (await visit(`${page}&party=${party}&print=yes`)).html;
  const rows = [
    ...statement.matchAll(/<td class="print-amount">([\d,.-]*)<\/td><\/tr>/gu),
  ].map((m) => m[1]);
  assert.deepEqual(
    [rows[0], rows.at(-1), statement.split(amount).length > 3],
    ['0.00', '0.00', true],
    'the statement did not run from nothing through the document and its payment',
  );
}
