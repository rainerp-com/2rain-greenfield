/**
 * ROLE-SHARED-1: a customer or supplier added, or its name, contact text or
 * address corrected, by a person whose role holds the tick for it in the
 * company the page names. Every write is the ordinary operation through the
 * operation gateway, which lets this one through by the tick alone, for that
 * company; the database asks the tick, the fields and "does another company
 * use it" again in the transaction (`role_party_press`, migration 0353).
 */
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import {
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { strippedNameSql } from './record-merge-alike.js';
import {
  withRecordWriterChildRequest,
  writeTogether,
} from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
/** How many of the contacts with the same name are read and named. */
const ALIKE_SHOWN = 5;
const quoted = (name: string) => '"' + name.replaceAll('"', '""') + '"';

export const PARTY_ADDRESS_PARTS = [
  'label',
  'recipient',
  'street',
  'city',
  'region',
  'postal_code',
  'country',
] as const;
type AddressPart = (typeof PARTY_ADDRESS_PARTS)[number];
export type PartyAddress = Readonly<Record<AddressPart, string>>;

export interface PressCompany {
  readonly companyId: string;
  readonly code: string;
  readonly name: string;
}
export interface AlikeParty {
  readonly recordId: string;
  readonly name: string;
  readonly number: string;
  readonly contact: string;
}
/** A contact as the correcting page starts from it. */
export interface PartyStanding extends AlikeParty {
  readonly revision: number;
  readonly addresses: readonly (PartyAddress & {
    readonly recordId: string;
    readonly revision: number;
  })[];
}
export type PartyPressRefusal =
  | 'denied'
  | 'field'
  | 'kind'
  | 'email'
  | 'usedElsewhere'
  | 'changed'
  | 'numberTaken';
export type PartyPressAnswer =
  | { readonly kind: 'done'; readonly recordId: string }
  /** The same name stands there already; `seen` goes back with the next yes. */
  | {
      readonly kind: 'alike';
      readonly alike: readonly AlikeParty[];
      readonly seen: string;
    }
  | { readonly kind: 'refused'; readonly reason: PartyPressRefusal };

interface PartyPress {
  readonly companyId: string;
  /** The form's own: the same form sent twice writes once. */
  readonly key: string;
  readonly name: string;
  readonly contact: string;
  /** What the person was shown as standing there already. */
  readonly seen: string | null;
}
export interface PartyAdd extends PartyPress {
  readonly number: string;
  readonly kinds: readonly ('customer' | 'supplier')[];
  readonly address: PartyAddress | null;
}
export interface PartyCorrect extends PartyPress {
  readonly recordId: string;
  readonly revision: number;
  readonly address:
    | (PartyAddress & {
        /** Null: one more address. */
        readonly recordId: string | null;
        readonly revision: number;
      })
    | null;
}

export interface RolePartyPressGateway {
  /** The companies this person may press for; empty: no tick, no page. */
  companies(view: RequestRuntimeView): Promise<readonly PressCompany[]>;
  standing(
    view: RequestRuntimeView,
    recordId: string,
  ): Promise<PartyStanding | null>;
  /** Null: it is not this company's alone. Else what stays as it is: `contact`
   * where the design sends emails to that field. Asked again at the press. */
  correctable(
    view: RequestRuntimeView,
    companyId: string,
    recordId: string,
  ): Promise<{
    readonly keepsName: boolean;
    readonly keepsContact: boolean;
  } | null>;
  add(view: RequestRuntimeView, press: PartyAdd): Promise<PartyPressAnswer>;
  correct(
    view: RequestRuntimeView,
    press: PartyCorrect,
  ): Promise<PartyPressAnswer>;
}

const seenOf = (ids: readonly string[]) =>
  createHash('sha256')
    .update('northstar.role-party-alike/v1\0' + [...ids].sort().join())
    .digest('hex');

/** A record type's own reads and operations bear its name and what they do. */
const ownOf = (
  namespace: string,
  of: 'operation' | 'query',
  type: string,
  verb: 'create' | 'update' | 'get' | 'list',
) => `${namespace}:${of}.${type}_${verb}`;

/** A refusal of the write in this page's words; null raises it. */
function pressRefusal(error: unknown): PartyPressRefusal | null {
  for (let e: unknown = error, depth = 0; e && depth < 5; depth++) {
    if (e instanceof ModuleRuntimeInterpreterError) {
      if (e.code === 'MODULE_ROLE_PRESS_REFUSED')
        return e.message.split('.')[1] as PartyPressRefusal;
      if (e.code === 'MODULE_REVISION_CONFLICT') return 'changed';
      if (e.code === 'MODULE_UNIQUE_VIOLATION') return 'numberTaken';
    }
    if (
      (e as { code?: unknown }).code === 'SEMANTIC_OPERATION_POLICY_DENIED' ||
      (e as { name?: unknown }).name === 'SemanticOperationPolicyDeniedError'
    )
      return 'denied';
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}

export function createRolePartyPress(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<SemanticOperationGateway, 'invoke'>;
  readonly mediation: Pick<
    SemanticOperationMediationAuthority,
    'issueTickPress'
  >;
  readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'>;
  readonly storage: (releaseId: string) => Promise<StorageTargetPayloadV1>;
}): RolePartyPressGateway {
  const { pool, operationGateway, mediation, queryGateway } = options;
  const read = <T>(
    view: RequestRuntimeView,
    work: (client: PoolClient) => Promise<T>,
  ) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      work,
    );
  /** The contact type of this release, and its namespace; null: it has none. */
  const partyOf = async (view: RequestRuntimeView) => {
    const storage = await options.storage(view.release.releaseId);
    const entity = storage.entities.find(
      (one) =>
        one.entityId.split(':entity.')[1] === 'party' &&
        one.lifecycle === 'active',
    );
    return entity
      ? { entity, namespace: entity.entityId.split(':entity.')[0]! }
      : null;
  };
  const get = async (
    view: RequestRuntimeView,
    namespace: string,
    recordId: string,
  ) => {
    const result = await queryGateway
      .invoke(view as never, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: ownOf(namespace, 'query', 'party', 'get'),
        arguments: { recordId },
      })
      .catch((error: unknown) => {
        if (error instanceof SemanticQueryPolicyDeniedError) return null;
        throw error;
      });
    return result?.records[0] ?? null;
  };
  const text = (record: SemanticRecordDto, namespace: string, name: string) => {
    const value = record.values[`${namespace}:field.${name}`];
    return typeof value === 'string' ? value : '';
  };
  const asParty = (
    record: SemanticRecordDto,
    namespace: string,
  ): AlikeParty => ({
    recordId: record.recordId,
    name: text(record, namespace, 'party_name'),
    number: text(record, namespace, 'party_number'),
    contact: text(record, namespace, 'party_contact_summary'),
  });

  /** Live contacts whose name is the same but for how it is written, read as
   * this person: one they may not see is not named. */
  const alikeOf = async (
    view: RequestRuntimeView,
    party: NonNullable<Awaited<ReturnType<typeof partyOf>>>,
    name: string,
    except: string,
  ) => {
    const { entity, namespace } = party;
    const column = entity.columns.find(
      (one) => one.canonicalFieldId === `${namespace}:field.party_name`,
    );
    if (!column) return [];
    const id = quoted(entity.recordIdentity.column);
    const ids = await read(view, (client) =>
      withModuleRuntimeRole(
        client,
        async () =>
          (
            await client.query<{ id: string }>(
              `SELECT ${id}::text AS id FROM north_star_module.${quoted(entity.physicalTableName)}
                WHERE ${quoted(entity.archive.archivedAtColumn)} IS NULL AND ${id}<>$2::uuid
                  AND ${strippedNameSql(quoted(column.physicalName) + '::text')}=${strippedNameSql('$1::text')}
                ORDER BY 1 LIMIT ${String(ALIKE_SHOWN)}`,
              [name, except],
            )
          ).rows,
      ),
    );
    const shown: AlikeParty[] = [];
    for (const one of ids) {
      const record = await get(view, namespace, one.id);
      if (record) shown.push(asParty(record, namespace));
    }
    return shown;
  };

  /** Every write of one press together, each for the company it names. */
  const write = async (
    view: RequestRuntimeView,
    press: PartyPress,
    writes: readonly {
      readonly part: string;
      readonly operationId: string;
      readonly input: ImmutableJsonValue;
    }[],
  ) =>
    writeTogether(pool, trustedContextForRequestRuntimeView(view), async () => {
      for (const { part, operationId, input } of writes)
        await withRecordWriterChildRequest(view, async (child) => {
          const done = await operationGateway.invoke(
            child as never,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              idempotencyKey: openedRecordKey(press.key, part),
              confirmationGrant: null,
            },
            mediation.issueTickPress(child as never, press.companyId),
          );
          if (done.outcome !== 'succeeded')
            throw new Error('The contact could not be saved.');
        });
    });
  const values = (
    namespace: string,
    entries: Readonly<Record<string, string>>,
  ) =>
    Object.fromEntries(
      Object.entries(entries).map(([name, value]) => [
        `${namespace}:field.${name}`,
        value.trim() === '' ? null : value.trim(),
      ]),
    );
  const filled = (namespace: string, entries: Record<string, string>) =>
    Object.fromEntries(
      Object.entries(values(namespace, entries)).filter(
        ([, value]) => value !== null,
      ),
    );
  const addressValues = (address: PartyAddress) =>
    Object.fromEntries(
      PARTY_ADDRESS_PARTS.map((part) => [
        `party_address_${part}`,
        address[part],
      ]),
    );
  const told = (error: unknown): PartyPressAnswer => {
    const reason = pressRefusal(error);
    if (!reason) throw error;
    return { kind: 'refused', reason };
  };

  return Object.freeze({
    companies: async (view) =>
      (
        await read(view, (client) =>
          client.query<{ company: string; code: string; name: string }>(
            "SELECT company::text,code,name FROM platform.role_press_companies('addParties')",
          ),
        )
      ).rows.map((row) => ({
        companyId: row.company,
        code: row.code,
        name: row.name,
      })),
    async standing(view, recordId) {
      const party = await partyOf(view);
      if (!party || !UUID.test(recordId)) return null;
      const { namespace } = party;
      const record = await get(view, namespace, recordId);
      if (!record || record.archived) return null;
      const { records } = await queryGateway.invoke(view as never, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: ownOf(namespace, 'query', 'party_address', 'list'),
        arguments: {
          includeArchived: false,
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor: null,
            pageSize: 50,
            search: '',
            matchMode: 'substring',
            sort: [],
            relationLabels: [],
            parentScope: {
              relationId: `${namespace}:relation.party_address_party`,
              recordId,
            },
          },
        },
      });
      return {
        ...asParty(record, namespace),
        revision: record.revision,
        addresses: records.map((one) => ({
          recordId: one.recordId,
          revision: one.revision,
          ...(Object.fromEntries(
            PARTY_ADDRESS_PARTS.map((part) => [
              part,
              text(one, namespace, `party_address_${part}`),
            ]),
          ) as PartyAddress),
        })),
      };
    },
    async correctable(view, companyId, recordId) {
      const { rows } = await read(view, (client) =>
        client.query<{ may: { kept: string[] } | null }>(
          'SELECT platform.role_party_correctable($1,$2) AS may',
          [companyId, recordId],
        ),
      );
      const kept = rows[0]!.may?.kept;
      const keeps = (name: string) =>
        kept!.some((id) => id.split(':field.')[1] === name);
      return kept
        ? {
            keepsName: keeps('party_name'),
            keepsContact: keeps('party_contact_summary'),
          }
        : null;
    },
    async add(view, press) {
      const party = await partyOf(view);
      if (!party) return { kind: 'refused', reason: 'denied' };
      const { namespace } = party;
      const recordId = openedRecordKey(press.key, 'record');
      const alike = await alikeOf(view, party, press.name, recordId);
      const seen = seenOf(alike.map((one) => one.recordId));
      if (alike.length && press.seen !== seen)
        return { kind: 'alike', alike, seen };
      try {
        await write(view, press, [
          {
            part: 'party',
            operationId: ownOf(namespace, 'operation', 'party', 'create'),
            input: {
              recordId,
              values: filled(namespace, {
                party_number: press.number,
                party_name: press.name,
                party_contact_summary: press.contact,
              }),
              relations: {},
            },
          },
          ...press.kinds.map((kind) => ({
            part: 'kind-' + kind,
            operationId: ownOf(namespace, 'operation', 'party_role', 'create'),
            input: {
              recordId: openedRecordKey(press.key, 'kind-record-' + kind),
              values: {
                [`${namespace}:field.party_role_kind`]: `${namespace}:option.${kind}`,
                [`${namespace}:field.party_role_status`]: `${namespace}:option.active`,
              },
              relations: {
                [`${namespace}:relation.party_role_party`]: recordId,
              },
            },
          })),
          ...(press.address
            ? [
                {
                  part: 'address',
                  operationId: ownOf(
                    namespace,
                    'operation',
                    'party_address',
                    'create',
                  ),
                  input: {
                    recordId: openedRecordKey(press.key, 'address-record'),
                    values: filled(namespace, addressValues(press.address)),
                    relations: {
                      [`${namespace}:relation.party_address_party`]: recordId,
                    },
                  },
                },
              ]
            : []),
        ]);
      } catch (error) {
        return told(error);
      }
      return { kind: 'done', recordId };
    },
    async correct(view, press) {
      const party = await partyOf(view);
      const now = party && (await this.standing(view, press.recordId));
      if (!party || !now) return { kind: 'refused', reason: 'denied' };
      const { namespace } = party;
      const patch = {
        ...(press.name !== now.name ? { party_name: press.name } : {}),
        ...(press.contact !== now.contact
          ? { party_contact_summary: press.contact }
          : {}),
      };
      const named = 'party_name' in patch;
      const alike = named
        ? await alikeOf(view, party, press.name, press.recordId)
        : [];
      const seen = seenOf(alike.map((one) => one.recordId));
      if (alike.length && press.seen !== seen)
        return { kind: 'alike', alike, seen };
      const { address } = press;
      try {
        await write(view, press, [
          ...(Object.keys(patch).length
            ? [
                {
                  part: 'party',
                  operationId: ownOf(namespace, 'operation', 'party', 'update'),
                  input: {
                    recordId: press.recordId,
                    expectedRevision: press.revision,
                    patch: values(namespace, patch),
                  },
                },
              ]
            : []),
          ...(address
            ? [
                address.recordId
                  ? {
                      part: 'address',
                      operationId: ownOf(
                        namespace,
                        'operation',
                        'party_address',
                        'update',
                      ),
                      input: {
                        recordId: address.recordId,
                        expectedRevision: address.revision,
                        patch: values(namespace, addressValues(address)),
                      },
                    }
                  : {
                      part: 'address',
                      operationId: ownOf(
                        namespace,
                        'operation',
                        'party_address',
                        'create',
                      ),
                      input: {
                        recordId: openedRecordKey(press.key, 'address-record'),
                        values: filled(namespace, addressValues(address)),
                        relations: {
                          [`${namespace}:relation.party_address_party`]:
                            press.recordId,
                        },
                      },
                    },
              ]
            : []),
        ]);
      } catch (error) {
        return told(error);
      }
      return { kind: 'done', recordId: press.recordId };
    },
  } satisfies RolePartyPressGateway);
}
