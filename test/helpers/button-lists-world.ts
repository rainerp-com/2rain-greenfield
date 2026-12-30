/** OUTSIDE-1-A5: the house of made-up types, and what a person does in it. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import pg from 'pg';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';

import {
  answer,
  CREW,
  field,
  HELPERS,
  LENT,
  link,
  MAKE,
  N,
  QUIL,
  SOLD,
  THINGS,
  UNDO,
  ZIB,
} from './button-lists-design.js';
import { COMPANY, type TeaWorld } from './record-copy-world.js';

/** What happens after each list a press reads. In place before the application
 * is, which keeps the way to ask it finds. */
let then: (() => Promise<void>) | undefined;
export const afterEachList = (does: typeof then) => {
  then = does;
};
const prototype = pg.Client.prototype as unknown as {
  query: (...of: unknown[]) => unknown;
};
const asked = prototype.query;
prototype.query = function (this: unknown, ...of: unknown[]) {
  const [given] = of;
  const text =
    typeof given === 'string'
      ? given
      : (given as { readonly text?: string } | undefined)?.text;
  const does = then;
  return does && text?.includes(') AS place')
    ? (async () => {
        const answered: unknown = await asked.apply(this, of);
        await does();
        return answered;
      })()
    : asked.apply(this, of);
};

const local = MAKE.split(':operation.')[1]!;
export const moment = (civil: string, offsetSeconds?: number) => ({
  schemaVersion: 'northstar.date-time-value/v1',
  civil,
  ...(offsetSeconds !== undefined && { offsetSeconds }),
});
export const spot = {
  schemaVersion: 'northstar.address-value/v1',
  text: '7 Reed Lane, Marl',
  lines: ['7 Reed Lane'],
  city: 'Marl',
  country: 'CA',
  pin: { kind: 'user', latitude: '49.25', longitude: '-123.1' },
};
export type Thing = readonly [
  what: string,
  count: string,
  use: string | null,
  more?: object,
];
export type Values = Record<string, unknown>;

export function house({ world, pool }: TeaWorld) {
  const make = async (
    of: string,
    values: Values,
    relations: Record<string, string> = {},
    company: string = COMPANY,
  ) => {
    const made = await world.invoke(`${of}_create`, {
      recordId: randomUUID(),
      legalEntityId: company,
      values: Object.fromEntries(
        Object.entries(values).map(([name, value]) => [field(of, name), value]),
      ) as never,
      relations,
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return made.readBack!;
  };
  const zibbet = async (
    things: readonly Thing[],
    {
      helpers = [],
      company = COMPANY,
      links = {},
      ...values
    }: {
      readonly helpers?: readonly string[];
      readonly company?: string;
      readonly links?: Record<string, string>;
      readonly [name: string]: unknown;
    } = {},
  ) => {
    const head = await make(ZIB, { name: 'Zib', ...values }, links, company);
    const lines: string[] = [];
    for (const [at, [what, count, use, more = {}]] of things.entries())
      lines.push(
        (
          await make(
            THINGS,
            {
              line_number: String(at + 1),
              what,
              count,
              ...(use && { use: answer(THINGS, 'use', use) }),
              ...more,
            },
            { [link(THINGS, 'parent')]: head.recordId },
            company,
          )
        ).recordId,
      );
    for (const [at, who] of helpers.entries())
      await make(
        HELPERS,
        { line_number: String(at + 1), who },
        { [link(HELPERS, 'parent')]: head.recordId },
        company,
      );
    return { ...head, lines };
  };
  const press = (
    head: { readonly recordId: string; readonly revision: number },
    options: Parameters<typeof world.invoke>[2] = {},
  ) =>
    world.invoke(
      local,
      { recordId: head.recordId, expectedRevision: head.revision },
      options,
    );
  /** What the press says it made from this one, and that still stands. */
  const quillons = async (from: string) =>
    (
      await pool.query<{ recordId: string }>(
        `SELECT target_record_id::text AS "recordId"
           FROM platform.docgen_raised_records WHERE source_record_id = $1`,
        [from],
      )
    ).rows;
  const linesOf = async (of: string, parent: string) =>
    (
      await world.list(`${N}query.${of}_list`, {
        parentScope: { recordId: parent, relationId: link(of, 'parent') },
      })
    )
      .map(({ values }) => values)
      .sort(
        (a, b) =>
          Number(a[field(of, 'line_number')]) -
          Number(b[field(of, 'line_number')]),
      );
  /** Every record of the made types, whoever and whatever made it. */
  const all = async () => {
    const plan = await world.list(`${N}query.${QUIL}_list`);
    let lines = 0;
    for (const { recordId } of plan)
      for (const of of [LENT, SOLD, CREW])
        lines += (await linesOf(of, recordId)).length;
    return { quillons: plan.length, lines };
  };
  return { make, zibbet, press, quillons, linesOf, all };
}

/** An action or a yes, as its page does it: read, then confirmed. */
export function presses(w: TeaWorld) {
  const { operationGateway: gateway, operationMediation: mediation } =
    w.app.runtime;
  const confirm = (operationId: string, input: ImmutableJsonValue) =>
    w.as('manager', (view) =>
      gateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: randomUUID(),
          confirmationGrant: mediation.issueOrdinaryGrant(
            view,
            operationId,
            input,
          ),
        },
        mediation.issueInvocation(view, 'UI', COMPANY),
      ),
    );
  return {
    /** Read, then `meanwhile`, then the yes to what was read. */
    settle: async (
      recordId: string,
      meanwhile: () => Promise<unknown> = () => Promise.resolve(),
    ) => {
      const operationId = `${N}operation.${ZIB}_action_settle`;
      const seen = await w.as('manager', (view) =>
        gateway.prepareMoveReview(
          view,
          mediation.issueInvocation(view, 'UI'),
          operationId,
          recordId,
          COMPANY,
        ),
      );
      assert.ok(seen.grant, JSON.stringify(seen));
      await meanwhile();
      return w.as('manager', (view) =>
        gateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: seen.input,
            idempotencyKey: randomUUID(),
            confirmationGrant: seen.grant,
          },
          mediation.issueInvocation(view, 'UI'),
        ),
      );
    },
    undo: async (recordId: string) => {
      const { revision } = await w.world.read(ZIB, recordId);
      const at = { recordId, expectedRevision: revision };
      const seen = await w.as('manager', (view) =>
        gateway.previewTaskStep(view, UNDO, { ...at, company: COMPANY }),
      );
      assert.equal(seen?.kind, 'preview', JSON.stringify(seen));
      return confirm(UNDO, {
        ...at,
        arguments: { reason: 'made by mistake' },
        read: String(seen.carries?.read),
      });
    },
  };
}
