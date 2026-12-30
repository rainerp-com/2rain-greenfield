import {
  addressesShown,
  addressSentences,
  amountsShown,
  leftOutNote,
  linesNaming,
  outsideLinesPart,
  outsideRecordParts,
  outsideTypes,
  outsideViewsOf,
  placeOf,
  totalsCountingAll,
  type OutsideLinkedChoice,
  type OutsideRecordPart,
  type OutsideView,
} from '../../canonical-model/src/outside-view.js';

/** A field of a linked record is told by its link: whose it is, and that it
 * goes out with this one. */
const linkedWords = (
  part: OutsideRecordPart,
  linked: readonly OutsideLinkedChoice[] | undefined,
): string => {
  const one = linked?.find(({ id }) => id === placeOf(part));
  return `“${one?.field ?? part.fieldId}” of the record its link “${one?.link ?? placeOf(part)}” names`;
};

/** Labels in the words of a sentence. */
export const quoted = (all: readonly { readonly label: string }[]): string =>
  all.map(({ label }) => `“${label}”`).join(', ');

/** OUTSIDE-1: what the approver reads about it. Every field is named. */
export function outsideViewSentences(from: unknown, to: unknown): string[] {
  const words = (def: unknown, one: OutsideView) => {
    const type = outsideTypes(def).find((t) => t.entityId === one.entityId);
    const name = (
      of: 'fields' | 'pictures' | 'stages' | 'owners' | 'yes',
      id: string,
    ) => type?.[of].find((c) => c.id === id)?.label ?? id;
    const { audience, only, stateIds, order, narrowBy, search, basket } = one;
    const lines = outsideLinesPart(one);
    const table = type?.lines.find((l) => l.relationId === lines?.relationId);
    const who =
      audience.kind === 'everyone'
        ? 'everyone, also people nobody knows'
        : `the customer it belongs to, by its link “${name('owners', audience.relationId)}”`;
    const owner =
      audience.kind === 'customer' &&
      type?.owners.find(({ id }) => id === audience.relationId);
    const naming =
      lines && owner && linesNaming(def, lines.relationId, owner.typeId);
    return [
      `“${one.title}” may show ${type?.label ?? one.entityId} outside the company to ${who}`,
      `: ${outsideRecordParts(one)
        .map((part) =>
          part.kind === 'linked'
            ? linkedWords(part, type?.linked)
            : part.kind === 'picture'
              ? `the picture “${name('pictures', part.fieldId)}”`
              : name('fields', part.fieldId),
        )
        .join(', ')}`,
      lines
        ? `; of its lines “${table?.label ?? lines.relationId}”: ${lines.parts.map((part) => (part.kind === 'linked' ? linkedWords(part, table?.linked) : (table?.fields.find((f) => f.id === part.fieldId)?.label ?? part.fieldId))).join(', ')}`
        : '',
      stateIds
        ? `; only in the stages ${stateIds.map((id) => name('stages', id)).join(', ')}`
        : '',
      only
        ? `; only records that say yes in “${name('yes', only.fieldId)}”`
        : '',
      order
        ? `; in the order of “${name('fields', order.fieldId)}”${order.direction === 'descending' ? ', the last first' : ''}`
        : '',
      narrowBy
        ? `; people may narrow it by ${narrowBy.map((id) => `“${name('fields', id)}”`).join(', ')}`
        : '',
      search ? '; people may search the texts it shows' : '',
      basket ? '; people may keep these in a basket' : '',
      audience.kind === 'customer' &&
      [...outsideRecordParts(one), ...(lines?.parts ?? [])].some(
        ({ kind }) => kind === 'linked',
      )
        ? '; a linked record of another customer is not shown'
        : '',
      '.',
      naming
        ? ` ${leftOutNote(
            naming,
            totalsCountingAll(
              def,
              lines.relationId,
              naming,
              outsideRecordParts(one).flatMap((part) =>
                part.kind === 'field' ? [part.fieldId] : [],
              ),
            ),
          )}`
        : '',
    ].join('');
  };
  const of = (def: unknown) =>
    new Map(outsideViewsOf(def).map((one) => [one.viewId, one]));
  const before = of(from);
  const after = of(to);
  const out: string[] = [];
  for (const [id, one] of after) {
    const old = before.get(id);
    const [is, was] = [words(to, one), old && words(from, old)];
    if (is === was) continue;
    out.push(was ? `${is} Before: ${was}` : is);
    // By their type, for no list of what tells a cost is ever complete.
    const amounts = amountsShown(
      outsideTypes(to).find((t) => t.entityId === one.entityId),
      one,
    );
    if (amounts.length)
      out.push(
        `Amounts that go out by “${one.title}”: ${quoted(amounts)}. Check that none of them is a cost.`,
      );
    out.push(
      ...addressSentences(
        addressesShown(
          outsideTypes(to).find((t) => t.entityId === one.entityId),
          one,
        ),
        one.audience.kind,
      ),
    );
  }
  if (out.length)
    out.push(
      'Read every name: the application cannot know that a field you made is a cost or a note, or what a picture shows. This is only the choice. No site or portal opens by it, nobody gets a right and nothing is sent.',
    );
  for (const [id, one] of before)
    if (!after.has(id))
      out.push(`“${one.title}” is not shown outside the company any more.`);
  return out;
}
