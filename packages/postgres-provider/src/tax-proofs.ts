/**
 * SALES-TAX-T5: the proofs a company holds that one customer is not charged a
 * tax, as they bear on one bill (`tax_item_proofs`, 0304). The database reads
 * the customer from the stored bill; this file only asks and says it in words.
 */
import type { PoolClient } from 'pg';

export interface ProofOnBill {
  readonly componentId: string;
  readonly taxName: string;
  /** The number or paper, as the company wrote it. */
  readonly proof: string;
  /** The first day that no longer counts; null while it has no last day. */
  readonly effectiveTo: string | null;
  /** False: it had ended by the tax date, so the tax is charged. */
  readonly counts: boolean;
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

/** What a person reads of them before a bill is issued; '' for none. */
export const proofWords = (proofs: readonly ProofOnBill[]): string =>
  proofs
    .map(({ taxName, proof, effectiveTo, counts }) =>
      counts || effectiveTo === null
        ? `${taxName} is not charged: “${proof}”.`
        : `${taxName} is charged: the proof “${proof}” ended on ${lastDay(effectiveTo)}.`,
    )
    .join(' ');
