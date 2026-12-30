import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestRead } from './request-context.js';
import { taxedByCode } from './document-tax-print.js';
export async function billProofs(client, bill) {
    const { rows } = await client.query('SELECT platform.open_item_tax_proofs($1,$2,$3,$4,$5,$6) AS answer', [
        bill.releaseId,
        bill.operationId,
        bill.recordId,
        bill.company,
        bill.day,
        [...new Set(bill.codes)],
    ]);
    return rows[0].answer;
}
/** The day before: the last one that counted. */
const lastDay = (until) => {
    const at = new Date(`${until}T00:00:00.000Z`);
    at.setUTCDate(at.getUTCDate() - 1);
    return at.toISOString().slice(0, 10);
};
/**
 * A credit that names no invoice keeps the tax its lines say: whether the
 * invoice was issued with the proof is for the person to answer. A proof that
 * has ended is told as well: the invoice may be of its days.
 */
const creditWords = (proofs) => proofs.length === 0
    ? ''
    : [
        ...proofs.map(({ taxName, proof, effectiveFrom, effectiveTo }) => `This customer has a proof for ${taxName} from ${effectiveFrom}${effectiveTo === null ? '' : ` until ${lastDay(effectiveTo)}`}: “${proof}”.`),
        `This credit names no invoice, so it gives back the taxes of the codes on its lines. If the invoice was issued without ${proofs.map((one) => one.taxName).join(' or ')}, type a code without it.`,
    ].join(' ');
/**
 * What a person reads of them before a bill is issued; '' for none. Beside a
 * proof that counts stand the codes of the lines, so that nobody types one
 * without tax as well.
 */
export const proofWords = (proofs, credit = false) => {
    if (credit)
        return creditWords(proofs);
    const said = proofs.map(({ taxName, proof, effectiveTo, counts }) => counts || effectiveTo === null
        ? `${taxName} is not charged: “${proof}”.`
        : `${taxName} is charged: the proof “${proof}” ended on ${lastDay(effectiveTo)}.`);
    const codes = [
        ...new Set(proofs.flatMap((one) => (one.counts ? one.codes : []))),
    ].sort();
    if (codes.length)
        said.push(`The lines keep their tax code ${codes.join(' and ')}: a proof takes its tax away by itself.`);
    return said.join(' ');
};
/**
 * The proofs that count for the customer of a draft, for its own page. It
 * rides on the right to read that bill (0322); any other record asks nothing.
 */
export function draftProofsRead(pool) {
    return async (view, record, readId) => {
        if (!taxedByCode(view, record.entityId))
            return [];
        const proofs = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.document_tax_proofs($1,$2,$3) AS proofs', [view.release.releaseId, readId, record.recordId])).rows[0]?.proofs ?? []);
        return proofs.filter((one) => one.counts);
    };
}
