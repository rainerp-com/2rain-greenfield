/**
 * ACCRUE-1: asked at every Post of a journal, inside its write transaction and
 * before it is applied: was this draft made for something missing, and is that
 * still so? One look-up by the journal's ID; for any other journal nothing else
 * is read. It takes no lock: a paper posted in the very same second is caught
 * afterwards, as "Twice in this month". A way back is never stopped by it.
 *
 * What came, and of how much, is told only to a person who may read everything
 * it was worked out from. Everybody else reads the same words, whether something
 * came or they may simply not read it, so the refusal itself says nothing.
 */
import type { PoolClient } from 'pg';

import { noBillYetOf } from '../../canonical-model/src/no-bill-yet.js';
import { endOfMonth } from '../../canonical-model/src/no-bill-yet-work.js';
import { monthsOn } from '../../canonical-model/src/monthly-books.js';
import type {
  CurrentPolicyGateway,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { mayReadNoBillYet } from './no-bill-yet-action.js';
import {
  noteWords,
  reachInside,
  readNoBillYet,
  TOO_MUCH,
  TOO_MUCH_WORDS,
} from './no-bill-yet-read.js';
import { quoteFulfillmentIdentifier as q } from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { journalShapeOf } from './repeating-journals.js';

export const NO_BILL_YET_NOT_CHECKED =
  'Something this entry rests on has changed or cannot be checked by you. Somebody who may read it has to look at “Expected and not here” first.';

/** Why this draft may not be posted now, in words; null where it may. */
export async function noBillYetPostProblem(
  client: PoolClient,
  {
    view,
    company,
    recordId,
    storage,
    queryGateway,
    policy,
  }: {
    readonly view: RequestRuntimeView;
    readonly company: string;
    readonly recordId: string;
    readonly storage: () => Promise<StorageTargetPayloadV1>;
    readonly queryGateway: SemanticQueryGateway;
    readonly policy: CurrentPolicyGateway | undefined;
  },
): Promise<string | null> {
  const { made } = (
    await client.query<{
      made: {
        readonly part: 'entry' | 'opposite';
        readonly end: string;
        readonly newest: boolean;
      } | null;
    }>('SELECT platform.no_bill_yet_draft($1,$2) AS made', [company, recordId])
  ).rows[0]!;
  if (!made) return null;
  const target = await storage();
  const shape = journalShapeOf(view, target);
  const entity = target.entities.find((e) => e.entityId === shape?.entityId);
  const column = (fieldId: string | undefined) => {
    const found = entity?.columns.find((c) => c.canonicalFieldId === fieldId);
    return found ? `x.${q(found.physicalName)}` : 'NULL::date';
  };
  const [draft] = entity
    ? await withModuleRuntimeRole(
        client,
        async () =>
          (
            await client.query<{ day: string | null; back: string | null }>(
              `SELECT to_char(${column(shape!.roles.date)},'YYYY-MM-DD') AS day,to_char(${column(shape!.roles.reverseOn)},'YYYY-MM-DD') AS back
               FROM north_star_module.${q(entity.physicalTableName)} x
              WHERE x.tenant_id=north_star_internal.trusted_tenant_id() AND x.environment_id=north_star_internal.trusted_environment_id()
                AND x.${q(entity.recordIdentity.column)}=$1::uuid`,
              [recordId],
            )
          ).rows,
      )
    : [];
  const last = endOfMonth(made.end);
  // On any later day the next month would carry the entry beside the paper.
  const back = monthsOn(made.end, 1);
  if (
    draft?.back !== back ||
    !draft.day ||
    draft.day < made.end ||
    draft.day > last
  )
    return `This journal was drafted for something that is expected and not here. Its date has to be in the month that ends on ${last}, and “Reverse on” has to be ${back}, the day after. Reopen the draft and set that right, or archive it.`;
  if (!made.newest)
    return 'This draft was made again since. Reopen and archive this one, and post the newer one.';
  // The opposite only takes out what stands: it rests on no paper.
  if (made.part === 'opposite') return null;
  const rules = noBillYetOf(view.projections.surface.payload);
  if (
    !policy ||
    !(await mayReadNoBillYet(queryGateway, policy, view, company, rules))
  )
    return NO_BILL_YET_NOT_CHECKED;
  const all = await readNoBillYet(
    reachInside(client, false),
    view,
    target,
    company,
  );
  if (all === TOO_MUCH) return TOO_MUCH_WORDS;
  const found = all?.rows.find(({ take }) => take?.draft === recordId);
  if (all && found?.row.state === 'drafted') return null;
  return found
    ? (noteWords(found, all!.kept) ?? NO_BILL_YET_NOT_CHECKED)
    : 'This is not expected any more, or its month is closed. Reopen the draft and archive it.';
}
