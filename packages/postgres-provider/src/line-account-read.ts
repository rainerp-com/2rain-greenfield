/**
 * QUANTITY-1: the one read that fills the account of a record's lines
 * (`line-account.ts`). A fixed number of set reads, however many lines: the
 * record's own tables under the module role (lines, slips and returns, holds),
 * then movements, bills and credits in one statement as the ERP login. They
 * cannot be one statement: the module role may not call the core's readers and
 * the login may not read module tables, and no grant is added for it.
 *
 * It takes no lock. A caller that writes holds the record's row lock already
 * (Take, Put back, a posting, a press) and reads inside that transaction. It
 * decides no right: a page asks first whether the person may read each list,
 * and leaves out `bills` or `holds` when they may not.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { DOCGEN_CAPABILITY } from '../../canonical-model/src/document-generation.js';
import {
  lineAccounts,
  type AccountClaim,
  type AccountCredit,
  type AccountFacts,
  type AccountHostLine,
  type LineAccount,
} from '../../canonical-model/src/line-account.js';
import {
  decimalUnits,
  unitsDecimal,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';
import { draftedElsewhere, invoiceTypesOf } from './docgen-open-drafts.js';
import { lineStockMachines, LineStockStorage } from './line-stock-guard.js';
import {
  heldForLines,
  readLinesOf,
  slipLinesOf,
  type HoldLine,
} from './line-stock-hold.js';
import {
  suppliedClaims,
  type SuppliedClaims,
} from './open-item-capability-executor.js';
import { letGoLines, stillBilled } from './let-go.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

export interface AccountOf {
  /** The serving release: it tells corrected words from a changed line. */
  readonly view: SuppliedClaims['view'];
  readonly target: StorageTargetPayloadV1;
  readonly catalog: unknown;
  /** The Take operation whose binding this is. */
  readonly operationId: string;
  readonly binding: LineStockBinding;
  readonly scope: { readonly tenantId: string; readonly environmentId: string };
  readonly company: string;
}

/** A line as the hold reads it, as the account takes it. */
export const accountLine = (line: HoldLine): AccountHostLine => ({
  lineId: line.id,
  lineNumber: Number(line.number),
  itemId: line.item,
  stocked: line.stocked,
  direct: line.direct,
  quantity: line.quantity,
  unit: line.unit,
  baseUnit: line.baseUnit,
});

/**
 * The lines, what their slips and returns say, and what is held: read under
 * the module role, which the caller has assumed. The posting kernel reads only
 * this, so its `out` comes from the slips and not from the movements.
 */
export async function readAccountStock(
  client: PoolClient,
  { target, catalog, operationId, binding, scope, company }: AccountOf,
  of: Parameters<typeof readLinesOf>[5],
  withHolds: boolean,
): Promise<{
  readonly lines: readonly HoldLine[];
  readonly facts: AccountFacts;
  readonly held: ReadonlyMap<
    string,
    readonly { recordId: string; quantity: string }[]
  > | null;
}> {
  const storage = new LineStockStorage(target);
  const lines = await readLinesOf(
    client,
    target,
    storage,
    binding,
    company,
    of,
  );
  const slipLines = lines.length
    ? await slipLinesOf(
        client,
        target,
        storage,
        catalog,
        operationId,
        binding,
        lineStockMachines(catalog, operationId, binding),
        [...new Set(lines.map((line) => line.hostId))],
        company,
      )
    : [];
  const held = withHolds
    ? await heldForLines(
        client,
        target,
        scope,
        company,
        lines.map((line) => line.id),
      )
    : null;
  return {
    lines,
    held,
    facts: {
      lines: lines.map(accountLine),
      slipLines,
      claims: null,
      holds:
        held &&
        new Map(
          [...held].map(([line, holds]) => [
            line,
            unitsDecimal(
              holds.reduce((sum, h) => sum + decimalUnits(h.quantity), 0n),
            ),
          ]),
        ),
    },
  };
}

interface Bills {
  readonly moved: Readonly<Record<string, string>>;
  readonly claims: readonly {
    readonly id: string;
    readonly revision: string;
    readonly line: string;
    readonly slip: string;
    readonly quantity: string;
    readonly cents: string;
    readonly issued: boolean;
    readonly credits: readonly AccountCredit[];
  }[];
  readonly whole: readonly {
    readonly id: string;
    readonly line: string;
  }[];
}

/** The account of the lines of one record, bills included. */
export async function readLineAccounts(
  client: PoolClient,
  at: AccountOf,
  hostId: string,
  withHolds = false,
): Promise<readonly LineAccount[]> {
  const { target, catalog, binding, scope, company } = at;
  const { facts } = await withModuleRuntimeRole(client, () =>
    readAccountStock(client, at, { hostIds: [hostId] }, withHolds),
  );
  // The key every claim of this record starts with (`billKeyPrefix`).
  const prefix = `${JSON.stringify([
    '$taken',
    binding.host.entity,
    binding.host.lines,
    hostId,
  ]).slice(0, -1)},`;
  const { rows } = await client.query<Bills>(
    `WITH claimed AS MATERIALIZED (
       SELECT * FROM platform.open_item_supplied_by_key_prefix($1,$2,$3) WHERE NOT released)
     SELECT (SELECT coalesce(jsonb_object_agg(o.line_id, trim_scale(o.quantity_out)::text), '{}')
               FROM north_star_internal.stock_line_out($2,$4::uuid[]) o) AS moved,
            (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.line_id, 'revision', c.line_revision::text, 'line', c.origin_line_id,
                      'slip', c.quantity_line_id, 'quantity', trim_scale(c.quantity)::text,
                      'cents', c.amount_minor::text, 'issued', c.issued, 'credits', c.credits)), '[]')
               FROM claimed c WHERE c.quantity_line_id IS NOT NULL) AS claims,
            (SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.line_id, 'line', l.id)), '[]')
               FROM unnest($5::uuid[]) l(id)
              CROSS JOIN LATERAL platform.open_item_supplied_by_source($6, l.id) s
              WHERE NOT EXISTS (SELECT FROM claimed c WHERE c.line_id = s.line_id)) AS whole`,
    [
      DOCGEN_CAPABILITY,
      company,
      prefix,
      facts.slipLines.map((slip) => slip.slipLineId),
      facts.lines.map((line) => line.lineId),
      binding.host.lineEntity,
    ],
  );
  const { moved, claims, whole } = rows[0]!;
  // MONEY-ASKS-1: what came back of a bill that was let go is settled.
  const letGo = await letGoLines(
    client,
    claims.flatMap((c) => (c.issued ? [c.id] : [])),
  );
  // On a removed draft, or as a removed line, the goods are free again.
  const drafted = claims.filter((c) => !c.issued);
  const drafts = drafted.length
    ? await draftedElsewhere(
        client,
        target,
        invoiceTypesOf(catalog, ''),
        scope,
        drafted.map((c) => c.id),
        suppliedClaims(
          at.view,
          drafted.map((c) => ({ line_id: c.id, line_revision: c.revision })),
        ),
      )
    : undefined;
  return lineAccounts({
    ...facts,
    slipLines: facts.slipLines.map((slip) => ({
      ...slip,
      ...(slip.slipState === 'taken' && {
        moved: moved[slip.slipLineId] ?? '0',
      }),
    })),
    claims: [
      ...claims
        .filter((c) => drafts?.get(c.id)?.live !== false)
        .map((c): AccountClaim => ({
          billLineId: c.id,
          lineId: c.line,
          slipLineId: c.slip,
          quantity: letGo.has(c.id)
            ? stillBilled(c.quantity, moved[c.slip] ?? '0')
            : c.quantity,
          amountMinor: c.cents,
          issued: c.issued,
          credits: c.credits,
        })),
      ...whole.map((c): AccountClaim => ({
        billLineId: c.id,
        lineId: c.line,
        slipLineId: null,
        quantity: null,
        amountMinor: null,
        issued: null,
        credits: [],
      })),
    ],
  });
}
