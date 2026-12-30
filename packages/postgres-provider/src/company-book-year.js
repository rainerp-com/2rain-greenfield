import { asRuntime } from './record-facts.js';
export const companyBookYear = async (client, company) => {
    const { rows } = await asRuntime(client, () => client.query('SELECT fiscal_year_start_month::integer AS month FROM platform.business_calendar_read($1::uuid)', [company]));
    if (!rows[0])
        throw new Error('Company calendar unavailable');
    return rows[0].month;
};
