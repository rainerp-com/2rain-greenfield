import type pg from 'pg';

import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import type { UpgradeRefusal } from './customization-service.js';
import { withTrustedRequestTransaction } from './request-context.js';

/** Why a new version was not taken, kept for Customize to show. The same report
 * once more, as at each start, leaves the questions that were worked out for it
 * (UPGRADE-REPAIR-1); that no answer fits is asked again, for we can mend that.
 * Which version was pressed last stays always. Gives what stands there. A file
 * of its own: the start of the application asks for it before the service is
 * loaded, and a service that is loaded later knows no context of the start. */
export async function recordUpgradeRefusal(
  pool: pg.Pool,
  context: TrustedRequestContext,
  diagnostic: UpgradeRefusal,
): Promise<UpgradeRefusal> {
  const { rows } = await withTrustedRequestTransaction(
    pool,
    context,
    async (client) => {
      const row = [
        context.tenantId,
        context.environmentId,
        diagnostic.sourceReleaseId,
        diagnostic.baseReleaseRoot,
      ];
      await client.query(
        `INSERT INTO platform.customization_upgrade_refusals AS told
          (tenant_id, environment_id, source_release_id, base_root, diagnostic) VALUES ($1,$2,$3,$4,$5)
          ON CONFLICT (tenant_id, environment_id, source_release_id, base_root)
          DO UPDATE SET recorded_at = clock_timestamp(), resolved = false, diagnostic = EXCLUDED.diagnostic
            || CASE WHEN told.diagnostic ? 'pressed' THEN jsonb_build_object('pressed', told.diagnostic->'pressed') ELSE '{}' END
            || CASE WHEN jsonb_array_length(told.diagnostic->'asks')>0
                AND (told.diagnostic#>'{report,findings}', told.diagnostic#>'{report,blocked}')
                  = (EXCLUDED.diagnostic#>'{report,findings}', EXCLUDED.diagnostic#>'{report,blocked}')
              THEN jsonb_build_object('asks', told.diagnostic->'asks') ELSE '{}' END
          WHERE told.diagnostic - 'pressed' - 'asks' IS DISTINCT FROM EXCLUDED.diagnostic OR told.resolved`,
        [...row, diagnostic],
      );
      return client.query<{ asks: UpgradeRefusal['asks'] | null }>(
        `SELECT diagnostic->'asks' AS asks FROM platform.customization_upgrade_refusals
          WHERE (tenant_id, environment_id, source_release_id, base_root) = ($1,$2,$3,$4)`,
        row,
      );
    },
  );
  const asks = rows[0]?.asks;
  return asks ? { ...diagnostic, asks } : diagnostic;
}
