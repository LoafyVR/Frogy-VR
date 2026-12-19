'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const cp=require('node:child_process'),os=require('node:os'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,limit=3000){const stop=Date.now()+limit;while(Date.now()<stop){const x=fn();if(x)return x;await sleep(20);}throw Error('Timed out waiting for network motion packet');}
test('server relays validated 12Hz player motion, hands, curls and speech without a full state tick', {timeout:12000},async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'frogy-v23-motion-')),port=43000+process.pid%10000;
 const proc=cp.spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,PORT:String(port),FROGY_DATA_DIR:tmp,COUNTDOWN_MS:'9000'},stdio:'ignore'});
 const links=[];
 try{
  await sleep(340);
  async function connect(){const events=[],ws=new WebSocket(`ws://127.0.0.1:${port}/ws`);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});ws.onmessage=e=>events.push(JSON.parse(e.data));links.push(ws);return {send:msg=>ws.send(JSON.stringify(msg)),last:kind=>events.filter(e=>e.type===kind).at(-1)};}
  const a=await connect(),b=await connect();a.send({type:'hello'});b.send({type:'hello'});await until(()=>a.last('profile')&&b.last('profile'));
  a.send({type:'create',name:'Sender'});const code=(await until(()=>a.last('joined'))).code;b.send({type:'join',code,name:'Receiver'});await until(()=>b.last('joined'));
  a.send({type:'move',x:0.1,y:0,z:4,yaw:.2,l:[-.3,1,4],r:[.5,1,4],mouth:.84,lCurl:[.25,.5,.95],rCurl:[.1,.3,.45]});
  const m=await until(()=>b.last('motion'));
  assert.equal(m.type,'motion');assert.equal(m.id,a.last('joined').id);assert.equal(m.x,.1);assert.deepEqual(m.lCurl,[.25,.5,.95]);assert.deepEqual(m.rCurl,[.1,.3,.45]);assert.equal(m.mouth,.84);assert.ok(Number.isFinite(m.at));
 }finally{for(const ws of links)try{ws.close?.();}catch{}proc.kill();fs.rmSync(tmp,{force:true,recursive:true});}
});
