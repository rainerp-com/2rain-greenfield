import {
  fileTextConfig,
  startFileText,
} from '@north-star/postgres-provider/file-text-work';
import { StaffServicesRefusal } from './staff-services.js';

/**
 * FILE-SEARCH-1 behind the real sign-in, by the owner's yes of 31 December 2026:
 * `staff files`, a process of its own that reads the words of files on a login
 * that can do nothing else. It runs only where the installer set both
 * NORTH_STAR_FILE_TEXT=on and NORTH_STAR_FILE_TEXT_DATABASE_URL, and put it in
 * STAFF_SERVICES or started it.
 */
export function fileReaderSettings(environment: NodeJS.ProcessEnv): {
  readonly databaseUrl: string;
} {
  let settings: ReturnType<typeof fileTextConfig>;
  try {
    settings = fileTextConfig(environment);
  } catch (error) {
    throw new StaffServicesRefusal(
      `The reader of files will not start: ${(error as Error).message}.`,
    );
  }
  if (!settings)
    throw new StaffServicesRefusal(
      'The reader of files is off, so it will not start: set NORTH_STAR_FILE_TEXT=on and NORTH_STAR_FILE_TEXT_DATABASE_URL, or take "files" out of STAFF_SERVICES.',
    );
  return settings;
}

/** Reads until the process is told to stop; a file in hand goes back unread. */
export async function runFileReader(settings: {
  readonly databaseUrl: string;
}): Promise<void> {
  const stopped = new Promise<void>((resolve) => {
    for (const signal of ['SIGINT', 'SIGTERM'] as const)
      process.once(signal, () => resolve());
  });
  const reader = startFileText(settings, () =>
    process.stderr.write('FILE_TEXT_READER_FAILED\n'),
  );
  process.stdout.write('STAFF_FILE_READER_STARTED\n');
  // The wait between two looks holds no process open, and nothing else does
  // while the database is away: without this it would end there, unasked.
  const alive = setInterval(() => undefined, 60_000);
  await stopped;
  clearInterval(alive);
  await reader.close();
}
