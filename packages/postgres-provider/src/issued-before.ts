/**
 * BILL-CONTROL-1: an approval that comes onto the Issue of a document asks
 * nothing of what was issued before. Whoever writes or reviews that change
 * reads how many there are, and how many of them are still open, counted at
 * that moment. It is told beside the change and is no part of what is signed:
 * documents go on being issued while somebody reads.
 */
import type { PoolClient } from 'pg';

import { physicalNameFor } from '../../compiler/src/storage.js';
import {
  active,
  rows,
  stateFieldIdOf,
  target,
} from '../../canonical-model/src/record-fact.js';
import type { CustomizationPatch } from '../../customization/src/index.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

const plain = (text: unknown) => String(text).trim().toLowerCase();

export async function issuedBeforeSentence(
  client: PoolClient,
  scope: { readonly tenantId: string; readonly environmentId: string },
  live: unknown,
  patch: CustomizationPatch,
): Promise<string | null> {
  const members = patch.kind === 'changeSet' ? patch.patches : [patch];
  const said: string[] = [];
  for (const member of members) {
    if (member.kind !== 'requireApproval' || member.required === false)
      continue;
    const item = rows(live, 'openItems').find(
      (one) => one.entityId === member.entity,
    );
    const machine = rows(live, 'stateMachines').find(
      (one) => active(one) && target(one.entity) === member.entity,
    );
    const issue = item?.issue as { transitionId?: string } | undefined;
    const move = rows(machine, 'transitions').find(
      (one) => one.transitionId === issue?.transitionId,
    );
    if (
      !item ||
      !machine ||
      !move ||
      plain(move.label) !== plain(member.action)
    )
      continue;
    // Already on: a change of who approves meets no document of before it.
    if (move.approval) continue;
    const states = item.states as Record<
      'open' | 'partiallySettled' | 'settled',
      string
    >;
    const label = String(
      rows(live, 'entities').find((one) => one.entityId === member.entity)
        ?.label ?? 'Documents',
    );
    const column = physicalNameFor('column', stateFieldIdOf(machine));
    const { rows: found } = await withModuleRuntimeRole(client, () =>
      client.query<{ issued: string; open: string }>(
        `SELECT count(*) FILTER (WHERE ${column} = ANY($3::text[]))::text AS issued,
                count(*) FILTER (WHERE ${column} = ANY($4::text[]))::text AS open
           FROM north_star_module.${physicalNameFor('table', member.entity)}
          WHERE tenant_id = $1 AND environment_id = $2 AND archived_at IS NULL`,
        [
          scope.tenantId,
          scope.environmentId,
          [states.open, states.partiallySettled, states.settled],
          [states.open, states.partiallySettled],
        ],
      ),
    );
    said.push(
      `“${label}” issued already: ${found[0]!.issued}, and ${found[0]!.open} of them still open. They stay as they are: they can be paid and used as before, and nobody is asked to approve them.`,
    );
  }
  return said.length ? said.join(' ') : null;
}
