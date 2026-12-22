import type { PoolClient } from 'pg';

import { STOCK_TRACKING_SETTING } from '../../domain/src/inventory/contracts.js';
import type { CurrentPolicyPermissionBinding } from './current-policy.js';

/**
 * LOT-SERIAL-1 (ADR-0016 v2, orchestrator ruling d): the company setting
 * "Track lots and serial numbers" (migration 0237). Until it is on for a
 * company, the posting kernel refuses every movement that carries a tracking
 * number there, and the item write path refuses setting an item to a tracking
 * mode while no company of the environment has it on. It is one-way.
 *
 * Only the owner seat turns it on: the enable permission is a fixed platform ID
 * that no release declares and no seed grants; the SQL checks the live grant on
 * a membership covering the company.
 *
 * The client is a runtime-role client inside a trusted request transaction.
 */
export const STOCK_TRACKING_RESOURCE_ID =
  'northstar.runtime:settings.stock_tracking';

export const STOCK_TRACKING_ENABLE_BINDING = Object.freeze({
  action: 'configure',
  permissionId: 'northstar.runtime:permission.stock_tracking_enable',
  resourceId: STOCK_TRACKING_RESOURCE_ID,
  scopeMode: 'resource',
} as const satisfies CurrentPolicyPermissionBinding);

export { STOCK_TRACKING_SETTING };

export type StockTrackingSwitchRefusalCode =
  'STOCK_TRACKING_DENIED' | 'STOCK_TRACKING_CONFIRMATION_REQUIRED';

export class StockTrackingSwitchRefusal extends Error {
  override readonly name = 'StockTrackingSwitchRefusal';
  constructor(readonly code: StockTrackingSwitchRefusalCode) {
    super(
      code === 'STOCK_TRACKING_DENIED'
        ? `Only the owner can turn on "${STOCK_TRACKING_SETTING.label}".`
        : `Turning on "${STOCK_TRACKING_SETTING.label}" needs its confirmation, word for word.`,
    );
  }
}

/** Is the door open for this company? */
export async function readStockTrackingEnabled(
  client: PoolClient,
  company: string,
): Promise<boolean> {
  const result = await client.query<{ enabled: boolean }>(
    'SELECT north_star_internal.stock_tracking_enabled($1::uuid) AS enabled',
    [company],
  );
  return result.rows[0]?.enabled === true;
}

/**
 * Turns the setting on for a company. `confirmation` must be the exact
 * sentence the screen shows (`STOCK_TRACKING_SETTING.confirmation`).
 * Returns when it was first turned on.
 */
export async function enableStockTracking(
  client: PoolClient,
  company: string,
  confirmation: string,
): Promise<string> {
  try {
    const result = await client.query<{ enabledAt: Date }>(
      'SELECT platform.stock_tracking_enable($1::uuid, $2::text) AS "enabledAt"',
      [company, confirmation],
    );
    return result.rows[0]!.enabledAt.toISOString();
  } catch (error) {
    const message =
      error instanceof Error && 'code' in error ? error.message : '';
    if (
      message === 'STOCK_TRACKING_DENIED' ||
      message === 'STOCK_TRACKING_CONFIRMATION_REQUIRED'
    )
      throw new StockTrackingSwitchRefusal(message);
    throw error;
  }
}
