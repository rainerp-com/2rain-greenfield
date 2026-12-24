import { registerServiceUseFence } from './service-use-fence.js';

/**
 * PRICE-KIND-1: a draft line of a rule that prices by something keeps which
 * price was agreed last on its record when it was worked out. Issuing asks
 * whether that still stands, on the one lock agreeing takes: a draft made at
 * an earlier price is drafted again, never issued.
 */
export const AGREED_PRICE_BINDING = 'northstar.billing:agreed-price';

/** What a line keeps: the rule's prices and the last one agreed, or none. */
export const agreedPriceCursor = (planDigest: string, version = '') =>
  `${planDigest}:${version}`;

registerServiceUseFence(
  AGREED_PRICE_BINDING,
  async (client, _releaseId, _fence, owners) => {
    for (const { recordId, cursor } of owners) {
      const at = cursor.indexOf(':');
      const { rows } = await client.query<{ stands: boolean }>(
        'SELECT platform.billing_agreed_stands($1,$2,$3) AS stands',
        [recordId, cursor.slice(0, at), cursor.slice(at + 1)],
      );
      if (rows[0]?.stands !== true)
        throw new Error('Another price was agreed on the record');
    }
  },
);
