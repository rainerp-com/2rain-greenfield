import { withTrustedRequestTransaction } from './request-context.js';
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/u;
export class PostgresFixedAssetService {
    pool;
    constructor(pool) {
        this.pool = pool;
    }
    #write(context, sql, params) {
        return withTrustedRequestTransaction(this.pool, context, async (client) => (await client.query(`SELECT ${sql} AS r`, params)).rows[0].r, 'read committed');
    }
    register(context, company, asset, terms) {
        return this.#write(context, 'platform.fixed_asset_register($1,$2,$3)', [company, asset, JSON.stringify(terms)]);
    }
    preview(context, company, month, mode) {
        if (!MONTH.test(month))
            throw new Error('fixedAsset.invalidMonth');
        return this.#write(context, 'platform.fixed_asset_preview($1,$2,$3)', [company, month, mode]);
    }
    read(context, company) {
        return this.#write(context, 'platform.fixed_asset_read($1)', [company]);
    }
    /** Preview the month, then post each due asset in its own transaction. */
    async runDepreciation(context, company, month) {
        const preview = await this.preview(context, company, month, 'depreciate');
        return this.#each(preview, (row) => this.#write(context, 'platform.fixed_asset_depreciate($1,$2,$3,$4)', [
            company,
            row.assetId,
            month,
            row.amount,
        ]));
    }
    /** Preview the month, then reverse each asset's newest live period. */
    async runReversal(context, company, month) {
        const preview = await this.preview(context, company, month, 'reverse');
        return this.#each(preview, (row) => this.#write(context, 'platform.fixed_asset_reverse_depreciation($1,$2,$3)', [company, row.assetId, month]));
    }
    dispose(context, company, asset, disposal) {
        return this.#write(context, 'platform.fixed_asset_dispose($1,$2,$3)', [company, asset, JSON.stringify(disposal)]);
    }
    async #each(preview, post) {
        const posted = [];
        const refused = [];
        for (const row of preview.assets) {
            if (row.status !== 'due')
                continue;
            try {
                posted.push((await post(row)));
            }
            catch (error) {
                const reason = error instanceof Error ? error.message : String(error);
                // Only the ledger's named refusals are a per-asset outcome.
                if (!/^(fixedAsset|ledger)\./u.test(reason))
                    throw error;
                refused.push({ assetId: row.assetId, reason });
            }
        }
        return { posted, refused };
    }
}
