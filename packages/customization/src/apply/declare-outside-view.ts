import {
  MAX_OUTSIDE_VIEWS,
  outsideTypes,
  outsideViewProblem,
  placeOf,
  type OutsideLinesPart,
  type OutsideType,
  type OutsideView,
} from '../../../canonical-model/src/outside-view.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  free,
  list,
  refusal,
  slug,
  version,
} from './shared.js';

/** A chosen place as a part: a field of a linked record, or one of its own. */
const partOf = (
  chosen: string,
  linked: OutsideType['linked'],
): OutsideLinesPart['parts'][number] => {
  const one = linked.find(({ id }) => id === chosen);
  return one
    ? { kind: 'linked', relationId: one.relationId, fieldId: one.fieldId }
    : { kind: 'field', fieldId: chosen };
};

/**
 * OUTSIDE-1: one way of showing a record type outside the company: a new one,
 * or all of one that stands (`view`), or that one taken off. No permission,
 * page, link or record is written, and nothing opens.
 */
export function applyOutsideView(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareOutsideView' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_OUTSIDE_VIEW_INVALID', sentence);
  const views = (authored.outsideViews ?? []) as OutsideView[];
  const before = patch.view
    ? views.find(
        (one) => one.viewId === patch.view && one.entityId === patch.entity,
      )
    : undefined;
  if (patch.view && !before)
    return refuse(`Choose a listed view of this record type (${patch.view}).`);
  const others = views.filter((one) => one !== before);
  if (patch.fields.length === 0) {
    if (!before) return refuse('Choose the fields to show.');
    if (
      patch.ownBy ||
      patch.onlyWhen ||
      patch.stages?.length ||
      patch.lines?.length ||
      patch.orderBy ||
      patch.orderDown ||
      patch.narrowBy?.length ||
      patch.search ||
      patch.basket
    )
      return refuse(
        `Choose what “${before.title}” shows, or leave everything empty to take it off.`,
      );
    if (others.length) authored.outsideViews = others;
    else delete authored.outsideViews;
    return null;
  }
  const label = String(
    list(authored, 'entities').find((e) => e.entityId === patch.entity)
      ?.label ?? patch.entity,
  );
  const type = outsideTypes(authored).find((t) => t.entityId === patch.entity);
  if (!type) return refuse(`Choose a listed record type (${patch.entity}).`);
  const chosenLines = patch.lines ?? [];
  const ofLines = (l: OutsideType['lines'][number]) => [
    ...l.fields,
    ...l.linked,
  ];
  for (const [chosen, offered, what] of [
    [patch.fields, [...type.fields, ...type.pictures, ...type.linked], 'field'],
    [chosenLines, type.lines.flatMap(ofLines), 'line field'],
    [patch.stages ?? [], type.stages, 'stage'],
    [patch.ownBy ? [patch.ownBy] : [], type.owners, 'link'],
    [patch.onlyWhen ? [patch.onlyWhen] : [], type.yes, 'yes-or-no field'],
    [patch.orderBy ? [patch.orderBy] : [], type.fields, 'field to order by'],
    [patch.narrowBy ?? [], type.fields, 'field to narrow by'],
  ] as const) {
    const unknown = chosen.find((id) => !offered.some((o) => o.id === id));
    if (unknown !== undefined)
      return refuse(`Choose a listed ${what} of “${label}” (${unknown}).`);
    if (new Set(chosen).size !== chosen.length)
      return refuse(`Choose each ${what} once.`);
  }
  if (patch.orderDown && !patch.orderBy)
    return refuse('Choose the field the records are ordered by.');
  const linesWith = (id: string | undefined) =>
    type.lines.find((l) => ofLines(l).some((f) => f.id === id));
  const lines = linesWith(chosenLines[0]);
  const other = chosenLines.find((id) => linesWith(id) !== lines);
  if (lines && other !== undefined)
    return refuse(
      `A view shows one kind of lines: “${lines.label}”, or “${linesWith(other)!.label}”. For the other make a second view.`,
    );
  if (patch.audience === 'customer' && !patch.ownBy)
    return refuse(
      `Choose the link that says which customer “${label}” belongs to.`,
    );
  if (patch.audience === 'everyone' && patch.ownBy)
    return refuse(
      'What everyone sees belongs to no customer. Leave the link out, or show it to the customer it belongs to.',
    );
  const title = patch.title ?? before?.title ?? label;
  const [space, local] = patch.entity.split(':entity.') as [string, string];
  if (
    !before &&
    views.some(
      (one) =>
        one.entityId === patch.entity &&
        one.audience.kind === patch.audience &&
        one.title === title,
    )
  )
    return refuse(
      `“${title}” shows “${label}” already. Change that one, or give this one another name.`,
    );
  const viewId =
    before?.viewId ??
    free(
      `${space}:outside_view.custom_${local.replace(/^custom_/u, '')}_${patch.audience}_${slug(title)}`,
      '_',
      (id) => views.some((one) => one.viewId === id),
    );
  if (!before && views.length >= MAX_OUTSIDE_VIEWS)
    return refuse(
      `At most ${String(MAX_OUTSIDE_VIEWS)} views can be shown outside. Take one off first.`,
    );
  const next: OutsideView = {
    schemaVersion: version,
    viewId,
    entityId: patch.entity,
    audience: patch.ownBy
      ? { kind: 'customer', relationId: patch.ownBy }
      : { kind: 'everyone' },
    title,
    parts: [
      ...patch.fields.map((chosen) =>
        type.pictures.some((f) => f.id === chosen)
          ? { kind: 'picture' as const, fieldId: chosen }
          : partOf(chosen, type.linked),
      ),
      ...(lines
        ? [
            {
              kind: 'lines' as const,
              relationId: lines.relationId,
              parts: chosenLines.map((id) => partOf(id, lines.linked)),
            },
          ]
        : []),
    ],
    ...(patch.stages?.length && { stateIds: [...patch.stages].sort() }),
    ...(patch.onlyWhen && { only: { kind: 'yes', fieldId: patch.onlyWhen } }),
    ...(patch.orderBy && {
      order: {
        fieldId: patch.orderBy,
        direction: patch.orderDown ? 'descending' : 'ascending',
      },
    }),
    ...(patch.narrowBy?.length && { narrowBy: [...patch.narrowBy].sort() }),
    ...(patch.search && { search: true }),
    ...(patch.basket && { basket: true }),
  };
  const said = (one: OutsideView) =>
    JSON.stringify([
      one.audience.kind,
      one.audience.kind === 'customer' && one.audience.relationId,
      one.title,
      one.parts.map((part) =>
        part.kind === 'lines' ? part.parts.map(placeOf) : placeOf(part),
      ),
      [...(one.stateIds ?? [])].sort(),
      one.only?.fieldId ?? null,
      one.order?.fieldId ?? null,
      one.order?.direction ?? null,
      [...(one.narrowBy ?? [])].sort(),
      one.search ?? false,
      one.basket ?? false,
    ]);
  if (before && said(before) === said(next))
    return refuse(`“${title}” is exactly this already.`);
  // The same question the compiler asks: stages, which records, whose.
  const problem = outsideViewProblem({
    ...authored,
    outsideViews: [...others, next],
  });
  if (problem) return refuse(problem.rule);
  authored.outsideViews = [...others, next];
  return null;
}
