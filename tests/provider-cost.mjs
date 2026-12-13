import assert from 'node:assert/strict';
import {estimateCost} from '../js/provider-cost.mjs';
const rates={currency:'CZK',models:{test:{input:10,output:20,cached:2}},search:{basic:0.5}};
const result=estimateCost([{event:'elio_model_usage',model:'test',available:true,input:1000000,output:100000,cached:500000,thoughts:100000},{event:'elio_search_usage',depth:'basic',ok:true},{event:'elio_search_usage',depth:'advanced',ok:true},{event:'elio_model_usage',model:'test',available:false}],rates);
assert.equal(result.total,10.5);
assert.equal(result.priced,2);
assert.equal(result.unpriced,2);
assert.equal(estimateCost([{event:'elio_search_usage',depth:'basic',ok:false}],rates).unpriced,1);
console.log('Provider cost checks passed');
