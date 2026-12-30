/** ADR-0090 §§1,4. A committed occurrence locates a message. Its payload
 * carries neither recipients nor message text into COMMS-1. */
export const DISCUSSION_INBOX_CHANNEL = 'staffDiscussion/v1';
/** The inbox also uses this decision before listing, counting, previewing or
 * following a notice. The caller reads the current revision in the same scope
 * and snapshot as canReadMessage. */
export async function discussionNoticeReasons(reader, principalId) {
    if (reader.message.channel !== DISCUSSION_INBOX_CHANNEL)
        return [];
    return reasonsFor(reader, await reader.currentMessage(), principalId);
}
async function reasonsFor(reader, current, principalId) {
    if (!current || principalId === current.authorId)
        return [];
    const mentioned = current.mentionedPrincipalIds.includes(principalId);
    const parent = current.replyTo?.authorId === principalId ? current.replyTo : null;
    if (!(await reader.canReadMessage(principalId, reader.message.messageId)))
        return [];
    const reasons = mentioned ? ['mention'] : [];
    if (parent && (await reader.canReadMessage(principalId, parent.messageId)))
        reasons.push('reply');
    return reasons;
}
export async function reconcileNextDiscussionNotice(port) {
    const claim = await port.claimOne(DISCUSSION_INBOX_CHANNEL);
    if (!claim)
        return;
    if (claim.message.channel !== DISCUSSION_INBOX_CHANNEL)
        throw new Error('Unsupported discussion inbox channel');
    await port.withLockedMessage(claim.message, async (transaction) => {
        const current = await transaction.currentMessage();
        const candidates = new Set(current?.mentionedPrincipalIds);
        if (current?.replyTo)
            candidates.add(current.replyTo.authorId);
        const recipients = new Map();
        for (const principalId of [...candidates].sort()) {
            const reasons = await reasonsFor(transaction, current, principalId);
            if (reasons.length)
                recipients.set(principalId, reasons);
        }
        await transaction.reconcileRecipients(recipients);
    });
    await port.acknowledge(claim);
}
