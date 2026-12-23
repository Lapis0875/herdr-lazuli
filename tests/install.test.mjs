import {chmod} from 'node:fs/promises';
import {test} from 'node:test'; import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,readdir,stat,mkdir} from 'node:fs/promises'; import {tmpdir} from 'node:os'; import {join} from 'node:path'; import {spawnSync} from 'node:child_process';
import {mergeLayout,mergeKeys} from '../scripts/install.mjs';
const deepFreeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.freeze(x); for(const v of Object.values(x)) deepFreeze(v);} return x;};
const clone=x=>JSON.parse(JSON.stringify(x));
const blk=(id,mod='lazuli',props={view:id})=>({id,type:'block',content:{mod,props}});
const layoutOf=(bodyKids,floating)=>({id:'lazuli',type:'column',theme:{light:'a',dark:'b'},...(floating?{floating}:{}),children:[{id:'body',type:'row',children:[{id:'panel',type:'column',children:[{id:'panel-body',type:'stack',active:'files',children:bodyKids}]},blk('status')]}]});
const bodyOf=l=>{let f=null; (function w(x){if(!x||typeof x!=='object'||f)return; if(!Array.isArray(x)&&x.id==='panel-body'){f=x;return;} for(const v of Object.values(x))w(v);})(l); return f;};
const ids=l=>bodyOf(l).children.map(c=>c.id);
const REPO=['review','files','changes','tree'].map(i=>blk(i));
const plan=blk('plan','lazuli-plan',{view:'plan',panel:{icon:'route',label:{en:'Plan',ko:'계획'},key:'⌘5'}});

test('mergeLayout: a foreign panel-body child stays right after the child it followed',()=>{
 const repo=deepFreeze(layoutOf(REPO)), installed=deepFreeze(layoutOf([...REPO.slice(0,4),plan]));
 const m=mergeLayout(repo,installed); assert.deepEqual(ids(m),['review','files','changes','tree','plan']);
 assert.deepEqual(bodyOf(m).children[4],plan,'the foreign node is kept whole');
 const mid=mergeLayout(repo,deepFreeze(layoutOf([REPO[0],REPO[1],plan,REPO[2],REPO[3]]))); assert.deepEqual(ids(mid),['review','files','plan','changes','tree'],'after its own predecessor, not at the end');
 const first=mergeLayout(repo,deepFreeze(layoutOf([plan,...REPO]))); assert.ok(ids(first).includes('plan')); assert.deepEqual(ids(first).filter(i=>i!=='plan'),['review','files','changes','tree']);
});

test('mergeLayout: a foreign child whose predecessor is gone is appended; several keep their relative order',()=>{
 const gone=blk('gone','x',{}), a=blk('aa','m',{}), b=blk('bb','m',{}), c=blk('cc','m',{});
 const repo=deepFreeze(layoutOf(REPO));
 // A foreign predecessor is itself kept, so the next foreign child follows it.
 const chain=mergeLayout(repo,deepFreeze(layoutOf([...REPO,gone,a,b]))); assert.deepEqual(ids(chain),['review','files','changes','tree','gone','aa','bb']);
 // A predecessor without a string id cannot be found in the result: the child is appended.
 const lost=mergeLayout(repo,deepFreeze(layoutOf([REPO[0],{type:'block'},a]))); assert.deepEqual(ids(lost).filter(i=>i!==undefined),['review','files','changes','tree','aa']);
 const two=mergeLayout(repo,deepFreeze(layoutOf([a,b,c]))); assert.deepEqual(ids(two).filter(i=>['aa','bb','cc'].includes(i)),['aa','bb','cc'],'relative order kept');
 assert.deepEqual(ids(two).slice(0,4),['review','files','changes','tree']);
});

test('mergeLayout: repo children keep the repo order and content; repo-only children are present',()=>{
 const repoKids=[...REPO,blk('new-in-repo')], repo=deepFreeze(layoutOf(repoKids));
 const installed=deepFreeze(layoutOf([REPO[3],REPO[1],{...REPO[0],content:{mod:'lazuli',props:{view:'review',stale:true}}},plan]));
 const m=mergeLayout(repo,installed);
 assert.deepEqual(ids(m).filter(i=>i!=='plan'),['review','files','changes','tree','new-in-repo'],'repo order wins over the installed order');
 assert.deepEqual(bodyOf(m).children.find(c=>c.id==='review'),REPO[0],'the repo copy of a shared child wins');
 assert.deepEqual(bodyOf(m).children.find(c=>c.id==='new-in-repo'),repoKids[4]);
 assert.equal(bodyOf(m).active,'files','other stack fields come from the repo');
 assert.equal(m.theme.light,'a');
});

test('mergeLayout: foreign root floating entries are kept, repo ones are not duplicated',()=>{
 const q={id:'queue',content:{mod:'lazuli',props:{view:'queue'}},edge:'right'}, f1={id:'plan-window',content:{mod:'lazuli-plan',props:{view:'plan'}},edge:'left'}, f2={id:'other',content:{mod:'o'}};
 const repo=deepFreeze(layoutOf(REPO,[q])), installed=deepFreeze(layoutOf(REPO,[{...q,edge:'left'},f1,f2]));
 const m=mergeLayout(repo,installed); assert.deepEqual(m.floating,[q,f1,f2],'repo entry first and unchanged; foreign entries appended in order');
 const noRepoFloat=mergeLayout(deepFreeze(layoutOf(REPO)),deepFreeze(layoutOf(REPO,[f1]))); assert.deepEqual(noRepoFloat.floating,[f1]);
 const noInstFloat=mergeLayout(repo,deepFreeze(layoutOf(REPO))); assert.deepEqual(noInstFloat.floating,[q]);
});

test('mergeLayout: installed null or not an object, or without the parts, gives a copy of the repo layout',()=>{
 const repo=deepFreeze(layoutOf(REPO,[{id:'queue'}]));
 for(const bad of [null,undefined,'x',42,[],true,{},{id:'lazuli'},{children:'x'},{id:'lazuli',children:[{id:'panel-body'}]}]){
  const m=mergeLayout(repo,bad); assert.deepEqual(m,clone(repo),JSON.stringify(bad)); assert.notEqual(m,repo,'a copy');
  assert.notEqual(bodyOf(m),bodyOf(repo),'deep copy'); assert.notEqual(bodyOf(m).children,bodyOf(repo).children);
 }
});

test('mergeLayout: inputs are not mutated and the result shares nothing with them',()=>{
 const repo=layoutOf(REPO,[{id:'queue'}]), installed=layoutOf([...REPO,plan],[{id:'queue'},{id:'extra'}]), rb=JSON.stringify(repo), ib=JSON.stringify(installed);
 const m=mergeLayout(repo,installed); assert.equal(JSON.stringify(repo),rb); assert.equal(JSON.stringify(installed),ib);
 bodyOf(m).children.find(c=>c.id==='plan').content.props.panel.label.en='X'; m.floating.push({id:'z'}); bodyOf(m).children.push({id:'zz'});
 assert.equal(JSON.stringify(repo),rb); assert.equal(JSON.stringify(installed),ib,'editing the result leaves the foreign node of the input alone');
 assert.doesNotThrow(()=>mergeLayout(deepFreeze(layoutOf(REPO)),deepFreeze(layoutOf([...REPO,plan]))));
 const once=mergeLayout(repo,installed); assert.deepEqual(mergeLayout(repo,once),once,'idempotent');
});

test('mergeKeys: foreign keys stay, repo keys win, overridden is exact and in repo key order',()=>{
 const repo=deepFreeze({'layout:lazuli':{a:'lazuli.a',b:'lazuli.b',c:'lazuli.c',d:'lazuli.d'}});
 const installed=deepFreeze({'layout:lazuli':{z:'lazuli-plan.z','cmd-5':'lazuli.panel:plan',d:'old.d',b:'lazuli.b',a:'old.a'},'layout:other':{x:'other.x'},top:1});
 const r=mergeKeys(repo,installed);
 assert.deepEqual(r.keys['layout:lazuli'],{a:'lazuli.a',b:'lazuli.b',c:'lazuli.c',d:'lazuli.d',z:'lazuli-plan.z','cmd-5':'lazuli.panel:plan'});
 assert.deepEqual(r.overridden,[{key:'a',was:'old.a',now:'lazuli.a'},{key:'d',was:'old.d',now:'lazuli.d'}],'only differing keys present in both, in repo key order (a before d though installed lists d first)');
 assert.deepEqual(r.keys['layout:other'],{x:'other.x'}); assert.equal(r.keys.top,1);
 for(const k of Object.keys(repo['layout:lazuli'])) assert.equal(r.keys['layout:lazuli'][k],repo['layout:lazuli'][k],`repo wins ${k}`);
});

test('mergeKeys: identical keys report nothing; object-valued actions compare by value',()=>{
 const repo=deepFreeze({'layout:lazuli':{a:'lazuli.a',m:{command:'lazuli.m',when:'x'}}});
 const same=mergeKeys(repo,deepFreeze({'layout:lazuli':{a:'lazuli.a',m:{command:'lazuli.m',when:'x'}}})); assert.deepEqual(same.overridden,[]);
 const diff=mergeKeys(repo,deepFreeze({'layout:lazuli':{m:{command:'lazuli.m',when:'y'}}}));
 assert.equal(diff.overridden.length,1); assert.equal(diff.overridden[0].key,'m'); assert.deepEqual(diff.overridden[0].was,{command:'lazuli.m',when:'y'}); assert.deepEqual(diff.overridden[0].now,{command:'lazuli.m',when:'x'});
 assert.deepEqual(mergeKeys(repo,deepFreeze({'layout:lazuli':{}})).overridden,[]);
});

test('mergeKeys: non-object inputs, missing sections and no mutation',()=>{
 const repo=deepFreeze({'layout:lazuli':{a:'lazuli.a'}});
 for(const bad of [null,undefined,'x',42,[],true]) assert.deepEqual(mergeKeys(repo,bad),{keys:{'layout:lazuli':{a:'lazuli.a'}},overridden:[]},`installed ${JSON.stringify(bad)}`);
 assert.deepEqual(mergeKeys(repo,deepFreeze({'layout:other':{x:'y'}})),{keys:{'layout:other':{x:'y'},'layout:lazuli':{a:'lazuli.a'}},overridden:[]},'section absent in installed');
 for(const bad of [null,'x',[],7]) assert.deepEqual(mergeKeys(repo,deepFreeze({'layout:lazuli':bad,k:1})).keys,{'layout:lazuli':{a:'lazuli.a'},k:1},`installed section ${JSON.stringify(bad)}`);
 const noRepoSection=mergeKeys(deepFreeze({}),deepFreeze({'layout:lazuli':{z:'z'}})); assert.deepEqual(noRepoSection.keys,{'layout:lazuli':{z:'z'}}); assert.deepEqual(noRepoSection.overridden,[]);
 assert.doesNotThrow(()=>mergeKeys(null,null)); assert.deepEqual(mergeKeys(null,null).overridden,[]);
 const i={'layout:lazuli':{z:'z'},o:{p:1}}, r0={'layout:lazuli':{a:'a'}}, ib=JSON.stringify(i), rb=JSON.stringify(r0);
 const out=mergeKeys(r0,i); out.keys['layout:lazuli'].q='q'; out.keys.o.p=2; assert.equal(JSON.stringify(i),ib); assert.equal(JSON.stringify(r0),rb);
 const again=mergeKeys(r0,out.keys); assert.deepEqual(again.keys,out.keys,'idempotent'); assert.deepEqual(again.overridden,[]);
});

// CLI: against this repo's working tree and temp dirs only.
const ROOT=new URL('..',import.meta.url).pathname, SCRIPT=join(ROOT,'scripts','install.mjs');
const exists=async p=>{try{await stat(p);return true;}catch{return false;}};
const walk=async(dir,base=dir)=>{const out=[]; if(!await exists(dir))return out; for(const e of await readdir(dir,{withFileTypes:true})){const p=join(dir,e.name); if(e.isDirectory())out.push(...await walk(p,base)); else out.push(p.slice(base.length+1));} return out.sort();};
const readJson=async p=>JSON.parse(await readFile(p,'utf8'));
const sandbox=async()=>{const dir=await mkdtemp(join(tmpdir(),'lazuli-install-')); const app=join(dir,'app'), backups=join(dir,'backups'), home=join(dir,'home'); await mkdir(home); return {dir,app,backups,home};};
const run=(sb,...args)=>spawnSync(process.execPath,[SCRIPT,'--worktree','--app',sb.app,'--no-check',...args],{cwd:ROOT,encoding:'utf8',timeout:120000,env:{...process.env,HOME:sb.home,USERPROFILE:sb.home,HERDR_APP_HOME:sb.app,LAZULI_BACKUP_DIR:sb.backups,XDG_CACHE_HOME:join(sb.home,'.cache')}});

test('CLI: first run without keys.json installs mod, layout and themes, skips keys (not created, stdout mentions keys.json); nothing lands under app/mods but lazuli',async()=>{
 const sb=await sandbox();
 try{
  const r=run(sb); assert.equal(r.status,0,r.stderr+r.stdout);
  assert.ok(await exists(join(sb.app,'mods/lazuli/core/panel-ext.js')),'panel-ext.js copied'); assert.ok(await exists(join(sb.app,'mods/lazuli/main.js')));
  assert.ok(!await exists(join(sb.app,'mods/lazuli/gpui-kit.d.ts'))&&!await exists(join(sb.app,'mods/lazuli/.DS_Store')),'ignored files are not copied');
  assert.deepEqual(await readdir(join(sb.app,'mods')),['lazuli'],'no staging or backup folder under app/mods');
  const layout=await readJson(join(sb.app,'layouts/lazuli.json')), repoLayout=await readJson(join(ROOT,'layouts/lazuli.json')); assert.deepEqual(layout,mergeLayout(repoLayout,null));
  assert.ok(await exists(join(sb.app,'layouts/lazuli.svg')));
  for(const t of ['lazuli-light','lazuli-dark']) assert.deepEqual(await readJson(join(sb.app,`themes/${t}.json`)),await readJson(join(ROOT,`themes/${t}.json`)),t);
  assert.ok(!await exists(join(sb.app,'keys.json')),'keys.json is not created'); assert.ok(r.stdout.includes('keys.json'),'a note mentions keys.json');
  assert.equal((await readFile(join(sb.app,'mods/lazuli/core/panel-ext.js'),'utf8')),await readFile(join(ROOT,'mods/lazuli/core/panel-ext.js'),'utf8'),'byte-identical to the working tree');
 }finally{await rm(sb.dir,{recursive:true,force:true});}
});

test('CLI: with an existing keys.json, a first run merges it (repo keys win, foreign kept)',async()=>{
 const sb=await sandbox();
 try{
  await mkdir(sb.app,{recursive:true}); const repoKeys=await readJson(join(ROOT,'keys.json')), first=Object.keys(repoKeys['layout:lazuli'])[0];
  await writeFile(join(sb.app,'keys.json'),JSON.stringify({'layout:lazuli':{mine:'foreign.x',[first]:'old.y'},'layout:foreign':{f:'foreign.f'}}));
  const r=run(sb); assert.equal(r.status,0,r.stderr+r.stdout); const k=await readJson(join(sb.app,'keys.json'));
  assert.equal(k['layout:lazuli'].mine,'foreign.x'); assert.equal(k['layout:lazuli'][first],repoKeys['layout:lazuli'][first]); assert.deepEqual(k['layout:foreign'],{f:'foreign.f'});
  for(const [key,action] of Object.entries(repoKeys['layout:lazuli'])) assert.deepEqual(k['layout:lazuli'][key],action,key);
 }finally{await rm(sb.dir,{recursive:true,force:true});}
});

test('mergeLayout: entries hosted by lazuli that the repo lacks are dropped; other hosts (or none) are kept',()=>{
 const repo=deepFreeze(layoutOf(REPO,[{id:'queue',content:{mod:'lazuli',props:{view:'queue'}}}]));
 const old=blk('old','lazuli',{view:'old'}), legacy={id:'plan',type:'block',content:{mod:'lazuli',props:{view:'plan'}}}, other=blk('ext','other-mod',{}), nomod={id:'nm',type:'block'};
 const m=mergeLayout(repo,deepFreeze(layoutOf([...REPO,old,legacy,other,nomod],[{id:'queue',content:{mod:'lazuli'}},{id:'old-float',content:{mod:'lazuli',props:{view:'x'}}},{id:'ext-float',content:{mod:'other-mod'}},{id:'bare-float'}])));
 assert.deepEqual(ids(m),['review','files','changes','tree','ext','nm'],'retired lazuli children (incl. legacy plan) gone');
 assert.deepEqual(m.floating.map(f=>f.id),['queue','ext-float','bare-float']);
 // A renamed lazuli child leaves only the repo's new id.
 const renamed=mergeLayout(deepFreeze(layoutOf([...REPO,blk('new-name')])),deepFreeze(layoutOf([...REPO,blk('old-name')])));
 assert.deepEqual(ids(renamed),['review','files','changes','tree','new-name']);
 // Same id hosted by lazuli in both: the repo copy wins.
 assert.deepEqual(ids(mergeLayout(repo,deepFreeze(layoutOf(REPO)))),['review','files','changes','tree']);
});

test('CLI: a second run keeps a foreign panel-body child, floating entry and key; repo keys win and are reported; a backup is made',async()=>{
 const sb=await sandbox();
 try{
  assert.equal(run(sb).status,0);
  const lp=join(sb.app,'layouts/lazuli.json'), kp=join(sb.app,'keys.json'), repoKeys=await readJson(join(ROOT,'keys.json'));
  const layout=await readJson(lp), body=bodyOf(layout), at=body.children.findIndex(c=>c.id==='tree'); assert.ok(at>=0,'repo layout has the tree child');
  body.children.splice(at+1,0,plan); (layout.floating??=[]).push({id:'foreign-float',content:{mod:'lazuli-plan',props:{view:'plan-window'}},edge:'left'});
  await writeFile(lp,JSON.stringify(layout,null,2));
  const keys=clone(repoKeys), anyKey=Object.keys(keys['layout:lazuli'])[0]; keys['layout:lazuli']['cmd-5']='lazuli.panel:plan'; keys['layout:lazuli'][anyKey]='something.else'; keys['layout:foreign']={f:'foreign.f'};
  await writeFile(kp,JSON.stringify(keys,null,2));
  await writeFile(join(sb.app,'mods/lazuli/stale-file.txt'),'old');
  const before=await walk(sb.backups);
  const r=run(sb); assert.equal(r.status,0,r.stderr+r.stdout);
  const after=await readJson(lp); assert.deepEqual(ids(after),[...ids(await readJson(join(ROOT,'layouts/lazuli.json'))).slice(0,at+1),'plan',...ids(await readJson(join(ROOT,'layouts/lazuli.json'))).slice(at+1)],'plan child kept right after tree');
  assert.deepEqual(bodyOf(after).children.find(c=>c.id==='plan'),plan); assert.ok(after.floating.some(f=>f.id==='foreign-float'),'foreign floating entry kept');
  const k=await readJson(kp); assert.equal(k['layout:lazuli']['cmd-5'],'lazuli.panel:plan','foreign key kept'); assert.deepEqual(k['layout:foreign'],{f:'foreign.f'});
  assert.equal(k['layout:lazuli'][anyKey],repoKeys['layout:lazuli'][anyKey],'repo key wins'); assert.ok(r.stdout.includes(anyKey),'the overridden key is printed');
  assert.ok(!await exists(join(sb.app,'mods/lazuli/stale-file.txt')),'the mod is replaced, not merged');
  assert.deepEqual(await readdir(join(sb.app,'mods')),['lazuli']);
  const files=await walk(sb.backups); assert.ok(files.length>before.length,'a backup was written'); assert.ok(files.some(f=>f.endsWith('mods/lazuli/stale-file.txt')),'the previous mod copy is in the backup');
  assert.ok(files.some(f=>f.endsWith('keys.json')),'keys.json backed up'); assert.ok(files.some(f=>f.endsWith('layouts/lazuli.json')),'layout backed up');
  assert.ok(!(await walk(sb.home)).length,'nothing written to the home dir');
  // A third run is stable: same layout and keys.
  const l2=await readFile(lp,'utf8'), k2=await readFile(kp,'utf8'); assert.equal(run(sb).status,0); assert.equal(await readFile(lp,'utf8'),l2); assert.deepEqual(await readJson(kp),JSON.parse(k2));
 }finally{await rm(sb.dir,{recursive:true,force:true});}
});

test('CLI: --dry-run writes nothing, on a fresh app dir and on an installed one',async()=>{
 const sb=await sandbox();
 try{
  const r=run(sb,'--dry-run'); assert.equal(r.status,0,r.stderr+r.stdout); assert.ok(r.stdout.trim().length>0,'it says what it would do');
  assert.deepEqual(await walk(sb.app),[],'fresh app untouched'); assert.ok(r.stdout.includes('keys.json'),'dry-run notes the skipped keys'); assert.deepEqual(await walk(sb.backups),[],'no backup'); assert.deepEqual(await walk(sb.home),[]);
  assert.equal(run(sb).status,0);
  const snap=async()=>{const o={}; for(const f of await walk(sb.app)) o[f]=await readFile(join(sb.app,f),'utf8'); return o;};
  await writeFile(join(sb.app,'keys.json'),JSON.stringify({'layout:lazuli':{'cmd-5':'lazuli.panel:plan',[Object.keys((await readJson(join(ROOT,'keys.json')))['layout:lazuli'])[0]]:'x.y'}}));
  const before=await snap(), backupsBefore=await walk(sb.backups);
  const d=run(sb,'--dry-run'); assert.equal(d.status,0,d.stderr+d.stdout);
  assert.deepEqual(await snap(),before,'installed app untouched'); assert.deepEqual(await walk(sb.backups),backupsBefore,'no new backup');
 }finally{await rm(sb.dir,{recursive:true,force:true});}
});

test('mergeLayout: a lazuli-hosted child the repo lacks is kept only with a valid panel declaration',()=>{
 const repo=deepFreeze(layoutOf(REPO));
 const decl=(id,panel)=>({id,type:'block',content:{mod:'lazuli',props:{view:'x',...(panel===undefined?{}:{panel})}}});
 const ext=decl('ext',{icon:'route',label:'Ext'}), legacy={id:'plan',type:'block',content:{mod:'lazuli',props:{view:'plan'}}}, other=blk('other-child','other-mod',{});
 // Kept at its place after its predecessor, even in the middle of the stack.
 const mid=mergeLayout(repo,deepFreeze(layoutOf([REPO[0],REPO[1],ext,REPO[2],REPO[3]]))); assert.deepEqual(ids(mid),['review','files','ext','changes','tree']);
 assert.deepEqual(bodyOf(mid).children.find(c=>c.id==='ext'),ext,'kept whole');
 // Invalid declarations are dropped.
 for(const [name,panel] of [['bad icon',{icon:'Bad Icon',label:'Ext'}],['no label',{icon:'route'}],['empty label',{icon:'route',label:''}],['no icon',{label:'Ext'}],['not an object',null],['string',"route"]]){
  assert.deepEqual(ids(mergeLayout(repo,deepFreeze(layoutOf([...REPO,decl('bad-one',panel)])))),['review','files','changes','tree'],name);
 }
 assert.deepEqual(ids(mergeLayout(repo,deepFreeze(layoutOf([...REPO,decl('Bad Id',{icon:'route',label:'Ext'})])))),['review','files','changes','tree'],'invalid id is dropped');
 // Legacy undeclared child dropped; other-mod child kept; all together keep their relative order.
 const all=mergeLayout(repo,deepFreeze(layoutOf([...REPO,legacy,ext,other]))); assert.deepEqual(ids(all),['review','files','changes','tree','ext','other-child']);
 // An other-mod child is kept even with an invalid panel prop.
 assert.deepEqual(ids(mergeLayout(repo,deepFreeze(layoutOf([...REPO,blk('om','other-mod',{panel:{icon:'Bad'}})])))),['review','files','changes','tree','om']);
});

test('mergeLayout: two installed panel-body children sharing an id the repo lacks keep only the first',()=>{
 const repo=deepFreeze(layoutOf(REPO)), first=blk('dup','m1',{v:1}), second=blk('dup','m2',{v:2});
 const m=mergeLayout(repo,deepFreeze(layoutOf([...REPO,first,second]))); assert.deepEqual(ids(m),['review','files','changes','tree','dup']);
 assert.deepEqual(bodyOf(m).children.find(c=>c.id==='dup'),first);
});

test('CLI: a replaced installed file keeps its mode (0o664 stays 0o664)',{skip:process.platform==='win32'},async()=>{
 const sb=await sandbox();
 try{
  assert.equal(run(sb).status,0); const lp=join(sb.app,'layouts/lazuli.json');
  const seeded=await readJson(lp); bodyOf(seeded).children.push({id:'old',type:'block',content:{mod:'lazuli',props:{view:'x'}}});
  await writeFile(lp,JSON.stringify(seeded,null,2)); await chmod(lp,0o664); assert.equal((await stat(lp)).mode&0o777,0o664);
  const r=run(sb); assert.equal(r.status,0,r.stderr+r.stdout);
  assert.ok(!ids(await readJson(lp)).includes('old'),'the file was rewritten (retired child dropped)');
  assert.equal((await stat(lp)).mode&0o777,0o664,'mode preserved after the file was replaced');
 }finally{await rm(sb.dir,{recursive:true,force:true});}
});
