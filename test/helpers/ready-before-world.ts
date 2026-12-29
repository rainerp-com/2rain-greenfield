/**
 * CLOSE-LIST-1: a company that puts "ready before" on a step, in Customize. "Kiln
 * firings" and "Kiln chores" are record types no line of the program knows: a
 * chore names a firing, somebody who has it and a day, and is open until it is
 * done.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { GonePast } from '../../packages/canonical-model/src/ready-before.js';
import { duringPress } from '../../packages/runtime/src/ready-before-press.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  NS,
  type Json,
  type MonthlyBooksWorld,
} from './monthly-books-world.js';

export const FIRING = 'custom_kiln_firing';
export const CHORE = 'custom_kiln_chore';
export const kilnTypes = (): Json[] => [
  {
    kind: 'addRecordType',
    label: 'Kiln firing',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'declareLifecycle',
    entity: `${NS}:entity.${FIRING}`,
    initial: 'Cold',
    states: [{ label: 'Cold' }, { label: 'Fired' }],
    transitions: [{ from: 'Cold', to: 'Fired', label: 'Fire' }],
  },
  {
    kind: 'addRecordType',
    label: 'Kiln chore',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Has it', type: 'text', required: false },
      { label: 'Until', type: 'date', required: false },
    ],
  },
  {
    kind: 'addLink',
    entity: `${NS}:entity.${CHORE}`,
    label: 'Firing',
    target: `${NS}:entity.${FIRING}`,
    required: false,
  },
  {
    kind: 'declareLifecycle',
    entity: `${NS}:entity.${CHORE}`,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Done' }],
    transitions: [{ from: 'Open', to: 'Done', label: 'Do' }],
  },
];
export const choreList = `${NS}:surface.${CHORE}_list`;
export const choreColumn = (local: string) =>
  `${NS}:list_column.${CHORE}_list_${local}`;
export const notDoneYet: Json = {
  kind: 'saveListView',
  surface: choreList,
  label: 'Not done yet',
  columns: [choreColumn('name')],
  sort: [],
  filters: [
    { field: `${NS}:derived_state_field.machine.${CHORE}`, value: 'Open' },
  ],
};
/** The tab of a design by its words. */
export function tabOf(authored: Json, surfaceId: string, label: string) {
  const surface = (authored.surfaces as Json[]).find(
    (one) => one.surfaceId === surfaceId,
  );
  const view = (
    surface?.list as { views: { viewId: string; label: string }[] } | undefined
  )?.views.find((one) => one.label === label);
  assert.ok(view, `${surfaceId} has no tab ${label}`);
  return view.viewId;
}
export const readyBefore = (
  press: string,
  list: string,
  view: string | undefined,
  more: Json = {},
): Json => ({
  kind: 'declareReadyBefore',
  press: `${NS}:operation.${press}`,
  list,
  ...(view && { view }),
  ...more,
});

export function kilnWorld(w: MonthlyBooksWorld) {
  const as = <T>(actor: string, work: (view: never) => Promise<T>) =>
    w.app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      (view) => work(view as never),
    );
  /** One press of a page, going past these lists. */
  const press = (
    local: string,
    input: Json,
    {
      past = [] as readonly GonePast[],
      actor = 'manager',
      key = randomUUID() as string,
      channel = 'UI' as 'UI' | 'AGENT',
    } = {},
  ) =>
    as(actor, async (view) => {
      const { operationGateway, operationMediation } = w.app.runtime;
      const operationId = `${NS}:operation.${local}`;
      const operation = parsePinnedOperationCatalog(
        (view as { projections: { operation: { payload: unknown } } })
          .projections.operation.payload,
      ).find((one) => one.operationId === operationId);
      assert.ok(operation, operationId);
      const grant =
        operation.confirmation === 'humanRequired'
          ? await duringPress(
              {
                view,
                operationId,
                input: input as never,
                past,
                byPerson: true,
              },
              () =>
                Promise.resolve(
                  operationMediation.issueConfirmationGrant(
                    view,
                    operationId,
                    input as never,
                  ),
                ),
            )
          : null;
      const plain = operationMediation.issueInvocation(view, channel);
      return operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: key,
          confirmationGrant: grant,
        },
        past.length ? operationMediation.goingPast(view, plain, past) : plain,
      );
    });
  const refusal = async (work: Promise<unknown>): Promise<string> => {
    try {
      await work;
    } catch (error) {
      return String((error as Error).message);
    }
    return assert.fail('it was let through');
  };
  const standing = (
    local: string,
    recordId: string,
    { input = {} as Json, actor = 'manager', company = COMPANY as string } = {},
  ) =>
    as(actor, (view) =>
      w.app.runtime.readyBefore.standing(view, {
        operationId: `${NS}:operation.${local}`,
        recordId,
        company,
        input,
      }),
    );
  /** Every reason that was kept, and every answer. */
  const kept = async () =>
    (
      await w.pool.query<{ said: string }>(
        `SELECT concat_ws(' | ', check_label, open_rows, through_day, reason) AS said
           FROM platform.ready_before_answers WHERE company_id = $1 ORDER BY recorded_at, check_label`,
        [COMPANY],
      )
    ).rows.map(({ said }) => said);
  const made = async (
    type: string,
    values: Readonly<Record<string, string>>,
    relations: Readonly<Record<string, string>> = {},
    company: string = COMPANY,
  ) => {
    const recordId = randomUUID();
    const answer = await press(`${type}_create`, {
      recordId,
      legalEntityId: company,
      values: Object.fromEntries(
        Object.entries(values).map(([name, value]) => [
          `${NS}:field.${type}_${name}`,
          value,
        ]),
      ),
      relations: Object.fromEntries(
        Object.entries(relations).map(([name, value]) => [
          `${NS}:relation.${type}_${name}`,
          value,
        ]),
      ),
    });
    assert.equal(answer.outcome, 'succeeded', JSON.stringify(answer));
    return recordId;
  };
  return { as, press, refusal, standing, kept, made };
}
