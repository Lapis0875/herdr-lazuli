import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropFolder, dropSources, sourceName, dropRefusal, copyFailure, copyNotice, copyTint } from '../mods/lazuli/core/files-drop.js';
import { dropInto, rowTint, topTint } from '../mods/lazuli/core/files-drag.js';
import en from '../mods/lazuli/core/catalog/files.en.js';
import ko from '../mods/lazuli/core/catalog/files.ko.js';

test('dropFolder: folder, file, root, end and absent places', () => {
  for (const [place, want] of [[{kind:'row',path:'a/b',dir:true},'a/b'],[{kind:'row',path:'a/b',dir:false},'a'],[{kind:'row',path:'b',dir:false},''],[{kind:'root'},''],[{kind:'end'},''],[null,null],[undefined,null],[{kind:'other'},null]]) {
    assert.equal(dropFolder(place), want);
    assert.equal(dropFolder(place), dropInto(null, place));
  }
});

test('dropSources: normalize trailing slashes before deduplication, preserve order, ignore non-strings', () => {
  assert.deepEqual(dropSources(['/a///', 2, '/b/', '/a', null, '/', '///', '/b', '', false]), ['/a','/b','/','']);
  for (const value of [null, undefined, '/a', {}, 1]) assert.deepEqual(dropSources(value), []);
});

test('sourceName: only absolute paths with a usable last part', () => {
  for (const [path, want] of [['/',null],['relative',null],['a/b',null],['/a/.',null],['/a/..',null],['/a/b','b'],['/.hidden','.hidden']]) assert.equal(sourceName(path), want, path);
});
test('dropRefusal: absent folder before read-only before busy', () => {
  for (const [folder,operable,free,want] of [[false,false,false,'none'],[false,true,true,'none'],[true,false,false,'readOnly'],[true,false,true,'readOnly'],[true,true,false,'notNow'],[true,true,true,null]]) assert.equal(dropRefusal({folder,operable,free}), want);
});

test('copyFailure: invalid and inside precede move failures; keys exist in both catalogs', () => {
  const cases = [[{invalid:true,inside:true,taken:true,missing:true,failed:'error'}, {key:'files.copy.invalid'}], [{inside:true,taken:true,missing:true,failed:'error'},{key:'files.copy.inside'}], [{taken:true,missing:true,failed:'error'},{key:'files.name.taken'}], [{missing:true,failed:'error'},{key:'files.failed.missing'}], [{failed:'error'},{text:'error'}], [{},{key:'files.failed.missing'}]];
  for (const [result,want] of cases) assert.deepEqual(copyFailure(result), want);
  for (const key of ['files.copy.invalid','files.copy.inside','files.name.taken','files.failed.missing','files.failed.copy','files.failed.copySome','files.failed.copyMore','files.copy.busy','files.copy.readOnly','files.copy.notNow']) for (const cat of [en,ko]) assert.equal(typeof cat[key], 'string', key);
});

test('copyNotice: success, one and multiple failures, all failed, first failure in input order', () => {
  const ok = (from) => ({from,ok:true,to:'/dst/x'});
  const bad = (from, extra) => ({from,...extra});
  assert.equal(copyNotice([]), null);
  assert.equal(copyNotice([ok('/x')]), null);
  assert.deepEqual(copyNotice([bad('/a/one',{taken:true})]), {key:'files.failed.copy',vars:{name:'one',done:0,total:1,more:0},why:{key:'files.name.taken'}});
  assert.deepEqual(copyNotice([ok('/a'),bad('/b/two',{missing:true}),ok('/c')]), {key:'files.failed.copySome',vars:{name:'two',done:2,total:3,more:0},why:{key:'files.failed.missing'}});
  assert.deepEqual(copyNotice([ok('/a'),bad('/b/first',{failed:'denied'}),bad('/c/second',{invalid:true})]), {key:'files.failed.copyMore',vars:{name:'first',done:1,total:3,more:1},why:{text:'denied'}});
  assert.deepEqual(copyNotice([bad('/x/first',{inside:true}),bad('/y/second',{taken:true})]), {key:'files.failed.copyMore',vars:{name:'first',done:0,total:2,more:1},why:{key:'files.copy.inside'}});
});

test('copyTint: folder and top-level tints integrate with drag rendering', () => {
  const folder = copyTint('a/b');
  assert.deepEqual(folder, {into:'a/b',why:null,droppable:true,refused:false});
  assert.equal(rowTint('a/b',folder),'into');
  assert.equal(rowTint('a/b/c',folder),'under');
  assert.equal(rowTint('a/bc',folder),null);
  assert.equal(topTint(folder),false);
  const top = copyTint('');
  assert.equal(topTint(top),true);
  assert.equal(rowTint('a',top),null);
  for (const value of [null,undefined,0,{}]) assert.equal(copyTint(value),null);
});

test('copyArgs: validates the entire JSON command and never throws', async () => {
  const { copyArgs } = await import('../mods/lazuli/core/files-drop.js');
  for (const [text,want] of [
    ['[["/a","/b c"],""]',[['/a','/b c'],'']],
    ['[["/a"],"lib/x"]',[['/a'],'lib/x']],
    ['[["/tmp/a","relative"],""]',[null,null]],
    ['[[],""]',[null,null]],
    ['[["/a",5],""]',[null,null]],
    ['[["/a"],5]',[null,null]],
    ['[["/a"]]',[null,null]],
    ['[["/a"],"",0]',[null,null]],
    ['{',[null,null]],
    [undefined,[null,null]],[null,[null,null]],[5,[null,null]],
  ]) assert.deepEqual(copyArgs(text),want);
});

test('drop helpers: JSON-like inputs never throw and documented empty results hold', () => {
  assert.equal(dropFolder({kind:'row'}),null);
  assert.equal(dropFolder({kind:'row',path:5}),null);
  for (const value of [null,undefined,5]) assert.equal(dropRefusal(value),'none');
  for (const value of [null,undefined,5,'x',[],{}]) {
    for (const fn of [dropSources,sourceName,copyFailure,copyNotice,copyTint]) {
      assert.doesNotThrow(() => fn(value), `${fn.name}: ${String(value)}`);
    }
    if (!Array.isArray(value)) {
      assert.deepEqual(dropSources(value),[]);
      assert.equal(copyNotice(value),null);
    }
    assert.equal(sourceName(value),null);
    if (typeof value !== 'string') assert.equal(copyTint(value),null);
  }
});

test('copyNotice: writable warnings summarize successful copies unless a failure takes precedence', () => {
  const ok = (from, writable) => ({from,ok:true,to:`/dest/${from.split('/').pop()}`,...(writable ? {writable} : {})});
  assert.equal(copyNotice([ok('/x/a'),ok('/x/b')]),null);
  assert.deepEqual(copyNotice([ok('/x/a','denied'),ok('/x/b')]),{
    key:'files.copy.writable',vars:{name:'a',done:2,total:2,more:0},why:{text:'denied'},
  });
  assert.deepEqual(copyNotice([ok('/x/a','denied'),ok('/x/b','read-only'),ok('/x/c')]),{
    key:'files.copy.writableMore',vars:{name:'a',done:3,total:3,more:1},why:{text:'denied'},
  });
  assert.deepEqual(copyNotice([ok('/x/a'),ok('/x/b','one'),ok('/x/c','two'),ok('/x/d','three')]),{
    key:'files.copy.writableMore',vars:{name:'b',done:4,total:4,more:2},why:{text:'one'},
  });
  assert.deepEqual(copyNotice([ok('/x/a','denied'),{from:'/x/b',taken:true},ok('/x/c')]),{
    key:'files.failed.copySome',vars:{name:'b',done:2,total:3,more:0},why:{key:'files.name.taken'},
  });
  for (const catalog of [en,ko]) for (const key of ['files.copy.writable','files.copy.writableMore']) assert.equal(typeof catalog[key],'string');
});
