/**
 * STOCK-ADD-1: a made-up company that corrects its stock by its own two buttons,
 * and by the page of before. Its buttons stand on a product and on a record
 * type that no code names ("Seed walks"). Every name is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Pool } from 'pg';

import {
  fulfillmentColumn,
  fulfillmentTable,
} from '../../packages/postgres-provider/src/fulfillment.js';
import {
  acquireStockIdentityLocks,
  planStockIdentityLocks,
  type ScopedStockIdentityV1,
} from '../../packages/postgres-provider/src/stock-serializer.js';
import type {
  StepAnswer,
  StepPress,
} from '../../packages/postgres-provider/src/step-engines.js';
import {
  SHARED_NAMES_PERMISSION_ID,
  SHARED_NAMES_RESOURCE_ID,
} from '../../packages/canonical-model/src/shared-names.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { asSaved, placeButtons } from './as-saved.js';
import { governedStorageTarget } from './governed-storage-target.js';
import {
  engineForm,
  engineGateway,
  engineHttp,
  N,
  placedButton,
} from './engine-press.js';
import { rentalApplication } from './line-totals-fixture.js';
import type { withOrderEntryFixture } from './order-entry-fixture.js';
import { withoutElement, withoutTags } from './visible-text.js';

export const WALKS = 'custom_seed_walks';
export type Way = 'addStock' | 'takeOffStock';
type Answers = Readonly<Record<string, string>>;
type Actor = 'buyer' | 'manager';

const LINE = 'inventory_transaction_line';
const v = 'v6';
/** A check of the company's own on the lines of its stock documents. */
const MOST = {
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion: v,
    ruleId: `${N}rule.custom_most_of_one`,
    targetId: `${N}entity.${LINE}`,
    boundOperationIds: ['create', 'update'].map(
      (does) => `${N}operation.${LINE}_${does}`,
    ),
    trigger: { schemaVersion: v, kind: 'afterDefaultsOrChangedFields' },
    absence: { schemaVersion: v, kind: 'validationThreeValued' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'Never more than 500 of one thing',
    fieldAnchors: [`${N}field.${LINE}_quantity`],
    predicate: {
      schemaVersion: v,
      kind: 'comparison',
      operator: 'lessThanOrEqual',
      left: {
        schemaVersion: v,
        kind: 'field',
        fieldId: `${N}field.${LINE}_quantity`,
        select: 'value',
      },
      right: {
        schemaVersion: v,
        kind: 'literal',
        scalar: {
          kind: 'decimal',
          value: '500',
          precision: 38,
          scale: 18,
          currency: null,
          unit: null,
        },
      },
    },
  },
};

/** The shipped design, a record type of the company's own, and the buttons. */
export function correctingDesign() {
  const typed = asSaved(
    JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
    {
      kind: 'addRecordType',
      label: 'Seed walks',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
  );
  // Two links to a product: one that is filled in is where the form starts.
  const linked = ['Packet', 'Spare packet'].reduce<Record<string, unknown>>(
    (design, label) =>
      asSaved(design, {
        kind: 'addLink',
        entity: `${N}entity.${WALKS}`,
        target: `${N}entity.item`,
        label,
        required: false,
      }),
    typed,
  );
  const authored = asSaved(linked, MOST);
  placeButtons(
    ['item', 'addStock'],
    ['item', 'takeOffStock'],
    [WALKS, 'addStock'],
    [WALKS, 'takeOffStock'],
  )(authored);
  return authored;
}
export const correctingApplication = (companiesPerPage?: number) => {
  const authored = correctingDesign();
  // A second company is on a second page, so an inferred company requires
  // following the cursor even in this small fixture.
  if (companiesPerPage)
    (authored.queries as Record<string, unknown>[]).find(
      (query) => query.queryId === `${N}query.legal_entity_list`,
    )!.maximumResultCount = companiesPerPage;
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
};

export type StockFixture = Parameters<
  Parameters<typeof withOrderEntryFixture>[0]
>[0];

// Give the same person names in one company, in place of the whole read.
export async function withJustNames(
  { pool, app, scope, measure }: StockFixture,
  type: 'location' | 'item',
  recordId: string,
  work: () => Promise<void>,
) {
  const { tenantId, environmentId } = app.runtime.identity;
  const role = randomUUID();
  const at = [tenantId, environmentId, role];
  const headers = { cookie: 'northstar-demo-actor=buyer' };
  const principal = await app.runtime.entry.run({ headers }, (view) =>
    Promise.resolve(view.principalId),
  );
  await pool.query(
    'INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1,$2,$3,$4)',
    [...at, `sees-names-${role.slice(0, 8)}`],
  );
  await pool.query(
    `INSERT INTO platform.current_policy_permission_grants
       (tenant_id, environment_id, role_id, permission_id, resource_id)
     SELECT DISTINCT tenant_id, environment_id, $3::uuid, permission_id, resource_id
       FROM platform.current_policy_permission_grants
       WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$4 AND revoked_at IS NULL`,
    [...at, `${N}permission.${type}_read`],
  );
  await pool.query(
    'INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1,$2,$3,$4,$5)',
    [...at, SHARED_NAMES_PERMISSION_ID, SHARED_NAMES_RESOURCE_ID],
  );
  await pool.query(
    'INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, role_id, principal_id, legal_entity_id, membership_id) VALUES ($1,$2,$3,$4,$5,gen_random_uuid())',
    [...at, principal, scope],
  );
  await pool.query(
    `UPDATE platform.current_policy_permission_grants SET revoked_at=transaction_timestamp()
      WHERE tenant_id=$1 AND environment_id=$2 AND role_id<>$3 AND permission_id=$4 AND revoked_at IS NULL`,
    [...at, `${N}permission.${type}_read`],
  );
  try {
    const shown = await app.runtime.entry.run({ headers }, (view) =>
      app.runtime.queryGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: `${N}query.${type}_get`,
          arguments: { recordId },
        },
        { acceptNamesOnly: true },
      ),
    );
    const row = shown.records[0]!;
    assert.ok(row.values[`${N}field.${type}_name`]);
    const hidden = type === 'location' ? 'location_status' : 'item_tracking';
    assert.equal(row.values[`${N}field.${hidden}`], undefined);
    await work();
  } finally {
    await pool.query(
      'UPDATE platform.current_policy_memberships SET revoked_at=transaction_timestamp() WHERE tenant_id=$1 AND environment_id=$2 AND role_id=$3',
      at,
    );
    await measure('allow', undefined, undefined, `${type}_read`);
  }
}

/** The button on a product, or with no product on the page of another type. */
export const pressOn = (
  way: Way,
  company: string | null,
  on: { readonly type: string; readonly recordId: string },
): StepPress => ({
  surfaceId: `${N}surface.${on.type}_detail`,
  actionId: placedButton(way, on.type, 'detail'),
  company,
  recordId: on.recordId,
  rowId: null,
});

export function correcting(
  runtime: StockFixture['app']['runtime'],
  company: string,
) {
  const gateway = engineGateway(runtime);
  const as = <T>(
    actor: Actor,
    work: Parameters<typeof runtime.entry.run<T>>[1],
  ) =>
    runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      work,
    );
  /** What the form shows; with answers, what follows from them. */
  const read = (
    way: Way,
    on: string | { readonly type: string; readonly recordId: string },
    answers: Answers | null = null,
    actor: Actor = 'buyer',
    at: string | null = company,
  ) => {
    const press = pressOn(
      way,
      at,
      typeof on === 'string' ? { type: 'item', recordId: on } : on,
    );
    return as(actor, (view) => gateway.read(view, press, answers));
  };
  /** The review and, when it is asked for, the yes to exactly that. */
  const look = async (
    way: Way,
    on: string | { readonly type: string; readonly recordId: string },
    answers: Answers,
    actor: Actor = 'buyer',
    at: string | null = company,
  ) => {
    const seen = await read(way, on, answers, actor, at);
    const press = pressOn(
      way,
      at,
      typeof on === 'string' ? { type: 'item', recordId: on } : on,
    );
    return {
      seen,
      yes: (key: string = randomUUID()): Promise<StepAnswer | null> => {
        assert.equal(seen?.kind, 'review', JSON.stringify(seen));
        return as(actor, (view) =>
          gateway.agree(view, press, answers, seen as never, key),
        );
      },
    };
  };
  const done = async (...of: Parameters<typeof look>) => {
    const answer = await (await look(...of)).yes();
    assert.equal(answer?.kind, 'done', JSON.stringify(answer));
    return answer as Extract<StepAnswer, { kind: 'done' }>;
  };
  return { read, look, done };
}

/**
 * A press that has read everything and now waits for the stock of a product at a
 * place, which somebody else holds; what happens `meanwhile` it finds behind the
 * lock. The answer is that of the press.
 */
export async function whileItWaits<T>(
  pool: Pool,
  identity: ScopedStockIdentityV1,
  press: () => Promise<T>,
  meanwhile: () => Promise<unknown>,
): Promise<T> {
  const other = await pool.connect();
  const [target] = planStockIdentityLocks([identity]);
  let pressed: Promise<T>;
  try {
    await other.query('BEGIN');
    await acquireStockIdentityLocks(other, [identity]);
    pressed = press();
    for (let tried = 0; ; tried += 1) {
      const { rows } = await pool.query(
        "SELECT 1 FROM pg_locks WHERE locktype='advisory' AND NOT granted AND objid=($1::int8 & 4294967295)::oid",
        [target!.identityKey],
      );
      if (rows.length) break;
      assert.ok(tried < 400, 'the press never came to the lock');
      await new Promise((again) => setTimeout(again, 25));
    }
    await meanwhile();
  } finally {
    await other.query('COMMIT');
    other.release();
  }
  return pressed;
}

/** A page in words: no marks, and what they stand for. */
const plain = (html: string) =>
  withoutTags(withoutElement(withoutElement(html, 'style', ''), 'script', ''))
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
    .trim();
const alerts = (html: string) =>
  [...html.matchAll(/role="alert"[^>]*>(.*?)<\/p>/gsu)]
    .map(([, text]) => plain(text!))
    .join(' ');
/** The same buttons over HTTP, as a browser presses them. */
export function correctingPages(
  baseUrl: string,
  company: string,
  actor: Actor = 'buyer',
) {
  const http = engineHttp(baseUrl, {
    cookie: `northstar-demo-actor=${actor}`,
  });
  const pathOf = (type: string, recordId: string) =>
    `/?${new URLSearchParams({
      surface: `${N}surface.${type}_detail`,
      record: recordId,
      [`${N}parameter.${type}_get_legal_entity_scope`]: company,
    }).toString()}`;
  const seenOn = async (
    way: Way,
    on: string | { readonly type: string; readonly recordId: string },
    typed: Answers | null,
  ) => {
    const { type, recordId } =
      typeof on === 'string' ? { type: 'item', recordId: on } : on;
    const path = pathOf(type, recordId);
    const actionId = placedButton(way, type, 'detail');
    const { html } = typed
      ? await http.review(path, actionId, typed)
      : await http.open(path, actionId);
    const form = engineForm(html, 'review');
    return {
      html,
      /** Every row "what: value" that stands there before the yes. */
      facts: new Map(
        [...html.matchAll(/<dt>(.*?)<\/dt><dd[^>]*>(.*?)<\/dd>/gsu)].map(
          ([, label, value]) => [plain(label!), plain(value!)],
        ),
      ),
      reviewed: 'stepDigest' in form,
      /** The yes; `more`: what somebody writes into the form by hand. */
      yes: async (more: Answers = {}) => {
        assert.ok('stepDigest' in form, `no review: ${alerts(html)}`);
        const done = await http.post(path, { ...form, ...more });
        return {
          html: done.html,
          /** What it says when it was not done. */
          words: alerts(done.html),
          done: done.html.includes('data-step-done'),
        };
      },
    };
  };
  return { look: seenOn };
}

/** What a stored document holds that no box of the form could: where it comes
 * from, when it was written and who did it, as every document of a company has. */
const KEPT_BY_ITSELF = new Set([
  'tenant_id',
  'environment_id',
  'record_id',
  'revision',
  'created_at',
  'updated_at',
  'created_by',
  'updated_by',
  'number',
  'state',
  'type',
  'recorded_at',
  'actor_id',
  'source_type',
  'source_id',
  'line_number',
  'transaction',
]);
const REASONS: Readonly<Record<string, string>> = {
  ADDED: 'Added',
  TAKEN_OFF: 'Taken off',
  FOUND: 'Found',
  DAMAGED: 'Damaged',
  LOST: 'Lost',
};
/**
 * The last stock document of a product as it is stored, box by box, beside the
 * review that asked for the yes. Every value of the document and its line is
 * looked at; one that no rule here knows is told as not said.
 */
export async function notSaidBefore(
  pool: Pool,
  target: Awaited<ReturnType<typeof governedStorageTarget>>,
  item: string,
  way: Way,
  facts: ReadonlyMap<string, string>,
): Promise<readonly string[]> {
  const entity = (local: string) =>
    target.entities.find(({ entityId }) => entityId === `${N}entity.${local}`)!;
  const all = async (local: string, where: string, value: unknown) =>
    (
      await pool.query<{ row: Record<string, unknown> }>(
        `SELECT to_jsonb(x) AS row FROM ${fulfillmentTable(entity(local))} x WHERE ${where}::text=$1`,
        [value],
      )
    ).rows.map(({ row }) => row);
  const one = async (local: string, id: unknown) =>
    (await all(local, 'record_id', id))[0]!;
  /** Column by its plain name: a field, a link, or what every table has. */
  const boxesOf = (local: string, row: Record<string, unknown>) => {
    const plainly = (id: string) =>
      id
        .replace(`${N}field.${local}_`, '')
        .replace(`${N}relation.${local}_`, '')
        .replace(/#inventory-reference$/u, '');
    const names = new Map(
      entity(local).columns.map(({ physicalName, canonicalFieldId }) => [
        physicalName,
        plainly(String(canonicalFieldId ?? physicalName)),
      ]),
    );
    for (const {
      sourceEntityId,
      relationId,
      relationColumn,
    } of target.relations)
      if (sourceEntityId === entity(local).entityId)
        names.set(relationColumn.physicalName, plainly(relationId));
    // The stored copies of a box, to look for it or to hold on to its record,
    // are that box; a column that copies nothing keeps its own name.
    const held = Object.entries(row).flatMap(([column, value]) =>
      value === null || value === ''
        ? []
        : [[names.get(column) ?? column, String(value)] as const],
    );
    return held.filter(
      ([name, value]) =>
        !name.startsWith('nsm_c_') ||
        !held.some(
          ([other, of]) =>
            !other.startsWith('nsm_c_') && of.toLowerCase() === value,
        ),
    );
  };
  const lineOf = (name: string) =>
    fulfillmentColumn(
      entity('inventory_transaction_line'),
      `inventory_transaction_line_${name}`,
    );
  const parent = target.relations.find(
    ({ relationId }) =>
      relationId === `${N}relation.inventory_transaction_line_transaction`,
  )!.relationColumn.physicalName;
  const recorded = fulfillmentColumn(
    entity('inventory_transaction'),
    'inventory_transaction_recorded_at',
  );
  const written = await Promise.all(
    (await all('inventory_transaction_line', lineOf('item_id'), item)).map(
      async (line) => ({
        line,
        paper: await one('inventory_transaction', line[parent]),
      }),
    ),
  );
  const { line, paper } = written.toSorted(
    (a, b) =>
      Date.parse(String(b.paper[recorded])) -
      Date.parse(String(a.paper[recorded])),
  )[0]!;
  const called = async (local: string, id: string, code: string) => {
    const row = await one(local, id);
    const of = (name: string) =>
      String(row[fulfillmentColumn(entity(local), `${local}_${name}`)]);
    return of('name') === of(code) ? of('name') : `${of('name')} (${of(code)})`;
  };
  const { rows: zones } = await pool.query<{ zone: string }>(
    `SELECT v.time_zone AS zone FROM platform.business_calendar_versions v JOIN platform.business_calendars c USING (tenant_id,calendar_id)
      WHERE c.company_id IS NULL AND c.tenant_id=$1 ORDER BY v.version DESC LIMIT 1`,
    [paper.tenant_id],
  );
  const unit = String(line[lineOf('unit_id')]);
  const says: Readonly<
    Record<
      string,
      (
        value: string,
      ) => readonly [string, string] | Promise<readonly [string, string]>
    >
  > = {
    legal_entity_id: async (id) => [
      'Company',
      String(
        (await one('legal_entity', id))[
          fulfillmentColumn(entity('legal_entity'), 'legal_entity_code')
        ],
      ),
    ],
    reason_code: (code) => ['Reason', REASONS[code] ?? `? ${code}`],
    reason_narrative: (words) => ['What happened', words],
    effective_at: (moment) => [
      'Day',
      new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: zones[0]!.zone,
      }).format(new Date(moment)),
    ],
    item_id: async (id) => ['Product', await called('item', id, 'sku')],
    from_location_id: async (id) => [
      'Place',
      await called('location', id, 'code'),
    ],
    to_location_id: async (id) => [
      'Place',
      await called('location', id, 'code'),
    ],
    quantity: (many) => [
      Number(many) < 0 ? 'Take off' : 'Put in',
      `${many
        .replace(/^-/u, '')
        .replace(/(\.\d*?)0+$/u, '$1')
        .replace(/\.$/u, '')} ${unit}`,
    ],
    unit_id: (id) => ['the unit', id],
    tracking_number: (number) => ['Lot or serial number', number],
  };
  const told = new Map([
    ...facts,
    [
      'the unit',
      (facts.get(way === 'addStock' ? 'Put in' : 'Take off') ?? '').split(
        ' ',
      )[1] ?? '',
    ],
  ]);
  const missing: string[] = [];
  for (const [name, value] of [
    ...boxesOf('inventory_transaction', paper),
    ...boxesOf('inventory_transaction_line', line),
  ]) {
    if (KEPT_BY_ITSELF.has(name)) continue;
    const [label, words] = (await says[name]?.(value)) ?? [name, value];
    if (told.get(label) !== words)
      missing.push(
        `${name} is “${value}”: “${label}: ${words}” expected, “${told.get(label) ?? 'nothing'}” said`,
      );
  }
  return missing;
}

/** The asks of a form by ID; each has to be marked as a must. */
export const boxes = (seen: StepAnswer | null): readonly string[] => {
  assert.equal(seen?.kind, 'ask', JSON.stringify(seen));
  const { asks } = seen as Extract<StepAnswer, { kind: 'ask' }>;
  for (const ask of asks)
    assert.equal(
      'required' in ask && ask.required,
      true,
      `“${ask.label}” is drawn and is not marked as a must`,
    );
  return asks.map(({ id }) => id);
};
export const sentence = (seen: StepAnswer | null): string => {
  assert.equal(seen?.kind, 'refused', JSON.stringify(seen));
  return (seen as { readonly sentence: string }).sentence;
};

/** That company in PostgreSQL: its settings, its places, what was written. */
export async function correctedStock(fixture: StockFixture) {
  const { pool } = fixture;
  const { tenantId, environmentId } = fixture.app.runtime.identity;
  const scope = [tenantId, environmentId];
  const target = await governedStorageTarget();
  const entity = (local: string) =>
    target.entities.find(({ entityId }) => entityId === `${N}entity.${local}`)!;
  const of = (local: string, name: string) =>
    fulfillmentColumn(entity(local), `${local}_${name}`);
  /** What the installer sets for the company; nobody else can today. */
  const settings = (
    reason: 'codeOnly' | 'codeAndNarrative',
    threshold: string | null = null,
    company = fixture.scope,
  ) =>
    pool.query(
      `UPDATE platform.inventory_posting_configurations SET adjustment_reason_requirement=$4,adjustment_approval_threshold=$5,revision=revision+1
        WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)`,
      [...scope, company, reason, threshold],
    );
  let sku = 0;
  const product = async (
    name: string,
    mode: 'none' | 'batch' | 'unit' = 'none',
    unit = 'EA',
  ) =>
    (
      await fixture.create(
        'item',
        {
          sku: `SEED-${String(++sku)}`,
          name,
          base_unit: unit,
          tracking: `${N}option.item_tracking_${mode}`,
        },
        {},
        false,
      )
    ).recordId;
  const place = async (name: string) =>
    (
      await fixture.create(
        'location',
        {
          code: name.toUpperCase().replaceAll(' ', '-'),
          name,
          type: `${N}option.location_type_storage`,
          status: `${N}option.location_status_usable`,
        },
        {},
        false,
      )
    ).recordId;
  /** What a place is for now, by its own form. */
  const state = async (id: string, is: 'usable' | 'quarantine' | 'damaged') => {
    const { rows } = await pool.query<{ revision: number }>(
      `SELECT ${entity('location').optimisticRevision.column}::int AS revision FROM ${fulfillmentTable(entity('location'))} WHERE record_id=$1`,
      [id],
    );
    await fixture.invoke('location_update', {
      recordId: id,
      expectedRevision: rows[0]!.revision,
      patch: {
        [`${N}field.location_status`]: `${N}option.location_status_${is}`,
        [`${N}field.location_status_reason`]: is === 'usable' ? null : 'Damp',
      },
    });
  };
  /** Puts every place away but this one, by its own action. */
  const onlyPlace = async (kept: string) => {
    const { rows } = await pool.query<{ id: string; revision: number }>(
      `SELECT record_id::text AS id,${entity('location').optimisticRevision.column}::int AS revision FROM ${fulfillmentTable(entity('location'))}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${entity('location').archive.archivedAtColumn} IS NULL AND record_id<>$3`,
      [...scope, kept],
    );
    for (const { id, revision } of rows)
      await fixture.invoke('location_archive', {
        recordId: id,
        expectedRevision: revision,
      });
  };
  /** The document as its page saves it, then Post: what a person does today. */
  const byThePage = async (one: {
    readonly item: string;
    readonly quantity: string;
    readonly place: string;
    readonly reason: string;
    readonly words: string | null;
    readonly number?: string;
    readonly unit?: string;
  }) => {
    const recordId = randomUUID();
    const now = new Date().toISOString();
    const header = await fixture.create(
      'inventory_transaction',
      {
        actor_id: await fixture.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=buyer' } },
          (view) => Promise.resolve(view.principalId),
        ),
        effective_at: now,
        recorded_at: now,
        reason_code: one.reason,
        reason_narrative: one.words,
        source_type: 'inventoryTransaction',
        source_id: recordId,
        state: `${N}option.inventory_transaction_state_draft`,
        type: `${N}option.inventory_transaction_type_adjustment`,
      },
      {},
      true,
      recordId,
    );
    await fixture.create(
      'inventory_transaction_line',
      {
        [one.quantity.startsWith('-') ? 'from_location_id' : 'to_location_id']:
          one.place,
        item_id: one.item,
        line_number: '1',
        quantity: one.quantity,
        unit_id: one.unit ?? 'EA',
        ...(one.number && { tracking_number: one.number }),
      },
      { transaction: recordId },
    );
    const posted = await fixture.invoke('inventory_transaction_post', {
      recordId,
      expectedRevision: header.revision,
    });
    assert.equal(posted.outcome, 'succeeded');
    return recordId;
  };
  /** All that is stored about a product, without what is new each time: the
   * papers, their lines, the movements and what is there. */
  const written = async (item: string) => {
    const all = async (local: string, where: string, more: unknown[] = []) => {
      const { rows } = await pool.query<{ row: Record<string, unknown> }>(
        `SELECT to_jsonb(x) AS row FROM ${fulfillmentTable(entity(local))} x WHERE tenant_id=$1 AND environment_id=$2 AND ${where}`,
        [...scope, ...more],
      );
      return rows.map(({ row }) => row);
    };
    const lines = await all(
      'inventory_transaction_line',
      `${of('inventory_transaction_line', 'item_id')}::text=$3`,
      [item],
    );
    const movements = await all(
      'inventory_movement',
      `${of('inventory_movement', 'item_id')}::text=$3`,
      [item],
    );
    const papers = await all(
      'inventory_transaction',
      `record_id::text=ANY($3::text[])`,
      [
        movements.map(
          (row) => row[of('inventory_movement', 'source_id')] as string,
        ),
      ],
    );
    const balances = await all(
      'posted_stock_balance',
      `${of('posted_stock_balance', 'item_id')}::text=$3`,
      [item],
    );
    // An ID, a moment, a number of a series: new for every paper there is.
    const plain = (rows: readonly Record<string, unknown>[]) =>
      rows
        .map((row) =>
          Object.fromEntries(
            Object.entries(row).map(([name, value]) => [
              name,
              typeof value === 'string' && value !== '' && value !== null
                ? value
                    .replaceAll(item, 'the product')
                    .replace(/^STK-\d+$/iu, 'a number')
                    .replace(/^\d{4}-\d{2}-\d{2}T.*$/u, 'a moment')
                    .replace(
                      new RegExp(
                        `^(?!${[...scope, fixture.scope].join('|')})[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$`,
                        'u',
                      ),
                      'an ID',
                    )
                : value,
            ]),
          ),
        )
        .toSorted((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
    return {
      papers: plain(papers),
      lines: plain(lines),
      movements: plain(movements),
      balances: plain(balances),
    };
  };
  const onHand = async (item: string) =>
    Number(
      (
        await pool.query<{ n: string }>(
          `SELECT coalesce(sum(${of('posted_stock_balance', 'posted_quantity')}),0)::text AS n FROM ${fulfillmentTable(entity('posted_stock_balance'))}
            WHERE tenant_id=$1 AND environment_id=$2 AND ${of('posted_stock_balance', 'item_id')}::text=$3`,
          [...scope, item],
        )
      ).rows[0]!.n,
    );
  /** Every row that a press can leave: a refusal leaves all of it alone. */
  const everything = async () =>
    (
      await pool.query<Record<string, string>>(
        `SELECT (SELECT count(*) FROM ${fulfillmentTable(entity('inventory_transaction'))}) AS papers,
                (SELECT count(*) FROM ${fulfillmentTable(entity('inventory_transaction_line'))}) AS lines,
                (SELECT count(*) FROM ${fulfillmentTable(entity('inventory_movement'))}) AS movements,
                (SELECT count(*) FROM platform.semantic_operation_receipts) AS receipts,
                (SELECT count(*) FROM platform.trust_action_invocations WHERE outcome='SUCCEEDED') AS done`,
      )
    ).rows[0]!;
  /** The stock row of another company, as the installer writes it. */
  const setUp = (company: string) =>
    pool.query(
      `INSERT INTO platform.inventory_posting_configurations
         SELECT (jsonb_populate_record(NULL::platform.inventory_posting_configurations,to_jsonb(c)||jsonb_build_object('legal_entity_id',$4::text))).*
           FROM platform.inventory_posting_configurations c WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)`,
      [...scope, fixture.scope, company],
    );
  /** A company whose stock nobody set up: since 0502 a new one begins set up. */
  const notSetUp = async (company: string) => {
    const client = await pool.connect();
    try {
      await client.query("SET session_replication_role='replica'");
      const { rowCount } = await client.query(
        'DELETE FROM platform.inventory_posting_configurations WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)',
        [...scope, company],
      );
      assert.equal(rowCount, 1);
    } finally {
      await client.query("SET session_replication_role='origin'");
      client.release();
    }
  };
  return {
    byThePage,
    everything,
    notSetUp,
    onHand,
    onlyPlace,
    place,
    product,
    setUp,
    settings,
    state,
    written,
  };
}
