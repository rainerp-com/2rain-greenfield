type Row = Readonly<Record<string, unknown>>;

/** The text a record is known by: its name, else its first required text. */
export function sourceTitleFieldId(
  fields: readonly Row[],
  entityId: string,
): string | undefined {
  const texts = fields.filter(
    (f) =>
      f.lifecycle !== 'retired' &&
      (f.entity as Row | undefined)?.targetId === entityId &&
      (f.fieldType as Row | undefined)?.kind === 'textFieldType' &&
      f.presence === 'required',
  );
  const named = texts.find((f) => String(f.fieldId).endsWith('_name'));
  const found = named ?? texts[0];
  return found && String(found.fieldId);
}
