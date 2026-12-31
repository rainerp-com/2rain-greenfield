import type { customizationTargets } from '../../packages/customization/src/index.js';

/** A ready list drafts its button with IDs of its own on every rendering, or two
 * presses met. Those alone are left out of what is compared. */
export const withoutFreshIds = (
  targets: ReturnType<typeof customizationTargets>,
) => ({
  ...targets,
  lists: targets.lists.map((list) =>
    list.ofSource?.ready
      ? {
          ...list,
          ofSource: {
            ...list.ofSource,
            ready: JSON.parse(
              JSON.stringify(list.ofSource.ready, (key, value: unknown) =>
                ['actionId', 'revisionId'].includes(key) ? 'fresh' : value,
              ),
            ) as unknown,
          },
        }
      : list,
  ),
});
