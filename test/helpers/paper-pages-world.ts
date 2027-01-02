/**
 * PICK-2: the pages of a made-up company, as a person opens, fills and presses
 * them, and the rows that came of it, as they are stored. What a proof reads for
 * the blocks comes from here, never from the engine's own reading. No record type
 * is known here: each is called by what stands after `custom_` in its ID.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { FoundRecord } from '../../packages/canonical-model/src/paper-gather-behavior.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import type { Row } from './company-rule-fixture.js';
import { entity, field, id, operation, relation } from './config-made-up.js';
import { ConfigDriver, type ConfigWorld } from './config-world.js';

export type Values = Readonly<Record<string, string | undefined>>;
export type Plain = Readonly<Record<string, unknown>>;

export const localOf = (entityId: string) => entityId.split('custom_')[1]!;

export function paperPages(at: ConfigWorld, design: Row) {
  const driver = new ConfigDriver(at, design, { can: [] } as never, true);
  const owner = driver.owner();
  const table = (local: string) =>
    `north_star_module.${physicalNameFor('table', entity(local))}`;
  const over = (relationId: string) =>
    physicalNameFor('column', `${relationId}/target-record-id`);

  /** One press, as a person of this company does it. */
  const invoke = async (
    operationId: string,
    input: Record<string, ImmutableJsonValue>,
    company: string = COMPANY,
  ): Promise<{ said: string; result: Plain }> => {
    const { operationGateway, operationMediation } = at.runtime;
    return owner(async (view) => {
      const asks = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((one) => one.operationId === operationId)?.confirmation;
      const { outcome, capabilityResult } = await operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          ...{ operationId, input, idempotencyKey: randomUUID() },
          confirmationGrant:
            asks === 'humanRequired'
              ? operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input,
                )
              : null,
        },
        operationMediation.issueInvocation(view, 'UI', company),
      );
      return {
        said: String(outcome),
        result: (capabilityResult ?? {}) as Plain,
      };
    }).catch((error: unknown) => ({
      said: `${String((error as { code?: string }).code)}: ${(error as Error).message}`,
      result: {},
    }));
  };
  const valuesOf = (local: string, values: Values) =>
    Object.fromEntries(
      Object.entries(values).flatMap(([key, value]) =>
        value === undefined ? [] : [[field(`${local}_${key}`), value] as const],
      ),
    );
  const create = async (
    local: string,
    values: Values,
    relations: Record<string, string> = {},
    company: string | null = COMPANY,
  ) => {
    const recordId = randomUUID();
    const { said } = await invoke(
      operation(`${local}_create`),
      {
        ...{ recordId, relations },
        ...(company === null ? {} : { legalEntityId: company }),
        values: valuesOf(local, values),
      },
      company ?? COMPANY,
    );
    assert.equal(said, 'succeeded', `${local} ${JSON.stringify(values)}`);
    return recordId;
  };
  const revisionOf = async (local: string, recordId: string) =>
    Number(
      (
        await at.pool.query<{ r: string }>(
          `SELECT revision::text AS r FROM ${table(local)} WHERE record_id = $1`,
          [recordId],
        )
      ).rows[0]!.r,
    );
  /** An act on a record as it stands now. */
  const act = async (
    local: string,
    does: string,
    recordId: string,
    more: Record<string, ImmutableJsonValue> = {},
    company: string = COMPANY,
  ) =>
    invoke(
      operation(`${local}_${does}`),
      {
        ...{ recordId, expectedRevision: await revisionOf(local, recordId) },
        ...more,
      },
      company,
    );
  const change = async (
    local: string,
    recordId: string,
    values: Values,
    company: string = COMPANY,
  ) => {
    const { said } = await act(
      local,
      'update',
      recordId,
      {
        patch: Object.fromEntries(
          Object.entries(values).map(([key, value]) => [
            field(`${local}_${key}`),
            value ?? null,
          ]),
        ),
      },
      company,
    );
    return said;
  };

  const linksOf = (entityId: string) =>
    (design.relations as Row[])
      .filter((one) => driver.target(one.sourceEntity) === entityId)
      .map((one) => String(one.relationId));
  /** A page that did not change says the same. */
  const pages = new Map<string, Promise<FoundRecord>>();
  interface Listed {
    readonly id: string;
    readonly company: string | null;
    readonly revision: string;
    readonly archived: boolean;
    readonly led: readonly (string | null)[];
  }
  const page = (local: string, one: Listed): Promise<FoundRecord> => {
    const key = `${local} ${one.id} ${one.revision}`;
    const known =
      pages.get(key) ??
      (async () => ({
        recordId: one.id,
        ...(one.company === null ? {} : { company: one.company }),
        ...{ revision: one.revision, archived: one.archived },
        values: {
          // What was put away is on no page any more.
          ...(one.archived
            ? {}
            : (
                await worldOver(
                  at.runtime,
                  ...(['', '', undefined] as const),
                  one.company ?? COMPANY,
                ).read(`custom_${local}`, one.id)
              ).values),
          ...Object.fromEntries(
            linksOf(entity(local)).map((link, k) => [link, one.led[k]]),
          ),
        },
      }))();
    pages.set(key, known);
    return known;
  };
  const shared = new Set(
    (design.entities as Row[])
      .filter((one) => one.companyOwnership !== 'entityOwned')
      .map((one) => String(one.entityId)),
  );
  const listed = async (local: string, where = 'true', ...values: unknown[]) =>
    (
      await at.pool.query<Listed>(
        `SELECT record_id::text AS id, revision::text, archived_at IS NOT NULL AS archived,
                ${shared.has(entity(local)) ? 'NULL::text' : 'legal_entity_id::text'} AS company,
                ARRAY[${
                  linksOf(entity(local))
                    .map((one) => `${over(one)}::text`)
                    .join(',') || 'NULL'
                }]::text[] AS led
           FROM ${table(local)} WHERE ${where} ORDER BY record_id`,
        values,
      )
    ).rows;
  const found = async (local: string, where?: string, ...values: unknown[]) => {
    const all: FoundRecord[] = [];
    for (const one of await listed(local, where, ...values))
      all.push(await page(local, one));
    return all;
  };
  const marksOf = async (where: string, ...values: unknown[]) =>
    (
      await at.pool.query<{
        line_id: string;
        item_id: string;
        legal_entity_id: string;
        line_revision: string;
        counterparty_id: string;
        currency: string;
        supply_key: string;
        sources: readonly {
          entityId: string;
          recordId: string;
          revision: number;
        }[];
        earned: string;
        consume_once: boolean;
        header_fence: readonly Plain[];
        hold: Plain;
        declaration_digest: string;
        issued: boolean;
        quantity: string | null;
        quantity_line_id: string | null;
        origin_line_id: string | null;
        amount_minor: string | null;
        share_line_id: string | null;
        share_from: string | null;
        share_percent: string | null;
        share_agreed_minor: string | null;
        share_minor: string | null;
        share_deposit_agreed_minor: string | null;
        share_deposit_minor: string | null;
      }>(
        `SELECT line_id::text, item_id::text, legal_entity_id::text, line_revision::text,
                counterparty_id::text, currency, supply_key, sources, earned_through::text AS earned,
                consume_once, header_fence, hold, declaration_digest, issued_at IS NOT NULL AS issued,
                trim_scale(quantity)::text AS quantity, quantity_line_id::text, origin_line_id::text, amount_minor::text,
                share_line_id::text, trim_scale(share_from)::text AS share_from, trim_scale(share_percent)::text AS share_percent,
                share_agreed_minor::text, share_minor::text, share_deposit_agreed_minor::text, share_deposit_minor::text
           FROM platform.open_item_supplied_lines WHERE released_at IS NULL AND ${where}`,
        values,
      )
    ).rows;
  const entriesOf = async (paperId: string) =>
    (
      await at.pool.query<{
        entry: string;
        kind: string;
        side: string;
        role: string;
        amount: string;
      }>(
        `SELECT x.entry_id::text AS entry, x.entry_kind AS kind, l.side, l.role_id AS role, l.amount::text
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
          WHERE x.record_id = $1 ORDER BY x.entry_number, l.side DESC, l.role_id, l.amount`,
        [paperId],
      )
    ).rows;
  /** What these tables hold, each as how many rows and what they add up to. */
  const standingOf = async (
    all: readonly string[],
  ): Promise<Readonly<Record<string, string>>> => {
    const { rows } = await at.pool.query<{ name: string; stands: string }>(
      all
        .map(
          (name) =>
            `SELECT '${name}' AS name, count(*) || ' ' || coalesce(sum(hashtextextended(to_jsonb(r)::text, 0)), 0) AS stands FROM ${name} r`,
        )
        .join(' UNION ALL '),
    );
    return Object.fromEntries(rows.map(({ name, stands }) => [name, stands]));
  };
  const archive = async (local: string, recordId: string) =>
    (await act(local, 'archive', recordId)).said;
  /** Changed as it is stored, past the guards of its page: a box that is locked
   * once it is billed, or a link that a person changes on the page alone. */
  const store = async (
    local: string,
    recordId: string,
    values: Values,
    links: Readonly<Record<string, string>> = {},
  ) => {
    const all = [
      ...Object.entries(values).map(
        ([key, value]) =>
          [
            physicalNameFor('column', field(`${local}_${key}`)),
            value ?? null,
          ] as const,
      ),
      ...Object.entries(links).map(
        ([key, to]) => [over(relation(`${local}_${key}`)), to] as const,
      ),
    ];
    const { rowCount } = await at.pool.query(
      `UPDATE ${table(local)} SET revision = revision + 1, ${all
        .map(([column], k) => `${column} = $${String(k + 2)}`)
        .join(', ')} WHERE record_id = $1`,
      [recordId, ...all.map(([, value]) => value)],
    );
    return rowCount === 1 ? 'succeeded' : 'nothing';
  };
  /** One more company of the same owner. */
  const another = async () => {
    const recordId = randomUUID();
    const { said } = await invoke(id('operation.legal_entity_create'), {
      ...{ recordId, relations: {} },
      values: {
        [id('field.legal_entity_name')]: 'The other company',
        [id('field.legal_entity_code')]: 'OTHER',
        [id('field.legal_entity_is_default')]: false,
        [id('field.legal_entity_status')]: id(
          'option.legal_entity_status_active',
        ),
      },
    });
    assert.equal(said, 'succeeded');
    return recordId;
  };
  return {
    ...{
      act,
      another,
      archive,
      change,
      create,
      driver,
      entriesOf,
      found,
      invoke,
      store,
    },
    ...{ listed, marksOf, over, standingOf, table },
  };
}

const isNature = (key: string) =>
  key.endsWith('_line_number') || key.includes(':derived_state_field.');
/** What is filled in, in one order, numbers without the zeros at their end. */
export const stated = (values: Plain): Plain =>
  Object.fromEntries(
    Object.entries(values)
      .filter(
        ([key, value]) =>
          !isNature(key) &&
          value !== null &&
          value !== undefined &&
          value !== '',
      )
      .map(
        ([key, value]) =>
          [
            key,
            typeof value === 'string' && /^-?\d+\.\d+$/u.test(value)
              ? value.replace(/\.?0+$/u, '')
              : value,
          ] as const,
      )
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
