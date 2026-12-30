import { authorizeCurrentPolicy, trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestRead, withTrustedRequestTransaction, } from './request-context.js';
import { taxRefusalSentence } from './tax-words.js';
/**
 * TAX-2: the tax catalog's caller (migration 0072, TAX-EVIDENCE-1 s1) and the
 * document-tax read (0079). The permissions are fixed platform IDs on one
 * capability; these bindings let the live policy decide them, so a tenant role
 * can hold them. Every call checks the binding here first, and the SQL checks
 * the live grant and its scope again (a grant revoked between the two
 * refuses there).
 * SALES-TAX-T1: the four catalog and registration rights come with the ledger
 * capability `ledger_account_put` (0296); `document_tax_read` comes with none.
 */
export const TAX_CATALOG_RESOURCE_ID = 'northstar.tax:capability.tax_catalog';
const taxBinding = (action, name, scopeMode) => Object.freeze({
    action,
    permissionId: `northstar.tax:permission.${name}`,
    resourceId: TAX_CATALOG_RESOURCE_ID,
    scopeMode,
});
export const TAX_CATALOG_READ_BINDING = taxBinding('read', 'tax_catalog_read', 'membershipOnly');
export const TAX_CATALOG_WRITE_BINDING = taxBinding('configure', 'tax_catalog_write', 'membershipOnly');
export const TAX_REGISTRATION_READ_BINDING = taxBinding('read', 'registration_read', 'resource');
export const TAX_REGISTRATION_WRITE_BINDING = taxBinding('configure', 'registration_write', 'resource');
export const DOCUMENT_TAX_READ_BINDING = taxBinding('read', 'document_tax_read', 'resource');
export const TAX_CATALOG_BINDINGS = Object.freeze([
    TAX_CATALOG_READ_BINDING,
    TAX_CATALOG_WRITE_BINDING,
    TAX_REGISTRATION_READ_BINDING,
    TAX_REGISTRATION_WRITE_BINDING,
    DOCUMENT_TAX_READ_BINDING,
]);
export class TaxCatalogRefusal extends Error {
    reason;
    name = 'TaxCatalogRefusal';
    /** What a person reads. */
    sentence;
    constructor(reason, detail = '') {
        super(reason);
        this.reason = reason;
        this.sentence = taxRefusalSentence(reason, detail);
    }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const CODE_COLUMNS = `code_id AS "codeId", code, label, version,
  effective_from::text AS "effectiveFrom", components`;
/** The SQL refusal reason (`tax.*`), or the error itself when it is not one. */
function refusal(error) {
    const message = error instanceof Error ? error.message : '';
    if (/^(?:tax|openItem)\.[A-Za-z]+$/u.test(message))
        throw new TaxCatalogRefusal(message, error.detail ?? '');
    throw error;
}
export class PostgresTaxCatalog {
    pool;
    policy;
    constructor(pool, policy) {
        this.pool = pool;
        this.policy = policy;
    }
    /** The active codes in force on a day (tenant-shared). */
    readCodes(view, day) {
        if (!DAY.test(day))
            throw new TaxCatalogRefusal('tax.readUnavailable');
        return this.read(view, TAX_CATALOG_READ_BINDING, null, async (client) => {
            const result = await client.query(`SELECT ${CODE_COLUMNS} FROM platform.tax_read_codes($1::date)`, [day]);
            return result.rows;
        });
    }
    /** One code's version in force on a day; refuses by name. */
    readCode(view, codeId, day) {
        if (!UUID.test(codeId) || !DAY.test(day))
            throw new TaxCatalogRefusal('tax.readUnavailable');
        return this.read(view, TAX_CATALOG_READ_BINDING, null, async (client) => {
            const result = await client.query(`SELECT ${CODE_COLUMNS} FROM platform.tax_read_code($1::uuid,$2::date)`, [codeId, day]);
            return result.rows[0];
        });
    }
    /**
     * Every version with its history, this company's numbers and accounts, in one
     * snapshot (0296). Nothing of another company is in it.
     */
    async readSettings(view, companyId) {
        if (!UUID.test(companyId))
            throw new TaxCatalogRefusal('tax.readUnavailable');
        await this.allow(view, TAX_CATALOG_READ_BINDING, null);
        return this.read(view, TAX_REGISTRATION_READ_BINDING, companyId, async (client) => {
            const row = (await client.query(`SELECT platform.tax_settings_read($1::uuid) AS settings,
                    platform.tax_rules_read($1::uuid) AS rules,
                    platform.ledger_tax_accounts($1::uuid) AS accounts`, [companyId])).rows[0];
            return { ...row.settings, rules: row.rules, accounts: row.accounts };
        });
    }
    /** One company's proofs: of these customers, or of all of them (null). */
    readProofs(view, companyId, customers) {
        if (!UUID.test(companyId) || customers?.some((id) => !UUID.test(id)))
            throw new TaxCatalogRefusal('tax.readUnavailable');
        return this.read(view, TAX_REGISTRATION_READ_BINDING, companyId, async (client) => (await client.query('SELECT platform.tax_proofs_read($1::uuid,$2::uuid[]) AS r', [companyId, customers])).rows[0].r);
    }
    readRegistrations(view, companyId) {
        if (!UUID.test(companyId))
            throw new TaxCatalogRefusal('tax.readUnavailable');
        return this.read(view, TAX_REGISTRATION_READ_BINDING, companyId, async (client) => (await client.query(`SELECT registration_id AS "registrationId", jurisdiction_id AS "jurisdictionId",
                    registration_number AS "registrationNumber", effective_from::text AS "effectiveFrom",
                    effective_to::text AS "effectiveTo"
               FROM platform.tax_read_registrations($1::uuid)`, [companyId])).rows);
    }
    /** A document's stored assessment (0079); refuses outside its company. */
    readDocumentTax(view, companyId, documentEntityId, recordId) {
        if (!UUID.test(companyId) || !UUID.test(recordId))
            throw new TaxCatalogRefusal('tax.readUnavailable');
        return this.read(view, DOCUMENT_TAX_READ_BINDING, companyId, async (client) => {
            const row = (await client.query('SELECT platform.document_tax_read($1,$2::uuid) AS r', [documentEntityId, recordId])).rows[0].r;
            // The company the caller asked under must be the stored one.
            if (row.companyId !== companyId)
                throw new TaxCatalogRefusal('tax.readUnavailable');
            return row;
        });
    }
    /** Step 1 of a confirmation-class change, bound to the view's release and fence. */
    async review(view, action, proposal, companyId = null) {
        await this.allow(view, this.writeBinding(action), companyId);
        return this.write(view, async (client) => {
            const result = await client.query('SELECT platform.tax_review($1::uuid,$2::bigint,$3,$4::jsonb) AS r', [
                view.release.releaseId,
                view.pointer.fence,
                action,
                JSON.stringify(proposal),
            ]);
            return result.rows[0].r;
        });
    }
    /** Step 2: confirm exactly the reviewed digest. */
    async confirm(view, reviewed, companyId = null) {
        if (!UUID.test(reviewed.reviewId))
            throw new TaxCatalogRefusal('tax.reviewUnavailable');
        await this.allow(view, this.writeBinding(reviewed.action), companyId);
        return this.write(view, async (client) => {
            const result = await client.query('SELECT platform.tax_confirm($1::uuid,$2) AS r', [reviewed.reviewId, reviewed.digest]);
            return result.rows[0].r;
        });
    }
    writeBinding(action) {
        return action === 'putRegistration' ||
            action === 'correctNumber' ||
            action === 'putRule' ||
            action === 'putProof' ||
            action === 'endProof'
            ? TAX_REGISTRATION_WRITE_BINDING
            : TAX_CATALOG_WRITE_BINDING;
    }
    async allow(view, binding, companyId) {
        if (binding.scopeMode === 'resource' && companyId === null)
            throw new TaxCatalogRefusal('tax.writeDenied');
        const decision = await authorizeCurrentPolicy(this.policy, view, binding.permissionId, companyId === null ? null : { legalEntityId: companyId });
        if (decision.decision !== 'ALLOW')
            throw new TaxCatalogRefusal(binding.action === 'read' ? 'tax.readUnavailable' : 'tax.writeDenied');
    }
    async read(view, binding, companyId, run) {
        await this.allow(view, binding, companyId);
        return withTrustedRequestRead(this.pool, trustedContextForRequestRuntimeView(view), (client) => run(client).catch(refusal));
    }
    write(view, run) {
        return withTrustedRequestTransaction(this.pool, trustedContextForRequestRuntimeView(view), (client) => run(client).catch(refusal));
    }
}
