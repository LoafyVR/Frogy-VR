'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,ms=5000){const deadline=Date.now()+ms;while(Date.now()<deadline){const x=fn();if(x)return x;await wait(30);}throw Error('Timed out waiting for network state');}
test('after final elimination remain in arena eight seconds then reset to lobby', {timeout:18000}, async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'frogy-v21-aftermath-'));
 const port=41000+(process.pid%10000),child=cp.spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,PORT:String(port),FROGY_DATA_DIR:tmp,COUNTDOWN_MS:'400',ROUND_MS:'35000',INTERMISSION_MS:'2200'},stdio:'ignore'});
 const links=[];
 try{
  await wait(400);
  async function connect(){const events=[],ws=new WebSocket(`ws://127.0.0.1:${port}/ws`);await new Promise((ok,no)=>{ws.onopen=ok;ws.onerror=no;});ws.onmessage=e=>events.push(JSON.parse(e.data));links.push(ws);return {ws,events,send:x=>ws.send(JSON.stringify(x)),last:t=>events.filter(e=>e.type===t).at(-1)};}
  const a=await connect(),b=await connect();a.send({type:'hello'});b.send({type:'hello'});await until(()=>a.last('profile')&&b.last('profile'));
  a.send({type:'create',name:'MonsterTest'});const join=await until(()=>a.last('joined'));
  b.send({type:'join',name:'FrogTest',code:join.code});await until(()=>b.last('joined'));
  const live=await until(()=>{const s=a.last('state');return s?.phase==='playing'&&s.players.length===2?s:null;},4500);
  const monster=live.players.find(p=>p.monster),survivor=live.players.find(p=>!p.monster);
  const mc=monster.id===join.id?a:b,sc=survivor.id===join.id?a:b;
  mc.send({type:'move',x:0,y:0,z:0,yaw:0,l:[-.4,1,0],r:[.4,1,0]});sc.send({type:'move',x:0,y:0,z:-1.2,yaw:0});
  await wait(100);mc.send({type:'attack',kind:'chomp',dir:[0,0,-1]});
  await wait(1720);mc.send({type:'attack',kind:'chomp',dir:[0,0,-1]});
  const after=await until(()=>a.last('finalAftermath'),3000);
  assert.equal(after.seconds,8);
  const snap=await until(()=>{const s=a.last('state');return s?.aftermath?s:null;});
  assert.equal(snap.phase,'playing','the arena must remain active during aftermath');
  assert.ok(snap.parts.some(p=>p.kind==='head'));
  assert.equal(snap.parts.filter(p=>p.kind==='arm'||p.kind==='chunk').length,0,'head removal must not explode the torso and arms');
  assert.ok(snap.players.some(p=>p.corpse&&p.headLost),'headless corpse should remain visible during aftermath');
  assert.equal(a.last('roundEnd'),undefined,'must not teleport immediately');
  await wait(3000);assert.equal(a.last('roundEnd'),undefined,'should still be in the arena three seconds later');
  const complete=await until(()=>a.last('roundEnd'),7000);
  assert.equal(complete.winningTeam,'MONSTER');
  const reset=await until(()=>a.last('state')?.phase==='intermission'?a.last('state'):null,2000);
  assert.equal(reset.aftermath,false);
 }finally{links.forEach(x=>{try{x.close()}catch{}});child.kill();fs.rmSync(tmp,{force:true,recursive:true});}
});
