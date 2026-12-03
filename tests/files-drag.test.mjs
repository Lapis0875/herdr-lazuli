import { test } from 'node:test';
import assert from 'node:assert/strict';
import {DRAG_PX,SPRING_MS,GHOST_OFFSET,ghostAt,startsDrag,placeKey,parentOf,dropInto,springFolder,dropVerdict,lifted,rowTint,topTint,movedTo,moveFailure} from '../mods/lazuli/core/files-drag.js';
import {moveRefusal} from '../mods/lazuli/core/paths.js';
import en from '../mods/lazuli/core/catalog/files.en.js';
import ko from '../mods/lazuli/core/catalog/files.ko.js';
const row=(path,dir=false,open=false)=>({kind:'row',path,dir,open});
test('startsDrag: DRAG_PX or more in a straight line, the boundary included; missing points never',()=>{
 assert.equal(DRAG_PX,4); assert.equal(SPRING_MS,700);
 const p={x:10,y:10};
 for(const [q,want] of [[{x:14,y:10},true],[{x:6,y:10},true],[{x:10,y:14},true],[{x:10,y:6},true],[{x:13,y:10},false],[{x:10,y:7},false],[{x:10,y:10},false],[{x:13,y:13},true],[{x:12,y:13},false],[{x:7,y:8},false],[{x:100,y:-50},true]]) assert.equal(startsDrag(p,q),want,JSON.stringify(q));
 for(const [a,b] of [[null,p],[p,null],[undefined,p],[p,undefined],[undefined,undefined]]) assert.equal(startsDrag(a,b),false);
 assert.equal(startsDrag(p,{x:16,y:18},10),true); assert.equal(startsDrag(p,{x:16,y:17},10),false); assert.equal(startsDrag(p,p,0),true); assert.equal(startsDrag(p,{x:11,y:10},1),true);
});
test('placeKey and parentOf',()=>{
 assert.equal(placeKey(row('a/b')),'row:a/b'); assert.equal(placeKey(row('root')),'row:root'); assert.equal(placeKey({kind:'root'}),':root'); assert.equal(placeKey({kind:'end'}),':end');
 assert.notEqual(placeKey(row('root')),placeKey({kind:'root'}));
 for(const [p,want] of [['a',''],['a/b','a'],['a/b/c.txt','a/b'],['',''],['.hidden',''],['a/.b','a']]) assert.equal(parentOf(p),want,p);
});
test('dropInto: a folder row, a file row\'s folder, the top level; never the dragged entry\'s own row',()=>{
 for(const drag of ['x.txt','a/x.txt','d']) {assert.equal(dropInto(drag,{kind:'root'}),''); assert.equal(dropInto(drag,{kind:'end'}),'');}
 assert.equal(dropInto('a/x.txt',row('a/x.txt')),null); assert.equal(dropInto('d',row('d',true)),null); assert.equal(dropInto('d',row('d',true,true)),null);
 assert.equal(dropInto('x.txt',row('b',true)),'b'); assert.equal(dropInto('x.txt',row('b/c',true,true)),'b/c');
 // Below the dragged folder still names a folder; the verdict refuses it.
 assert.equal(dropInto('a',row('a/b',true)),'a/b'); assert.equal(dropInto('a',row('a/f.txt')),'a'); assert.equal(dropInto('a',row('ab',true)),'ab');
 assert.equal(dropInto('a/x.txt',row('y.txt')),''); assert.equal(dropInto('a/x.txt',row('b/y.txt')),'b'); assert.equal(dropInto('a/x.txt',row('a/y.txt')),'a');
 for(const p of [null,undefined,{},{kind:'other'}]) assert.equal(dropInto('x',p),null,JSON.stringify(p));
});
test('springFolder: a closed folder\'s row, not the dragged one nor below it',()=>{
 assert.equal(springFolder('x.txt',row('b',true)),'b'); assert.equal(springFolder('x.txt',row('b/c',true)),'b/c'); assert.equal(springFolder('a/b',row('a',true)),'a');
 assert.equal(springFolder('x.txt',{kind:'row',path:'b',dir:true}),'b','open missing is closed');
 assert.equal(springFolder('x.txt',row('b',true,true)),null); assert.equal(springFolder('x.txt',row('y.txt')),null);
 for(const p of [{kind:'root'},{kind:'end'},null,undefined]) assert.equal(springFolder('x.txt',p),null);
 for(const p of ['a','a/b','a/b/c']) assert.equal(springFolder('a',row(p,true)),null,p);
 assert.equal(springFolder('a',row('ab',true)),'ab'); assert.equal(springFolder('a/b',row('a/bc',true)),'a/bc');
});
test('dropVerdict: moveRefusal\'s why; droppable when none, refused for inside and taken, neither for same',()=>{
 assert.equal(dropVerdict('a',null),null); assert.equal(dropVerdict('a',undefined),null); assert.equal(dropVerdict('a'),null);
 assert.deepEqual(dropVerdict('a/b.txt','c'),{into:'c',why:null,droppable:true,refused:false});
 assert.deepEqual(dropVerdict('a/b.txt',''),{into:'',why:null,droppable:true,refused:false});
 assert.deepEqual(dropVerdict('a/b.txt','a'),{into:'a',why:'same',droppable:false,refused:false});
 assert.deepEqual(dropVerdict('x',''),{into:'',why:'same',droppable:false,refused:false});
 assert.deepEqual(dropVerdict('a/b.txt','c',['b.txt']),{into:'c',why:'taken',droppable:false,refused:true});
 assert.deepEqual(dropVerdict('a/b.txt','',['x','b.txt']),{into:'',why:'taken',droppable:false,refused:true});
 assert.deepEqual(dropVerdict('a','a'),{into:'a',why:'inside',droppable:false,refused:true});
 assert.deepEqual(dropVerdict('a','a/b',['a']),{into:'a/b',why:'inside',droppable:false,refused:true});
 assert.deepEqual(dropVerdict('a','ab'),{into:'ab',why:null,droppable:true,refused:false});
 for(const names of [null,undefined,[],['B.txt']]) assert.deepEqual(dropVerdict('a/b.txt','c',names),{into:'c',why:null,droppable:true,refused:false},JSON.stringify(names));
 for(const [d,i,n] of [['a','a/b/c',null],['a/b','a',['b']],['a/b','',['b']],['a/b','c',['b']],['a','ab/c',['a']]]) assert.equal(dropVerdict(d,i,n).why,moveRefusal(d,i,n),`${d} -> ${i}`);
});
test('lifted: the dragged entry and everything under it, never a prefix sibling',()=>{
 for(const [p,l] of [['a','a'],['a/b','a'],['a/b/c','a'],['a/b','a/b']]) assert.equal(lifted(p,l),true,`${p} ${l}`);
 for(const [p,l] of [['ab','a'],['ab/c','a'],['a','a/b'],['b','a'],['a/bc','a/b']]) assert.equal(lifted(p,l),false,`${p} ${l}`);
 for(const l of [null,undefined,0,{}]) assert.equal(lifted('a',l),false,String(l));
});
test('rowTint and topTint: a droppable folder and the rows under it; the top level apart',()=>{
 const v=dropVerdict('x.txt','b');
 assert.equal(rowTint('b',v),'into'); assert.equal(rowTint('b/c',v),'under'); assert.equal(rowTint('b/c/d.txt',v),'under');
 for(const p of ['bc','bc/d','a','','x.txt']) assert.equal(rowTint(p,v),null,p);
 for(const p of ['b','b/c']) for(const w of [null,undefined,dropVerdict('b/x','b'),dropVerdict('x','b',['x']),dropVerdict('b','b/c')]) assert.equal(rowTint(p,w),null,`${p} ${JSON.stringify(w)}`);
 const top=dropVerdict('a/x.txt','');
 for(const p of ['a','a/x.txt','b','']) assert.equal(rowTint(p,top),null,p);
 assert.equal(topTint(top),true);
 for(const w of [null,undefined,v,dropVerdict('x',''),dropVerdict('a/x','',['x'])]) assert.equal(topTint(w),false,JSON.stringify(w));
});
test('movedTo: the name kept, at the top level or in a folder',()=>{
 for(const [p,i,want] of [['x.txt','','x.txt'],['a/x.txt','','x.txt'],['a/b/c','','c'],['a/x.txt','b','b/x.txt'],['a/b/c','d/e','d/e/c'],['x','a','a/x'],['.h','a','a/.h']]) assert.equal(movedTo(p,i),want,`${p} -> ${i}`);
});
test('moveFailure: taken, missing, inside, device, the system\'s reason, in that order; every key in both catalogs',()=>{
 const all={taken:true,missing:true,inside:true,device:true,failed:'boom'};
 assert.deepEqual(moveFailure(all),{key:'files.name.taken'});
 assert.deepEqual(moveFailure({...all,taken:false}),{key:'files.failed.missing'});
 assert.deepEqual(moveFailure({inside:true,device:true,failed:'boom'}),{key:'files.move.inside'});
 assert.deepEqual(moveFailure({device:true,failed:'boom'}),{key:'files.failed.device'});
 assert.deepEqual(moveFailure({failed:'boom'}),{text:'boom'});
 for(const r of [{failed:''},{failed:42},{failed:null},{},null,undefined]) assert.deepEqual(moveFailure(r),{key:'files.failed.missing'},JSON.stringify(r));
 const keys=['files.name.taken','files.failed.missing','files.move.inside','files.failed.device','files.failed.move'];
 for(const k of keys) for(const [lang,cat] of [['en',en],['ko',ko]]) {assert.equal(typeof cat[k],'string',`${lang} ${k}`); assert.ok(cat[k].trim()!=='',`${lang} ${k}`);}
 for(const [lang,cat] of [['en',en],['ko',ko]]) assert.ok(cat['files.failed.move'].includes('{why}'),lang);
});
test('ghostAt: GHOST_OFFSET from the pointer on whole pixels; null when missing, not finite, or not moved a pixel',()=>{
 assert.deepEqual(GHOST_OFFSET,{x:14,y:10}); assert.ok(Object.isFrozen(GHOST_OFFSET));
 for(const [p,want] of [[{x:0,y:0},{x:14,y:10}],[{x:10,y:20},{x:24,y:30}],[{x:10.4,y:20.4},{x:24,y:30}],[{x:10.5,y:20.5},{x:25,y:31}],[{x:10.6,y:19.6},{x:25,y:30}],
  [{x:-3,y:-7},{x:11,y:3}],[{x:-14,y:-10},{x:0,y:0}],[{x:-10.4,y:-10.6},{x:4,y:-1}],[{x:-10.5,y:-0.5},{x:4,y:10}]]) assert.deepEqual(ghostAt(p),want,JSON.stringify(p));
 for(const p of [null,undefined,{},{x:1},{y:1},{x:null,y:1},{x:1,y:undefined},{x:NaN,y:1},{x:1,y:NaN},{x:Infinity,y:1},{x:1,y:-Infinity}]) {assert.equal(ghostAt(p),null,String(p&&JSON.stringify(p))); assert.equal(ghostAt(p,{x:15,y:11}),null);}
 const last={x:24,y:30};
 for(const p of [{x:10,y:20},{x:10.4,y:20.4},{x:9.5,y:19.5},{x:10.49,y:19.6}]) assert.equal(ghostAt(p,last),null,JSON.stringify(p));
 assert.deepEqual(ghostAt({x:11,y:20},last),{x:25,y:30}); assert.deepEqual(ghostAt({x:10,y:21},last),{x:24,y:31}); assert.deepEqual(ghostAt({x:10.5,y:20},last),{x:25,y:30});
 for(const l of [null,undefined]) assert.deepEqual(ghostAt({x:10,y:20},l),{x:24,y:30});
 const fresh=ghostAt({x:10,y:20},{x:0,y:0}); assert.notEqual(fresh,last); assert.deepEqual(fresh,last);
 const again=ghostAt({x:11,y:20},last); assert.notEqual(again,last); assert.deepEqual(last,{x:24,y:30},'last untouched');
 assert.notEqual(ghostAt({x:1,y:1}),ghostAt({x:1,y:1}));
});
