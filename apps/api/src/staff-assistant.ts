import {
  anthropicModel,
  DEFAULT_ANTHROPIC_MODEL,
  loadModelKey,
  type ModelAdapter,
} from '@north-star/operations-agent';
import type { staffFieldPreview } from '../../../packages/postgres-provider/src/staff-field-preview.js';
import { oneAtATime, STAFF_DRAFT_QUEUE_LIMIT } from './staff-drafting.js';

type AssistantModel = NonNullable<Parameters<typeof staffFieldPreview>[3]>;

/**
 * AI-NEW-RECORD-1: the model behind "Describe a new record with lines" on the
 * signed-in Builder. The deployment switches it on (`STAFF_ERP_ASSISTANT=on`)
 * and holds the key; without the setting nothing is sent to a provider. A
 * missing key stops the process at start, naming the variable only. One model
 * call runs at a time, as one draft compiles at a time, and the page says the
 * assistant is unavailable when the short queue is full.
 */
export async function staffAssistantModel(
  environment: Readonly<Record<string, string | undefined>> = process.env,
): Promise<AssistantModel> {
  return assistantModelFrom(
    anthropicModel({
      effort: 'medium',
      key: await loadModelKey('anthropic', environment),
      maxTokens: 8_000,
      modelId:
        environment.NORTH_STAR_CUSTOMIZE_MODEL ?? DEFAULT_ANTHROPIC_MODEL,
      timeoutMs: 60_000,
    }),
  );
}

/** Any adapter, one call at a time. */
export function assistantModelFrom(adapter: ModelAdapter): AssistantModel {
  const queue = oneAtATime(STAFF_DRAFT_QUEUE_LIMIT);
  return () =>
    Promise.resolve({
      modelId: adapter.modelId,
      next: (request) =>
        queue(
          () =>
            adapter.next(
              request as unknown as Parameters<ModelAdapter['next']>[0],
            ),
          () => {
            throw new Error('the assistant is busy');
          },
        ),
    });
}
