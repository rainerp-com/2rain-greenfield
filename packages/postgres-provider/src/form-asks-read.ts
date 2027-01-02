/**
 * STAR-1: what the save of a form asks, read from the statements of the design
 * that is live (`form-musts.ts`), and of what is filled in elsewhere whether the
 * company has it. It tells words that stand in the design and one yes or no; it
 * reads no record and gives nobody a right.
 */
import type { Pool, PoolClient } from 'pg';

import {
  formContracts,
  type FormContract,
} from '../../canonical-model/src/form-musts.js';
import { designInUse } from '../../canonical-model/src/parts-away.js';
import { CALENDAR } from '../../canonical-model/src/config-contract.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { readCompanyCivilDays } from './company-civil-days.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { withTrustedRequestRead } from './request-context.js';

/** Whether a company has what is filled in on another page, by the name that the
 * contract gives it. What stands here not is “not known”, and nothing is said. */
const HAS: Readonly<
  Record<string, (client: PoolClient, company: string) => Promise<boolean>>
> = Object.freeze({
  [CALENDAR.id]: async (client, company) =>
    (await readCompanyCivilDays(client, company, new Date(), [0])).has(0),
});

/** Of the acts of one form, and only what the company lacks of what is filled
 * in elsewhere. Null: it could not be read, and the form looks as always. */
export type FormAsksRead = (
  view: RequestRuntimeView,
  operationIds: readonly string[],
  company: string | null,
) => Promise<ReadonlyMap<string, FormContract> | null>;

/** So many releases are kept; each is worked out once. */
const MOST_KEPT = 16;

export function formAsksRead(pool: Pool): FormAsksRead {
  const known = new Map<string, Promise<ReadonlyMap<string, FormContract>>>();
  const contractsOf = (view: RequestRuntimeView) => {
    const root = `${view.tenantId} ${view.environmentId} ${view.release.releaseId} ${view.release.contentHash}`;
    const before = known.get(root);
    if (before) return before;
    const made = withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query<{ design: Buffer }>(
          `SELECT revision.desired_state AS design
             FROM platform.tenant_releases AS release
             JOIN platform.app_package_revisions AS revision
               ON (revision.tenant_id, revision.revision_id) =
                  (release.tenant_id, release.app_package_revision_id)
            WHERE (release.tenant_id, release.environment_id, release.release_id, release.content_hash)
                = ($1, $2, $3, $4)`,
          [
            view.tenantId,
            view.environmentId,
            view.release.releaseId,
            view.release.contentHash,
          ],
        ),
    ).then(({ rows }) => {
      if (!rows[0]) throw new Error('the design of this release is not here');
      return formContracts(
        designInUse(JSON.parse(rows[0].design.toString('utf8'))),
      );
    });
    if (known.size >= MOST_KEPT) known.delete([...known.keys()][0]!);
    known.set(root, made);
    // A read that failed is tried again by the next form.
    made.catch(() => known.delete(root));
    return made;
  };
  return async (view, operationIds, company) => {
    try {
      const contracts = await contractsOf(view);
      const asked = new Map<string, FormContract>();
      for (const id of operationIds) {
        const contract = contracts.get(id);
        if (!contract) continue;
        const elsewhere = [];
        for (const one of contract.elsewhere) {
          const has = Object.hasOwn(HAS, one.value) ? HAS[one.value] : null;
          if (
            has &&
            company &&
            !(await withTrustedRequestRead(
              pool,
              trustedContextForRequestRuntimeView(view),
              (client) =>
                withModuleRuntimeRole(client, () => has(client, company)),
            ).catch(() => true))
          )
            elsewhere.push(one);
        }
        asked.set(id, { ...contract, elsewhere });
      }
      return asked;
    } catch {
      return null;
    }
  };
}
