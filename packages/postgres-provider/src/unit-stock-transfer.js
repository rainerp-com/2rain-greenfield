import { CustodyBookingRefused, CustodyImageChanged, lastStockedLeg, } from './document-stock-custody.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { INVENTORY_POSTING_CAPABILITY_ID, INVENTORY_POSTING_CAPABILITY_VERSION, PostgresInventoryPostingService, unitTransferCompanionId, } from './inventory-posting-service.js';
export function unitStockKernel(release, custody) {
    return new PostgresInventoryPostingService(release.pool, {
        custody,
        capabilityId: INVENTORY_POSTING_CAPABILITY_ID,
        capabilityVersion: INVENTORY_POSTING_CAPABILITY_VERSION,
        dependencySetRoot: release.storage.documentStock.dependencySetRoot,
        releaseContentHash: release.releaseContentHash,
        releaseId: release.releaseId,
        storageTarget: release.storage,
        storageTargetContentHash: release.storageTargetContentHash,
    }, { currentInstant: release.currentInstant });
}
/** The record type every posting writes one of; null where stock has none. */
export const stockTransactionEntity = (storage) => storage.entities.find((e) => e.entityId.endsWith(':entity.inventory_transaction'))?.entityId ?? null;
/** One unit's way out of, or back into, stock on one leg of its booking. */
export function unitStockSubject(binding, transactionEntity, of) {
    const id = (phase) => unitTransferCompanionId(binding, transactionEntity, of.bookingId, phase, of.leg);
    return { ...of, transactions: { out: id('out'), back: id('back') } };
}
/** The way out this booking's unit took last, up to `revision`: its hand-over
 * (null), an exchange or a return taken back, and whether it came back;
 * undefined when none moved stock. Module role. */
export function unitStockLeg(client, context, binding, transactionEntity, company, bookingId, revision) {
    const id = (phase, leg) => unitTransferCompanionId(binding, transactionEntity, bookingId, phase, leg);
    return lastStockedLeg(client, context, binding, company, [null, ...Array.from({ length: revision }, (_, i) => i + 1)].map((leg) => ({
        leg,
        out: id('out', leg),
        back: id('back', leg),
    })));
}
/** What an approval of this movement covers, as the database compares it. */
export const approvedMovement = (binding, { subject, image }, requestKey) => JSON.stringify({
    custody: {
        bookingId: subject.bookingId,
        phase: subject.phase,
        requestKey,
        ...(subject.leg !== null && { leg: subject.leg }),
        ...(subject.corrects && { corrects: subject.corrects }),
    },
    effectiveAt: subject.effectiveAt,
    lineEntity: binding.header.entityId,
    lines: [image.line],
});
/** The person's one confirmation, attested for the stock operation by the
 * existing issuer login; the kernel spends it and compares every part. */
export async function attestUnitStock(release, binding, move, press) {
    const { subject, image } = move;
    const { context, view } = press;
    await release.approvalPool.query('SELECT platform.inventory_attest_document($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb)', [
        press.grantId,
        context.tenantId,
        context.environmentId,
        context.principalId,
        press.human,
        view.release.releaseId,
        view.pointer.fence,
        binding.operationId,
        subject.company,
        binding.header.entityId,
        subject.unitId,
        image.revision,
        image.digest,
        press.channel,
        approvedMovement(binding, move, press.requestKey),
    ]);
}
/** What the kernel is asked, under that approval. */
export const unitTransferRequest = ({ subject, image }, press) => ({
    ...press.view.pointer,
    authorization: press.authorization,
    booking: press.booking,
    channel: press.channel,
    grantId: press.grantId,
    humanId: press.human,
    idempotencyKey: press.idempotencyKey ?? press.requestKey,
    image,
    releaseId: press.view.release.releaseId,
    subject,
    ...(press.trial ? { trial: press.trial } : {}),
});
/** A stock refusal in the booking's own codes, which have sentences for people;
 * null for a fault that is none. */
export function unitStockRefusal(error, 
/** A time the person stated; without one these are not the time's fault. */
stated) {
    if (error instanceof CustodyBookingRefused)
        return error.reason;
    if (error instanceof CustodyImageChanged ||
        (error instanceof InventoryPostingError &&
            (error.code === 'INVENTORY_POSTING_LOCK_TIMEOUT' ||
                error.details.sqlstate === '40P01' ||
                // booking.endpointChanged: the unit's booking moved under us.
                error.details.sqlstate === '40001')))
        return 'booking.tryAgain';
    // BOOKING-TIMES-1: stock refuses the time itself. The booking engine has
    // the same words for a time that is still to come.
    if (!(error instanceof InventoryPostingError))
        return null;
    if (error.code === 'INVENTORY_PERIOD_CLOSED')
        return 'booking.stockPeriodClosed';
    if (!stated)
        return null;
    if (error.code === 'INVENTORY_FORWARD_DATE_REFUSED')
        return 'booking.effectiveTimeOutsideBound';
    if (error.code === 'INVENTORY_STOCK_NEGATIVE')
        return 'booking.stockShortThen';
    return error.details.reason === 'beforeBooks'
        ? 'booking.beforeBooksStart'
        : null;
}
