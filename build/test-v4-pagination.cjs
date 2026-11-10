const assert = require('node:assert/strict');
const vm = require('node:vm');
const ts = require('typescript');
const { pageSource } = require('./page-source.cjs');
const source = pageSource('export-device-archive-v4.html');
const ast = ts.createSourceFile('page.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const jobSource = ast.statements.find(n => ts.isClassDeclaration(n) && n.name.text === 'DeviceArchiveJob').getText(ast);
const devices = Array.from({length:2501}, (_,i)=>({uuid:String(i)}));
(async()=>{
 for(const [perPage,page] of [[2000,1],[2000,2],[150,2],[37,4],[100,26]]) {
  const calls=[];
  const E={lib_Device:{search:async(key,lib,cls,type,n,p)=>{assert.equal(n,100);calls.push(p);return devices.slice((p-1)*n,p*n);}}};
  const ctx=vm.createContext({E});
  vm.runInContext(jobSource+';globalThis.Job=DeviceArchiveJob;',ctx);
  const job=new ctx.Job({perPage,pgNum:page,all:false});
  const rows=await job.readDevicePage();
  assert.deepEqual(Array.from(rows,r=>r.uuid),devices.slice((page-1)*perPage,page*perPage).map(r=>r.uuid));
  assert.equal(calls[0],Math.floor((page-1)*perPage/100)+1);
 }
 const failure=Error('search failed');
 const ctx=vm.createContext({E:{lib_Device:{search:async()=>{throw failure;}}}});
 vm.runInContext(jobSource+';globalThis.Job=DeviceArchiveJob;',ctx);
 await assert.rejects(new ctx.Job({perPage:2000,pgNum:1,all:false}).readDevicePage(),e=>e===failure);
 console.log('PASS: V4 search uses 100-item pages; 2000-item export batches, non-aligned start pages, EOF and errors');
})().catch(e=>{console.error(e);process.exitCode=1});
