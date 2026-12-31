import type { Pool, PoolClient } from 'pg';

import {
  authorizeCurrentPolicy,
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { CurrentPolicyPermissionBinding } from './current-policy.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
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

const taxBinding = (
  action: string,
  name: string,
  scopeMode: 'membershipOnly' | 'resource',
): CurrentPolicyPermissionBinding =>
  Object.freeze({
    action,
    permissionId: `northstar.tax:permission.${name}`,
    resourceId: TAX_CATALOG_RESOURCE_ID,
    scopeMode,
  });

export const TAX_CATALOG_READ_BINDING = taxBinding(
  'read',
  'tax_catalog_read',
  'membershipOnly',
);
export const TAX_CATALOG_WRITE_BINDING = taxBinding(
  'configure',
  'tax_catalog_write',
  'membershipOnly',
);
export const TAX_REGISTRATION_READ_BINDING = taxBinding(
  'read',
  'registration_read',
  'resource',
);
export const TAX_REGISTRATION_WRITE_BINDING = taxBinding(
  'configure',
  'registration_write',
  'resource',
);
export const DOCUMENT_TAX_READ_BINDING = taxBinding(
  'read',
  'document_tax_read',
  'resource',
);

export const TAX_CATALOG_BINDINGS: readonly CurrentPolicyPermissionBinding[] =
  Object.freeze([
    TAX_CATALOG_READ_BINDING,
    TAX_CATALOG_WRITE_BINDING,
    TAX_REGISTRATION_READ_BINDING,
    TAX_REGISTRATION_WRITE_BINDING,
    DOCUMENT_TAX_READ_BINDING,
  ]);

export class TaxCatalogRefusal extends Error {
  override readonly name = 'TaxCatalogRefusal';
  /** What a person reads. */
  readonly sentence: string;
  constructor(
    readonly reason: string,
    detail = '',
  ) {
    super(reason);
    this.sentence = taxRefusalSentence(reason, detail);
  }
}

export interface TaxCodeInForce {
  readonly codeId: string;
  readonly code: string;
  readonly label: string;
  readonly version: number;
  readonly effectiveFrom: string;
  readonly components: readonly {
    readonly componentId: string;
    readonly jurisdictionId: string;
    readonly ratePercent: string;
    readonly recoverablePercent: string;
    /** TAX-BOXES-1: no supplier charges it; the company owes it itself. */
    readonly ownedByUs?: true;
  }[];
}

/**
 * putCode: a code, and a version of its rates from a day; putPlace: a place, or
 * its corrected name; nameTax: a tax's corrected name; putRegistration: a
 * company's number, or its last day; correctNumber: a mistyped number; putRule
 * (SALES-TAX-T4A): which code one kind of line gets in one place, from a day;
 * putProof (SALES-TAX-T5): why one customer is not charged a tax; endProof: its
 * last day.
 */
export type TaxAction =
  | 'putCode'
  | 'putPlace'
  | 'nameTax'
  | 'putRegistration'
  | 'correctNumber'
  | 'putRule'
  | 'putProof'
  | 'endProof';

export interface TaxReview {
  readonly reviewId: string;
  readonly digest: string;
  readonly action: TaxAction;
  readonly proposal: Readonly<Record<string, unknown>>;
  /** Versions that will count on no day once this one is entered. */
  readonly replaces?: readonly {
    readonly version: number;
    readonly effectiveFrom: string;
  }[];
}

/** One version of a code's rates, newest first in `TaxSettings`. */
export interface TaxVersion {
  readonly version: number;
  readonly effectiveFrom: string;
  /** The day a newer version takes over; null while none does. */
  readonly until: string | null;
  /** False when a newer version starts on or before this one's day. */
  readonly counts: boolean;
  readonly enteredAt: string;
  readonly enteredBy: string;
  readonly components: readonly {
    readonly componentId: string;
    readonly label: string;
    readonly ratePercent: string;
    readonly recoverablePercent: string;
    /** TAX-BOXES-1: no supplier charges it; the company owes it itself. */
    readonly ownedByUs?: true;
  }[];
}

/** SALES-TAX-T4A: one rule of one company, newest first in `TaxSettings`. */
export interface TaxRule {
  readonly ruleId: string;
  readonly version: number;
  readonly kind: string;
  readonly placeId: string;
  readonly effectiveFrom: string;
  /** The day a newer rule for the same kind and place takes over. */
  readonly until: string | null;
  /** False when a newer rule starts on or before this one's day. */
  readonly counts: boolean;
  /** Null: from this day there is no answer. */
  readonly code: string | null;
  readonly enteredAt: string;
  readonly enteredBy: string;
}
/** SALES-TAX-T5: why one customer of one company is not charged one tax. */
export interface TaxProof {
  readonly proofId: string;
  readonly customerEntityId: string;
  readonly customerId: string;
  readonly componentId: string;
  /** The number or paper as the company wrote it: the reason on a bill. */
  readonly proof: string;
  readonly effectiveFrom: string;
  /** The first day that no longer counts; its first day: it never counted. */
  readonly effectiveTo: string | null;
  readonly enteredAt: string;
  readonly enteredBy: string;
}
export interface TaxProofs {
  /** The record types a bill to a customer names as its customer. */
  readonly customerTypes: readonly string[];
  readonly count: number;
  /** At most 100, those without a last day first. */
  readonly proofs: readonly TaxProof[];
}

/** What the Sales tax page shows for one company. */
export interface TaxSettings {
  readonly companyId: string;
  readonly places: readonly {
    readonly placeId: string;
    readonly label: string;
  }[];
  readonly taxes: readonly {
    readonly componentId: string;
    readonly label: string;
    readonly placeId: string;
  }[];
  readonly codes: readonly {
    readonly codeId: string;
    readonly code: string;
    readonly label: string;
    readonly active: boolean;
    readonly versions: readonly TaxVersion[];
  }[];
  readonly numbers: readonly {
    readonly registrationId: string;
    readonly placeId: string;
    readonly registrationNumber: string;
    readonly effectiveFrom: string;
    readonly effectiveTo: string | null;
  }[];
  readonly rules: readonly TaxRule[];
  /** The newest 200 changes; `details.prior` holds what a correction replaced. */
  readonly history: readonly {
    readonly at: string;
    readonly by: string;
    readonly action: TaxAction | 'starter';
    readonly details: Readonly<Record<string, unknown>>;
  }[];
  /** Null for a person who may not set up this company's accounts. */
  readonly accounts:
    | readonly {
        readonly taxId: string;
        readonly taxUse: 'collected' | 'paid';
        readonly currency: string | null;
        readonly code: string;
        readonly label: string;
        readonly active: boolean;
      }[]
    | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const CODE_COLUMNS = `code_id AS "codeId", code, label, version,
  effective_from::text AS "effectiveFrom", components`;

/** The SQL refusal reason (`tax.*`), or the error itself when it is not one. */
function refusal(error: unknown): never {
  const message = error instanceof Error ? error.message : '';
  if (/^(?:tax|openItem)\.[A-Za-z]+$/u.test(message))
    throw new TaxCatalogRefusal(
      message,
      (error as { detail?: string }).detail ?? '',
    );
  throw error;
}

export class PostgresTaxCatalog {
  constructor(
    private readonly pool: Pool,
    private readonly policy: CurrentPolicyGateway,
  ) {}

  /** The active codes in force on a day (tenant-shared). */
  readCodes(view: RequestRuntimeView, day: string) {
    if (!DAY.test(day)) throw new TaxCatalogRefusal('tax.readUnavailable');
    return this.read(view, TAX_CATALOG_READ_BINDING, null, async (client) => {
      const result = await client.query<TaxCodeInForce>(
        `SELECT ${CODE_COLUMNS} FROM platform.tax_read_codes($1::date)`,
        [day],
      );
      return result.rows;
    });
  }

  /** One code's version in force on a day; refuses by name. */
  readCode(view: RequestRuntimeView, codeId: string, day: string) {
    if (!UUID.test(codeId) || !DAY.test(day))
      throw new TaxCatalogRefusal('tax.readUnavailable');
    return this.read(view, TAX_CATALOG_READ_BINDING, null, async (client) => {
      const result = await client.query<TaxCodeInForce>(
        `SELECT ${CODE_COLUMNS} FROM platform.tax_read_code($1::uuid,$2::date)`,
        [codeId, day],
      );
      return result.rows[0]!;
    });
  }

  /**
   * Every version with its history, this company's numbers and accounts, in one
   * snapshot (0296). Nothing of another company is in it.
   */
  async readSettings(
    view: RequestRuntimeView,
    companyId: string,
  ): Promise<TaxSettings> {
    if (!UUID.test(companyId))
      throw new TaxCatalogRefusal('tax.readUnavailable');
    await this.allow(view, TAX_CATALOG_READ_BINDING, null);
    return this.read(
      view,
      TAX_REGISTRATION_READ_BINDING,
      companyId,
      async (client) => {
        const row = (
          await client.query<{
            settings: Omit<TaxSettings, 'accounts' | 'rules'>;
            rules: TaxSettings['rules'];
            accounts: TaxSettings['accounts'];
          }>(
            `SELECT platform.tax_settings_read($1::uuid) AS settings,
                    platform.tax_rules_read($1::uuid) AS rules,
                    platform.ledger_tax_accounts($1::uuid) AS accounts`,
            [companyId],
          )
        ).rows[0]!;
        return { ...row.settings, rules: row.rules, accounts: row.accounts };
      },
    );
  }

  /** One company's proofs: of these customers, or of all of them (null). */
  readProofs(
    view: RequestRuntimeView,
    companyId: string,
    customers: readonly string[] | null,
  ): Promise<TaxProofs> {
    if (!UUID.test(companyId) || customers?.some((id) => !UUID.test(id)))
      throw new TaxCatalogRefusal('tax.readUnavailable');
    return this.read(
      view,
      TAX_REGISTRATION_READ_BINDING,
      companyId,
      async (client) =>
        (
          await client.query<{ r: TaxProofs }>(
            'SELECT platform.tax_proofs_read($1::uuid,$2::uuid[]) AS r',
            [companyId, customers],
          )
        ).rows[0]!.r,
    );
  }

  readRegistrations(view: RequestRuntimeView, companyId: string) {
    if (!UUID.test(companyId))
      throw new TaxCatalogRefusal('tax.readUnavailable');
    return this.read(
      view,
      TAX_REGISTRATION_READ_BINDING,
      companyId,
      async (client) =>
        (
          await client.query(
            `SELECT registration_id AS "registrationId", jurisdiction_id AS "jurisdictionId",
                    registration_number AS "registrationNumber", effective_from::text AS "effectiveFrom",
                    effective_to::text AS "effectiveTo"
               FROM platform.tax_read_registrations($1::uuid)`,
            [companyId],
          )
        ).rows,
    );
  }

  /** A document's stored assessment (0079); refuses outside its company. */
  readDocumentTax(
    view: RequestRuntimeView,
    companyId: string,
    documentEntityId: string,
    recordId: string,
  ) {
    if (!UUID.test(companyId) || !UUID.test(recordId))
      throw new TaxCatalogRefusal('tax.readUnavailable');
    return this.read(
      view,
      DOCUMENT_TAX_READ_BINDING,
      companyId,
      async (client) => {
        const row = (
          await client.query<{ r: { companyId: string } }>(
            'SELECT platform.document_tax_read($1,$2::uuid) AS r',
            [documentEntityId, recordId],
          )
        ).rows[0]!.r;
        // The company the caller asked under must be the stored one.
        if (row.companyId !== companyId)
          throw new TaxCatalogRefusal('tax.readUnavailable');
        return row;
      },
    );
  }

  /** Step 1 of a confirmation-class change, bound to the view's release and fence. */
  async review(
    view: RequestRuntimeView,
    action: TaxAction,
    proposal: Readonly<Record<string, unknown>>,
    companyId: string | null = null,
  ): Promise<TaxReview> {
    await this.allow(view, this.writeBinding(action), companyId);
    return this.write(view, async (client) => {
      const result = await client.query<{ r: TaxReview }>(
        'SELECT platform.tax_review($1::uuid,$2::bigint,$3,$4::jsonb) AS r',
        [
          view.release.releaseId,
          view.pointer.fence,
          action,
          JSON.stringify(proposal),
        ],
      );
      return result.rows[0]!.r;
    });
  }

  /** Step 2: confirm exactly the reviewed digest. */
  async confirm(
    view: RequestRuntimeView,
    reviewed: TaxReview,
    companyId: string | null = null,
  ) {
    if (!UUID.test(reviewed.reviewId))
      throw new TaxCatalogRefusal('tax.reviewUnavailable');
    await this.allow(view, this.writeBinding(reviewed.action), companyId);
    return this.write(view, async (client) => {
      const result = await client.query<{ r: Record<string, unknown> }>(
        'SELECT platform.tax_confirm($1::uuid,$2) AS r',
        [reviewed.reviewId, reviewed.digest],
      );
      return result.rows[0]!.r;
    });
  }

  private writeBinding(action: TaxAction) {
    return action === 'putRegistration' ||
      action === 'correctNumber' ||
      action === 'putRule' ||
      action === 'putProof' ||
      action === 'endProof'
      ? TAX_REGISTRATION_WRITE_BINDING
      : TAX_CATALOG_WRITE_BINDING;
  }

  private async allow(
    view: RequestRuntimeView,
    binding: CurrentPolicyPermissionBinding,
    companyId: string | null,
  ) {
    if (binding.scopeMode === 'resource' && companyId === null)
      throw new TaxCatalogRefusal('tax.writeDenied');
    const decision = await authorizeCurrentPolicy(
      this.policy,
      view,
      binding.permissionId,
      companyId === null ? null : { legalEntityId: companyId },
    );
    if (decision.decision !== 'ALLOW')
      throw new TaxCatalogRefusal(
        binding.action === 'read' ? 'tax.readUnavailable' : 'tax.writeDenied',
      );
  }

  private async read<T>(
    view: RequestRuntimeView,
    binding: CurrentPolicyPermissionBinding,
    companyId: string | null,
    run: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    await this.allow(view, binding, companyId);
    return withTrustedRequestRead(
      this.pool,
      trustedContextForRequestRuntimeView(view),
      (client) => run(client).catch(refusal),
    );
  }

  private write<T>(
    view: RequestRuntimeView,
    run: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    return withTrustedRequestTransaction(
      this.pool,
      trustedContextForRequestRuntimeView(view),
      (client) => run(client).catch(refusal),
    );
  }
}
