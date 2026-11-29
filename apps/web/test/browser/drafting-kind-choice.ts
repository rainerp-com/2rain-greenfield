/**
 * Scripted drafters answer the first drafting stage (DRAFT-BUDGET-1) for the
 * drafts they are about to return: they choose exactly the kinds those drafts
 * use (the union over the scripted turns, so a scripted repair may change
 * kind), and each scripted test still exercises the drafts it scripts. Drafts
 * that use no catalog kind (text, unsupported, an unknown kind) choose
 * addField, so the second stage still runs and refuses them itself.
 */
// Lives beside the browser specs so Playwright's loader resolves its imports;
// test/helpers/drafting-kind-choice.ts re-exports it for node tests.
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
} from '../../../../packages/customization/src/ai-draft.js';
import {
  DRAFTER_CATALOG_KINDS,
  drafterKindsOf,
} from '../../../../packages/customization/src/ai-draft-kinds.js';
import {
  scriptedModel,
  type ModelAdapter,
} from '../../../../packages/operations-agent/src/index.js';

export function choosesKinds(request: {
  readonly tools: readonly { readonly name: string }[];
}): boolean {
  return request.tools.some(
    (tool) => String(tool.name) === CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  );
}

export function kindsFor(upcoming: readonly unknown[]): string[] {
  const kinds = [
    ...new Set(
      upcoming
        .flatMap((input) => drafterKindsOf(input))
        .filter((kind) =>
          (DRAFTER_CATALOG_KINDS as readonly string[]).includes(kind),
        ),
    ),
  ];
  return kinds.length ? kinds : ['addField'];
}

export function kindChoice(upcoming: readonly unknown[]) {
  return {
    text: '',
    toolCalls: [
      {
        id: 'choose-kinds',
        input: { kinds: kindsFor(upcoming) },
        name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      },
    ],
  };
}

type Steps = Parameters<typeof scriptedModel>[0];

/** `scriptedModel` for a drafter: the first stage is answered from the steps. */
export function scriptedDrafter(steps: Steps): ModelAdapter {
  const inner = scriptedModel(steps);
  let index = 0;
  return {
    modelId: inner.modelId,
    next(request) {
      if (!choosesKinds(request)) {
        index += 1;
        return inner.next(request);
      }
      const upcoming = steps.slice(index).flatMap((step) => {
        try {
          return (step(request.conversation).toolCalls ?? [])
            .filter((call) => String(call.name) === DRAFT_CUSTOMIZATION_TOOL)
            .map((call) => call.input);
        } catch {
          return [];
        }
      });
      return Promise.resolve({
        ...kindChoice(upcoming),
        toolCalls: kindChoice(upcoming).toolCalls as never,
        stop: 'tools' as const,
        usage: {
          inputTokens: 0,
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        },
      });
    },
  };
}
