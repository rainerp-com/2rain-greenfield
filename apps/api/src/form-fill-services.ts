import { createFormFillEndpoint } from '../../web/src/app-server.js';
import type { DocumentScanner } from '../../../packages/postgres-provider/src/document-content.js';
import { fileIntake } from '../../../packages/postgres-provider/src/file-intake.js';
import type { FileReaderModel } from '../../../packages/runtime/src/file-read.js';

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
) =>
  createFormFillEndpoint({
    entry: runtime.entry,
    operationGateway: runtime.operationGateway,
    operationMediation: runtime.operationMediation,
    queryGateway: runtime.queryGateway,
    intake: fileIntake(scanner),
    model,
  });
