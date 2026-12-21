// BATCH-248A (HARDEN-1 r2, port): moved from apps/api/src/staff-decisions.ts
// so the staff worker's log lines raised in the provider are redacted the
// same way. Text unchanged.
/**
 * HARDEN-1 (L1; review L2, L3, owner ruling 5): the worker log's line for an
 * unexpected error. The operator's own log keeps file paths and identifier
 * names (PostgreSQL and Node quote both); every other quoted value (data the
 * error echoes) is dropped, and so are addresses with or without a scheme
 * (connection strings carry logins) and password-like settings, whatever
 * their prefix (`PGPASSWORD=`, `db_password=`, `api_key:`). PostgreSQL's
 * schema fields, the error's name and its first two stack frames (file:line
 * only) are kept.
 */
export function workerLogDetail(error: unknown): string {
  const message = (error instanceof Error ? error.message : String(error))
    .slice(0, 2000)
    .replace(/'([^']*)'|"([^"]*)"|`([^`]*)`/gu, (quoted, ...groups) =>
      keptQuote(
        String(groups[0] ?? groups[1] ?? groups[2] ?? ''),
        quoted.charAt(0),
      ),
    )
    .replace(/[a-z][\w+.-]{0,30}:\/\/\S*/giu, '<address>')
    .replace(/[^\s'"`@/]{1,128}:[^\s'"`@/]{0,128}@\S+/gu, '<address>')
    .replace(
      /([\w-]{0,64}(?:password|passwd|pwd|secret|token|key)[\w-]{0,64})\s*[=:]\s*\S+/giu,
      '$1=<redacted>',
    );
  const fields =
    error instanceof Error
      ? (['code', 'table', 'constraint', 'column', 'routine'] as const)
          .map((name) => [
            name,
            (error as unknown as Record<string, unknown>)[name],
          ])
          .filter(
            (entry): entry is [string, string] =>
              typeof entry[1] === 'string' &&
              /^[\w.$-]{1,128}$/u.test(entry[1]),
          )
          .map(([name, value]) => ` ${name}=${value}`)
          .join('')
      : '';
  const name =
    error instanceof Error && /^\w{1,64}$/u.test(error.name)
      ? ` name=${error.name}`
      : '';
  const frames =
    error instanceof Error && typeof error.stack === 'string'
      ? error.stack
          .slice(0, 8000)
          .split('\n')
          .map(
            (line) =>
              /^\s{0,16}at (?:[^()]{0,512}\()?(?:file:\/\/)?([^\s()'"`@]{1,512}:\d{1,7}:\d{1,7})\)?\s*$/u.exec(
                line,
              )?.[1],
          )
          // Node's own frames say nothing about where the product failed.
          .filter(
            (frame): frame is string =>
              frame !== undefined && !frame.startsWith('node:'),
          )
          .slice(0, 2)
      : [];
  // The whole line stays within 500 characters; the message gives way first.
  const suffix =
    fields + name + (frames.length ? ` at=${frames.join(',')}` : '');
  const room = Math.max(120, 500 - suffix.length);
  return ((message.slice(0, room).trim() || 'no message') + suffix).slice(
    0,
    500,
  );
}

// A quoted identifier (a table, constraint, column, routine or login name) or
// file path stays; any other quoted text is data and is dropped.
function keptQuote(value: string, quote: string) {
  const identifier = /^[A-Za-z_][\w$.]{0,127}$/u.test(value);
  const path =
    /^(?:\/|\.{1,2}\/)[^\s'"`@]{0,1024}$/u.test(value) &&
    !value.includes('://');
  return identifier || path ? quote + value + quote : '<value>';
}
