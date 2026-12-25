/**
 * SALES-TAX-T5: the proofs a company holds that one customer is not charged a
 * tax, as they bear on one bill (`tax_item_proofs`, 0322). The database reads
 * the customer from the stored bill; this file only asks and says it in words.
 */
import type { Pool, PoolClient } from 'pg';

import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestRead } from './request-context.js';
import { taxedByCode } from './document-tax-print.js';

export interface ProofOnBill {
  readonly componentId: string;
  readonly taxName: string;
  /** The number or paper, as the company wrote it. */
  readonly proof: string;
  readonly effectiveFrom: string;
  /** The first day that no longer counts; null while it has no last day. */
  readonly effectiveTo: string | null;
  /** False: it had ended by the tax date, so the tax is charged. */
  readonly counts: boolean;
  /** The tax codes on the bill's lines that hold this tax. */
  readonly codes: readonly string[];
}
export interface BillProofs {
  readonly proofs: readonly ProofOnBill[];
  /** Those that count, as the assessment takes them. */
  readonly exemptions: readonly object[];
}

export async function billProofs(
  client: PoolClient,
  bill: {
    readonly releaseId: string;
    readonly operationId: string;
    readonly recordId: string;
    readonly company: string;
    /** The day the bill is taxed on. */
    readonly day: string | null;
    readonly codes: readonly string[];
  },
): Promise<BillProofs> {
  const { rows } = await client.query<{ answer: BillProofs }>(
    'SELECT platform.open_item_tax_proofs($1,$2,$3,$4,$5,$6) AS answer',
    [
      bill.releaseId,
      bill.operationId,
      bill.recordId,
      bill.company,
      bill.day,
      [...new Set(bill.codes)],
    ],
  );
  return rows[0]!.answer;
}

/** The day before: the last one that counted. */
const lastDay = (until: string) => {
  const at = new Date(`${until}T00:00:00.000Z`);
  at.setUTCDate(at.getUTCDate() - 1);
  return at.toISOString().slice(0, 10);
};

/**
 * A credit that names no invoice keeps the tax its lines say: whether the
 * invoice was issued with the proof is for the person to answer. A proof that
 * has ended is told as well: the invoice may be of its days.
 */
const creditWords = (proofs: readonly ProofOnBill[]): string =>
  proofs.length === 0
    ? ''
    : [
        ...proofs.map(
          ({ taxName, proof, effectiveFrom, effectiveTo }) =>
            `This customer has a proof for ${taxName} from ${effectiveFrom}${effectiveTo === null ? '' : ` until ${lastDay(effectiveTo)}`}: “${proof}”.`,
        ),
        `This credit names no invoice, so it gives back the taxes of the codes on its lines. If the invoice was issued without ${proofs.map((one) => one.taxName).join(' or ')}, type a code without it.`,
      ].join(' ');

/**
 * What a person reads of them before a bill is issued; '' for none. Beside a
 * proof that counts stand the codes of the lines, so that nobody types one
 * without tax as well.
 */
export const proofWords = (
  proofs: readonly ProofOnBill[],
  credit = false,
): string => {
  if (credit) return creditWords(proofs);
  const said = proofs.map(({ taxName, proof, effectiveTo, counts }) =>
    counts || effectiveTo === null
      ? `${taxName} is not charged: “${proof}”.`
      : `${taxName} is charged: the proof “${proof}” ended on ${lastDay(effectiveTo)}.`,
  );
  const codes = [
    ...new Set(proofs.flatMap((one) => (one.counts ? one.codes : []))),
  ].sort();
  if (codes.length)
    said.push(
      `The lines keep their tax code ${codes.join(' and ')}: a proof takes its tax away by itself.`,
    );
  return said.join(' ');
};

/**
 * The proofs that count for the customer of a draft, for its own page. It
 * rides on the right to read that bill (0322); any other record asks nothing.
 */
export function draftProofsRead(pool: Pool) {
  return async (
    view: RequestRuntimeView,
    record: { readonly entityId: string; readonly recordId: string },
    readId: string,
  ): Promise<readonly ProofOnBill[]> => {
    if (!taxedByCode(view, record.entityId)) return [];
    const proofs = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ proofs: readonly ProofOnBill[] | null }>(
            'SELECT platform.document_tax_proofs($1,$2,$3) AS proofs',
            [view.release.releaseId, readId, record.recordId],
          )
        ).rows[0]?.proofs ?? [],
    );
    return proofs.filter((one) => one.counts);
  };
}
