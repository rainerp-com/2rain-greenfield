import { withTrustedRequestTransaction } from './request-context.js';
import { DISCUSSION_INBOX_CHANNEL, reconcileNextDiscussionNotice, } from '../../runtime/src/discussion-inbox.js';
import { workerScopes, withWorkflowTransaction, } from './workflow-consumer.js';
export function registerDiscussionInboxWork(pool) {
    return {
        async poll() {
            const failures = [];
            for (const scope of await workerScopes(pool)) {
                try {
                    await reconcileNextDiscussionNotice(discussionInboxPort(pool, scope));
                }
                catch (error) {
                    failures.push(error);
                }
            }
            if (failures.length)
                throw new AggregateError(failures, 'Discussion inbox poll failed');
        },
    };
}
/** The scheduler supplies the environment. A committed claim supplies the
 * company and message. None of the three phases shares a connection lease. */
export function discussionInboxPort(pool, scope) {
    const locators = (m) => {
        if (m.channel !== DISCUSSION_INBOX_CHANNEL ||
            m.tenantId !== scope.tenant_id ||
            m.environmentId !== scope.environment_id)
            throw new Error('Inbox message scope changed');
        return [m.companyId, m.threadId, m.messageId];
    };
    return {
        async claimOne(channel) {
            if (channel !== DISCUSSION_INBOX_CHANNEL)
                throw new Error('Unsupported inbox channel');
            const { rows: [claim], } = await withWorkflowTransaction(pool, scope, (client) => client.query('SELECT * FROM platform.claim_discussion_notice()'));
            return claim
                ? {
                    leaseToken: claim.lease_token,
                    message: {
                        channel,
                        tenantId: scope.tenant_id,
                        environmentId: scope.environment_id,
                        companyId: claim.company_id,
                        threadId: claim.thread_id,
                        messageId: claim.message_id,
                    },
                }
                : null;
        },
        async withLockedMessage(message, work) {
            const ids = locators(message);
            await withWorkflowTransaction(pool, scope, async (client) => {
                await client.query('SELECT platform.lock_discussion_notice($1,$2,$3)', ids);
                await work({
                    message,
                    async currentMessage() {
                        const { rows: [source], } = await client.query('SELECT * FROM platform.discussion_notice_source($1,$2,$3)', ids);
                        if (!source?.author_id)
                            return null;
                        return {
                            authorId: source.author_id,
                            mentionedPrincipalIds: source.mentioned_ids,
                            replyTo: source.parent_id && source.parent_author_id
                                ? {
                                    messageId: source.parent_id,
                                    authorId: source.parent_author_id,
                                }
                                : null,
                        };
                    },
                    async canReadMessage(person, id) {
                        const { rows: [result], } = await client.query('SELECT platform.discussion_notice_readable($1,$2,$3,$4) AS allowed', [message.companyId, message.threadId, id, person]);
                        return result.allowed;
                    },
                    async reconcileRecipients(recipients) {
                        await client.query('SELECT platform.reconcile_discussion_notice($1,$2,$3,$4)', [...ids, JSON.stringify(Object.fromEntries(recipients))]);
                    },
                });
            });
        },
        async acknowledge({ message, leaseToken }) {
            const ids = locators(message);
            await withWorkflowTransaction(pool, scope, (client) => client.query('SELECT platform.acknowledge_discussion_notice($1,$2,$3,$4)', [...ids, leaseToken]));
        },
    };
}
function displayNotice(row, person, companyId) {
    const preview = row.reasons.includes('mention')
        ? row.reasons.includes('reply')
            ? 'You were mentioned in a reply to your message.'
            : 'You were mentioned in a discussion.'
        : 'Someone replied to your message.';
    return {
        id: row.entry_id,
        preview,
        reasons: row.reasons,
        unread: row.unread,
        link: {
            channel: DISCUSSION_INBOX_CHANNEL,
            tenantId: person.tenantId,
            environmentId: person.environmentId,
            companyId,
            threadId: row.thread_id,
            messageId: row.message_id,
        },
    };
}
/** Read and receipt operations always enter with the authenticated person.
 * A link returns its current scoped locator only after checking its reasons. */
export class PostgresPersonalInbox {
    pool;
    constructor(pool) {
        this.pool = pool;
    }
    page(person, companyId, before = null) {
        return withTrustedRequestTransaction(this.pool, person, async (client) => (await client.query('SELECT * FROM platform.personal_inbox_page($1,$2,$3)', [companyId, DISCUSSION_INBOX_CHANNEL, before])).rows.map((row) => displayNotice(row, person, companyId)));
    }
    /** The schedule channel (SCHED-4a): the same person, company and receipts. */
    scheduled(person, companyId, before = null) {
        return withTrustedRequestTransaction(this.pool, person, async (client) => (await client.query('SELECT entry_id,schedule_id,occurrence_key::text AS occurrence_key,subject_kind,subject_id,template,unread FROM platform.schedule_inbox_page($1,$2)', [companyId, before])).rows.map((row) => displayScheduled(row, person, companyId)));
    }
    scheduledEntry(person, companyId, entryId) {
        return withTrustedRequestTransaction(this.pool, person, async (client) => {
            const { rows: [row], } = await client.query('SELECT entry_id,schedule_id,occurrence_key::text AS occurrence_key,subject_kind,subject_id,template,unread FROM platform.schedule_inbox_entry($1,$2)', [companyId, entryId]);
            return row ? displayScheduled(row, person, companyId) : null;
        });
    }
    scheduledUnread(person, companyId) {
        return withTrustedRequestTransaction(this.pool, person, async (client) => {
            const { rows: [count], } = await client.query('SELECT platform.schedule_inbox_unread($1) AS count', [companyId]);
            return count.count >= 100 ? '99+' : String(count.count);
        });
    }
    markScheduled(person, companyId, entryId, action) {
        return withTrustedRequestTransaction(this.pool, person, async (client) => (await client.query('SELECT platform.schedule_inbox_mark($1,$2,$3) AS changed', [companyId, entryId, action])).rows[0].changed);
    }
    entry(person, companyId, entryId) {
        return withTrustedRequestTransaction(this.pool, person, async (client) => {
            const { rows: [row], } = await client.query('SELECT * FROM platform.personal_inbox_entry($1,$2,$3)', [companyId, DISCUSSION_INBOX_CHANNEL, entryId]);
            return row ? displayNotice(row, person, companyId) : null;
        });
    }
    unread(person, companyId) {
        return withTrustedRequestTransaction(this.pool, person, async (client) => {
            const { rows: [count], } = await client.query('SELECT platform.personal_inbox_unread($1,$2) AS count', [companyId, DISCUSSION_INBOX_CHANNEL]);
            return count.count >= 100 ? '99+' : String(count.count);
        });
    }
    mark(person, companyId, entryId, action) {
        return withTrustedRequestTransaction(this.pool, person, async (client) => (await client.query('SELECT platform.personal_inbox_mark($1,$2,$3,$4) AS changed', [companyId, DISCUSSION_INBOX_CHANNEL, entryId, action])).rows[0].changed);
    }
}
export const SCHEDULE_INBOX_CHANNEL = 'schedule/v1';
/** Fixed sentences only. The database admits any `word.Word` code of up to 64
 * letters (no digits, spaces or punctuation); a code this build does not know
 * reads as the generic sentence, never as its own text. */
const SCHEDULE_TEMPLATES = {
    'report.ready': 'Your scheduled report is ready.',
    'draft.waiting': 'A scheduled draft is waiting for you.',
    'notice.due': 'A scheduled reminder needs your attention.',
};
function displayScheduled(row, person, companyId) {
    return {
        id: row.entry_id,
        preview: SCHEDULE_TEMPLATES[row.template] ??
            'A scheduled item is waiting for you.',
        unread: row.unread,
        link: {
            channel: SCHEDULE_INBOX_CHANNEL,
            tenantId: person.tenantId,
            environmentId: person.environmentId,
            companyId,
            scheduleId: row.schedule_id,
            occurrenceKey: row.occurrence_key,
            subject: { kind: row.subject_kind, id: row.subject_id },
        },
    };
}
/** The scheduler's one inbox write, inside the worker's own transaction.
 * 'withheld' means the recipient may not see the subject now; nothing was written.
 * A replay of a stored entry returns 'delivered', whatever the recipient may see
 * now: access is checked when the entry is read. */
export async function deliverScheduledInboxEntry(client, delivery) {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(delivery.occurrenceKey))
        throw new Error('Occurrence key must be a civil date');
    const { rows: [result], } = await client.query('SELECT platform.deliver_schedule_inbox_entry($1,$2,$3::date,$4,$5,$6,$7) AS outcome', [
        delivery.companyId,
        delivery.scheduleId,
        delivery.occurrenceKey,
        delivery.subject.kind,
        delivery.subject.id,
        delivery.template,
        delivery.recipientId,
    ]);
    return result.outcome;
}
