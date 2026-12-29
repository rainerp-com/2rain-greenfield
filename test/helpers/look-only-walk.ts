/**
 * LOOK-ONLY-1: one general walk instead of a list by hand. Whatever the release
 * holds, every page, act and query of it, is asked as one person: a new one is in
 * the walk by itself, and one the walk does not know how to ask fails it. It
 * knows no record type and no engine.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import type { LookOnlyWorld } from './look-only-world.js';

export interface WalkedOperation {
  readonly operationId: string;
  readonly permissionId: string;
  readonly lifecycle: string;
  readonly confirmation: string;
  readonly readBackQueryId?: string;
  readonly effect: { readonly entity?: { readonly targetId: string } };
  readonly inputContract: {
    readonly closedArgumentKeys: readonly string[];
    readonly fields: readonly {
      readonly fieldId: string;
      readonly fieldKind: string;
      readonly required: boolean;
      readonly enumOptionIds: readonly string[];
    }[];
    readonly relationInputs: readonly {
      readonly relationId: string;
      readonly required: boolean;
    }[];
  };
}
export interface WalkedQuery {
  readonly queryId: string;
  readonly lifecycle: string;
  readonly queryType: string;
  readonly sourceEntityId: string;
  readonly readModel?: unknown;
  readonly legalEntityScope?: {
    readonly operand: { readonly parameterId: string };
  } | null;
}
export interface WalkedSurface {
  readonly surfaceId: string;
  readonly archetype: string;
  readonly lifecycle: string;
  readonly dataSourceQueryId: string;
  readonly list?: { readonly source?: { readonly sourceId: string } };
}
type Input = Record<string, unknown>;
const as = (actor: string) => ({
  headers: { cookie: `northstar-demo-actor=${actor}` },
});
export const MANAGER = 'manager';
export const READER = 'buyer';

/** One plain value of a kind of field; a kind that is new fails here. */
const SAMPLE: Readonly<Record<string, unknown>> = {
  textFieldType: 'x',
  exactDecimalFieldType: '1',
  integerFieldType: '1',
  booleanFieldType: false,
  dateFieldType: '2026-01-01',
  dateTimeFieldType: '2026-01-01T00:00:00.000Z',
};

export async function lookOnlyWalk(w: LookOnlyWorld) {
  const { runtime } = w.app;
  /** All there is, by whoever may do everything. */
  const release = await runtime.entry.run(as(MANAGER), (view) => {
    const of = <T>(key: 'operation' | 'query' | 'surface', rows: string) =>
      (
        view.projections[key].payload as unknown as Record<
          string,
          readonly (T & { lifecycle: string })[]
        >
      )[rows]!.filter(({ lifecycle }) => lifecycle === 'active');
    return Promise.resolve({
      operations: of<WalkedOperation>('operation', 'operations'),
      queries: of<WalkedQuery>('query', 'queries'),
      surfaces: of<WalkedSurface>('surface', 'surfaces'),
    });
  });
  const queryOf = (id: string | undefined) =>
    release.queries.find(({ queryId }) => queryId === id);
  /** The type an act is on: its own, or what it reads back. */
  const typeOf = (one: WalkedOperation) =>
    one.effect.entity?.targetId ??
    queryOf(one.readBackQueryId)?.sourceEntityId ??
    '';

  /** A press that is well formed, whatever its contract asks for. */
  function pressOf(
    one: WalkedOperation,
    recordId: string,
    company: string,
  ): Input {
    const { closedArgumentKeys, fields, relationInputs } = one.inputContract;
    const value = (field: (typeof fields)[number]) => {
      const sample =
        field.fieldKind === 'enumFieldType'
          ? field.enumOptionIds[0]
          : SAMPLE[field.fieldKind];
      assert.ok(
        sample !== undefined,
        `the walk cannot fill in a ${field.fieldKind}`,
      );
      return [field.fieldId, sample] as const;
    };
    const all: Input = {
      recordId,
      expectedRevision: 1,
      legalEntityId: company,
      arguments: {},
      values: Object.fromEntries(
        fields.filter(({ required }) => required).map(value),
      ),
      patch: Object.fromEntries(fields.slice(0, 1).map(value)),
      relations: Object.fromEntries(
        relationInputs
          .filter(({ required }) => required)
          .map(({ relationId }) => [relationId, randomUUID()]),
      ),
    };
    return Object.fromEntries(
      closedArgumentKeys.map((key) => {
        assert.ok(key in all, `the walk does not know the argument ${key}`);
        return [key, all[key]];
      }),
    );
  }
  /** What the server says to one press by hand. */
  const press = (
    actor: string,
    one: WalkedOperation,
    recordId: string,
    company: string,
  ) =>
    runtime.entry.run(as(actor), async (view) => {
      const input = pressOf(one, recordId, company) as never;
      try {
        const done = await runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: one.operationId,
            input,
            idempotencyKey: randomUUID(),
            confirmationGrant:
              one.confirmation === 'humanRequired'
                ? runtime.operationMediation.issueConfirmationGrant(
                    view,
                    one.operationId,
                    input,
                  )
                : null,
          },
          runtime.operationMediation.issueInvocation(view, 'UI', company),
        );
        return { code: done.outcome, words: '' };
      } catch (error) {
        const { code, name, message } = error as Error & { code?: string };
        return { code: code ?? name, words: message };
      }
    });
  /** Whether somebody could press it: without doing it. */
  const may = (actor: string, one: WalkedOperation, company: string) =>
    runtime.entry.run(as(actor), async (view) => {
      const scoped = queryOf(one.readBackQueryId)?.legalEntityScope;
      return (
        (await runtime.operationGateway.previewTaskEligibility(
          view,
          [one.operationId],
          scoped ? company : null,
        )) === 'eligible'
      );
    });

  /** What one query says of one company: its rows, or why not. */
  const read = (
    actor: string,
    one: WalkedQuery,
    company: string,
    recordId: string,
    words: string,
    source?: string,
  ) =>
    runtime.entry.run(as(actor), async (view) => {
      const scope = one.legalEntityScope?.operand.parameterId;
      const args: Record<string, () => Input> = {
        get: () => ({ recordId }),
        list: () => ({
          includeArchived: false,
          list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 100,
            relationLabels: [],
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            search: words,
            sort: [],
            ...(source && { source }),
          },
        }),
        resolve: () => ({ text: words }),
        search: () => ({ text: words }),
        aggregate: () => ({}),
      };
      assert.ok(
        Object.hasOwn(args, one.queryType),
        `the walk cannot ask a query of the kind ${one.queryType}`,
      );
      try {
        const { records, listCoverage } = await runtime.queryGateway.invoke(
          view as never,
          {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: one.queryId,
            arguments: {
              ...(scope && { [scope]: company }),
              ...args[one.queryType]!(),
            },
          } as never,
        );
        return {
          code: 'read',
          words: '',
          records: records as readonly unknown[],
          count: (listCoverage as { totalCount?: number } | undefined)
            ?.totalCount,
        };
      } catch (error) {
        const { code, name, message } = error as Error & { code?: string };
        return { code: code ?? name, words: message, records: [], count: 0 };
      }
    });

  /** A page by its address, as typed by hand. */
  const page = async (
    actor: string,
    surface: WalkedSurface,
    company: string,
    recordId?: string,
  ) => {
    const query = queryOf(surface.dataSourceQueryId);
    const scope = query?.legalEntityScope?.operand.parameterId;
    const response = await fetch(
      `${w.app.baseUrl}/?${new URLSearchParams({
        surface: surface.surfaceId,
        ...(recordId && { record: recordId }),
        ...(scope && { [scope]: company }),
      }).toString()}`,
      as(actor),
    );
    return { status: response.status, html: await response.text() };
  };
  /** The assistant, signed in as this person, in one company. */
  const assistant = (actor: string, company: string = COMPANY) =>
    new OperationsAgentSession({
      immediateEdits: [],
      runtime,
      personHeaders: as(actor).headers,
      companyId: company,
      // The person would say yes to everything.
      approve: () => Promise.resolve(true),
    });

  /** Every row there is of the modules, the books and the bank, as one word, and
   * what this person ever did. */
  const everything = async () => {
    const { rows: tables } = await w.pool.query<{ name: string }>(
      `SELECT format('%I.%I', schemaname, tablename) AS name FROM pg_tables
        WHERE schemaname = 'north_star_module' OR (schemaname = 'platform' AND (tablename LIKE 'ledger\\_%' OR tablename LIKE 'bank\\_%'))
        ORDER BY 1`,
    );
    assert.ok(tables.length > 20, 'the walk found no tables to compare');
    const { rows } = await w.pool.query<{ all: string; done: string }>(
      `SELECT md5(concat_ws('|', ${tables.map(({ name }) => `(SELECT md5(coalesce(string_agg(t::text, '' ORDER BY t::text), '')) FROM ${name} t)`).join(',')})) AS all,
              (SELECT count(*)::text FROM platform.trust_action_invocations i WHERE i.execution_principal_id = $1 AND i.outcome = 'SUCCEEDED') AS done`,
      [w.readerId],
    );
    return rows[0]!;
  };
  return {
    release,
    queryOf,
    typeOf,
    press,
    may,
    read,
    page,
    assistant,
    everything,
  };
}

/** What a page lets somebody send: its forms that post, by their fields. Signing
 * out, and the demo's own "Switch person", are no acts of the program. */
export const sends = (html: string): readonly string[] =>
  [...html.matchAll(/<form[^>]*method="post"[^>]*>([\s\S]*?)<\/form>/giu)]
    .map(([, form]) => form!)
    .filter((form) => !/name="(?:localDemoActAs|everywhere)"/u.test(form))
    .map((form) =>
      [...form.matchAll(/name="([^"]+)"/gu)]
        .map(([, name]) => name)
        .slice(0, 4)
        .join(','),
    );
/** The same words, whichever record and company were asked for. */
export const withoutIds = (text: string) =>
  text.replace(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gu,
    'ID',
  );
