/**
 * A list that comes ready brings buttons, and each time it is offered their new
 * IDs are drawn anew. Two offers are compared, or pinned, without those.
 */
export const withoutDrawnIds = (offers: unknown): string =>
  JSON.stringify(offers).replace(
    /("revisionId":"|:action\.custom_)[0-9a-f]{8}-[0-9a-f-]{27}/gu,
    '$1new',
  );
