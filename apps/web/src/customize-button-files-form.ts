/** OUTSIDE-1-A6: which files a button that is there takes along. */
import type { FileButton } from '../../../packages/customization/src/button-files-draft.js';
import { placeKey } from '../../../packages/customization/src/button-files-draft.js';
import { escapeHtml } from './html.js';

type Value = (key: string) => string;

export const buttonFilesForms = (buttons: readonly FileButton[]): string =>
  buttons
    .map(
      (one) =>
        `<form method="post"><fieldset class="panel"><legend>Files that go along: ${escapeHtml(one.description)}</legend><p>Each file that goes becomes a file of the new record too. No copy is made: taken off one of the two, it stays on the other.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><input type="hidden" name="filesButton" value="${escapeHtml(one.button)}">${one.places
          .map((place) =>
            // One choice for each record type they can go to.
            [...new Set(place.into.map(({ on }) => on))]
              .map(
                (on) =>
                  `<label>${escapeHtml(place.label)} <select name="${escapeHtml(`files ${placeKey(place)} ${on}`)}"><option value="">do not go along</option>${place.into
                    .filter((into) => into.on === on)
                    .map(
                      (into) =>
                        `<option value="${escapeHtml(placeKey(into))}"${place.now?.includes(placeKey(into)) ? ' selected' : ''}>go into ${escapeHtml(into.label)}</option>`,
                    )
                    .join('')}</select></label>`,
              )
              .join(''),
          )
          .join(
            '',
          )}<label>When a file cannot go, because the person may not open or add it or it is not checked yet (one that was taken off or did not pass the check never stops the press) <select name="filesLeft"><option value="stop"${one.whenLeft === 'stop' ? ' selected' : ''}>make nothing and say how many</option><option value="goOn"${one.whenLeft === 'goOn' ? ' selected' : ''}>make the record without it and say how many</option></select></label><button type="submit">Preview change</button></fieldset></form>`,
    )
    .join('');

export function submittedButtonFiles(
  value: Value,
  buttons: readonly FileButton[],
) {
  const button = value('filesButton');
  const place = (one: {
    readonly field: string;
    readonly kind?: string | undefined;
  }) => ({
    field: one.field,
    ...(one.kind && { kind: one.kind }),
  });
  return {
    button,
    files: (buttons.find((one) => one.button === button)?.places ?? []).flatMap(
      (from) =>
        from.into.flatMap((to) =>
          value(`files ${placeKey(from)} ${to.on}`) === placeKey(to)
            ? [{ from: place(from), to: place(to) }]
            : [],
        ),
    ),
    whenLeft:
      value('filesLeft') === 'goOn' ? ('goOn' as const) : ('stop' as const),
  };
}
