import {test} from 'node:test'; import assert from 'node:assert/strict';
import {stepPanelMemory,intendPanel,prunePanels,herdrPanels} from '../mods/lazuli/core/panel-memory.js';
const deepFreeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.freeze(x); for(const v of Object.values(x)) deepFreeze(v);} return x;};
const CHILDREN=Object.freeze(['review','files','changes','tree']);
const FRESH=Object.freeze({space:null,pending:null}); // no `intent` key: read as intent null
// One step with frozen arguments, as sys/panel-memory.js calls it on each render.
const step=(state,input)=>stepPanelMemory(deepFreeze(state),deepFreeze({children:CHILDREN,...input}));
// Seen space A at t=0 with the panel showing `shown` and nothing to save.
const onA=(shown,stored)=>{const r=step(FRESH,{space:'A',shown,stored,now:0}); return r.state;};

test('first space: no command (the saved layout clicks decide), then the shown panel is saved',()=>{
 const r=step(FRESH,{space:'A',shown:'files',stored:{B:'tree'},now:0});
 assert.equal(r.command,null); assert.deepEqual(r.save,{B:'tree',A:'files'}); assert.equal(r.state.space,'A'); assert.ok(!r.state.pending); assert.equal(r.state.intent,null,'every returned state carries intent');
 const closed=step(FRESH,{space:'A',shown:null,stored:{A:'review'},now:0});
 assert.equal(closed.command,null,'first space never restores'); assert.deepEqual(closed.save,{A:null});
 const same=step(FRESH,{space:'A',shown:'files',stored:{A:'files'},now:0});
 assert.equal(same.command,null); assert.equal(same.save,null,'already stored');
});

test('switching spaces restores the stored panel: show, hide, and a value not in children closes',()=>{
 const s=onA('files',{A:'files'});
 const show=step(s,{space:'B',shown:'files',stored:{A:'files',B:'changes'},now:10});
 assert.deepEqual(show.command,{kind:'show',child:'changes'}); assert.equal(show.save,null,'no save while the restore is pending'); assert.equal(show.state.space,'B'); assert.ok(show.state.pending);
 const hide=step(s,{space:'B',shown:'files',stored:{A:'files',B:null},now:10});
 assert.deepEqual(hide.command,{kind:'hide'}); assert.equal(hide.save,null);
 const plan=step(s,{space:'B',shown:'files',stored:{A:'files',B:'plan'},now:10});
 assert.deepEqual(plan.command,{kind:'hide'},'"plan" is not a child: close');
 const open=step(onA(null,{A:null}),{space:'B',shown:null,stored:{A:null,B:'tree'},now:10});
 assert.deepEqual(open.command,{kind:'show',child:'tree'});
 const already=step(s,{space:'B',shown:'files',stored:{A:'files',B:'files'},now:10});
 assert.equal(already.command,null,'the panel already shows what B stored'); assert.equal(already.save,null);
});

test('pending: waits for the restore, clears on arrival, and saves the current state after 1000 ms',()=>{
 const stored={A:'files',B:'changes'};
 const sw=step(onA('files',{A:'files'}),{space:'B',shown:'files',stored,now:1000});
 assert.deepEqual(sw.command,{kind:'show',child:'changes'});
 // Commands not landed yet: nothing saved, nothing re-sent.
 const wait=step(sw.state,{space:'B',shown:'files',stored,now:1500});
 assert.equal(wait.command,null); assert.equal(wait.save,null); assert.ok(wait.state.pending);
 const late=step(sw.state,{space:'B',shown:'files',stored,now:1999});
 assert.equal(late.save,null,'still pending at +999 ms'); assert.ok(late.state.pending);
 // Arrival: pending clears; the restored value is already stored.
 const arrived=step(wait.state,{space:'B',shown:'changes',stored,now:1600});
 assert.equal(arrived.command,null); assert.equal(arrived.save,null); assert.ok(!arrived.state.pending);
 const next=step(arrived.state,{space:'B',shown:'tree',stored,now:1700});
 assert.deepEqual(next.save,{A:'files',B:'tree'},'a change after arrival saves at once');
 // Time-out: the restore never showed; the panel as it is now is saved.
 const timeout=step(wait.state,{space:'B',shown:'files',stored,now:2001});
 assert.equal(timeout.command,null); assert.deepEqual(timeout.save,{A:'files',B:'files'}); assert.ok(!timeout.state.pending);
});

test('same space: opening and closing are saved; no space does nothing; inputs stay unchanged',()=>{
 const s=onA(null,{A:null});
 const opened=step(s,{space:'A',shown:'files',stored:{A:null,B:'tree'},now:5});
 assert.equal(opened.command,null); assert.deepEqual(opened.save,{A:'files',B:'tree'});
 const closed=step(opened.state,{space:'A',shown:null,stored:{A:'files',B:'tree'},now:6});
 assert.equal(closed.command,null); assert.deepEqual(closed.save,{A:null,B:'tree'});
 const steady=step(closed.state,{space:'A',shown:null,stored:{A:null,B:'tree'},now:7});
 assert.equal(steady.command,null); assert.equal(steady.save,null);
 for(const state of [FRESH,s]){
  const none=step(state,{space:null,shown:'files',stored:{A:'tree'},now:8});
  assert.equal(none.command,null); assert.equal(none.save,null); assert.deepEqual(none.state,{...state,intent:null});
 }
 // Frozen arguments (step() freezes them) are never written: compare with copies taken before.
 const state={space:'A',pending:null}, input={space:'B',shown:'files',stored:{A:'files',B:'changes'},children:[...CHILDREN],now:9};
 const before=JSON.parse(JSON.stringify({state,input}));
 const r=stepPanelMemory(deepFreeze(state),deepFreeze(input));
 assert.deepEqual(JSON.parse(JSON.stringify({state,input})),before); assert.notEqual(r.state,state);
 const saved=stepPanelMemory(deepFreeze({space:'A',pending:null}),deepFreeze({space:'A',shown:'tree',stored:{A:'files'},children:[...CHILDREN],now:9}));
 assert.deepEqual(saved.save,{A:'tree'});
});

test('intendPanel: records {want, until: now + 1000}, keeps space and pending, never mutates',()=>{
 const s=onA('files',{A:'files'});
 assert.deepEqual(intendPanel(s,'tree',1000),{space:'A',pending:s.pending,intent:{want:'tree',until:2000}});
 const pending=deepFreeze({space:'B',pending:{want:'changes',until:1500},intent:null});
 assert.deepEqual(intendPanel(pending,null,1200),{space:'B',pending:{want:'changes',until:1500},intent:{want:null,until:2200}});
 for(const bad of [null,undefined,'x',42]) assert.deepEqual(intendPanel(bad,'files',5),{space:null,pending:null,intent:{want:'files',until:1005}},String(bad));
 const state={space:'A',pending:null,intent:null}, before=JSON.parse(JSON.stringify(state));
 const r=intendPanel(deepFreeze(state),'tree',0); assert.deepEqual(state,before); assert.notEqual(r,state);
 // The first space seen consumes an active intent with no command.
 const first=step(intendPanel(FRESH,'tree',0),{space:'A',shown:'files',stored:{A:'review'},now:10});
 assert.equal(first.command,null); assert.equal(first.state.intent,null);
 // Same space: an active intent is carried unchanged; an expired one becomes null.
 const kept=step(intendPanel(s,'tree',1000),{space:'A',shown:'files',stored:{A:'files'},now:1999});
 assert.deepEqual(kept.state.intent,{want:'tree',until:2000});
 const gone=step(intendPanel(s,'tree',1000),{space:'A',shown:'files',stored:{A:'files'},now:2000});
 assert.equal(gone.state.intent,null);
});

test('explicit open across a switch: the shown panel is saved for the new space, no restore',()=>{
 const intended=intendPanel(onA('files',{A:'files'}),'tree',1000);
 const r=step(intended,{space:'B',shown:'tree',stored:{A:'files',B:'files'},now:1100});
 assert.equal(r.command,null); assert.deepEqual(r.save,{A:'files',B:'tree'}); assert.equal(r.state.space,'B'); assert.equal(r.state.intent,null);
});

test('explicit open before the panel shows: waits, then saves when it arrives',()=>{
 const stored={A:'files',B:'files'};
 const intended=intendPanel(onA('files',{A:'files'}),'tree',1000);
 const wait=step(intended,{space:'B',shown:'files',stored,now:1100});
 assert.equal(wait.command,null,'no restore of B:"files"'); assert.equal(wait.save,null,'waiting for tree'); assert.ok(wait.state.pending); assert.equal(wait.state.intent,null);
 const arrived=step(wait.state,{space:'B',shown:'tree',stored,now:1200});
 assert.equal(arrived.command,null); assert.deepEqual(arrived.save,{A:'files',B:'tree'}); assert.ok(!arrived.state.pending);
});

test('late space update: the intent survives a step in the old space and applies to the switch',()=>{
 const intended=intendPanel(onA('files',{A:'files'}),'tree',1000);
 const old=step(intended,{space:'A',shown:'tree',stored:{A:'files',B:'files'},now:1050});
 assert.equal(old.command,null); assert.deepEqual(old.save,{A:'tree',B:'files'}); assert.deepEqual(old.state.intent,{want:'tree',until:2000});
 const r=step(old.state,{space:'B',shown:'tree',stored:{A:'tree',B:'files'},now:1100});
 assert.equal(r.command,null); assert.deepEqual(r.save,{A:'tree',B:'tree'});
});

test('expired intent: a switch restores the stored panel as before',()=>{
 const intended=intendPanel(onA('files',{A:'files'}),'tree',0);
 const r=step(intended,{space:'B',shown:'tree',stored:{A:'files',B:'files'},now:1000});
 assert.deepEqual(r.command,{kind:'show',child:'files'}); assert.equal(r.state.intent,null);
});

test('kept choice: a stored panel missing from this composition is not overwritten by a closed panel',()=>{
 const r=step(onA(null,{A:null}),{space:'A',shown:null,stored:{A:'plan'},now:5});
 assert.equal(r.command,null); assert.equal(r.save,null);
});

test('prunePanels: stale ids leave only when their machine is ready; safe on odd input',()=>{
 const live='sp'+'1'.repeat(32), local='sp'+'2'.repeat(32), remote='box/sp'+'3'.repeat(32), remoteLive='box/sp'+'4'.repeat(32);
 const stored=deepFreeze({[live]:'files',[local]:'tree',[remote]:null,[remoteLive]:'review'}); const ids=deepFreeze([live,remoteLive]);
 const before=JSON.parse(JSON.stringify(stored));
 const all=prunePanels(stored,ids,()=>true);
 assert.deepEqual(all,{map:{[live]:'files',[remoteLive]:'review'},changed:true});
 const localOnly=prunePanels(stored,ids,m=>m===null);
 assert.deepEqual(localOnly,{map:{[live]:'files',[remote]:null,[remoteLive]:'review'},changed:true},'local stale removed, remote kept');
 const none=prunePanels(stored,ids,()=>false);
 assert.deepEqual(none,{map:before,changed:false},'local kept when ready(null) is false');
 const boxOnly=prunePanels(stored,ids,m=>m==='box');
 assert.deepEqual(boxOnly,{map:{[live]:'files',[local]:'tree',[remoteLive]:'review'},changed:true},'remote stale removed only when box is ready');
 assert.deepEqual(prunePanels(stored,[],()=>true),{map:before,changed:false},'no spaces: nothing deleted');
 for(const bad of [null,undefined,'x',42]) assert.deepEqual(prunePanels(bad,ids,()=>true),{map:{},changed:false},String(bad));
 assert.deepEqual(stored,before,'frozen input unchanged'); assert.notEqual(all.map,stored);
 assert.deepEqual(prunePanels(deepFreeze(all.map),ids,()=>true),{map:all.map,changed:false},'second run: no change');
});

test('herdrPanels: drops lazuli-owned entries from Herdr\'s panel list, keeps order and others; null when nothing goes',()=>{
 const list=deepFreeze(['files','changes','review','tree','plan']);
 assert.deepEqual(herdrPanels(list,deepFreeze(['review','tree','plan'])),['files','changes']);
 assert.deepEqual(herdrPanels(list,deepFreeze(['review','tree'])),['files','changes','plan']);
 assert.deepEqual(herdrPanels(deepFreeze(['files','other','review']),deepFreeze(['review','tree'])),['files','other'],'an unknown mod\'s entry stays');
 assert.equal(herdrPanels(deepFreeze(['files','changes']),deepFreeze(['review','tree'])),null,'nothing to remove');
 for(const bad of [null,undefined,'files',{}]) assert.equal(herdrPanels(bad,deepFreeze(['review','tree'])),null,String(bad));
 const input=['files','review','changes'], own=['review'], before=JSON.parse(JSON.stringify({input,own}));
 const r=herdrPanels(deepFreeze(input),deepFreeze(own));
 assert.deepEqual(r,['files','changes']); assert.deepEqual({input,own},before,'frozen inputs unchanged'); assert.notEqual(r,input);
});

test('children declared by another mod (live stack ids) are restored per space and herdrPanels takes the live ids as the own list',()=>{
 const kids=deepFreeze([...CHILDREN,'plan']), stored=deepFreeze({A:'files',B:'plan'});
 const r=stepPanelMemory(deepFreeze({space:'A',pending:null}),deepFreeze({children:kids,space:'B',shown:'files',stored,now:0}));
 assert.deepEqual(r.command,{kind:'show',child:'plan'},'switch restores the extension child');
 // Same entry with the child gone from the live stack: the panel closes, and the saved value is kept for a layout that has it.
 const gone=stepPanelMemory(deepFreeze({space:'A',pending:null}),deepFreeze({children:CHILDREN,space:'B',shown:'files',stored,now:0}));
 assert.deepEqual(gone.command,{kind:'hide'});
 const kept=stepPanelMemory(deepFreeze({space:'B',pending:null}),deepFreeze({children:CHILDREN,space:'B',shown:null,stored,now:5000}));
 assert.equal(kept.save,null,'a hidden panel does not overwrite a saved child missing from children');
 const saved=stepPanelMemory(deepFreeze({space:'B',pending:null}),deepFreeze({children:kids,space:'B',shown:'plan',stored:{B:'files'},now:0}));
 assert.deepEqual(saved.save,{B:'plan'},'an open extension child is remembered');
 const own=deepFreeze(kids.filter(p=>p!=='files'&&p!=='changes')); // as sys/panel-memory.js builds it: PANELS ∪ live ids, minus Herdr's own files and changes
 assert.deepEqual(herdrPanels(deepFreeze(['files','plan','other']),own),['files','other'],'files stays (Herdr\'s own panel); the extension entry and lazuli names go');
});
