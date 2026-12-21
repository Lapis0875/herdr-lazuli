import {test} from 'node:test'; import assert from 'node:assert/strict'; import {readFile} from 'node:fs/promises';
import {panelChildIds,panelExtensions,isPanelChild} from '../mods/lazuli/core/panel-ext.js';
const deepFreeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.freeze(x); for(const v of Object.values(x)) deepFreeze(v);} return x;};
const BUILTINS=Object.freeze(['review','files','changes','tree']);
// Nodes shaped as layouts/lazuli.json's panel-body children.
const block=(id,mod,props)=>({id,type:'block',content:{mod,props}});
const ext=(id,panel,mod='some-mod')=>block(id,mod,{view:'x',panel});
const body=(...children)=>({id:'panel-body',type:'stack',active:'files',children});
const OK={icon:'route',label:'Plan',key:'⌘5'};

test('panelChildIds: ids in stack order; children without a string id are skipped; junk gives []',()=>{
 assert.deepEqual(panelChildIds(body(block('review','lazuli',{}),block('files','lazuli',{}),block('plan','m',{}))),['review','files','plan']);
 assert.deepEqual(panelChildIds(body({id:'a'},{type:'block'},{id:7},null,'x',{id:'b'})),['a','b']);
 assert.deepEqual(panelChildIds(body()),[]); assert.deepEqual(panelChildIds({id:'panel-body'}),[]); assert.deepEqual(panelChildIds({children:'files'}),[]);
 for(const bad of [null,undefined,'x',42,[],true]) assert.deepEqual(panelChildIds(bad),[],String(bad));
 assert.deepEqual(panelChildIds(deepFreeze(body(block('files','lazuli',{})))),['files'],'frozen input');
});

test('panelChildIds on the shipped layout: the four built-in panels in order',async()=>{
 const layout=JSON.parse(await readFile(new URL('../layouts/lazuli.json',import.meta.url),'utf8'));
 let found=null; (function walk(x){if(!x||typeof x!=='object'||found)return; if(!Array.isArray(x)&&x.id==='panel-body'){found=x;return;} for(const v of Object.values(x))walk(v);})(layout);
 assert.ok(found,'panel-body exists'); assert.deepEqual(panelChildIds(found).slice(0,4),[...BUILTINS]);
 // Nothing in the shipped layout is an extension: only other mods' installers add them.
 assert.deepEqual(panelExtensions(found,BUILTINS,'en'),[]);
});

test('panelExtensions: a valid declaration gives {id, mod, icon, label, key}',()=>{
 const r=panelExtensions(deepFreeze(body(ext('plan',OK,'lazuli-plan'))),BUILTINS,'en');
 assert.deepEqual(r,[{id:'plan',mod:'lazuli-plan',icon:'route',label:'Plan',key:'⌘5'}]);
});

test('panelExtensions: built-in ids are excluded even with a valid declaration',()=>{
 const b=deepFreeze(body(...BUILTINS.map(id=>ext(id,OK)),ext('plan',OK)));
 assert.deepEqual(panelExtensions(b,BUILTINS,'en').map(e=>e.id),['plan']);
 // The excluded list is the caller's: another list changes the outcome.
 assert.deepEqual(panelExtensions(b,['plan'],'en').map(e=>e.id),[...BUILTINS]);
 for(const none of [undefined,null,'review',{},42]) assert.deepEqual(panelExtensions(b,none,'en').map(e=>e.id),[...BUILTINS,'plan'],`builtins ${String(none)} = none`);
});

test('panelExtensions: id must match ^[a-z][a-z0-9-]*$',()=>{
 const good=['plan','a','a1','my-panel','x9-y'], bad=['Plan','1plan','-plan','plan_x','pl an','plan.x','','päneel','PLAN','plan:x'];
 const r=panelExtensions(deepFreeze(body(...[...good,...bad].map(id=>ext(id,OK)))),BUILTINS,'en');
 assert.deepEqual(r.map(e=>e.id),good);
 assert.deepEqual(panelExtensions(deepFreeze(body({type:'block',content:{mod:'m',props:{panel:OK}}},{id:5,content:{mod:'m',props:{panel:OK}}})),BUILTINS,'en'),[],'missing or non-string id');
});

test('panelExtensions: icon must be a lowercase-and-dash name',()=>{
 const icons=['route','a','list-tree','x2'], bad=['Route','list_tree','','a b','a.b',7,null,undefined,['route'],{}];
 const b=deepFreeze(body(...icons.map((icon,i)=>ext(`g${i}`,{...OK,icon})),...bad.map((icon,i)=>ext(`b${i}`,{...OK,icon}))));
 assert.deepEqual(panelExtensions(b,BUILTINS,'en').map(e=>e.icon),icons);
});

test('panelExtensions: label is a non-empty string or an object with a non-empty string en',()=>{
 const good=[['Plan','Plan'],[{en:'Plan'},'Plan'],[{en:'Plan',ko:'계획'},'Plan'],[{en:'Plan',fr:'Plan'},'Plan']];
 const bad=['',{},{ko:'계획'},{en:''},{en:7},{en:null},{en:['Plan']},null,undefined,7,['Plan'],true];
 const b=deepFreeze(body(...good.map(([label],i)=>ext(`g${i}`,{...OK,label})),...bad.map((label,i)=>ext(`b${i}`,{...OK,label}))));
 assert.deepEqual(panelExtensions(b,BUILTINS,'en').map(e=>e.label),good.map(g=>g[1]));
 assert.deepEqual(panelExtensions(b,BUILTINS,'en').map(e=>e.id),good.map((_,i)=>`g${i}`));
});

test('panelExtensions: an object label resolves by language, falling back to en',()=>{
 const label={en:'Plan',ko:'계획'}, b=deepFreeze(body(ext('plan',{...OK,label})));
 const at=lang=>panelExtensions(b,BUILTINS,lang)[0].label;
 assert.equal(at('en'),'Plan'); assert.equal(at('ko'),'계획');
 for(const other of ['fr','','EN',null,undefined,7,'__proto__','toString']) assert.equal(at(other),'Plan',`fallback for ${String(other)}`);
 // A language entry that is not a non-empty string falls back too.
 for(const ko of ['',null,7,{},['계획']]) assert.equal(panelExtensions(deepFreeze(body(ext('p',{...OK,label:{en:'Plan',ko}}))),BUILTINS,'ko')[0].label,'Plan',`ko ${JSON.stringify(ko)}`);
 // A plain string label is the same in every language.
 assert.equal(panelExtensions(deepFreeze(body(ext('p',{...OK,label:'Only'}))),BUILTINS,'ko')[0].label,'Only');
});

test('panelExtensions: key is a string, else null (an invalid key does not void the entry)',()=>{
 const key=k=>panelExtensions(deepFreeze(body(ext('p',{icon:'route',label:'P',...(k===undefined?{}:{key:k})}))),BUILTINS,'en');
 assert.equal(key('⌘5')[0].key,'⌘5'); assert.equal(key(undefined)[0].key,null);
 for(const bad of [5,null,true,{},['⌘5']]) assert.equal(key(bad)[0].key,null,JSON.stringify(bad));
 assert.doesNotThrow(()=>key(()=>1)); // not JSON, but must not throw either
});

test('panelExtensions: mod is content.mod when a string, else null',()=>{
 const withMod=mod=>({id:'p',type:'block',content:{mod,props:{panel:OK}}});
 assert.equal(panelExtensions(deepFreeze(body(withMod('lazuli-plan'))),BUILTINS,'en')[0].mod,'lazuli-plan');
 for(const bad of [7,null,undefined,{},['m']]) assert.equal(panelExtensions(deepFreeze(body(withMod(bad))),BUILTINS,'en')[0].mod,null,String(bad));
 assert.equal(panelExtensions(deepFreeze(body({id:'p',type:'block',content:{props:{panel:OK}}})),BUILTINS,'en')[0].mod,null,'no mod');
});

test('panelExtensions: undeclared or invalid panel props leave the child out',()=>{
 const b=deepFreeze(body(
  {id:'a',type:'block'},{id:'b',type:'block',content:null},{id:'c',type:'block',content:{mod:'m'}},{id:'d',type:'block',content:{mod:'m',props:null}},
  {id:'e',type:'block',content:{mod:'m',props:{}}},{id:'f',type:'block',content:{mod:'m',props:{panel:null}}},{id:'g',type:'block',content:{mod:'m',props:{panel:'route'}}},
  {id:'h',type:'block',content:{mod:'m',props:{panel:['route','Plan']}}},{id:'i',type:'block',content:{mod:'m',props:{panel:{icon:'route'}}}},{id:'j',type:'block',content:{mod:'m',props:{panel:{label:'P'}}}},
  null,'x',7,ext('ok',OK)));
 assert.deepEqual(panelExtensions(b,BUILTINS,'en').map(e=>e.id),['ok']);
});

test('panelExtensions: stack order is kept, not sorted, and valid entries survive invalid neighbours',()=>{
 const b=deepFreeze(body(ext('zeta',OK),ext('Bad',OK),ext('alpha',OK),ext('files',OK),ext('mid',{...OK,icon:'NO'}),ext('beta',OK)));
 assert.deepEqual(panelExtensions(b,BUILTINS,'en').map(e=>e.id),['zeta','alpha','beta']);
});

test('panelExtensions: a body that is not a stack object gives []; never throws on JSON-like input',()=>{
 for(const bad of [null,undefined,'x',42,true,[],[ext('p',OK)],{},{children:null},{children:{}},{children:'plan'},{children:42}]) assert.deepEqual(panelExtensions(bad,BUILTINS,'en'),[],JSON.stringify(bad));
 const junk=[null,undefined,0,'',[],{},{id:{}},{id:'a',content:[]},{id:'a',content:{props:[]}},{id:'a',content:{props:{panel:{icon:{},label:[],key:{}}}}}];
 assert.deepEqual(panelExtensions(body(...junk),BUILTINS,'en'),[]);
 assert.doesNotThrow(()=>panelExtensions(deepFreeze(JSON.parse(JSON.stringify(body(...junk,ext('p',OK))))),junk,junk));
 assert.doesNotThrow(()=>panelExtensions());
 assert.doesNotThrow(()=>panelChildIds());
});

test('panelExtensions: inputs are not mutated and the result does not alias the layout',()=>{
 const input=body(ext('plan',{icon:'route',label:{en:'Plan',ko:'계획'},key:'⌘5'},'lazuli-plan')), before=JSON.stringify(input), builtins=[...BUILTINS], bb=JSON.stringify(builtins);
 const r=panelExtensions(input,builtins,'ko');
 assert.equal(JSON.stringify(input),before); assert.equal(JSON.stringify(builtins),bb);
 assert.deepEqual(r,[{id:'plan',mod:'lazuli-plan',icon:'route',label:'계획',key:'⌘5'}]);
 r[0].label='changed'; assert.equal(JSON.stringify(input),before,'editing the result leaves the layout alone');
 assert.deepEqual(panelExtensions(deepFreeze(input),deepFreeze(builtins),'ko'),[{id:'plan',mod:'lazuli-plan',icon:'route',label:'계획',key:'⌘5'}],'frozen inputs work');
});

test('isPanelChild: a non-empty string that ids contains',()=>{
 const ids=['review','files','plan'];
 assert.equal(isPanelChild('plan',ids),true); assert.equal(isPanelChild('review',deepFreeze([...ids])),true);
 for(const arg of ['nope','','Plan','plan ','plan:x']) assert.equal(isPanelChild(arg,ids),false,JSON.stringify(arg));
 for(const arg of [null,undefined,7,{},['plan'],true]) assert.equal(isPanelChild(arg,ids),false,String(arg));
 assert.equal(isPanelChild('',['']),false,'an empty arg is never a child even if listed');
 for(const bad of [null,undefined,'plan',{plan:true},{length:1,0:'plan'},42]) assert.equal(isPanelChild('plan',bad),false,`ids ${JSON.stringify(bad)}`);
 assert.equal(isPanelChild('plan',[]),false);
 assert.equal(isPanelChild('plan',panelChildIds(body(ext('plan',OK)))),true,'composes with panelChildIds');
});
