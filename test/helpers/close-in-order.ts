/**
 * OWNER-JOURNEYS-4 (OWNER-JOURNEYS-2 review M4; OWNER-JOURNEYS-4 ruling 6).
 * Run every close step of a fixture in order. A step that fails, whether it
 * throws at once or its promise rejects, is collected and never thrown, so
 * a failing close cannot replace the error of the journey it follows, and
 * cannot leave the remaining steps unrun.
 */
export async function closeInOrder(
  steps: readonly (() => unknown)[],
): Promise<unknown[]> {
  const failures: unknown[] = [];
  for (const step of steps)
    await Promise.resolve()
      .then(step)
      .catch((error: unknown) => {
        failures.push(error);
      });
  return failures;
}
