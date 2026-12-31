/** BOOKS-REPORT-1: the records of a list as a source, by the ID of the list. */
const LIST = ':surface.';
const SOURCE = ':source.records_of_';
export const recordSourceId = (listSurfaceId: string) =>
  listSurfaceId.replace(LIST, SOURCE);
export const recordSourceList = (sourceId: string): string | null =>
  sourceId.includes(SOURCE) ? sourceId.replace(SOURCE, LIST) : null;
