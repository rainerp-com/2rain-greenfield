/**
 * SEND-MAIL-1: "Send by email" on the page of a document. One press makes the
 * PDF as the document stands and shows the email; the next page shows it
 * exactly as it will go, and only the yes there puts it in the outbox.
 */
import { DocumentEmailArguments, } from '../../../packages/canonical-model/src/document-email.js';
const WHOLE = /^\d{1,7}$/u;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
/** A posted form, or null: it is not one of ours. */
export function readEmailForm(submission) {
    const { emailAction: action, expectedRevision = '' } = submission;
    if (!/^[1-9]\d{0,14}$/u.test(expectedRevision))
        return null;
    const revision = Number(expectedRevision);
    const only = (...names) => Object.keys(submission).every((key) => ['emailAction', 'expectedRevision', 'statement', ...names].includes(key));
    if (action === 'prepare')
        return only() ? { action, expectedRevision: revision } : null;
    const owed = submission.owed || null;
    const fields = [
        'to',
        'subject',
        'words',
        'versionId',
        'digest',
        'earlier',
        'earlierGone',
        'standingSend',
        'owed',
    ];
    const { to, subject, versionId, digest } = submission;
    const { earlier, earlierGone, standingSend } = submission;
    // A browser sends the line breaks of a text box as CRLF.
    const words = submission.words?.replaceAll('\r\n', '\n');
    if (to === undefined ||
        subject === undefined ||
        words === undefined ||
        !WHOLE.test(earlier ?? '') ||
        !WHOLE.test(earlierGone ?? '') ||
        !WHOLE.test(standingSend ?? ''))
        return null;
    if (action === 'confirm') {
        if (!only(...fields, 'toFieldId', 'sender', 'confirmationGrant'))
            return null;
        const said = DocumentEmailArguments.safeParse({
            to: to || null,
            toFieldId: submission.toFieldId || null,
            subject,
            words,
            versionId,
            digest,
            earlier: Number(earlier),
            earlierGone: Number(earlierGone),
            standingSend: Number(standingSend),
            reminder: null,
            owed,
            sender: submission.sender,
        });
        return said.success
            ? {
                action,
                expectedRevision: revision,
                arguments: said.data,
                grant: submission.confirmationGrant ?? '',
            }
            : null;
    }
    const { linkId } = submission;
    if ((action !== 'review' && action !== 'edit') ||
        !only(...fields, 'linkId') ||
        !UUID.test(linkId ?? '') ||
        !UUID.test(versionId ?? '') ||
        !/^[0-9a-f]{64}$/u.test(digest ?? ''))
        return null;
    return {
        action,
        draft: {
            expectedRevision: revision,
            to: to.trim(),
            subject: subject.trim(),
            words,
            linkId: linkId,
            versionId: versionId,
            digest: digest,
            earlier: Number(earlier),
            earlierGone: Number(earlierGone),
            standingSend: Number(standingSend),
            owed,
        },
    };
}
export const draftValues = (draft) => ({
    expectedRevision: draft.expectedRevision,
    linkId: draft.linkId,
    versionId: draft.versionId,
    digest: draft.digest,
    earlier: draft.earlier,
    earlierGone: draft.earlierGone,
    standingSend: draft.standingSend,
    ...(draft.owed !== null && { owed: draft.owed }),
});
