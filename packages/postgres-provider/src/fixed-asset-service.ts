import type { Pool } from 'pg';

import type { TrustedRequestContext } from '@north-star/runtime';

import { withTrustedRequestTransaction } from './request-context.js';

/**
 * FIXED-ASSETS-1: the provider side of the fixed-asset block. Every check,
 * amount and refusal lives in the ledger's SQL (migration
 * `fixed_asset_register`); this class only opens trusted transactions.
 *
 * A run is a preview followed by one transaction per asset, because the
 * journal writer admits one entry per transaction. Each asset's post names
 * the previewed amount, so a change between preview and post refuses that
 * asset alone (`fixedAsset.previewChanged`). A run repeated after an
 * interruption posts only what is still due: the SQL returns the live posting
 * of an asset and period instead of writing a second one.
 */

export type FixedAssetRunMode = 'depreciate' | 'reverse';

export interface FixedAssetPreviewRow {
  readonly assetId: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly periodIndex: number;
  readonly periodEnd: string;
  readonly currency: string;
  /** Minor units as decimal text; null outside the asset's life. */
  readonly amount: string | null;
  readonly status:
    | 'due'
    | 'posted'
    | 'behind'
    | 'future'
    | 'notInService'
    | 'complete'
    | 'disposed'
    | 'notPosted'
    | 'laterPeriodPosted';
}

export interface FixedAssetPreview {
  readonly month: string;
  readonly mode: FixedAssetRunMode;
  readonly assets: readonly FixedAssetPreviewRow[];
}

export interface FixedAssetRunResult {
  readonly posted: readonly Readonly<Record<string, unknown>>[];
  readonly refused: readonly {
    readonly assetId: string;
    readonly reason: string;
  }[];
}

export interface FixedAssetRegisterRow {
  readonly assetId: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly currency: string;
  readonly cost: string;
  readonly residual: string;
  readonly accumulated: string;
  readonly netBookValue: string;
  readonly periodsPosted: number;
  readonly disposedOn: string | null;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/u;

export class PostgresFixedAssetService {
  constructor(private readonly pool: Pool) {}

  #write<T>(context: TrustedRequestContext, sql: string, params: unknown[]) {
    return withTrustedRequestTransaction(
      this.pool,
      context,
      async (client) =>
        (await client.query<{ r: T }>(`SELECT ${sql} AS r`, params)).rows[0]!.r,
      'read committed',
    );
  }

  register(
    context: TrustedRequestContext,
    company: string,
    asset: string,
    terms: Readonly<Record<string, unknown>>,
  ) {
    return this.#write<Readonly<Record<string, unknown>>>(
      context,
      'platform.fixed_asset_register($1,$2,$3)',
      [company, asset, JSON.stringify(terms)],
    );
  }

  preview(
    context: TrustedRequestContext,
    company: string,
    month: string,
    mode: FixedAssetRunMode,
  ) {
    if (!MONTH.test(month)) throw new Error('fixedAsset.invalidMonth');
    return this.#write<FixedAssetPreview>(
      context,
      'platform.fixed_asset_preview($1,$2,$3)',
      [company, month, mode],
    );
  }

  read(context: TrustedRequestContext, company: string) {
    return this.#write<FixedAssetRegisterRow[]>(
      context,
      'platform.fixed_asset_read($1)',
      [company],
    );
  }

  /** Preview the month, then post each due asset in its own transaction. */
  async runDepreciation(
    context: TrustedRequestContext,
    company: string,
    month: string,
  ): Promise<FixedAssetRunResult> {
    const preview = await this.preview(context, company, month, 'depreciate');
    return this.#each(preview, (row) =>
      this.#write(context, 'platform.fixed_asset_depreciate($1,$2,$3,$4)', [
        company,
        row.assetId,
        month,
        row.amount,
      ]),
    );
  }

  /** Preview the month, then reverse each asset's newest live period. */
  async runReversal(
    context: TrustedRequestContext,
    company: string,
    month: string,
  ): Promise<FixedAssetRunResult> {
    const preview = await this.preview(context, company, month, 'reverse');
    return this.#each(preview, (row) =>
      this.#write(
        context,
        'platform.fixed_asset_reverse_depreciation($1,$2,$3)',
        [company, row.assetId, month],
      ),
    );
  }

  dispose(
    context: TrustedRequestContext,
    company: string,
    asset: string,
    disposal: Readonly<Record<string, unknown>>,
  ) {
    return this.#write<Readonly<Record<string, unknown>>>(
      context,
      'platform.fixed_asset_dispose($1,$2,$3)',
      [company, asset, JSON.stringify(disposal)],
    );
  }

  async #each(
    preview: FixedAssetPreview,
    post: (row: FixedAssetPreviewRow) => Promise<unknown>,
  ): Promise<FixedAssetRunResult> {
    const posted: Readonly<Record<string, unknown>>[] = [];
    const refused: { assetId: string; reason: string }[] = [];
    for (const row of preview.assets) {
      if (row.status !== 'due') continue;
      try {
        posted.push((await post(row)) as Readonly<Record<string, unknown>>);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        // Only the ledger's named refusals are a per-asset outcome.
        if (!/^(fixedAsset|ledger)\./u.test(reason)) throw error;
        refused.push({ assetId: row.assetId, reason });
      }
    }
    return { posted, refused };
  }
}
