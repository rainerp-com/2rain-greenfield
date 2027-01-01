import { ROLE_CHOICE_LABELS } from '../../customization/src/role-choice-words.js';
import { fieldsWithheldFrom } from '../../runtime/src/agreed-prices.js';
import {
  cancelledStagesOf,
  stageFieldOf,
} from '../../runtime/src/bill-stages.js';
import { firstStageOf } from './first-stage.js';
import { PostgresCustomerStatements } from './customer-statements.js';
import { documentDatabaseError, scanStage } from './document-scan-stage.js';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { canonicalize } from '@north-star/canonical-model';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import {
  DOCUMENT_PERMISSIONS,
  EVERY_FILE,
  filesTakenHere,
  DOCUMENT_TEMPLATE_MAX_LINES,
  DOCUMENT_TEMPLATE_RENDERER,
  documentAttachPermission,
  documentAttachOperation,
  documentGenerateOperation,
  documentPaperPermission,
  documentSendPermission,
} from '../../canonical-model/src/documents.js';
import type { DocumentTemplateRevision } from '../../canonical-model/src/document-template-schema.js';
import { DocumentsProjectionSchema } from '../../canonical-model/src/schemas.js';
import {
  DocumentRequestError,
  type DocumentGateway,
  type ContactRecordAccess,
  type RecordSignatures,
  type DocumentDeadline,
  DOCUMENT_PAGE_SIZE,
  documentDeadline,
  type DocumentMetadata,
  type SmallPictureShown,
  type DocumentTarget,
  type DocumentUpload,
  type FileChanges,
  type FileTurn,
  type LabelledThing,
  type LabelPaper,
  type LabelRequest,
  type LinkSetDisclosure,
} from '../../runtime/src/document-gateway.js';
import {
  fileMissedWords,
  type FileMissed,
} from '../../runtime/src/file-text-missed.js';
import { isLabel, MAX_LABELS } from '../../canonical-model/src/label-paper.js';
import {
  isRowPaper,
  ROW_PAPER_ALONE,
} from '../../canonical-model/src/row-papers.js';
import {
  codeToPrint,
  type RecordCodesGateway,
} from '../../runtime/src/record-codes.js';
import { linkSetOpenLinksSentence } from '../../canonical-model/src/link-set-dependents.js';
import {
  authorizeCurrentPolicy,
  LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  QUERY_BOUNDARY_PERMISSION_ID,
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type RegisteredQueryDefinition,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  currentPolicyVersionOf,
  withRecordCompanyPolicyClient,
  type CurrentPolicyPermissionBinding,
  type PostgresCurrentPolicyGateway,
} from './current-policy.js';
import {
  documentDigest,
  validateDocumentContent,
  type DocumentScanner,
  type StagedDocumentScanner,
} from './document-content.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  withReadSnapshot,
  setTransactionDeadline,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import {
  OPERATION_BOUNDARY_PERMISSION_ID,
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { PostgresDocumentPublication } from './document-publication.js';

import {
  companyQueryId,
  DOCUMENT_BRAND_COMPANY_ENTITY,
  type CompanyDocumentBrandResolver,
} from './document-company-brand.js';
import { fileTakenIn, mostOnTheWay } from './file-taken-in.js';
import { smallPictureOf, type NoCopy } from './small-picture.js';
import { renderDocumentPdf, type DocumentPdfInput } from './document-pdf.js';
import { lotDaysOfLines } from './lot-lines.js';
import {
  printsTax,
  readPrintedTax,
  withPrintedTax,
} from './document-tax-print.js';
import {
  documentQueryDigest,
  documentSourceField,
  documentSourceQuery,
  readDocumentTemplateSources,
  safeDocumentPdfText,
  unavailableBinding,
  type DocumentFieldAuthority,
  type DocumentQuerySource,
  type GeneratedDocumentSource,
} from './document-template-sources.js';
import { leftOutSentence, PAPER_PARENT } from './document-linked-sources.js';
import {
  addedOrderReader,
  asIssuedReader,
  linkedRecordReads,
  mayReadLinkedNames,
} from './document-linked-names.js';
import { isOwnPlace } from '../../canonical-model/src/linked-names.js';
import { LINKED_PAPER_MAX_ROWS } from '../../canonical-model/src/linked-paper.js';
import { companyAccountHorizon } from './open-item-detail.js';
import {
  fieldsHiddenFromRoles,
  roleReadsOfView,
} from '../../runtime/src/role-reads.js';
import type { RowPapersGateway } from '../../runtime/src/row-papers.js';
import { holdBusinessWriteFence } from './write-fence.js';
import {
  customerDecisionCandidates,
  customerDecisionsHeldBySlip,
} from './line-stock-guard.js';
import {
  sealVerdicts,
  trustedKeys,
  verifyReceiptBundle,
  type KeyEntry,
  type StoredSeal,
  type TrustedKeys,
} from './signature-receipt.js';
import { verifyInstructions, writeReceiptBundle } from './stored-zip.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
type Entity = StorageTargetPayloadV1['entities'][number];
type DocumentRelease = {
  readonly policy: PostgresCurrentPolicyGateway;
  readonly storage: StorageTargetPayloadV1 | null;
  readonly documentFields: ReadonlyMap<string, DocumentFieldAuthority> | null;
  readonly openItems: () => {
    readonly definition: unknown;
  };
};

/** What a kept paper of linked records shows: lists, fields, no value. */
interface PaperShows {
  readonly queryId: string;
  readonly path?: readonly string[];
  readonly fieldIds: readonly string[];
  readonly worked?: readonly string[];
  /** PAPER-NAMES-1: these records of the list, reached so, and no others. */
  readonly recordIds?: readonly string[];
  readonly from?: string;
}

interface TickedPaper {
  readonly metadata: DocumentMetadata;
  readonly shown: readonly PaperShows[];
}

/** The state of everybody's rights before a question is asked under them. */
const openingRights = async (client: PoolClient): Promise<string | null> =>
  (
    await client.query<{ rights: string | null }>(
      'SELECT platform.paper_opening_rights()::text AS rights',
    )
  ).rows[0]!.rights;

interface GoverningRecord {
  readonly entity: Entity;
  readonly record: SemanticRecordDto;
  readonly query: RegisteredQueryDefinition;
  readonly recordId: string;
  readonly revision: number;
  readonly scope: string;
}

export function documentPermissionBindings(
  entities: readonly { readonly entityId: string }[],
): CurrentPolicyPermissionBinding[] {
  return [
    ...Object.entries(DOCUMENT_PERMISSIONS).map(([action, permissionId]) => ({
      action,
      permissionId,
      resourceId: 'northstar.documents:resource.attachments',
    })),
    ...entities.map(({ entityId }) => ({
      action: 'attach',
      permissionId: documentAttachPermission(entityId),
      resourceId: entityId,
    })),
  ];
}

/** ROLE-PDF-1: the right that the tick for papers brings, for each type. */
export function documentPaperBindings(
  entities: readonly { readonly entityId: string }[],
): CurrentPolicyPermissionBinding[] {
  return entities.map(({ entityId }) => ({
    action: 'paper',
    permissionId: documentPaperPermission(entityId),
    resourceId: entityId,
  }));
}

/** ROLE-SEND-1: the right that the tick for sending brings, for each type. */
export function documentSendBindings(
  entities: readonly { readonly entityId: string }[],
): CurrentPolicyPermissionBinding[] {
  return entities.map(({ entityId }) => ({
    action: 'send',
    permissionId: documentSendPermission(entityId),
    resourceId: entityId,
  }));
}

/** SCAN-1: a label prints no name of the company and no page number. */
const labelSheets = (
  input: DocumentPdfInput,
  labels: ReadonlyArray<DocumentPdfInput['blocks']>,
): DocumentPdfInput => ({ ...input, blocks: [], labels });

const PARTS_LEFT_OUT = ' (parts left out)';
/** Said to who makes papers by the tick; none of these tells a value. */
export const PAPER_NOT_WHOLE =
  'This paper prints something you may not see, so nothing was made. Ask somebody who may see all of it to make it.';
export const PAPER_NOT_PREVIEWED =
  'Your role makes papers but does not preview them. Press Generate PDF: the paper is kept with this record.';
export const PAPER_NOT_EMAILED =
  'Your role makes papers for use here, so this one cannot be sent by email. Ask the owner to send it.';

export class PostgresDocumentGateway implements DocumentGateway {
  readonly statements: PostgresCustomerStatements;

  constructor(
    private readonly pool: Pool,
    private readonly queryGateway: SemanticQueryGateway,
    private readonly release: (
      id: string,
    ) => DocumentRelease | Promise<DocumentRelease>,
    private readonly scanner:
      DocumentScanner | StagedDocumentScanner | undefined,
    private readonly scannerPool: Pool | undefined,
    private readonly publication: PostgresDocumentPublication,
    private readonly operations: SemanticOperationGateway,
    private readonly mediation: SemanticOperationMediationAuthority,
    private readonly companyBrand: CompanyDocumentBrandResolver,
    /** SCAN-1: the codes of a record, read as the person who asks. */
    private readonly codes: Pick<RecordCodesGateway, 'codesOf'>,
    /** YEAR-SLIPS-1. */
    readonly rowPapers: RowPapersGateway,
  ) {
    this.statements = new PostgresCustomerStatements(
      pool,
      queryGateway,
      release,
      companyBrand,
      scanner,
      scannerPool,
    );
  }

  get scannerLabel() {
    return this.scanner?.label ?? null;
  }

  /** Once for one page: its own section and a button of it ask the same. */
  readonly #access = new WeakMap<
    RequestRuntimeView,
    Map<string, Promise<ContactRecordAccess>>
  >();

  contactAccess(
    view: RequestRuntimeView,
    target: DocumentTarget,
  ): Promise<ContactRecordAccess> {
    const kept = this.#access.get(view) ?? new Map();
    this.#access.set(view, kept);
    const key = JSON.stringify([
      target.surfaceId,
      target.recordId,
      target.companyId,
    ]);
    const read = kept.get(key) ?? this.#readAccess(view, target);
    kept.set(key, read);
    return read;
  }

  async #readAccess(
    view: RequestRuntimeView,
    target: DocumentTarget,
  ): Promise<ContactRecordAccess> {
    const { rights, asked, ...access } = await this.withRecord(
      view,
      target,
      [],
      documentDeadline(),
      async (c, record) => {
        // ROLE-SEND-1: a role that may send papers reads their history too.
        if (
          !(await this.holds(c, view, record.scope, [
            documentSendPermission(record.entity.entityId),
          ]))
        )
          await this.authorizeFor(c, view, record.scope, [
            DOCUMENT_PERMISSIONS.view,
          ]);
        const links =
          documentDefinition(view)?.customerLinks?.filter(
            (l) => l.entityId === record.entity.entityId,
          ) ?? [];
        const events = await c.query<{
          definitionId: string;
          event: string;
          actor: string;
          actorLabel: string | null;
          recipient: string | null;
          grant: string | null;
          version: string | null;
          at: Date;
        }>(
          'SELECT definition_id AS "definitionId",event_type AS event,actor_id AS actor,actor_label AS "actorLabel",recipient_label AS recipient,grant_id AS "grant",version_id AS version,occurred_at AS at FROM platform.contact_record_activity($1,$2,$3)',
          [record.scope, record.entity.entityId, record.recordId],
        );
        const commands: ContactRecordAccess['commands'][number][] = [];
        // ROLE-SEND-1: the papers this person would send by the tick alone.
        const asked = new Map<string, readonly PaperShows[] | null>();
        const rights = await openingRights(c);
        const incomplete: string[] = [];
        const scope = [record.scope, record.entity.entityId, record.recordId];
        const authority = links.length
          ? (
              await c.query<{ can_issue: boolean; can_enroll: boolean }>(
                'SELECT * FROM platform.contact_command_authority($1,$2,$3)',
                scope,
              )
            ).rows[0]
          : null;
        const papers = new Map<string, string>();
        for (const link of links) {
          if (
            !(
              await c.query<{ may: boolean }>(
                'SELECT platform.contact_may_send($1,$2,$3,$4) AS may',
                [...scope, link.definitionId],
              )
            ).rows[0]?.may
          )
            continue;
          const choices = await c.query<{ id: string; label: string }>(
            'SELECT version_id AS id,file_name AS label FROM platform.contact_publications($1,$2,$3,$4)',
            [
              record.scope,
              record.entity.entityId,
              record.recordId,
              link.definitionId,
            ],
          );
          for (const { id, label } of choices.rows) {
            papers.set(id, label);
            if (
              !asked.has(id) &&
              (
                await c.query<{ asks: boolean }>(
                  'SELECT platform.contact_paper_asks($1,$2,$3,$4) AS asks',
                  [...scope, id],
                )
              ).rows[0]!.asks
            )
              asked.set(
                id,
                (await this.wholePaper(c, record, id))?.shown ?? null,
              );
          }
          const newest = await c.query<{ left_out: boolean }>(
            'SELECT platform.contact_left_out($1,$2,$3,$4) AS left_out',
            [...scope, link.definitionId],
          );
          if (newest.rows[0]?.left_out)
            incomplete.push(
              `The newest PDF for “${link.label}” has parts left out, because whoever made it may not see them. It cannot be sent or signed. Ask somebody who may see all of it to make a new one.`,
            );
          const grants = await c.query<{
            id: string;
            recipient: string;
            publication: string;
            version: string;
            standing: string | null;
          }>('SELECT * FROM platform.contact_outstanding_grants($1,$2,$3,$4)', [
            ...scope,
            link.definitionId,
          ]);
          commands.push({
            grants: grants.rows,
            label: link.label,
            definitionId: link.definitionId,
            kind: link.purpose.kind,
            canEnroll: Boolean(authority?.can_enroll),
            // BOOKED-STAGES-1: outside its signing stages nothing is offered
            // to send. What was made before cannot be signed there anyway.
            versions:
              link.purpose.kind === 'sign' &&
              outsideSigningStages(view, link.purpose.templateId, record.record)
                ? []
                : choices.rows,
            ...(link.purpose.kind === 'submitFiles' && { request: true }),
          });
        }
        // HOLD-EDIT-1 (orchestrator ruling 3b): why a customer's decision
        // is refused while a slip waits, in plain words for staff.
        // BATCH-249A (review M2): decided from the release first; only a
        // record type with a decided move that leaves its take steps reads.
        const candidates = customerDecisionCandidates(
          view.projections.operation.payload,
          links,
          record.entity.entityId,
        );
        const { storage } = candidates.length
          ? await this.release(view.release.releaseId)
          : { storage: null };
        const held = storage
          ? await noticeOrNothing(c, () =>
              // Read as the module runtime role, as this file reads the record.
              withModuleRuntimeRole(c, () =>
                customerDecisionsHeldBySlip(
                  c,
                  storage,
                  view.projections.operation.payload,
                  candidates,
                  record.entity.entityId,
                  record.recordId,
                  record.scope,
                ),
              ),
            )
          : [];
        const notices = [...incomplete, ...held];
        return {
          rights,
          asked,
          commands,
          events: events.rows.map((e) => ({
            ...e,
            at: e.at.toISOString(),
            paper: (e.version && papers.get(e.version)) ?? null,
          })),
          ...(notices.length && { notices }),
        };
      },
    );
    // What is offered by the tick is what opens by it, asked as it is opened.
    const opens = new Map<string, boolean>();
    for (const [id, shown] of asked) {
      const seen =
        shown !== null &&
        (await this.maySee(view, target, shown, documentDeadline()));
      opens.set(id, seen);
      if (seen) await this.noteOpening(view, target, id, rights);
    }
    return {
      ...access,
      commands: access.commands.map((command) => ({
        ...command,
        versions: command.versions.filter(({ id }) => opens.get(id) !== false),
      })),
      events: access.events.map((event) =>
        // A signed paper opens by the files alone; who sent it is still told.
        event.version && asked.get(event.version) && !opens.get(event.version)
          ? { ...event, paper: null }
          : event,
      ),
    };
  }

  /**
   * LINK-SET-LATER S2 (note §3.5, P5, A1b, C13, C19): what a person reads
   * before confirming a set -- how many open customer links on this record
   * stop working if this link is set, changed or cleared. Gated on the set
   * operation's own permission (whoever may change the link), never on the
   * customer-link issue permission. The count FUNCTION takes no lock; this
   * read holds the record under a share lock, like any record read (S2
   * review P2), so it waits for a decide in flight on the same record.
   */
  async linkSetDisclosure(
    view: RequestRuntimeView,
    target: DocumentTarget,
    operationId: string,
  ): Promise<LinkSetDisclosure> {
    const operation = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(
      (candidate) =>
        candidate.operationId === operationId &&
        candidate.lifecycle === 'active',
    );
    if (operation?.effect.kind !== 'setRelationEffect') throw notFound();
    const { effect } = operation;
    const relationId = effect.relationId ?? '';
    return this.withRecord(
      view,
      target,
      [OPERATION_BOUNDARY_PERMISSION_ID, operation.permissionId],
      documentDeadline(),
      async (c, record) => {
        if (effect.entity.targetId !== record.entity.entityId) throw notFound();
        const typed =
          documentDefinition(view)?.customerLinks?.some(
            (link) => link.entityId === record.entity.entityId,
          ) ?? false;
        const openCustomerLinks =
          typed && record.scope !== 'shared'
            ? ((
                await c.query<{ count: number }>(
                  'SELECT platform.contact_open_link_count($1,$2,$3,$4) AS count',
                  [
                    record.scope,
                    record.entity.entityId,
                    record.recordId,
                    relationId,
                  ],
                )
              ).rows[0]?.count ?? 0)
            : 0;
        return {
          openCustomerLinks,
          sentence: linkSetOpenLinksSentence(openCustomerLinks),
        };
      },
    );
  }

  async signatures(
    view: RequestRuntimeView,
    target: DocumentTarget,
    rootKids: readonly string[],
  ): Promise<RecordSignatures> {
    // Only a record type with a signature slot has lines: every other Record
    // page reads nothing and takes no record lock.
    const payload = view.projections.surface.payload;
    const surface = (
      isObject(payload) && Array.isArray(payload.surfaces)
        ? payload.surfaces
        : []
    ).find(
      (entry: unknown) =>
        isObject(entry) && entry.surfaceId === target.surfaceId,
    );
    const entityId =
      isObject(surface) && typeof surface.dataSourceQueryId === 'string'
        ? registeredQueryFromPinnedView(view, surface.dataSourceQueryId)
            ?.sourceEntityId
        : undefined;
    if (
      !entityId ||
      !(documentDefinition(view)?.fields ?? []).some(
        (f) => f.type === 'signature' && f.entityId === entityId,
      )
    )
      return { roots: [...rootKids], lines: [] };
    const {
      lines: held,
      failed,
      places,
      cancelled,
    } = await this.withRecord(
      view,
      target,
      [DOCUMENT_PERMISSIONS.view],
      documentDeadline(),
      async (c, record) => ({
        ...(await checkedSignatures(c, record, rootKids)),
        cancelled: standsCancelled(view, record),
        places: (
          await c.query<{ places: string[] }>(
            'SELECT platform.signature_places_kept_back($1,$2,$3) AS places',
            [record.scope, record.entity.entityId, record.recordId],
          )
        ).rows[0]!.places,
      }),
    );
    // PAPER-NAMES-1: the database asked for the types a paper was made from.
    // What of them this person sees is asked here, as for the paper itself:
    // who may not open it is told neither its name nor who signed it.
    const opens = new Map<string, boolean>();
    for (const versionId of new Set(
      held.flatMap((line) => [
        ...(line.version_id === null ? [] : [line.version_id]),
        ...line.checked.map(({ o }) => o.versionId),
      ]),
    ))
      opens.set(versionId, await this.opens(view, target, versionId));
    const lines = held
      .filter(
        ({ version_id: version }) =>
          version === null || opens.get(version) === true,
      )
      .map((line) => ({
        ...line,
        checked: line.checked.filter(({ o }) => opens.get(o.versionId)),
      }));
    const keptBack = [
      ...new Set([
        ...places,
        ...held
          .filter((line) =>
            [line.version_id, ...line.checked.map(({ o }) => o.versionId)].some(
              (version) => version !== null && opens.get(version) === false,
            ),
          )
          .map((line) => line.field_id),
      ]),
    ].sort();
    await this.flagSeals(view, failed);
    const labels = new Map<string, string>(
      (documentDefinition(view)?.fields ?? []).map((f) => [f.fieldId, f.label]),
    );
    return {
      roots: [...rootKids],
      ...(keptBack.length && { keptBack }),
      lines: lines.map((l) => ({
        fieldId: l.field_id,
        label: labels.get(l.field_id) ?? null,
        definitionId: l.definition_id,
        status: l.status,
        pointerRevision: Number(l.pointer_revision),
        versionId: l.version_id,
        fileName: l.file_name,
        changedSince: l.changed_since,
        canVoid: l.can_void,
        consentRevision: Number(l.consent_revision),
        invitationLive: l.invitation_live,
        ...(cancelled && { cancelled: true as const }),
        outcomes: l.checked.map(({ o, seal }) => ({
          outcomeId: o.outcomeId,
          kind: o.kind,
          displayName: o.displayName,
          occurredAt: o.occurredAt,
          pointerRevision: Number(o.pointerRevision),
          receiptSha256: o.receiptSha256,
          reason: o.reason,
          voids: o.voids,
          seal,
          canDownload: l.can_download && seal === 'sealed',
        })),
      })),
    };
  }

  async signatureBundle(
    view: RequestRuntimeView,
    target: DocumentTarget,
    outcomeId: string,
    rootKids: readonly string[],
  ): Promise<{ bytes: Buffer; fileName: string }> {
    if (!uuid.test(outcomeId)) throw notFound();
    // The bundle holds the paper itself, so it opens to whom the paper does.
    const asked = await this.withRecord(
      view,
      target,
      [DOCUMENT_PERMISSIONS.view],
      documentDeadline(),
      async (c, record) => {
        const { lines } = await checkedSignatures(c, record, rootKids);
        const signed = lines
          .flatMap((line) => line.checked)
          .find(({ o }) => o.outcomeId === outcomeId);
        return signed
          ? this.paperAsked(c, view, record, signed.o.versionId)
          : null;
      },
    );
    if (asked) {
      const { shown, whole } = asked;
      await this.mayOpen(view, target, shown, documentDeadline(), false, whole);
    }
    const withheld =
      asked !== null && (await this.printsWithheld(view, target, asked));
    const { failed, bundle } = await this.withRecord(
      view,
      target,
      [DOCUMENT_PERMISSIONS.view, DOCUMENT_PERMISSIONS.download],
      documentDeadline(),
      async (c, record) => {
        const checked = await checkedSignatures(c, record, rootKids);
        const found = checked.lines
          .flatMap((l) => l.checked)
          .find((x) => x.o.outcomeId === outcomeId);
        // Not on this record, or on a paper this person may not read.
        if (!found) return { failed: checked.failed, bundle: undefined };
        if (withheld) {
          const { rows } = await c.query<{ file_name: string }>(
            'SELECT file_name FROM platform.signature_staff_bundle($1,$2)',
            [record.scope, outcomeId],
          );
          if (!rows[0]) throw notFound();
          throw paperWithheld(rows[0].file_name, target);
        }
        if (found.verified.length === 0 || !checked.keys)
          return { failed: checked.failed, bundle: null };
        const row = (
          await c.query<{
            receipt: Buffer;
            document: Buffer;
            file_name: string;
          }>(
            'SELECT receipt,document,file_name FROM platform.signature_staff_bundle($1,$2)',
            [record.scope, outcomeId],
          )
        ).rows[0];
        if (!row) throw notFound();
        return {
          failed: checked.failed,
          bundle: {
            receipt: row.receipt,
            pdf: row.document,
            seals: found.verified.map(({ kid, sealedAt, sig }) => ({
              kid,
              alg: 'Ed25519' as const,
              sealedAt,
              sig,
            })),
            keys: checked.keys.keys,
            fileName: row.file_name,
            // Note 10c: once the signature is voided, the bundle carries the
            // void receipt and its verified seals.
            voided: voidOf(checked.lines, outcomeId),
          },
        };
      },
    );
    await this.flagSeals(view, failed);
    if (bundle === undefined) throw notFound();
    if (
      !bundle ||
      !verifyReceiptBundle(bundle, { keySet: bundle.keys, rootKids }).ok
    )
      throw new DocumentRequestError(
        403,
        'This receipt has no verified seal, so it cannot be downloaded.',
      );
    return {
      bytes: writeReceiptBundle({
        ...bundle,
        verifyText: verifyInstructions(rootKids),
      }),
      fileName: bundle.fileName,
    };
  }

  // Flagged after the read commits, so a refused request still flags.
  // D3: in a request transaction of this staff member's own, so the flag is
  // scoped to this tenant and to a company whose attachments they may view.
  private async flagSeals(
    view: RequestRuntimeView,
    failed: readonly FailedSeal[],
  ) {
    if (!failed.length) return;
    const flagged = await withTrustedRequestTransaction(
      this.pool,
      trustedContextForRequestRuntimeView(view),
      async (c) => {
        const done: FailedSeal[] = [];
        for (const f of failed)
          if (
            (
              await c.query<{ flagged: boolean }>(
                'SELECT platform.signature_seal_flag($1,$2) AS flagged',
                [f.companyId, f.sealId],
              )
            ).rows[0]?.flagged
          )
            done.push(f);
        return done;
      },
    );
    for (const f of flagged) errorLine({ alarm: 'receipt-seal-flagged', ...f });
  }

  async list(
    view: RequestRuntimeView,
    target: DocumentTarget,
    page: {
      after: string | null;
      limit: number;
      files?: true;
      /** FILE-SEARCH-3: say of each file why a search does not look into it. */
      searched?: true;
    } = {
      after: null,
      limit: DOCUMENT_PAGE_SIZE,
    },
    deadline = documentDeadline(),
  ): Promise<readonly DocumentMetadata[]> {
    if (
      (page.after !== null && !uuid.test(page.after)) ||
      !Number.isInteger(page.limit) ||
      page.limit < 1 ||
      page.limit > DOCUMENT_PAGE_SIZE + 1
    )
      throw new DocumentRequestError(400, 'Invalid file page.');
    const { files, papers } = await this.withRecord(
      view,
      target,
      [],
      deadline,
      async (client, record) => {
        const papers = page.files
          ? null
          : await this.papersAfter(client, view, record, page);
        // Without the tick, what is asked and refused is what it was before.
        if (!papers)
          await this.authorizeFor(client, view, record.scope, [
            DOCUMENT_PERMISSIONS.view,
          ]);
        else if (
          !(await this.holds(client, view, record.scope, [
            DOCUMENT_PERMISSIONS.view,
          ]))
        )
          return { files: [], papers };
        const result = await client.query<{ metadata: DocumentMetadata }>(
          'SELECT metadata FROM platform.list_document_versions($1,$2,$3,$4,$5)',
          [
            record.scope,
            record.entity.entityId,
            record.recordId,
            page.after,
            page.limit,
          ],
        );
        const files = result.rows.map((row) => row.metadata);
        return {
          files:
            page.searched && files.length
              ? await this.#withMissed(client, record, files)
              : files,
          papers,
        };
      },
      { noTotals: page.files === true },
    );
    if (!papers) return files;
    // ROLE-PDF-1: a paper that shows something this person may not see is not
    // named to them either, so the page is filled with the next ones.
    const opened: DocumentMetadata[] = [];
    const asked = new Map<string, boolean>();
    for (let next: readonly TickedPaper[] = papers; next.length;) {
      for (const { metadata, shown } of next) {
        const key = JSON.stringify(shown);
        if (!asked.has(key))
          asked.set(key, await this.maySee(view, target, shown, deadline));
        if (asked.get(key)) opened.push(metadata);
      }
      if (next.length < page.limit || opened.length >= page.limit) break;
      const after = next.at(-1)!.metadata.linkId;
      next = await this.withRecord(
        view,
        target,
        [],
        deadline,
        async (client, record) =>
          (await this.papersAfter(client, view, record, { ...page, after })) ??
          [],
      );
    }
    return [...files, ...opened]
      .sort((a, b) => (a.linkId < b.linkId ? -1 : a.linkId > b.linkId ? 1 : 0))
      .slice(0, page.limit);
  }

  /** FILE-SEARCH-3: beside a file that a search does not look into, why; only
   * where this person may open it (0501). */
  async #withMissed(
    client: PoolClient,
    record: GoverningRecord,
    files: readonly DocumentMetadata[],
  ): Promise<DocumentMetadata[]> {
    const { rows } = await client.query<
      FileMissed & { link_id: string; nothing_read: boolean }
    >('SELECT * FROM platform.file_missed_on($1,$2,$3)', [
      record.scope,
      record.entity.entityId,
      record.recordId,
    ]);
    const missed = new Map(rows.map((row) => [row.link_id, row]));
    return files.map((file) => {
      const row = missed.get(file.linkId);
      return row
        ? {
            ...file,
            notSearched: row.nothing_read ? null : fileMissedWords(row),
          }
        : file;
    });
  }

  /** The papers that open for this person by the tick alone; null: no tick. */
  private async papersAfter(
    client: PoolClient,
    view: RequestRuntimeView,
    record: GoverningRecord,
    page: { readonly after: string | null; readonly limit: number },
  ): Promise<readonly TickedPaper[] | null> {
    if (!(await this.holdsPapers(client, view, record))) return null;
    const { rows } = await client.query<TickedPaper>(
      'SELECT metadata, shown FROM platform.list_document_papers($1,$2,$3,$4,$5)',
      [
        record.scope,
        record.entity.entityId,
        record.recordId,
        page.after,
        page.limit,
      ],
    );
    return rows;
  }

  private async maySee(
    view: RequestRuntimeView,
    target: DocumentTarget,
    shown: readonly PaperShows[],
    deadline: DocumentDeadline,
  ): Promise<boolean> {
    try {
      await this.mayOpen(view, target, shown, deadline, true);
      return true;
    } catch (error) {
      if (error instanceof DocumentRequestError && error.status === 404)
        return false;
      throw error;
    }
  }

  async read(
    view: RequestRuntimeView,
    target: DocumentTarget,
    linkId: string,
    versionId: string,
    deliver: (metadata: DocumentMetadata, bytes: Buffer) => void,
    deadline = documentDeadline(),
  ): Promise<void> {
    if (!uuid.test(linkId) || !uuid.test(versionId)) throw notFound();
    const asked = await this.withRecord(
      view,
      target,
      [],
      deadline,
      async (client, record) => {
        // ROLE-SEND-1: who may send it by the tick and also opens it without.
        let sent: readonly PaperShows[] | null = null;
        let rights: string | null = null;
        if (await this.holdsPapers(client, view, record)) {
          rights = await openingRights(client);
          const paper = await this.wholePaper(client, record, versionId);
          if (paper?.by_tick)
            return {
              shown: paper.shown,
              whole: null,
              ticked: true,
              byTick: true,
              rights,
              sent,
            };
          if (
            paper &&
            (await this.holds(client, view, record.scope, [
              documentSendPermission(record.entity.entityId),
            ]))
          )
            sent = paper.shown;
        }
        await this.authorizeFor(client, view, record.scope, [
          DOCUMENT_PERMISSIONS.view,
        ]);
        return {
          ...(await this.paperAsked(client, view, record, versionId)),
          byTick: false,
          rights,
          sent,
        };
      },
    );
    const { shown, whole, byTick, rights, sent } = asked;
    await this.mayOpen(view, target, shown, deadline, byTick, whole);
    const withheld = await this.printsWithheld(view, target, asked);
    if (byTick || (sent && (await this.maySee(view, target, sent, deadline))))
      await this.noteOpening(view, target, versionId, rights);
    await this.withRecord(
      view,
      target,
      byTick ? [] : [DOCUMENT_PERMISSIONS.view, DOCUMENT_PERMISSIONS.download],
      deadline,
      async (client, record) => {
        const args = [
          record.scope,
          record.entity.entityId,
          record.recordId,
          linkId,
          versionId,
        ];
        type Row = { metadata: DocumentMetadata; bytes: Buffer };
        // The function asks for the tick itself, and for the paper again.
        const result = byTick
          ? await client.query<Row>(
              'SELECT * FROM platform.read_document_paper($1,$2,$3,$4,$5)',
              args,
            )
          : await client.query<Row>(
              'SELECT * FROM platform.read_document_version($1,$2,$3,$4,$5)',
              args,
            );
        const row = result.rows[0];
        if (!row) throw notFound();
        // Said here, by the name of a file that would have opened.
        if (withheld) throw paperWithheld(row.metadata.fileName, target);
        deadline.remainingMilliseconds();
        deliver(row.metadata, row.bytes);
      },
    );
  }

  async smallPicture(
    view: RequestRuntimeView,
    target: DocumentTarget,
    company: string,
    linkId: string,
    versionId: string,
    onlyWhether = false,
    deadline = documentDeadline(),
  ): Promise<SmallPictureShown> {
    if (![company, linkId, versionId].every((id) => uuid.test(id)))
      throw notFound();
    return this.withRecord(
      view,
      target,
      [DOCUMENT_PERMISSIONS.view, DOCUMENT_PERMISSIONS.download],
      deadline,
      async (client, record) => {
        const { rows } = await client.query<{
          why: Extract<SmallPictureShown, { why: unknown }>['why'] | null;
          copy: Buffer;
        }>(
          `SELECT why${onlyWhether ? ", ''::bytea AS copy" : ', copy'}
             FROM platform.outside_picture_preview($1,$2,$3,$4,$5,$6)`,
          [
            company,
            record.scope,
            record.entity.entityId,
            record.recordId,
            linkId,
            versionId,
          ],
        );
        const [row] = rows;
        if (!row) throw notFound();
        return row.why === null ? { copy: row.copy } : { why: row.why };
      },
      { noTotals: true },
    );
  }

  async listPicture(
    view: RequestRuntimeView,
    target: DocumentTarget,
    linkId: string,
    versionId: string,
    deadline = documentDeadline(),
  ): Promise<SmallPictureShown> {
    if (![linkId, versionId].every((id) => uuid.test(id))) throw notFound();
    const asked = <T>(
      work: (client: PoolClient, args: readonly string[]) => Promise<T>,
    ) =>
      this.withRecord(
        view,
        target,
        [DOCUMENT_PERMISSIONS.view, DOCUMENT_PERMISSIONS.download],
        deadline,
        (client, record) =>
          work(client, [
            record.scope,
            record.entity.entityId,
            record.recordId,
            linkId,
            versionId,
          ]),
        { noTotals: true },
      );
    type Made = { copy: Buffer | null; why: NoCopy | null };
    const found = await asked(async (client, args) => {
      const { rows } = await client.query<Made>(
        'SELECT copy, why FROM platform.file_small_picture($1,$2,$3,$4,$5)',
        [...args],
      );
      const [row] = rows;
      if (!row) throw notFound();
      if (row.copy) return { copy: row.copy };
      if (row.why) return { why: row.why };
      const file = await client.query<{ bytes: Buffer }>(
        'SELECT bytes FROM platform.read_document_version($1,$2,$3,$4,$5)',
        [...args],
      );
      if (!file.rows[0]) throw notFound();
      return { original: file.rows[0].bytes };
    });
    if (!('original' in found)) return found;
    // No transaction is open while the points are worked on.
    const made = await smallPictureOf(found.original, deadline.signal, 'list');
    await asked((client, args) =>
      client.query(
        'SELECT platform.file_small_picture_keep($1,$2,$3,$4,$5,$6,$7)',
        [
          ...args,
          'copy' in made ? made.copy : null,
          'why' in made ? made.why : null,
        ],
      ),
    );
    return made;
  }

  /** Asked with the list, which also whoever only makes papers may read: they
   * add no files, so they are told nothing and refused nothing. */
  async roomUsed(
    view: RequestRuntimeView,
    target: DocumentTarget,
    deadline = documentDeadline(),
  ): Promise<number | null> {
    return this.withRecord(
      view,
      target,
      [],
      deadline,
      async (client, record) => {
        if (
          !(await this.holds(client, view, record.scope, [
            DOCUMENT_PERMISSIONS.view,
          ]))
        )
          return null;
        const { rows } = await client.query<{ used: number | null }>(
          'SELECT platform.file_room_told($1,$2) AS used',
          [record.scope, record.entity.entityId],
        );
        return rows[0]?.used ?? null;
      },
      { noTotals: true },
    );
  }

  /** FILE-ROOM-1: the installer's word, `staff open-kinds moreFiles`. A page may
   * say it half a minute late. */
  async takesMoreFiles(view: RequestRuntimeView): Promise<boolean> {
    const { tenantId, environmentId } =
      trustedContextForRequestRuntimeView(view);
    const key = `${tenantId}|${environmentId}`;
    const known = this.#moreFiles.get(key);
    if (known && Date.now() - known.at < 30_000) return known.open;
    const open = await this.#moreFilesOpen(view);
    this.#moreFiles.set(key, { open, at: Date.now() });
    return open;
  }
  readonly #moreFiles = new Map<string, { open: boolean; at: number }>();
  #moreFilesOpen(view: RequestRuntimeView): Promise<boolean> {
    return withTrustedRequestRead(
      this.pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ open: boolean }>(
            'SELECT platform.document_more_files_open() AS open',
          )
        ).rows[0]?.open === true,
    );
  }

  /** FILE-OFF-1: the installer's word, `staff open-kinds takeOffFiles`. */
  async takesFilesOff(view: RequestRuntimeView): Promise<boolean> {
    return withTrustedRequestTransaction(
      this.pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ open: boolean }>(
            'SELECT platform.document_take_off_open() AS open',
          )
        ).rows[0]!.open,
    );
  }

  async fileChanges(
    view: RequestRuntimeView,
    target: DocumentTarget,
    deadline = documentDeadline(),
  ): Promise<FileChanges | null> {
    return this.withRecord(
      view,
      target,
      [DOCUMENT_PERMISSIONS.view],
      deadline,
      async (client, record) => {
        const { changes } = (
          await client.query<{ changes: Omit<FileChanges, 'zone'> | null }>(
            'SELECT platform.document_link_changes($1,$2,$3) AS changes',
            [record.scope, record.entity.entityId, record.recordId],
          )
        ).rows[0]!;
        return (
          changes && {
            ...changes,
            zone:
              record.scope === 'shared'
                ? 'UTC'
                : (await companyAccountHorizon(client, record.scope)).zone,
          }
        );
      },
    );
  }

  /**
   * Takes a file off its record, or puts it back. Who may, what holds the file
   * and the reason are the database's own questions (0370_file_off): this reads the
   * record as the person does, and holds it.
   */
  async turnFile(
    view: RequestRuntimeView,
    target: DocumentTarget,
    { linkId, off, reason, seen }: FileTurn,
    deadline = documentDeadline(),
  ): Promise<void> {
    if (!uuid.test(linkId) || !Number.isInteger(seen) || seen < 0)
      throw notFound();
    await this.withRecord(
      view,
      target,
      [DOCUMENT_PERMISSIONS.view],
      deadline,
      (client, record) =>
        client.query(
          'SELECT platform.turn_document_link($1,$2,$3,$4,$5,$6,$7,$8)',
          [
            record.scope,
            record.entity.entityId,
            record.recordId,
            linkId,
            off,
            // One line in the list: a line break or a control is a space.
            reason.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim(),
            seen,
            view.release.releaseId,
          ],
        ),
      deadline.beginPublicationCommit
        ? { onCommitStart: deadline.beginPublicationCommit }
        : {},
    );
  }

  async upload(
    view: RequestRuntimeView,
    target: DocumentTarget,
    upload: DocumentUpload,
    receive: (maximumBytes: number) => Promise<Buffer>,
    signal: AbortSignal,
    deadline = documentDeadline(signal),
  ): Promise<DocumentMetadata> {
    return this.acceptUpload(view, target, upload, receive, deadline, null);
  }

  async generate(
    view: RequestRuntimeView,
    target: DocumentTarget,
    templateId: string,
    retryKey: string,
    signal: AbortSignal,
    deadline = documentDeadline(signal),
    agreedWithout?: string | null,
  ): Promise<DocumentMetadata> {
    if (!uuid.test(retryKey))
      throw new DocumentRequestError(400, 'Invalid PDF retry key.');
    const { receipt, byTick } = await this.withRecord(
      view,
      target,
      [],
      deadline,
      async (client, record) => {
        const byTick = await this.makesByTick(client, view, record);
        if (!byTick)
          await this.authorizeFor(client, view, record.scope, [
            DOCUMENT_PERMISSIONS.view,
          ]);
        // ROLE-PDF-1: the tick makes papers for use here. An email is the one
        // caller that has nobody to answer for a part left out.
        // ROLE-SEND-1: but where the role may send them: a paper by the tick
        // is whole, or it is not made.
        else if (
          agreedWithout === undefined &&
          !(await this.holds(client, view, record.scope, [
            documentSendPermission(record.entity.entityId),
          ]))
        )
          throw new DocumentRequestError(403, PAPER_NOT_EMAILED);
        const { rows } = await client.query<{
          metadata: DocumentMetadata | null;
        }>(
          'SELECT platform.read_generated_document_receipt($1,$2,$3,$4,$5) AS metadata',
          [
            record.scope,
            record.entity.entityId,
            record.recordId,
            scopedUploadId(view, retryKey),
            templateId,
          ],
        );
        return { receipt: rows[0]!.metadata, byTick };
      },
    );
    if (receipt) return receipt;
    if (!this.scanner || (!('scanStaged' in this.scanner) && !this.scannerPool))
      throw new DocumentRequestError(
        503,
        'PDF generation requires an active document content scanner.',
      );
    const template = this.activeTemplate(view, target, templateId);
    if (isLabel(template))
      throw new DocumentRequestError(
        422,
        'A label is printed, and not kept with the record. Preview it, and print it from there.',
      );
    const rendered = await this.renderTemplate(
      view,
      target,
      template,
      false,
      deadline,
      agreedWithout,
      byTick,
    );
    const generated: GeneratedDocumentSource = {
      templateId,
      revisionId: template.revisionId,
      issuedIdentity: rendered.input.identity,
      releaseRoot: view.release.contentHash,
      renderer: DOCUMENT_TEMPLATE_RENDERER,
      brandRevision: rendered.brandRevision,
      companyBrandSource: rendered.companyBrandSource,
      recordId: target.recordId,
      queries: rendered.queries,
      logo: rendered.logo,
      ...(rendered.leftOut.length && {
        leftOut: rendered.leftOut.map(({ key }) => key),
      }),
      ...(rendered.linkedNames.length && {
        linkedNames: rendered.linkedNames,
      }),
      inputDigest: documentDigest(
        Buffer.from(
          canonicalize({
            revision: template,
            brandRevision: rendered.brandRevision,
            companyBrandSource: rendered.companyBrandSource,
            input: rendered.input,
            recordId: target.recordId,
            queries: rendered.queries,
            logo: rendered.logo,
            ...(rendered.leftOut.length && {
              leftOut: rendered.leftOut.map(({ key }) => key),
            }),
            ...(rendered.linkedNames.length && {
              linkedNames: rendered.linkedNames,
            }),
          }),
        ),
      ),
    };
    const number =
      generated.issuedIdentity === null ? '' : ` ${generated.issuedIdentity}`;
    // Whoever picks it from the list of files reads that it is not the whole.
    const end = `${number}${rendered.leftOut.length ? PARTS_LEFT_OUT : ''}`;
    const fileName = `${template.label.slice(0, 176 - end.length)}${end}.pdf`;
    return this.acceptUpload(
      view,
      target,
      {
        retryKey,
        fieldId: null,
        categoryId: null,
        fileName,
        contentType: 'application/pdf',
      },
      async () => rendered.bytes,
      deadline,
      generated,
      byTick,
    );
  }

  async previewTemplate(
    view: RequestRuntimeView,
    target: DocumentTarget,
    templateId: string,
    signal: AbortSignal,
    deadline = documentDeadline(signal),
  ): Promise<Buffer> {
    const template = this.activeTemplate(view, target, templateId);
    const rendered = await this.renderTemplate(
      view,
      target,
      template,
      true,
      deadline,
    );
    return rendered.bytes;
  }

  /**
   * SCAN-1: labels of several records in one PDF, in the order they are asked
   * for. Nothing is kept. Whoever may preview papers may print them, and whoever
   * makes papers by the tick of a role; each record is read as that person, and
   * one that cannot be printed whole refuses all of them, by its place.
   */
  async labels(
    view: RequestRuntimeView,
    asked: LabelRequest,
    templateId: string,
    signal: AbortSignal,
    deadline = documentDeadline(signal),
  ): Promise<Buffer> {
    const { template, targetOf, partOf } = this.labelsAsked(
      view,
      asked,
      templateId,
    );
    const { of, copies } = asked;
    const made: Awaited<ReturnType<typeof this.prepareTemplate>>[] = [];
    // Four at a time: each reads its record in transactions of its own.
    for (let from = 0; from < of.length; from += 4)
      made.push(
        ...(await Promise.all(
          of.slice(from, from + 4).map((one, at) =>
            this.prepareTemplate(
              view,
              targetOf(one),
              template,
              'label',
              deadline,
              undefined,
              false,
              partOf(one),
              asked.origin,
            ).catch((error: unknown) => {
              if (of.length > 1 && error instanceof DocumentRequestError)
                throw new DocumentRequestError(
                  error.status,
                  `Label ${String(from + at + 1)} of ${String(of.length)}: ${error.message} Nothing was printed.`,
                );
              throw error;
            }),
          ),
        )),
      );
    const bytes = await renderDocumentPdf(
      labelSheets(
        made[0]!.input,
        made.flatMap(({ input }) =>
          Array.from({ length: copies }, () => input.blocks),
        ),
      ),
      deadline.signal,
    );
    await validateDocumentContent(bytes, 'application/pdf', deadline.signal);
    for (const { confirm } of made) await confirm();
    return bytes;
  }

  private labelsAsked(
    view: RequestRuntimeView,
    { surfaceId, companyId, of, copies }: LabelRequest,
    templateId: string,
  ) {
    if (
      !of.length ||
      !Number.isSafeInteger(copies) ||
      copies < 1 ||
      new Set(of.map((one) => `${one.recordId} ${one.trackingNumber ?? ''}`))
        .size !== of.length ||
      // Which batch a company has is told in that company alone.
      (companyId === null && of.some((one) => one.trackingNumber !== null))
    )
      throw notFound();
    if (of.length * copies > MAX_LABELS)
      throw new DocumentRequestError(
        422,
        `At most ${String(MAX_LABELS)} labels are printed at a time.`,
      );
    // A record all companies share is read without one; the batch of it that is
    // meant is of the company that asks.
    const surface = view.projections.surface.payload as {
      readonly surfaces?: readonly {
        readonly surfaceId: string;
        readonly dataSourceQueryId?: string;
      }[];
    };
    const queryId = surface.surfaces?.find(
      (one) => one.surfaceId === surfaceId,
    )?.dataSourceQueryId;
    const scoped =
      queryId !== undefined &&
      registeredQueryFromPinnedView(view, queryId)?.legalEntityScope;
    const targetOf = ({ recordId }: LabelledThing) => ({
      surfaceId,
      companyId: scoped ? companyId : null,
      recordId,
    });
    const partOf = ({ trackingNumber }: LabelledThing) =>
      trackingNumber === null || companyId === null
        ? null
        : { trackingNumber, companyId };
    const template = this.activeTemplate(view, targetOf(of[0]!), templateId);
    if (!isLabel(template)) throw notFound();
    return { template, targetOf, partOf };
  }

  /** The same work as `labels`, thrown away: what it would refuse is said of
   * each record by itself. */
  async labelsLeftOut(
    view: RequestRuntimeView,
    asked: LabelRequest,
    templateId: string,
  ): Promise<ReadonlyMap<number, string>> {
    const { template, targetOf, partOf } = this.labelsAsked(
      view,
      asked,
      templateId,
    );
    const deadline = documentDeadline();
    const left = new Map<number, string>();
    const saying = (at: number) => (error: unknown) => {
      if (!(error instanceof DocumentRequestError)) throw error;
      left.set(at, error.message);
      return null;
    };
    const drawn: { at: number; input: DocumentPdfInput }[] = [];
    for (let from = 0; from < asked.of.length; from += 4) {
      const some = await Promise.all(
        asked.of.slice(from, from + 4).map((one, index) =>
          this.prepareTemplate(
            view,
            targetOf(one),
            template,
            'label',
            deadline,
            undefined,
            false,
            partOf(one),
            asked.origin,
          )
            .then(({ input }) => ({ at: from + index, input }))
            .catch(saying(from + index)),
        ),
      );
      drawn.push(...some.flatMap((one) => one ?? []));
    }
    const draw = (inputs: readonly DocumentPdfInput[]) =>
      renderDocumentPdf(
        labelSheets(
          inputs[0]!,
          inputs.map(({ blocks }) => blocks),
        ),
        deadline.signal,
      );
    // Whether each fits is known when it is drawn: all at once, and one by one
    // only where one of them did not.
    if (drawn.length)
      await draw(drawn.map(({ input }) => input)).catch(
        async (error: unknown) => {
          if (!(error instanceof DocumentRequestError)) throw error;
          for (const { at, input } of drawn)
            await draw([input]).catch(saying(at));
        },
      );
    return left;
  }

  /** The labels in use for a type, for who may print one: with the rights of a
   * preview, or the tick of a role for papers. */
  async labelPapers(
    view: RequestRuntimeView,
    companyId: string | null,
    entityId: string,
  ): Promise<readonly LabelPaper[]> {
    const projection = documentDefinition(view);
    const surfaceId = projection?.bindings.find(
      (one) => one.entityId === entityId,
    )?.surfaceIds[0];
    const live = new Set(
      projection?.templates?.pointers.map((one) => one.activeRevisionId),
    );
    const labels = (projection?.templates?.revisions ?? []).filter(
      (one) =>
        one.entityId === entityId && live.has(one.revisionId) && isLabel(one),
    );
    if (!surfaceId || !labels.length) return [];
    const may = await withTrustedRequestTransaction(
      this.pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        const query = projection.bindings.find(
          (one) => one.entityId === entityId,
        )!.queryId;
        const scope =
          (registeredQueryFromPinnedView(view, query)?.legalEntityScope &&
            companyId) ||
          'shared';
        return (
          (await this.holds(client, view, scope, [
            DOCUMENT_PERMISSIONS.view,
            DOCUMENT_PERMISSIONS.download,
          ])) ||
          (scope !== 'shared' &&
            (await this.holds(client, view, scope, [
              documentPaperPermission(entityId),
            ])))
        );
      },
    );
    return may
      ? labels.map(({ templateId, label }) => ({
          surfaceId,
          templateId,
          label,
        }))
      : [];
  }

  private activeTemplate(
    view: RequestRuntimeView,
    target: DocumentTarget,
    templateId: string,
  ) {
    const projection = documentDefinition(view);
    const pointer = projection?.templates?.pointers.find(
      (entry) => entry.templateId === templateId,
    );
    const template = projection?.templates?.revisions.find(
      (entry) =>
        entry.templateId === templateId &&
        entry.revisionId === pointer?.activeRevisionId,
    );
    if (
      !template ||
      !projection?.bindings.some(
        ({ entityId, surfaceIds, generateOperationId }) =>
          entityId === template.entityId &&
          generateOperationId === documentGenerateOperation(entityId) &&
          surfaceIds.some((id) => id === target.surfaceId),
      )
    )
      throw notFound();
    // YEAR-SLIPS-1: its figures are those of a row; one record has none.
    if (isRowPaper(template))
      throw new DocumentRequestError(422, ROW_PAPER_ALONE);
    return template;
  }

  private async renderTemplate(
    view: RequestRuntimeView,
    target: DocumentTarget,
    template: DocumentTemplateRevision,
    preview: boolean,
    deadline: DocumentDeadline,
    /** Undefined where nobody can answer: an email sends a whole paper only. */
    agreedWithout?: string | null,
    /** ROLE-PDF-1: by the tick of a role a paper is whole, or not made. */
    byTick = false,
  ) {
    const { confirm, ...prepared } = await this.prepareTemplate(
      view,
      target,
      template,
      preview ? 'preview' : 'make',
      deadline,
      agreedWithout,
      byTick,
    );
    const { input } = prepared;
    const bytes = await renderDocumentPdf(
      isLabel(template) ? labelSheets(input, [input.blocks]) : input,
      deadline.signal,
    );
    await validateDocumentContent(bytes, 'application/pdf', deadline.signal);
    return { ...prepared, bytes, queries: await confirm() };
  }

  /** All that a paper says; `confirm` asks once more, when it is drawn, whether
   * the record and the rights are as they were read. */
  private async prepareTemplate(
    view: RequestRuntimeView,
    target: DocumentTarget,
    template: DocumentTemplateRevision,
    how: 'preview' | 'make' | 'label',
    deadline: DocumentDeadline,
    agreedWithout?: string | null,
    makesByTick = false,
    /** SCAN-1: a label of one batch or unit of the record, by its number, in the
     * company whose stock it is. */
    part: {
      readonly trackingNumber: string;
      readonly companyId: string;
    } | null = null,
    /** SCAN-1: our own address, for a QR code that a phone opens. */
    origin?: string,
  ) {
    const preview = how !== 'make';
    let byTick = makesByTick;
    const { storage, documentFields, openItems } = await this.release(
      view.release.releaseId,
    );
    if (!storage || !documentFields) throw unavailableBinding();
    const seen = [DOCUMENT_PERMISSIONS.view, DOCUMENT_PERMISSIONS.download];
    let permissions = preview
      ? [DOCUMENT_PERMISSIONS.view, DOCUMENT_PERMISSIONS.download]
      : byTick
        ? [documentPaperPermission(template.entityId)]
        : [DOCUMENT_PERMISSIONS.view, DOCUMENT_PERMISSIONS.upload];
    const initial = await this.withRecord(
      view,
      target,
      preview ? [] : permissions,
      deadline,
      async (client, record) => {
        if (!preview) await this.authorizeAttach(client, view, record, byTick);
        // SCAN-1: a label is a paper of a record the person can see already, so
        // the tick for papers makes it too; whole, or not at all.
        else if (
          how === 'label' &&
          (await this.onlyByTick(client, view, record, seen))
        ) {
          byTick = true;
          permissions = [documentPaperPermission(template.entityId)];
          await this.authorizeAttach(client, view, record, true);
        } else if (await this.onlyByTick(client, view, record, permissions))
          throw new DocumentRequestError(403, PAPER_NOT_PREVIEWED);
        else await this.authorizeFor(client, view, record.scope, permissions);
        return record;
      },
    );
    if (!preview) requireSigningStage(view, template, initial.record);
    if (byTick) {
      const own = ownPartsOf(template);
      for (const { queryId } of own)
        if (
          (await this.queryGateway.previewEligibility(
            view,
            queryId,
            target.companyId,
          )) !== 'eligible'
        )
          throw new DocumentRequestError(403, PAPER_NOT_WHOLE);
      if (!(await this.maySee(view, target, own, deadline)))
        throw new DocumentRequestError(403, PAPER_NOT_WHOLE);
    }
    const context = { storage, fields: documentFields };
    const { inputs, brand } = await withReadSnapshot(
      this.pool,
      async () => ({
        inputs: await readDocumentTemplateSources(
          view,
          target,
          template,
          context,
          this.queryGateway,
          preview,
          deadline.signal,
          () => openItems().definition,
          (...lines) =>
            lotDaysOfLines(
              this.pool,
              view,
              storage,
              target.companyId,
              ...lines,
            ),
          () => asIssuedReader(this.pool, view, target, template.entityId),
          async () => {
            const code = codeToPrint(
              (
                await this.codes.codesOf(
                  view,
                  part?.companyId ?? target.companyId,
                  {
                    entityId: template.entityId,
                    recordId: target.recordId,
                    trackingNumber: part?.trackingNumber ?? null,
                  },
                )
              )?.codes ?? [],
              part?.trackingNumber,
            );
            return code === null
              ? null
              : {
                  code,
                  part: part?.trackingNumber ?? null,
                  ...(origin !== undefined && { origin }),
                };
          },
          addedOrderReader(this.pool, view),
        ),
        brand: await this.companyBrand.resolve(
          view,
          target.companyId,
          context,
          byTick
            ? () => this.printedCompany(view, initial.scope, template.entityId)
            : undefined,
        ),
      }),
      { retry: false, deadline },
    ).catch((error) => documentDatabaseError(error, deadline));
    if (inputs.record.revision !== initial.revision) throw unavailableBinding();

    // PAPERS-LINKED-1: said before the yes. Nothing is made until the person
    // presses again for exactly this list; the preview shows the words.
    const { leftOut } = inputs;
    if ((byTick || how === 'label') && leftOut.length)
      throw new DocumentRequestError(403, PAPER_NOT_WHOLE);
    const leftOutDigest = leftOut.length
      ? documentDigest(Buffer.from(canonicalize(leftOut)))
      : null;
    if (!preview && leftOutDigest !== null && agreedWithout !== leftOutDigest)
      throw new DocumentRequestError(
        409,
        `${leftOutSentence(leftOut)} Nothing was made. ${
          agreedWithout === undefined
            ? leftOut.every(({ untold }) => untold)
              ? 'Only a whole paper can be sent.'
              : 'Only a whole paper can be sent: ask somebody who may see all of it.'
            : 'Press Generate PDF again to make it without them. It is then for use inside the company: it cannot be sent or signed.'
        }`,
        { without: leftOutDigest },
      );

    // SALES-TAX-T3A: what is printed of the tax was stored at Issue and never
    // changes, so the revision checked again below covers it too.
    const taxes = printsTax(view, template)
      ? await this.withRecord(
          view,
          target,
          permissions,
          deadline,
          async (client, record) => {
            checkSameRecord(initial, record);
            return readPrintedTax(client, view, template, target.recordId);
          },
        )
      : [];
    const blocks = withPrintedTax(inputs.input.blocks, taxes, template.format);
    const input = {
      ...inputs.input,
      blocks:
        preview && leftOut.length
          ? [
              {
                kind: 'text' as const,
                text: safeDocumentPdfText(
                  leftOutSentence(leftOut).slice(0, 1000),
                ),
              },
              ...blocks,
            ]
          : blocks,
      name: safeDocumentPdfText(brand.displayName),
      ink: brand.ink,
      accent: brand.accent,
      logoDataUri: null,
    };
    const sources = {
      queries: inputs.queries,
      companyBrandSource: brand.companySource,
      logo: null,
    };
    const confirm = () =>
      this.withRecord(
        view,
        target,
        permissions,
        deadline,
        async (client, record) => {
          checkSameRecord(initial, record);
          if (!preview)
            await this.authorizeAttach(client, view, record, byTick);
          return this.authorizeGenerated(client, view, record, sources, byTick);
        },
        { lockSources: true },
      );
    return {
      input,
      confirm,
      brandRevision: brand.revision,
      leftOut,
      linkedNames: inputs.linkedNames,
      ...sources,
    };
  }

  private async authorizeGenerated(
    client: PoolClient,
    view: RequestRuntimeView,
    governing: GoverningRecord,
    generated: Pick<GeneratedDocumentSource, 'queries' | 'companyBrandSource'>,
    byTick: boolean,
  ): Promise<readonly DocumentQuerySource[]> {
    const { storage, documentFields, policy } = await this.release(
      view.release.releaseId,
    );
    if (!storage || !documentFields) throw unavailableBinding();
    const context = { storage, fields: documentFields };
    const check = async (source: DocumentQuerySource, entityId: string) => {
      const { query, entity, relation, between } = documentSourceQuery(
        view,
        context,
        source,
        entityId,
      );
      if (
        entity.entityId !== source.entityId ||
        documentQueryDigest(query) !== source.queryDigest
      )
        throw unavailableBinding();
      for (const field of source.fields) {
        const current = documentSourceField(
          context,
          query,
          entity,
          field.fieldId,
        );
        if (
          current.classification !== field.classification ||
          current.fieldKind !== field.fieldKind ||
          current.currencyCode !== field.currencyCode
        )
          throw unavailableBinding();
      }
      // By the tick the company was not read: the database gave its name, and
      // asks again for the tick when the paper is stored.
      if (!byTick || entityId !== DOCUMENT_BRAND_COMPANY_ENTITY)
        await this.authorize(
          client,
          policy,
          view,
          source.companyId ?? 'shared',
          [
            QUERY_BOUNDARY_PERMISSION_ID,
            query.permissionId,
            ...(source.companyId
              ? [LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID]
              : []),
          ],
        );
      if (source.path && relation)
        return {
          ...source,
          rows: await this.pathRecords(client, view, governing, source, {
            entity,
            relation,
            between,
          }),
        };
      const revisions = await withModuleRuntimeRole(client, async () =>
        client.query<{ id: string; revision: string }>(
          `SELECT ${identifier(entity.recordIdentity.column)} AS id,
                  ${identifier(entity.optimisticRevision.column)}::text AS revision
             FROM north_star_module.${identifier(entity.physicalTableName)}
            WHERE tenant_id = $1 AND environment_id = $2
              AND ($6::boolean OR ${identifier(entity.recordIdentity.column)} = ANY($3::uuid[]))
              AND ${identifier(entity.archive.archivedAtColumn)} IS NULL
              AND ${entity.legalEntity ? identifier(entity.legalEntity.column) + ' = $4::uuid' : '$4::uuid IS NULL'}
              AND ${relation ? identifier(relation.relationColumn.physicalName) + ' = $5::uuid' : '$5::uuid IS NULL'}
            ORDER BY ${identifier(entity.recordIdentity.column)} LIMIT ${String(DOCUMENT_TEMPLATE_MAX_LINES + 1)} FOR SHARE`,
          [
            view.tenantId,
            view.environmentId,
            source.rows.map(({ recordId }) => recordId),
            source.companyId,
            relation ? governing.recordId : null,
            relation !== null,
          ],
        ),
      );
      const byId = new Map(
        revisions.rows.map(({ id, revision }) => [id, Number(revision)]),
      );
      if (
        byId.size !== source.rows.length ||
        source.rows.some(
          ({ recordId, revision }) => byId.get(recordId) !== revision,
        )
      )
        throw unavailableBinding();
      return source;
    };
    const queries: DocumentQuerySource[] = [];
    for (const source of generated.queries) {
      if (
        (source.companyId ?? 'shared') !== governing.scope ||
        (!source.parentRelationId &&
          (source.rows.length !== 1 ||
            source.rows[0]?.recordId !== governing.recordId))
      )
        throw unavailableBinding();
      queries.push(await check(source, governing.entity.entityId));
    }
    const company = generated.companyBrandSource;
    if (governing.scope !== 'shared') {
      if (
        !company ||
        company.companyId !== null ||
        company.parentRelationId !== null ||
        company.rows.length !== 1 ||
        company.rows[0]?.recordId !== governing.scope
      )
        throw unavailableBinding();
      await check(company, DOCUMENT_BRAND_COMPANY_ENTITY);
    } else if (company) {
      throw unavailableBinding();
    }
    return queries;
  }

  /**
   * PAPERS-LINKED-1: the records that link here now, or stand under one that
   * does, are exactly those the paper was made from, unchanged since the read.
   * Answers them with the stored values that the paper shows or counts, which
   * is what a signature compares later (`document_path_unchanged`, 0324).
   */
  private async pathRecords(
    client: PoolClient,
    view: RequestRuntimeView,
    governing: GoverningRecord,
    source: DocumentQuerySource,
    {
      entity,
      relation,
      between,
    }: Pick<ReturnType<typeof documentSourceQuery>, 'entity' | 'between'> & {
      readonly relation: NonNullable<
        ReturnType<typeof documentSourceQuery>['relation']
      >;
    },
  ): Promise<DocumentQuerySource['rows']> {
    const values: unknown[] = [
      view.tenantId,
      view.environmentId,
      source.companyId,
      governing.recordId,
      LINKED_PAPER_MAX_ROWS + 1,
    ];
    const columnOf = (one: typeof entity, fieldId: string) => {
      const column = one.columns.find(
        ({ canonicalFieldId }) => canonicalFieldId === fieldId,
      );
      if (!column) throw unavailableBinding();
      return column;
    };
    const live = (one: typeof entity, alias: string, hop: number) => {
      const out = source.leaveOut?.[hop];
      return `${alias}.tenant_id = $1 AND ${alias}.environment_id = $2
         AND ${alias}.${identifier(one.archive.archivedAtColumn)} IS NULL
         AND ${one.legalEntity ? `${alias}.${identifier(one.legalEntity.column)} = $3::uuid` : '$3::uuid IS NULL'}
         ${out ? `AND (${alias}.${identifier(columnOf(one, out.fieldId).physicalName)} = ANY($${String(values.push(out.stateIds))}::text[])) IS NOT TRUE` : ''}`;
    };
    const link = identifier(relation.relationColumn.physicalName);
    const compared = (source.compare ?? []).map((fieldId, index) => {
      const { physicalName, postgresqlType } = columnOf(entity, fieldId);
      const column = `own.${identifier(physicalName)}`;
      return {
        fieldId,
        alias: `was_${String(index)}`,
        // The same spelling as 0324, whatever zone the session is in.
        text: /^timestamp.*with time zone|^timestamptz/u.test(postgresqlType)
          ? `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')`
          : `${column}::text`,
      };
    });
    const { rows } = await withModuleRuntimeRole(client, async () =>
      client.query<Record<string, string | null>>(
        `SELECT own.${identifier(entity.recordIdentity.column)} AS id,
                own.${identifier(entity.optimisticRevision.column)}::text AS revision,
                own.${link}::text AS parent
                ${compared.map(({ alias, text }) => `, ${text} AS ${alias}`).join('')}
           FROM north_star_module.${identifier(entity.physicalTableName)} own
           ${
             between
               ? `JOIN north_star_module.${identifier(between.entity.physicalTableName)} mid
             ON own.${link} = mid.${identifier(between.entity.recordIdentity.column)}
            AND ${live(between.entity, 'mid', 1)}
            AND mid.${identifier(between.relation.relationColumn.physicalName)} = $4::uuid`
               : ''
           }
          WHERE ${live(entity, 'own', 0)}
            ${between ? '' : `AND own.${link} = $4::uuid`}
          ORDER BY own.${identifier(entity.recordIdentity.column)}
          LIMIT $5 FOR SHARE`,
        values,
      ),
    );
    const now = new Map(rows.map((row) => [row.id, row]));
    if (now.size !== source.rows.length) throw unavailableBinding();
    return source.rows.map((row) => {
      const stored = now.get(row.recordId);
      if (!stored || Number(stored.revision) !== row.revision)
        throw unavailableBinding();
      const said = new Map(
        compared.map(({ fieldId, alias }) => [fieldId, stored[alias] ?? null]),
      ).set(PAPER_PARENT, stored.parent ?? null);
      return {
        ...row,
        was: Object.fromEntries(
          Object.keys(row.was ?? {}).map((key) => [key, said.get(key) ?? null]),
        ),
      };
    });
  }

  /**
   * PAPERS-LINKED-1: who opens a kept paper is asked what its maker was asked:
   * the figures and fields on it, and the records behind them. A read right to
   * a list is not enough: a person may see only their own records of it, or not
   * what an item costs. One thing they may not see and it does not open.
   */
  private async mayOpen(
    view: RequestRuntimeView,
    target: DocumentTarget,
    shown: readonly PaperShows[] | null,
    deadline: DocumentDeadline,
    /** ROLE-PDF-1: every paper is asked so, not only one of linked records,
     * and of the record itself and its lines as much as of the others. */
    byTick = false,
    whole: readonly PaperShows[] | null = null,
  ): Promise<void> {
    const refuse = () =>
      new DocumentRequestError(
        404,
        'This paper shows something you may not see, so it does not open for you.',
      );
    const companies = target.companyId ? [target.companyId] : [];
    if (
      whole &&
      roleReadsOfView(view).length &&
      (await this.keptFromRoles(view, whole, companies))
    )
      throw refuse();
    if (!shown) return;
    // PAPER-NAMES-1: the names on it, by the right to those very records.
    const names = shown.flatMap(({ from, path, recordIds, ...one }) =>
      from && path && recordIds ? [{ ...one, from, path, recordIds }] : [],
    );
    if (
      names.length &&
      !(await mayReadLinkedNames(
        linkedRecordReads(view, target, this.queryGateway, deadline.signal),
        names,
      ))
    )
      throw refuse();
    for (const [
      index,
      { queryId, path, fieldIds, worked = [], recordIds },
    ] of shown.entries()) {
      if (recordIds) continue;
      if (
        path &&
        (await this.queryGateway.previewOwnRecordsOnly(
          view,
          queryId,
          companies,
        ))
      )
        throw refuse();
      // Lines of which this person sees only their own; the lines of a record
      // that is theirs as a whole are all theirs.
      if (
        byTick &&
        index > 0 &&
        (await this.queryGateway.previewOwnStart(view, queryId, companies))
      )
        throw refuse();
      const hidden = await this.queryGateway.previewWithheldFields(
        view,
        queryId,
        companies,
      );
      if ([...fieldIds, ...worked].some((fieldId) => hidden.has(fieldId)))
        throw refuse();
      // What the page keeps back of this very record, a total for instance.
      const asked = byTick && index === 0 ? [...worked, ...fieldIds] : worked;
      if (!asked.length) continue;
      // The page itself answers which figures it keeps from this person.
      const query = registeredQueryFromPinnedView(view, queryId);
      const scope = query?.legalEntityScope;
      const page = await this.queryGateway
        .invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId,
          arguments: {
            recordId: target.recordId,
            ...(scope && target.companyId
              ? {
                  [scope.operand.parameterId]:
                    scope.cardinality === 'exactlyOne'
                      ? target.companyId
                      : [target.companyId],
                }
              : {}),
          },
        })
        .catch(() => null);
      const record = page?.records[0];
      if (
        record?.recordId !== target.recordId ||
        asked.some((fieldId) => record.withheldFieldIds?.includes(fieldId))
      )
        throw refuse();
    }
  }

  /**
   * ROLE-PDF-1: a design may print what one role does not see, or a record of
   * which it sees only its own. Whoever else opens such a paper is asked no
   * more than that, so nobody loses a paper they could open before.
   */
  private async keptFromRoles(
    view: RequestRuntimeView,
    whole: readonly PaperShows[],
    companies: readonly string[],
  ): Promise<boolean> {
    const { policy } = await this.release(view.release.releaseId);
    const printed = new Set(
      whole.flatMap(({ fieldIds, worked = [] }) => [...fieldIds, ...worked]),
    );
    const hidden = await fieldsHiddenFromRoles(
      policy,
      view,
      [...printed],
      companies,
    );
    if (hidden.some((fieldId) => printed.has(fieldId))) return true;
    for (const { queryId, path, recordIds } of whole.slice(1))
      if (
        !path &&
        !recordIds &&
        (await this.queryGateway.previewOwnStart(view, queryId, companies))
      )
        return true;
    return false;
  }

  /**
   * COST-LATER-1: whether a kept paper prints an amount this person may not
   * read. Who may open the files of a record opens it only if they may read
   * all of it, or if a role of theirs has the tick for papers of that type.
   */
  private async printsWithheld(
    view: RequestRuntimeView,
    target: DocumentTarget,
    {
      whole,
      ticked,
    }: {
      readonly whole: readonly PaperShows[] | null;
      readonly ticked: boolean;
    },
  ): Promise<boolean> {
    if (!whole || ticked) return false;
    const { policy } = await this.release(view.release.releaseId);
    const printed = whole.flatMap(({ fieldIds, worked = [] }) => [
      ...fieldIds,
      ...worked,
    ]);
    const withheld = await fieldsWithheldFrom(
      policy,
      view,
      printed,
      undefined,
      target.companyId ? [target.companyId] : [],
    );
    return printed.some((fieldId) => withheld.has(fieldId));
  }

  /** What is asked before a paper opens: `whole` is all it prints, null for a
   * file that somebody added. */
  private async paperAsked(
    client: PoolClient,
    view: RequestRuntimeView,
    record: GoverningRecord,
    versionId: string,
  ) {
    return {
      shown: await this.paperShows(client, record, versionId),
      whole: (await this.wholePaper(client, record, versionId))?.shown ?? null,
      ticked: await this.holdsPapers(client, view, record),
    };
  }

  /**
   * ROLE-SEND-1: this person was just found to open this paper by the tick.
   * The database sends nothing by the tick without this note, by email or by
   * a link; it ends with any change of rights or of the design. It is written
   * for who holds the tick for sending, and does nothing for anybody else.
   */
  private async noteOpening(
    view: RequestRuntimeView,
    target: DocumentTarget,
    versionId: string,
    rights: string | null,
  ): Promise<void> {
    if (rights === null) return;
    await this.withRecord(view, target, [], documentDeadline(), (c, record) =>
      c.query('SELECT platform.paper_opening_note($1,$2,$3,$4,$5,$6,$7)', [
        record.scope,
        record.entity.entityId,
        record.recordId,
        versionId,
        view.release.releaseId,
        view.pointer.fence,
        rights,
      ]),
    );
  }

  private async wholePaper(
    client: PoolClient,
    record: GoverningRecord,
    versionId: string,
  ): Promise<{ shown: readonly PaperShows[]; by_tick: boolean } | undefined> {
    const { rows } = await client.query<{
      shown: PaperShows[];
      by_tick: boolean;
    }>(
      'SELECT shown, by_tick FROM platform.document_paper_shown($1,$2,$3,$4)',
      [record.scope, record.entity.entityId, record.recordId, versionId],
    );
    return rows[0];
  }

  private async opens(
    view: RequestRuntimeView,
    target: DocumentTarget,
    versionId: string,
  ): Promise<boolean> {
    const deadline = documentDeadline();
    const { shown, whole } = await this.withRecord(
      view,
      target,
      [DOCUMENT_PERMISSIONS.view],
      deadline,
      (client, record) => this.paperAsked(client, view, record, versionId),
    );
    try {
      await this.mayOpen(view, target, shown, deadline, false, whole);
      return true;
    } catch (error) {
      if (error instanceof DocumentRequestError && error.status === 404)
        return false;
      throw error;
    }
  }

  private async paperShows(
    client: PoolClient,
    record: GoverningRecord,
    versionId: string,
  ): Promise<readonly PaperShows[] | null> {
    const { rows } = await client.query<{ shown: PaperShows[] | null }>(
      'SELECT platform.document_paper_shows($1,$2,$3,$4) AS shown',
      [record.scope, record.entity.entityId, record.recordId, versionId],
    );
    return rows[0]?.shown ?? null;
  }

  private async acceptUpload(
    view: RequestRuntimeView,
    target: DocumentTarget,
    upload: DocumentUpload,
    receive: (maximumBytes: number) => Promise<Buffer>,
    deadline: DocumentDeadline,
    generated: GeneratedDocumentSource | null,
    byTick = false,
  ): Promise<DocumentMetadata> {
    if (!this.scanner || (!('scanStaged' in this.scanner) && !this.scannerPool))
      throw new DocumentRequestError(
        503,
        'File uploads are unavailable until a malware scanner is configured.',
      );
    const scanner = this.scanner;
    const scannerPool = this.scannerPool;
    if (!uuid.test(upload.retryKey))
      throw new DocumentRequestError(400, 'Invalid upload retry key.');
    const uploadId = scopedUploadId(view, upload.retryKey);
    const sentName = upload.fileName.trim().replace(/[\\/\p{Cc}\p{Cf}]/gu, '_');
    if (!sentName || sentName.length > 180)
      throw new DocumentRequestError(
        400,
        'Use a filename with 1 to 180 characters.',
      );
    const projection = documentDefinition(view);
    // A signature slot never accepts an upload.
    const field = projection?.fields
      .flatMap((entry) => (entry.type === 'files' ? [entry] : []))
      .find((entry) => entry.fieldId === upload.fieldId);
    const category = projection?.categories.find(
      (entry) => entry.categoryId === upload.categoryId,
    );
    const permissions = byTick
      ? []
      : [DOCUMENT_PERMISSIONS.view, DOCUMENT_PERMISSIONS.upload];
    const checkField = (record: GoverningRecord) => {
      if (
        (upload.fieldId && field?.entityId !== record.entity.entityId) ||
        (upload.categoryId &&
          (!category || category.fieldId !== field?.fieldId)) ||
        (field?.allowedCategoryIds.length &&
          (!category ||
            !field.allowedCategoryIds.includes(category.categoryId)))
      )
        throw new DocumentRequestError(
          400,
          'Choose an allowed category for this file field.',
        );
    };
    const targetRecord = await this.withRecord(
      view,
      target,
      permissions,
      deadline,
      async (client, record) => {
        checkField(record);
        await this.authorizeAttach(client, view, record, byTick);
        return record;
      },
    );
    const more = await this.#moreFilesOpen(view);
    const here = filesTakenHere(category ?? EVERY_FILE, more);
    const maximumBytes = here.maxBytes;
    const takes = category || !more ? here.contentTypes : null;
    const sent = await receive(mostOnTheWay(maximumBytes, takes));
    deadline.remainingMilliseconds();
    const { bytes, contentType, fileName } = await fileTakenIn(
      { bytes: sent, declared: upload.contentType, fileName: sentName },
      { most: maximumBytes, takes, ...(!more && { shut: true }) },
      deadline.signal,
    );
    const digest = documentDigest(bytes);
    const receipt = await this.withRecord(
      view,
      target,
      permissions,
      deadline,
      async (client, record) => {
        checkSameRecord(targetRecord, record);
        await this.authorizeAttach(client, view, record, byTick);
        await setTransactionDeadline(client, deadline.remainingMilliseconds);
        const result = await client.query<{
          metadata: DocumentMetadata | null;
        }>(
          'SELECT platform.stage_document_upload($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) AS metadata',
          [
            record.scope,
            record.entity.entityId,
            record.recordId,
            uploadId,
            upload.fieldId,
            upload.categoryId,
            fileName,
            contentType,
            bytes,
            generated,
          ],
        );
        return result.rows[0]!.metadata;
      },
      { lockSources: generated !== null },
    );
    if (receipt) return receipt;
    const clean =
      'scanStaged' in scanner
        ? await scanner.scanStaged(
            {
              tenantId: view.tenantId,
              environmentId: view.environmentId,
              principalId: view.principalId,
              uploadId,
              digest,
            },
            deadline.signal,
          )
        : await scanStage(
            scannerPool!,
            scanner,
            view,
            uploadId,
            digest,
            bytes,
            contentType,
            deadline,
          );
    if (!clean)
      throw new DocumentRequestError(
        422,
        'The file did not pass content screening.',
      );

    return this.publication.publish(
      {
        view,
        record: targetRecord.record,
        query: targetRecord.query,
        companyId: target.companyId,
        ...(generated ? { generated: true as const } : {}),
        ...(byTick ? { byTick: true as const } : {}),
        uploadId,
        commit: () =>
          this.withRecord(
            view,
            target,
            permissions,
            deadline,
            async (client, record) => {
              checkSameRecord(targetRecord, record);
              await this.authorizeAttach(client, view, record, byTick);
              await setTransactionDeadline(
                client,
                deadline.remainingMilliseconds,
              );
              const result = await client.query<{ metadata: DocumentMetadata }>(
                'SELECT platform.publish_document_upload($1,$2,$3,$4,$5,$6,$7) AS metadata',
                [
                  uploadId,
                  digest,
                  scanner.policyVersion,
                  view.release.releaseId,
                  record.revision,
                  category?.maxCount ?? null,
                  category?.retentionClass ?? null,
                ],
              );
              return result.rows[0]!.metadata;
            },
            {
              ...(deadline.beginPublicationCommit && {
                onCommitStart: deadline.beginPublicationCommit,
              }),
              lockSources: generated !== null,
            },
          ),
      },
      this.operations,
      this.mediation,
    );
  }

  private async authorizeAttach(
    client: PoolClient,
    view: RequestRuntimeView,
    record: GoverningRecord,
    byTick = false,
  ) {
    const { entityId } = record.entity;
    await this.authorizeFor(client, view, record.scope, [
      OPERATION_BOUNDARY_PERMISSION_ID,
      byTick
        ? documentPaperPermission(entityId)
        : documentAttachPermission(entityId),
    ]);
  }

  private async authorizeFor(
    client: PoolClient,
    view: RequestRuntimeView,
    scope: string,
    permissions: readonly string[],
  ) {
    const { policy } = await this.release(view.release.releaseId);
    await this.authorize(client, policy, view, scope, permissions);
  }

  private async holds(
    client: PoolClient,
    view: RequestRuntimeView,
    scope: string,
    permissions: readonly string[],
  ): Promise<boolean> {
    try {
      await this.authorizeFor(client, view, scope, permissions);
      return true;
    } catch (error) {
      if (error instanceof DocumentRequestError && error.status === 404)
        return false;
      throw error;
    }
  }

  /** ROLE-PDF-1: the tick for papers, on a record of one company. */
  private async holdsPapers(
    client: PoolClient,
    view: RequestRuntimeView,
    { scope, entity }: GoverningRecord,
  ): Promise<boolean> {
    return (
      scope !== 'shared' &&
      (await this.holds(client, view, scope, [
        documentPaperPermission(entity.entityId),
      ]))
    );
  }

  /**
   * Whether a paper is this person's to make by the tick and by nothing else.
   * Who holds these permissions and reads the company keeps what they had.
   */
  private async onlyByTick(
    client: PoolClient,
    view: RequestRuntimeView,
    record: GoverningRecord,
    permissions: readonly string[],
  ): Promise<boolean> {
    if (!(await this.holdsPapers(client, view, record))) return false;
    const company = registeredQueryFromPinnedView(view, companyQueryId);
    return !(
      company &&
      (await this.holds(client, view, record.scope, permissions)) &&
      (await this.holds(client, view, 'shared', [company.permissionId]))
    );
  }

  private makesByTick(
    client: PoolClient,
    view: RequestRuntimeView,
    record: GoverningRecord,
  ): Promise<boolean> {
    return this.onlyByTick(client, view, record, [
      DOCUMENT_PERMISSIONS.view,
      DOCUMENT_PERMISSIONS.upload,
      OPERATION_BOUNDARY_PERMISSION_ID,
      documentAttachPermission(record.entity.entityId),
    ]);
  }

  /**
   * ROLE-SEND-1: whether this person makes and opens the papers of a record
   * by the tick of a role and by nothing else, and so sends them by it too.
   */
  papersByTick(
    view: RequestRuntimeView,
    target: DocumentTarget,
  ): Promise<boolean> {
    return this.withRecord(
      view,
      target,
      [],
      documentDeadline(),
      (client, record) => this.makesByTick(client, view, record),
    );
  }

  /** The name of the company as a paper prints it, given for the tick alone. */
  private async printedCompany(
    view: RequestRuntimeView,
    scope: string,
    entityId: string,
  ) {
    return withTrustedRequestRead(
      this.pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        const { rows } = await client.query<{ name: string; revision: string }>(
          'SELECT name, revision::text FROM platform.document_paper_company($1,$2)',
          [scope, entityId],
        );
        const [row] = rows;
        return row ? { name: row.name, revision: Number(row.revision) } : null;
      },
    );
  }

  private async authorize(
    client: PoolClient,
    policy: PostgresCurrentPolicyGateway,
    view: RequestRuntimeView,
    scope: string,
    permissions: readonly string[],
  ) {
    const context = trustedContextForRequestRuntimeView(view);
    for (const permission of permissions) {
      const decision = await withRecordCompanyPolicyClient(
        this.pool,
        client,
        context,
        () =>
          authorizeCurrentPolicy(
            policy,
            view,
            permission,
            scope === 'shared' ? {} : { legalEntityId: scope },
          ),
      );
      if (
        decision.decision !== 'ALLOW' ||
        decision.policyVersion !== view.entryPolicyVersion
      )
        throw notFound();
    }
  }

  private async withRecord<T>(
    view: RequestRuntimeView,
    target: DocumentTarget,
    permissions: readonly string[],
    deadline: DocumentDeadline,
    work: (client: PoolClient, record: GoverningRecord) => Promise<T>,
    options: {
      onCommitStart?: () => void;
      lockSources?: boolean;
      /** OUTSIDE-1: `work` looks at no value of the record, so its totals are
       * not worked out: they read other tables, and wait where one is held. */
      noTotals?: boolean;
    } = {},
  ): Promise<T> {
    const context = trustedContextForRequestRuntimeView(view);
    deadline.remainingMilliseconds();
    const { storage, policy } = await this.release(view.release.releaseId);
    const surfacePayload = view.projections.surface.payload;
    if (
      !storage ||
      !isObject(surfacePayload) ||
      !Array.isArray(surfacePayload.surfaces) ||
      !uuid.test(target.recordId) ||
      (target.companyId && !uuid.test(target.companyId))
    )
      throw notFound();
    const surface = surfacePayload.surfaces.find(
      (entry: unknown) =>
        isObject(entry) &&
        entry.surfaceId === target.surfaceId &&
        entry.surfaceRole === 'record' &&
        entry.lifecycle === 'active',
    );
    if (!isObject(surface) || typeof surface.dataSourceQueryId !== 'string')
      throw notFound();
    const query = registeredQueryFromPinnedView(
      view,
      surface.dataSourceQueryId,
    );
    if (
      !query ||
      query.lifecycle !== 'active' ||
      query.queryType !== 'get' ||
      query.tier !== 'q0'
    )
      throw notFound();
    const entity = storage.entities.find(
      (entry) => entry.entityId === query.sourceEntityId,
    );
    if (
      !entity ||
      entity.lifecycle !== 'active' ||
      Boolean(entity.legalEntity) !== Boolean(target.companyId)
    )
      throw notFound();
    const canonicalBinding = documentDefinition(view)?.bindings.find(
      (entry) => entry.entityId === entity.entityId,
    );
    if (query.readModel && !canonicalBinding) throw notFound();
    if (
      canonicalBinding &&
      (canonicalBinding.queryId !== query.queryId ||
        canonicalBinding.attachOperationId !==
          documentAttachOperation(entity.entityId) ||
        canonicalBinding.attachPermissionId !==
          documentAttachPermission(entity.entityId) ||
        !canonicalBinding.surfaceIds.some((id) => id === target.surfaceId))
    )
      throw notFound();
    if (!canonicalBinding) {
      const primary = surfacePayload.surfaces
        .flatMap((entry: unknown) => {
          if (
            !isObject(entry) ||
            entry.lifecycle !== 'active' ||
            entry.surfaceRole !== 'record' ||
            typeof entry.dataSourceQueryId !== 'string'
          )
            return [];
          const candidate = registeredQueryFromPinnedView(
            view,
            entry.dataSourceQueryId,
          );
          return candidate?.sourceEntityId === entity.entityId &&
            candidate.queryType === 'get' &&
            candidate.lifecycle === 'active' &&
            candidate.tier === 'q0' &&
            !candidate.readModel
            ? [candidate.queryId]
            : [];
        })
        .sort()[0];
      if (primary !== query.queryId) throw notFound();
    }
    const scopeParam = query.legalEntityScope?.operand.parameterId;
    if (Boolean(scopeParam) !== Boolean(target.companyId)) throw notFound();
    const readBack = await this.queryGateway
      .invoke(
        view,
        {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            recordId: target.recordId,
            ...(scopeParam && target.companyId
              ? {
                  [scopeParam]:
                    query.legalEntityScope?.cardinality === 'exactlyOne'
                      ? target.companyId
                      : [target.companyId],
                }
              : {}),
          },
        },
        options.noTotals ? { onlyTotals: new Set<string>() } : undefined,
      )
      .catch(() => {
        throw notFound();
      });
    const result = readBack.records[0];
    if (
      readBack.outcome !== 'exact' ||
      !result ||
      result.archived ||
      result.recordId !== target.recordId
    )
      throw notFound();

    return withTrustedRequestTransaction(
      this.pool,
      context,
      async (client) => {
        deadline.remainingMilliseconds();
        // WRITE-FENCE-1: the one exact-generation fence (pilot-safe definer).
        if (
          !(await holdBusinessWriteFence(client, {
            ...view.pointer,
            releaseId: view.release.releaseId,
          }))
        )
          throw notFound();
        const epoch = await client.query<{ policy_version: string }>(
          'SELECT platform.lock_current_policy_epoch($1, $2) AS policy_version',
          [view.tenantId, view.environmentId],
        );
        if (
          currentPolicyVersionOf(epoch.rows[0]?.policy_version) !==
          view.entryPolicyVersion
        )
          throw notFound();
        const stored = await withModuleRuntimeRole(client, async () =>
          client.query<{ revision: string; company_id: string | null }>(
            `SELECT ${identifier(entity.optimisticRevision.column)}::text AS revision,
                   ${entity.legalEntity ? identifier(entity.legalEntity.column) : 'NULL::uuid'} AS company_id
              FROM north_star_module.${identifier(entity.physicalTableName)}
             WHERE tenant_id = $1 AND environment_id = $2
               AND ${identifier(entity.recordIdentity.column)} = $3
               ${entity.legalEntity ? `AND ${identifier(entity.legalEntity.column)} = $4` : ''}
               AND ${identifier(entity.archive.archivedAtColumn)} IS NULL FOR ${options.lockSources ? 'UPDATE' : 'SHARE'}`,
            [
              view.tenantId,
              view.environmentId,
              target.recordId,
              ...(entity.legalEntity ? [target.companyId] : []),
            ],
          ),
        );
        const row = stored.rows[0];
        if (
          !row ||
          row.company_id !== target.companyId ||
          Number(row.revision) !== result.revision
        )
          throw notFound();
        const scope = row.company_id ?? 'shared';
        await this.authorize(client, policy, view, scope, permissions);
        await setTransactionDeadline(client, deadline.remainingMilliseconds);
        return work(client, {
          entity,
          record: result,
          query,
          recordId: target.recordId,
          revision: result.revision,
          scope,
        });
      },
      deadline.remainingMilliseconds,
      options.onCommitStart,
    ).catch((error) => documentDatabaseError(error, deadline));
  }
}

/**
 * ROLE-PDF-1: what a design prints of its record and of the record's own
 * lines. What it prints of linked records names itself as left out.
 */
function ownPartsOf(template: DocumentTemplateRevision): readonly PaperShows[] {
  const fields = (ids: readonly (string | null | undefined)[]) =>
    ids.filter((id) => id !== null && id !== undefined);
  return [
    {
      queryId: template.headerQueryId,
      fieldIds: fields([
        template.identityFieldId,
        template.currencyFieldId,
        ...template.layout.flatMap((block) =>
          block.kind === 'field' && isOwnPlace(block) ? [block.fieldId] : [],
        ),
      ]),
    },
    ...template.layout.flatMap((block) =>
      block.kind === 'table'
        ? [
            {
              queryId: block.queryId,
              fieldIds: fields([
                block.currencyFieldId,
                block.order && isOwnPlace(block.order)
                  ? block.order.fieldId
                  : null,
                ...block.columns.filter(isOwnPlace).map((one) => one.fieldId),
              ]),
            },
          ]
        : [],
    ),
  ];
}

interface SignatureOutcomeRow {
  outcomeId: string;
  versionId: string;
  kind: 'signed' | 'declined' | 'voided';
  displayName: string;
  occurredAt: string;
  pointerRevision: number;
  receiptSha256: string;
  receipt: string;
  voids: string | null;
  reason: string | null;
  seals: (StoredSeal & { flagged: boolean })[];
}
interface SignatureLineRow {
  field_id: string;
  definition_id: string;
  status: string;
  pointer_revision: string;
  version_id: string;
  file_name: string;
  changed_since: boolean;
  outcomes: SignatureOutcomeRow[];
  can_download: boolean;
  can_void: boolean;
  /** SIGN-SLOT-CUSTOMIZE S2 (migration 0138). */
  consent_digest: string;
  consent_revision: number;
  release_id: string;
  fence: string;
  invitation_live: boolean;
}
function voidOf(
  lines: readonly {
    checked: readonly {
      o: { kind: string; voids: string | null; receipt: string };
      verified: readonly { kid: string; sealedAt: string; sig: string }[];
    }[];
  }[],
  outcomeId: string,
) {
  const found = lines
    .flatMap((l) => l.checked)
    .find((x) => x.o.kind === 'voided' && x.o.voids === outcomeId);
  return found
    ? {
        receipt: Buffer.from(found.o.receipt, 'base64url'),
        seals: found.verified.map(({ kid, sealedAt, sig }) => ({
          kid,
          alg: 'Ed25519' as const,
          sealedAt,
          sig,
        })),
      }
    : null;
}
interface FailedSeal {
  companyId: string;
  outcomeId: string;
  sealId: string;
  kid: string;
  reason: string | null;
}

/** COST-LATER-1: the files of the record still name it; it does not open. */
const paperWithheld = (fileName: string, { companyId }: DocumentTarget) =>
  new DocumentRequestError(
    404,
    `“${fileName}” prints an amount you may not see, so it does not open for you. ${
      companyId
        ? `The owner of your company can let your role open it: in Customize, “Staff role”, tick “${ROLE_CHOICE_LABELS.makePapers}”.`
        : // That tick is for the records of one company.
          'Ask somebody who may see it, or the owner of your company to let your role see such amounts.'
    }`,
  );

const errorLine = (a: Record<string, unknown>) =>
  console.error(JSON.stringify({ level: 'error', service: 'documents', ...a }));

/**
 * Each outcome's seals checked against the key rows that chain from a
 * configured root. Only a verified seal counts; a failed one is returned to
 * be flagged. With no root configured nothing verifies.
 */
async function checkedSignatures(
  c: PoolClient,
  record: GoverningRecord,
  rootKids: readonly string[],
) {
  const rows = (
    await c.query<SignatureLineRow>(
      'SELECT * FROM platform.signature_record_lines($1,$2,$3)',
      [record.scope, record.entity.entityId, record.recordId],
    )
  ).rows;
  let keys: TrustedKeys | null = null;
  if (rootKids.length && rows.some((r) => r.outcomes.length)) {
    const history =
      (
        await c.query<{ keys: KeyEntry[] }>(
          'SELECT platform.receipt_key_history() AS keys',
        )
      ).rows[0]?.keys ?? [];
    keys = trustedKeys(history, rootKids);
    for (const ignored of keys.ignored)
      errorLine({ alarm: 'receipt-key-ignored', ...ignored });
  }
  const failed: FailedSeal[] = [];
  const lines = rows.map((line) => ({
    ...line,
    checked: line.outcomes.map((o) => {
      const live = o.seals.filter((s) => !s.flagged);
      const receipt = Buffer.from(o.receipt, 'base64url');
      const verdicts = keys ? sealVerdicts(receipt, live, keys) : [];
      for (const v of verdicts)
        if (v.status === 'failed')
          failed.push({
            companyId: record.scope,
            outcomeId: o.outcomeId,
            sealId: v.sealId,
            kid: v.kid,
            reason: v.reason,
          });
      const ok = new Set(
        verdicts.filter((v) => v.status === 'ok').map((v) => v.sealId),
      );
      const sealed = verdicts.some((v) => v.status === 'ok'); // R15
      if (!sealed && Date.parse(o.occurredAt) < Date.now() - 300000)
        errorLine({ alarm: 'receipt-unsealed', outcomeId: o.outcomeId });
      const seal: 'sealed' | 'pending' | 'unverifiable' = sealed
        ? 'sealed'
        : o.seals.length
          ? 'unverifiable'
          : 'pending';
      return { o, seal, verified: live.filter((s) => ok.has(s.sealId)) };
    }),
  }));
  return { lines, failed, keys };
}

function scopedUploadId(view: RequestRuntimeView, retryKey: string): string {
  const bytes = createHash('sha256')
    .update('northstar.document-upload/v1\0')
    .update(
      JSON.stringify([
        view.tenantId,
        view.environmentId,
        view.principalId,
        retryKey,
      ]),
    )
    .digest();
  bytes[6] = (bytes[6]! & 0x0f) | 0x80;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function documentDefinition(view: RequestRuntimeView) {
  const projection = view.projections.documents;
  return projection
    ? DocumentsProjectionSchema.parse(projection.payload)
    : null;
}

/** The rule that keeps this document to its signing stages, when the record is
 * in none of them; null when the document may be made and sent now. */
function outsideSigningStages(
  view: RequestRuntimeView,
  templateId: string,
  record: SemanticRecordDto,
) {
  const rule = documentDefinition(view)?.signingStages?.find(
    (entry) => entry.templateId === templateId,
  );
  const state = rule && record.values[rule.stateFieldId];
  return rule && !rule.states.some(({ stateId }) => stateId === state)
    ? rule
    : null;
}

/**
 * BOOKED-STAGES-1: a document to sign is made only in the stages its design
 * names. The record cannot leave that stage under it: the same revision is
 * checked again before the file is stored, and before it is sent.
 */
function requireSigningStage(
  view: RequestRuntimeView,
  template: DocumentTemplateRevision,
  record: SemanticRecordDto,
) {
  const rule = outsideSigningStages(view, template.templateId, record);
  if (!rule) return;
  const names = rule.states.map(({ label }) => `“${label}”`).join(' or ');
  throw new DocumentRequestError(
    409,
    `${template.label} can be made only while the record is ${names}, because the customer signs it there. You can still preview it.`,
  );
}

function checkSameRecord(initial: GoverningRecord, current: GoverningRecord) {
  if (initial.revision !== current.revision || initial.scope !== current.scope)
    throw new DocumentRequestError(
      409,
      'The record changed during the upload.',
    );
}

function identifier(value: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/u.test(value))
    throw new TypeError('invalid physical identifier');
  return '"' + value + '"';
}

function notFound(): DocumentRequestError {
  return new DocumentRequestError(
    404,
    'This attachment or record is unavailable.',
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * BATCH-249A (HOLD-EDIT-1 review M2): a staff notice is never the reason a
 * record page fails. The read runs under a savepoint; any error rolls back
 * to it (which also undoes the role switch, a SET LOCAL inside it) and the
 * page shows without the notice. The customer's refusal itself is the
 * door's and stays strict. A savepoint that cannot be rolled back to (a
 * lost connection) still fails the page, with the original error.
 * BATCH-249 (249A review N1): a cancelled statement (the request deadline)
 * is not swallowed: it fails the page as the deadline it is; any other
 * swallowed error is logged.
 */
export async function noticeOrNothing(
  client: Pick<PoolClient, 'query'>,
  read: () => Promise<readonly string[]>,
): Promise<readonly string[]> {
  await client.query('SAVEPOINT contact_notices');
  try {
    const notices = await read();
    await client.query('RELEASE SAVEPOINT contact_notices');
    return notices;
  } catch (error) {
    if (isStatementCancelled(error)) throw error;
    try {
      await client.query('ROLLBACK TO SAVEPOINT contact_notices');
      await client.query('RELEASE SAVEPOINT contact_notices');
    } catch {
      throw error;
    }
    errorLine({
      event: 'contact_notice_read_failed',
      message: error instanceof Error ? error.message : String(error),
    });
    return [];
  }
}

function isStatementCancelled(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '57014'
  );
}

/** CANCELLED-ASKS-1: the record stands where its design marks it cancelled. */
function standsCancelled(
  view: RequestRuntimeView,
  { entity, record }: Pick<GoverningRecord, 'entity' | 'record'>,
): boolean {
  const field = stageFieldOf(view, entity.entityId);
  return (
    field !== undefined &&
    cancelledStagesOf(
      view,
      entity.entityId,
      firstStageOf(entity, field),
    ).includes(String(record.values[field]))
  );
}
