import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { DocumentRequestError } from '../../runtime/src/document-gateway.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  documentQueryDigest,
  documentSourceField,
  documentSourceQuery,
  unavailableBinding,
  type DocumentQuerySource,
  type DocumentSourceContext,
} from './document-template-sources.js';

export const DOCUMENT_BRAND_COMPANY_ENTITY =
  'northstar.app:entity.legal_entity';
export const companyQueryId = 'northstar.app:query.legal_entity_get';
export const companyNameFieldId = 'northstar.app:field.legal_entity_name';

export const COMPANY_NAME_NOT_READ =
  'A PDF made here carries the name of your company, which your role may not read yet, so nothing was made. Ask the owner to make it.';

// Ledger's light ink and accent tokens on white paper.
const ledgerPrintPalette = { ink: '#17191C', accent: '#0E6670' };

export interface CompanyDocumentBrand {
  readonly revision: string;
  readonly displayName: string;
  readonly ink: string;
  readonly accent: string;
  readonly companySource: DocumentQuerySource | null;
}

/** ROLE-PDF-1: the printed name alone, as the database gives it for the tick. */
export type PrintedCompanyRead = () => Promise<{
  readonly name: string;
  readonly revision: number;
} | null>;

export interface CompanyDocumentBrandResolver {
  resolve(
    view: RequestRuntimeView,
    companyId: string | null,
    context: DocumentSourceContext,
    /** Given only for who makes papers by the tick of a role. */
    byTick?: PrintedCompanyRead,
  ): Promise<CompanyDocumentBrand>;
}

export class LedgerDocumentBrandResolver implements CompanyDocumentBrandResolver {
  constructor(private readonly queries: SemanticQueryGateway) {}

  async resolve(
    view: RequestRuntimeView,
    companyId: string | null,
    context: DocumentSourceContext,
    byTick?: PrintedCompanyRead,
  ): Promise<CompanyDocumentBrand> {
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
    const { query, entity } = documentSourceQuery(
      view,
      context,
      binding,
      DOCUMENT_BRAND_COMPANY_ENTITY,
    );
    const field = documentSourceField(
      context,
      query,
      entity,
      companyNameFieldId,
    );
    const brandOf = (displayName: string, revision: number) => ({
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
      if (!printed?.name.trim()) throw unavailableBinding();
      return brandOf(printed.name, printed.revision);
    }
    const result = await this.queries
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: companyQueryId,
        arguments: { recordId: companyId },
      })
      .catch((error: unknown) => {
        // ROLE-CHOICES-1: a role held in one company reads no company yet.
        throw error instanceof SemanticQueryPolicyDeniedError
          ? new DocumentRequestError(403, COMPANY_NAME_NOT_READ)
          : error;
      });
    const [record] = result.records;
    const displayName = record?.values[companyNameFieldId];
    if (
      result.outcome !== 'exact' ||
      result.records.length !== 1 ||
      record?.recordId !== companyId ||
      record.entityId !== entity.entityId ||
      record.archived ||
      typeof displayName !== 'string' ||
      !displayName.trim()
    )
      throw unavailableBinding();
    return brandOf(displayName, record.revision);
  }
}
