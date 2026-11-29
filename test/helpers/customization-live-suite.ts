import type pg from 'pg';

export const tenantSlug = 'customize-draft';

export async function patchCount(pool: pg.Pool): Promise<number> {
  const result = await pool.query<{ count: number }>(
    'SELECT count(*)::integer AS count FROM platform.customization_patches',
  );
  return result.rows[0]!.count;
}
