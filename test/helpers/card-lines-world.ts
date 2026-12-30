/**
 * CARD-1: a harbour that has a card and a tab at a quarry. "Keys and cards" says who
 * holds what, "Slips" are the papers of purchases; no line of the program knows either.
 * Names and amounts are invented.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { documentDeadline } from '../../packages/runtime/src/document-gateway.js';
import {
  BANK_LINES_SOURCE,
  BANK_PAPERS,
  BANK_PAPERS_SOURCE,
  BANK_STATEMENTS_SOURCE,
} from '../../packages/canonical-model/src/standing-open-sources.js';
import { COMPANY } from '../agent/agent-world.js';
import { bookButton, booksGaps } from './books-gaps-world.js';
import { engineForm, engineHttp } from './engine-press.js';
import { ledgerFileWorld } from './ledger-file-world.js';
import {
  booksAuthored,
  NS,
  supplierTypes,
  withMonthlyBooks,
  type Json,
  type MonthlyBooksWorld,
} from './monthly-books-world.js';
import { readSourceView, readyList } from './source-lists.js';
import { visibleText } from './visible-text.js';

export const HELD = 'custom_keys_and_cards';
export const KEPT_BY = `${NS}:relation.custom_keys_and_cards_kept_by`;
export const SLIP = 'custom_slips';
export const BILL = 'custom_office_bill';
export const PARTY = `${NS}:entity.party`;
export const RECONCILE = 'northstar.ledger:permission.bank_reconcile';
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const type = (label: string, fields: readonly Json[] = []): Json => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const types: readonly Json[] = [
  type('Keys and cards'),
  {
    kind: 'addLink',
    entity: `${NS}:entity.${HELD}`,
    label: 'Kept by',
    target: PARTY,
    required: false,
  },
  type('Slips', [
    { label: 'Bought on', type: 'date' },
    {
      label: 'Total',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
    },
  ]),
  supplierTypes(),
];
const BUTTONS = [
  [HELD, 'nameStatementAccount'],
  [HELD, 'bringInStatement'],
  [HELD, 'moveMoney'],
  [HELD, 'sayHolder'],
  [HELD, 'unsayHolder'],
  [SLIP, 'tieToLine'],
  [SLIP, 'takeOffLine'],
  [BILL, 'tieToLine'],
] as const;

export const cardDesign = () => {
  const buttons = Object.fromEntries(
    BUTTONS.map(([on, kind]) => [
      `${on} ${kind}`,
      bookButton(types, on, kind, 'Press', 'Yes'),
    ]),
  );
  const lists = [
    BANK_PAPERS_SOURCE,
    BANK_STATEMENTS_SOURCE,
    BANK_LINES_SOURCE,
  ].map((source) => readyList(source)(booksAuthored(types) as never));
  const option = allPopupOptions(
    booksAuthored([...types, ...lists]) as never,
  ).find((one) => one.surface === LINES && one.engine?.kind === 'matchLine');
  assert.ok(option);
  const match = popupCommand([option], {
    option: popupOptionId(option),
    inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
    label: 'Match',
    yes: 'Yes',
  });
  return { types, buttons, lists, match };
};
export const LINES = `${NS}:surface.custom_bank_lines_list`;
export const PAPERS = `${NS}:surface.custom_lines_and_their_papers_list`;

export async function withCards(
  slug: string,
  run: (w: Awaited<ReturnType<typeof cards>>) => Promise<void>,
  more: Parameters<typeof withMonthlyBooks>[3] = {},
) {
  const { buttons, lists, match } = cardDesign();
  await withMonthlyBooks(
    slug,
    [
      ...types,
      ...Object.values(buttons).map(({ button }) => button),
      ...lists,
      match as unknown as Json,
    ],
    async (w) => run(await cards(w, buttons, match.actionId)),
    { documentDemoScanner: true, ...more },
  );
}

async function cards(
  w: MonthlyBooksWorld,
  buttons: ReturnType<typeof cardDesign>['buttons'],
  matching: string,
) {
  const g = booksGaps(w);
  const f = await ledgerFileWorld(w);
  const press = (on: string, kind: string, recordId: string, more = {}) =>
    g.at(on, recordId, buttons[`${on} ${kind}`]!.actionId, more);
  const principalOf = (actor: string) =>
    w.app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      (view) => Promise.resolve(view.principalId),
    );
  /** A person of the company, and with `actor` the one who signs in as that. */
  const person = async (name: string, actor?: string) => {
    const recordId = await w.supplier(name);
    // Only who works here can sign in as a person of the company.
    await g.done('party_role_create', {
      recordId: randomUUID(),
      values: {
        [`${NS}:field.party_role_kind`]: `${NS}:option.worker`,
        [`${NS}:field.party_role_status`]: `${NS}:option.active`,
      },
      relations: { [`${NS}:relation.party_role_party`]: recordId },
    });
    if (actor) {
      const scope = [w.tenantId, w.environmentId, await principalOf(actor)];
      await w.pool.query(
        `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
           VALUES($1,$2,$3,$4,$5,'attended','active') ON CONFLICT DO NOTHING`,
        [...scope, randomBytes(32), name],
      );
      await w.pool.query(
        `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
           VALUES($1,$2,$3,$4,$5,$3)`,
        [...scope, PARTY, recordId],
      );
    }
    return recordId;
  };
  const held = async (name: string, by: string | null, company = COMPANY) => {
    const recordId = randomUUID();
    await g.done(`${HELD}_create`, {
      recordId,
      legalEntityId: company,
      relations: by ? { [`${NS}:relation.${HELD}_kept_by`]: by } : {},
      values: { [`${NS}:field.${HELD}_name`]: name },
    });
    return recordId;
  };
  /** Somebody who may edit the record names another person on it. */
  const names = (recordId: string, person: string) => {
    const { name, column } = w.table(`${NS}:entity.${HELD}`);
    return w.pool.query(
      `UPDATE ${name} SET ${column(KEPT_BY)} = $2 WHERE record_id = $1`,
      [recordId, person],
    );
  };
  const slip = async (
    name: string,
    day: string | null,
    total: string | null,
    company = COMPANY,
  ) => {
    const recordId = randomUUID();
    await g.done(`${SLIP}_create`, {
      recordId,
      legalEntityId: company,
      relations: {},
      values: {
        [`${NS}:field.${SLIP}_name`]: name,
        ...(day && { [`${NS}:field.${SLIP}_bought_on`]: day }),
        ...(total && { [`${NS}:field.${SLIP}_total`]: total }),
      },
    });
    return recordId;
  };
  /** Puts a picture on a record, through the ordinary door. */
  const photo = (type: string, recordId: string, actor = 'manager') => {
    const limit = documentDeadline();
    return w.app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      (view) =>
        w.app.runtime.documents!.upload(
          view,
          {
            surfaceId: `${NS}:surface.${type}_detail`,
            recordId,
            companyId: COMPANY,
          },
          {
            retryKey: randomUUID(),
            fieldId: null,
            categoryId: null,
            fileName: 'slip.png',
            contentType: 'image/png',
          },
          () => Promise.resolve(PIXEL),
          limit.signal,
          limit,
        ),
    );
  };
  const account = async (
    code: string,
    kind: string,
    label: string,
    company = COMPANY,
  ) => {
    const id = randomUUID();
    w.accounts.set(`${company} ${code}`, id);
    await w.asOwner(
      'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
      [company, id, code, `northstar.ledger:role.${kind}`, label],
    );
    return id;
  };
  /** Says yes to a review, and what the page says then. */
  const agreed = async (
    at: ReturnType<typeof press>,
    typed: Readonly<Record<string, string>>,
    key?: string,
  ) => {
    const review = await at.review(typed);
    assert.ok(
      engineForm(review.html, 'review').stepDigest,
      review.text.slice(-1200),
    );
    return { review, done: await at.yes(review, key) };
  };
  const takesLines = (on: string, code: string) =>
    agreed(press(HELD, 'nameStatementAccount', on), {
      company: COMPANY,
      account: code,
      takes: 'yes',
    });
  /** Brings a file in: "Date,What,Out,In", what is bought under Out. */
  const bringIn = async (
    on: string,
    code: string,
    rows: readonly string[],
    balances: Readonly<Record<string, string>> = {},
  ) => {
    const at = press(HELD, 'bringInStatement', on);
    const form = new FormData();
    for (const [name, value] of Object.entries({
      stepButton: buttons[`${HELD} bringInStatement`]!.actionId,
      stepStage: 'review',
      ...Object.fromEntries(
        Object.entries({
          company: COMPANY,
          account: code,
          currency: 'CAD',
          day: 'Date',
          days: 'yearFirst',
          words: 'What',
          out: 'Out',
          in: 'In',
          numbers: 'dot',
          ...balances,
        }).map(([id, value]) => [`ask:${id}`, value]),
      ),
    }))
      form.set(name, value);
    form.set(
      'file:file',
      new Blob([`Date,What,Out,In\r\n${rows.join('\r\n')}\r\n`]),
      `${randomUUID()}.csv`,
    );
    const answer = await fetch(new URL(at.path, w.app.baseUrl), {
      method: 'POST',
      redirect: 'manual',
      headers: {
        cookie: 'northstar-demo-actor=manager',
        origin: new URL(w.app.baseUrl).origin,
      },
      body: form,
    });
    const html = await answer.text();
    const review = {
      status: answer.status,
      html,
      text: html.replaceAll(/<[^>]*>/gu, ' ').replaceAll(/\s+/gu, ' '),
    };
    return {
      review,
      done: engineForm(html, 'review').stepDigest ? await at.yes(review) : null,
    };
  };
  /** "Lines and their papers", as a person reads it. */
  const papers = async (actor = 'manager', company = COMPANY, view = 'All') =>
    (
      await w.app.runtime.entry.run(
        { headers: { cookie: `northstar-demo-actor=${actor}` } },
        (now) =>
          readSourceView(
            w.app.runtime.queryGateway,
            now as never,
            PAPERS,
            view,
            company,
          ),
      )
    ).rows;
  /** The same in short: what, how much, whose, and its paper. */
  const said = async (actor = 'manager', company = COMPANY) =>
    (await papers(actor, company))
      .map(({ text }) =>
        [
          BANK_PAPERS.words,
          BANK_PAPERS.amount,
          BANK_PAPERS.holder,
          BANK_PAPERS.paper,
        ]
          .map((id) => text[id] || '-')
          .join(' | '),
      )
      .sort();
  /** Matches a line with the entries of these amounts, on its own page. */
  const match = async (line: string, amounts: readonly string[]) => {
    const scope = await w.app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) =>
        Promise.resolve(
          readCompiledSurfaceDataBinding(
            view as never,
            readCompiledSurfaceManifest(view as never).surfaces.find(
              ({ surfaceId }) => surfaceId === LINES,
            )!,
          ).query.legalEntityScope!.operand.parameterId,
        ),
    );
    const at = `/?${new URLSearchParams({ surface: LINES, [scope]: COMPANY }).toString()}`;
    const http = engineHttp(w.app.baseUrl, {
      cookie: 'northstar-demo-actor=manager',
    });
    const open = await http.open(at, matching, line);
    const boxes = [
      ...open.html.matchAll(
        /<label><input type="checkbox" name="(tick:entries:[^"]+)"[^>]*>[^<]*<\/label>/gu,
      ),
    ];
    const ticks = amounts.map((amount) => {
      const box = boxes.find(([label]) =>
        visibleText(label).trim().endsWith(` ${amount}`),
      );
      assert.ok(
        box,
        `${amount} is not offered: ${visibleText(/<main[\s\S]*<\/main>/u.exec(open.html)?.[0] ?? '').slice(0, 1500)}`,
      );
      return [box[1]!, '1'];
    });
    const review = await http.post(at, {
      stepButton: matching,
      stepRow: line,
      stepStage: 'review',
      stepSeveral: 'entries',
      ...Object.fromEntries(ticks),
    });
    const form = engineForm(review.html, 'review');
    return visibleText(
      (form.stepDigest ? await http.post(at, form) : review).html,
    );
  };
  /** The key of a line, by its words. */
  const lineOf = async (words: string) => {
    const row = (await papers()).find(
      ({ text }) => text[BANK_PAPERS.words] === words,
    );
    assert.ok(row, `no line ${words}`);
    return row.rowId;
  };
  return {
    ...w,
    match,
    lineOf,
    g,
    f,
    press,
    principalOf,
    person,
    held,
    names,
    slip,
    photo,
    account,
    agreed,
    takesLines,
    bringIn,
    papers,
    said,
  };
}
export type CardWorld = Awaited<ReturnType<typeof cards>>;
