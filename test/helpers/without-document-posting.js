"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withoutDocumentPosting = withoutDocumentPosting;
/**
 * The composed application without Books' document-posting operation
 * (DOCUMENT-POSTING slice 1). Its reader tops the operation-catalog ladder,
 * so a test that measures a lower feature's floor on the composed
 * application measures it without the post; the post's own floor is proved
 * in test/compiler/document-posting.test.ts.
 */
function withoutDocumentPosting(authored) {
    const source = authored;
    return {
        ...source,
        operations: source.operations.filter((operation) => !Object.hasOwn(operation, 'documentPosting')),
    };
}
