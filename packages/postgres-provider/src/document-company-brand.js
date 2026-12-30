import { SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
import { DocumentRequestError } from '../../runtime/src/document-gateway.js';
import { documentQueryDigest, documentSourceField, documentSourceQuery, unavailableBinding, } from './document-template-sources.js';
export const DOCUMENT_BRAND_COMPANY_ENTITY = 'northstar.app:entity.legal_entity';
export const companyQueryId = 'northstar.app:query.legal_entity_get';
export const companyNameFieldId = 'northstar.app:field.legal_entity_name';
export const COMPANY_NAME_NOT_READ = 'A PDF made here carries the name of your company, which your role may not read yet, so nothing was made. Ask the owner to make it.';
// Ledger's light ink and accent tokens on white paper.
const ledgerPrintPalette = { ink: '#17191C', accent: '#0E6670' };
export class LedgerDocumentBrandResolver {
    queries;
    constructor(queries) {
        this.queries = queries;
    }
    async resolve(view, companyId, context, byTick) {
        const defaults = {
            ...ledgerPrintPalette,
            revision: 'platform-default',
        };
        if (!companyId)
            return { ...defaults, displayName: 'Ledger', companySource: null };
        const binding = {
            companyId: null,
            queryId: companyQueryId,
            parentRelationId: null,
        };
        const { query, entity } = documentSourceQuery(view, context, binding, DOCUMENT_BRAND_COMPANY_ENTITY);
        const field = documentSourceField(context, query, entity, companyNameFieldId);
        const brandOf = (displayName, revision) => ({
            ...defaults,
            displayName,
            companySource: {
                ...binding,
                entityId: entity.entityId,
                queryDigest: documentQueryDigest(query),
                fields: [field],
                rows: [{ recordId: companyId, revision }],
            },
        });
        if (byTick) {
            const printed = await byTick();
            if (!printed?.name.trim())
                throw unavailableBinding();
            return brandOf(printed.name, printed.revision);
        }
        const result = await this.queries
            .invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: companyQueryId,
            arguments: { recordId: companyId },
        })
            .catch((error) => {
            // ROLE-CHOICES-1: a role held in one company reads no company yet.
            throw error instanceof SemanticQueryPolicyDeniedError
                ? new DocumentRequestError(403, COMPANY_NAME_NOT_READ)
                : error;
        });
        const [record] = result.records;
        const displayName = record?.values[companyNameFieldId];
        if (result.outcome !== 'exact' ||
            result.records.length !== 1 ||
            record?.recordId !== companyId ||
            record.entityId !== entity.entityId ||
            record.archived ||
            typeof displayName !== 'string' ||
            !displayName.trim())
            throw unavailableBinding();
        return brandOf(displayName, record.revision);
    }
}
