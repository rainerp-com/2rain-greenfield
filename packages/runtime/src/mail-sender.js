/**
 * SEND-MAIL-1: what hands an approved email over. There is one, a stand-in:
 * no mail service is set up, so nothing leaves the building. It opens no
 * connection and needs no key.
 *
 * What another one needs is written in docs/execution/packets/SEND-MAIL-1.md.
 * It has its own `id`: a message approved while this one was in place is never
 * handed to it.
 */
import { createHash } from 'node:crypto';
/** Keeps what would have gone (the outbox has it) and says it did not go. */
export const NO_MAIL_SERVICE = Object.freeze({
    id: 'noMailService',
    nothingLeaves: 'Nothing will leave: no mail service is set up. The email is kept here as it would have gone.',
    send(email) {
        if (createHash('sha256').update(email.file.bytes).digest('hex') !==
            email.file.digest)
            return Promise.reject(new Error('the file is not the one approved'));
        return Promise.resolve({
            outcome: 'notSent',
            reason: 'noMailService',
            reference: createHash('sha256')
                .update(JSON.stringify([
                email.to,
                email.subject,
                email.words,
                email.file.name,
                email.file.digest,
            ]))
                .digest('hex'),
        });
    },
});
