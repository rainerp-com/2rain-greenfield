import { createFormFillEndpoint } from '../../web/src/app-server.js';
import { fileIntake } from '../../../packages/postgres-provider/src/file-intake.js';
export const formFillEndpoint = (runtime, { model, scanner }) => createFormFillEndpoint({
    entry: runtime.entry,
    operationGateway: runtime.operationGateway,
    operationMediation: runtime.operationMediation,
    queryGateway: runtime.queryGateway,
    intake: fileIntake(scanner),
    model,
});
