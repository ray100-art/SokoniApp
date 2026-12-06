const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
let calls=[],error=null;
const context={exports:{},require:()=>({supabase:{async rpc(name,args){calls.push({name,args});return {data:[],error};}}})};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/data/reviews-api.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,context);
const api=context.exports;
(async()=>{
for(const rating of [0,6,2.5,NaN]) assert.ok(api.validateReview(rating,'A useful review.'));
for(const body of ['short',' '.repeat(20),'a'.repeat(1001)]) assert.ok(api.validateReview(5,body));
assert.equal(api.validateReview(1,'a'.repeat(10)),'');
assert.equal(api.validateReview(5,'a'.repeat(1000)),'');
await assert.rejects(api.submitReview('bad',5,'A useful review.'));assert.equal(calls.length,0);
await api.submitReview('42',4,'  Good quality product.  ');
assert.equal(calls[0].args.p_body,'Good quality product.');assert.equal(calls[0].args.p_item_id,'42');
error={message:'This purchase has already been reviewed'};
await assert.rejects(api.submitReview('42',4,'Good quality product.'),/already been reviewed/);
error={message:'network failure'};
await assert.rejects(api.getProductReviewPage('p1'),/Could not load customer reviews/);
console.log('PASS: rating and text boundaries, purchase ID, payload trimming, duplicate and network handling');
})().catch(e=>{console.error(e);process.exitCode=1;});
