function regularFile(entry) {
  return entry && entry.type === 'blob' && entry.mode === '100644' && /^[a-f0-9]{40}$/.test(entry.sha);
}

function addedLines(before,after) {
  const counts=new Map();
  for(const line of before.split('\n')) counts.set(line,(counts.get(line)||0)+1);
  return after.split('\n').filter(line=>{const n=counts.get(line)||0;if(n){counts.set(line,n-1);return false;}return true;});
}

function riskyAddition(before,after) {
  const deny=/(?:\b(?:eval|exec|execSync|spawn|spawnSync|WebSocket|XMLHttpRequest|fetch|sendBeacon|Runtime\.getRuntime|ProcessBuilder|subprocess|os\.system|child_process|localStorage|sessionStorage|document\.cookie|innerHTML|outerHTML|insertAdjacentHTML|password|api[_-]?key|access[_-]?token|credential|authorization|permission|payment|billing|keystore)\b|https?:\/\/|<script\b|javascript:|\.env\b|process\.env\b|(?:import|require)\s*\(|__proto__|constructor\s*\[)/i;
  return addedLines(before,after).some(line=>deny.test(line)||/\bFunction\s*\(/.test(line));
}

function branchName(fileHash,baseSha) {
  if(!/^[a-f0-9]{16}$/.test(fileHash)||!/^[a-f0-9]{40}$/.test(baseSha)) throw new Error('Invalid branch identity');
  return 'snowforge/'+fileHash+'/'+baseSha;
}

function reportData({outcome='unknown',discovered=0,eligible=0,inspected=0,modelCalls=0,proposals=0,syntax='unverified',writesEnabled=false}={}) {
  const statuses=['unknown','setup_incomplete','no_eligible','no_safe_change','blocked','dry_run','draft_created','failed','no_available_target','orphan_branch'];
  const safeCount=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000?n:0;
  return {schema:1,outcome:statuses.includes(outcome)?outcome:'unknown',discovered:safeCount(discovered),eligible:safeCount(eligible),inspected:safeCount(inspected),modelCalls:safeCount(modelCalls),proposals:safeCount(proposals),syntax:['unverified','passed','failed'].includes(syntax)?syntax:'unverified',writesEnabled:writesEnabled===true};
}

function tests(){
  const cases=[
    ['regular file accepted',regularFile({type:'blob',mode:'100644',sha:'a'.repeat(40)})===true],
    ['symlink blocked',!regularFile({type:'blob',mode:'120000',sha:'a'.repeat(40)})],
    ['executable blocked',!regularFile({type:'blob',mode:'100755',sha:'a'.repeat(40)})],
    ['submodule blocked',!regularFile({type:'commit',mode:'160000',sha:'a'.repeat(40)})],
    ['malformed SHA blocked',!regularFile({type:'blob',mode:'100644',sha:'bad'})],
    ['ordinary fix accepted',!riskyAddition('return a','return a + 1')],
    ['ordinary JS declaration accepted',!riskyAddition('export function f(n){return n;}','export function f(n){return n * 2;}')],
    ['dynamic Function constructor blocked',riskyAddition('return a','return new Function(a)')],
    ['new eval blocked',riskyAddition('return a','return eval(a)')],
    ['new network blocked',riskyAddition('return a','return fetch(url)')],
    ['new external URL blocked',riskyAddition('return a','return "https://example.com"')],
    ['duplicate risky line blocked',riskyAddition('eval(a)','eval(a)\neval(a)')],
    ['unchanged risky line not newly introduced',!riskyAddition('fetch(url)\nreturn a','fetch(url)\nreturn b')],
    ['new DOM injection blocked',riskyAddition('el.textContent = a','el.innerHTML = a')],
    ['new dynamic require blocked',riskyAddition('x=1','x=require(name)')],
    ['full baseline in branch',branchName('b'.repeat(16),'a'.repeat(40))==='snowforge/'+'b'.repeat(16)+'/'+'a'.repeat(40)],
    ['report drops extra fields',!Object.hasOwn(reportData({privateRepo:'secret',outcome:'dry_run'}),'privateRepo')],
    ['report sanitizes outcome',reportData({outcome:'secret'}).outcome==='unknown'],
    ['report sanitizes counters',reportData({discovered:-5,eligible:Infinity}).discovered===0&&reportData({eligible:Infinity}).eligible===0],
    ['report uses strict write flag',reportData({writesEnabled:'true'}).writesEnabled===false]
  ];
  let invalid=false;try{branchName('x','y')}catch{invalid=true}cases.push(['invalid branch input rejected',invalid]);
  for(const [name,pass] of cases)if(!pass)throw new Error('Failed: '+name);
  return cases.length;
}

export { regularFile, riskyAddition, branchName, reportData, tests };
