/**
 * CREDIT-LIMIT-2: nobody is stopped only because the rule was added. Before a
 * company's own records ask for a credit limit, a customer at 0 has no limit;
 * afterwards 0.00 is nothing on credit. So every 0 that stands there when the
 * rule goes live becomes empty, which means no limit before and after.
 *
 * That is done once for each limit, for good (`platform.credit_limit_starts`).
 * When the rule goes live again, after a rollback or taken off and added again,
 * a 0.00 was entered by a person while it meant nothing on credit, and it stays.
 * Whoever approves reads how many customers stand at 0 and which of the two will
 * happen to them, counted again each time.
 */
import type { PoolClient } from 'pg';

import { physicalNameFor } from '../../compiler/src/storage.js';
import { creditLimitsIn } from '../../canonical-model/src/credit-limit.js';
import { rows, target } from '../../canonical-model/src/record-fact.js';
import type { CustomizationPatch } from '../../customization/src/index.js';
import { holdSharedMigrationLock } from './derived-value-admission.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

interface LimitField {
  readonly entityId: string;
  readonly fieldId: string;
}
const limitsIn = (definition: unknown): LimitField[] => {
  const found = new Map<string, LimitField>();
  for (const { condition } of creditLimitsIn(definition)) {
    const field = rows(definition, 'fields').find(
      (f) => f.fieldId === condition.limitFieldId,
    );
    if (field)
      found.set(condition.limitFieldId, {
        entityId: target(field.entity),
        fieldId: condition.limitFieldId,
      });
  }
  return [...found.values()];
};
/** What a going live does about each limit: it begins, or was in force. */
export function limitsAtSwitch(
  live: unknown,
  next: unknown,
): readonly (LimitField & { readonly empties: boolean })[] {
  const before = limitsIn(live);
  const known = new Set(before.map(({ fieldId }) => fieldId));
  return [
    // In force already, perhaps since the application was installed: what
    // stands at 0 was entered under it, also once it is rolled back.
    ...before.map((one) => ({ ...one, empties: false })),
    ...limitsIn(next)
      .filter(({ fieldId }) => !known.has(fieldId))
      .map((one) => ({ ...one, empties: true })),
  ];
}

/** After the switch, in its transaction: a going live that fails empties
 * nothing. The database does each limit once, whatever is asked. */
export async function beginCreditLimits(
  client: PoolClient,
  scope: { readonly tenantId: string; readonly environmentId: string },
  liveReleaseId: string | null,
  releaseId: string,
): Promise<void> {
  // Most applications have no such rule: their designs are not read.
  const { rows: designs } = await client.query<{
    release_id: string;
    design: string;
  }>(
    `SELECT release.release_id, design.text AS design
       FROM platform.tenant_releases AS release
       JOIN platform.app_package_revisions AS revision
         ON revision.tenant_id = release.tenant_id
        AND revision.revision_id = release.app_package_revision_id
      CROSS JOIN LATERAL convert_from(revision.desired_state, 'UTF8') AS design(text)
      WHERE release.tenant_id = $1 AND release.environment_id = $2
        AND release.release_id = ANY($3::uuid[])
        AND strpos(design.text, '"creditLimit"') > 0`,
    [
      scope.tenantId,
      scope.environmentId,
      [liveReleaseId, releaseId].filter((id) => id !== null),
    ],
  );
  const designOf = (id: string | null) => {
    const found = designs.find((one) => one.release_id === id);
    return found ? (JSON.parse(found.design) as unknown) : {};
  };
  const limits = limitsAtSwitch(designOf(liveReleaseId), designOf(releaseId));
  // WRITE-FENCE-1 (A5, F3): the pointer is held here, so no other storage
  // change may be waited for. It is tried once, and the switch is tried again.
  if (limits.some(({ empties }) => empties))
    await holdSharedMigrationLock(client);
  for (const { entityId, fieldId, empties } of limits)
    await client.query(
      'SELECT north_star_internal.credit_limit_begin($1,$2,$3,$4,$5,$6)',
      [
        releaseId,
        entityId,
        fieldId,
        physicalNameFor('table', entityId),
        physicalNameFor('column', fieldId),
        empties,
      ],
    );
}

/** The change with the number of customers at 0 now, and whether 0 means
 * nothing on credit already; as it is where the rule is in force. What a
 * request says itself is never kept. */
export async function countedAtZero(
  client: PoolClient,
  scope: { readonly tenantId: string; readonly environmentId: string },
  live: unknown,
  patch: CustomizationPatch,
): Promise<CustomizationPatch> {
  if (patch.kind !== 'guardMove' || patch.requires.kind !== 'creditLimit')
    return patch;
  const requires = { ...patch.requires };
  delete requires.atZero;
  delete requires.zeroStands;
  const { limit } = requires;
  const field = rows(live, 'fields').find((f) => f.fieldId === limit);
  if (!field || limitsIn(live).some((one) => one.fieldId === limit))
    return { ...patch, requires };
  const { rows: started } = await client.query(
    'SELECT 1 FROM platform.credit_limit_start($1)',
    [limit],
  );
  const { rows: found } = await withModuleRuntimeRole(client, () =>
    client.query<{ many: number }>(
      `SELECT count(*)::int AS many
         FROM north_star_module.${physicalNameFor('table', target(field.entity))}
        WHERE tenant_id = $1 AND environment_id = $2
          AND ${physicalNameFor('column', limit)} = 0`,
      [scope.tenantId, scope.environmentId],
    ),
  );
  return {
    ...patch,
    requires: {
      ...requires,
      atZero: found[0]!.many,
      ...(started.length ? { zeroStands: true as const } : {}),
    },
  };
}

const zeroOf = (patch: CustomizationPatch | undefined) =>
  patch?.kind === 'guardMove' &&
  patch.requires.kind === 'creditLimit' &&
  patch.requires.atZero !== undefined
    ? {
        many: patch.requires.atZero,
        stands: patch.requires.zeroStands === true,
      }
    : null;
/** What was counted for a review, as it is stored beside it: how many stand at 0,
 * and whether 0 means nothing on credit already. */
export type CountedAtZero = Readonly<
  Pick<
    Extract<
      Extract<CustomizationPatch, { kind: 'guardMove' }>['requires'],
      { kind: 'creditLimit' }
    >,
    'atZero' | 'zeroStands'
  >
>;
export const countOf = (
  patch: CustomizationPatch | undefined,
): CountedAtZero | null => {
  const now = zeroOf(patch);
  return (
    now && {
      atZero: now.many,
      ...(now.stands ? { zeroStands: true as const } : {}),
    }
  );
};
/** A saved change with what was counted for its review, and no other count. */
export function withCount(
  patch: CustomizationPatch,
  counted: CountedAtZero | null,
): CustomizationPatch {
  if (patch.kind !== 'guardMove' || patch.requires.kind !== 'creditLimit')
    return patch;
  const requires = { ...patch.requires };
  delete requires.atZero;
  delete requires.zeroStands;
  return { ...patch, requires: { ...requires, ...counted } };
}

/** What the approver reads beside the change itself; null where none begins.
 * `drafted`: the same change as its author read it, where that differs. */
export function atZeroSentence(
  patch: CustomizationPatch | undefined,
  drafted: CustomizationPatch | undefined = patch,
): string | null {
  const now = zeroOf(patch);
  if (!now) return null;
  const then = zeroOf(drafted);
  const counted = `Customers with 0 as their credit limit: ${String(now.many)}${then && then.many !== now.many ? ` now, and ${String(then.many)} when this was drafted` : ' now'}.`;
  return now.stands
    ? `${counted} This rule was in force before, so a 0 is kept as it is: it means nothing on credit for these customers as soon as this goes live. Empty the limit of a customer who has none.`
    : `${counted} Until now 0 meant no limit, and nobody is stopped only because this rule is added: when this goes live, every 0 that stands there then becomes empty, which goes on meaning no limit. Only a 0.00 that somebody enters afterwards is nothing on credit. This is done once; if the rule goes live again later, a 0 is kept.`;
}

/** How many 0 the first going live of a change's limit emptied; null where the
 * limit has not begun, or the change names none. */
export async function emptiedBy(
  client: PoolClient,
  patch: CustomizationPatch | undefined,
): Promise<number | null> {
  if (patch?.kind !== 'guardMove' || patch.requires.kind !== 'creditLimit')
    return null;
  const { rows: found } = await client.query<{ emptied: number }>(
    'SELECT emptied FROM platform.credit_limit_start($1)',
    [patch.requires.limit],
  );
  return found[0]?.emptied ?? null;
}
export const emptiedNote = (many: number) =>
  `Customers whose credit limit of 0 became empty, which means no limit: ${String(many)}.`;

/** That line, for the history of one customer. The sentence tells the limit
 * and asks for no right: whoever shows it asks for the right to the field. */
export async function limitsEmptiedOf(
  client: Pick<PoolClient, 'query'>,
  recordId: string,
): Promise<
  readonly {
    readonly at: Date;
    readonly fieldId: string;
    readonly releaseId: string;
    readonly sentence: string;
  }[]
> {
  const { rows: found } = await client.query<{
    limit_field_id: string;
    release_id: string;
    emptied_at: Date;
  }>(
    'SELECT limit_field_id, release_id::text, emptied_at FROM platform.credit_limit_emptied_for($1)',
    [recordId],
  );
  return found.map(({ emptied_at, limit_field_id, release_id }) => ({
    at: emptied_at,
    fieldId: limit_field_id,
    releaseId: release_id,
    sentence:
      'The credit limit was 0, which meant no limit, and became empty when the credit limit rule went live. It still means no limit.',
  }));
}
