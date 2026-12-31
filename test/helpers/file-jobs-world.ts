/**
 * EXCEL-IN-1: lanterns with their makers, and voyages with their stops, on the
 * served application, and the pages that bring a workbook of them in. Types a
 * company made this morning; no line of the program names one. Invented names.
 */
import assert from 'node:assert/strict';

import { NS } from './change-history-fixture.js';
import type { Actor } from './change-history-world.js';
import {
  hidden,
  said,
  shopRelease,
  withShop,
  type ShopWorld,
} from './file-import-world.js';
import { workbook, type Cell, type Sheet } from './workbook.js';

export const LANTERN = `${NS}:entity.custom_lantern`;
export const MAKER = `${NS}:entity.custom_lantern_maker`;
export const VOYAGE = `${NS}:entity.custom_voyage`;
export const STOPS = `${NS}:entity.custom_voyage_lines`;
export const of = (entity: string, kind: string, name: string) =>
  `${entity.replace(':entity.', `:${kind}.`)}_${name}`;
const cad = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };

export const jobTypes = (): Record<string, unknown>[] => [
  {
    kind: 'addRecordType',
    label: 'Lantern maker',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Short code', type: 'text', unique: 'company' },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Lantern',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Code', type: 'text', unique: 'company' },
      { label: 'Name', type: 'text', required: true },
      { label: 'Lit on', type: 'date' },
      { label: 'Price', ...cad },
      { label: 'Share', type: 'decimal', scale: 4 },
    ],
  },
  {
    kind: 'addLink',
    entity: LANTERN,
    label: 'Maker',
    target: MAKER,
    required: false,
  },
  {
    kind: 'addRecordType',
    label: 'Voyage',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Number', type: 'text', required: true },
      { label: 'Captain', type: 'text' },
    ],
  },
  {
    kind: 'addLineTable',
    entity: VOYAGE,
    label: 'Stops',
    fields: [
      { label: 'Harbour', type: 'text', required: true },
      { label: 'Fee', ...cad },
    ],
  },
];
export const lanternPage = (more: object = {}) => ({
  kind: 'declareFileImport',
  entity: LANTERN,
  take: true,
  ...more,
});
export const voyagePage = (more: object = {}) => ({
  kind: 'declareFileImport',
  entity: VOYAGE,
  take: true,
  same: [of(VOYAGE, 'field', 'number')],
  lineType: STOPS,
  ...more,
});
export const jobRelease = (parts: object[] = [lanternPage(), voyagePage()]) =>
  shopRelease([...jobTypes(), ...parts] as Record<string, unknown>[]);

export type Page = { status: number; html: string };
export type JobWorld = ShopWorld & ReturnType<typeof jobsOf>;
export const withFileJobs = (
  run: (w: JobWorld) => Promise<void>,
  release = jobRelease(),
  models?: Parameters<typeof withShop>[2],
) => withShop((w) => run({ ...w, ...jobsOf(w) }), release, models);

const PRESSES = /name="press" value="([^"]+)"/gu;
export function jobsOf(w: ShopWorld) {
  const at = (list: string, company?: string) =>
    w.f.app.baseUrl + w.importPath(list, company);
  const headers = (actor: Actor) => ({
    cookie: `northstar-demo-actor=${actor}`,
    'sec-fetch-site': 'same-origin',
  });
  /** A file as a browser sends it, once. */
  const upload = async (
    list: string,
    bytes: Buffer,
    name = 'lanterns.xlsx',
    { actor = 'manager', company }: { actor?: Actor; company?: string } = {},
  ): Promise<Page> => {
    const form = new FormData();
    form.set('importAction', 'upload');
    form.set('artifact', new File([new Uint8Array(bytes)], name));
    const answer = await fetch(at(list, company), {
      method: 'POST',
      headers: headers(actor),
      body: form,
    });
    return { status: answer.status, html: await answer.text() };
  };
  /** The form of the columns as the page filled it in. */
  const columnsOf = (html: string): Record<string, string> => {
    const form =
      [...html.matchAll(/<form[^>]*>([\s\S]*?)<\/form>/gu)]
        .map(([, inner]) => inner!)
        .find((inner) => inner.includes('name="importAction" value="check"')) ??
      '';
    assert.ok(form, said(html));
    return {
      ...Object.fromEntries(
        [
          ...form.matchAll(
            /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
          ),
        ].map(([, name, value]) => [name!, value!]),
      ),
      ...Object.fromEntries(
        [
          ...form.matchAll(
            /<select (?:id="[^"]*" )?name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gu,
          ),
        ].map(([, name, options]) => [
          name!,
          /value="([^"]+)" selected/u.exec(options!)?.[1] ?? '',
        ]),
      ),
    };
  };
  const post = (
    list: string,
    form: Record<string, string>,
    how: { actor?: Actor; company?: string } = {},
  ): Promise<Page> => w.post(list, form, how.actor, how.company);
  const jobIdOf = (html: string) =>
    hidden(html, 'jobId') ?? /importJob=([0-9a-f-]{36})/u.exec(html)?.[1];
  const look = (
    list: string,
    jobId: string,
    { actor, company }: { actor?: Actor; company?: string } = {},
  ): Promise<Page> =>
    w.get(`${w.importPath(list, company)}&importJob=${jobId}`, actor);
  /** Looks until it is over, or waits for the person. */
  const settle = async (
    list: string,
    page: Page,
    how: { actor?: Actor; company?: string } = {},
  ): Promise<Page & { jobId: string }> => {
    // A review without a button has no job to press.
    const jobId = jobIdOf(page.html) ?? '';
    let now = page;
    while (
      /data-import-checking|data-import-standing="running"/u.test(now.html)
    ) {
      assert.ok(jobId, said(now.html));
      now = await look(list, jobId, how);
    }
    return { ...now, jobId };
  };
  const press = async (
    list: string,
    page: Page,
    which: string,
    how: { actor?: Actor; company?: string } = {},
  ): Promise<Page> => {
    const offered = [...page.html.matchAll(PRESSES)].map(([, one]) => one);
    assert.ok(offered.includes(which), `${which}: ${said(page.html)}`);
    return post(
      list,
      {
        importAction: 'job',
        jobId: hidden(page.html, 'jobId')!,
        key: hidden(page.html, 'key')!,
        press: which,
      },
      how,
    );
  };
  return {
    upload,
    columnsOf,
    postForm: post,
    look,
    settle,
    pressJob: press,
    /** The file, its columns as proposed and more, up to the review. */
    review: async (
      list: string,
      file: Buffer | readonly Sheet[],
      more: Record<string, string> = {},
      how: { actor?: Actor; company?: string; name?: string } = {},
    ) => {
      const read = await upload(
        list,
        Buffer.isBuffer(file) ? file : workbook(file as readonly Sheet[]),
        how.name,
        how,
      );
      return settle(
        list,
        await post(list, { ...columnsOf(read.html), ...more }, how),
        how,
      );
    },
  };
}

export const sheet = (rows: readonly (readonly Cell[])[]): Sheet[] => [
  { name: 'Lanterns', rows },
];
