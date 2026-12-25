import type { OpenCustomerLinks } from '../../canonical-model/src/documents.js';

/**
 * LINK-DAYS-1: the open customer links of the tenant and environment the
 * session is set to. Null when they cannot be counted (platform clock).
 */
export async function readOpenCustomerLinks(client: {
  query(text: string): Promise<{ rows: unknown[] }>;
}): Promise<OpenCustomerLinks | null> {
  const { rows } = await client.query(
    'SELECT links,of_days AS "ofDays" FROM platform.open_customer_link_count()',
  );
  const [open] = rows as { links: number | null; ofDays: number | null }[];
  return open && open.links !== null && open.ofDays !== null
    ? { links: open.links, ofDays: open.ofDays }
    : null;
}
