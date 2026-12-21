import {test} from 'node:test'; import assert from 'node:assert/strict';
import {cleanTitle,tabLabel} from '../mods/lazuli/core/tab-label.js';
const FALLBACK='Terminal';
const unnamed=Object.freeze({name:'',named:false});
const shell=Object.freeze({title:'vim notes.md',terminal:'lapis-mac',program:Object.freeze({name:'zsh',key:'zsh',agent:false})});
const agent=(title,more={})=>Object.freeze({title,terminal:'lapis-mac',program:Object.freeze({name:'Claude Code',key:'claude',agent:true}),...more});

test('cleanTitle: drops a leading status glyph and a [ ! ] / [ . ] prefix, keeps brackets and quotes, trims',()=>{
 assert.equal(cleanTitle('✳ Fix login bug'),'Fix login bug'); assert.equal(cleanTitle('⠋ Refactor parser'),'Refactor parser');
 assert.equal(cleanTitle('⠋ [ ! ] Deploy'),'Deploy'); assert.equal(cleanTitle('[ . ] Waiting'),'Waiting'); assert.equal(cleanTitle('[ ! ] Deploy'),'Deploy');
 assert.equal(cleanTitle('[draft] notes'),'[draft] notes'); assert.equal(cleanTitle('“Quoted” task'),'“Quoted” task'); assert.equal(cleanTitle('(wip) x'),'(wip) x');
 assert.equal(cleanTitle('  Plan  '),'Plan'); assert.equal(cleanTitle('42 tests'),'42 tests'); assert.equal(cleanTitle('한글 제목'),'한글 제목');
 for(const x of [null,undefined,'','  ','✳ ']) assert.equal(cleanTitle(x),'',String(x));
});

test('tabLabel: unnamed tab follows its shell program; no lead uses the fallback; a named tab stays',()=>{
 assert.equal(tabLabel(unnamed,shell,FALLBACK),'zsh','unnamed + shell → program name');
 assert.equal(tabLabel(unnamed,null,FALLBACK),FALLBACK,'no lead → fallback'); assert.equal(tabLabel(unnamed,null,'터미널'),'터미널');
 assert.equal(tabLabel(unnamed,Object.freeze({title:'x',terminal:'t',program:null}),FALLBACK),FALLBACK,'lead without a program → fallback');
 const named=Object.freeze({name:'api',named:true});
 assert.equal(tabLabel(named,null,FALLBACK),'api'); assert.equal(tabLabel(named,shell,FALLBACK),'api');
 assert.equal(tabLabel(named,agent('✳ Fix login bug'),FALLBACK),'api','a name the person gave is never replaced');
 assert.equal(tabLabel(unnamed,shell,FALLBACK),'zsh','a non-agent program title is not adopted');
});

test('tabLabel: an agent tab adopts its meaningful live title, cleaned',()=>{
 assert.equal(tabLabel(unnamed,agent('✳ Fix login bug'),FALLBACK),'Fix login bug');
 assert.equal(tabLabel(unnamed,agent('⠋ [ ! ] Refactor parser'),FALLBACK),'Refactor parser','status glyph and [ ! ] prefix are stripped');
 assert.equal(tabLabel(unnamed,agent('[ . ] Waiting for input'),FALLBACK),'Waiting for input');
 assert.equal(tabLabel(unnamed,agent('Write tests'),FALLBACK),'Write tests');
});

test('tabLabel: titles that only name the terminal, program, key, a user@host or a path fall back to the program name',()=>{
 for(const title of ['lapis-mac','✳ lapis-mac','Claude Code','✳ Claude Code','claude','CLAUDE','Claude','lapis@mac','✳ lapis@mac: ~/code','~/code/api','✳ ~/code/api','/usr/local/bin','⠋ /tmp/x','C:\\Users\\lapis','✳ C:\\work','D:\\repo'])
  assert.equal(tabLabel(unnamed,agent(title),FALLBACK),'Claude Code',title);
 for(const title of ['✳ ','','  ','⠋']) assert.equal(tabLabel(unnamed,agent(title),FALLBACK),'Claude Code',`empty after cleaning: ${JSON.stringify(title)}`);
});

test('tabLabel: a tab named after its program still follows the title; null titles are safe',()=>{
 const byProgram=Object.freeze({name:'Claude Code',named:true});
 assert.equal(tabLabel(byProgram,agent('✳ Fix login bug'),FALLBACK),'Fix login bug');
 assert.equal(tabLabel(byProgram,agent('~/code'),FALLBACK),'Claude Code');
 for(const title of [null,undefined]){
  assert.equal(tabLabel(unnamed,agent(title),FALLBACK),'Claude Code',String(title));
  assert.equal(tabLabel(byProgram,agent(title),FALLBACK),'Claude Code',String(title));
  assert.equal(tabLabel(Object.freeze({name:'api',named:true}),agent(title),FALLBACK),'api',String(title));
 }
});
