import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  normalizeApplicationPackage,
  type LayoutDefinition,
} from '@north-star/canonical-model';
import { bindCondition } from '../../canonical-model/src/condition.js';
import { ConditionSchema } from '../../canonical-model/src/schemas.js';
import type { SingleCustomizationPatch } from './patch.js';
import {
  tickedButtonMember,
  tickedOptionId,
  TickedRowsCommand,
  type TickedButtonOffer,
} from './ticked-button.js';
import {
  boundPopupOption,
  popupOptions,
  PopupRevisionSchema,
  checkEngineButton,
  resolvePopup,
  type PopupOption,
} from '../../canonical-model/src/popup-actions.js';

export const popupOptionId = (o: PopupOption) =>
  [
    o.surface,
    o.target.kind === 'update'
      ? o.target.operationId
      : o.target.kind === 'engineAction'
        ? o.target.action
        : o.target.taskId,
  ].join('/');
const entry = z.strictObject({
  binding: z.string(),
  source: z.literal('entry'),
  /** BUTTON-ACTS-1: the company's own words for what is asked. */
  label: z.string().optional(),
  /** A fixed value, or one of the record, that the person still may change. */
  asked: z.boolean().optional(),
});
/** BOOKS-EASE-1: a question for a text, picked from a list instead: the list and
 * the column that is the answer, and one that stands beside it, each by its ID or
 * by its name. */
const pick = z.strictObject({
  list: z.string(),
  column: z.string(),
  beside: z.string().optional(),
});
const selection = z.discriminatedUnion('source', [
  entry.extend({ pick: pick.optional() }),
  entry.extend({ source: z.literal('constant'), value: z.string() }),
  entry.extend({ source: z.literal('record'), fieldId: z.string() }),
]);
export const PopupCommandSchema = z.strictObject({
  option: z.string(),
  label: z.string(),
  /** The heading of the page, and the words of the yes; else the label. */
  title: z.string().optional(),
  yes: z.string().optional(),
  /** RECORD-PARTS-1: the ID of the part of the page it stands in. */
  part: z.string().optional(),
  /** SCAN-1: it stands on every page, where the option says that it can. */
  everyPage: z.boolean().optional(),
  /** SCAN-1: a scan starts it too: on its own page, where what was scanned
   * answers the input named in fills; or when a record of this type is scanned on
   * any page (anyPage) or by a tag or QR code that a phone opens (link), and with
   * when only a record that meets the condition. */
  scan: z
    .discriminatedUnion('on', [
      z.strictObject({ on: z.literal('page'), fills: z.string() }),
      z.strictObject({
        on: z.literal('record'),
        at: z
          .array(z.enum(['anyPage', 'link']))
          .min(1)
          .max(2),
        when: ConditionSchema.optional(),
      }),
    ])
    .optional(),
  inputs: z.array(selection).max(24),
  actionId: z.string().optional(),
  predecessor: z.string().optional(),
  retire: z.boolean().optional(),
  contract: z.string().optional(),
  /** TICK-ACT-1: of a button over the ticked rows of a list. */
  ticked: TickedRowsCommand.optional(),
});
type Named = { readonly id: string; readonly label: string };
/** One of them by its ID, else by the name that only one has. */
const oneOf = <T extends Named>(
  all: readonly T[],
  words: string,
  what: string,
): T => {
  const typed = words.trim();
  const same = all.filter(
    ({ label }) => label.toLowerCase() === typed.toLowerCase(),
  );
  const found =
    all.find(({ id }) => id === typed) ??
    (same.length === 1 ? same[0] : undefined);
  if (found) return found;
  throw new Error(
    same.length
      ? `More than one ${what} is called “${typed}”. Choose it from the list.`
      : `There is no ${what} “${typed}”. ${all.length ? `There are: ${all.map(({ label }) => label).join(', ')}.` : ''}`.trim(),
  );
};
const pickedFrom = (
  option: PopupOption,
  { list, column, beside }: z.infer<typeof pick>,
) => {
  const { lists } = option;
  if (!lists) throw new Error('This button asks nothing out of a list.');
  const { id, label } = oneOf(lists.names, list, 'list');
  const of = lists.of(id);
  if (!of) throw new Error(`“${label}” has no text that can be an answer.`);
  return {
    schemaVersion: 'v6' as const,
    sourceId: id,
    columnId: oneOf(of.answers, column, `column with a text in “${label}”`).id,
    ...(beside?.trim() && {
      beside: oneOf(of.beside, beside, `column in “${label}”`).id,
    }),
  };
};
export function popupCommand(
  options: readonly PopupOption[],
  input: unknown,
  lists: readonly TickedButtonOffer[] = [],
  /** The IDs a new button gets; new ones at every press unless the caller gives its own. */
  mint: () => string = randomUUID,
) {
  const c = PopupCommandSchema.parse(input);
  const list = lists.find((offer) => tickedOptionId(offer) === c.option);
  if (list) return tickedButtonMember(list, c, mint);
  const o = options.find((o) => popupOptionId(o) === c.option);
  if (!o || (c.contract && c.contract !== o.target.contractVersion))
    throw new Error('The action contract changed. Reopen the button editor.');
  const prior = o.existing.find((r) => r.actionId === c.actionId);
  if (
    (c.actionId && !prior) ||
    (prior?.revisionId ?? '') !== (c.predecessor ?? '')
  )
    throw new Error('The button has changed. Reopen the button editor.');
  const schemaVersion = 'v6' as const;
  const revisionId = mint();
  if (c.retire && prior)
    return {
      ...prior,
      kind: 'addPopupActionRevision' as const,
      revisionId,
      predecessor: prior.revisionId,
      status: 'retired' as const,
    };
  if (o.idle) throw new Error(o.idle);
  // An empty choice is the place its act has by itself.
  const part = c.part || undefined;
  if (c.everyPage && (part || !o.everyPage))
    throw new Error('This button does not stand on every page.');
  if (part && !o.parts?.some(({ id }) => id === part))
    throw new Error(
      'Choose a part of this page that shows what the button acts on.',
    );
  const own = (words: string | undefined) =>
    words?.trim() && words.trim() !== c.label.trim()
      ? { schemaVersion, text: words.trim() }
      : undefined;
  const revision = PopupRevisionSchema.parse({
    schemaVersion,
    actionId:
      prior?.actionId ?? o.surface.split(':')[0] + ':action.custom_' + mint(),
    revisionId,
    predecessor: prior?.revisionId ?? null,
    status: 'active',
    surface: o.surface,
    slot: o.slot,
    ...(part
      ? { place: 'part' as const, part }
      : c.everyPage
        ? { place: 'everyPage' as const }
        : o.place && o.place !== 'record' && { place: o.place }),
    label: { schemaVersion, text: c.label },
    ...(c.scan && {
      scan:
        c.scan.on === 'page'
          ? { schemaVersion, ...c.scan }
          : {
              schemaVersion,
              on: c.scan.on,
              at: c.scan.at,
              ...(c.scan.when && {
                when: bindCondition(c.scan.when, o.compared?.values() ?? []),
              }),
            },
    }),
    ...(o.engine && (own(c.title) ?? own(c.yes))
      ? {
          words: {
            ...(own(c.title) && { title: own(c.title) }),
            ...(own(c.yes) && { yes: own(c.yes) }),
          },
        }
      : {}),
    target: o.target,
    inputs: c.inputs.map((i) => {
      const f = o.fields.find((f) => f.id === i.binding);
      if (!f) throw new Error('Choose an available Task input.');
      const source =
        i.source === 'entry'
          ? { kind: 'userEntry', schemaVersion }
          : i.source === 'constant'
            ? { kind: 'constant', schemaVersion, type: 'text', value: i.value }
            : {
                kind: 'recordField',
                schemaVersion,
                fieldId: i.fieldId,
                contractVersion: o.sources.find((s) => s.id === i.fieldId)
                  ?.contractVersion,
              };
      const words = i.label?.trim();
      return {
        schemaVersion,
        binding: f.id,
        contractVersion: f.contractVersion,
        source,
        // A Task's questions are named where the Task is made.
        ...(o.engine &&
          words &&
          words !== f.label && { label: { schemaVersion, text: words } }),
        ...(o.engine &&
          i.source !== 'entry' &&
          i.asked && { asked: true as const }),
        ...(o.engine &&
          i.source === 'entry' &&
          i.pick && { from: pickedFrom(o, i.pick) }),
      };
    }),
  });
  if (o.engine) checkEngineButton([o], revision);
  else resolvePopup([o], revision);
  return { ...revision, kind: 'addPopupActionRevision' as const };
}

// Approved first-party contract pairs for replay of saved Place order buttons.
// The first destination adds the capability's declared edge. Both digests cover
// the complete Task, operation, scope, permission, confirmation and bindings.
const placementBeforeDeclaredEdge =
  'b77f4d830aab62aceff35974663e94b20a0add85c12d136e30f62a75cde417a8';
const placementWithDeclaredEdge =
  '33c3419ab96633a1cfd359891d5bf6f3ed1c54a9d2ee05389b6d88f1ebf21a4b';

export function rebindArchivedPopup(
  authored: Record<string, unknown>,
  patch: SingleCustomizationPatch,
): SingleCustomizationPatch {
  if (
    patch.kind !== 'addPopupActionRevision' ||
    patch.target.kind !== 'operation' ||
    patch.target.contractVersion !== placementBeforeDeclaredEdge
  )
    return patch;
  const model = normalizeApplicationPackage(
    authored,
  ) as unknown as LayoutDefinition;
  const surface = model.surfaces.find(
    (candidate) => candidate.surfaceId === patch.surface,
  );
  const options = surface ? popupOptions(model, surface) : [];
  const option = boundPopupOption(options, patch);
  if (
    option?.target.kind !== 'operation' ||
    option.target.contractVersion !== placementWithDeclaredEdge
  )
    return patch;
  const rebound = { ...patch, target: option.target };
  // Keep every saved input and source byte. Normal application verifies each
  // field digest, required input, source type and source scope on the new Task.
  return rebound;
}
