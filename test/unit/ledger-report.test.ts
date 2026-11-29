import assert from 'node:assert/strict';
import test from 'node:test';
import {formatJournalAmount,trialBalanceFigures} from '../../packages/postgres-provider/src/ledger-report-read-model.js';

test('stored exponents and wide integers survive display',()=>{
  assert.equal(formatJournalAmount('9007199254740993123',2),'90071992547409931.23');
  assert.equal(formatJournalAmount('-1',4),'-0.0001');
  assert.equal(formatJournalAmount('10500',2),'105.00');
  assert.equal(formatJournalAmount('0',0),'0');
});
test('a missing required amount withholds the balance and its footer',()=>{
  const total={currency_code:'CAD',minor_unit:2,dr:'0',cr:'0'};
  const account={...total,account_id:null,code:'',label:'Prior years’ earnings',class:'equity'};
  assert.ok(trialBalanceFigures([account],[total]));
  for(const missing of [undefined,null]){
    assert.equal(trialBalanceFigures([{...account,dr:missing}],[total]),null,'withheld account amount became zero');
    assert.equal(trialBalanceFigures([account],[{...total,cr:missing}]),null,'withheld total became zero');
  }
});

