/** Exact: what a slip that takes stock no order reserved can still take. */
export const freeToTake = (onHand, booked, reserved) => {
    const free = onHand - booked - reserved;
    return free > 0n ? free : 0n;
};
