import {test} from 'node:test'; import assert from 'node:assert/strict'; import {readFile} from 'node:fs/promises';
import {SPACE_COLORS,DEFAULT_SPACE_COLOR,STRONG,SPACE_ICONS,markFill,markInk,leadingEmoji,markGlyph,markLabel,markOf,machineOfSpaceId,planMarks,labelPositions} from '../mods/lazuli/core/space-mark.js';
const json=async p=>JSON.parse(await readFile(new URL(p,import.meta.url),'utf8'));
// Reference WCAG 2.x luminance and contrast, independent of the module under test.
const lin=v=>(v/=255)<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;
const lum=h=>{const [r,g,b]=[1,3,5].map(i=>lin(parseInt(h.slice(i,i+2),16))); return 0.2126*r+0.7152*g+0.0722*b;};
const contrast=(a,b)=>{const x=lum(a),y=lum(b); return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);};
const deepFreeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.freeze(x); for(const v of Object.values(x)) deepFreeze(v);} return x;};
const sid=n=>'sp'+n.toString(16).padStart(32,'0'); // a local space id (sp<hex32>)
const space=(id,name)=>({id,name});
const ICONS=['folder','house','star','heart','zap','sparkles','code','terminal','git-branch','bug','package','database','server','cloud','globe','cpu','shield-check','lock','briefcase','inbox','ticket','chart-column','users','book-open','palette','image','music','gamepad-2','rocket','flask-conical','bot','brain','wrench','workflow','map','coffee'];

test('SPACE_COLORS order, default and STRONG fills',()=>{
 assert.deepEqual([...SPACE_COLORS],['ansi6','ansi3','ansi4','ansi5','ansi2','ansi1']); assert.equal(DEFAULT_SPACE_COLOR,'ansi6');
 assert.deepEqual({...STRONG},{ansi6:'#1b8a7e',ansi3:'#c8653a',ansi4:'#3f74d9',ansi5:'#7461e0',ansi2:'#2f8f55',ansi1:'#c24f84'});
 assert.deepEqual(Object.keys(STRONG).sort(),[...SPACE_COLORS].sort()); for(const v of Object.values(STRONG)) assert.match(v,/^#[0-9a-f]{6}$/);
});

test('markFill: tokens → STRONG, #rrggbb as is, anything else → the default STRONG',()=>{
 for(const c of SPACE_COLORS) assert.equal(markFill(c),STRONG[c],c);
 for(const h of ['#123456','#abcdef','#000000','#ffffff']) assert.equal(markFill(h),h,h);
 for(const bad of [undefined,null,'ansi9','ansi0','ansi7','#fff','#12345','#1234567','123456','',42,0,true,{},[]]) assert.equal(markFill(bad),STRONG.ansi6,String(bad));
});

test('markInk: white on every STRONG fill; custom fills switch to #1b1b1b above luminance 0.18',()=>{
 for(const v of Object.values(STRONG)) assert.equal(markInk(v),'#ffffff',v); // some STRONG fills are above 0.18 themselves: STRONG is always white
 assert.equal(markInk('#ffffff'),'#1b1b1b'); assert.equal(markInk('#000000'),'#ffffff'); assert.equal(markInk('#f6f8fc'),'#1b1b1b');
 assert.ok(lum('#757575')<0.18&&lum('#767676')>0.18,'fixture brackets the 0.18 boundary');
 assert.equal(markInk('#757575'),'#ffffff','just below 0.18'); assert.equal(markInk('#767676'),'#1b1b1b','just above 0.18');
});

test('contrast: STRONG fills against white ink and against both lazuli chrome colors are ≥ 3.0',async()=>{
 const chrome=[];
 for(const f of ['../themes/lazuli-light.json','../themes/lazuli-dark.json']){const c=(await json(f)).colors?.chrome; assert.match(c,/^#[0-9a-f]{6}$/i,`${f} chrome`); chrome.push(c.toLowerCase());}
 for(const [k,v] of Object.entries(STRONG)){
  assert.ok(contrast(v,'#ffffff')>=3.0,`${k} vs white ${contrast(v,'#ffffff').toFixed(2)}`);
  for(const c of chrome) assert.ok(contrast(v,c)>=3.0,`${k} vs chrome ${c} ${contrast(v,c).toFixed(2)}`);
 }
});

test('leadingEmoji: a whole leading emoji, else null',()=>{
 const cases=[['🚀 Launch','🚀'],['Launch 🚀',null],['123 app',null],['9 lives',null],['1\uFE0F\u20E3 one','1\uFE0F\u20E3'],['#\uFE0F\u20E3 tag','#\uFE0F\u20E3'],
  ['🇰🇷 Seoul','🇰🇷'],['👨\u200D👩\u200D👧 home','👨\u200D👩\u200D👧'],['👍🏽 ok','👍🏽'],['🖥 desk','🖥'],['🖥\uFE0F desk','🖥\uFE0F'],['❤\uFE0F love','❤\uFE0F'],['🚀','🚀'],['',null],['api',null],['한글',null]];
 for(const [name,want] of cases) assert.equal(leadingEmoji(name),want,JSON.stringify(name));
 for(const x of [null,undefined,42,{},[],true]) assert.equal(leadingEmoji(x),null,String(x));
});

test('markGlyph: chosen icon > leading emoji > first letter, uppercased per code point',()=>{
 assert.deepEqual(markGlyph('🚀 Launch','rocket'),{kind:'icon',icon:'rocket'});
 assert.deepEqual(markGlyph('api','bug'),{kind:'icon',icon:'bug'});
 assert.deepEqual(markGlyph('🚀 Launch',null),{kind:'emoji',text:'🚀'});
 assert.deepEqual(markGlyph('🚀 Launch','not-an-icon'),{kind:'emoji',text:'🚀'},'unknown icon ignored');
 assert.deepEqual(markGlyph('api','not-an-icon'),{kind:'letter',text:'A'},'unknown icon ignored');
 assert.deepEqual(markGlyph('api',undefined),{kind:'letter',text:'A'});
 assert.deepEqual(markGlyph('한글',null),{kind:'letter',text:'한'});
 assert.deepEqual(markGlyph('école',null),{kind:'letter',text:'É'});
 assert.deepEqual(markGlyph('𝒳yz',null),{kind:'letter',text:'𝒳'},'astral letter kept whole');
 assert.deepEqual(markGlyph('𐐨x',null),{kind:'letter',text:'𐐀'},'astral lowercase uppercased as one code point');
 assert.deepEqual(markGlyph('',null),{kind:'letter',text:'?'});
 for(const icon of SPACE_ICONS) assert.deepEqual(markGlyph('api',icon),{kind:'icon',icon},icon);
});

test('markLabel: emoji stripped only when it is the glyph; never empty',()=>{
 assert.equal(markLabel('api',null),'api','letter');
 assert.equal(markLabel('🚀 Launch',null),'Launch','emoji glyph → emoji removed');
 assert.equal(markLabel('🚀 Launch','not-an-icon'),'Launch','unknown icon: emoji is still the glyph');
 assert.equal(markLabel('🚀 Launch','rocket'),'🚀 Launch','icon glyph → name unchanged');
 assert.equal(markLabel('Launch 🚀',null),'Launch 🚀');
 for(const name of ['🚀','👨\u200D👩\u200D👧','🇰🇷 ']){const l=markLabel(name,null); assert.equal(typeof l,'string'); assert.notEqual(l.trim(),'',JSON.stringify(name));}
});

test('markOf: fill, ink, glyph and label from the shared maps',()=>{
 const id=sid(1);
 assert.deepEqual(markOf(space(id,'🚀 Launch'),{[id]:'ansi4'},{}),{fill:'#3f74d9',ink:'#ffffff',glyph:{kind:'emoji',text:'🚀'},label:'Launch'});
 assert.deepEqual(markOf(space(id,'🚀 Launch'),{[id]:'ansi4'},{[id]:'rocket'}),{fill:'#3f74d9',ink:'#ffffff',glyph:{kind:'icon',icon:'rocket'},label:'🚀 Launch'});
 assert.deepEqual(markOf(space(id,'api'),{},{}),{fill:STRONG.ansi6,ink:'#ffffff',glyph:{kind:'letter',text:'A'},label:'api'});
 assert.deepEqual(markOf(space(id,'api'),{[id]:'#ffffff'},{[id]:'nope'}),{fill:'#ffffff',ink:'#1b1b1b',glyph:{kind:'letter',text:'A'},label:'api'});
});

test('SPACE_ICONS: the 36-icon catalog in order, unique, each a 1.75-stroke svg on disk',async()=>{
 assert.equal(SPACE_ICONS.length,36); assert.deepEqual([...SPACE_ICONS],ICONS); assert.equal(new Set(SPACE_ICONS).size,36);
 for(const name of SPACE_ICONS){
  const svg=await readFile(new URL(`../mods/lazuli/ui/icons/${name}.svg`,import.meta.url),'utf8');
  assert.ok(svg.includes('stroke-width="1.75"'),`${name}.svg stroke-width`);
 }
});

test('machineOfSpaceId: machine/ prefix, else null',()=>{
 assert.equal(machineOfSpaceId(sid(1)),null); assert.equal(machineOfSpaceId('mini/'+sid(1)),'mini'); assert.equal(machineOfSpaceId('studio-2/'+sid(7)),'studio-2');
 assert.equal(machineOfSpaceId(''),null); for(const x of [null,undefined,42,{},[]]) assert.equal(machineOfSpaceId(x),null,String(x));
});

const all=()=>true;
test('planMarks assignment: least-used palette color in order, "~" skipped, icons never assigned',()=>{
 const spaces=[1,2,3,4,5,6,7].map(n=>space(sid(n),'s'+n));
 const r=planMarks(deepFreeze({spaces,colors:{},icons:{},ready:all}));
 assert.deepEqual(r.colors,Object.fromEntries(spaces.map((s,i)=>[s.id,['ansi6','ansi3','ansi4','ansi5','ansi2','ansi1','ansi6'][i]])));
 assert.equal(r.colorsChanged,true); assert.deepEqual(r.icons,{}); assert.equal(r.iconsChanged,false);
 // Existing tokens count; hex and unknown values do not.
 const [a,b,c,d,e,n1,n2,n3]=[1,2,3,4,5,6,7,8].map(sid);
 const old={[a]:'ansi6',[b]:'ansi6',[c]:'ansi3',[d]:'#123456',[e]:'ansi9'};
 const r2=planMarks(deepFreeze({spaces:[a,b,c,d,e,n1,n2,n3].map(id=>space(id,id)),colors:old,icons:{},ready:all}));
 assert.deepEqual(r2.colors,{...old,[n1]:'ansi4',[n2]:'ansi5',[n3]:'ansi2'}); assert.equal(r2.colorsChanged,true);
 const r3=planMarks(deepFreeze({spaces:[space(sid(1),'~'),space(sid(2),'api')],colors:{},icons:{},ready:all}));
 assert.deepEqual(r3.colors,{[sid(2)]:'ansi6'},'"~" gets no color');
 const r4=planMarks(deepFreeze({spaces:[space(sid(1),'~')],colors:{},icons:{},ready:all}));
 assert.deepEqual(r4.colors,{}); assert.equal(r4.colorsChanged,false);
 const r5=planMarks(deepFreeze({spaces:[space(sid(1),'api')],colors:{[sid(1)]:'ansi2'},icons:{[sid(1)]:'rocket'},ready:all}));
 assert.deepEqual(r5,{colors:{[sid(1)]:'ansi2'},icons:{[sid(1)]:'rocket'},colorsChanged:false,iconsChanged:false});
});

test('planMarks cleanup: a stale id goes only when its machine (local = null) reports ready',()=>{
 const live=sid(1), local=sid(8), remote='mini/'+sid(9);
 const input=ready=>deepFreeze({spaces:[space(live,'api')],colors:{[live]:'ansi6',[local]:'ansi3',[remote]:'ansi4'},icons:{[live]:'rocket',[local]:'bug',[remote]:'cpu'},ready});
 const r=planMarks(input(all));
 assert.deepEqual(r,{colors:{[live]:'ansi6'},icons:{[live]:'rocket'},colorsChanged:true,iconsChanged:true});
 const none=planMarks(input(()=>false));
 assert.deepEqual(none,{colors:{[live]:'ansi6',[local]:'ansi3',[remote]:'ansi4'},icons:{[live]:'rocket',[local]:'bug',[remote]:'cpu'},colorsChanged:false,iconsChanged:false});
 const localOnly=planMarks(input(m=>m===null));
 assert.deepEqual(localOnly.colors,{[live]:'ansi6',[remote]:'ansi4'}); assert.deepEqual(localOnly.icons,{[live]:'rocket',[remote]:'cpu'});
 assert.equal(localOnly.colorsChanged,true); assert.equal(localOnly.iconsChanged,true);
 const miniOnly=planMarks(input(m=>m==='mini'));
 assert.deepEqual(miniOnly.colors,{[live]:'ansi6',[local]:'ansi3'}); assert.deepEqual(miniOnly.icons,{[live]:'rocket',[local]:'bug'});
 const other=planMarks(input(m=>m==='other'));
 assert.deepEqual(other.colors,{[live]:'ansi6',[local]:'ansi3',[remote]:'ansi4'}); assert.equal(other.colorsChanged,false); assert.equal(other.iconsChanged,false);
 // A live remote space is kept even while its machine is ready.
 const rem=planMarks(deepFreeze({spaces:[space(remote,'box')],colors:{[remote]:'ansi1'},icons:{[remote]:'cpu'},ready:all}));
 assert.deepEqual(rem,{colors:{[remote]:'ansi1'},icons:{[remote]:'cpu'},colorsChanged:false,iconsChanged:false});
});

test('planMarks with no spaces deletes nothing and assigns nothing',()=>{
 const colors={[sid(1)]:'ansi6','mini/x':'ansi3'}, icons={[sid(1)]:'rocket'};
 assert.deepEqual(planMarks(deepFreeze({spaces:[],colors,icons,ready:all})),{colors,icons,colorsChanged:false,iconsChanged:false});
});

test('planMarks safety: unknown values pass, frozen inputs untouched, second run idempotent, non-object maps read as {}',()=>{
 const [a,b,c,n]=[1,2,3,4].map(sid);
 const colors={[a]:'#123456',[b]:'ansi9',[c]:'ansi1'}, icons={[a]:'not-an-icon',[b]:'rocket'};
 const keep=planMarks(deepFreeze({spaces:[a,b,c].map(id=>space(id,id)),colors,icons,ready:all}));
 assert.deepEqual(keep,{colors,icons,colorsChanged:false,iconsChanged:false},'unknown values pass through');
 const input={spaces:[a,b,c,n].map(id=>space(id,id)).concat(space(sid(5),'~')),colors:{...colors,[sid(9)]:'ansi2','mini/z':'ansi3'},icons:{...icons,[sid(9)]:'bug'},ready:all};
 const snapshot=JSON.parse(JSON.stringify({spaces:input.spaces,colors:input.colors,icons:input.icons}));
 deepFreeze(input); const first=planMarks(input);
 assert.deepEqual({spaces:input.spaces,colors:input.colors,icons:input.icons},snapshot,'input unchanged');
 assert.equal(first.colorsChanged,true); assert.equal(first.iconsChanged,true);
 const second=planMarks(deepFreeze({...input,colors:first.colors,icons:first.icons}));
 assert.deepEqual(second,{colors:first.colors,icons:first.icons,colorsChanged:false,iconsChanged:false},'idempotent');
 for(const bad of [null,undefined,'x',42]){
  const r=planMarks(deepFreeze({spaces:[space(a,'api')],colors:bad,icons:bad,ready:all}));
  assert.deepEqual(r.colors,{[a]:'ansi6'},String(bad)); assert.deepEqual(r.icons,{},String(bad)); assert.equal(r.colorsChanged,true); assert.equal(r.iconsChanged,false,String(bad));
 }
});

test('labelPositions: match positions shift by the UTF-16 length of the cut prefix',()=>{
 assert.equal('🚀 Launch'.indexOf('Launch'),3,'fixture: the label starts at UTF-16 index 3');
 assert.deepEqual(labelPositions('🚀 Launch','Launch',[3,4,5]),[0,1,2],'UTF-16 cut (a code-point cut would give [1,2,3])');
 assert.deepEqual(labelPositions('🚀 Launch','Launch',[0,1,3]),[0],'hits inside the cut prefix are dropped');
 assert.equal('👨\u200D👩\u200D👧 home'.indexOf('home'),9,'fixture: the label starts at UTF-16 index 9');
 assert.deepEqual(labelPositions('👨\u200D👩\u200D👧 home','home',[9,10]),[0,1],'ZWJ family');
 for(const [title,label] of [['api','api'],['🚀 Launch','🚀 Launch'],['Launch 🚀','Launch'],['🚀 Launch','Lunch']]){
  const positions=Object.freeze([0,2,4]); const r=labelPositions(title,label,positions);
  assert.deepEqual(r,[0,2,4],`${title} / ${label}`); assert.notEqual(r,positions,'a copy, not the input');
 }
 for(const bad of [null,undefined,'012',3,{0:1,length:1}]) assert.deepEqual(labelPositions('🚀 Launch','Launch',bad),[],String(bad));
 const frozen=Object.freeze([3,4,5,0]); const r=labelPositions('🚀 Launch','Launch',frozen);
 assert.deepEqual([...frozen],[3,4,5,0],'input unchanged'); assert.deepEqual(r,[0,1,2]); assert.notEqual(r,frozen);
});
