/**
 * Runs `body`, then always runs `cleanup`. The FIRST error is never lost: if
 * both fail, the body's error is rethrown with the cleanup error attached as
 * an enumerable `cleanupError` and its message appended to the error message (and, when the body error cannot carry a property, both are
 * wrapped in an AggregateError, as request-context.ts does). If only cleanup
 * fails, the cleanup error is thrown.
 */
export async function runThenCleanup(body, cleanup) {
    let result;
    try {
        result = await body();
    }
    catch (primary) {
        try {
            await cleanup();
        }
        catch (cleanupError) {
            if (typeof primary === 'object' && primary !== null) {
                try {
                    Object.defineProperty(primary, 'cleanupError', {
                        value: cleanupError,
                        enumerable: true,
                        configurable: true,
                        writable: true,
                    });
                    const note = `; cleanup also failed: ${cleanupError instanceof Error
                        ? cleanupError.message
                        : String(cleanupError)}`;
                    if (primary instanceof Error) {
                        primary.message += note;
                    }
                }
                catch {
                    throw new AggregateError([primary, cleanupError], 'operation and cleanup both failed');
                }
            }
            else {
                throw new AggregateError([primary, cleanupError], 'operation and cleanup both failed');
            }
        }
        throw primary;
    }
    await cleanup();
    return result;
}
