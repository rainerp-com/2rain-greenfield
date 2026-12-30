export class RecordImportRefusal extends Error {
    code;
    receiptId;
    lastEvaluatedRow;
    findings;
    constructor(code, receiptId, cause, lastEvaluatedRow, findings) {
        super(code, { cause });
        this.code = code;
        this.receiptId = receiptId;
        this.lastEvaluatedRow = lastEvaluatedRow;
        this.findings = findings;
    }
}
