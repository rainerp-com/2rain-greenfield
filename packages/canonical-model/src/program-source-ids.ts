/** DOOR-1: the lists of a company's own programs, by ID. Apart from
 * `program-source.ts`, so that the step catalog can name them. */
export const PROGRAM_PROVIDER = 'northstar.programs';
export const PROGRAM_SOURCES = {
  apps: `${PROGRAM_PROVIDER}:source.apps`,
  refused: `${PROGRAM_PROVIDER}:source.refused_calls`,
  kit: `${PROGRAM_PROVIDER}:source.what_apps_ask`,
  did: `${PROGRAM_PROVIDER}:source.what_apps_did`,
  unusual: `${PROGRAM_PROVIDER}:source.more_than_usual`,
  answers: `${PROGRAM_PROVIDER}:source.what_no_means`,
  yeses: `${PROGRAM_PROVIDER}:source.standing_yeses`,
  yesesNeed: `${PROGRAM_PROVIDER}:source.standing_yeses_that_need`,
} as const;

/** The word on a record that nobody looked at since an app wrote it. */
export const uncheckedWords = ({
  name,
  made,
}: {
  readonly name: string;
  readonly made: boolean;
}): string =>
  made
    ? `Made by the app ${name}. Nobody has checked it.`
    : `Last changed by the app ${name}. Nobody has checked that.`;
