/**
 * IMPORT-FILE-1: a shop's own parts and pumps, and jobs that use them, over
 * HTTP on the served application. The list of pumps and of customers and
 * suppliers takes a file; the list of jobs does not. Invented names only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { Actor } from './change-history-world.js';
import { withHistoryWorld } from './change-history-world.js';
import { baseAuthored, authoredWith, NS } from './change-history-fixture.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { rentalApplication } from './line-totals-fixture.js';
import { visibleText } from './visible-text.js';

export const PUMP = `${NS}:entity.custom_pump`;
export const PART = `${NS}:entity.custom_part`;
export const PARTY = `${NS}:entity.party`;
export const pumpField = (name: string) => `${NS}:field.custom_pump_${name}`;
export const SUPPLIER = `${NS}:relation.custom_pump_supplier`;
const type = (label: string, fields: object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields,
});
export const takesFile = (entity: string) => ({
  kind: 'declareFileImport',
  entity,
  take: true,
});
export const shopTypes = (): Record<string, unknown>[] => [
  type('Pump', [
    { label: 'Code', type: 'text', unique: 'company' },
    { label: 'Name', type: 'text', required: true },
    { label: 'Bought on', type: 'date' },
    { label: 'Price', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
  ]),
  {
    kind: 'addLink',
    entity: PUMP,
    label: 'Supplier',
    target: PARTY,
    required: false,
  },
  type('Job', [{ label: 'Name', type: 'text', required: true }]),
  // A part's price starts from the standard price of its maker.
  type('Maker', [
    { label: 'Name', type: 'text', required: true },
    {
      label: 'Standard price',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
    },
  ]),
  type('Part', [
    { label: 'Name', type: 'text', required: true },
    { label: 'Price', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
  ]),
  {
    kind: 'addLink',
    entity: PART,
    label: 'Maker',
    target: `${NS}:entity.custom_maker`,
    required: false,
  },
  {
    kind: 'declareStartingValue',
    entity: PART,
    fieldId: `${NS}:field.custom_part_price`,
    from: `${NS}:relation.custom_part_maker ${NS}:field.custom_maker_standard_price`,
  },
  {
    kind: 'addLink',
    entity: `${NS}:entity.custom_job`,
    label: 'Pump',
    target: PUMP,
    required: false,
  },
];
export function shopRelease(
  parts: Record<string, unknown>[] = [
    takesFile(PUMP),
    takesFile(PARTY),
    takesFile(PART),
    takesFile(`${NS}:entity.item`),
    takesFile(`${NS}:entity.location`),
  ],
) {
  const authored = authoredWith([...shopTypes(), ...parts]);
  authored.package = baseAuthored().package;
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}

/** The page's own words, one space between what separate elements say. */
export const said = (html: string) =>
  visibleText(
    (/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html).replaceAll('<', ' <'),
  )
    .replace(/\s+/gu, ' ')
    .trim();
export const hidden = (html: string, name: string) =>
  new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1];

type World = Parameters<Parameters<typeof withHistoryWorld>[0]>[0];
export type ShopWorld = World & ReturnType<typeof pagesOf>;
export const withShop = (
  run: (w: ShopWorld) => Promise<void>,
  release = shopRelease(),
  models?: Parameters<typeof withHistoryWorld>[2],
) => withHistoryWorld((w) => run({ ...w, ...pagesOf(w) }), release, models);

function pagesOf(w: World) {
  const base = w.f.app.baseUrl;
  const headers = (actor: Actor) => ({
    cookie: `northstar-demo-actor=${actor}`,
    'sec-fetch-site': 'same-origin',
  });
  const get = async (path: string, actor: Actor = 'manager') => {
    const answer = await fetch(base + path, { headers: headers(actor) });
    return { status: answer.status, html: await answer.text() };
  };
  const importPath = (list: string, company: string = w.f.scope) =>
    '/?' +
    new URLSearchParams({
      importFile: `${NS}:surface.${list}_list`,
      importCompany: company,
    }).toString();
  const post = async (
    list: string,
    form: Record<string, string>,
    actor: Actor = 'manager',
    company?: string,
  ) => {
    const answer = await fetch(base + importPath(list, company), {
      method: 'POST',
      headers: {
        ...headers(actor),
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(form).toString(),
    });
    return { status: answer.status, html: await answer.text() };
  };
  /** One press on a file: its columns as the page matched them, changed by
   * `more`. */
  const press = async (
    list: string,
    action: string,
    text: string,
    more: Record<string, string> = {},
    at: { actor?: Actor; company?: string; name?: string } = {},
  ) => {
    const file = {
      artifact: Buffer.from(text).toString('base64'),
      fileName: at.name ?? 'pumps.csv',
    };
    const read = await post(
      list,
      { ...file, importAction: 'match' },
      at.actor,
      at.company,
    );
    const matched = Object.fromEntries(
      [
        ...read.html.matchAll(
          /<select id="(column-\d+)"[^>]*>([\s\S]*?)<\/select>/gu,
        ),
      ].map(([, name, options]) => [
        name!,
        /value="([^"]+)" selected/u.exec(options!)?.[1] ?? 'ignore',
      ]),
    );
    return post(
      list,
      { ...file, ...matched, ...more, importAction: action },
      at.actor,
      at.company,
    );
  };
  return {
    listPath: (list: string, company: string = w.f.scope) =>
      '/?' +
      new URLSearchParams({
        surface: `${NS}:surface.${list}_list`,
        [`${NS}:parameter.${list}_list_legal_entity_scope`]: company,
      }).toString(),
    /** A second company of the same business. */
    secondCompany: async () => {
      const recordId = randomUUID();
      const made = await w.f.invoke('legal_entity_create', {
        recordId,
        relations: {},
        values: {
          [`${NS}:field.legal_entity_name`]: 'Second company',
          [`${NS}:field.legal_entity_code`]: 'SECOND',
          [`${NS}:field.legal_entity_is_default`]: false,
          [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
        },
      });
      assert.equal(made.outcome, 'succeeded');
      return recordId;
    },
    get,
    post,
    press,
    importPath,
    /** Check, then press the button the check offers. */
    bring: async (
      list: string,
      text: string,
      more: Record<string, string> = {},
      at: { actor?: Actor; company?: string; name?: string } = {},
    ) => {
      const check = await press(list, 'check', text, more, at);
      const token = hidden(check.html, 'confirmToken');
      assert.ok(token, said(check.html));
      const done = await press(
        list,
        'confirm',
        text,
        { ...more, confirmToken: token },
        at,
      );
      return { ...done, importId: hidden(done.html, 'importId') };
    },
    /** The file of wrong rows as the page gives it. */
    givenBack: (html: string) => {
      const link =
        /download="([^"]+)" href="data:text\/csv;charset=utf-8;base64,([^"]+)"/u.exec(
          html,
        );
      assert.ok(link, said(html));
      return {
        name: link[1]!,
        text: Buffer.from(link[2]!, 'base64').toString('utf8'),
      };
    },
    /** What the table of a type holds that is not archived. */
    live: async (entityId: string) => {
      const { tenantId, environmentId } = w.f.app.runtime.identity;
      const { rows } = await w.f.pool.query<Record<string, unknown>>(
        `SELECT * FROM north_star_module.${physicalNameFor('table', entityId)}
          WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL`,
        [tenantId, environmentId],
      );
      return rows;
    },
  };
}
