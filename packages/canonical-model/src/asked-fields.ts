/**
 * STANDING-YES-1A: the kinds of field that the general form of an act has a box
 * for. An act that asks for another kind is done on its record's own page.
 */
export const ASKED_KINDS = [
  'textFieldType',
  'enumFieldType',
  'booleanFieldType',
  'dateFieldType',
  'exactDecimalFieldType',
  'integerFieldType',
  'moneyFieldType',
  'quantityFieldType',
] as const;
export type AskedKind = (typeof ASKED_KINDS)[number];
export const askedHere = (kind: string): kind is AskedKind =>
  (ASKED_KINDS as readonly string[]).includes(kind);
