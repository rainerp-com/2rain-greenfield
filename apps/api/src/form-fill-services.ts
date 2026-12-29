import { createFormFillEndpoint } from '../../web/src/app-server.js';
import type { DocumentScanner } from '../../../packages/postgres-provider/src/document-content.js';
import type { PaperService } from '../../../packages/runtime/src/file-lines.js';
import { fileIntake } from '../../../packages/postgres-provider/src/file-intake.js';
import type {
  FileReaderModel,
  FillFileSource,
} from '../../../packages/runtime/src/file-read.js';

/**
 * FILL-FROM-FILE-2: the two services a fill needs, injected together. Both
 * are required, so a file is never read without a scan.
 */
export interface FormFillServices {
  readonly model: FileReaderModel;
  readonly scanner: Pick<DocumentScanner, 'scan'>;
}

export const formFillEndpoint = (
  runtime: Pick<
    Parameters<typeof createFormFillEndpoint>[0],
    'entry' | 'operationGateway' | 'operationMediation' | 'queryGateway'
  >,
  { model, scanner }: FormFillServices,
  /** MAIL-2: the files of emails that a person may read. */
  here?: FillFileSource,
  /** BILL-IN-1: a form with lines is filled where this is given. */
  papers?: PaperService,
) =>
  createFormFillEndpoint({
    entry: runtime.entry,
    operationGateway: runtime.operationGateway,
    operationMediation: runtime.operationMediation,
    queryGateway: runtime.queryGateway,
    intake: fileIntake(scanner),
    model,
    ...(here && { here }),
    ...(papers && { papers }),
  });
