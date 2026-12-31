import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import {
  createdLists,
  type DocumentGenerationCreateLines,
  type DocumentGenerationCreateMapping,
  type DocumentGenerationDeclaration,
} from './document-generation-schema.js';

/**
 * OUTSIDE-1-A5: what a button that makes a record may say beside the copies it
 * always had: which answer there each answer of a choice becomes, and which
 * lines go into which list. Each refusal is one plain sentence.
 */
type Def = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Field = Def['fields'][number];

const optionsOf = (field: Field) =>
  field.fieldType.kind === 'enumFieldType' ? field.fieldType.options : [];

/**
 * An answer has one partner at most, and each partner is an answer there. That
 * every one has a partner is asked when the button is made (`withoutPartner`);
 * an answer that is added later is named to the approver, and the press refuses
 * a record that holds it, so a company can add it and then say its partner.
 */
export function answersProblem(
  from: Field,
  to: Field,
  options: DocumentGenerationCreateMapping['options'],
): string | null {
  const theirs = new Set<string>(optionsOf(to).map((one) => one.optionId));
  const pair = `${from.label} cannot be copied into ${to.label}`;
  if (!options)
    return `${pair}: say which answer of ${to.label} each answer becomes.`;
  const known = new Set<string>(optionsOf(from).map((one) => one.optionId));
  if (
    new Set(options.map((one) => one.from)).size !== options.length ||
    options.some((one) => !known.has(one.from) || !theirs.has(one.to))
  )
    return `${pair}: give each answer one partner from the answers of both.`;
  return null;
}

/** The answers of a button's choices that become nothing yet. */
export function withoutPartner(
  fields: readonly {
    readonly fieldId?: unknown;
    readonly label?: unknown;
    readonly fieldType?: unknown;
  }[],
  { target }: DocumentGenerationDeclaration,
): readonly { readonly choice: string; readonly answers: readonly string[] }[] {
  if (target.kind !== 'create') return [];
  return [
    ...target.header,
    ...createdLists(target).flatMap(({ map }) => map),
  ].flatMap(({ from, options }) => {
    if (!options) return [];
    const field = fields.find((one) => one.fieldId === from);
    const type = field?.fieldType as
      | {
          readonly options?: readonly {
            readonly optionId: string;
            readonly label: string;
          }[];
        }
      | undefined;
    const answers = (type?.options ?? [])
      .filter(({ optionId }) => !options.some((one) => one.from === optionId))
      .map(({ label }) => label);
    return answers.length ? [{ choice: String(field?.label), answers }] : [];
  });
}

/** Which lines go into which list: no line may stand in two of them. */
export function listsProblem(
  def: Def,
  button: string,
  lists: readonly DocumentGenerationCreateLines[],
): string | null {
  const seen = new Map<string, DocumentGenerationCreateLines[]>();
  for (const list of lists) {
    const lineId = def.relations.find(
      (r) => r.relationId === list.fromRelationId,
    )?.sourceEntity.targetId;
    const name =
      def.entities.find((e) => e.entityId === lineId)?.label ?? 'line';
    if (list.only) {
      const { fieldId, optionIds } = list.only;
      const field = def.fields.find(
        (f) =>
          f.fieldId === fieldId &&
          f.entity.targetId === lineId &&
          f.lifecycle !== 'retired' &&
          f.fieldType.kind === 'enumFieldType',
      );
      if (!field)
        return `Choose a choice field of ${name} that says which lines ${button} takes.`;
      const known = new Set<string>(optionsOf(field).map((o) => o.optionId));
      if (
        new Set(optionIds).size !== optionIds.length ||
        optionIds.some((one) => !known.has(one))
      )
        return `Choose answers of ${field.label}, each once, for the lines ${button} takes.`;
    }
    const beside = seen.get(list.fromRelationId) ?? [];
    for (const other of beside)
      if (
        !list.only ||
        !other.only ||
        list.only.fieldId !== other.only.fieldId ||
        list.only.optionIds.some((one) => other.only!.optionIds.includes(one))
      )
        return `${button} copies ${name} into two lists. Let both go by the same choice of ${name}, with no answer in both, so no line stands in two lists.`;
    seen.set(list.fromRelationId, [...beside, list]);
  }
  return null;
}

type Create = Extract<
  DocumentGenerationDeclaration['target'],
  { kind: 'create' }
>;
const tables = (target: Create) =>
  createdLists(target).map(({ fromRelationId }) => fromRelationId);

/** Another button that makes the same type from one of the same lists: each
 * line would be copied once by each of the two. */
export const sharesList = (
  one: DocumentGenerationDeclaration,
  two: DocumentGenerationDeclaration,
): boolean =>
  one.operationId !== two.operationId &&
  one.sourceEntityId === two.sourceEntityId &&
  one.target.kind === 'create' &&
  two.target.kind === 'create' &&
  one.target.entityId === two.target.entityId &&
  tables(one.target).some((table) =>
    tables(two.target as Create).includes(table),
  );

/**
 * Whether a button that makes a record copies what none did before: several or
 * chosen lines, choices, addresses, or a date with a time beside anything that
 * is not the record alone. Its approver reads into which field each thing goes.
 */
export const takesNewParts = (
  target: DocumentGenerationDeclaration['target'],
  kindOf: (fieldId: string) => string | undefined,
): boolean => {
  if (target.kind !== 'create') return false;
  const lists = createdLists(target);
  const moment = ({ from }: DocumentGenerationCreateMapping) =>
    kindOf(from) === 'dateTimeFieldType';
  const wide = (pair: DocumentGenerationCreateMapping) =>
    pair.options !== undefined || kindOf(pair.from) === 'addressFieldType';
  return (
    target.moreLines !== undefined ||
    target.header.some(wide) ||
    lists.some(
      ({ only, map }) =>
        only !== undefined || map.some((pair) => wide(pair) || moment(pair)),
    ) ||
    // Before, only a button that made one record without lines had a moment.
    ((lists.length > 0 ||
      target.perLine !== undefined ||
      target.perLinked !== undefined ||
      target.ownLine !== undefined) &&
      target.header.some(moment))
  );
};

/** Whether a runtime of before would leave out part of what it copies. */
export const declaresCreatedLists = (
  def: Def,
  generations: readonly DocumentGenerationDeclaration[],
): boolean => {
  const kinds = new Map(
    def.fields.map((f) => [f.fieldId as string, f.fieldType.kind]),
  );
  return generations.some(({ target }) =>
    takesNewParts(target, (id) => kinds.get(id)),
  );
};
