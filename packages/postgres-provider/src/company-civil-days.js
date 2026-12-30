export async function readCompanyCivilDays(client, company, instant, offsets) {
    const result = await client.query('SELECT day_offset, day::text, starts_at FROM north_star_internal.module_civil_days($1::uuid,$2::timestamptz,$3::int[])', [company, instant.toISOString(), offsets]);
    return new Map(result.rows.map((r) => [
        r.day_offset,
        { day: r.day, start: r.starts_at.toISOString() },
    ]));
}
