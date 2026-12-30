/**
 * LINK-DAYS-1: the open customer links of the tenant and environment the
 * session is set to. Null when they cannot be counted (platform clock).
 */
export async function readOpenCustomerLinks(client) {
    const { rows } = await client.query('SELECT links,of_days AS "ofDays" FROM platform.open_customer_link_count()');
    const [open] = rows;
    return open && open.links !== null && open.ofDays !== null
        ? { links: open.links, ofDays: open.ofDays }
        : null;
}
