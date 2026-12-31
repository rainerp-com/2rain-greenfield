/**
 * OUTSIDE-1-C6: a company of its own making that asks people outside; no code
 * names any of it. A Zibbet has stages and lines, a Quillon neither stages nor
 * lines, a Plonk stages alone, a Trelk lines alone. A line names a Gadget, and
 * some Gadgets are shown to everyone.
 */
import assert from 'node:assert/strict';

import {
  outsideFormsOf,
  type OutsideForm,
} from '../../packages/canonical-model/src/outside-form.js';
import { outsideViewsOf } from '../../packages/canonical-model/src/outside-view.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { storageTarget } from './composed-application-suite.js';
import { readApp } from './labour-cost-fixture.js';
import { releaseOf } from './time-billing-fixture.js';

export type Json = Record<string, unknown>;
export const NS = 'northstar.app';
export const entity = (local: string) => `${NS}:entity.custom_${local}`;
export const field = (local: string) => `${NS}:field.custom_${local}`;
export const link = (local: string) => `${NS}:relation.custom_${local}`;
export const act = (local: string) => `${NS}:operation.custom_${local}`;
export const PHOTO = field('zibbet_photo');
const CAD = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };
const type = (label: string, fields: readonly object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const linked = (from: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(to),
});
const lines = (of: string, label: string) => ({
  kind: 'addLineTable',
  entity: entity(of),
  label,
  fields: [
    { label: 'What', type: 'text' },
    { label: 'How many', type: 'number' },
    { label: 'Way', type: 'choice', options: ['Hired', 'Sold'] },
    { label: 'Price', ...CAD },
  ],
});
const moment = (of: string, name: string, label: string) => ({
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: entity(of) },
  fieldId: field(`${of}_${name}`),
  label,
  required: false,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});

export const COMPANY: readonly unknown[] = [
  type('Gadget', [
    { label: 'Worth', ...CAD },
    { label: 'On the site', type: 'yesNo' },
  ]),
  type('Permit', []),
  type('Zibbet', [
    { label: 'Phone', type: 'text' },
    { label: 'Note', type: 'text' },
    { label: 'Reason', type: 'text' },
    { label: 'Begins', type: 'date' },
    { label: 'Ends', type: 'date' },
    { label: 'Heads', type: 'number' },
    { label: 'Grade', type: 'choice', options: ['Small', 'Large'] },
    { label: 'Looked at', type: 'yesNo' },
    { label: 'Fee', ...CAD },
    { label: 'Told', ...CAD },
    { label: 'Weight', type: 'decimal', scale: 2 },
  ]),
  moment('zibbet', 'told_at', 'Told at'),
  linked('zibbet', 'Permit', 'permit'),
  lines('zibbet', 'Zibbet lines'),
  linked('zibbet_lines', 'Gadget', 'gadget'),
  {
    kind: 'declareLifecycle',
    entity: entity('zibbet'),
    initial: 'Asked',
    states: [{ label: 'Asked' }, { label: 'Taken on' }, { label: 'Done' }],
    transitions: [
      { label: 'Take it on', from: 'Asked', to: 'Taken on' },
      { label: 'Finish', from: 'Taken on', to: 'Done' },
    ],
  },
  type('Quillon', [
    { label: 'Phone', type: 'text' },
    { label: 'Reason', type: 'text' },
  ]),
  type('Plonk', [
    { label: 'Phone', type: 'text' },
    { label: 'Day', type: 'date' },
  ]),
  {
    kind: 'declareLifecycle',
    entity: entity('plonk'),
    initial: 'Asked',
    states: [{ label: 'Asked' }, { label: 'Agreed' }],
    transitions: [{ label: 'Agree', from: 'Asked', to: 'Agreed' }],
  },
  type('Trelk', [{ label: 'Phone', type: 'text' }]),
  lines('trelk', 'Trelk lines'),
  linked('trelk_lines', 'Gadget', 'gadget'),
  linked('plonk', 'Zibbet', 'zibbet'),
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addDocumentField',
        schemaVersion: 'northstar.document-field/v1',
        type: 'files',
        entityId: entity('zibbet'),
        fieldId: PHOTO,
        label: 'Photo',
        maxCount: 5,
        required: false,
        allowedCategoryIds: [`${NS}:category.custom_zibbet_photo`],
      },
      {
        kind: 'addUploadCategory',
        schemaVersion: 'northstar.document-category/v1',
        categoryId: `${NS}:category.custom_zibbet_photo`,
        entityId: entity('zibbet'),
        fieldId: PHOTO,
        label: 'Any',
        contentTypes: ['image/jpeg'],
        maxBytes: 5_000_000,
        maxCount: 5,
        required: false,
        retentionClass: `${NS}:retention.standard`,
        visibility: 'internal',
        documentExpiryDate: null,
      },
    ],
  },
  {
    kind: 'declareOutsideView',
    entity: entity('gadget'),
    audience: 'everyone',
    title: 'Our gadgets',
    onlyWhen: field('gadget_on_the_site'),
    fields: [field('gadget_name')],
  },
];

/** So that “Finish” can ask for something too. */
export const EDITED_LATER = {
  kind: 'extendLifecycle',
  entity: entity('zibbet'),
  states: [],
  transitions: [],
  editableIn: ['Asked', 'Taken on'],
};

type Change = unknown;
/** The company after `changes`, or what the last one is refused with. */
export function companyWith(...changes: readonly Change[]): {
  readonly design: Json;
  readonly said: string | null;
} {
  const patches: unknown[] = [];
  let design = readApp() as Json;
  const step = (given: Change): string | null => {
    const change =
      typeof given === 'function'
        ? (given as (now: Json) => unknown)(design)
        : given;
    const read = parseCustomizationPatch(change);
    assert.ok(
      read.status === 'parsed',
      `${JSON.stringify(read)} ${JSON.stringify(change)}`,
    );
    patches.push(read.patch);
    const done = applyCustomizationPatches(
      readApp() as never,
      patches as never,
    );
    if (done.status !== 'applied') return done.message;
    design = done.authored as Json;
    return null;
  };
  base ??= (() => {
    for (const one of COMPANY) assert.equal(step(one), null);
    const kept = [...patches];
    patches.length = 0;
    return { design, patches: kept };
  })();
  design = base.design;
  patches.push(...base.patches);
  for (const change of changes) {
    const said = step(change);
    if (said !== null) return { design, said };
  }
  return { design, said: null };
}
let base: { design: Json; patches: unknown[] } | undefined;

export const viewIdOf = (design: Json, title: string) =>
  outsideViewsOf(design).find((one) => one.title === title)!.viewId;
export const formOf = (design: Json, title: string): OutsideForm =>
  outsideFormsOf(design).find((one) => one.title === title)!;
/** A whole form over a type with stages and lines. */
export const askZibbet =
  (more: Json = {}) =>
  (now: Json) => ({
    kind: 'declareOutsideForm',
    entity: entity('zibbet'),
    title: 'Ask for a gadget',
    intro: 'Say what you want, and when.',
    fields: ['name', 'phone', 'begins', 'ends'].map((one) =>
      field(`zibbet_${one}`),
    ),
    from: [`${link('zibbet_lines_gadget')}>${viewIdOf(now, 'Our gadgets')}`],
    many: field('zibbet_lines_how_many'),
    lines: [field('zibbet_lines_way')],
    must: [field('zibbet_name'), link('zibbet_lines_parent')],
    dateFrom: field('zibbet_begins'),
    dateUntil: field('zibbet_ends'),
    days: '90',
    after: 'We have it. We call you.',
    ...more,
  });
/** What an action of the Zibbet asks. */
export const asks = (
  requires: object,
  askedWhen?: object,
  action = 'Take it on',
) => ({
  kind: 'guardMove',
  entity: entity('zibbet'),
  action,
  requires,
  ...(askedWhen && { askedWhen }),
});
export const filled = (local: string) => ({
  kind: 'textGiven',
  field: field(`zibbet_${local}`),
});
export const pageOfForm =
  (title: string, parts: readonly string[] = ['form']) =>
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: `Page of ${title}`,
    parts: parts.map((one) => `${one} ${formOf(now, title).formId}`),
  });

/** That company, installed as a next version of the application. */
export const companyRelease = (changes: readonly unknown[]) => {
  const { design, said } = companyWith(...changes);
  assert.equal(said, null);
  return releaseOf({ ...design, package: readApp().package } as never);
};
/** Where such a release keeps its records. */
export const releasedStorage = (changes: readonly unknown[]) =>
  storageTarget(
    parseCompiledApplication(companyRelease(changes)).application.compiled,
  ) as unknown as Json;
