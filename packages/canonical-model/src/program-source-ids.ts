/** DOOR-1: the lists of a company's own programs, by ID. Apart from
 * `program-source.ts`, so that the step catalog can name them. */
export const PROGRAM_PROVIDER = 'northstar.programs';
export const PROGRAM_SOURCES = {
  apps: `${PROGRAM_PROVIDER}:source.apps`,
  refused: `${PROGRAM_PROVIDER}:source.refused_calls`,
  kit: `${PROGRAM_PROVIDER}:source.what_apps_ask`,
  answers: `${PROGRAM_PROVIDER}:source.what_no_means`,
} as const;
