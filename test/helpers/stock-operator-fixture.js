"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.operatorDesignatesStockAccounts = operatorDesignatesStockAccounts;
exports.operatorDesignatesCostOfSales = operatorDesignatesCostOfSales;
exports.operatorEnablesStockBooksRoute = operatorEnablesStockBooksRoute;
/**
 * TEST FIXTURE ONLY: the database setup operator's stock steps, for journeys
 * that start without the seated owner's stock setup (STOCK-ACCOUNT-SETUP-1
 * replaces them for the signed-in owner). `db` is the owner connection in the
 * trusted tenant scope.
 */
async function operatorDesignatesStockAccounts(db, company, asset, clearing) {
    await db.query('SELECT north_star_internal.stock_enrol_company($1,$2,$3)', [
        company,
        asset,
        clearing,
    ]);
}
async function operatorDesignatesCostOfSales(db, company, expense) {
    await db.query('SELECT north_star_internal.stock_designate_cost_of_sales($1,$2)', [company, expense]);
}
async function operatorEnablesStockBooksRoute(db, company, operation) {
    await db.query('SELECT north_star_internal.stock_enable_document_books($1,$2)', [company, operation]);
}
