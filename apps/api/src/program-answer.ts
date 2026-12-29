import { AsyncLocalStorage } from 'node:async_hooks';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';

import type { Pool } from 'pg';

import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '@north-star/postgres-provider/inventory-provider-error-mappings';
import { INVENTORY_WRITE_INVARIANTS } from '@north-star/postgres-provider/inventory-write-invariants';
import { hiddenWith } from '../../../packages/canonical-model/src/role-reads.js';
import { ObservabilityMetrics } from '../../../packages/observability/src/index.js';
import {
  ReadSnapshotPolicyChangedError,
  withReadSnapshot,
  withTrustedRequestRead,
} from '../../../packages/postgres-provider/src/request-context.js';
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
  programRequestDigest,
  type ProgramRefusal,
} from '../../../packages/runtime/src/program-call.js';
import {
  AuthenticatedRequestEntryAdapter,
  AuthenticationRequiredError,
  type TrustedRequestContext,
} from '../../../packages/runtime/src/request-context.js';
import { requestDeadline } from '../../../packages/runtime/src/request-deadline.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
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
 * trail row, no yes and no approval in a person's name (0404).
 *
 * Nothing starts it, as nothing starts the front. This slice reads one page of
 * one list; what a program may do beside that is refused by the gateways.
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

class Refused extends Error {
  constructor(
    readonly refusal: ProgramRefusal,
    readonly code: 'malformed' | 'notAllowed' | 'failed' | 'off',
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

  const readList = async (call: Call, digest: Buffer, asked: ListAsked) => {
    const entry = new AuthenticatedRequestEntryAdapter(async () => ({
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
      const asked = readListAsked(body);
      try {
        if (!asked) throw new Refused('malformed', 'malformed');
        const end = performance.now() + call.milliseconds;
        said = await requestDeadline.run(
          () => Math.max(1, Math.floor(end - performance.now())),
          () => readList(call, digest, asked),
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
        asked?.list ?? null,
      ]);
      if (refused) sendRefusal(response, refused.refusal);
      else sendJson(response, 200, said);
    } finally {
      done();
    }
  };
  return createServer((request, response) => {
    answer(request, response).catch(() => {
      if (response.headersSent) response.destroy();
      else sendRefusal(response, 'failed');
    });
  });
}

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

interface Design {
  readonly fields: readonly {
    readonly fieldId: string;
    readonly classification: string;
    readonly entity: { readonly targetId: string };
  }[];
}
interface FieldsSigned {
  readonly named: readonly string[];
  readonly hidden: readonly string[];
  readonly shown: readonly string[];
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
          await client.query<FieldsSigned>(
            'SELECT named, hidden, shown FROM platform.program_fields_signed()',
          )
        ).rows[0],
    );
    if (!signed) throw new Refused('notHere', 'notAllowed');
    return fieldsClosed(design, signed, entityId);
  };
}
export function fieldsClosed(
  design: Design,
  signed: FieldsSigned,
  entityId: string,
): ReadonlySet<string> {
  const named = new Set(signed.named);
  const unnamed = design.fields.filter(
    ({ fieldId, classification }) =>
      (classification === 'confidential' || classification === 'restricted') &&
      !named.has(fieldId),
  );
  return new Set([
    ...unnamed.map(({ fieldId }) => fieldId),
    ...hiddenWith(
      design,
      [
        ...signed.hidden,
        ...unnamed.flatMap(({ fieldId, entity }) =>
          entity.targetId === entityId ? [fieldId] : [],
        ),
      ],
      signed.shown,
    ),
  ]);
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

/** The registered list, and the parameter that says of which company. */
function listOf(view: RequestRuntimeView, queryId: string) {
  const { queries } = view.projections.query.payload as unknown as {
    readonly queries: readonly {
      readonly queryId: string;
      readonly queryType: string;
      readonly lifecycle: string;
      readonly maximumResultCount: number;
      readonly sourceEntityId: string;
      readonly legalEntityScope?: {
        readonly operand: { readonly parameterId: string };
      };
    }[];
  };
  const found = queries.find((query) => query.queryId === queryId);
  return found?.queryType === 'list' && found.lifecycle === 'active'
    ? {
        entityId: found.sourceEntityId,
        maximumResultCount: found.maximumResultCount,
        companyParameter: found.legalEntityScope?.operand.parameterId ?? null,
      }
    : null;
}

/**
 * What the company's own lists over this query show and the door does not give:
 * what an engine works out (on hand, open amount, days booked), a total, a link,
 * the name of a record of another list.
 * By the words the company reads above the column. A list that no page shows
 * says the last word of the value's ID.
 */
export function columnsNotGiven(
  view: Pick<RequestRuntimeView, 'projections'>,
  queryId: string,
  records: readonly { readonly values: object }[],
  closed: ReadonlySet<string> = new Set(),
): string[] {
  const { queries } = view.projections.query.payload as unknown as {
    readonly queries: readonly {
      readonly queryId: string;
      readonly selections: readonly { readonly fieldId: string }[];
      readonly readModel?: {
        readonly resultFields: Readonly<Record<string, string>>;
      };
    }[];
  };
  const { surfaces } = view.projections.surface.payload as unknown as {
    readonly surfaces: readonly {
      readonly dataSourceQueryId?: string;
      readonly list?: {
        readonly columns: readonly {
          readonly field: string;
          readonly label: string;
          readonly relation?: boolean;
          readonly reference?: unknown;
        }[];
      };
    }[];
  };
  const query = queries.find((one) => one.queryId === queryId);
  const selected = query?.selections.map(({ fieldId }) => fieldId) ?? [];
  const given = new Set(
    [
      ...selected,
      ...records.flatMap(({ values }) => Object.keys(values)),
    ].filter((field) => !closed.has(field)),
  );
  const columns = surfaces.flatMap((surface) =>
    surface.dataSourceQueryId === queryId ? (surface.list?.columns ?? []) : [],
  );
  const shown = new Set(columns.map(({ field }) => field));
  return [
    ...new Set([
      ...columns
        .filter(({ field, relation }) => relation === true || !given.has(field))
        .map(({ label }) => label),
      // The page looks up the name in the other list; here it is an ID.
      ...columns
        .filter(
          ({ field, relation, reference }) =>
            reference !== undefined && relation !== true && given.has(field),
        )
        .map(({ label }) => `${label}: the name (the ID is given)`),
      ...[
        ...Object.values(query?.readModel?.resultFields ?? {}),
        ...selected.filter((field) => closed.has(field)),
      ]
        .filter((field) => !shown.has(field))
        .map((field) => field.slice(field.lastIndexOf('.') + 1)),
    ]),
  ].sort();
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
