import type pg from 'pg';

import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import type { UpgradeRefusal } from './customization-service.js';
import { withTrustedRequestTransaction } from './request-context.js';

/** Why a new version was not taken, kept for Customize to show. A file of its
 * own: the start of the application asks for it before the service is loaded,
 * and a service that is loaded later knows no context of the start. */
export async function recordUpgradeRefusal(
  pool: pg.Pool,
  context: TrustedRequestContext,
  diagnostic: UpgradeRefusal,
): Promise<UpgradeRefusal> {
  await withTrustedRequestTransaction(pool, context, (client) =>
    client.query(
      `INSERT INTO platform.customization_upgrade_refusals
          (tenant_id, environment_id, source_release_id, base_root, diagnostic) VALUES ($1,$2,$3,$4,$5)
          ON CONFLICT (tenant_id, environment_id, source_release_id, base_root)
          DO UPDATE SET diagnostic = EXCLUDED.diagnostic, recorded_at = clock_timestamp(), resolved = false
          WHERE customization_upgrade_refusals.diagnostic IS DISTINCT FROM EXCLUDED.diagnostic OR customization_upgrade_refusals.resolved`,
      [
        context.tenantId,
        context.environmentId,
        diagnostic.sourceReleaseId,
        diagnostic.baseReleaseRoot,
        diagnostic,
      ],
    ),
  );
  return diagnostic;
}
