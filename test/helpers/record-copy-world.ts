/**
 * COPY-RECORD-1: a tea house, which no line of the program names. A blend has
 * two kinds of lines; the price of a leaf starts from its grower's own, its
 * amount is worked out and the blend adds them up; the taster of a blend starts
 * from its guest. Everything was made as Customize makes it. Invented names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  allPopupOptions,
  type PopupOption,
} from '../../packages/canonical-model/src/popup-actions.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver, type DemoActor } from '../agent/agent-world.js';
import { installableRelease } from './combined-business.js';
import { rolesOf } from './item-cost-people.js';
import { withEphemeralPostgres } from './postgres.js';
import { composeSteps, type Step } from './three-in-one-setup.js';

export const N = 'northstar.app:';
export const BLEND = 'custom_tea_blend';
export const LEAVES = `${BLEND}_lines`;
export const CUPS = `${BLEND}_cups`;
export const GROWER = 'custom_grower';
export const GUEST = 'custom_guest';
export const TASTER = 'custom_taster';
export const field = (type: string, name: string) =>
  `${N}field.${type}_${name}`;
export const link = (type: string, name: string) =>
  `${N}relation.${type}_${name}`;
const entity = (type: string) => `${N}entity.${type}`;
export const VERSION = `${N}copy.${BLEND}_new_version`;
export const FOR_GUEST = `${N}copy.${BLEND}_for_another_guest`;
export const AS_IT_WAS = `${N}copy.${BLEND}_as_it_was`;
/** A role that does not see the notes of a blend. */
export const SERVER_ROLE = 'server';

const cad = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };
const type = (label: string, fields: object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const linkTo = (of: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: entity(of),
  label,
  target: entity(target),
  required: false,
});
const start = (of: string, id: string, from: string) => ({
  kind: 'declareStartingValue',
  entity: entity(of),
  fieldId: id,
  from,
});
/** The company's own button, with the copy filled in by what it is called. */
const button = (label: string, called: string) => (authored: object) => {
  const option = allPopupOptions(authored as unknown as LayoutDefinition).find(
    ({ engine, surface }): boolean =>
      engine?.kind === 'copyRecord' &&
      surface === `${N}surface.${BLEND}_detail`,
  ) as PopupOption;
  return popupCommand([option], {
    option: popupOptionId(option),
    label,
    yes: `Yes, ${label.toLowerCase()}`,
    inputs: option.fields.map(({ id }) =>
      id.endsWith(':ask.copy')
        ? { binding: id, source: 'constant', value: called }
        : { binding: id, source: 'entry' },
    ),
  });
};
const v = 'v6';
/** The company's own rule: no leaf weighs more than its grower sends. */
const mostGrams = {
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion: v,
    ruleId: `${N}rule.custom_most_grams`,
    targetId: entity(LEAVES),
    boundOperationIds: ['create', 'update'].map(
      (does) => `${N}operation.${LEAVES}_${does}`,
    ),
    trigger: { schemaVersion: v, kind: 'afterDefaultsOrChangedFields' },
    absence: { schemaVersion: v, kind: 'validationThreeValued' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'The grower does not send so much.',
    fieldAnchors: [field(LEAVES, 'grams')],
    predicate: {
      schemaVersion: v,
      kind: 'comparison',
      operator: 'lessThanOrEqual',
      left: {
        schemaVersion: v,
        kind: 'field',
        fieldId: field(LEAVES, 'grams'),
        select: 'value',
      },
      right: {
        schemaVersion: v,
        kind: 'path',
        relationIds: [link(LEAVES, 'grower')],
        fieldId: field(GROWER, 'most_grams'),
      },
    },
  },
};
const line = [
  field(LEAVES, 'description'),
  field(LEAVES, 'grams'),
  field(LEAVES, 'price'),
  link(LEAVES, 'grower'),
];
const copy = (name: string, along: string[], more: object) => ({
  kind: 'declareRecordCopy',
  entity: entity(BLEND),
  name,
  along,
  ...more,
});

export const teaSteps = (): readonly Step[] =>
  (
    [
      type('Grower', [
        { label: 'Usual price', ...cad },
        { label: 'Most grams', type: 'decimal', scale: 2 },
      ]),
      type('Taster', [{ label: 'Usual note', type: 'text' }]),
      type('Guest', []),
      linkTo(GUEST, 'Taster', TASTER),
      type('Tea blend', [
        { label: 'Code', type: 'text', unique: 'company' },
        { label: 'Mixed on', type: 'date' },
        { label: 'Served on', type: 'date', required: true },
        { label: 'Notes', type: 'text' },
        { label: 'Table note', type: 'text' },
      ]),
      {
        kind: 'addLineTable',
        entity: entity(BLEND),
        label: 'Leaves',
        fields: [
          { label: 'Description', type: 'text' },
          { label: 'Grams', type: 'decimal', scale: 2, required: true },
          { label: 'Price', ...cad },
          { label: 'Amount', ...cad },
        ],
      },
      {
        kind: 'addLineTable',
        entity: entity(BLEND),
        label: 'Cups',
        fields: [{ label: 'Size', type: 'text', required: true }],
      },
      linkTo(BLEND, 'Made from', BLEND),
      linkTo(BLEND, 'Guest', GUEST),
      linkTo(BLEND, 'Taster', TASTER),
      linkTo(LEAVES, 'Grower', GROWER),
      start(
        BLEND,
        link(BLEND, 'taster'),
        `${link(BLEND, 'guest')} ${link(GUEST, 'taster')}`,
      ),
      start(
        BLEND,
        field(BLEND, 'table_note'),
        `${link(BLEND, 'taster')} ${field(TASTER, 'usual_note')}`,
      ),
      start(
        LEAVES,
        field(LEAVES, 'price'),
        `${link(LEAVES, 'grower')} ${field(GROWER, 'usual_price')}`,
      ),
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(LEAVES),
        value: {
          kind: 'derived',
          fieldId: field(LEAVES, 'amount'),
          expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: field(LEAVES, 'grams') },
            right: { kind: 'field', fieldId: field(LEAVES, 'price') },
          },
        },
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(BLEND),
        value: {
          kind: 'total',
          label: 'Total',
          relationId: link(LEAVES, 'parent'),
          operator: 'sum',
          aggregandFieldId: field(LEAVES, 'amount'),
        },
      },
      {
        kind: 'declareLifecycle',
        entity: entity(BLEND),
        initial: 'Tried',
        states: [{ label: 'Tried' }, { label: 'On the card' }],
        transitions: [{ label: 'Serve', from: 'Tried', to: 'On the card' }],
      },
      copy(
        'New version',
        [
          field(BLEND, 'name'),
          field(BLEND, 'served_on'),
          field(BLEND, 'notes'),
          link(BLEND, 'guest'),
          ...line,
          field(CUPS, 'size'),
        ],
        {
          starts: 'asTheyWere',
          backLink: link(BLEND, 'made_from'),
          asksField: field(BLEND, 'name'),
        },
      ),
      copy(
        'For another guest',
        [
          field(BLEND, 'name'),
          field(BLEND, 'served_on'),
          link(BLEND, 'guest'),
          link(BLEND, 'taster'),
          ...line,
        ],
        { starts: 'asToday', asksLink: link(BLEND, 'guest') },
      ),
      copy('As it was', [field(BLEND, 'name'), field(BLEND, 'served_on')], {
        starts: 'asTheyWere',
      }),
      mostGrams,
      {
        kind: 'saveStaffRole',
        role: {
          roleKey: SERVER_ROLE,
          label: 'Server',
          applicationPermissions: [BLEND, CUPS, GROWER, GUEST, LEAVES, TASTER]
            .map((of) => `${N}permission.${of}_read`)
            .sort(),
        },
      },
      {
        kind: 'declareRoleReads',
        roleKey: SERVER_ROLE,
        entity: entity(BLEND),
        hiddenFields: [field(BLEND, 'notes')],
      },
      button('New version', 'New version'),
      button('For another guest', 'For another guest'),
      button('Once more', 'As it was'),
    ] as (object | ((authored: object) => object))[]
  ).map((step, at) => ({
    name: `step ${String(at + 1)}`,
    draft: (authored) => (typeof step === 'function' ? step(authored) : step),
  }));
export const teaHouse = (more: readonly object[] = []) =>
  composeSteps([
    ...teaSteps(),
    ...more.map((step, at) => ({
      name: `more ${String(at)}`,
      draft: () => step,
    })),
  ]);

export interface TeaWorld {
  readonly pool: Pool;
  readonly app: Awaited<ReturnType<typeof startComposedApplication>>;
  readonly world: ReturnType<typeof worldOver>;
  readonly as: <T>(
    actor: DemoActor,
    body: (view: RequestRuntimeView) => Promise<T>,
  ) => Promise<T>;
  readonly make: (
    type: string,
    values: Record<string, string>,
    links?: Record<string, string>,
  ) => Promise<string>;
  /** Rows of a type that are not archived, whoever asks. */
  readonly rows: (type: string) => Promise<number>;
  readonly roles: Awaited<ReturnType<typeof rolesOf>>;
  readonly secondCompany: () => Promise<string>;
}
export async function withTeaHouse(
  name: string,
  run: (w: TeaWorld) => Promise<void>,
  steps: ReturnType<typeof composeSteps> = teaHouse(),
  /** With files: the scanner of the isolated demo, which every file passes. */
  files = false,
) {
  await withEphemeralPostgres(name, async ({ connection: c, pool }) => {
    const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
    if (files)
      await pool.query(
        `ALTER DATABASE "${String(c.database)}" SET north_star.isolated_document_demo='on'`,
      );
    const app = await startComposedApplication({
      ...(files && { documentDemoScanner: true as const }),
      compiledApplication: installableRelease(
        steps.changes.map(({ patch }) => patch),
      ),
      databaseUrl,
      port: 0,
      tenantSlug: name,
    });
    try {
      const world = worldOver(app.runtime, String(c.database), databaseUrl);
      const as: TeaWorld['as'] = (actor, body) =>
        app.runtime.entry.run(
          { headers: { cookie: `northstar-demo-actor=${actor}` } },
          (view) => body(view as RequestRuntimeView),
        );
      const buyer = await as('buyer', (view) => Promise.resolve(view));
      await run({
        pool,
        app,
        world,
        as,
        make: async (of, values, links = {}) =>
          (await world.create(of, values, links)).recordId,
        rows: async (of) =>
          Number(
            (
              await pool.query<{ n: string }>(
                `SELECT count(*) AS n FROM platform.trust_business_change_documents
                  WHERE record_type = $1 AND revision = 1
                    AND invocation_outcome = 'SUCCEEDED'`,
                [entity(of)],
              )
            ).rows[0]!.n,
          ),
        roles: await rolesOf(
          pool,
          { tenantId: buyer.tenantId, environmentId: buyer.environmentId },
          buyer.principalId,
        ),
        secondCompany: async () => {
          const recordId = randomUUID();
          const made = await world.invoke('legal_entity_create', {
            recordId,
            relations: {},
            values: {
              [`${N}field.legal_entity_name`]: 'Second house',
              [`${N}field.legal_entity_code`]: 'SECOND',
              [`${N}field.legal_entity_is_default`]: false,
              [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
            },
          });
          assert.equal(made.outcome, 'succeeded');
          return recordId;
        },
      });
    } finally {
      await app.close();
    }
  });
}
export { COMPANY };
