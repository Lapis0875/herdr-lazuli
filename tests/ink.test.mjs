import {test} from 'node:test'; import assert from 'node:assert/strict';
import {luminance,inkOn,mix,programInk} from '../mods/lazuli/core/ink.js';
// Reference WCAG 2.x relative luminance and contrast, written here so the assertions do not lean on the module under test.
const lin=v=>(v/=255)<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;
const lum=h=>{const [r,g,b]=[1,3,5].map(i=>lin(parseInt(h.slice(i,i+2),16))); return 0.2126*r+0.7152*g+0.0722*b;};
const contrast=(a,b)=>{const x=lum(a),y=lum(b); return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);};
const HEX=/^#[0-9a-f]{6}$/;
const grays=Array.from({length:16},(_,i)=>'#'+(i*17).toString(16).padStart(2,'0').repeat(3));
const SAMPLES=[...grays,'#757575','#767676','#777777','#787878','#797979','#7a7a7a','#1b8a7e','#c8653a','#3f74d9','#7461e0','#2f8f55','#c24f84','#0e1626','#f6f8fc','#e9ecf3','#080e1c','#ff0000','#00ff00','#0000ff','#ffff00','#00ffff','#ff00ff'];

test('luminance: black 0, white 1, sRGB curve, monotonic on grays',()=>{
 assert.equal(luminance('#000000'),0); assert.ok(Math.abs(luminance('#ffffff')-1)<1e-9);
 for(const c of SAMPLES) assert.ok(Math.abs(luminance(c)-lum(c))<1e-3,c);
 for(let i=1;i<grays.length;i++) assert.ok(luminance(grays[i])>luminance(grays[i-1]),grays[i]);
});

test('inkOn: black on white, white on black, and the chosen ink never reads worse than the other',()=>{
 assert.equal(inkOn('#000000'),'#ffffff'); assert.equal(inkOn('#ffffff'),'#000000');
 assert.equal(inkOn('#0e1626'),'#ffffff'); assert.equal(inkOn('#f6f8fc'),'#000000');
 for(const c of SAMPLES){
  const ink=inkOn(c); assert.ok(ink==='#000000'||ink==='#ffffff',`${c} → ${ink}`);
  const other=ink==='#000000'?'#ffffff':'#000000';
  assert.ok(contrast(c,ink)>=contrast(c,other)-1e-9,`${c}: ${ink} ${contrast(c,ink).toFixed(2)} < ${other} ${contrast(c,other).toFixed(2)}`);
 }
});

test('mix: weight 0 is the background, 1 the foreground, 0.5 the rounded midpoint; output is #rrggbb',()=>{
 assert.equal(mix('#123456','#abcdef',0),'#123456'); assert.equal(mix('#123456','#abcdef',1),'#abcdef');
 assert.equal(mix('#000000','#ffffff',0.5),'#808080'); assert.equal(mix('#ffffff','#000000',0.5),'#808080');
 assert.equal(mix('#000000','#ffffff',0.78),'#c7c7c7'); assert.equal(mix('#ffffff','#000000',0.12),'#e0e0e0');
 for(const a of SAMPLES) for(const w of [0,0.12,0.5,0.78,1]) assert.match(mix(a,'#ffffff',w),HEX,`${a} ${w}`);
});

test('programInk: primary = secondary = inkOn(bg); tertiary and hover are mixes toward that ink',()=>{
 for(const bg of SAMPLES){
  const ink=inkOn(bg);
  assert.deepEqual(programInk(bg),{primary:ink,secondary:ink,tertiary:mix(bg,ink,0.78),hover:mix(bg,ink,0.12)},bg);
 }
 assert.deepEqual(programInk('#000000'),{primary:'#ffffff',secondary:'#ffffff',tertiary:'#c7c7c7',hover:'#1f1f1f'});
 assert.deepEqual(programInk('#ffffff'),{primary:'#000000',secondary:'#000000',tertiary:'#383838',hover:'#e0e0e0'});
 assert.deepEqual(programInk('#0e1626'),{primary:'#ffffff',secondary:'#ffffff',tertiary:'#cacccf',hover:'#2b3240'});
 assert.deepEqual(programInk('#f6f8fc'),{primary:'#000000',secondary:'#000000',tertiary:'#363737',hover:'#d8dade'});
});

test('programInk: tertiary text keeps AA contrast (≥ 4.5) on black, white and both lazuli backgrounds',()=>{
 for(const bg of ['#000000','#ffffff','#0e1626','#f6f8fc']){
  const {tertiary}=programInk(bg); assert.match(tertiary,HEX);
  assert.ok(contrast(bg,tertiary)>=4.5,`${bg}: ${tertiary} ${contrast(bg,tertiary).toFixed(2)}`);
 }
});
