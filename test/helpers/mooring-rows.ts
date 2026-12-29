/**
 * IMPORT-BOOKS-1: the moorings of a harbour, a record type no code knows: one
 * fee for each berth and month. A row of the same berth and month replaces.
 */
import assert from 'node:assert/strict';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { Actor } from './change-history-world.js';
import { asDrafted } from './as-drafted.js';
import { authoredWith, NS } from './change-history-fixture.js';
import {
  said,
  shopRelease,
  shopTypes,
  type ShopWorld,
} from './file-import-world.js';

export const MOORING = `${NS}:entity.custom_mooring`;
export const field = (name: string) => `${NS}:field.custom_mooring_${name}`;
export const LIST = 'custom_mooring';
const design = {
  kind: 'declareFileImport',
  entity: MOORING,
  take: true,
  title: 'Paste the moorings',
  buttonText: 'Keep these moorings',
  columns: [field('berth'), field('month'), field('fee')],
  names: 'Berth = Place',
  months: [field('month')],
  across: field('month'),
  totals: [field('fee')],
  same: [field('berth'), field('month')],
  ifSame: 'replace',
};
const mooringType = {
  kind: 'addRecordType',
  label: 'Mooring',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Berth', type: 'text', required: true },
    { label: 'Month', type: 'date', required: true },
    {
      label: 'Fee',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
      required: true,
    },
    { label: 'Remark', type: 'text' },
  ],
};
/** A type with a stage: each row makes one and moves it on. Two pages, one
 * that knows a row again by its name and one that does not; the second also has
 * a total that has to be typed, over a column that may be left out. */
export const HAUL = `${NS}:entity.custom_haul`;
export const haul = (name: string) => `${NS}:field.custom_haul_${name}`;
const RELEASE = `${NS}:operation.custom_haul_action_release`;
const haulType = [
  {
    kind: 'addRecordType',
    label: 'Haul',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Fee', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: HAUL,
    initial: 'Planned',
    states: [{ label: 'Planned' }, { label: 'Released' }],
    transitions: [{ label: 'Release', from: 'Planned', to: 'Released' }],
  },
];
const haulPages = [
  {
    kind: 'declareFileImport',
    entity: HAUL,
    take: true,
    title: 'Hauls of the week',
    step: RELEASE,
  },
  {
    kind: 'declareFileImport',
    entity: HAUL,
    take: true,
    title: 'Hauls with their fees',
    columns: [haul('name'), haul('fee')],
    totals: [haul('fee')],
    mustTotal: 'yes',
    same: [haul('name')],
    ifSame: 'refuse',
    step: RELEASE,
  },
];
/** A type with a fee that one role does not see. */
export const LOCKER = `${NS}:entity.custom_locker`;
export const locker = (name: string) => `${NS}:field.custom_locker_${name}`;
export const CLERK = 'dock-clerk';
const lockerType = {
  kind: 'addRecordType',
  label: 'Locker',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'Key', type: 'text' },
    { label: 'Fee', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
  ],
};
const lockerPage = {
  kind: 'declareFileImport',
  entity: LOCKER,
  take: true,
  same: [locker('name')],
  ifSame: 'replace',
};
export const harbour = () => {
  const types = [mooringType, ...haulType, lockerType];
  const all: Record<string, unknown>[] = [...types];
  for (const page of [design, ...haulPages, lockerPage])
    all.push(asDrafted(authoredWith([...shopTypes(), ...all]), page));
  const { permissions } = authoredWith([...shopTypes(), ...all]) as {
    permissions: { permissionId: string }[];
  };
  return shopRelease([
    ...all,
    {
      kind: 'saveStaffRole',
      role: {
        roleKey: CLERK,
        label: 'Dock clerk',
        applicationPermissions: permissions
          .map(({ permissionId }) => permissionId)
          .filter((id) => id.includes(':permission.custom_')),
      },
    },
    {
      kind: 'declareRoleReads',
      roleKey: CLERK,
      entity: LOCKER,
      hiddenFields: [locker('fee')],
    },
  ]);
};
const CAD = { [`currency:${field('fee')}`]: 'CAD' };
export const rowsOf = (w: ShopWorld) => {
  const column = (name: string) => physicalNameFor('column', field(name));
  /** Everything the check carries, sent as its button sends it. */
  const yes = (html: string) => {
    const form =
      /<form method="post">(?:(?!<\/form>)[\s\S])*name="confirmToken"[\s\S]*?<\/form>/u
        .exec(html)?.[0]
        .split('<form method="post">')
        .at(-1);
    assert.ok(form, said(html));
    return Object.fromEntries(
      [...form.matchAll(/name="([^"]+)" value="([^"]*)"/gu)].map((m) => [
        m[1]!,
        m[2]!.replaceAll('&quot;', '"').replaceAll('&amp;', '&'),
      ]),
    );
  };
  const rows = async () =>
    (await w.live(MOORING))
      .map((row) => {
        const month = row[column('month')] as Date | string;
        return {
          berth: String(row[column('berth')]),
          month: (month instanceof Date ? month.toISOString() : month).slice(
            0,
            7,
          ),
          fee: Number(row[column('fee')]),
        };
      })
      .sort((a, b) => (a.month < b.month ? -1 : 1));
  /** One page of a list by its name, over its own forms; `upload` sends the
   * first form as a browser does, every field of it and a real file. */
  const pageOf = async (list: string, title: string, actor?: Actor) => {
    const { html } = await w.get(w.listPath(list), actor);
    const href = [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([^<]*)</gu)]
      .find(([, , words]) => words!.trim() === title)?.[1]
      ?.replaceAll('&amp;', '&');
    assert.ok(href, `${title} is not on ${said(html)}`);
    const send = async (body: URLSearchParams | FormData) => {
      const answer = await fetch(new URL(href, w.f.app.baseUrl), {
        method: 'POST',
        headers: {
          cookie: `northstar-demo-actor=${actor ?? 'manager'}`,
          'sec-fetch-site': 'same-origin',
        },
        body,
      });
      return { status: answer.status, html: await answer.text() };
    };
    const post = (form: Record<string, string>) =>
      send(new URLSearchParams(form));
    return {
      post,
      keep: (html: string) => post(yes(html)),
      upload: async (text: string, filled: Record<string, string> = {}) => {
        const { html } = await w.get(href, actor);
        const form = /<form[^>]*multipart[\s\S]*?<\/form>/u.exec(html)?.[0];
        assert.ok(form, said(html));
        const body = new FormData();
        const names = [...form.matchAll(/<(?:input|select)[^>]*>/gu)].map(
          ([tag]) => ({
            name: /name="([^"]+)"/u.exec(tag)![1]!,
            value: /value="([^"]*)"/u.exec(tag)?.[1] ?? '',
          }),
        );
        for (const name of Object.keys(filled))
          assert.ok(
            names.some((one) => one.name === name),
            `the form does not ask for ${name}`,
          );
        for (const { name, value } of names)
          if (name === 'artifact')
            body.append(
              name,
              new File([text], 'rows.csv', { type: 'text/csv' }),
            );
          else body.append(name, filled[name] ?? value);
        return send(body);
      },
    };
  };
  return {
    rows,
    pageOf,
    sum: async () => (await rows()).reduce((all, { fee }) => all + fee, 0),
    paste: (
      pasted: string,
      more: Record<string, string> = {},
      at: { actor?: Actor; company?: string } = {},
    ) =>
      w.post(
        LIST,
        { importAction: 'paste', pasted, ...CAD, ...more },
        at.actor,
        at.company,
      ),
    keep: (html: string, at: { actor?: Actor; company?: string } = {}) =>
      w.post(LIST, yes(html), at.actor, at.company),
  };
};
