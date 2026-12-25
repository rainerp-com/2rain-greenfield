/**
 * GREEN-TAG-1 with UNIT-EXCHANGE-1: the hires and loans of the exchange tests,
 * whose owner lets a check be opened by an exchange and by "End"
 * (`returned-unit-exchange*.test.ts`).
 */
import assert from 'node:assert/strict';
import pg from 'pg';

import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  askedByBlock,
  bookingRuleTargets,
  draftResourceStatusChange,
} from '../../packages/customization/src/booking-rules.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { BOOKS, changes, HIRES, STOPPED } from './booking-edges-hires.js';
import { op, type edgesWorld } from './booking-edges-world.js';
import { manager } from './booking-slot-ui-world.js';
import { opening } from './returned-unit-setup.js';
import { composeThreeInOne, TYPES } from './three-in-one-setup.js';

const entity = (type: string) => `${NS}:entity.${type}`;
export const CHECKS = {
  custom_hires: 'custom_hire_checks',
  custom_loans: 'custom_loan_checks',
} as const;
export const LABELS = {
  custom_hires: 'Hire checks',
  custom_loans: 'Loan checks',
} as const;

/** The hires of the exchange tests, whose owner lets a check be opened. */
export function withChecks(): CustomizationPatch[] {
  const { base, changes: own } = composeThreeInOne();
  const more = changes();
  const now = () => {
    const applied = applyCustomizationPatches(base, [
      ...own.map((change) => change.patch),
      ...more,
    ]);
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored as never;
  };
  const add = (...patches: unknown[]) =>
    more.push(...(patches as CustomizationPatch[]));
  // The stages in which a loader cannot be booked; the hire passes it on.
  const offers = bookingRuleTargets(now());
  const block = offers.blocks.find(
    (one) => one.resourceEntity === entity(TYPES.unit),
  )!;
  const stops = {
    fieldId: block.current!.predicate!.fieldId,
    values: ['in_repair', ...STOPPED].map(
      (stage) => `${NS}:state.${TYPES.unit}_${stage}`,
    ) as [string, ...string[]],
  };
  add({
    kind: 'changeSet',
    patches: draftResourceStatusChange(
      offers,
      entity(TYPES.unit),
      stops,
      askedByBlock(block, stops).map(({ entity: of, action, link }) => ({
        entity: of,
        action,
        link,
        keeps: false,
      })),
    ),
  });
  for (const type of HIRES) {
    const check = CHECKS[type];
    const link = (label: string, target: string) => ({
      kind: 'addLink',
      entity: entity(check),
      label,
      target: entity(target),
      required: false,
    });
    add(
      {
        kind: 'addRecordType',
        label: LABELS[type],
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      link('Hire', type),
      link('Loader', BOOKS[type]),
      {
        kind: 'declareLifecycle',
        entity: entity(check),
        initial: 'New',
        states: ['New', 'Checking', 'Done', 'Written off'].map((label) => ({
          label,
          role: 'inProgress',
        })),
        transitions: [
          { label: 'Begin check', from: 'New', to: 'Checking' },
          { label: 'Pass', from: 'Checking', to: 'Done' },
          { label: 'Write off', from: 'New', to: 'Written off' },
        ],
      },
      ...(
        [
          // From one stage that stops bookings into another: it keeps it.
          ['Begin check', 'take_to_check', true],
          ['Pass', 'checked', undefined],
        ] as const
      ).map(([action, move, keeps]) => ({
        kind: 'addLinkedStep',
        entity: entity(check),
        action,
        link: `${NS}:relation.${check}_loader`,
        operation: op(`${BOOKS[type]}_action_${move}`),
        ...(keeps && { keeps }),
      })),
    );
    for (const step of [
      opening({
        from: type,
        action: /^Exchange/u,
        opens: check,
        copies: { Name: 'Name' },
        moves: ['Begin check'],
      }),
      opening({
        from: type,
        action: 'End',
        opens: check,
        copies: { Name: 'Name', Loader: 'Loader' },
      }),
    ])
      add(step.draft(now()));
  }
  return more;
}

/** The record a link of this one names, as its page reads it. */
export const linkOf = (
  w: Awaited<ReturnType<typeof edgesWorld>>,
  type: string,
  recordId: string,
  link: string,
) =>
  w.world.runtime.entry.run(manager, async (view) => {
    const relationId = `${NS}:relation.${type}_${link}`;
    const { records } = await w.world.runtime.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: `${NS}:query.${type}_get`,
      arguments: {
        recordId,
        [`${NS}:parameter.${type}_get_legal_entity_scope`]: COMPANY,
        relationTargets: [relationId],
      },
    });
    return records[0]?.relationLabels?.[relationId]?.recordId ?? null;
  });

/** Every check about this unit, from the database's own log of what was made:
 * a second one counts although no page shows it. */
export async function checksAbout(
  w: Awaited<ReturnType<typeof edgesWorld>>,
  type: string,
  unit: string,
): Promise<string[]> {
  const admin = new pg.Client({ connectionString: w.world.databaseUrl });
  await admin.connect();
  try {
    const { rows } = await admin.query<{ id: string }>(
      `SELECT DISTINCT record_id::text AS id FROM platform.record_creation_occurrences
        WHERE kind='created' AND record_type=$1`,
      [entity(type)],
    );
    const about: string[] = [];
    for (const { id } of rows)
      if ((await linkOf(w, type, id, 'loader')) === unit) about.push(id);
    return about.sort();
  } finally {
    await admin.end();
  }
}
