/**
 * TICK-ACT-1: a button over the ticked rows of a list, made as the Customize form
 * and the assistant make it (`popupCommand`), on any design.
 */
import { rows } from '../../packages/canonical-model/src/record-fact.js';
import { popupCommand } from '../../packages/customization/src/popup-revision.js';
import {
  tickedButtonOffers,
  tickedOptionId,
  type TickedButtonCommand,
} from '../../packages/customization/src/ticked-button.js';

type Json = Record<string, unknown>;
type Ticked = NonNullable<TickedButtonCommand['ticked']>;

export function tickedButton(
  authored: Json,
  {
    list,
    label,
    ...ticked
  }: Ticked & { readonly list: string; readonly label: string },
  /** The words of the button it changes, or takes off. */
  prior?: string,
  retire = false,
): Json {
  const was = rows(
    rows(authored, 'surfaces').find((one) => one.surfaceId === list),
    'popupActions',
  ).find((one) => (one.label as Json).text === prior);
  return popupCommand(
    [],
    {
      option: tickedOptionId({ surface: list }),
      label,
      inputs: [],
      ticked,
      ...(was && {
        actionId: was.actionId,
        predecessor: was.revisionId,
        retire,
      }),
    },
    tickedButtonOffers(authored),
  ) as unknown as Json;
}
