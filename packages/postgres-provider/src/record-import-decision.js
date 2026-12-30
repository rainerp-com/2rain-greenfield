import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { canonicalize } from '@north-star/canonical-model';
import { RecordImportRefusal, } from '../../runtime/src/record-import.js';
const hash = z.string().regex(/^[a-f0-9]{64}$/u);
const termsSchema = z.strictObject({
    jobId: z.uuid(),
    revision: z.number().int().positive(),
    artifactSha256: hash,
    mappingHash: hash,
    rowCount: z.number().int().min(1).max(200),
    rehearsalResultDigest: hash,
});
export function submittedImportTerms(form) {
    const { importAction, ...values } = form;
    const parsed = termsSchema.safeParse({
        ...values,
        revision: Number(values.revision),
        rowCount: Number(values.rowCount),
    });
    if (importAction !== 'confirm' ||
        !parsed.success ||
        String(parsed.data.revision) !== values.revision ||
        String(parsed.data.rowCount) !== values.rowCount)
        throw new RecordImportRefusal('import.reviewChanged');
    return parsed.data;
}
/** Both a replay and a new commit must reproduce the person's entire review.
 * The caller obtains the second operand from the job under the writer lock. */
export function requireImportReview(review, actual) {
    if (!actual || canonicalize(review) !== canonicalize(actual))
        throw new RecordImportRefusal('import.reviewChanged');
}
export async function attestImportDecision(issuer, mediation, view, invocation, company, rehearsalAttempt, terms) {
    mediation.assertInvocation(view, invocation);
    if (invocation.channel !== 'UI')
        throw new RecordImportRefusal('import.humanDecisionRequired');
    const decision = randomUUID();
    const grant = await issuer.query('SELECT platform.attest_record_import_review($1,$2,$3,$4,$5,$6,$7,$8) AS issued', [
        view.tenantId,
        view.environmentId,
        company,
        view.principalId,
        terms.jobId,
        rehearsalAttempt,
        decision,
        JSON.stringify(terms),
    ]);
    if (!grant.rows[0]?.issued)
        throw new RecordImportRefusal('import.reviewChanged');
    return decision;
}
