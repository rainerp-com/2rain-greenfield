import { randomUUID } from 'node:crypto';
import { canonicalize } from '@north-star/canonical-model';
import { STATEMENT_CHILDREN, STATEMENT_ENTITY, STATEMENT_HEADER, STATEMENT_HEADER_FIELDS, STATEMENT_LINE_FIELDS, STATEMENT_PARENT, statementField, } from '../../canonical-model/src/customer-statement.js';
import { DOCUMENT_TEMPLATE_MAX_ROWS, DOCUMENT_TEMPLATE_RENDERER, } from '../../canonical-model/src/documents.js';
import { openItemDetailQueryId, summarizeOpenItems, } from '../../canonical-model/src/open-item-detail.js';
import { DEFAULT_AGE_BANDS } from '../../canonical-model/src/grouped-aggregate-v2.js';
import { DocumentsProjectionSchema } from '../../canonical-model/src/schemas.js';
import { documentDeadline, DocumentRequestError, } from '../../runtime/src/document-gateway.js';
import { legalEntityIdsFromIssuedReadScope, trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import { documentDigest, validateDocumentContent, } from './document-content.js';
import { renderDocumentPdf } from './document-pdf.js';
import { documentDatabaseError, scanStage } from './document-scan-stage.js';
import { materializeDocumentTemplate, safeDocumentPdfText, } from './document-template-sources.js';
import { activeReportCompany } from './grouped-report.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { companyAccountHorizon, readOpenItemDetail, } from './open-item-detail.js';
import { currentPolicyVersionOf } from './current-policy.js';
import { atIsolation, withReadSnapshot, withTrustedRequestRead, withTrustedRequestTransaction, } from './request-context.js';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const sha256 = /^[0-9a-f]{64}$/u;
const unavailable = () => new DocumentRequestError(404, 'This customer statement is unavailable.');
const changed = () => new DocumentRequestError(409, 'The account or template changed. Review the statement again.');
const exactPdfAmount = /^-?\d{1,38}(?:\.\d{1,20})?$/u;
export class PostgresCustomerStatements {
    pool;
    queries;
    release;
    brandResolver;
    scanner;
    scannerPool;
    constructor(pool, queries, release, brandResolver, scanner, scannerPool) {
        this.pool = pool;
        this.queries = queries;
        this.release = release;
        this.brandResolver = brandResolver;
        this.scanner = scanner;
        this.scannerPool = scannerPool;
    }
    async history(view, company, partyType, party, currency) {
        if (!uuid.test(company) || !uuid.test(party))
            throw unavailable();
        return this.#transaction(view, documentDeadline(), async (client) => {
            const result = await client.query('SELECT id,edition,predecessor,date::text,currency,issued FROM platform.list_statement_editions($1,$2,$3,$4)', [company, partyType, party, currency]);
            return result.rows;
        });
    }
    async review(view, selection, deadline = documentDeadline()) {
        const snapshot = await this.#previewSnapshot(view, selection, deadline);
        const { net, charges, credit, overdue, customer, lineCount } = snapshot.header;
        return {
            digest: snapshot.digest,
            day: snapshot.header.horizon.businessDate,
            company: snapshot.brand.displayName,
            customer,
            net,
            charges,
            credit,
            overdue,
            lineCount,
        };
    }
    async preview(view, selection, digest, deadline) {
        const snapshot = await this.#previewSnapshot(view, selection, deadline);
        if (digest !== snapshot.digest)
            throw changed();
        const { bytes } = await renderStatement(snapshot, snapshot.lines, null, deadline);
        // Recheck the release and policy before handing off the preview bytes.
        await this.#transaction(view, deadline, async () => undefined);
        return bytes;
    }
    async capture(view, selection, digest, occurrence, predecessor, deadline) {
        if (!uuid.test(selection.companyId) ||
            !uuid.test(selection.partyId) ||
            !uuid.test(occurrence) ||
            !sha256.test(digest) ||
            (predecessor !== null && !uuid.test(predecessor)))
            throw unavailable();
        const replay = async (client) => {
            const { rows } = await client.query('SELECT platform.statement_capture_for_occurrence($1,$2,$3,$4,$5,$6,$7,$8) AS id', [
                selection.companyId,
                occurrence,
                digest,
                selection.partyId,
                predecessor,
                selection.currency,
                selection.templateId,
                selection.surfaceId,
            ]);
            return rows[0].id;
        };
        const prior = await this.#transaction(view, deadline, replay);
        if (prior)
            return prior;
        const prepared = await this.#prepare(view, selection);
        try {
            return await this.#transaction(view, deadline, async (client) => {
                const retry = await replay(client);
                if (retry)
                    return retry;
                const snapshot = await this.#readSelection(client, view, selection, prepared);
                if (snapshot.digest !== digest)
                    throw changed();
                // Refuse a statement the PDF cannot print before its edition is
                // claimed: a captured edition can never be changed or removed.
                await this.#assertPrintable(snapshot, deadline);
                const { rows } = await client.query('SELECT platform.capture_customer_statement($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS id', [
                    selection.companyId,
                    view.release.releaseId,
                    view.pointer.fence,
                    occurrence,
                    predecessor,
                    selection.partyId,
                    snapshot.template,
                    snapshot.brand,
                    snapshot.header,
                    JSON.stringify(snapshot.lines),
                    digest,
                ]);
                return rows[0].id;
            }, { repeatable: true });
        }
        catch (error) {
            if (error instanceof Error && 'code' in error && error.code === '23505') {
                const winner = await this.#transaction(view, deadline, replay);
                if (winner)
                    return winner;
                throw new DocumentRequestError(409, 'This statement edition already exists. Resume the pending edition, or open the issued edition to correct it.');
            }
            throw error;
        }
    }
    async #assertPrintable(snapshot, deadline) {
        try {
            await renderStatement(snapshot, snapshot.lines, null, deadline);
        }
        catch (error) {
            if (error instanceof DocumentRequestError &&
                error.status === 422 &&
                /cannot render/u.test(error.message))
                throw new DocumentRequestError(422, 'This statement contains text the PDF font cannot render. Correct the customer, company or document names, then issue it again.');
            throw error;
        }
    }
    async publish(view, company, id, deadline) {
        if (!uuid.test(company) || !uuid.test(id))
            throw unavailable();
        const frozen = await this.#transaction(view, deadline, async (client) => {
            const { rows } = await client.query('SELECT platform.statement_publication_receipt($1,$2) AS receipt', [company, id]);
            const receipt = rows[0].receipt;
            if (receipt)
                return { receipt };
            const { rows: headers } = await client.query("SELECT platform.read_statement_header($1,$2,'upload') AS capture", [
                company,
                id,
            ]);
            const capture = headers[0].capture;
            if (!capture)
                throw unavailable();
            const { rows: lines } = await client.query("SELECT ordinal,line FROM platform.read_statement_children($1,$2,'upload')", [company, id]);
            if (lines.length !== capture.header.lineCount ||
                lines.some((line, index) => line.ordinal !== index + 1))
                throw unavailable();
            return { capture, lines: lines.map(({ line }) => line) };
        });
        if ('receipt' in frozen && frozen.receipt)
            return frozen.receipt;
        if (!this.scanner || (!('scanStaged' in this.scanner) && !this.scannerPool))
            throw new DocumentRequestError(503, 'Statement captured. Resume publication when the document scanner is available.');
        const { capture, lines } = frozen;
        const identity = statementIdentity(capture);
        const { bytes, input } = await renderStatement(capture, lines, identity, deadline);
        const hash = documentDigest(bytes);
        const upload = randomUUID();
        const name = `${capture.template.label.slice(0, 140)} ${identity}.pdf`.replace(/[\\/\p{Cc}\p{Cf}]/gu, '_');
        const querySource = (queryId, parentRelationId) => ({
            queryId,
            parentRelationId,
            companyId: company,
            entityId: STATEMENT_ENTITY,
            queryDigest: capture.digest,
            fields: [],
            rows: [],
        });
        const source = {
            templateId: capture.template.templateId,
            revisionId: capture.template.revisionId,
            issuedIdentity: identity,
            releaseRoot: capture.releaseRoot,
            renderer: DOCUMENT_TEMPLATE_RENDERER,
            brandRevision: capture.brand.revision,
            companyBrandSource: capture.brand.companySource,
            recordId: id,
            statementDigest: capture.digest,
            queries: [
                querySource(STATEMENT_HEADER, null),
                querySource(STATEMENT_CHILDREN, STATEMENT_PARENT),
            ],
            logo: null,
            inputDigest: documentDigest(Buffer.from(canonicalize({ capture: capture.digest, input }))),
        };
        await this.#transaction(view, deadline, async (client) => {
            await client.query('SELECT platform.stage_document_upload($1,$2,$3,$4,NULL,NULL,$5,$6,$7,$8)', [
                company,
                STATEMENT_ENTITY,
                id,
                upload,
                name,
                'application/pdf',
                bytes,
                source,
            ]);
        });
        const scanner = this.scanner;
        const clean = 'scanStaged' in scanner
            ? await scanner.scanStaged({
                tenantId: view.tenantId,
                environmentId: view.environmentId,
                principalId: view.principalId,
                uploadId: upload,
                digest: hash,
            }, deadline.signal)
            : await scanStage(this.scannerPool, scanner, view, upload, hash, bytes, 'application/pdf', deadline);
        if (!clean)
            throw new DocumentRequestError(422, 'The statement did not pass content screening.');
        const policy = this.scanner.policyVersion;
        return this.#transaction(view, deadline, async (client) => {
            const { rows } = await client.query('SELECT platform.publish_customer_statement($1,$2,$3,$4,$5,$6) AS metadata', [company, id, upload, hash, policy, view.release.releaseId]);
            return rows[0].metadata;
        }, { publication: true });
    }
    async download(view, company, id, deliver, deadline) {
        if (!uuid.test(company) || !uuid.test(id))
            throw unavailable();
        await this.#transaction(view, deadline, async (client) => {
            const { rows } = await client.query('SELECT * FROM platform.download_customer_statement($1,$2)', [
                company,
                id,
            ]);
            const published = rows[0];
            if (!published)
                throw unavailable();
            deadline.remainingMilliseconds();
            deliver(published.metadata, published.bytes);
        });
    }
    async #prepare(view, selection) {
        if (!uuid.test(selection.companyId) || !uuid.test(selection.partyId))
            throw unavailable();
        const projection = view.projections.documents;
        const templates = projection &&
            DocumentsProjectionSchema.parse(projection.payload).templates;
        const pointer = templates?.pointers.find((entry) => entry.templateId === selection.templateId);
        const template = templates?.revisions.find((entry) => entry.templateId === selection.templateId &&
            entry.revisionId === pointer?.activeRevisionId);
        if (template?.documentKind !== 'customerStatement' ||
            template.statementSource?.accountSurfaceId !== selection.surfaceId ||
            !template.statementSource.companies.includes(selection.companyId) ||
            template.format.currency !== selection.currency)
            throw unavailable();
        const authorization = await this.queries.authorizeOpenItemDetail(view, openItemDetailQueryId(selection.surfaceId), selection.companyId);
        if (!authorization ||
            authorization.scope.policyVersion !== view.entryPolicyVersion ||
            legalEntityIdsFromIssuedReadScope(authorization.scope, view)[0] !==
                selection.companyId)
            throw unavailable();
        const { storage, documentFields } = await this.release(view.release.releaseId);
        if (!storage || !documentFields)
            throw unavailable();
        const brand = await this.brandResolver.resolve(view, selection.companyId, {
            storage,
            fields: documentFields,
        });
        return { ...authorization, storage, template, brand };
    }
    async #previewSnapshot(view, selection, deadline) {
        const prepared = await this.#prepare(view, selection);
        return withReadSnapshot(this.pool, () => withTrustedRequestRead(this.pool, trustedContextForRequestRuntimeView(view), async (client, held) => {
            if (!held ||
                currentPolicyVersionOf(held.policyVersion) !==
                    view.entryPolicyVersion)
                throw unavailable();
            const active = await client.query('SELECT 1 FROM platform.active_release_pointers WHERE (tenant_id,environment_id,pointer_id,release_id,fence)=($1,$2,$3,$4,$5)', [
                view.tenantId,
                view.environmentId,
                view.pointer.pointerId,
                view.release.releaseId,
                view.pointer.fence,
            ]);
            if (!active.rowCount)
                throw unavailable();
            return this.#readSelection(client, view, selection, prepared);
        }), { retry: false, deadline }).catch((error) => documentDatabaseError(error, deadline));
    }
    async #readSelection(client, view, selection, prepared) {
        const { storage, template, brand, binding, partyCompanyIds, maximumFacts } = prepared;
        const company = selection.companyId;
        const allowed = await client.query('SELECT platform.statement_preview_allowed($1,$2,$3,$4,$5) AS allowed', [
            company,
            view.release.releaseId,
            selection.surfaceId,
            brand.companySource,
            selection.partyId,
        ]);
        if (!allowed.rows[0]?.allowed)
            throw unavailable();
        const horizon = await companyAccountHorizon(client, company);
        const detail = await withModuleRuntimeRole(client, async () => {
            if (!(await activeReportCompany(client, storage.entities, view.tenantId, view.environmentId, company)))
                throw unavailable();
            return readOpenItemDetail(client, storage, binding, {
                tenantId: view.tenantId,
                environmentId: view.environmentId,
                company,
                partyId: selection.partyId,
                partyCompanyIds,
            }, { ...REPORT_READER_POLICY, facts: maximumFacts });
        });
        if (detail.kind !== 'detail') {
            if (detail.kind === 'narrow')
                throw new DocumentRequestError(422, 'Statement line limit exceeded. A customer statement can contain at most 100 lines.');
            throw unavailable();
        }
        const accounts = summarizeOpenItems(detail.rows, horizon.businessDate);
        const account = accounts.find(({ currency }) => currency === selection.currency);
        if (!account && accounts.every(({ currency }) => currency !== null))
            throw new DocumentRequestError(422, 'There are no open items to state for this customer in this currency.');
        if (!account || accounts.some(({ currency }) => currency === null))
            throw unavailable();
        const { details: lines, net, debit: charges, credit, overdue, bands, } = account;
        if (lines.length > DOCUMENT_TEMPLATE_MAX_ROWS)
            throw new DocumentRequestError(422, 'Statement line limit exceeded. A customer statement can contain at most 100 lines.');
        if (net === null ||
            charges === null ||
            credit === null ||
            overdue === null ||
            ![net, charges, credit, overdue].every((amount) => exactPdfAmount.test(amount)))
            throw unavailable();
        const header = {
            horizon,
            customer: account.partyTitle,
            currency: selection.currency,
            net,
            charges,
            credit,
            overdue,
            bands,
            bandEdges: DEFAULT_AGE_BANDS,
            lineCount: lines.length,
        };
        // The as-read instant is evidence. Only the resolved calendar and civil
        // date must remain stable from review to capture.
        const civilHorizon = { ...horizon, readInstant: null };
        const digest = documentDigest(Buffer.from(canonicalize({
            releaseRoot: view.release.contentHash,
            fence: view.pointer.fence,
            binding,
            template,
            brand,
            header: { ...header, horizon: civilHorizon },
            lines,
        })));
        return { template, brand, header, lines, digest };
    }
    #transaction(view, deadline, work, options = {}) {
        const body = async (client) => {
            const epoch = /^northstar\.current-policy\/(\d+)$/u.exec(view.entryPolicyVersion)?.[1];
            if (!epoch)
                throw unavailable();
            const result = await client.query('SELECT platform.statement_lock_view($1,$2,$3,$4) AS locked', [
                view.pointer.pointerId,
                view.release.releaseId,
                view.pointer.fence,
                epoch,
            ]);
            if (!result.rows[0]?.locked)
                throw unavailable();
            return work(client);
        };
        return withTrustedRequestTransaction(this.pool, trustedContextForRequestRuntimeView(view), options.repeatable ? atIsolation('REPEATABLE READ', body) : body, deadline.remainingMilliseconds, options.publication ? deadline.beginPublicationCommit : undefined).catch((error) => documentDatabaseError(error, deadline));
    }
}
function statementIdentity(capture) {
    return `${capture.header.horizon.businessDate} - Edition ${capture.edition}`;
}
async function renderStatement(frozen, lines, identity, deadline) {
    const { template, brand, header } = frozen;
    const french = template.format.locale === 'fr-CA';
    if (template.format.currency !== header.currency)
        throw unavailable();
    const row = (values) => ({
        values: Object.fromEntries(Object.entries(values).map(([role, value]) => [
            statementField(role),
            value,
        ])),
    });
    const { input: contents } = await materializeDocumentTemplate(template, identity === null, async (query, parent, fields) => {
        const isHeader = query === STATEMENT_HEADER && parent === null;
        if (!isHeader &&
            (query !== STATEMENT_CHILDREN || parent !== STATEMENT_PARENT))
            throw unavailable();
        const available = isHeader
            ? STATEMENT_HEADER_FIELDS
            : STATEMENT_LINE_FIELDS;
        const selected = new Map(Object.entries(available).map(([role, kind]) => {
            const fieldId = statementField(role);
            return [
                fieldId,
                {
                    fieldId,
                    classification: 'internal',
                    fieldKind: kind,
                    ...(kind === 'moneyFieldType' && {
                        currencyCode: header.currency,
                    }),
                    ...(role === 'due_date' && {
                        absentText: french ? 'Sans échéance' : 'No due date',
                    }),
                    ...(role === 'net' && {
                        negativeLabel: french
                            ? 'crédit au compte'
                            : 'credit on account',
                    }),
                    ...(role === 'document_date' && {
                        absentText: 'No document date',
                    }),
                },
            ];
        }));
        return {
            fields: new Map(fields.map((field) => {
                const binding = selected.get(field);
                if (!binding)
                    throw unavailable();
                return [field, binding];
            })),
            rows: isHeader
                ? [
                    row({
                        identity,
                        customer: header.customer,
                        date: header.horizon.businessDate,
                        currency: header.currency,
                        charges: header.charges,
                        credit: header.credit,
                        net: header.net,
                        overdue: header.overdue,
                    }),
                ]
                : lines.map((line) => row({
                    number: line.number,
                    document_date: line.documentDate,
                    due_date: line.dueDate,
                    original: line.total,
                    applied: line.applied,
                    open: line.residual +
                        (line.side === 'credit' ? ' credit' : ' debit'),
                })),
        };
    });
    const input = {
        ...contents,
        name: safeDocumentPdfText(brand.displayName),
        ink: brand.ink,
        accent: brand.accent,
        logoDataUri: null,
    };
    const bytes = await renderDocumentPdf(input, deadline.signal);
    // A 100-line statement is the largest platform-made PDF; give its structure
    // check three times the upload bound on a slow runner.
    await validateDocumentContent(bytes, 'application/pdf', deadline.signal);
    return { bytes, input };
}
