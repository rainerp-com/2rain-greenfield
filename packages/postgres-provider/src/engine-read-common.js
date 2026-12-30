/** Why a list over an engine shows nothing, for the page to say in words. */
export class SourceListRefusal extends Error {
    code;
    name = 'SourceListRefusal';
    constructor(code) {
        super(code);
        this.code = code;
    }
}
/** What stands where a record's name is kept from the person: never an empty
 * name, which would say that it has none. */
export const NAME_KEPT = 'not shown to you';
/** Who asks, from the session of this very transaction. */
export async function personOf(client) {
    const { rows } = await client.query(`SELECT nullif(current_setting('north_star.principal_id',true),'') AS principal,
            (SELECT record_id::text FROM north_star_internal.staff_linked_record_read()) AS record`);
    return {
        principalId: rows[0]?.principal ?? '',
        recordId: rows[0]?.record ?? null,
    };
}
