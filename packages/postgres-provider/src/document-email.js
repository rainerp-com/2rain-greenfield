import { DocumentEmailArguments, DocumentPaperEmailArguments, EMAIL_OUTCOMES, emailSaidDigest, } from '../../canonical-model/src/document-email.js';
import { DOCUMENT_EMAIL_CAPABILITY } from '../../canonical-model/src/document-send.js';
import { mayReadAddress, mayReadAddressee, } from '../../runtime/src/document-send-operations.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { documentPressFactory } from './document-send.js';
import { withTrustedRequestRead } from './request-context.js';
import { workerScopes, withWorkflowTransaction } from './workflow-consumer.js';
const refuse = (reason) => {
    throw Object.assign(new Error(reason), {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
    });
};
export const DOCUMENT_EMAIL_FACTORY = documentPressFactory({
    capabilityId: DOCUMENT_EMAIL_CAPABILITY,
    entityOf: (definition) => definition.documentEmail?.entityId,
    locate: {
        applies: (definition) => !!definition.documentEmail?.statementSurfaceId,
        async read(client, recordId) {
            const { rows } = await client.query('SELECT company::text, customer::text FROM platform.document_email_statement($1)', [recordId]);
            return (rows[0] && { company: rows[0].company, readBackId: rows[0].customer });
        },
    },
    accepts: (definition, said) => (definition.emailByRole
        ? DocumentPaperEmailArguments
        : DocumentEmailArguments).safeParse(said).success,
    confirmed: (input) => {
        const { to, subject, words, ...rest } = input.arguments;
        return {
            ...input,
            arguments: {
                ...rest,
                saidDigest: emailSaidDigest({ to, subject, words }),
            },
        };
    },
    async admit(context, view, definition, company) {
        if (!(await mayReadAddressee(view, context.queryGateway, definition.documentEmail, [company])))
            refuse('openItem.emailCustomerNotShown');
    },
    async write(client, grant, recordId, input) {
        const { to, subject, words } = input.arguments;
        const { rows } = await client.query('SELECT platform.document_email_apply($1,$2,$3) AS result', [
            grant,
            recordId,
            { to, subject, words },
        ]);
        const { messageId, emailNo, revision, versionId } = rows[0].result;
        return {
            revision,
            metadata: { emailNo: String(emailNo) },
            // Which email and which file; to whom and the words are in the outbox.
            facts: { emailId: messageId, fileVersion: versionId },
        };
    },
});
const isOutcome = (value) => Object.hasOwn(EMAIL_OUTCOMES, value);
/** The emails of these documents, newest first; the caller read each one. */
export function documentEmailReader(pool, queries) {
    return async (view, email, companies, recordIds) => {
        const found = new Map();
        if (!recordIds.length)
            return found;
        const shown = await mayReadAddressee(view, queries, email, companies);
        const address = shown && (await mayReadAddress(view, queries, email, companies));
        return withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => {
            const { rows } = await client.query('SELECT * FROM platform.document_emails_of($1,$2::uuid[],$3::uuid[])', [email.entityId, companies, recordIds]);
            for (const row of rows) {
                if (!isOutcome(row.outcome))
                    throw new Error('an email has an unknown outcome');
                const emails = found.get(row.record_id) ?? [];
                found.set(row.record_id, emails);
                emails.push({
                    messageId: row.message_id,
                    outcome: row.outcome,
                    reason: row.reason,
                    approvedOn: row.approved_on,
                    approvedBy: row.approved_by,
                    reminder: row.reminder,
                    fileName: row.file_name,
                    said: shown
                        ? {
                            to: address ? row.to_address : null,
                            subject: row.subject,
                            words: row.words,
                        }
                        : null,
                });
            }
            return found;
        });
    };
}
/**
 * What kind of error it was, never its text: a mail service's message quotes
 * the address or the words it refused.
 */
const errorKind = (error) => {
    const said = (value) => typeof value === 'string' && /^\w{1,64}$/u.test(value) ? value : 'unknown';
    const { name, code } = (error ?? {});
    return `name=${said(name)} code=${said(code)}`;
};
/** How long a sender may take; its message is unknown after twice that. */
const SENDER_LIMIT_SECONDS = 60;
/** At most this many messages per environment in one pass. */
const EMAILS_PER_PASS = 20;
export function registerDocumentEmailWork(sender, report = (line) => process.stderr.write(line), answerSeconds = 2 * SENDER_LIMIT_SECONDS) {
    return (pool) => ({
        async poll() {
            const failures = [];
            for (const scope of await workerScopes(pool)) {
                try {
                    for (let count = 0; count < EMAILS_PER_PASS; count++) {
                        const next = await withWorkflowTransaction(pool, scope, async (client) => (await client.query('SELECT platform.document_email_next($1,$2) AS next', [sender.id, answerSeconds])).rows[0].next);
                        if (!next)
                            break;
                        // The ID and a fixed code: never an address, a subject or a word.
                        if (next.state !== 'handing') {
                            report(`DOCUMENT_EMAIL_${next.state.toUpperCase()} email=${next.messageId} reason=${next.reason}\n`);
                            continue;
                        }
                        const email = {
                            messageId: next.messageId,
                            to: next.to,
                            subject: next.subject,
                            words: next.words,
                            file: {
                                name: next.fileName,
                                contentType: next.contentType,
                                digest: next.digest,
                                bytes: Buffer.from(next.bytes, 'base64'),
                            },
                        };
                        let answer;
                        try {
                            answer = await sender.send(email, AbortSignal.timeout(SENDER_LIMIT_SECONDS * 1000));
                        }
                        catch (error) {
                            // It may have gone: said as unknown when its time is over.
                            report(`DOCUMENT_EMAIL_NO_ANSWER email=${next.messageId} ${errorKind(error)}\n`);
                            continue;
                        }
                        // An answer that cannot be written leaves this one unknown; the
                        // others go on.
                        await withWorkflowTransaction(pool, scope, (client) => client.query('SELECT platform.document_email_answer($1,$2,$3,$4,$5)', [
                            next.messageId,
                            next.ticket,
                            answer.outcome,
                            answer.outcome === 'sent' ? null : answer.reason,
                            answer.reference ?? null,
                        ])).catch((error) => failures.push(error));
                    }
                }
                catch (error) {
                    failures.push(error);
                }
            }
            if (failures.length)
                throw new AggregateError(failures, 'Document email poll failed');
        },
    });
}
