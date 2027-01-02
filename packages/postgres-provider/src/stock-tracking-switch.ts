import type { PoolClient } from 'pg';

import { STOCK_TRACKING_SETTING } from '../../canonical-model/src/stock-tracking.js';

/**
 * LOT-SERIAL-1 (ADR-0016 v2, orchestrator ruling d): the company setting
 * "Track lots and serial numbers" (migration 0244). Until it is on for a
 * company, the posting kernel refuses every movement that carries a tracking
 * number there, and the item write path refuses setting an item to a tracking
 * mode while no company of the environment has it on. It is one-way.
 *
 * Only the owner seat turns it on. There is no permission for it, so no role
 * can be given it, whatever else the role holds; an AI employee is refused.
 *
 * The client is a runtime-role client inside a trusted request transaction.
 */
export { STOCK_TRACKING_SETTING };

export type StockTrackingSwitchRefusalCode =
  | 'STOCK_TRACKING_BUSY'
  | 'STOCK_TRACKING_COMPANY_UNKNOWN'
  | 'STOCK_TRACKING_CONFIRMATION_REQUIRED'
  | 'STOCK_TRACKING_DENIED';

const REFUSALS: Readonly<Record<StockTrackingSwitchRefusalCode, string>> = {
  STOCK_TRACKING_COMPANY_UNKNOWN: `"${STOCK_TRACKING_SETTING.label}" is turned on for one of your own active companies.`,
  STOCK_TRACKING_CONFIRMATION_REQUIRED: `Turning on "${STOCK_TRACKING_SETTING.label}" needs its confirmation, word for word.`,
  STOCK_TRACKING_BUSY: `Somebody is saving right now, so "${STOCK_TRACKING_SETTING.label}" was not turned on. Press it again.`,
  STOCK_TRACKING_DENIED: `Only the owner can turn on "${STOCK_TRACKING_SETTING.label}".`,
};

export class StockTrackingSwitchRefusal extends Error {
  override readonly name = 'StockTrackingSwitchRefusal';
  constructor(readonly code: StockTrackingSwitchRefusalCode) {
    super(REFUSALS[code]);
  }
}

/** Every company that has it on, and whether the reader holds the owner seat. */
export async function readStockTrackingState(client: PoolClient): Promise<{
  readonly owner: boolean;
  readonly enabledAt: ReadonlyMap<string, string>;
}> {
  const owner = await client.query<{ owner: boolean }>(
    'SELECT platform.stock_tracking_owner() AS owner',
  );
  const companies = await client.query<{ company: string; at: Date }>(
    'SELECT company::text AS company, enabled_at AS at FROM platform.stock_tracking_companies()',
  );
  return {
    owner: owner.rows[0]?.owner === true,
    enabledAt: new Map(
      companies.rows.map((row) => [row.company, row.at.toISOString()]),
    ),
  };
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
    if (Object.hasOwn(REFUSALS, message))
      throw new StockTrackingSwitchRefusal(
        message as StockTrackingSwitchRefusalCode,
      );
    throw error;
  }
}
