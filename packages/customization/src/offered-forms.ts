import {
  formedSources,
  type ProvidedSource,
} from '../../canonical-model/src/engine-sources.js';
import { isLiveForm } from '../../canonical-model/src/source-forms.js';
import type { CustomizationTargets } from './targets.js';

/** Whether pages of this server show the rows of a source by their form. */
export type ServesForm = (
  source: Pick<ProvidedSource, 'sourceId' | 'provider' | 'form'>,
) => boolean;

/**
 * CHAT-BLOCK-1: a talk, what runs and tasks to tick off are offered only where
 * a door serves them: nobody is asked to approve a part that no page would
 * show. What stands on a page already stays in its form, to be moved or taken
 * off. What a stored change means does not go by this: a design is read the
 * same on every server.
 */
export function offeredForms(
  targets: CustomizationTargets,
  definition: unknown,
  serves: ServesForm = () => false,
): CustomizationTargets {
  const unserved = new Map(
    [...formedSources(definition).values()]
      // A tree is answered with the page itself; no door is asked.
      .filter((source) => isLiveForm(source.form.kind) && !serves(source))
      .map((source) => [source.sourceId, source.form.kind]),
  );
  if (!unserved.size) return targets;
  const { layouts, firstPageOffers } = targets;
  return {
    ...targets,
    ...(layouts && {
      layouts: layouts.map((layout) => {
        const { known, body } = layout;
        if (!known) return layout;
        const stands = new Set(
          (body.parts ?? []).flatMap(({ entries }) =>
            entries.map(({ source }) => source),
          ),
        );
        return {
          ...layout,
          known: {
            ...known,
            sources: known.sources.flatMap((source) => {
              if (!unserved.has(source.sourceId) || stands.has(source.sourceId))
                return [source];
              if (source.formOnly) return [];
              const plain = { ...source };
              delete (plain as { form?: unknown }).form;
              return [plain];
            }),
          },
        };
      }),
    }),
    ...(firstPageOffers && {
      firstPageOffers: firstPageOffers.map((offer) => ({
        ...offer,
        parts: offer.parts.filter(
          ({ value }) =>
            offer.now.includes(value) ||
            ![...unserved].some(
              ([source, form]) => value === `known ${source} as ${form}`,
            ),
        ),
      })),
    }),
  };
}
