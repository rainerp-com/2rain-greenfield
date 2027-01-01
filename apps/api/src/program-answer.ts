import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';

import type { Pool } from 'pg';
import { z } from 'zod';

import {
  absentId,
  absentIn,
  judgeAbsent,
} from '../../../packages/canonical-model/src/absent-values.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '@north-star/postgres-provider/inventory-provider-error-mappings';
import { INVENTORY_WRITE_INVARIANTS } from '@north-star/postgres-provider/inventory-write-invariants';
import {
  StandingWishListSchema,
  type StandingWish,
} from '../../../packages/canonical-model/src/standing-wish.js';
import { ObservabilityMetrics } from '../../../packages/observability/src/index.js';
import {
  ReadSnapshotPolicyChangedError,
  withReadSnapshot,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from '../../../packages/postgres-provider/src/request-context.js';
import {
  columnsNotGiven,
  fieldsClosed,
  listOf,
  type Design,
  type FieldsSigned,
} from '../../../packages/postgres-provider/src/program-lists.js';
import { PostgresRequestRuntimeViewService } from '../../../packages/postgres-provider/src/request-runtime-view-service.js';
import {
  composeServingGateways,
  loadServingRelease,
  readVerifiedServing,
} from '../../../packages/postgres-provider/src/serving-gateways.js';
import {
  PASS_HEADER,
  PROGRAM_ANSWER_BYTES,
  PROGRAM_CALL_BYTES,
  PROGRAM_WRITES,
  programPart,
  programRequestDigest,
  type ProgramRefusal,
} from '../../../packages/runtime/src/program-call.js';
import {
  AuthenticatedRequestEntryAdapter,
  AuthenticationRequiredError,
  type TrustedRequestContext,
} from '../../../packages/runtime/src/request-context.js';
import { operationFaultOf } from '../../../packages/runtime/src/operation-fault.js';
import { requestDeadline } from '../../../packages/runtime/src/request-deadline.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type RegisteredOperationDefinition,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import {
  NoSuchRegisteredQueryError,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from './erp-capabilities.js';
import { readBounded, sendJson, sendRefusal } from './program-door.js';

/**
 * DOOR-1: the process that answers a company's programs. It is not on the
 * internet: the front hands calls on to it over a local socket, each with a pass
 * that the database made. It takes the pass once, learns from the database whose
 * call it is, and asks the ordinary gateways as that program. Its login leaves no
 * trail row, no yes and no approval in a person's name (0469).
 *
 * Nothing starts it, as nothing starts the front. It reads one page of one list,
 * and does one act that the design lets an app do alone (DOOR-2): the database
 * says how the act stands, the ordinary gateway works it out, and the database
 * asks everything again and writes.
 */
export interface ProgramAnswerOptions {
  /** Logged in as `north_star_program`, at most eight of its ten connections. */
  readonly pool: Pool;
  /** The same login, two connections: a refusal is written at once, and not
   * undone with the page that was refused. */
  readonly evidencePool: Pool;
}

/** Some calls need a second connection while they hold one. */
const CALLS_AT_ONCE = 4;
const MOST_WAITING = 16;
const PAGE = 200;
const LIST_ID = /^[a-z0-9.:_-]{1,200}$/u;
/** The app's own word for one act: sent again, it is the same act. */
const ACT_KEY = /^[!-~]{8,200}$/u;
const RECORD_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

interface Call {
  readonly tenant_id: string;
  readonly environment_id: string;
  readonly company_id: string;
  readonly connection_id: string;
  readonly principal_id: string;
  readonly handle: string;
  readonly milliseconds: number;
}

type RefusedAs =
  | 'malformed'
  | 'notAllowed'
  | 'failed'
  | 'off'
  | 'tooManyToday'
  | 'tooManyAsks';
class Refused extends Error {
  constructor(
    readonly refusal: ProgramRefusal,
    readonly code: RefusedAs,
    /** One that the app may write. */
    readonly field?: string,
    readonly says?: string,
  ) {
    super(refusal);
  }
}

interface ListAsked {
  readonly list: string;
  readonly after: string | null;
  readonly most: number;
}

/** What may be asked, and not one name more: a company is never among them. */
export function readListAsked(body: Uint8Array): ListAsked | null {
  let asked: unknown;
  try {
    asked = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
  } catch {
    return null;
  }
  if (typeof asked !== 'object' || asked === null || Array.isArray(asked))
    return null;
  const {
    list,
    after = null,
    most = PAGE,
    ...more
  } = asked as Record<string, unknown>;
  return Object.keys(more).length === 0 &&
    typeof list === 'string' &&
    LIST_ID.test(list) &&
    (after === null || (typeof after === 'string' && RECORD_ID.test(after))) &&
    typeof most === 'number' &&
    Number.isInteger(most) &&
    most >= 1 &&
    most <= PAGE
    ? { list, after, most }
    : null;
}

interface ActAsked {
  readonly act: string;
  readonly key: string;
  /** Absent: it makes one. */
  readonly record: { readonly id: string; readonly revision: number } | null;
  readonly values: Readonly<Record<string, ImmutableJsonValue>>;
  readonly links: Readonly<Record<string, string>>;
  /** Its own words to the person it asks; never with an act it does itself. */
  readonly says: string | null;
}
/** The most that an app may write to whoever it asks. */
const MOST_SAID = 300;

/** An act as an app sends it. Whose company, who it is and who says yes are never
 * among it, and an unknown name is refused rather than dropped. */
export function readActAsked(body: Uint8Array, asks = false): ActAsked | null {
  let asked: unknown;
  try {
    asked = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
  } catch {
    return null;
  }
  const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  if (!isObject(asked)) return null;
  const {
    act,
    key,
    record,
    revision,
    values = {},
    links = {},
    says,
    ...more
  } = asked;
  return Object.keys(more).length === 0 &&
    typeof act === 'string' &&
    LIST_ID.test(act) &&
    typeof key === 'string' &&
    ACT_KEY.test(key) &&
    isObject(values) &&
    Object.values(values).every(
      (value) =>
        value === null ||
        ['string', 'number', 'boolean'].includes(typeof value),
    ) &&
    (says === undefined ||
      (asks &&
        typeof says === 'string' &&
        says.trim() !== '' &&
        says.length <= MOST_SAID)) &&
    isObject(links) &&
    Object.values(links).every(
      (id) => typeof id === 'string' && RECORD_ID.test(id),
    ) &&
    (record === undefined
      ? revision === undefined
      : typeof record === 'string' &&
        RECORD_ID.test(record) &&
        typeof revision === 'number' &&
        Number.isSafeInteger(revision) &&
        revision >= 1)
    ? {
        act,
        key,
        record:
          record === undefined
            ? null
            : { id: record as string, revision: revision as number },
        values: values as Record<string, ImmutableJsonValue>,
        links: links as Record<string, string>,
        says: says === undefined ? null : (says as string).trim(),
      }
    : null;
}

/** A question of its own: all of them, one, or one to take back. */
interface OwnAsk {
  readonly ask: string | null;
  readonly key: string | null;
}
export function readOwnAsk(
  body: Uint8Array,
  takesBack: boolean,
): OwnAsk | null {
  let asked: unknown;
  try {
    asked = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
  } catch {
    return null;
  }
  if (typeof asked !== 'object' || asked === null || Array.isArray(asked))
    return null;
  const { ask = null, key = null, ...more } = asked as Record<string, unknown>;
  return Object.keys(more).length === 0 &&
    (ask === null || (typeof ask === 'string' && RECORD_ID.test(ask))) &&
    (takesBack
      ? ask !== null && typeof key === 'string' && ACT_KEY.test(key)
      : key === null)
    ? { ask: ask as string | null, key: key as string | null }
    : null;
}

/** STANDING-YES-1: what it would like to do by itself. All of it each time; none takes
 * back what it said before. */
interface WishesSaid {
  readonly wishes: readonly StandingWish[];
}
export function readWishes(body: Uint8Array): WishesSaid | null {
  try {
    return (
      z
        .strictObject({ wishes: StandingWishListSchema })
        .safeParse(
          JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)),
        ).data ?? null
    );
  } catch {
    return null;
  }
}

/** An ID that is the same for the same words, and says nothing of them. */
function idOf(...words: readonly string[]): string {
  const hex = createHash('sha256').update(JSON.stringify(words)).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function createProgramAnswer(options: ProgramAnswerOptions): Server {
  const { pool, evidencePool } = options;
  const metrics = new ObservabilityMetrics();
  /** One for the process: it keeps the releases it has read. */
  const views = new PostgresRequestRuntimeViewService(pool);
  /** Whose call this is, for a release that has to be read for it. */
  const calling = new AsyncLocalStorage<TrustedRequestContext>();
  const load = (releaseId: Parameters<typeof loadServingRelease>[2]) =>
    loadServingRelease(pool, calling.getStore()!, releaseId);
  type Gateways = ReturnType<typeof composeServingGateways> & {
    readonly closedFields: (
      view: RequestRuntimeView,
      entityId: string,
    ) => Promise<ReadonlySet<string>>;
  };
  const composed = new Map<string, Promise<Gateways>>();
  // One set for each customer. What it keeps is releases, never a record or a
  // right; whose call it is comes with each request.
  const gatewaysFor = (context: TrustedRequestContext): Promise<Gateways> => {
    const key = `${context.tenantId}:${context.environmentId}`;
    const held = composed.get(key);
    if (held) return held;
    const made = (async () => {
      const live = await readVerifiedServing(pool, context);
      if (!live) throw new Refused('notNow', 'failed');
      const release = await load(live.releaseId);
      const gateways = composeServingGateways(
        pool,
        evidencePool,
        context,
        release,
        metrics,
        {
          loadRelease: load,
          storedValuesOnly: true,
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        },
      );
      return { ...gateways, closedFields: closedFieldsOf(pool, load, release) };
    })();
    composed.set(key, made);
    made.catch(() => composed.delete(key));
    return made;
  };

  const entryOf = (call: Call, digest: Buffer) =>
    new AuthenticatedRequestEntryAdapter(async () => ({
      tenantId: call.tenant_id,
      environmentId: call.environment_id,
      principalId: call.principal_id,
      program: {
        connectionId: call.connection_id,
        companyId: call.company_id,
        handle: call.handle,
        requestDigest: digest.toString('hex'),
      },
    }));
  const doAct = async (call: Call, digest: Buffer, asked: ActAsked) => {
    const entry = entryOf(call, digest);
    const { act, key, record } = asked;
    const result = await calling.run(await entry.enter({}), async () => {
      const { policy, operationGateway, operationMediation, closedFields } =
        await gatewaysFor(calling.getStore()!);
      return new AuthenticatedRequestRuntimeEntryAdapter(
        entry,
        views,
        policy,
      ).run({}, async (view) => {
        // Asked before anything of the record or of the key.
        const stand = await withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          async (client) =>
            (
              await client.query<{ stand: ActStand | null }>(
                'SELECT platform.program_act_stand($1) AS stand',
                [act],
              )
            ).rows[0]?.stand ?? null,
        );
        if (!stand) throw new Refused('notHere', 'notAllowed');
        const { values, links } = await withoutAway(
          operationOf(view, act),
          asked,
          (entityId) => closedFields(view, entityId),
        );
        if (
          stand.stand !== 'does' ||
          [...Object.keys(values), ...Object.keys(links)].some(
            (id) => !stand.may.includes(id),
          )
        )
          throw new Refused('needsAPerson', 'notAllowed');
        if (stand.makes !== (record === null) || (record && hasAny(links)))
          throw new Refused('malformed', 'malformed');
        return operationGateway
          .invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId: act,
              confirmationGrant: null,
              // Of this app and this act alone: another app's key is another one.
              idempotencyKey: idOf('key', call.connection_id, act, key),
              input: record
                ? {
                    recordId: record.id,
                    expectedRevision: record.revision,
                    patch: values,
                  }
                : {
                    recordId: idOf('record', call.connection_id, act, key),
                    legalEntityId: call.company_id,
                    values,
                    relations: links,
                  },
            },
            operationMediation.issueInvocation(view, 'API'),
          )
          .catch((error: unknown) => {
            throw (
              actRefusal(error, stand.may) ??
              (operationFaultOf(error) === 'unknown'
                ? new Refused('unknown', 'failed')
                : error)
            );
          });
      });
    });
    const { readBack } = result;
    if (result.outcome !== 'succeeded' || !readBack)
      throw new Refused('failed', 'failed');
    return JSON.stringify({
      act,
      record: readBack.recordId,
      revision: readBack.revision,
    });
  };

  /** One statement as this call; a refusal of ours in it is told by its name. */
  const asCall = async <T extends object>(
    call: Call,
    digest: Buffer,
    run: (
      view: RequestRuntimeView,
      query: (
        text: string,
        values: readonly unknown[],
      ) => Promise<readonly T[]>,
    ) => Promise<string>,
  ) => {
    const entry = entryOf(call, digest);
    return calling.run(await entry.enter({}), async () => {
      const { policy } = await gatewaysFor(calling.getStore()!);
      return new AuthenticatedRequestRuntimeEntryAdapter(
        entry,
        views,
        policy,
      ).run({}, (view) =>
        run(view, (text, values) =>
          withTrustedRequestTransaction(
            pool,
            trustedContextForRequestRuntimeView(view),
            async (client) => (await client.query<T>(text, [...values])).rows,
            'read committed',
          ),
        ),
      );
    });
  };
  /** Puts the act in the list of what waits for a person. Nothing is worked out
   * here: whoever opens it reads what the platform makes of it by then. */
  const askFor = (call: Call, digest: Buffer, asked: ActAsked) =>
    asCall<{ said: AskSaid }>(call, digest, async (view, query) => {
      const { act, key, record, says } = asked;
      const { closedFields } = await gatewaysFor(calling.getStore()!);
      const operation = operationOf(view, act);
      const stand = (
        await withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          async (client) =>
            (
              await client.query<{ stand: ActStand | null }>(
                'SELECT platform.program_act_stand($1) AS stand',
                [act],
              )
            ).rows,
        )
      )[0]?.stand;
      if (!stand || !operation) throw new Refused('notHere', 'notAllowed');
      const closedOf = (entityId: string) => closedFields(view, entityId);
      const { values, links } = await withoutAway(operation, asked, closedOf);
      const wrong = await wrongInAsk(
        operation,
        { ...asked, values, links },
        closedOf,
      );
      if (wrong !== null)
        throw new Refused('wrongValue', 'malformed', wrong || undefined);
      const { said } = (
        await query(
          'SELECT platform.program_ask_open($1,$2,$3,$4,$5,$6,$7) AS said',
          [
            act,
            idOf('ask', call.connection_id, key),
            record?.id ?? null,
            record?.revision ?? null,
            JSON.stringify(values),
            JSON.stringify(links),
            says,
          ],
        )
      )[0]!;
      if (said.how !== 'asked') throw new Refused(...NOT_ASKED[said.how]);
      return JSON.stringify({ ask: said.ask, stands: ASK_STANDS[said.stands] });
    });
  const ownAsks = (call: Call, digest: Buffer, { ask }: OwnAsk) =>
    asCall<{
      ask: string;
      act: string;
      stands: AskStatus;
      record: string | null;
      asked_at: Date;
      until_at: Date;
      at_once: boolean;
    }>(call, digest, async (_view, query) => {
      const rows = await query('SELECT * FROM platform.program_asks($1)', [
        ask,
      ]);
      if (ask !== null && !rows.length)
        throw new Refused('notHere', 'notAllowed');
      return JSON.stringify({
        asks: rows.map((one) => ({
          ask: one.ask,
          act: one.act,
          stands: ASK_STANDS[one.stands],
          ...(one.at_once && { atOnce: true }),
          ...(one.record && { record: one.record }),
          asked: one.asked_at.toISOString(),
          until: one.until_at.toISOString(),
        })),
      });
    });
  const sayWishes = (call: Call, digest: Buffer, { wishes }: WishesSaid) =>
    asCall<{ said: boolean }>(call, digest, async (_view, query) => {
      const { said } = (
        await query('SELECT platform.program_wishes_say($1) AS said', [
          JSON.stringify(wishes),
        ])
      )[0]!;
      if (!said) throw new Refused('notHere', 'notAllowed');
      return JSON.stringify({ wishes: wishes.map(({ act }) => act) });
    });
  const takeBack = (call: Call, digest: Buffer, { ask, key }: OwnAsk) =>
    asCall<{ said: AskStatus | 'sameKey' | null }>(
      call,
      digest,
      async (_view, query) => {
        const { said } = (
          await query('SELECT platform.program_ask_withdraw($1,$2) AS said', [
            ask,
            idOf('withdraw', call.connection_id, key!),
          ])
        )[0]!;
        if (said === null) throw new Refused('notHere', 'notAllowed');
        if (said === 'sameKey') throw new Refused('sameKey', 'malformed');
        return JSON.stringify({ ask, stands: ASK_STANDS[said] });
      },
    );

  const readList = async (call: Call, digest: Buffer, asked: ListAsked) => {
    const entry = entryOf(call, digest);
    // The whole of the call, a release that has to be read for it included, is
    // done as this call.
    const { records, most, notGiven } = await calling.run(
      await entry.enter({}),
      async () => {
        const { policy, queryGateway, closedFields } = await gatewaysFor(
          calling.getStore()!,
        );
        return withReadSnapshot(pool, () =>
          new AuthenticatedRequestRuntimeEntryAdapter(entry, views, policy).run(
            {},
            async (view) => {
              const definition = listOf(view, asked.list);
              if (!definition) throw new Refused('notHere', 'notAllowed');
              const most = Math.min(asked.most, definition.maximumResultCount);
              const result = await queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: asked.list,
                arguments: {
                  includeArchived: false,
                  limit: most,
                  ...(asked.after === null
                    ? {}
                    : { afterRecordId: asked.after }),
                  // The connection says which company, never the call.
                  ...(definition.companyParameter === null
                    ? {}
                    : { [definition.companyParameter]: call.company_id }),
                },
              });
              const closed = await closedFields(view, definition.entityId);
              const records = result.records.map((record) =>
                without(record, closed),
              );
              return {
                records,
                most,
                notGiven: columnsNotGiven(view, asked.list, records, closed),
              };
            },
          ),
        );
      },
    );
    return JSON.stringify({
      list: asked.list,
      // Named one by one: what a page of ours is told beside them is not here.
      records: records.map((record) => ({
        id: record.recordId,
        revision: record.revision,
        values: record.values,
        ...(record.withheldFieldIds?.length
          ? { withheld: record.withheldFieldIds }
          : {}),
      })),
      // Never an empty value for one of these, and never a zero.
      ...(notGiven.length ? { notGiven } : {}),
      next:
        records.length === most ? records[records.length - 1]!.recordId : null,
    });
  };

  const turns = callTurns(CALLS_AT_ONCE, MOST_WAITING);
  const answer = async (
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> => {
    const pass = request.headers[PASS_HEADER];
    if (request.method !== 'POST' || typeof pass !== 'string')
      return sendRefusal(response, 'notAccepted');
    const body = await readBounded(request, PROGRAM_CALL_BYTES);
    const digest = programRequestDigest('POST', request.url ?? '', body);
    const done = await turns.take();
    if (!done) return sendRefusal(response, 'tooMany', 1);
    try {
      // One statement, so a transaction of its own that is over before any work.
      const call = (
        await pool.query<Call>(
          'SELECT * FROM platform.connection_pass_take($1,$2)',
          [pass, digest],
        )
      ).rows[0];
      if (!call) return sendRefusal(response, 'notAccepted');
      let refused: Refused | null = null;
      let said = '';
      const what = readCall(programPart(request.url), body);
      try {
        if (!what) throw new Refused('malformed', 'malformed');
        const end = performance.now() + call.milliseconds;
        said = await requestDeadline.run(
          () => Math.max(1, Math.floor(end - performance.now())),
          () => {
            switch (what.part) {
              case 'do':
                return doAct(call, digest, what.asked);
              case 'ask':
                return askFor(call, digest, what.asked);
              case 'asks':
                return ownAsks(call, digest, what.asked);
              case 'withdraw':
                return takeBack(call, digest, what.asked);
              case 'wishes':
                return sayWishes(call, digest, what.asked);
              case 'list':
                return readList(call, digest, what.asked);
            }
          },
        );
        if (Buffer.byteLength(said) > PROGRAM_ANSWER_BYTES)
          throw new Refused('answerTooLarge', 'failed');
      } catch (error) {
        refused = refusalOf(error);
      }
      // Told before the answer goes: a call that is answered is over.
      await pool.query('SELECT platform.connection_call_close($1,$2,$3)', [
        call.handle,
        refused?.code ?? null,
        what &&
          ('act' in what.asked
            ? what.asked.act
            : 'list' in what.asked
              ? what.asked.list
              : null),
      ]);
      if (refused)
        sendRefusal(
          response,
          refused.refusal,
          undefined,
          refused.field,
          refused.says,
        );
      else sendJson(response, 200, said);
    } finally {
      done();
    }
  };
  return createServer((request, response) => {
    answer(request, response).catch(() => {
      if (response.headersSent) response.destroy();
      // The act was over and only its answer is missing, or it was not begun.
      else
        sendRefusal(
          response,
          PROGRAM_WRITES.has(programPart(request.url)) ? 'unknown' : 'failed',
        );
    });
  });
}

type WhatIsAsked =
  | { readonly part: 'do' | 'ask'; readonly asked: ActAsked }
  | { readonly part: 'asks' | 'withdraw'; readonly asked: OwnAsk }
  | { readonly part: 'wishes'; readonly asked: WishesSaid }
  | { readonly part: 'list'; readonly asked: ListAsked };
/** What a call wants, by the end of its address; null: nothing that is here. */
function readCall(part: string, body: Uint8Array): WhatIsAsked | null {
  if (part === 'do' || part === 'ask') {
    const asked = readActAsked(body, part === 'ask');
    return asked && { part, asked };
  }
  if (part === 'asks' || part === 'withdraw') {
    const asked = readOwnAsk(body, part === 'withdraw');
    return asked && { part, asked };
  }
  if (part === 'wishes') {
    const asked = readWishes(body);
    return asked && { part, asked };
  }
  const asked = part === 'list' ? readListAsked(body) : null;
  return asked && { part: 'list', asked };
}

type AskStatus = 'open' | 'done' | 'declined' | 'withdrawn' | 'lapsed';
/** How a question stands, as an app reads it: not who answered, nor why not. */
const ASK_STANDS: Readonly<Record<AskStatus, string>> = {
  open: 'waits',
  done: 'done',
  declined: 'declined',
  withdrawn: 'withdrawn',
  lapsed: 'lapsed',
};
type AskSaid =
  | { readonly how: 'asked'; readonly ask: string; readonly stands: AskStatus }
  | { readonly how: NotAsked };
type NotAsked =
  'notHere' | 'sameKey' | 'malformed' | 'changed' | 'nobodyMay' | 'tooManyAsks';
const NOT_ASKED: Readonly<
  Record<NotAsked, readonly [ProgramRefusal, RefusedAs]>
> = {
  notHere: ['notHere', 'notAllowed'],
  sameKey: ['sameKey', 'malformed'],
  malformed: ['malformed', 'malformed'],
  changed: ['changed', 'malformed'],
  nobodyMay: ['nobodyMay', 'notAllowed'],
  tooManyAsks: ['tooManyAsks', 'tooManyAsks'],
};
const operationOf = (view: RequestRuntimeView, act: string) =>
  parsePinnedOperationCatalog(view.projections.operation.payload).find(
    ({ operationId, lifecycle }) =>
      operationId === act && lifecycle === 'active',
  );
/** PARTS-1: what an app sends, without the fillers the program writes anyway. What
 * belongs to a part that the company put away is refused by name; of a field that
 * this app is not shown nothing is told, and the general answer follows. */
async function withoutAway(
  operation: RegisteredOperationDefinition | undefined,
  { record, values, links }: ActAsked,
  closedOf: (entityId: string) => Promise<ReadonlySet<string>>,
): Promise<Pick<ActAsked, 'values' | 'links'>> {
  const absent = absentIn(operation?.inputContract);
  const sent: Record<string, ImmutableJsonValue> = { ...values, ...links };
  const named = absent.filter((one) => Object.hasOwn(sent, absentId(one)));
  const { entity } = (operation?.effect ?? {}) as {
    readonly entity?: { readonly targetId: string };
  };
  if (!entity || !named.length) return { values, links };
  const closed = await closedOf(entity.targetId);
  const kept = { ...values };
  for (const one of named) {
    const id = absentId(one);
    if (closed.has(id)) continue;
    const judged = judgeAbsent(one, sent[id], record ? 'edit' : 'new');
    if (judged === 'asSent') continue;
    if ('refused' in judged)
      throw new Refused('partAway', 'malformed', id, judged.refused);
    Reflect.deleteProperty(kept, id);
  }
  return { values: kept, links };
}
/** What cannot be meant in an ask, before a person is asked: a field that this
 * act does not write or that this app is not shown, a value of another kind, a link
 * that is none. The field, or '' where naming it would tell something; null:
 * nothing. What the company's rules say of it is known at the review. */
async function wrongInAsk(
  operation: RegisteredOperationDefinition,
  { record, values, links }: ActAsked,
  closedOf: (entityId: string) => Promise<ReadonlySet<string>>,
): Promise<string | null> {
  const { effect, inputContract } = operation;
  const writes =
    effect.kind === 'createRecordEffect' ||
    effect.kind === 'updateRecordEffect';
  if (!writes || !inputContract)
    return hasAny(values) || hasAny(links) ? '' : null;
  const assigned = new Set(
    inputContract.assignedFields?.map(({ fieldId }) => fieldId),
  );
  const fields = new Map(
    inputContract.fields.flatMap((field) =>
      assigned.has(field.fieldId) ? [] : [[field.fieldId, field] as const],
    ),
  );
  const closed = await closedOf(effect.entity.targetId);
  for (const [id, value] of Object.entries(values)) {
    const field = fields.get(id);
    if (!field || closed.has(id)) return '';
    if (value === null ? field.required : !ofItsKind(field.fieldKind, value))
      return id;
  }
  const relations = new Set(
    inputContract.relationInputs.map(({ relationId }) => relationId),
  );
  if (record ? hasAny(links) || !hasAny(values) : false) return '';
  if (Object.keys(links).some((id) => !relations.has(id))) return '';
  return null;
}
/** Whether JSON of this sort can be a value of this kind of field at all. */
function ofItsKind(kind: string, value: ImmutableJsonValue): boolean {
  return kind === 'booleanFieldType'
    ? typeof value === 'boolean'
    : kind === 'integerFieldType'
      ? typeof value === 'number' || typeof value === 'string'
      : typeof value === 'string';
}

const hasAny = (value: object): boolean => Object.keys(value).length > 0;

interface ActStand {
  readonly stand: 'does' | 'asks';
  readonly makes: boolean;
  readonly may: readonly string[];
}

/** What the gateway and the database say no to, in the words an app reads. A
 * refusal of ours about a value names the field only where the app may write it. */
function actRefusal(error: unknown, may: readonly string[]): Refused | null {
  const { code, providerMetadata, subjectId } = error as {
    readonly code?: unknown;
    readonly providerMetadata?: { readonly sqlstate?: unknown } | null;
    readonly subjectId?: unknown;
  };
  if (typeof code !== 'string') return null;
  // It works with something that this login may not touch: then a person does it.
  if (providerMetadata?.sqlstate === '42501')
    return new Refused('needsAPerson', 'notAllowed');
  const known = ACT_REFUSED[code];
  if (known) return new Refused(...known);
  return /^(?:MODULE|PRICE|QUANTITY)_/u.test(code) &&
    !/_(?:CONTRACT|PROVIDER|STORAGE|ROLE|READ_BACK)_/u.test(code)
    ? new Refused(
        'wrongValue',
        'malformed',
        typeof subjectId === 'string' && may.includes(subjectId)
          ? subjectId
          : undefined,
      )
    : null;
}
const ACT_REFUSED: Readonly<
  Record<string, readonly [ProgramRefusal, RefusedAs]>
> = {
  PROGRAM_ACT_ASKS: ['needsAPerson', 'notAllowed'],
  PROGRAM_TOO_MANY_TODAY: ['tooManyToday', 'tooManyToday'],
  // It is not in its first stage any more.
  MODULE_OPERATION_PRECONDITION_REFUSED: ['needsAPerson', 'notAllowed'],
  MODULE_RECORD_NOT_FOUND: ['notHere', 'notAllowed'],
  SEMANTIC_OPERATION_POLICY_DENIED: ['notHere', 'notAllowed'],
  // PARTS-2: its company does not have that part, or it is ending there.
  MODULE_PART_AWAY: ['notHere', 'notAllowed'],
  MODULE_PART_BUSY: ['notNow', 'failed'],
  MODULE_REVISION_CONFLICT: ['changed', 'malformed'],
  MODULE_MUTATION_PRECONDITION_FAILED: ['changed', 'malformed'],
  SEMANTIC_OPERATION_IDEMPOTENCY_CONFLICT: ['sameKey', 'malformed'],
  // The design is just being changed: nothing was saved.
  MODULE_WRITE_RELEASE_MOVED: ['notNow', 'failed'],
  MODULE_WRITE_RETRYABLE: ['notNow', 'failed'],
};

function refusalOf(error: unknown): Refused {
  if (error instanceof Refused) return error;
  // Not ticked, another company's, and not there: one answer.
  if (
    error instanceof SemanticQueryPolicyDeniedError ||
    error instanceof NoSuchRegisteredQueryError
  )
    return new Refused('notHere', 'notAllowed');
  // Switched off, or its key ended, while the page was read: it is not sent.
  if (error instanceof AuthenticationRequiredError)
    return new Refused('notAccepted', 'off');
  if (error instanceof ReadSnapshotPolicyChangedError)
    return new Refused('notNow', 'failed');
  return new Refused('failed', 'failed');
}

/**
 * The fields that the owner's last yes does not cover: of a confidential class
 * and not named in it, or hidden from the app's role when it was signed, with
 * everything that would tell them. Whatever the role shows by now, they wait for
 * a new yes. The design of a release never changes, so it is read once.
 */
function closedFieldsOf(
  pool: Pool,
  load: (
    releaseId: Parameters<typeof loadServingRelease>[2],
  ) => ReturnType<typeof loadServingRelease>,
  first: Awaited<ReturnType<typeof loadServingRelease>>,
) {
  const designOf = (release: typeof first) =>
    JSON.parse(
      new TextDecoder().decode(release.normalizedDefinitionBytes),
    ) as Design;
  let held = { releaseId: first.releaseId, design: designOf(first) };
  return async (view: RequestRuntimeView, entityId: string) => {
    const releaseId = view.release.releaseId as typeof first.releaseId;
    let { design } = held;
    if (held.releaseId !== releaseId) {
      design = designOf(await load(releaseId));
      held = { releaseId, design };
    }
    const signed = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ signed: FieldsSigned | null }>(
            'SELECT platform.program_fields_signed() AS signed',
          )
        ).rows[0]?.signed,
    );
    if (!signed) throw new Refused('notHere', 'notAllowed');
    return fieldsClosed(design, signed, entityId);
  };
}
/** The record without the values of these fields, and which it had. */
function without<
  R extends {
    readonly values: Readonly<Record<string, unknown>>;
    readonly withheldFieldIds?: readonly string[];
  },
>(record: R, closed: ReadonlySet<string>): R {
  const held = Object.keys(record.values).filter((field) => closed.has(field));
  return held.length
    ? {
        ...record,
        values: Object.fromEntries(
          Object.entries(record.values).filter(([field]) => !closed.has(field)),
        ),
        withheldFieldIds: [
          ...new Set([...(record.withheldFieldIds ?? []), ...held]),
        ].sort(),
      }
    : record;
}

/** At most `most` at once and `waiting` behind them, in the order they came. */
export function callTurns(most: number, waiting: number) {
  let running = 0;
  const queue: (() => void)[] = [];
  const end = () => {
    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      const next = queue.shift();
      if (next) next();
      else running -= 1;
    };
  };
  return {
    take(): Promise<(() => void) | null> {
      if (running < most) {
        running += 1;
        return Promise.resolve(end());
      }
      if (queue.length >= waiting) return Promise.resolve(null);
      return new Promise((resolve) => queue.push(() => resolve(end())));
    },
  };
}
