/**
 * PARTS-1: what whoever approves it reads when boxes and answers are put away with
 * a part, or come back: told from the two designs alone, without the register. How
 * many records hold something is counted beside it (`part-away-count.ts`).
 */
import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import { linkLabels } from '../../canonical-model/src/link-labels.js';
import {
  boxId,
  ofOneCompany,
  partsAwayOf,
  usedOf,
  type PartAway,
} from '../../canonical-model/src/parts-away.js';
import { active, rows, target } from '../../canonical-model/src/record-fact.js';

type Row = Readonly<Record<string, unknown>>;
const quoted = (all: readonly string[]) =>
  all.map((one) => `“${one}”`).join(', ');

/** What a design calls a box, its record type and a value of it. */
export function boxWords(design: unknown) {
  const linkLabel = linkLabels(design);
  const byId = new Map<string, Row>(
    [...rows(design, 'fields'), ...rows(design, 'relations')].map((one) => [
      String(one.fieldId ?? one.relationId),
      one,
    ]),
  );
  const types = new Map(
    rows(design, 'entities').map((one) => [
      String(one.entityId),
      String(one.label),
    ]),
  );
  return {
    box: (id: string): string => {
      const row = byId.get(id);
      return row
        ? 'relationId' in row
          ? linkLabel(row as never)
          : String(row.label)
        : id;
    },
    type: (entityId: string): string => types.get(entityId) ?? entityId,
    typeOf: (id: string): string => {
      const row = byId.get(id);
      return target(row?.entity ?? row?.sourceEntity);
    },
    value: (id: string, value: string | boolean): string =>
      typeof value === 'boolean'
        ? value
          ? 'Yes'
          : 'No'
        : String(
            rows(byId.get(id)?.fieldType, 'options').find(
              (one) => one.optionId === value,
            )?.label ?? value,
          ),
  };
}

/** What nobody finds meanwhile, by name: the saved lists that go by it, and the
 * numbers and pages that show one of these. */
function listsThatGo(from: Row, to: Row): string[] {
  const views = (design: Row) =>
    new Map(
      rows(usedOf(design).design, 'surfaces')
        .filter(active)
        .flatMap((surface) =>
          rows(surface.list, 'views').map(
            (one) => [String(one.viewId), String(one.label)] as const,
          ),
        ),
    );
  const left = views(to);
  const gone = [...views(from)].filter(([id]) => !left.has(id));
  return gone.map(([, label]) => label);
}

const same = (a: PartAway | undefined, b: PartAway | undefined) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * A box that goes out of use with a part, or is back with it, is neither removed
 * nor new: the sentence of the part says what happens to it. Only where the box
 * itself is the same in both designs; anything else about it is told as ever.
 */
export function goesWithPart(
  {
    changeKind,
    subjectId,
  }: { readonly changeKind: string; readonly subjectId: string },
  from: unknown,
  to: unknown,
): boolean {
  const without =
    changeKind === 'removed' ? to : changeKind === 'added' ? from : null;
  if (
    without === null ||
    !partsAwayOf(without).some(({ boxes }) =>
      boxes.some((box) => boxId(box) === subjectId),
    )
  )
    return false;
  const rowIn = (design: unknown) =>
    [...rows(design, 'fields'), ...rows(design, 'relations')].find(
      (one) => (one.fieldId ?? one.relationId) === subjectId,
    );
  const [before, after] = [rowIn(from), rowIn(to)];
  return !!before && !!after && canonicalize(before) === canonicalize(after);
}

export function partAwaySentences(from: Row, to: Row): string[] {
  const [before, after] = [partsAwayOf(from), partsAwayOf(to)];
  if (!before.length && !after.length) return [];
  const words = boxWords(to);
  const named = ({ boxes, choices }: PartAway) => [
    ...boxes.map((box) => words.box(boxId(box))),
    ...choices.map(
      ({ fieldId, optionId }) =>
        `${words.box(fieldId)}: ${words.value(fieldId, optionId)}`,
    ),
  ];
  const lines: string[] = [];
  for (const part of after) {
    const was = before.find(({ partId }) => partId === part.partId);
    if (same(was, part)) continue;
    if (ofOneCompany(part)) {
      lines.push(
        `“${part.label}” is chosen by company. Where it ends nothing new starts. What is open can still be finished. Saved values stay as they are.`,
      );
      continue;
    }
    const fresh: PartAway = {
      ...part,
      boxes: part.boxes.filter(
        (box) => !was?.boxes.some((one) => boxId(one) === boxId(box)),
      ),
      choices: part.choices.filter(
        ({ optionId }) =>
          !was?.choices.some((one) => one.optionId === optionId),
      ),
    };
    lines.push(
      `“${part.label}” is put away. On no form, page, list or file any more: ${quoted(named(fresh))}. What was typed stays as it is, and is there again when “${part.label}” is added again.`,
    );
    for (const box of fresh.boxes)
      if ('fieldId' in box && box.fill)
        lines.push(
          `Meanwhile each new “${words.type(box.entityId)}” gets “${words.value(box.fieldId, box.fill.value)}” in “${words.box(box.fieldId)}” by itself.`,
        );
  }
  for (const part of before)
    if (!after.some(({ partId }) => partId === part.partId))
      if (ofOneCompany(part))
        lines.push(`“${part.label}” is there again in every company.`);
      else
        lines.push(
          `“${part.label}” is there again: ${quoted(named(part))}, each where it stood and with what was typed. What has to be filled in has to be filled in again, and who may not see it still does not.`,
        );
  const lists = listsThatGo(from, to);
  if (lists.length)
    lines.push(
      `These saved lists go by it and are not there meanwhile: ${quoted(lists)}.`,
    );
  return lines;
}
