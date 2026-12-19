'use strict';
// Frogy: dependency-free private-room WebSocket game with persistent per-browser cosmetics.
const http=require('node:http'), fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const PORT=Number(process.env.PORT||3000),ROOT=path.join(__dirname,'public');
const ROUND_MS=Number(process.env.ROUND_MS||120000),COUNTDOWN_MS=Number(process.env.COUNTDOWN_MS||20000),INTERMISSION_MS=Number(process.env.INTERMISSION_MS||32000),AFTERMATH_MS=8000;
const WorldData=require('./public/world.js'),FrogyHub=require('./public/hub.js'),FrogyCollision=require('./public/collision.js');
const Economy=require('./economy.js');
const Promo=require('./codes.js');
const {easternDay,nextEasternMidnight,normalizeProfile,refreshDaily,awardQuestEvent,TOOLS,TOOL_IDS,DAILY_CRICKETS}=Economy;
const MAPS=WorldData.maps.map(m=>m.name);
const PALETTE=['mint','pink','lilac','blue','peach','lime'];
const SPAWNS=WorldData.spawns,WEAPONS=WorldData.weapons;
// Server-authoritative combat balance; only monster health is published for its overhead bar.
const SURVIVOR_HP=175,ARM_BLEED_MS=12000,MONSTER_ARM_BREAK_DAMAGE=150,MONSTER_REGROW_MS=14000;
const monsterHealthForSurvivors=count=>Math.min(850,300+85*Math.max(0,Math.min(7,Math.floor(count)-1))); // 300 solo, 810 for seven survivors
const FrogyCombat=require('./public/combat.js');
const MEDKIT_HEAL=55;
function cleanFrogName(value){const raw=String(value??'').normalize('NFKC').replace(/[<>\x00-\x1f]/g,'').replace(/[^\p{L}\p{N} _'-]/gu,'').replace(/\s+/g,' ').trim().slice(0,18);return /^(owner|admin|moderator|mod)$/i.test(raw)?'':raw;}
function validColor(v){return PALETTE.includes(v)||/^rgb-[0-9]{3}$/.test(v);}
// Cosmetic Crickets prices are 10x the v6.4 prices. Previous purchases stay owned.
const SHOP=[
 {id:'mushroom',slot:'hat',name:'Mushroom Cap',emoji:'🍄',price:600},
 {id:'crown',slot:'hat',name:'Pond Royalty',emoji:'👑',price:1200},
 {id:'party',slot:'hat',name:'Party Hat',emoji:'🥳',price:750},
 {id:'wizard',slot:'hat',name:'Bog Wizard',emoji:'🧙',price:1450},
 {id:'bow',slot:'hat',name:'Big Pink Bow',emoji:'🎀',price:650},
 {id:'glasses',slot:'face',name:'Dorky Glasses',emoji:'🤓',price:700},
 {id:'starshades',slot:'face',name:'Star Shades',emoji:'😎',price:1100},
 {id:'mustache',slot:'face',name:'Tiny Mustache',emoji:'🥸',price:450},
 {id:'wings',slot:'back',name:'Fairy Wings',emoji:'🦋',price:1600},
 {id:'cape',slot:'back',name:'Hero Cape',emoji:'🦸',price:1150},
 {id:'backpack',slot:'back',name:'Snack Pack',emoji:'🎒',price:850},
 // Code-only badges belong in Dress Up and cannot be bought for Crickets.
 // TUFF chest badge is intentionally code-only: it is not offered in the public shop.
];
const CODE_BADGES=Object.freeze([{id:'tuff-badge',slot:'badge',name:'TUFF Frog Badge',emoji:'😎',lockedByCode:true,price:0}]);
const SHOP_BY_ID=new Map([...SHOP,...CODE_BADGES].map(i=>[i.id,i]));
const DATA_DIR=process.env.FROGY_DATA_DIR||path.join(__dirname,'data'),ACCOUNTS_FILE=path.join(DATA_DIR,'profiles.json');
let accounts={};try{accounts=JSON.parse(fs.readFileSync(ACCOUNTS_FILE,'utf8'));if(!accounts||Array.isArray(accounts)||typeof accounts!=='object')accounts={};}catch{}
let db=null,dbQueue=Promise.resolve();
const saveMode=()=>db?'postgres':process.env.FROGY_DATA_DIR?'configured-disk':'ephemeral';
function saveAccounts(token){
 // Postgres is the durable source of truth when DATABASE_URL is configured.
 // Keep a local snapshot too for emergency manual migrations, but never require
 // the ephemeral local filesystem when the database is healthy.
 try{fs.mkdirSync(DATA_DIR,{recursive:true});const tmp=ACCOUNTS_FILE+'.tmp';fs.writeFileSync(tmp,JSON.stringify(accounts));fs.renameSync(tmp,ACCOUNTS_FILE);}
 catch(e){if(!db)throw e;console.error('Local profile snapshot failed; DB still enabled:',e.message);}
 if(db){const entries=token?[[token,accounts[token]]]:Object.entries(accounts);
  for(const [id,account] of entries){if(!account)continue;const payload=JSON.stringify(account);
   dbQueue=dbQueue.then(()=>db.query('INSERT INTO frogy_profiles(token, profile) VALUES($1,$2::jsonb) ON CONFLICT(token) DO UPDATE SET profile=EXCLUDED.profile',[id,payload])).catch(e=>console.error('CRITICAL Frogy database write failed:',e.message));}}
}
async function initDatabase(){
 if(!process.env.DATABASE_URL){console.warn('WARNING: profiles saved to '+DATA_DIR+'. Render default filesystem is EPHEMERAL. Configure DATABASE_URL (recommended) or a truly mounted persistent disk before inviting players.');return;}
 const {Pool}=require('pg');db=new Pool({connectionString:process.env.DATABASE_URL,ssl:/(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL)?false:{rejectUnauthorized:false}});
 await db.query('CREATE TABLE IF NOT EXISTS frogy_profiles (token varchar(48) PRIMARY KEY, profile jsonb NOT NULL)');
 await db.query('CREATE TABLE IF NOT EXISTS frogy_reports (id bigserial PRIMARY KEY, record jsonb NOT NULL)');
 // Preserve players from an existing profiles.json when first enabling Postgres.
 // Database records win on conflicts to avoid overwriting more recent purchases.
 const result=await db.query('SELECT token,profile FROM frogy_profiles');
 const found=new Set(result.rows.map(r=>r.token));let migrated=0;
 for(const [token,profile] of Object.entries(accounts)){
  if(!/^[a-f0-9]{48}$/.test(token)||found.has(token))continue;
  await db.query('INSERT INTO frogy_profiles(token,profile) VALUES($1,$2::jsonb) ON CONFLICT(token) DO NOTHING',[token,JSON.stringify(normalizeProfile(profile,token))]);migrated++;
 }
 for(const row of result.rows)accounts[row.token]=normalizeProfile(row.profile,row.token);
 console.log('Persistent Postgres ready:',result.rows.length,'existing accounts;',migrated,'legacy local profiles migrated');
}

// Recovery keys are separate from browser session tokens, not usernames.
// Only hashes are stored with profiles. 80 bits of cryptographic randomness;
// an attacker cannot feasibly guess another player's account-recovery secret.
const RECOVERY_ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function makeRecoveryCode(){const chars=Array.from({length:16},()=>RECOVERY_ALPHABET[crypto.randomInt(RECOVERY_ALPHABET.length)]).join('');return 'FROG-'+chars.match(/.{4}/g).join('-');}
function normalizeRecoveryCode(value){return String(value||'').trim().toUpperCase().replace(/[\s-]/g,'');}
function hashRecoveryCode(value){return crypto.createHash('sha256').update('FROGY-RECOVERY-V1:'+normalizeRecoveryCode(value)).digest('hex');}
function rotateRecoveryCode(client){
 const code=makeRecoveryCode();client.profile.recoveryHash=hashRecoveryCode(code);saveAccounts(client.profileToken);
 send(client,{type:'recoveryCodeResult',ok:true,code,message:'Save this code somewhere private. Creating another code replaces the old one.'});profileMessage(client);
}
const rooms=new Map(),clients=new Map();let nextId=1;
function safe(v,min,max,d=0){const n=Number(v);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):d;}
function uid(){return String(nextId++);}
function code(){let s;do{s=Array.from({length:5},()=> 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(32)]).join('');}while(rooms.has(s));return s;}
const send=(c,obj)=>{const socket=c?.socket||c;if(socket&&!socket.closed)try{socket.send(JSON.stringify(obj));}catch(e){console.error('WebSocket send:',e.message);}};
const players=r=>[...r.players.values()];
function cast(r,obj,except=null){for(const p of players(r))if(p.id!==except)send(p.socket,obj);}
function profileMessage(client,bonus=0){
 const p=client.profile;if(!p)return;
 send(client,{type:'profile',token:client.profileToken,publicId:p.publicId,name:p.name,
  coins:p.crickets,crickets:p.crickets,dabloons:p.dabloons,inventory:p.inventory,
  equipped:p.equipped,color:p.color,stats:p.stats,bonus,nextRewardAt:nextEasternMidnight(),
  dailyDay:p.quests.day,quests:p.quests.entries,tools:p.tools,friends:p.friends,
  friendRequests:p.friendRequests,ownerTag:!!p.ownerTag,modTag:!!p.modTag,canModerate:Promo.canModerate(p),redeemedCodes:p.redeemedCodes||[],sessionSpeed:!!client.sessionHrohn,sessionGrappleSpam:!!client.sessionTkdyp,saveMode:saveMode(),recoveryReady:!!p.recoveryHash,shop:SHOP,toolCatalog:TOOLS});
}
const idToToken=()=>new Map(Object.entries(accounts).filter(([,p])=>p?.publicId).map(([t,p])=>[p.publicId,t]));
function accountByPublicId(id){const token=idToToken().get(id);return token?{token,profile:accounts[token]}:null;}
function onlineClientByPublicId(id){return [...clients.values()].find(c=>c.profile?.publicId===id);}
function onlineFriendList(client){const p=client.profile;return (p?.friends||[]).map(id=>{const target=onlineClientByPublicId(id);return {id,name:target?.profile?.name||accountByPublicId(id)?.profile?.name||'Frog',online:!!target,roomCode:target?.room?.code||'',playing:target?.room?.phase==='playing'};});}
function socialMessage(client){if(!client?.profile)return;
 const incoming=Object.values(accounts).filter(p=>p?.publicId!==client.profile.publicId&&p?.friendRequests?.includes(client.profile.publicId))
  .map(p=>({id:p.publicId,name:p.name||'Frog'}));
 send(client,{type:'social',friends:onlineFriendList(client),incoming,outgoing:client.profile.friendRequests,publicId:client.profile.publicId});
}
function notifyFriends(){for(const c of clients.values())if(c.profile)socialMessage(c);}
function questEvent(client,event,amount=1){if(!client?.profile)return;
 const bonus=awardQuestEvent(client.profile,event,amount);
 if(bonus.earned){saveAccounts(client.profileToken);profileMessage(client);send(client,{type:'questReward',reward:bonus.earned,completed:bonus.completed});}
 else if(client.profile.quests?.entries.some(q=>q.event===event)){saveAccounts(client.profileToken);profileMessage(client);}
}
function setupProfile(client,m){
 let token=String(m.token||''),isNew=false;
 if(!/^[a-f0-9]{48}$/.test(token)||!accounts[token]){
  token=crypto.randomBytes(24).toString('hex');accounts[token]={crickets:500,coins:500,dabloons:1000,
   inventory:[],equipped:{hat:'none',face:'none',back:'none',badge:'none'},color:'mint',name:'Lil Frog',stats:{wins:0,kills:0,rounds:0},lastCricketDay:easternDay()};isNew=true;
 }
 const p=normalizeProfile(accounts[token],token);if(!Number.isFinite(p.crickets))p.crickets=0;
 const bonus=refreshDaily(p,token);p.coins=p.crickets;
 client.profileToken=token;client.profile=p;client.sessionHrohn=false;client.sessionTkdyp=false;saveAccounts(token);profileMessage(client,isNew?500:bonus);
 socialMessage(client);notifyFriends();
}

function publicPlayer(p){return {isNpc:!!p.isNpc,id:p.id,publicId:p.socket?.profile?.publicId||'',name:p.name,mouth:p.mouth,color:p.color,equipped:p.equipped,ownerTag:!!p.socket?.profile?.ownerTag,modTag:!!p.socket?.profile?.modTag,x:p.x,y:p.y,z:p.z,yaw:p.yaw,bodyYaw:p.bodyYaw??p.yaw,bodyPitch:p.bodyPitch||0,bodyLean:p.bodyLean||0,bodyLift:p.bodyLift||0,avatarScale:p.avatarScale||2.65,l:p.l,rr:p.rr,lFloorY:p.lFloorY??null,rFloorY:p.rFloorY??null,lYaw:p.lYaw??p.yaw,rYaw:p.rYaw??p.yaw,lBasis:p.lBasis||null,rBasis:p.rBasis||null,lCurl:p.lCurl||[0,0,0],rCurl:p.rCurl||[0,0,0],tongue:p.tongue||null,alive:p.alive,monster:p.monster,spectating:!!p.spectating,monsterHp:p.monster?p.hp:null,monsterMaxHp:p.monster?p.maxHp:null,weapon:p.weapon,heldHand:p.heldHand||'right',heldPart:p.heldPart||null,heldPartHand:p.heldPartHand||null,lostArms:p.lostArms||0,lostChunks:p.lostChunks||0,headLost:!!p.headLost,corpse:!!p.corpse,armRegrowLeftAt:p.armRegrowLeftAt||0,armRegrowRightAt:p.armRegrowRightAt||0,bleeding:!!(p.bleedUntil&&p.alive),kills:p.kills,wins:p.wins,activeTools:p.activeTools||{},disguised:!!p.disguised,stunUntil:p.stunUntil||0,sessionSpeed:!!p.socket?.sessionHrohn};}
function humanCount(r){return players(r).filter(p=>!p.isNpc).length;}
// Count ACTIVE immersive-VR players across private and public rooms, not
// people viewing the launcher, not multiple site visitors, and never NPCs.
// Expire presence if the Quest suspends or WebSocket stops responding.
function liveVRCount(now=Date.now()){
 return [...clients.values()].filter(c=>c.room&&c.room.players.has(c.id)&&
  !c.room.players.get(c.id).isNpc&&!c.socket?.closed&&
  c.vrActive&&now-(c.lastVRSeen||0)<32000).length;
}
function voteCounts(r){const a=[0,0,0];for(const [id,n] of r.votes)if(r.players.has(id))a[n]++;return a;}
function winningMap(r){const counts=voteCounts(r),max=Math.max(...counts);if(!max)return r.round===0?r.map:(r.map+1)%3;const tops=counts.map((c,i)=>c===max?i:-1).filter(i=>i>=0);return tops.length===1?tops[0]:tops.find(i=>i!==r.map)??tops[0];}
function state(r,viewerId=null){return {type:'state',at:Date.now(),visibility:r.visibility||'private',npcPractice:!!r.npcPractice,online:clients.size,publicRooms:[...rooms.values()].filter(x=>x.visibility==='public').length,code:r.code,phase:r.phase,seconds:r.phaseEnd?Math.max(0,Math.ceil((r.phaseEnd-Date.now())/1000)):0,aftermath:!!r.finalPending,aftermathWinner:r.finalPending?.winner||null,secondsUntilRoundStart:(r.players.size<2?null:r.phase==='countdown'?Math.max(0,Math.ceil((r.phaseEnd-Date.now())/1000)):r.phase==='intermission'?Math.max(0,Math.ceil((r.phaseEnd-Date.now()+COUNTDOWN_MS)/1000)):r.phase==='lobby'?Math.ceil(COUNTDOWN_MS/1000):null),map:r.map,selectedMap:winningMap(r),votes:voteCounts(r),round:r.round,host:r.host,lastWinner:r.lastWinner,players:players(r).map(p=>{const v=publicPlayer(p);if(p.disguised&&p.id!==viewerId){v.monster=false;v.monsterHp=null;v.monsterMaxHp=null;v.disguised=false;v.activeTools={};}if(p.id!==viewerId)v.activeTools={};else v.bleedSeconds=p.bleedUntil?Math.max(0,Math.ceil((p.bleedUntil-Date.now())/1000)):0;return v;}),pickups:r.pickups.map(w=>({...w,available:w.availableAt<=Date.now()})),parts:r.parts||[],blood:r.blood||[]};}
function sync(r){for(const p of players(r))send(p.socket,state(r,p.id));}
function removeClient(client){const r=client.room;if(!r)return;const p=r.players.get(client.id);if(!p)return;r.players.delete(client.id);r.votes.delete(client.id);client.room=null;client.voiceEnabled=false;notifyFriends();cast(r,{type:'peer-left',from:client.id});cast(r,{type:'notice',text:p.name+' hopped away'});if(!humanCount(r)){rooms.delete(r.code);return;}if(r.host===client.id)r.host=players(r)[0].id;if(r.phase==='playing'&&p.monster)finish(r,'The frogs','The monster hopped away!');else if(r.phase==='playing')winCheck(r);if(r.phase==='countdown'&&r.players.size<2){r.phase='lobby';r.phaseEnd=0;}sync(r);}
function join(client,r,name,color){
 const kickedUntil=r.kickedUntil?.get(client.profile?.publicId);
 if(kickedUntil&&kickedUntil>Date.now()){send(client,{type:'error',message:'A moderator removed you from this lobby. Try another room.'});return;}
 if(r.players.size>=8){send(client,{type:'error',message:'That lily pad is full (8 frogs max).'});return;}
 if(!r.players.has(client.id)&&players(r).some(q=>q.isNpc))evictNpcOnFriendJoin(r);
 if(client.room)removeClient(client);if(!client.profile)setupProfile(client,{});
 const p={id:client.id,socket:client,name:cleanFrogName(name||client.profile.name)||'Lil Frog',color:validColor(color)?color:client.profile.color,equipped:{...client.profile.equipped},x:FrogyHub.spawn(r.players.size)[0],y:0,z:FrogyHub.spawn(r.players.size)[1],yaw:0,bodyYaw:0,bodyPitch:0,bodyLean:0,bodyLift:0,l:null,rr:null,lYaw:0,rYaw:0,lCurl:[0,0,0],rCurl:[0,0,0],mouth:0,hp:r.phase==='playing'?0:100,maxHp:100,alive:r.phase!=='playing',monster:false,weapon:'none',heldPart:null,heldPartHand:null,spectating:r.phase==='playing',lostArms:0,lostChunks:0,headLost:false,corpse:false,armDamageL:0,armDamageR:0,armRegrowLeftAt:0,armRegrowRightAt:0,bleedUntil:0,kills:0,wins:0,lastAtk:0,lastRoar:0,activeTools:{},usedTools:{},disguised:false,rocketUntil:0,stunUntil:0,zapReadyAt:0};
 client.profile.color=p.color;client.profile.name=p.name;saveAccounts(client.profileToken);r.players.set(p.id,p);client.room=r;client.voiceEnabled=false;notifyFriends();if(!r.host)r.host=p.id;send(client,{type:'joined',id:p.id,code:r.code,visibility:r.visibility||'private'});if(r.visibility==='private'&&humanCount(r)===1)send(client,{type:'notice',text:'Private room: no Tadpole bot by default. Open CODES and enter NPC (or SOLO TEST) if you want to practice.'});cast(r,{type:'notice',text:p.name+' joined the pond!'});sync(r);}
// Practice frogs only exist on a one-human PRIVATE room. Never treat them as real clients.
function idleNpc(room){
 const id='npc-'+room.code;
 const peer={id,profile:null,room,socket:{closed:false,send(){}}};
 const point=FrogyHub.spawn(1);
 const npc={id,socket:peer,isNpc:true,name:'Practice Tadpole',color:'lime',equipped:{hat:'none',face:'none',back:'none'},
  x:point[0],y:0,z:point[1],idleAnchorX:point[0],idleAnchorZ:point[1],idleEpoch:Date.now(),yaw:0,bodyYaw:0,bodyPitch:0,bodyLean:0,bodyLift:0,l:null,rr:null,lYaw:0,rYaw:0,lCurl:[0,0,0],rCurl:[0,0,0],mouth:0,
  hp:100,maxHp:100,alive:true,monster:false,weapon:'none',heldPart:null,heldPartHand:null,
  spectating:false,lostArms:0,lostChunks:0,headLost:false,corpse:false,armDamageL:0,armDamageR:0,armRegrowLeftAt:0,armRegrowRightAt:0,bleedUntil:0,kills:0,wins:0,lastAtk:0,lastRoar:0,activeTools:{},usedTools:{},disguised:false,rocketUntil:0,stunUntil:0,zapReadyAt:0};
 return npc;
}
function spawnPracticeNpc(client){
 const r=client.room;
 if(!r||r.visibility!=='private')return {ok:false,message:'NPC only works in your private room. Create one in ROOM PC.'};
 if(humanCount(r)!==1)return {ok:false,message:'NPC practice requires you to be alone in a private room.'};
 if(players(r).some(p=>p.isNpc))return {ok:true,message:'Practice Tadpole is already here. The solo match is running or starting.'};
 if(r.phase==='playing')return {ok:false,message:'Wait until this round is finished.'};
 const npc=idleNpc(r);r.players.set(npc.id,npc);r.npcPractice=true;
 cast(r,{type:'notice',text:'An idle Practice Tadpole appeared! Play a solo test match.'});
 sync(r);return {ok:true,message:'Practice Tadpole spawned! A private testing round will start soon. No quest farming.'};
}
function evictNpcOnFriendJoin(r){
 const npc=players(r).find(p=>p.isNpc);if(!npc)return;
 if(r.phase==='playing')finish(r,'The frogs','Practice ended: a real frog joined.');
 r.players.delete(npc.id);r.npcPractice=false;
 if(r.phase==='countdown'){r.phase='lobby';r.phaseEnd=0;}
}
function newRoom(client,msg){const c=code(),r={code:c,players:new Map(),votes:new Map(),host:null,phase:'lobby',phaseEnd:0,map:0,round:0,lastWinner:'',pickups:WEAPONS.map(w=>({...w,availableAt:0})),parts:[],blood:[],lastMonster:null,visibility:'private'};rooms.set(c,r);join(client,r,msg.name,msg.color);}
function publicRoom(client,msg,hop=false){
 const previous=client.room;
 // Fullest available lobby wins. Hopping expressly excludes your current room.
 // One-player lobbies receive the next arrival instead of spawning duplicates.
 let r=[...rooms.values()].filter(x=>x.visibility==='public'&&x.players.size<8&&(!x.kickedUntil?.get(client.profile?.publicId)||x.kickedUntil.get(client.profile.publicId)<Date.now())&&(!hop||x!==previous)).sort((a,b)=>{
  const rank=x=>x.phase==='playing'?2:x.phase==='intermission'?1:0;
  return rank(a)-rank(b)||b.players.size-a.players.size;
 })[0];
 if(!hop&&previous&&previous===r)return;
 if(client.room)removeClient(client);
 if(!r){r={code:code(),players:new Map(),votes:new Map(),host:null,phase:'lobby',phaseEnd:0,map:0,round:0,lastWinner:'',pickups:WEAPONS.map(w=>({...w,availableAt:0})),parts:[],blood:[],lastMonster:null,visibility:'public'};rooms.set(r.code,r);}
 join(client,r,msg.name,msg.color);}
function prepare(r){if(r.players.size<2||r.phase!=='lobby')return;r.phase='countdown';r.phaseEnd=Date.now()+COUNTDOWN_MS;cast(r,{type:'notice',text:'Vote for your next map! The pond is getting spooky...'});sync(r);}
function begin(r){const ps=players(r);if(ps.length<2){r.phase='lobby';r.phaseEnd=0;sync(r);return;}
 r.round++;r.map=winningMap(r);r.votes.clear();let pool=ps.filter(p=>p.id!==r.lastMonster);if(!pool.length)pool=ps;const monster=r.npcPractice?ps.find(q=>!!q.isNpc===(r.round%2===0))||ps[0]:pool[crypto.randomInt(pool.length)];r.lastMonster=monster.id;r.phase='playing';r.phaseEnd=Date.now()+ROUND_MS;r.finalPending=null;r.lastWinner='';r.pickups=[...WEAPONS.map(w=>({...w,availableAt:0})),...WorldData.medkitsFor(r.map).map(k=>({...k,availableAt:0}))];r.parts=[];r.blood=[];
 const monsterMaxHp=monsterHealthForSurvivors(ps.filter(p=>p.id!==monster.id&&!p.spectating).length);
 let survivorIndex=0;ps.forEach((p,i)=>{const sp=WorldData.spawnFor(r.map,p.id===monster.id,p.id===monster.id?0:survivorIndex++);p.x=sp[0];p.y=0;p.z=sp[1];if(p.isNpc){p.idleAnchorX=p.x;p.idleAnchorZ=p.z;p.idleEpoch=Date.now();}p.yaw=0;p.bodyYaw=0;p.bodyPitch=0;p.bodyLean=0;p.bodyLift=0;p.l=null;p.rr=null;p.lBasis=null;p.rBasis=null;p.lCurl=[0,0,0];p.rCurl=[0,0,0];p.tongue=null;p.monster=p.id===monster.id;p.alive=true;p.maxHp=p.monster?monsterMaxHp:SURVIVOR_HP;p.hp=p.maxHp;p.weapon='none';p.heldHand='right';p.heldPart=null;p.heldPartHand=null;p.spectating=false;p.lostArms=0;p.lostChunks=0;p.headLost=false;p.corpse=false;p.armDamageL=0;p.armDamageR=0;p.armRegrowLeftAt=0;p.armRegrowRightAt=0;p.bleedUntil=0;p.lastAtk=0;p.lastRoar=0;p.activeTools={};p.usedTools={};p.disguised=false;p.rocketUntil=0;p.stunUntil=0;p.zapReadyAt=0;if(p.socket.profile&&!r.npcPractice){p.socket.profile.stats.rounds++;saveAccounts(p.socket.profileToken);profileMessage(p.socket);}});cast(r,{type:'roundStart',monster:monster.id,map:r.map,text:monster.name+' is the MONSTER FROG!'});sync(r);}
function finish(r,winner,reason){if(r.phase!=='playing')return; r.finalPending=null;
 // Capture the actual winners BEFORE resetting monster roles for intermission.
 const winners=players(r).filter(p=>winner==='The monster'?p.monster:p.alive&&!p.monster).map(p=>({id:p.id,name:p.name}));
 const winningTeam=winner==='The monster'?'MONSTER':'SURVIVORS';
 if(!r.npcPractice)for(const p of players(r)){questEvent(p.socket,'roundFinished');questEvent(p.socket,p.monster?'monsterRound':'survivorRound');if((winner==='The monster'&&p.monster)||(winner==='The frogs'&&!p.monster&&p.alive))questEvent(p.socket,'winRound');}
 r.phase='intermission';r.phaseEnd=Date.now()+INTERMISSION_MS;r.lastWinner=reason||winner+' win!';for(const [i,p] of players(r).entries()){const [x,z]=FrogyHub.spawn(i);p.x=x;p.y=0;p.z=z;if(p.isNpc){p.idleAnchorX=x;p.idleAnchorZ=z;p.idleEpoch=Date.now();}p.l=null;p.rr=null;p.tongue=null;}for(const p of players(r))if((winner==='The monster'&&p.monster)||(winner==='The frogs'&&!p.monster&&p.alive)){p.wins++;if(p.socket.profile&&!r.npcPractice){p.socket.profile.stats.wins++;saveAccounts(p.socket.profileToken);profileMessage(p.socket);}}
 // All frogs reappear in the social intermission hub, even if eliminated in the match.
 for(const p of players(r)){p.alive=true;p.spectating=false;p.monster=false;p.weapon='none';p.lostArms=0;p.lostChunks=0;p.headLost=false;p.corpse=false;p.armDamageL=0;p.armDamageR=0;p.armRegrowLeftAt=0;p.armRegrowRightAt=0;p.bleedUntil=0;p.l=null;p.rr=null;p.tongue=null;p.corpse=false;p.headLost=false;p.activeTools={};p.disguised=false;p.rocketUntil=0;p.stunUntil=0;}
 cast(r,{type:'roundEnd',winner,text:r.lastWinner,winningTeam,winners});sync(r);}
// Keep the arena, monster, and dropped parts visible for eight seconds after
// the last elimination. No teleport, corpse reset or intermission until then.
function scheduleFinal(r,winner,reason){
 if(r.phase!=='playing'||r.finalPending)return;
 const endsAt=Date.now()+AFTERMATH_MS;
 r.finalPending={winner,reason,endsAt};r.phaseEnd=endsAt;
 cast(r,{type:'finalAftermath',winner,seconds:AFTERMATH_MS/1000});sync(r);
}
function winCheck(r){
 if(r.phase!=='playing'||r.finalPending)return;
 const ps=players(r);
 if(!ps.some(p=>p.monster&&p.alive)){scheduleFinal(r,'The frogs','THE FROGS WIN! The monster was defeated!');return;}
 if(!ps.some(p=>!p.monster&&p.alive))scheduleFinal(r,'The monster','THE MONSTER WINS! No frogs left!');
}

// Shared detachable props are simulated by the room host and synchronized to every headset.
function bloodPatch(r,x,z,radius=0.5){if(!r.blood)r.blood=[];r.blood.push({id:crypto.randomBytes(4).toString('hex'),x:+x.toFixed(2),z:+z.toFixed(2),r:+radius.toFixed(2),seed:crypto.randomInt(10000)});if(r.blood.length>180)r.blood.splice(0,r.blood.length-180);}
function newPart(r,p,kind,side,dir=[0,0,-1]){
 r.parts??=[];
 const isArm=kind==='arm',sign=side==='left'?-1:side==='right'?1:0,scale=p.monster?1.93:1;
 // Spawn at the actual shoulder rather than the feet or the body centre.
 // Throw out to the side, then gravity takes over immediately. This is a
 // networked 3D prop with bouncing/rolling physics, not just a blood effect.
 const yaw=p.yaw||0,offX=Math.cos(yaw)*sign*.45*scale,offZ=Math.sin(yaw)*sign*.45*scale;
 const force=isArm?1.2:kind==='chunk'?1.8:3.5;
 const vx=offX*(isArm?2.8:1)+dir[0]*force+(crypto.randomInt(120)-60)/100;
 const vz=offZ*(isArm?2.8:1)+dir[2]*force+(crypto.randomInt(120)-60)/100;
 const part={id:'part-'+crypto.randomBytes(6).toString('hex'),kind,owner:p.id,color:p.color,monster:!!p.monster,side:side||'',piece:kind==='chunk'?(p.lostChunks===1?1:p.lostChunks===3?2:4):0,
  x:p.x+offX+(kind==='chunk'?(Math.random()-.5)*.4:0),y:p.y+(isArm?1.08:kind==='chunk'?.75:1.63)*scale,z:p.z+offZ+(kind==='chunk'?(Math.random()-.5)*.4:0),
  vx,vy:isArm?-.4:.65,vz,spin:(crypto.randomInt(1000)-500)/100,
  angle:0,heldBy:null,heldHand:null,expiresAt:Date.now()+180000};
 r.parts.push(part);if(r.parts.length>65)r.parts.splice(0,r.parts.length-65);return part;
}
function dropHeldPart(r,p,velocity){if(!p.heldPart)return false;const part=r.parts?.find(q=>q.id===p.heldPart);if(part){const v=Array.isArray(velocity)?velocity:[0,2,0];part.heldBy=null;part.heldHand=null;part.vx=safe(v[0],-11,11,0);part.vy=safe(v[1],-4,11,2);part.vz=safe(v[2],-11,11,0);part.expiresAt=Date.now()+180000;}
 p.heldPart=null;p.heldPartHand=null;return true;}
function stepParts(r,dt){for(const part of r.parts||[]){if(part.heldBy){const holder=r.players.get(part.heldBy),hand=part.heldHand==='left'?holder?.l:holder?.rr;
   if(!holder||!holder.alive||!hand){part.heldBy=null;part.heldHand=null;part.vy=1;continue;}
   part.x=hand[0];part.y=hand[1];part.z=hand[2];part.angle+=dt*1.1;continue;}
  part.vy-=9.2*dt;part.x+=part.vx*dt;part.y+=part.vy*dt;part.z+=part.vz*dt;part.angle+=part.spin*dt;
  if(part.y<.23){part.y=.23;part.vy=Math.abs(part.vy)*.33;part.vx*=Math.exp(-dt*3.2);part.vz*=Math.exp(-dt*3.2);part.spin*=Math.exp(-dt*.8);}
  const r2=Math.hypot(part.x,part.z);if(r2>WorldData.SIZE-2){part.x*=((WorldData.SIZE-2)/r2);part.z*=((WorldData.SIZE-2)/r2);part.vx*=-.3;part.vz*=-.3;}
 }}

// The precise visual zone is selected server-side from the actual validated shot
// impact. Clients cannot claim a free headshot or instantly sever another player.
function damageZone(target,point){
 if(!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite))return 'torso';
 const height=point[1]-(target.y||0);
 if(height>(target.monster?2.35:1.58))return 'head';
 const hands=[['left',target.l],['right',target.rr]];
 let closestHand=null,closestDistance=Infinity;
 for(const [side,hand] of hands)if(Array.isArray(hand)&&hand.length===3&&hand.every(Number.isFinite)){
  const distance=Math.hypot(...hand.map((v,i)=>v-point[i]));if(distance<closestDistance){closestDistance=distance;closestHand=side;}
 }
 if(closestHand&&closestDistance<(target.monster?.46:.38))return closestHand;
 const yaw=target.bodyYaw||target.yaw||0,dx=point[0]-target.x,dz=point[2]-target.z;
 const sideways=dx*Math.cos(yaw)+dz*Math.sin(yaw);
 return Math.abs(sideways)>(target.monster?.72:.45)?(sideways<0?'left':'right'):'torso';
}
function removeArm(r,target,side,dir,now=Date.now()){
 const bit=side==='left'?1:2;if((target.lostArms||0)&bit)return false;
 target.lostArms|=bit;target.bleedUntil=now+ARM_BLEED_MS;target.nextBleedPatchAt=now+650;
 if(target.monster){if(side==='left')target.armRegrowLeftAt=now+MONSTER_REGROW_MS;else target.armRegrowRightAt=now+MONSTER_REGROW_MS;}
 newPart(r,target,'arm',side,dir);
 for(let i=0;i<5;i++)bloodPatch(r,target.x+(Math.random()-.5)*1.4,target.z+(Math.random()-.5)*1.4,.2+Math.random()*.45);
 if(target.weapon!=='none'&&target.heldHand===side){r.pickups.push({id:'torn-'+crypto.randomBytes(5).toString('hex'),x:target.x,z:target.z,type:target.weapon,availableAt:Date.now()+500,expiresAt:Date.now()+55000});target.weapon='none';}
 if(target.heldPart&&target.heldPartHand===side)dropHeldPart(r,target,[0,1,0]);
 cast(r,{type:'gore',id:target.id,x:target.x,y:target.y+1.1,z:target.z,color:target.color,side,dir,yaw:target.yaw||0,monster:!!target.monster});
 return true;
}
function removeChunk(r,target,dir){
 const next=[1,2,4].find(bit=>!((target.lostChunks||0)&bit));if(!next)return false;
 target.lostChunks=(target.lostChunks||0)|next;newPart(r,target,'chunk',null,dir);
 for(let i=0;i<3;i++)bloodPatch(r,target.x+(Math.random()-.5)*.7,target.z+(Math.random()-.5)*.7,.17+Math.random()*.22);
 cast(r,{type:'ouch',id:target.id,damage:0,x:target.x,y:target.y+1,z:target.z,kind:'rip',dir});return true;
}
function hit(r,target,damage,source,kind,dir,zone='torso'){
 if(!target||!target.alive||target.spectating)return;
 const now=Date.now();
 // Damage to a specific monster arm progressively weakens it. The piece only
 // separates on the final qualifying hit, not when any arbitrary limb is hit.
 if(target.monster&&(zone==='left'||zone==='right')){
  const key=zone==='left'?'armDamageL':'armDamageR',bit=zone==='left'?1:2;
  if(!(target.lostArms&bit)){
   target[key]=(target[key]||0)+damage;
   if(target[key]>=MONSTER_ARM_BREAK_DAMAGE){target[key]=0;removeArm(r,target,zone,dir,now);}
  }
 }
 const applied=zone==='head'?Math.round(damage*1.3):damage;
 target.hp=Math.max(0,target.hp-applied);
 bloodPatch(r,target.x+(Math.random()-.5)*.45,target.z+(Math.random()-.5)*.45,kind==='head'||kind==='rip'?.68:.28);
 if(target.hp<=0){
  target.alive=false;target.corpse=true;target.headLost=(zone==='head'||kind==='head');target.bleedUntil=0;
  dropHeldPart(r,target,[0,2,0]);
  if(target.weapon!=='none'){r.pickups.push({id:'fallen-'+crypto.randomBytes(5).toString('hex'),x:target.x,z:target.z,type:target.weapon,availableAt:Date.now()+500,expiresAt:Date.now()+65000});target.weapon='none';}
  // No more whole-body explosion. Only the head detaches for a head removal;
  // a fatal torso shot leaves an intact fallen character during the aftermath.
  if(target.headLost)newPart(r,target,'head',null,dir);
  if(source){if(target.monster&&!source.monster&&!r.npcPractice)questEvent(source.socket,'hitMonster');source.kills++;if(source.socket.profile&&!r.npcPractice){source.socket.profile.stats.kills++;saveAccounts(source.socket.profileToken);profileMessage(source.socket);}}
  cast(r,{type:'pop',id:target.id,x:target.x,y:target.y,z:target.z,color:target.color,kind,monster:target.monster});
  cast(r,{type:'notice',text:target.name+(target.headLost?' lost their head!':' was eliminated!')});
 }else{
  if(target.monster&&source&&!source.monster&&!r.npcPractice)questEvent(source.socket,'hitMonster');
  cast(r,{type:'ouch',id:target.id,damage:applied,x:target.x,y:target.y+1,z:target.z,kind,dir});
 }
 winCheck(r);
}
function dist(a,b){return Math.hypot(a.x-b.x,a.z-b.z,(a.y||0)-(b.y||0));}
function nearest(r,p,range,dir,cone=-1){let best=null,d=Infinity;for(const target of players(r)){if(p.id===target.id||!target.alive||target.spectating)continue;const dd=dist(p,target);if(dd>range||dd>=d)continue;const vx=(target.x-p.x)/Math.max(dd,.001),vz=(target.z-p.z)/Math.max(dd,.001);if(cone>-1&&vx*dir[0]+vz*dir[2]<cone)continue;best=target;d=dd;}return best;}
function attack(r,p,msg){if(r.phase!=='playing'||!p.alive||p.spectating)return;const now=Date.now(),k=String(msg.kind||''),raw=Array.isArray(msg.dir)?msg.dir:[0,0,-1];let dir=[safe(raw[0],-1,1),safe(raw[1],-1,1),safe(raw[2],-1,1,-1)];const len=Math.hypot(...dir)||1;dir=dir.map(v=>v/len);const fxz=Math.hypot(dir[0],dir[2])||1,flat=[dir[0]/fxz,0,dir[2]/fxz];
 if(k==='roar'){if(!p.monster||now-p.lastRoar<8000)return;p.lastRoar=now;cast(r,{type:'attackFx',id:p.id,kind:'roar',x:p.x,y:1.2+p.y,z:p.z,dir});for(const target of players(r))if(p.id!==target.id&&target.alive&&dist(p,target)<4.1)hit(r,target,18,p,'roar',dir);return;}
 const cooldown=k==='blaster'?255:k==='knife'?480:k==='sword'?540:k==='mallet'?800:k==='punch'?530:k==='chomp'?1600:k==='rip'?1400:99999;if(p.lastAtkKind===k&&now-p.lastAtk<cooldown)return;
 if(p.monster&&p.disguised){p.disguised=false;cast(r,{type:'disguiseEnded',id:p.id});}
 if(p.monster?!(k==='punch'||k==='chomp'||k==='rip'):(k!==p.weapon))return;
 if(p.monster&&((k==='rip'&&(p.lostArms&1))||(k==='chomp'&&(p.lostArms&2))||(k==='punch'&&p.lostArms===3)))return;p.lastAtk=now;p.lastAtkKind=k;if(k!=='blaster')cast(r,{type:'attackFx',id:p.id,kind:k,x:p.x,y:1.2+p.y,z:p.z,dir,range:3});
 if(k==='blaster'){
  // The controller's aim ray is the source of truth. Never allow shots through
  // cover or the floor; draw the beam only as far as the first impact.
  const hand=Array.isArray(msg.origin)&&msg.origin.length===3&&msg.origin.every(Number.isFinite)?msg.origin:null;
  const safeHand=hand&&Math.hypot(hand[0]-p.x,hand[1]-(p.y+1.2),hand[2]-p.z)<2.65;
  const origin=safeHand?hand:[p.x,p.y+1.25,p.z];
  const impact=FrogyCombat.trace(origin,dir,WorldData.maps[r.map].cover,players(r),p.id,55);
  if(!impact)return;
  cast(r,{type:'attackFx',id:p.id,kind:'blaster',x:p.x,y:p.y+1.2,z:p.z,origin,dir,range:impact.distance,impact:impact.point});
  if(impact.target){const damage=impact.target.monster?65:45;hit(r,impact.target,damage,p,'blaster',dir,damageZone(impact.target,impact.point));send(p.socket,{type:'hitConfirm',target:impact.target.id,monster:!!impact.target.monster,damage});}
 }else if(k==='knife'||k==='sword'||k==='mallet'){
  // Trigger uses the tracked weapon hand, not just the frog's body center.
  // Allow a little controller/network lag but never accept a hand outside
  // arm reach, and never hit through a substantial solid cover structure.
  const hand=Array.isArray(msg.origin)&&msg.origin.length===3&&msg.origin.every(Number.isFinite)?msg.origin:null;
  const plausible=hand&&Math.hypot(hand[0]-p.x,hand[1]-(p.y+1.25),hand[2]-p.z)<2.85;
  const start=plausible?hand:[p.x,p.y+1.15,p.z];
  const reach=k==='sword'?2.85:k==='mallet'?2.20:1.70;
  const found=FrogyCombat.meleeTarget(start,dir,WorldData.maps[r.map].cover,players(r),p.id,reach);
  // Tracking may briefly drop the hand between grip and trigger: fall back to
  // a short and broadly forward swing from the player's actual body position.
  const t=found||(!plausible?nearest(r,p,k==='sword'?3.55:k==='mallet'?2.7:2.0,flat,-.48):null);
  if(t){const dmg=k==='sword'?(t.monster?97:74):k==='mallet'?(t.monster?112:91):(t.monster?85:58);hit(r,t,dmg,p,k,dir,damageZone(t,start));send(p.socket,{type:'hitConfirm',target:t.id,monster:!!t.monster,damage:dmg});}
 }else if(k==='punch'){const t=nearest(r,p,2.7,flat,-.35);if(t)hit(r,t,95,p,'punch',dir);
 }else if(k==='chomp'){const t=nearest(r,p,1.8,flat,-.4);if(t)hit(r,t,t.hp,p,'head',dir,'head');}
 else if(k==='rip'){const t=nearest(r,p,2.1,flat,-.35);if(t){
  // A single rip detaches only the selected limb. No instant elimination.
  const next=!(t.lostArms&1)?'left':!(t.lostArms&2)?'right':null;
  if(next){removeArm(r,t,next,dir,now);hit(r,t,Math.min(26,Math.max(1,t.hp-1)),p,'rip',dir);}
  else if(removeChunk(r,t,dir)){hit(r,t,Math.min(24,Math.max(1,t.hp-1)),p,'rip',dir);}
  else hit(r,t,t.hp,p,'head',dir,'head'); // eventually head tear, just the head falls
 }}
}
function voiceIceServers(){
 const out=[{urls:'stun:stun.l.google.com:19302'}];
 // Browser WebRTC peers need TURN on some carrier/NAT networks. Use short-lived
 // TURN credentials supplied by your relay provider, never a database password.
 const url=process.env.FROGY_TURN_URL;
 if(url&&/^turns?:/.test(url)&&process.env.FROGY_TURN_USERNAME&&process.env.FROGY_TURN_CREDENTIAL)
  out.push({urls:url.slice(0,350),username:process.env.FROGY_TURN_USERNAME.slice(0,180),credential:process.env.FROGY_TURN_CREDENTIAL.slice(0,250)});
 return out;
}
function onMessage(client,msg){if(!msg||typeof msg!=='object')return;
 if(msg.type==='vrPresence'){
  client.vrActive=msg.active===true;
  client.lastVRSeen=client.vrActive?Date.now():0;
  return;
 }
 if(msg.type==='hello'){setupProfile(client,msg);send(client,{type:'voice-config',iceServers:voiceIceServers()});return;}
 if(msg.type==='create'){newRoom(client,msg);if(client.room)send(client,{type:'roomResult',ok:true,code:client.room.code,message:'Private room created: '+client.room.code+' — share this code with your friend.'});return;}
 if(msg.type==='public'){publicRoom(client,msg);return;}
 if(msg.type==='publicHop'){if(client.room?.phase==='playing'&&!client.room?.players.get(client.id)?.spectating){send(client,{type:'error',message:'Wait until the match ends to server hop.'});return;}publicRoom(client,msg,true);return;}
 if(msg.type==='join'){
  const invite=String(msg.code||'').trim().toUpperCase().replace(/\s/g,'');
  if(!/^[A-Z2-9]{5}$/.test(invite)){
   send(client,{type:'roomResult',ok:false,code:invite,message:'Room codes have exactly 5 letters/numbers. Check the code on your friend\'s screen.'});return;
  }
  const r=rooms.get(invite);
  if(!r){send(client,{type:'roomResult',ok:false,code:invite,message:'Room '+invite+' is not active on this server. Have your friend stay in their private room.'});return;}
  if(r.players.size>=8){send(client,{type:'roomResult',ok:false,code:invite,message:'Room '+invite+' is full.'});return;}
  join(client,r,msg.name,msg.color);
  if(client.room===r)send(client,{type:'roomResult',ok:true,code:invite,message:'Joined room '+invite+'!'});
  return;
 }
 if(msg.type==='leave'){removeClient(client);send(client,{type:'left'});return;}
 if(msg.type==='sitOut'){const r=client.room,p=r?.players.get(client.id);if(r?.phase!=='playing'||!p)return;p.spectating=true;p.alive=false;dropHeldPart(r,p,[0,2,0]);if(p.weapon!=='none'){r.pickups.push({id:'left-'+crypto.randomBytes(4).toString('hex'),x:p.x,z:p.z,type:p.weapon,availableAt:Date.now()+800});p.weapon='none';}send(client,{type:'sitOutConfirmed',round:r.round});cast(r,{type:'notice',text:p.name+' returned to the waiting lobby'});winCheck(r);sync(r);return;}
 if(!client.profile)setupProfile(client,{});
 if(msg.type==='createRecoveryCode'){rotateRecoveryCode(client);return;}
 if(msg.type==='recoverProfile'){
  const now=Date.now();client.recoveryAttempts=(client.recoveryAttempts||[]).filter(t=>now-t<3600000);
  if(client.recoveryAttempts.length>=5)return send(client,{type:'recoveryResult',ok:false,message:'Too many attempts. Try again in one hour.'});
  client.recoveryAttempts.push(now);
  const code=normalizeRecoveryCode(msg.code);
  if(!/^FROG[A-HJ-NP-Z2-9]{16}$/.test(code))return send(client,{type:'recoveryResult',ok:false,message:'Enter the full FROG-XXXX-XXXX-XXXX-XXXX recovery code.'});
  const hash=hashRecoveryCode(code),match=Object.entries(accounts).find(([,p])=>p?.recoveryHash===hash);
  if(!match)return send(client,{type:'recoveryResult',ok:false,message:'Recovery code not found. Check each letter.'});
  // Do not allow a claim to silently join an active match as another account.
  if(client.room)removeClient(client);
  const [oldToken,p]=match;
  client.profileToken=oldToken;client.profile=normalizeProfile(p,oldToken);
  refreshDaily(client.profile,oldToken);client.profile.coins=client.profile.crickets;
  send(client,{type:'recoveryResult',ok:true,message:'Account recovered. Your old balance, items, cosmetics and stats are restored.'});
  rotateRecoveryCode(client); // Single-use restore; display a NEW backup code.
  socialMessage(client);notifyFriends();return;
 }
 if(msg.type==='rename'){
  const name=cleanFrogName(msg.name);
  if(!name||name.length<2)return send(client,{type:'nameResult',ok:false,message:'Use 2–18 letters, numbers, spaces or _ - apostrophe. Role names are reserved.'});
  const now=Date.now();if(now-(client.lastRenameAt||0)<4000)return send(client,{type:'nameResult',ok:false,message:'Please wait a few seconds before changing your name again.'});
  client.lastRenameAt=now;client.profile.name=name;saveAccounts(client.profileToken);
  if(client.room){const frog=client.room.players.get(client.id);if(frog){frog.name=name;sync(client.room);}}
  profileMessage(client);notifyFriends();send(client,{type:'nameResult',ok:true,name,message:'Your frog name is now '+name+'.'});return;
 }
 if(msg.type==='redeemCode'){
  const inputCode=String(msg.code||'').trim().toUpperCase();
  if(inputCode==='NPC'){send(client,{type:'codeResult',code:'NPC',...spawnPracticeNpc(client)});return;}
  // Ephemeral per-socket effect. No permanent account data or redemption marker.
  if(inputCode==='HROHN'||inputCode==='TKDYP'||inputCode==='STOP'){
   // These are socket/session effects only. Never add them to redeemedCodes
   // or profile persistence. STOP cancels BOTH boosts at once.
   if(inputCode==='STOP'){
    client.sessionHrohn=false;
    client.sessionTkdyp=false;
   }else if(inputCode==='HROHN')client.sessionHrohn=true;
   else client.sessionTkdyp=true;
   if(client.room){const frog=client.room.players.get(client.id);if(frog)frog.sessionSpeed=!!client.sessionHrohn;sync(client.room);}
   profileMessage(client);
   const message=inputCode==='HROHN'?'HROHN active: 2x speed until STOP or disconnect. Stacks with Mega Frog and Swift Legs.'
    :inputCode==='TKDYP'?'TKDYP active: 0-second tongue grapple cooldown on both hands until STOP or disconnect.'
    :'STOP: HROHN speed boost and TKDYP grapple spam both disabled.';
   send(client,{type:'codeResult',ok:true,code:inputCode,message});return;
  }
  const result=Promo.redeem(client.profile,msg.code);
  if(result.ok){saveAccounts(client.profileToken);profileMessage(client);if(client.room){const frog=client.room.players.get(client.id);if(frog)frog.equipped={...client.profile.equipped};sync(client.room);}}
  send(client,{type:'codeResult',...result});return;
 }
 // Tools and quests are server-authoritative. Tools remain in inventory until activated in a match.
 if(msg.type==='buyTool'){
  const item=TOOL_IDS.get(String(msg.item||'')),p=client.profile;
  if(!item)return send(client,{type:'toolResult',ok:false,message:'Unknown tool.'});
  if(p.dabloons<item.price)return send(client,{type:'toolResult',ok:false,message:'Not enough Dabloons.'});
  p.dabloons-=item.price;p.tools[item.id]=(p.tools[item.id]||0)+1;saveAccounts(client.profileToken);
  profileMessage(client);send(client,{type:'toolResult',ok:true,message:'Bought '+item.name+'. Saved in Inventory until used.'});return;
 }
 if(msg.type==='activateTool'){
  const item=TOOL_IDS.get(String(msg.item||'')),p=client.room?.players.get(client.id),r=client.room;
  const fail=reason=>send(client,{type:'toolResult',ok:false,message:reason});
  if(!item||!p||!r||r.phase!=='playing'||p.spectating||!p.alive)return fail('Tools only work during your active round.');
  if((p.monster?'monster':'survivor')!==item.role)return fail('That tool cannot be used by your current role.');
  if(p.usedTools?.[item.id])return fail('You already used this tool this round.');
  if(!(client.profile.tools[item.id]>0))return fail('You do not own this tool.');
  client.profile.tools[item.id]--;p.usedTools[item.id]=true;p.activeTools[item.id]=true;
  if(item.id==='shapeshift')p.disguised=true;
  if(item.id==='rocket')p.rocketUntil=Date.now()+16000;
  saveAccounts(client.profileToken);profileMessage(client);
  send(client,{type:'toolActivated',id:item.id,round:r.round,until:p.rocketUntil||0,message:item.id==='rocket'?'Rocket boost ready: hold A for 16 seconds!':item.name+' activated!'});
  if(item.id==='jumpscare'){
   for(const target of players(r))if(target.id!==p.id&&!target.monster&&target.alive&&dist(p,target)<12)
    send(target.socket,{type:'bogScare',from:p.id});
   p.activeTools.jumpscare=false;
  }
  // Rocket boost remains active until its 16-second expiry; no automatic launch.
  cast(r,{type:'toolFx',id:p.id,tool:item.id});sync(r);return;
 }
 if(msg.type==='friendRequest'){
  const id=String(msg.publicId||''),self=client.profile,target=accountByPublicId(id),fail=x=>send(client,{type:'socialResult',ok:false,message:x});
  if(!target||id===self.publicId)return fail('Frog not found.');
  if(self.friends.includes(id))return fail('Already friends!');
  if(!self.friendRequests.includes(id))self.friendRequests.push(id);
  if(target.profile.friendRequests.includes(self.publicId)){
   self.friends.push(id);target.profile.friends.push(self.publicId);
   self.friendRequests=self.friendRequests.filter(x=>x!==id);
   target.profile.friendRequests=target.profile.friendRequests.filter(x=>x!==self.publicId);
   saveAccounts(client.profileToken);saveAccounts(target.token);
   for(const c of clients.values())if(c.profileToken===target.token||c.profileToken===client.profileToken){profileMessage(c);send(c,{type:'socialResult',ok:true,message:'You and '+(target.profile.name||'frog')+' are now friends!'});}
  }else{
   saveAccounts(client.profileToken);for(const c of clients.values())if(c.profileToken===target.token)send(c,{type:'socialResult',ok:true,message:self.name+' sent a friend request. Send one back to become friends.'});
   send(client,{type:'socialResult',ok:true,message:'Friend request sent. They must send one back.'});
  }
  notifyFriends();return;
 }
 if(msg.type==='friendJoin'){
  const id=String(msg.publicId||''),friend=client.profile.friends.includes(id)?onlineClientByPublicId(id):null;
  if(!friend?.room)return send(client,{type:'socialResult',ok:false,message:'Friend is not online in a room.'});
  if(friend.room.players.size>=8)return send(client,{type:'socialResult',ok:false,message:'Friend’s room is full.'});
  join(client,friend.room,client.profile.name,client.profile.color);send(client,{type:'socialResult',ok:true,message:'Joined your friend’s lobby.'});return;
 }
 if(msg.type==='kickPlayer'){
  const r=client.room,target=r?.players.get(String(msg.playerId||''));
  if(!Promo.canModerate(client.profile))return send(client,{type:'moderationResult',ok:false,message:'Not authorized to kick players.'});
  if(!target||target.isNpc||target.id===client.id)return send(client,{type:'moderationResult',ok:false,message:'Select a real frog in your room.'});
  if(Promo.canModerate(target.socket.profile))return send(client,{type:'moderationResult',ok:false,message:'Cannot kick another moderator or owner.'});
  const now=Date.now();client.kicks=(client.kicks||[]).filter(t=>now-t<3600000);
  if(client.kicks.length>=5)return send(client,{type:'moderationResult',ok:false,message:'Kick limit reached. Contact the owner.'});
  client.kicks.push(now);
  if(!r.kickedUntil)r.kickedUntil=new Map();
  r.kickedUntil.set(target.socket.profile.publicId,now+15*60*1000);
  saveReport({at:new Date(now).toISOString(),kind:'moderator-kick',from:client.profile.publicId,to:target.socket.profile.publicId,room:r.code,reason:'In-game moderation'});
  send(target.socket,{type:'kicked',message:'You were removed from this room by a moderator. You may join another lobby.'});
  removeClient(target.socket);
  send(client,{type:'moderationResult',ok:true,message:'Player removed from this room for 15 minutes.'});
  return;
 }
 if(msg.type==='reportPlayer'){
  const r=client.room,target=r?.players.get(String(msg.playerId||''));
  if(!target||target.isNpc||target.id===client.id)return send(client,{type:'reportResult',ok:false,message:'Choose another player in your lobby.'});
  const reason=['Harassment','Cheating','Offensive name','Other'].includes(msg.reason)?msg.reason:'Other';
  const now=Date.now();client.reports=(client.reports||[]).filter(t=>now-t<3600000);
  if(client.reports.length>=3)return send(client,{type:'reportResult',ok:false,message:'Report limit reached. Try again later.'});
  client.reports.push(now);saveReport({at:new Date(now).toISOString(),from:client.profile.publicId,to:target.socket.profile?.publicId||'',room:r.code,reason});
  send(client,{type:'reportResult',ok:true,message:'Report received. Reports require a human moderator to review.'});return;
 }
 if(msg.type==='buy'){const item=SHOP_BY_ID.get(msg.item);const p=client.profile;refreshDaily(p,client.profileToken);const fail=(reason)=>{send(client,{type:'shopResult',ok:false,item:msg.item,message:reason});return;};if(!item)return fail('That item is not in the shop.');if(item.lockedByCode)return fail('Unlock this badge using its code.');if(p.inventory.includes(item.id))return fail('You already own that cosmetic.');if(p.crickets<item.price)return fail('You need '+(item.price-p.crickets)+' more Crickets for '+item.name+'. Come back after midnight Eastern!');p.crickets-=item.price;p.coins=p.crickets;p.inventory.push(item.id);p.equipped[item.slot]=item.id;saveAccounts(client.profileToken);profileMessage(client);send(client,{type:'shopResult',ok:true,item:item.id,message:'Purchased '+item.name+'! Equipped automatically.'});if(client.room){const frog=client.room.players.get(client.id);frog.equipped={...p.equipped};sync(client.room);}return;}
 if(msg.type==='equip'){const item=SHOP_BY_ID.get(msg.item);const slot=msg.slot||item?.slot;if(!['hat','face','back','badge'].includes(slot))return;if(msg.item!=='none'&&(!item||item.slot!==slot||!client.profile.inventory.includes(item.id)))return;client.profile.equipped[slot]=msg.item;saveAccounts(client.profileToken);profileMessage(client);if(client.room){const frog=client.room.players.get(client.id);frog.equipped={...client.profile.equipped};sync(client.room);}return;}
 if(msg.type==='color'){
  const next=String(msg.color||'').trim().toLowerCase();
  if(!validColor(next)){
   send(client,{type:'colorResult',ok:false,message:'Invalid color. Enter three RGB digits (0 to 9), such as 596.'});return;
  }
  client.profile.color=next;
  if(client.room){const frog=client.room.players.get(client.id);if(frog)frog.color=next;}
  saveAccounts(client.profileToken);
  profileMessage(client);
  if(client.room)sync(client.room);
  send(client,{type:'colorResult',ok:true,color:next,message:'Color saved: '+(next.startsWith('rgb-')?next.slice(4):next)+'. Your frog and mirror have been updated.'});
  return;
 }
 const r=client.room;if(!r)return;const p=r.players.get(client.id);if(!p)return;
 if(msg.type==='vote'){if(r.phase==='playing')return;const n=Number(msg.index);if(!Number.isInteger(n)||n<0||n>2)return;r.votes.set(p.id,n);sync(r);return;}
 if(msg.type==='voice-ready'){client.voiceEnabled=msg.enabled===true;cast(r,{type:'voice-ready',from:client.id,enabled:client.voiceEnabled},client.id);send(client,{type:'voice-peers',ids:players(r).filter(v=>v.id!==client.id&&clients.get(v.id)?.voiceEnabled).map(v=>v.id)});return;}
 if(msg.type==='rtc'){const to=String(msg.to||''),dest=clients.get(to),data=msg.data;if(!client.voiceEnabled||!dest?.voiceEnabled||dest.room!==r||!data||typeof data!=='object'||JSON.stringify(data).length>15000)return;if(!['offer','answer','candidate'].includes(data.kind))return;send(dest,{type:'rtc',from:client.id,data});return;}
 if(msg.type==='start'){if(p.id===r.host&&r.phase==='lobby'&&r.players.size>=2)prepare(r);return;}
 if(msg.type==='grab'){
  if(r.phase!=='playing'||!p.alive||p.spectating)return;
  const side=msg.hand==='left'?'left':'right',at=side==='left'?p.l:p.rr;
  if((p.lostArms||0)&(side==='left'?1:2))return send(client,{type:'grabResult',ok:false,reason:'That arm was torn off! Use your other paw.'});
  const q=msg.handPosition;
  // Fresh, controller-provided wrist location is useful at grab time but never
  // accept a wrist outside a reasonable physical body radius.
  const updated=Array.isArray(q)&&q.length===3&&q.every(Number.isFinite)
   &&Math.hypot(q[0]-p.x,q[2]-p.z)<2.55&&q[1]>=p.y-.20&&q[1]<=p.y+3.1?q:null;
  if(!at&&!updated){send(client,{type:'grabResult',ok:false,reason:'Your hand must be tracked to grab.'});return;}
  const origin=updated||[at[0],at[1],at[2]];
  if(Math.hypot(origin[0]-p.x,origin[2]-p.z)>2.9||Math.abs(origin[1]-(p.y+1))>2.2)return;
  const parts=(r.parts||[]).filter(q=>!q.heldBy).map(q=>({kind:'part',thing:q,d:Math.hypot(q.x-origin[0],q.y-origin[1],q.z-origin[2])}));
  const weapons=p.monster?[]:r.pickups.filter(w=>w.availableAt<=Date.now()&&(!w.expiresAt||Date.now()<w.expiresAt)).map(w=>({kind:w.type==='medkit'?'medkit':'weapon',thing:w,d:Math.hypot(w.x-origin[0],.58-origin[1],w.z-origin[2])}));
  const closest=[...parts,...weapons].filter(q=>q.d<1.85).sort((a,b)=>a.d-b.d)[0];
  if(!closest){send(client,{type:'grabResult',ok:false,reason:'Move your hand near a weapon, medkit, or fallen frog part.'});return;}
  if(closest.kind==='medkit'){
   if(p.hp>=p.maxHp&&!p.bleedUntil){send(client,{type:'grabResult',ok:false,reason:'Health is already full — medkit saved.',kind:'medkit',fullHealth:true});return;}
   const before=p.hp;p.hp=FrogyCombat.heal(p.hp,p.maxHp,MEDKIT_HEAL);p.bleedUntil=0;p.nextBleedPatchAt=0;
   r.pickups=r.pickups.filter(w=>w.id!==closest.thing.id);
   send(client,{type:'medkitUsed',before,after:p.hp,maxHp:p.maxHp,healed:p.hp-before});
   cast(r,{type:'medkitFx',id:p.id,x:p.x,y:p.y+1,z:p.z});
   sync(r);return;
  }
  if(p.heldPart&&p.heldPartHand===side)dropHeldPart(r,p,[0,1.5,0]);
  if(closest.kind==='part'){
   if(p.heldPart)dropHeldPart(r,p,[0,1.5,0]);
   if(p.weapon!=='none'&&p.heldHand===side){r.pickups.push({id:'swap-'+crypto.randomBytes(5).toString('hex'),x:p.x,z:p.z,type:p.weapon,availableAt:Date.now()+700});p.weapon='none';}
   closest.thing.heldBy=p.id;closest.thing.heldHand=side;closest.thing.vx=closest.thing.vy=closest.thing.vz=0;p.heldPart=closest.thing.id;p.heldPartHand=side;
   cast(r,{type:'partGrabbed',id:closest.thing.id,by:p.id,hand:side});
  }else{
   if(p.heldPart&&p.heldPartHand===side)dropHeldPart(r,p,[0,1.5,0]);
   if(p.weapon!=='none')r.pickups.push({id:'swap-'+crypto.randomBytes(5).toString('hex'),x:p.x,z:p.z,type:p.weapon,availableAt:Date.now()+800,expiresAt:Date.now()+55000});
   p.weapon=closest.thing.type;p.heldHand=side;
   // Consumed pickups must never silently reappear while equipped.
   r.pickups=r.pickups.filter(w=>w.id!==closest.thing.id);
   cast(r,{type:'pickupFx',id:p.id,weapon:p.weapon,x:closest.thing.x,z:closest.thing.z});
  }
  if(closest.kind==='weapon'&&!r.npcPractice)questEvent(client,'grabWeapon');send(client,{type:'grabResult',ok:true,kind:closest.kind,hand:side,id:closest.thing.id});sync(r);return;
 }
 if(msg.type==='dropPart'){
  if(r.phase!=='playing'||!p.heldPart||p.heldPartHand!==(msg.hand==='left'?'left':'right'))return;
  const id=p.heldPart;if(dropHeldPart(r,p,msg.velocity))cast(r,{type:'partThrown',id,by:p.id});sync(r);return;
 }
 if(msg.type==='drop'){
  if(r.phase!=='playing'||p.weapon==='none'||p.heldHand!==(msg.hand==='left'?'left':'right'))return;
  const type=p.weapon;p.weapon='none';const at=p.heldHand==='left'?p.l:p.rr,radius=Math.min(2.0,Math.hypot((at?.[0]||p.x)-p.x,(at?.[2]||p.z)-p.z));
  r.pickups.push({id:'drop-'+crypto.randomBytes(5).toString('hex'),x:at?.[0]??p.x,z:at?.[2]??p.z,type,availableAt:Date.now()+500,expiresAt:Date.now()+55000});
  cast(r,{type:'dropFx',id:p.id,weapon:type,x:p.x,z:p.z});sync(r);return;
 }
 if(msg.type==='move'){if(r.phase==='playing'&&(p.spectating||!p.alive))return;
  let x=safe(msg.x,-WorldData.SIZE+1,WorldData.SIZE-1,p.x),y=safe(msg.y,0,p.activeTools?.rocket?15:8,p.y),z=safe(msg.z,-WorldData.SIZE+1,WorldData.SIZE-1,p.z);
  if(p.stunUntil>Date.now()){x=p.x;z=p.z;}const dr=Math.hypot(x,z),max=WorldData.SIZE-1;if(dr>max){x=x/dr*max;z=z/dr*max;}
  if(r.phase!=='playing'){
   const q=FrogyCollision.resolveBodyCircle(x,z,.31,'hub',null,y);x=q.x;z=q.z;y=safe(y,0,5.5,p.y);
  }else{
   // The Quest client already runs a continuous swept collision for its actual
   // tracked headset. Re-projecting the *network head position* around every
   // arena prop makes remote avatars snap/jitter at crowded maps because the
   // physical headset offset differs from the virtual body rig. Only clamp
   // the arena perimeter here; the authored hand and weapon obstacles remain.
   const edge=WorldData.SIZE-.45,dist=Math.hypot(x,z);
   if(dist>edge){x=x/dist*edge;z=z/dist*edge;}
  }
  p.x=x;p.y=y;p.z=z;p.yaw=safe(msg.yaw,-Math.PI*100,Math.PI*100,p.yaw);p.mouth=safe(msg.mouth,0,1,0);
  p.lYaw=safe(msg.lYaw,-Math.PI*100,Math.PI*100,p.yaw);p.rYaw=safe(msg.rYaw,-Math.PI*100,Math.PI*100,p.yaw);
  const validBasis=b=>Array.isArray(b)&&b.length===9&&b.every(v=>Number.isFinite(v)&&Math.abs(v)<=1.01)?b.map(v=>+v):null;
  p.lBasis=validBasis(msg.lBasis);p.rBasis=validBasis(msg.rBasis);
  // These are visual floor markers, never additional collision surfaces.
  const validFloorY=n=>typeof n==='number'&&Number.isFinite(n)&&n>=-.1&&n<=14?n:null;
  p.lFloorY=validFloorY(msg.lFloorY);p.rFloorY=validFloorY(msg.rFloorY);
  const validCurl=v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&n>=0&&n<=1)?v.map(n=>+n):[0,0,0];
  p.lCurl=validCurl(msg.lCurl);p.rCurl=validCurl(msg.rCurl);
  p.bodyYaw=safe(msg.bodyYaw,-Math.PI*100,Math.PI*100,p.yaw);p.bodyPitch=safe(msg.bodyPitch,-1,1,0);p.bodyLean=safe(msg.bodyLean,-1,1,0);p.bodyLift=safe(msg.bodyLift,-1,1,0);p.avatarScale=safe(msg.avatarScale,1.25,2.65,2.65);
  const tongue=Array.isArray(msg.tongue)&&msg.tongue.length===3&&msg.tongue.every(Number.isFinite)?msg.tongue:null;
  p.tongue=!p.monster&&tongue&&Math.hypot(tongue[0]-p.x,tongue[1]-(p.y+1.45),tongue[2]-p.z)<=24?tongue:null;
  // Controller positions are WORLD coordinates; never clamp X/Z to +/-14.
  // That used to erase hands for frogs spawned near the outer edges of the 130m maps.
  const hand=v=>{if(!Array.isArray(v)||v.length!==3||!v.every(q=>Number.isFinite(Number(q))))return null;
   const hx=safe(v[0],p.x-3.3,p.x+3.3,p.x),hy=safe(v[1],Math.max(0,p.y-.7),p.y+4.1,p.y+1),hz=safe(v[2],p.z-3.3,p.z+3.3,p.z);
   return [hx,hy,hz];};
  // A one-frame controller tracking drop should not make an avatar lose an arm.
  const hl=hand(msg.l),hr=hand(msg.r),clock=Date.now();
  if(p.lostArms&1)p.l=null;else if(hl){p.l=hl;p.lAt=clock;}else if(clock-(p.lAt||0)>1300)p.l=null;
  if(p.lostArms&2)p.rr=null;else if(hr){p.rr=hr;p.rrAt=clock;}else if(clock-(p.rrAt||0)>1300)p.rr=null;
  // Compact motion packets fill gaps between full state snapshots. No client
  // can impersonate anyone: the identity and validated poses come from p.
  if(clock-(p.lastMotionCast||0)>=75){p.lastMotionCast=clock;cast(r,{type:'motion',id:p.id,at:clock,x:p.x,y:p.y,z:p.z,yaw:p.yaw,bodyYaw:p.bodyYaw,l:p.l,rr:p.rr,lBasis:p.lBasis,rBasis:p.rBasis,lCurl:p.lCurl,rCurl:p.rCurl,mouth:p.mouth},p.id);}
  return;
 }
 if(msg.type==='monsterZap'){
  const now=Date.now();
  if(r.phase!=='playing'||!p.monster||!p.alive||p.spectating||now<(p.zapReadyAt||0))return;
  const dir=Array.isArray(msg.dir)&&msg.dir.length===3&&msg.dir.every(Number.isFinite)?msg.dir:null;
  if(!dir||Math.hypot(...dir)<.2)return;
  const d=dir.map(v=>v/Math.hypot(...dir));
  const origin=[p.x,p.y+1.30,p.z]; // server-owned attack origin matches survivor body height
  const impact=FrogyCombat.trace(origin,d,WorldData.maps[r.map].cover,players(r),p.id,17);
  p.zapReadyAt=now+9000;
  if(p.disguised){p.disguised=false;cast(r,{type:'disguiseEnded',id:p.id});}
  cast(r,{type:'electricZapFx',id:p.id,x:p.x,y:p.y+1.30,z:p.z,origin,dir:d,impact:impact?.point||origin.map((v,i)=>v+d[i]*17)});
  if(impact?.target&&!impact.target.monster&&impact.target.alive){
   impact.target.stunUntil=now+3000;
   send(impact.target.socket,{type:'electricStunned',until:impact.target.stunUntil});
  }
  sync(r);return;
 }
 if(msg.type==='attack')attack(r,p,msg);
}
let lastAdvance=Date.now();function advance(){const now=Date.now(),dt=Math.min(.30,(now-lastAdvance)/1000);lastAdvance=now;for(const r of rooms.values()){
 // Tiny idle Tadpole wiggle only. No chasing, attacking, or extra physics.
 if(r.npcPractice)for(const npc of players(r).filter(p=>p.isNpc&&p.alive)){
  const t=(now-(npc.idleEpoch||now))/1000;
  const wx=(npc.idleAnchorX??npc.x)+Math.sin(t*.65)*.13;
  const wz=(npc.idleAnchorZ??npc.z)+Math.sin(t*.46+1.1)*.11;
  const mode=r.phase==='playing'?'arena':'hub';
  const fixed=FrogyCollision.resolveBodyCircle(wx,wz,.31,mode,mode==='hub'?null:{SIZE:WorldData.SIZE,cover:WorldData.maps[r.map].cover},npc.y);
  if(Math.hypot(fixed.x-wx,fixed.z-wz)<.02){npc.x=wx;npc.z=wz;}
  npc.yaw=Math.sin(t*.63)*.15;npc.bodyYaw=npc.yaw;
  npc.bodyPitch=Math.sin(t*.8)*.045;npc.mouth=.08+Math.max(0,Math.sin(t*.8))*.05;
 }
 r.pickups=r.pickups.filter(w=>!w.expiresAt||now<w.expiresAt);r.parts=(r.parts||[]).filter(q=>q.expiresAt>now);if(r.phase==='playing'){
  stepParts(r,dt);
  for(const p of players(r)){if(p.rocketUntil&&now>=p.rocketUntil){p.rocketUntil=0;if(p.activeTools)p.activeTools.rocket=false;}}
  // Continue leaving visible blood trails while a fresh torn-arm wound bleeds.
  for(const injured of players(r))if(injured.alive&&!injured.monster&&injured.bleedUntil&&injured.lostArms&&now>=(injured.nextBleedPatchAt||0)){
   bloodPatch(r,injured.x+(Math.random()-.5)*.65,injured.z+(Math.random()-.5)*.65,.10+Math.random()*.28);
   injured.nextBleedPatchAt=now+740;
  }
  // Losing one arm must never kill a survivor automatically. The short bleeding
  // effect ends visually while the remaining arm stays fully usable.
  for(const injured of players(r))if(injured.bleedUntil&&now>=injured.bleedUntil)injured.bleedUntil=0;
  for(const beast of players(r))if(beast.monster&&beast.alive){
   for(const [side,bit,key] of [['left',1,'armRegrowLeftAt'],['right',2,'armRegrowRightAt']]){
    if((beast.lostArms&bit)&&beast[key]&&now>=beast[key]){
     beast.lostArms&=~bit;beast[key]=0;beast[side==='left'?'armDamageL':'armDamageR']=0;
     cast(r,{type:'regrow',id:beast.id,side,x:beast.x,y:beast.y+1.25,z:beast.z});
    }
   }
  }
 }
 if(r.phase==='lobby'&&r.players.size>=2)prepare(r);
 if(r.phase==='countdown'&&now>=r.phaseEnd)begin(r);
 if(r.phase==='playing'&&now>=r.phaseEnd){if(r.finalPending)finish(r,r.finalPending.winner,r.finalPending.reason);else finish(r,'The frogs','TIME UP! Surviving frogs win!');}
 if(r.phase==='intermission'&&now>=r.phaseEnd){r.phase='lobby';r.phaseEnd=0;}
 // Refresh daily quests and crickets for online frogs at midnight Eastern, without reconnecting.
 for(const p of players(r)){const c=p.socket;if(!c.profile)continue;if(c.profile.quests.day!==easternDay(now)||c.profile.lastCricketDay!==easternDay(now)){const bonus=refreshDaily(c.profile,c.profileToken,now);saveAccounts(c.profileToken);profileMessage(c,bonus);}}
 sync(r);
}}
const timer=setInterval(advance,240);timer.unref?.();
function saveReport(report){
 // Reports are private moderation records. On Render, configure DATABASE_URL for durable storage.
 try{fs.mkdirSync(DATA_DIR,{recursive:true});fs.appendFileSync(path.join(DATA_DIR,'reports.jsonl'),JSON.stringify(report)+'\n');}catch(e){console.error('Local report persistence failed:',e.message);}
 if(db)dbQueue=dbQueue.then(()=>db.query('INSERT INTO frogy_reports (record) VALUES ($1::jsonb)',[JSON.stringify(report)])).catch(e=>console.error('Database report write failed:',e.message));
}
const TYPE={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webmanifest':'application/manifest+json; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.ogg':'audio/ogg','.glb':'model/gltf-binary'};
const server=http.createServer((req,res)=>{if(req.url==='/api/online'){res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, max-age=0','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify({playersOnline:liveVRCount(),scope:'immersive-vr',updatedAt:Date.now()}));return;}
 if(req.url==='/health'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({ok:true,version:'23.0.0',rooms:rooms.size,playersOnline:liveVRCount(),profileStorage:saveMode(),databaseConnected:!!db,durability:db?'database':saveMode()==='configured-disk'?'disk-mount-not-verified':'ephemeral'}));return;}
 const url=new URL(req.url||'/','http://localhost'),p=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname,fp=path.resolve(ROOT,'.'+p);if(!fp.startsWith(ROOT+path.sep)){res.writeHead(403);res.end();return;}
 fs.readFile(fp,(err,data)=>{if(err){res.writeHead(404,{'Content-Type':'text/plain'});res.end('Not found');return;}res.writeHead(200,{'Content-Type':TYPE[path.extname(fp)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(data);});
});
server.on('upgrade',(req,socket)=>{if(req.url!=='/ws'||String(req.headers.upgrade||'').toLowerCase()!=='websocket'||!req.headers['sec-websocket-key']){socket.destroy();return;}
 const accept=crypto.createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
 const client={id:uid(),socket:null,room:null,profile:null,profileToken:null,voiceEnabled:false};clients.set(client.id,client);
 let buffer=Buffer.alloc(0);const conn={closed:false,send(str){if(socket.destroyed)return;const body=Buffer.from(str);let hdr;if(body.length<126)hdr=Buffer.from([129,body.length]);else if(body.length<65536){hdr=Buffer.alloc(4);hdr[0]=129;hdr[1]=126;hdr.writeUInt16BE(body.length,2);}else return;socket.write(Buffer.concat([hdr,body]));}};client.socket=conn;
 function gone(){if(conn.closed)return;conn.closed=true;removeClient(client);clients.delete(client.id);}
 socket.on('data',chunk=>{buffer=Buffer.concat([buffer,chunk]);if(buffer.length>200000){socket.destroy();return;}
 while(buffer.length>=2){const op=buffer[0]&15,masked=!!(buffer[1]&128);let len=buffer[1]&127,head=2;if(len===126){if(buffer.length<4)return;len=buffer.readUInt16BE(2);head=4;}else if(len===127){socket.destroy();return;}if(!masked){socket.destroy();return;}if(buffer.length<head+4+len)return;
  const mask=buffer.subarray(head,head+4),data=buffer.subarray(head+4,head+4+len),dec=Buffer.alloc(len);for(let i=0;i<len;i++)dec[i]=data[i]^mask[i%4];buffer=buffer.subarray(head+4+len);
  if(op===8){socket.end();return;}if(op===9){socket.write(Buffer.from([138,0]));continue;}if(op!==1)continue;try{onMessage(client,JSON.parse(dec.toString('utf8')));}catch(e){send(conn,{type:'error',message:'Invalid message'});}
 }
 });socket.on('error',gone);socket.on('close',gone);socket.on('end',gone);
});
if(require.main===module){
 initDatabase().then(()=>server.listen(PORT,'0.0.0.0',()=>console.log(`🐸 Frogy server on http://localhost:${PORT} · profile storage ${saveMode()}`))).catch(e=>{console.error('Database initialization failed. Refusing to launch with unsafe partial persistence:',e);process.exit(1);});
 // Render sends SIGTERM on deployment; drain queued database writes before exit.
 process.on('SIGTERM',()=>{server.close();dbQueue.finally(()=>db?.end().finally(()=>process.exit(0))||process.exit(0));});
}
module.exports={server,SHOP,MAPS,rooms,accounts,initDatabase,Economy,__test:{damageZone,removeArm,removeChunk,hit,advance}};
