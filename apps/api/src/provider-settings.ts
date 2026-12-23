/**
 * SIGNIN-KEY-1 (A0): the settings that hold, name or steer the AI provider's
 * key. Only the ERP service calls a provider, so only it is given them:
 * `serviceEnvironment` withholds them from every other service, and
 * `staff-main.ts` takes them out of its own environment at start, so a mode
 * that is started directly with one of them does not keep it either and no
 * child process inherits it. A new provider's `*_API_KEY` is covered.
 *
 * As HARDEN-1 says of the database logins, this is no isolation between
 * processes of one operating-system account: they can read each other's
 * environment. A key file only the ERP's own account can read is.
 */
export const isProviderSetting = (key: string) =>
  /^(?:ANTHROPIC|OPENAI)_|_API_KEY$|^NORTH_STAR_AGENT_KEY_FILE$/u.test(key);

/** Move the provider settings out of `environment`. */
export function takeProviderSettings(
  environment: NodeJS.ProcessEnv,
): Readonly<Record<string, string>> {
  const taken: Record<string, string> = {};
  for (const [key, value] of Object.entries(environment)) {
    if (value === undefined || !isProviderSetting(key)) continue;
    taken[key] = value;
    delete environment[key];
  }
  return taken;
}
