/**
 * STORAGE-DEADLOCK-1: a set-up helper that starts a web server returns the
 * `close()` that stops it. When the set-up fails before that return, nobody
 * holds the `close()`, and the listening server keeps the test process alive
 * until the runner's limit: a hang instead of a red. This closes what was
 * started and lets the set-up's own error through.
 */
export async function closingOnFailure<T>(
  close: () => Promise<unknown>,
  build: () => Promise<T>,
): Promise<T> {
  try {
    return await build();
  } catch (error) {
    await close().catch((closing: unknown) => {
      console.error('closing after a failed set-up also failed:', closing);
    });
    throw error;
  }
}
