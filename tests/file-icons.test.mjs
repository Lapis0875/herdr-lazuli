import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import {fileIcon,folderIcon,TONES,PROJECT_KINDS,ICON_NAMES,FOLDER_MARKERS} from '../mods/lazuli/core/file-icons.js';
import en from '../mods/lazuli/core/catalog/files.en.js';
import ko from '../mods/lazuli/core/catalog/files.ko.js';
const svg=(icon)=>existsSync(new URL(`../mods/lazuli/ui/icons/${icon}.svg`,import.meta.url));
// The documented marker precedence (module header), most specific first.
const ORDER=['Cargo.toml','go.mod','Package.swift','pom.xml','build.gradle','build.gradle.kts','pyproject.toml','pubspec.yaml','composer.json','Gemfile','CMakeLists.txt','deno.json','package.json','requirements.txt'];
const FILES=['','a','notes','x.qqq','x.unknownext','A.PY','a.py','a.pyi','a.js','a.mjs','a.cjs','a.jsx','a.ts','a.tsx','a.mts','x.d.ts','x.d.mts','a.min.js','a.min.css',
 'a.rs','a.go','a.swift','a.rb','a.java','a.kt','a.c','a.h','a.cpp','a.hpp','a.cs','a.php','a.lua','a.zig','a.dart','a.ex','a.hs','a.scala','a.clj','a.vue','a.svelte','a.html','a.css','a.scss',
 'a.sh','a.zsh','a.fish','a.ps1','a.bat','a.json','a.jsonc','a.yaml','a.yml','a.toml','a.ini','a.xml','a.env','a.pem','a.lock','a.csv','a.xlsx','a.md','a.MD','a.markdown','a.txt','a.rst','a.log','a.pdf','a.docx',
 'a.png','a.JPG','a.svg','a.gif','a.webp','a.mp4','a.mov','a.mp3','a.flac','a.zip','a.tar','a.gz','a.tar.gz','a.TAR.GZ','a.tgz','a.7z','a.jar','a.ttf','a.woff2','a.sql','a.sqlite','a.exe','a.so','a.wasm','a.pyc',
 'a.diff','a.patch','a.map','a.sln','a.csproj','a.gemspec','a.graphql','a.proto','a.tf',
 'package.json','Cargo.toml','go.mod','pom.xml','build.gradle','Dockerfile','Dockerfile.dev','docker-compose.yml','compose.yaml','Gemfile','pyproject.toml','CMakeLists.txt','deno.json',
 'package-lock.json','yarn.lock','pnpm-lock.yaml','Cargo.lock','go.sum','Gemfile.lock','poetry.lock','bun.lockb',
 'README','README.md','readme.txt','LICENSE','LICENSE.md','COPYING','NOTICE','CHANGELOG','Makefile','justfile','Procfile','CODEOWNERS',
 '.gitignore','.dockerignore','.prettierignore','.gitattributes','.gitmodules','.editorconfig','.eslintrc','.prettierrc.json','.npmrc','.env','.env.local','.envrc','.bashrc','.zshrc','.profile','.DS_Store','.gitkeep',
 'id_rsa','id_ed25519','known_hosts','tsconfig.json','tsconfig.build.json','jsconfig.json','vite.config.ts','eslint.config.mjs','webpack.config.js','requirements.txt','requirements-dev.txt',
 'a.test.js','a.spec.ts','a.test.tsx','a_test.go','test_a.py','FooTest.java','FooTests.cs','.notes.md','notes.md','.hidden','..double','a.','a..b','.a.b.c.d'];
const FOLDER_NAMES=['stuff','Stuff','.hidden','src','lib','scripts','tests','__tests__','docs','assets','public','config','.vscode','.github','build','dist','target','node_modules','vendor','.venv','archive','.ssh','private','downloads','DOCS',''];
const MARKER_SETS=[[],['.git'],...ORDER.map((m)=>[m]),...ORDER.map((m)=>['.git',m]),['.git','Cargo.toml','package.json'],['package.json','pyproject.toml'],['README.md'],['package.json','requirements.txt']];
const folderCorpus=()=>FOLDER_NAMES.flatMap((name)=>MARKER_SETS.flatMap((markers)=>[false,true].map((open)=>[name,{open,markers},folderIcon(name,{open,markers})])));
test('every icon has an SVG asset and every tone is a theme tone',()=>{
 assert.ok(ICON_NAMES.length>0); for(const icon of ICON_NAMES) assert.ok(svg(icon),`ICON_NAMES ${icon}.svg missing`);
 for(const name of FILES){const r=fileIcon(name); assert.equal(typeof r.icon,'string',name); assert.ok(svg(r.icon),`fileIcon(${JSON.stringify(name)}) -> ${r.icon}.svg missing`); assert.ok(ICON_NAMES.includes(r.icon),`${r.icon} not in ICON_NAMES`); assert.ok(TONES.includes(r.tone),`fileIcon(${JSON.stringify(name)}) tone ${r.tone}`);}
 for(const [name,o,r] of folderCorpus()){const at=`folderIcon(${JSON.stringify(name)},${JSON.stringify(o)})`; assert.ok(svg(r.icon),`${at} -> ${r.icon}.svg missing`); assert.ok(ICON_NAMES.includes(r.icon),`${r.icon} not in ICON_NAMES`); assert.ok(TONES.includes(r.tone),`${at} tone ${r.tone}`); assert.ok(r.project===null||PROJECT_KINDS.includes(r.project),`${at} project ${r.project}`); assert.equal(typeof r.repo,'boolean',at);}
});
test('every project kind and git have a catalog name in both languages',()=>{
 assert.ok(PROJECT_KINDS.length>0);
 for(const kind of [...PROJECT_KINDS,'git']) for(const [lang,cat] of [['en',en],['ko',ko]]) {const v=cat[`files.project.${kind}`]; assert.equal(typeof v,'string',`${lang} files.project.${kind}`); assert.ok(v.trim()!=='',`${lang} files.project.${kind}`);}
});
test('file extensions: case-insensitive, longest known first, dotfiles, default page',()=>{
 for(const [a,b] of [['A.PY','a.py'],['X.Ts','x.ts'],['photo.JPEG','photo.jpeg'],['Notes.MD','notes.md'],['a.TAR.GZ','a.tar.gz'],['x.D.TS','x.d.ts']]) assert.deepEqual(fileIcon(a),fileIcon(b),`${a} vs ${b}`);
 assert.notDeepEqual(fileIcon('x.d.ts'),fileIcon('x.ts')); assert.notDeepEqual(fileIcon('a.min.js'),fileIcon('a.js'));
 assert.deepEqual(fileIcon('a.tar.gz'),fileIcon('a.zip')); assert.deepEqual(fileIcon('backup.tar.gz'),fileIcon('a.zip'));
 const page=fileIcon('x.qqq'); assert.equal(page.tone,'muted'); assert.deepEqual(fileIcon('notes'),page); assert.deepEqual(fileIcon('x.unknownext'),page); assert.deepEqual(fileIcon('a.b.c.zzz'),page);
 for(const name of ['a.py','a.ts','a.md','a.zip','a.png','a.json']) assert.notDeepEqual(fileIcon(name),page,name);
 assert.deepEqual(fileIcon('.notes.md'),fileIcon('notes.md')); assert.deepEqual(fileIcon('.script.py'),fileIcon('script.py')); assert.deepEqual(fileIcon('.archive.tar.gz'),fileIcon('a.zip'));
});
test('folders: open/closed, marker precedence over names, repo flag',()=>{
 for(const name of ['stuff','x','.hidden']) assert.notEqual(folderIcon(name,{open:true}).icon,folderIcon(name,{open:false}).icon,name);
 for(const [markers,project,repo] of [[['.git','Cargo.toml','package.json'],'rust',true],[['package.json','pyproject.toml'],'python',false],[['.git'],null,true],[[],null,false],[['package.json'],'node',false]]) {
  const r=folderIcon('x',{markers}); assert.equal(r.project,project,JSON.stringify(markers)); assert.equal(r.repo,repo,JSON.stringify(markers));
 }
 const plain=folderIcon('x'); assert.equal(plain.project,null); assert.equal(plain.repo,false);
 assert.equal(folderIcon('docs',{markers:['package.json']}).project,'node'); assert.equal(folderIcon('docs').project,null);
 // Documented precedence: each marker alone names a kind; with any two, the earlier in ORDER decides, in either listing order.
 const kinds=new Set(); for(const m of ORDER){const k=folderIcon('x',{markers:[m]}).project; assert.ok(PROJECT_KINDS.includes(k),`${m} -> ${k}`); kinds.add(k);}
 assert.deepEqual([...kinds].sort(),[...PROJECT_KINDS].sort());
 for(let i=0;i<ORDER.length;i++) for(let j=i+1;j<ORDER.length;j++){const want=folderIcon('x',{markers:[ORDER[i]]}).project; assert.equal(folderIcon('x',{markers:[ORDER[j],ORDER[i]]}).project,want,`${ORDER[j]}+${ORDER[i]}`); assert.equal(folderIcon('x',{markers:[ORDER[i],ORDER[j]]}).project,want,`${ORDER[i]}+${ORDER[j]}`);}
 // Markers win over a well-known name, open or closed: the project, not the name, decides.
 for(const name of ['docs','src','tests','assets','build']) for(const open of [false,true]) {const r=folderIcon(name,{open,markers:['Cargo.toml']}); assert.equal(r.project,'rust'); assert.deepEqual(r,folderIcon('stuff',{open,markers:['Cargo.toml']}),name);}
});
test('FOLDER_MARKERS: .git first, no duplicates, every manifest alone a project, the documented precedence',()=>{
 assert.equal(FOLDER_MARKERS[0],'.git'); assert.equal(new Set(FOLDER_MARKERS).size,FOLDER_MARKERS.length);
 const git=folderIcon('x',{markers:['.git']}); assert.equal(git.repo,true); assert.equal(git.project,null);
 for(const m of FOLDER_MARKERS.slice(1)){const r=folderIcon('x',{markers:[m]}); assert.ok(PROJECT_KINDS.includes(r.project),`${m} -> ${r.project}`); assert.equal(r.repo,false,m);}
 // The listing (views/files-ops.js reads exactly these) and the precedence are one list.
 assert.deepEqual(FOLDER_MARKERS.slice(1),ORDER);
});
