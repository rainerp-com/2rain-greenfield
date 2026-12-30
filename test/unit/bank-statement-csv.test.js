"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bank_statement_js_1 = require("../../packages/domain/src/bookkeeping/bank-statement.js");
(0, node_test_1.default)('a CSV statement becomes signed minor-unit lines in file order', () => {
    strict_1.default.deepEqual((0, bank_statement_js_1.parseBankStatementCsv)('\uFEFFDescription, Date ,Amount,Balance\r\n"Deposit ""A""",2026-03-06,35,0\r\n\r\n"Fee, March",2026-03-21,-0.25,0\n', 2), [
        { date: '2026-03-06', amount: 3500, description: 'Deposit "A"' },
        { date: '2026-03-21', amount: -25, description: 'Fee, March' },
    ]);
    strict_1.default.deepEqual((0, bank_statement_js_1.parseBankStatementCsv)('date,amount,description\n2026-01-31,+7,x', 0), [{ date: '2026-01-31', amount: 7, description: 'x' }]);
});
(0, node_test_1.default)('a CSV statement refuses what it would have to guess', () => {
    const refuse = (text, pattern) => strict_1.default.throws(() => (0, bank_statement_js_1.parseBankStatementCsv)(text, 2), pattern);
    refuse('date,amount\n2026-01-01,1', /exactly one "description"/u);
    refuse('date,amount,description\n', /no statement lines/u);
    refuse('date,amount,description\n2026-02-30,1,x', /row 2: date/u);
    refuse('date,amount,description\n03/01/2026,1,x', /not YYYY-MM-DD/u);
    refuse('date,amount,description\n2026-03-01,1.005,x', /at most 2 decimals/u);
    refuse('date,amount,description\n2026-03-01,"1,000.00",x', /amount/u);
    refuse('date,amount,description\n2026-03-01,$5,x', /amount/u);
    refuse('date,amount,description\n2026-03-01,0.00,x', /amount is zero/u);
    refuse('date,amount,description\n2026-03-01,1,x,extra', /has 4 fields/u);
    refuse('date,amount,description\n2026-03-01,1,"open', /open quote/u);
    refuse('date,amount,description\n' + '2026-03-01,1,x\n'.repeat(2001), /at most 2000 lines/u);
});
(0, node_test_1.default)('the page reads a CSV statement as decimal text; a header-only file is an empty statement', () => {
    strict_1.default.deepEqual((0, bank_statement_js_1.parseBankStatementCsvText)('Date,Amount,Description\n2026-03-06,+35.00,Deposit\n2026-03-21,-0.25,"Fee, March"\n'), [
        { date: '2026-03-06', amount: '35.00', description: 'Deposit' },
        { date: '2026-03-21', amount: '-0.25', description: 'Fee, March' },
    ]);
    strict_1.default.deepEqual((0, bank_statement_js_1.parseBankStatementCsvText)('Date,Amount,Description\n'), []);
    strict_1.default.throws(() => (0, bank_statement_js_1.parseBankStatementCsvText)('Date,Amount,Description\n2026-03-06,1.23456,x\n'), /bank\.statementCsv: row 2/u);
    strict_1.default.throws(() => (0, bank_statement_js_1.parseBankStatementCsvText)('Date,Amount\n'), /bank\.statementCsv: row 1/u);
});
