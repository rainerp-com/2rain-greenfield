/**
 * PICK-2: a person at the pages of a real application, for the tests that hold
 * what the blocks say against what a button does: makes and edits records of
 * made-up types, presses, reads a page first and then confirms, in one company or
 * another; and every row as it stands, to the last column.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import type { Row } from './company-rule-fixture.js';
import { entity, field, operation, relation } from './config-made-up.js';
import { ConfigDriver, type ConfigWorld } from './config-world.js';

export type Typed = Readonly<Record<string, string>>;
export type Plain = Readonly<Record<string, unknown>>;

export function pressWorld(at: ConfigWorld, design: Row) {
  const driver = new ConfigDriver(at, design, { can: [] } as never, true);
  const owner = driver.owner();
  const table = (local: string) =>
    `north_star_module.${physicalNameFor('table', entity(local))}`;
  const over = (local: string) =>
    physicalNameFor('column', `${relation(local)}/target-record-id`);
  const query = async <T extends object>(sql: string, ...values: unknown[]) =>
    (await at.pool.query<T & { id: string }>(sql, values)).rows;
  const ids = async (sql: string, ...values: unknown[]) =>
    (await query(sql, ...values)).map(({ id }) => id);
  const pageOf = (local: string, id: string) =>
    worldOver(at.runtime, ...(['', '', undefined] as const), company).read(
      `custom_${local}`,
      id,
    );
  const stageOf = (values: Plain) => {
    const key = Object.keys(values).find((one) =>
      one.includes(':derived_state_field.'),
    );
    return key ? String(values[key]) : null;
  };

  /** From which company's pages somebody presses: one at a time. */
  let company: string = COMPANY;
  /** One press; an action that is read first is read, and then confirmed. */
  const invoke = (
    operationId: string,
    input: Record<string, ImmutableJsonValue>,
    reviewed = false,
  ): Promise<string> =>
    owner(async (view) => {
      const { operationGateway: gateway, operationMediation: mediation } =
        at.runtime;
      const issue = () => mediation.issueInvocation(view, 'UI', company);
      const read = reviewed
        ? await gateway.prepareMoveReview(
            view,
            issue(),
            operationId,
            String(input.recordId),
            company,
          )
        : undefined;
      assert.ok(!reviewed || read?.input, 'it is read first');
      const asks = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((one) => one.operationId === operationId)?.confirmation;
      const granted =
        !reviewed && asks === 'humanRequired'
          ? mediation.issueConfirmationGrant(view, operationId, input)
          : null;
      const { outcome } = await gateway.invoke(
        view,
        {
          ...{ schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION, operationId },
          ...{ input: read?.input ?? input, idempotencyKey: randomUUID() },
          confirmationGrant: read?.grant ?? granted,
        },
        issue(),
      );
      return String(outcome);
    }).catch(
      (error: unknown) =>
        `${String((error as { code?: string }).code)}: ${(error as Error).message}`,
    );

  const create = async (local: string, values: Typed, links: Typed = {}) => {
    const recordId = randomUUID();
    const named = (kind: (one: string) => string, all: Typed) =>
      Object.fromEntries(
        Object.entries(all).map(([key, one]) => [kind(`${local}_${key}`), one]),
      );
    const said = await invoke(operation(`${local}_create`), {
      ...{ recordId, legalEntityId: company },
      ...{ values: named(field, values), relations: named(relation, links) },
    });
    assert.equal(said, 'succeeded', local);
    return recordId;
  };
  /** An action, a button or an edit of a record, as its page stands now. */
  const does = async (
    local: string,
    act: string,
    recordId: string,
    { values, reviewed = false }: { values?: Typed; reviewed?: boolean } = {},
  ) => {
    const { revision } = await pageOf(local, recordId);
    return invoke(
      operation(act),
      {
        ...{ recordId, expectedRevision: revision },
        ...(values
          ? {
              patch: Object.fromEntries(
                Object.entries(values).map(([key, one]) => [
                  field(`${local}_${key}`),
                  one,
                ]),
              ),
            }
          : {}),
      },
      reviewed,
    );
  };
  const done = async (...of: Parameters<typeof does>) =>
    assert.equal(await does(...of), 'succeeded', of[1]);

  /** Read on its page with these answers, and then a yes to just that. */
  const readAndConfirm = async (
    local: string,
    button: string,
    recordId: string,
    answers: Typed,
    /** What the page asks for before it reads, for a button that has a choice. */
    chosen = false,
  ): Promise<{
    readonly said: string;
    readonly shown: readonly (readonly string[])[];
  }> => {
    const { revision } = await pageOf(local, recordId);
    const shown = await owner((view) =>
      at.runtime.operationGateway.previewTaskStep(view, operation(button), {
        ...{ recordId, expectedRevision: revision, company },
        ...(chosen ? { answers } : {}),
      }),
    );
    assert.ok(shown);
    if (shown.kind !== 'preview')
      return {
        said: `SEMANTIC_OPERATION_INPUT_INVALID: ${shown.message}`,
        shown: [],
      };
    const said = await invoke(operation(button), {
      ...{ recordId, expectedRevision: revision, arguments: answers },
      ...shown.carries,
    });
    return { said, shown: shown.rows.map((row) => row.map(String)) };
  };
  /** Every row of these types, whole, by its ID: what a press may not touch is the
   * same to the last column. */
  const everyRow = async (types: readonly string[]) => {
    const all = new Map<string, Plain>();
    for (const local of types)
      for (const { id, r } of await query<{ r: Plain }>(
        `SELECT record_id::text AS id, to_jsonb(r) AS r FROM ${table(local)} r`,
      ))
        all.set(id, r);
    return all;
  };
  return {
    ...{ ids, query, table, over, pageOf, stageOf, create, does, done },
    ...{ invoke, readAndConfirm, everyRow },
    /** From now on everything is done from the pages of this company. */
    be: (one: string) => {
      company = one;
    },
    /** One more company of the same owner. */
    another: async () => {
      const recordId = randomUUID();
      const named = (kind: string, one: string) =>
        `northstar.app:${kind}.legal_entity_${one}`;
      const said = await invoke('northstar.app:operation.legal_entity_create', {
        ...{ recordId, relations: {} },
        values: {
          [named('field', 'name')]: 'The other company',
          [named('field', 'code')]: 'OTHER',
          [named('field', 'is_default')]: false,
          [named('field', 'status')]: named('option', 'status_active'),
        },
      });
      assert.equal(said, 'succeeded');
      return recordId;
    },
  };
}
