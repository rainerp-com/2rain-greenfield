export class AuthenticatedSemanticQueryApiAdapter {
    requestEntry;
    queryGateway;
    constructor(requestEntry, queryGateway) {
        this.requestEntry = requestEntry;
        this.queryGateway = queryGateway;
    }
    async handle(authenticationInput, semanticEnvelope) {
        return this.requestEntry.run(authenticationInput, (view) => this.queryGateway.invoke(view, semanticEnvelope));
    }
}
export class AuthenticatedSemanticOperationApiAdapter {
    requestEntry;
    operationGateway;
    mediation;
    constructor(requestEntry, operationGateway, mediation) {
        this.requestEntry = requestEntry;
        this.operationGateway = operationGateway;
        this.mediation = mediation;
    }
    async handle(authenticationInput, semanticEnvelope) {
        return this.requestEntry.run(authenticationInput, (view) => this.operationGateway.invoke(view, semanticEnvelope, this.mediation.issueInvocation(view, 'API')));
    }
}
