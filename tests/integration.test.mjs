import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { main, verifiedBlob, exactFile, run } from '../snowforge.mjs';
import { tests } from '../policy.mjs';

const sha='a'.repeat(40), root='b'.repeat(40), dir='c'.repeat(40);
const source='export function twice(n) { return n; }\n';
const bytes=Buffer.from(source);
const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
const entry={path:'example.js',sha:blob,type:'blob',mode:'100644'};
const file={type:'file',encoding:'base64',sha:blob,size:bytes.length,content:bytes.toString('base64')};
const owner='jerjersnowbear-jpg', base='/repos/'+owner+'/demo';
const keys=['SNOWFORGE_GH_TOKEN','OPENAI_API_KEY','SNOWFORGE_MODEL','SNOWFORGE_TARGETS','GITHUB_TOKEN','SNOWFORGE_WRITE'];
function withEnv(t, enabled=false) {
  const previous=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  Object.assign(process.env,{SNOWFORGE_GH_TOKEN:'fixture-token',OPENAI_API_KEY:'fixture-model-token',SNOWFORGE_MODEL:'fixture-model',
    SNOWFORGE_TARGETS:'{"demo":["src/example.js"]}',GITHUB_TOKEN:'fixture-controller-token',SNOWFORGE_WRITE:enabled?'true':'false'});
  t.after(()=>{for(const k of keys){if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];}});
}
function response(data,status=200){return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});}
function mock(t,options={}) {
  const calls=[], previous=globalThis.fetch;
  const newTree='d'.repeat(40), commit='e'.repeat(40);
  globalThis.fetch=async(url,init)=>{
    const u=new URL(url), p=u.pathname, method=init.method, body=init.body?JSON.parse(init.body):null;
    calls.push({p,method,body});
    if(u.origin==='https://api.openai.com'){
      const proposal={action:'edit',risk:'low',evidence:'The function returns the input unchanged',rationale:'Multiply the input by two as named',
        content:options.bad?'export function twice(n) { return eval(n); }\n':'export function twice(n) { return n * 2; }\n',
        assessment:Object.fromEntries(['functionality','stability','security_privacy','maintainability','test_coverage','performance','accessibility_ui','build_release'].map(x=>[x,'unverified']))};
      return response({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(proposal)}]}]});
    }
    assert.equal(u.origin,'https://api.github.com');
    if(p==='/repos/'+owner+'/SnowForge-AI')return response({full_name:owner+'/SnowForge-AI',private:false});
    if(p==='/user/repos')return response([{owner:{login:owner},name:'demo',full_name:owner+'/demo',default_branch:'main',private:!!options.private}]);
    if(p===base+'/pulls'&&method==='GET')return response([]);
    if(p===base+'/branches/main')return response({commit:{sha}});
    if(p===base+'/commits'||p===base+'/issues')return response([]);
    if(p===base+'/actions/runs')return response({workflow_runs:[]});
    if(p.startsWith(base+'/git/ref/heads/'))return response({},404);
    if(p===base+'/git/commits/'+sha)return response({tree:{sha:root}});
    if(p===base+'/git/trees/'+root)return response({tree:[{path:'src',type:'tree',mode:'040000',sha:dir}]});
    if(p===base+'/git/trees/'+dir)return response({tree:[options.symlink?{...entry,mode:'120000'}:entry]});
    if(p===base+'/contents/src/example.js')return response(file);
    if(p===base+'/git/trees'&&method==='POST'){
      assert.equal(body.base_tree,root);assert.equal(body.tree.length,1);assert.equal(body.tree[0].path,'src/example.js');return response({sha:newTree});
    }
    if(p===base+'/git/commits'&&method==='POST'){
      assert.deepEqual(body.parents,[sha]);assert.equal(body.tree,newTree);return response({sha:commit});
    }
    if(p===base+'/git/refs'&&method==='POST'){assert.equal(body.sha,commit);assert(body.ref.startsWith('refs/heads/snowforge/'));return response({object:{sha:commit}});}
    if(p===base+'/pulls'&&method==='POST'){assert.equal(body.draft,true);assert.equal(body.base,'main');return response({number:1});}
    throw Error('Unexpected fixture request: '+method+' '+p);
  };
  t.after(()=>{globalThis.fetch=previous;});
  return calls;
}
function reset(){Object.assign(run,{outcome:'unknown',discovered:0,eligible:0,inspected:0,modelCalls:0,proposals:0,syntax:'unverified',writesEnabled:false});}
test('deterministic policy checks',()=>assert.equal(tests(),21));
test('Git blob integrity rejects mutated bytes, size and type',()=>{
  assert.equal(verifiedBlob(file,entry),source);
  assert.equal(verifiedBlob({...file,size:1},entry),null);
  assert.equal(verifiedBlob({...file,content:Buffer.from('wrong').toString('base64')},entry),null);
  assert.equal(verifiedBlob({...file,type:'symlink'},entry),null);
});
test('exact tree traversal refuses a symlink',async t=>{
  withEnv(t);mock(t,{symlink:true});assert.equal(await exactFile(base,root,'src/example.js'),null);
});
test('dry run has zero GitHub mutation requests',async t=>{
  reset();withEnv(t);const calls=mock(t);await main();
  assert.equal(run.outcome,'dry_run');
  assert.equal(calls.filter(c=>c.method==='POST'&&c.p.startsWith('/repos/')).length,0);
  assert.equal(run.modelCalls,1);
});
test('private target is never sent to model from public controller',async t=>{
  reset();withEnv(t,true);const calls=mock(t,{private:true});await main();
  assert.equal(run.outcome,'no_eligible');assert.equal(calls.filter(c=>c.p==='/v1/responses').length,0);
});
test('unsafe proposal is rejected before mutation',async t=>{
  reset();withEnv(t,true);const calls=mock(t,{bad:true});await main();
  assert.equal(run.outcome,'no_safe_change');assert.equal(calls.filter(c=>c.method==='POST'&&c.p.startsWith('/repos/')).length,0);
});
test('approved proposal creates tree then commit then ref then draft PR',async t=>{
  reset();withEnv(t,true);const calls=mock(t);await main();
  assert.equal(run.outcome,'draft_created');
  assert.deepEqual(calls.filter(c=>c.method==='POST'&&c.p.startsWith('/repos/')).map(c=>c.p),[base+'/git/trees',base+'/git/commits',base+'/git/refs',base+'/pulls']);
});
