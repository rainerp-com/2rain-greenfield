/** The text a record is known by: its name, else its first required text. */
export function sourceTitleFieldId(fields, entityId) {
    const texts = fields.filter((f) => f.lifecycle !== 'retired' &&
        f.entity?.targetId === entityId &&
        f.fieldType?.kind === 'textFieldType' &&
        f.presence === 'required');
    const named = texts.find((f) => String(f.fieldId).endsWith('_name'));
    const found = named ?? texts[0];
    return found && String(found.fieldId);
}
/** How a first figure is told as a reading: the same words on the page. */
export const toTell = (tell, day, figure) => `add a record in “${tell.label}” with ${tell.dayLabel} ${day} and ${tell.readingLabel} ${figure}, ${tell.newMeterLabel === undefined ? `and say in ${tell.reasonLabel} why it is lower` : `and tick ${tell.newMeterLabel} if the meter was new then`}`;
