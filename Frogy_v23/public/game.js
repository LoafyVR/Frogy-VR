'use strict';
/* FROGY 19 — Approved 17.2 locomotion preserved; arena and combat polish. */
const $=s=>document.querySelector(s), canvas=$('#gl');
const ui={home:$('#home'),lobby:$('#lobby'),hud:$('#hud'),vrbar:$('#vrbar'),bottom:$('#bottomhelp'),error:$('#error'),toast:$('#toast'),end:$('#endPanel'),cross:$('#crosshair')};
const PALETTE={mint:[.54,.94,.63],pink:[1,.63,.77],lilac:[.74,.63,1],blue:[.51,.82,1],peach:[1,.78,.56],lime:[.79,.94,.46]};
const MAPS=WorldData.maps, WPN=WorldData.weapons;
function frogColor(code){if(typeof code==='string'&&/^rgb-[0-9]{3}$/.test(code))return [...code.slice(4)].map(n=>Number(n)/9);return PALETTE[code]||PALETTE.mint;}
function cssFrogColor(code){return 'rgb('+frogColor(code).map(n=>Math.round(n*255)).join(',')+')';}
const TAU=6.28318530718,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),rand=(a,b)=>a+Math.random()*(b-a);
let clientId='',room='',phase='home',remaining=0,roundStartSeconds=null,aftermathActive=false,mapIndex=0,round=0,chosenColor='mint',chosenName='Lil Frog',ws=null,me=null;
let remoteAnimation=new Map(),remoteMotion=new Map(),all=[],pickups=[],worldParts=[],worldBlood=[],partVisual=new Map(),fx=[],beams=[],rags=[],puddles=[],announcements=[],session=null,refSpace=null,referenceShift=0,rendererFrames=0;
let accountRecoveryCode='',profileReady=false,autoJoinRequested=false,autoJoinOnce=false,menuLatchState={armed:true,releasedAt:null,pressed:false};
// Locomotion state is independent of weapons, tongue, animations and menus.
let strokeGates={left:null,right:null},strokeFiltered={left:null,right:null},locomotionStandingHeight=1.7,headPlanar={x:0,z:0},previousHeadPlanar=null;
let lastTick=0,lastNet=0,lastPresence=0,lastUI=0,lastBoard=0,vrPos={x:0,y:0,z:0},vel={x:0,y:0,z:0},grounded=true,prevHands={},vrInput={right:null,left:null},lastButtons={},pawContacts={},lastKnownHands={},lastTriggerBySide={left:0,right:0},lastMenuToggleAt=-1e9,lastJumpAt=-1e9,remoteSmooth=new Map();
let dx=0,dz=0,dy=0,lookYaw=0,lookPitch=0,keys={},inDesktop=false,noticeTimer=null;
let selectedVisibility='private',shopPending=null;
let clingState=FrogyCling.initial(),clingActive=false,clingClimb=0,clingLockUntil=0,clingSoundAt=0;
let lastMonsterAutoHopAt=-1e9;
let promoAnimation=null,lastWallAt={left:-Infinity,right:-Infinity};
let tongues={left:{active:false,readyAt:0},right:{active:false,readyAt:0}},tongueReadyAt=0,lastTongueButtonAt=-Infinity,currentMouth=null,pendingJumpAt=-Infinity,roundNotice=null,noticePaintAt=0,extraJumpUsed=false,rocketFlashAt=0,lastPalmPushOffAt=-1e9;
let lastAutoBlasterAt=0,lastBleedFX=0,lastHeartbeat=0,lastHandThump=0,vrMenuOpen=true,localPractice=false,practiceMonster=null,practiceMap=0,headHeight=1.65,lastPushAt=0,lastGroundAt=0,turnYaw=0,stickLatched=false,lastActiveMenu=false,missingControllerSince={left:0,right:0},trackingWarning="",xrRenderFailures=0;
let bodyTrack={yaw:0,pitch:0,lean:0,height:1.65},floorHeightCalibrated=false,usingLocalFloor=true;
let rocketBoostUntil=0, rocketBoostHeld=false, lastElectricAt=0;
let audio, profile={coins:0,inventory:[],equipped:{hat:'none',face:'none',back:'none',badge:'none'},color:'mint',bonus:0}, catalog=[],myVote=-1,nextMapIndex=0,activeTab='pond';
function isHub(){return FrogyMotion.isLobby(phase,me?.spectating);}
function sound(which=0){FrogyAudio.play(['ui','grab','hit','round','coin'][which]||'ui');}

function toast(t,delay=2500){ui.toast.textContent=t;ui.toast.classList.add('show');clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>ui.toast.classList.remove('show'),delay);}
function send(obj){
 // The browser page is a VR launcher, never a desktop/mobile game.
 // Server still handles normal multiplayer profiles before headset entry.
 if(!session && !['hello','createRecoveryCode','recoverProfile'].includes(obj.type))return;
 if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify(obj));
}
// Account backup works from the Quest Browser launcher before VR starts.
const recoveryCreateButton=$('#createRecoveryGate'),recoveryRestoreButton=$('#restoreRecoveryButton');
if(recoveryCreateButton)recoveryCreateButton.onclick=()=>send({type:'createRecoveryCode'});
if(recoveryRestoreButton)recoveryRestoreButton.onclick=()=>{const code=$('#restoreRecoveryGate')?.value||'';send({type:'recoverProfile',code});};
function autoJoinPond(){if(!session||room||!profileReady||autoJoinRequested||autoJoinOnce||ws?.readyState!==WebSocket.OPEN)return;autoJoinRequested=true;autoJoinOnce=true;send({type:'public',name:profile.name||chosenName,color:profile.color||chosenColor});}
function connect(){if(ws&&[WebSocket.CONNECTING,WebSocket.OPEN].includes(ws.readyState))return;ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws');$('#connection').textContent='● CONNECTING';ws.onopen=()=>{$('#connection').innerHTML='<span class="dot"></span> POND ONLINE';$('#connection').classList.add('online');ui.error.textContent='';let token='';try{token=localStorage.getItem('frog-frog-profile')||'';}catch{}send({type:'hello',token});};ws.onclose=()=>{autoJoinRequested=false;profileReady=false;profile.sessionGrappleSpam=false;FrogVoice.disable();syncVoiceButtons();$('#connection').innerHTML='<span class="dot"></span> DISCONNECTED';$('#connection').classList.remove('online');if(room){toast('Connection lost. Reload to rejoin a lobby.',6000);}else setTimeout(connect,1800);};ws.onerror=()=>{ui.error.textContent='Could not reach the multiplayer server. Start server.js first.'};ws.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch{return;}receive(m);};}
function receive(m){switch(m.type){
 case 'error':autoJoinRequested=false;ui.error.textContent=m.message;toast(m.message);vrLast=-1;break;
 case 'roomResult':
  roomMessage=m.message||'Room request processed';roomMessageUntil=performance.now()+7000;
  toast((m.ok?'✓ ':'⚠ ')+roomMessage,5800);
  FrogyAudio.play(m.ok?'ui_confirm':'ui_error');vrLast=-1;break;
 case 'joined':autoJoinRequested=false;FrogVoice.onJoined();if(typeof restoreOptedInVoice==='function')restoreOptedInVoice();clientId=m.id;room=m.code;vrPos={x:0,y:0,z:4};vel={x:0,y:0,z:0};locomotionStandingHeight=1.7;prevHands={};strokeFiltered={left:null,right:null};pawContacts={};strokeGates={left:null,right:null};remoteSmooth.clear();selectedVisibility=m.visibility||'private';phase='lobby';myVote=-1;ui.home.classList.add('hidden');ui.lobby.classList.remove('hidden');$('#roomCode').textContent=room;ui.error.textContent='';toast(m.visibility==='private'?'PRIVATE ROOM — Tadpole is optional! CODES → NPC to spawn it.':'Welcome to the pond!',6500);if(FrogVoice.enabled)send({type:'voice-ready',enabled:true});break;
 case 'left':autoJoinRequested=false;FrogVoice.onJoined();room='';phase='home';FrogyAudio.setMode('lobby');ui.home.classList.remove('hidden');ui.lobby.classList.add('hidden');ui.hud.classList.add('hidden');ui.vrbar.classList.add('hidden');ui.bottom.classList.add('hidden');document.body.classList.remove('in-game');break;
 case 'state':updateState(m);break;
 case 'motion':{if(m.id===clientId||!Number.isFinite(m.at))break;
  const prev=remoteMotion.get(m.id);if(prev&&prev.at>=m.at)break;
  const props=['x','y','z','yaw','bodyYaw','l','rr','lBasis','rBasis','lCurl','rCurl','mouth'];
  const update=Object.fromEntries(props.map(k=>[k,m[k]]));remoteMotion.set(m.id,{...update,at:m.at});
  const player=all.find(p=>p.id===m.id);if(player)Object.assign(player,update);
  break;}
 case 'regrow':{if(m.id===clientId)toast('YOUR ARM REGENERATED!',1500);emitSplat(m.x,m.y,m.z,12,[.18,.82,.27]);break;}
 case 'sitOutConfirmed':vrPos={x:0,y:0,z:4};vel={x:0,y:0,z:0};grounded=true;prevHands={};strokeFiltered={left:null,right:null};pawContacts={};vrMenuOpen=true;vrPage='pond';vrLast=-1;toast('You are in the waiting lobby until the next round.');break;
 case 'grabResult':if(!m.ok&&m.reason){toast(m.reason,m.fullHealth?3800:2200);if(m.fullHealth){showRoundNotice('survivor','MEDKIT NOT NEEDED','FULL HEALTH — SAVE THIS MEDKIT',2800);FrogyAudio.play('ui_error',{volume:.35});}}else FrogyAudio.play('grab');break;
 case 'partGrabbed':FrogyAudio.play('grab',{position:worldParts.find(p=>p.id===m.id),listener:vrPos});break;
 case 'partThrown':FrogyAudio.play('drop',{position:worldParts.find(p=>p.id===m.id),listener:vrPos});break;
 case 'colorResult':
  colorMessage=m.message||'Color request processed';colorMessageUntil=performance.now()+7000;
  if(m.ok){chosenColor=m.color;profile.color=m.color;if(me)me.color=m.color;
   for(const p of all)if(p.id===clientId)p.color=m.color;
   mirrorPaintAt=0;vrLast=-1;
   if(/^rgb-[0-9]{3}$/.test(m.color)){vrRgbDraft=m.color.slice(4);vrRgbEditing=false;}
   FrogyAudio.play('ui_confirm');}
  else FrogyAudio.play('error');
  toast((m.ok?'✓ ':'⚠ ')+colorMessage,4300);vrLast=-1;break;
 case 'shopResult':shopPending=null;renderShop();FrogyAudio.play(m.ok?'coin':'error');toast((m.ok?'🦗 ':'⚠️ ')+m.message,4200);if(document.querySelector('#shopStatus'))$('#shopStatus').textContent=m.message;break;
 case 'profile':profileReady=true;profile={...m};if(profile.sessionGrappleSpam)tongueReadyAt=0;catalog=m.shop||catalog;chosenColor=m.color||'mint';if(me)me.color=chosenColor;mirrorPaintAt=0;shopPending=null;for(const b of document.querySelectorAll('#colors .swatch'))b.classList.toggle('active',b.dataset.color===chosenColor);try{localStorage.setItem('frog-frog-profile',m.token);}catch{}renderShop();renderCloset();$('#coinBalance').textContent=String(m.crickets??m.coins);if($('#dabloonBalance'))$('#dabloonBalance').textContent=String(m.dabloons||0);if(typeof renderSocialMenus==='function')renderSocialMenus();  if(m.name){chosenName=m.name;vrNameDraft=m.name;$('#name').value=m.name;}updateProfileDisplay();if($('#saveStatus'))$('#saveStatus').textContent=m.saveMode==='postgres'?'✅ Account saves to the server database':m.saveMode==='configured-disk'?'🟡 Server disk configured — verify it is persistent on Render':'⚠️ SERVER STORAGE IS TEMPORARY — ask the game owner to set up Render PostgreSQL';vrLast=-1;autoJoinPond();if(m.bonus){FrogyAudio.play('coin');$('#bonusNote').textContent='🦗 '+(m.bonus===500?'WELCOME BONUS':'DAILY LOGIN BONUS')+': +'+m.bonus+' CRICKETS!';toast((m.bonus===500?'WELCOME TO FROGY!':'DAILY HOP BONUS!')+' +'+m.bonus+' CRICKETS 🦗',3200);}break;
 case 'social':social={...m};if(typeof renderSocialMenus==='function')renderSocialMenus();vrLast=-1;break;
 case 'socialResult':case 'reportResult':case 'toolResult':toast(m.message||m.type,4000);if(typeof renderSocialMenus==='function')renderSocialMenus();vrLast=-1;break;
 case 'nameResult':
  if(m.ok){chosenName=m.name;vrNameDraft=m.name;vrNameEditing=false;FrogyAudio.play('ui_confirm');}else FrogyAudio.play('error');
  toast((m.ok?'✓ ':'⚠ ')+(m.message||'Name update'),4200);vrLast=-1;break;
 case 'hitConfirm':
  FrogyAudio.play('hit');toast(m.monster?'MONSTER HIT! Keep fighting!':'HIT CONFIRMED!',950);break;
 case 'recoveryCodeResult':
  if(m.ok){accountRecoveryCode=m.code||'';if($('#recoveryCodeDisplay'))$('#recoveryCodeDisplay').textContent='SAVE THIS SECRET: '+accountRecoveryCode; if($('#recoverGateStatus'))$('#recoverGateStatus').textContent='A new backup code was generated. Store it privately and never post it.';}
  toast(m.ok?'SAVE YOUR PRIVATE ACCOUNT BACKUP CODE!':m.message||'Could not generate backup code',5200);vrLast=-1;break;
 case 'recoveryResult':
  if($('#recoverGateStatus'))$('#recoverGateStatus').textContent=m.message||'Recovery attempt finished.';
  if(m.ok){room='';phase='home';autoJoinOnce=false;autoJoinRequested=false;ui.lobby.classList.add('hidden');ui.home.classList.remove('hidden');}
  toast(m.message||'Account recovery result',5000);vrLast=-1;break;
 case 'codeResult':if(m.ok)vrPromo='';toast((m.ok?'✓ ':'⚠️ ')+(m.message||'Code processed.'),4600);FrogyAudio.play(m.ok?'code_success':'error');promoAnimation={ok:!!m.ok,message:m.message||'Code processed',started:performance.now(),until:performance.now()+3800};vrLast=-1;break;
 case 'moderationResult':toast(m.message||'Moderation request complete',4000);FrogyAudio.play(m.ok?'ui_confirm':'error');vrLast=-1;break;
 case 'kicked':room='';phase='home';me=null;all=[];toast(m.message||'Removed from room',5500);vrMenuOpen=true;vrPage='pond';autoJoinRequested=false;autoJoinOnce=false;vrLast=-1;break;
 case 'questReward':toast('✓ QUEST COMPLETE! +'+m.reward+' DABLOONS 🏴‍☠️',2200);FrogyAudio.play('coin');vrLast=-1;break;
 case 'toolActivated':
  if(m.id==='rocket'){rocketBoostUntil=performance.now()+Math.min(16000,Math.max(1000,Number(m.until||0)-Date.now()));rocketBoostHeld=false;rocketFlashAt=performance.now();toast('ROCKET BOOST · HOLD A TO RISE · 16 SECONDS',3500);}
  if(m.id==='doubleJump')extraJumpUsed=false;
  toast(m.message||'TOOL ACTIVATED',2800);FrogyAudio.play('round');vrLast=-1;break;
 case 'bogScare':
  if(FrogySettings.state.effects)showRoundNotice('monster','BEHIND YOU!','The bog is watching...',1700);
  FrogyAudio.play('roar');break;
 case 'toolFx':if(m.id!==clientId)FrogyAudio.play('round',{position:all.find(x=>x.id===m.id),listener:vrPos});break;
 case 'disguiseEnded':toast('The monster has revealed itself!',1800);break;
 case 'electricZapFx':{const a=m.origin||[m.x,m.y,m.z],b=m.impact||a.map((v,i)=>v+(m.dir?.[i]||0)*16);beams.push({a,b,life:.40,max:.40,color:[.25,.72,1,1],electric:true});
 for(let n=0;n<9;n++){const t=n/9,u=(n+1)/9;const wiggle=Math.sin(n*11.1)*.13;beams.push({a:a.map((v,i)=>v+(b[i]-v)*t+(i===1?wiggle:0)),b:a.map((v,i)=>v+(b[i]-v)*u+(i===1?-wiggle:0)),life:.30,max:.30,color:[.53,.91,1,1]});}fx.push({type:'ring',x:b[0],y:b[1],z:b[2],r:.16,life:.40,max:.40,color:[.25,.8,1]});FrogyAudio.play('hit',{position:m,listener:vrPos});break;}
 case 'electricStunned':toast('ELECTRIC STUN · 3 SECONDS!',2900);releaseTongue(performance.now(),'stunned');vel.x=vel.z=0;break;
 case 'rtc':FrogVoice.signal(m.from,m.data);break;
 case 'voice-config':FrogVoice.configureIce(m.iceServers);break;
 case 'voice-ready':FrogVoice.peerReady(m.from,m.enabled);break;
 case 'voice-peers':FrogVoice.peersReady(m.ids);break;
 case 'peer-left':FrogVoice.peerLeft(m.from);break;
 case 'notice':toast(m.text,m.text?.startsWith('Private room:')?6500:1800);break;
 case 'roundStart':clearFx();
  showRoundNotice(m.monster===clientId?'monster':'survivor',m.monster===clientId?'YOU ARE THE MONSTER':'YOU ARE A SURVIVOR',m.monster===clientId?'Hunt the frogs. Your time starts now.':'Hide, survive and defeat the monster.',1950);
  toast(m.monster===clientId?'YOU ARE THE MONSTER!':'YOU ARE A SURVIVOR!',1950);FrogyAudio.play('round');break;
 case 'finalAftermath':showRoundNotice('winner','LAST FROG DOWN','AFTERMATH: 8 SECONDS BEFORE LOBBY',1550);toast('AFTERMATH · '+m.seconds+' SECONDS',1600);break;
 case 'roundEnd':{
  const names=Array.isArray(m.winners)?m.winners.map(x=>x.name).filter(Boolean):[];
  const title=m.winningTeam==='MONSTER'?'MONSTER WINS!':'SURVIVORS WIN!';
  const sub=names.length?'Winner'+(names.length===1?'':'s')+': '+names.join(', '):'Round complete';
  showRoundNotice('winner',title,sub,2200);FrogyAudio.play('round');$('#endTitle').textContent=title+' '+sub;$('#endSubtitle').textContent='Next round begins shortly…';ui.end.classList.remove('hidden');setTimeout(()=>ui.end.classList.add('hidden'),2000);toast(m.text,2000);sound(3);break;}
 case 'attackFx':attackFx(m);break;
 case 'dropFx':FrogyAudio.play('drop',{position:m,listener:vrPos});if(m.id===clientId)toast('Weapon dropped — grip nearby to grab again');break;
 case 'ouch':emitSplat(m.x,m.y,m.z,27,m.kind==='roar'?[.8,.5,1]:[.68,.023,.044]);FrogyAudio.play('hit',{position:m,listener:vrPos});break;
 case 'gore':severEffect(m);break;
 case 'pop':emitSplat(m.x,m.y+1.1,m.z,FrogySettings.state.graphics==='low'?10:24,[.72,.015,.035]);FrogyAudio.play('death',{position:m,listener:vrPos});break;
 case 'pickupFx':emitSplat(m.x,.65,m.z,12,[1,.86,.46]);FrogyAudio.play('grab',{position:m,listener:vrPos});if(m.id===clientId){const names={blaster:'LILY BLASTER',knife:'TOAD SLICER',sword:'BOG SWORD',mallet:'SWAMP MALLET'};toast('PICKED UP '+(names[m.weapon]||m.weapon||'WEAPON')+'!',1700);sound(0);}break;
 case 'medkitFx':emitSplat(m.x,m.y,m.z,23,[.35,1,.56]);FrogyAudio.play('coin',{position:m,listener:vrPos});break;
 case 'medkitUsed':toast('MEDKIT USED! +'+m.healed+' HP'+(m.after===m.maxHp?' · FULL HEALTH':'')+' · WOUNDS BANDAGED',3300);break;
 }}
function updateState(s){if(localPractice)return;const oldPhase=phase,oldMap=mapIndex,wasSpectating=!!me?.spectating;phase=s.phase;remaining=s.seconds;aftermathActive=!!s.aftermath;roundStartSeconds=Number.isFinite(s.secondsUntilRoundStart)?Math.max(0,s.secondsUntilRoundStart):null;nextMapIndex=s.selectedMap??s.map;mapIndex=phase==='playing'?s.map:nextMapIndex;round=s.round||0;all=s.players;
 // Do not let an older full-state tick rewind a newer 12Hz hand/head snapshot.
 for(const p of all){const motion=remoteMotion.get(p.id);if(motion&&motion.at>(s.at||0))Object.assign(p,Object.fromEntries(['x','y','z','yaw','bodyYaw','l','rr','lBasis','rBasis','lCurl','rCurl','mouth'].map(k=>[k,motion[k]])));}
 const animationNow=performance.now();
 for(const p of all){
  const old=remoteAnimation.get(p.id),delta=old?Math.max(.016,(animationNow-old.at)/1000):.10;
  const distance=old?Math.hypot(p.x-old.x,p.z-old.z):0;
  const next=distance>4?0:clamp(distance/delta/3.5,0,1);
  p.moveAmount=old?old.motion*.62+next*.38:0;
  remoteAnimation.set(p.id,{x:p.x,z:p.z,at:animationNow,motion:p.moveAmount});
 }
 for(const id of remoteSmooth.keys())if(!all.some(p=>p.id===id))remoteSmooth.delete(id);
 for(const [id,v] of nameTags){if(!all.some(p=>p.id===id)){gl.deleteTexture(v.texture);nameTags.delete(id);}}pickups=s.pickups||[];worldParts=s.parts||[];worldBlood=s.blood||[];me=all.find(p=>p.id===clientId)||null;if(typeof renderSocialMenus==='function'&&Math.random()<.018)renderSocialMenus();if(phase==='playing'&&me?.spectating&&!wasSpectating){vrPos={x:0,y:0,z:4};vel={x:0,y:0,z:0};locomotionStandingHeight=1.7;prevHands={};strokeFiltered={left:null,right:null};strokeGates={left:null,right:null};pawContacts={};grounded=true;}FrogVoice.updateRoles(all);
 if(oldPhase!==phase){remoteMotion.clear();extraJumpUsed=false;rocketBoostUntil=0;rocketBoostHeld=false;if(typeof renderSocialMenus==='function')renderSocialMenus();FrogyAudio.setMode(phase==='playing'?'playing':'lobby');if(phase==='playing'){if(vrMenuOpen){vrMenuOpen=false;vrPanel=null;pawContacts={};}if(!['pond','inventory','quests','people','friends','codes','settings','camera'].includes(vrPage))vrPage='pond';myVote=-1;ui.end.classList.add('hidden');ui.lobby.classList.add('hidden');ui.hud.classList.remove('hidden');ui.bottom.classList.remove('hidden');ui.vrbar.classList.remove('hidden');document.body.classList.add('in-game');$('#menuSettings').classList.remove('hidden');ui.cross.classList.remove('visible');if(me){vrPos.x=me.x;vrPos.y=0;vrPos.z=me.z;vel={x:0,y:0,z:0};prevHands={};strokeFiltered={left:null,right:null};pawContacts={};remoteSmooth.clear();lookYaw=0;}toast(me?.monster?'YOU ARE THE MONSTER FROG! 👹':'RUN, LITTLE FROG! 🐸',3400);}
 else if(phase==='countdown'){if(oldPhase==='playing'){vrPos={x:0,y:0,z:4};vel={x:0,y:0,z:0};grounded=true;prevHands={};strokeFiltered={left:null,right:null};pawContacts={};}ui.hud.classList.add('hidden');ui.lobby.classList.remove('hidden');ui.vrbar.classList.add('hidden');ui.bottom.classList.add('hidden');document.body.classList.remove('in-game');}
 else if(phase==='intermission'){vrPos={x:0,y:0,z:4};vel={x:0,y:0,z:0};grounded=true;prevHands={};strokeFiltered={left:null,right:null};pawContacts={};ui.hud.classList.remove('hidden');ui.lobby.classList.add('hidden');ui.vrbar.classList.remove('hidden');ui.bottom.classList.remove('hidden');}
 else if(phase==='lobby'){vrPos={x:0,y:0,z:4};vel={x:0,y:0,z:0};grounded=true;prevHands={};strokeFiltered={left:null,right:null};pawContacts={};worldParts=[];worldBlood=[];partVisual.clear();ui.cross.classList.remove('visible');ui.hud.classList.add('hidden');ui.end.classList.add('hidden');ui.lobby.classList.remove('hidden');ui.bottom.classList.add('hidden');ui.vrbar.classList.add('hidden');document.body.classList.remove('in-game');$('#menuSettings').classList.add('hidden');}}
 if(oldMap!==mapIndex)lastBoard=0;FrogyAudio.setMap(mapIndex);
 if(phase==='lobby'||phase==='countdown'||phase==='intermission'){
 $('#roomVisibility').textContent=(s.visibility==='public'?'🌐 PUBLIC MATCH • '+s.online+' ONLINE':'🔒 PRIVATE ROOM');$('#lobbyTitle').textContent=phase==='countdown'?'ROUND STARTING...':phase==='intermission'?'ROUND OVER · VOTE!':'Waiting for frogs...';$('#lobbyCount').textContent=all.length+' / 8';$('#roomCode').textContent=room;
 $('#roster').innerHTML=all.map(p=>'<span class="frog"><b style="background:'+cssFrogColor(p.color)+'"></b>'+escapeHtml(p.name)+(p.id===s.host?' 👑':'')+'</span>').join('');
 $('#countdown').textContent=phase==='countdown'?'NEXT MATCH IN '+remaining+'s':phase==='intermission'?'VOTE NOW · NEXT ROUND IN '+(roundStartSeconds??remaining)+'s':(all.length<2?'WAITING FOR 1 MORE FROG...':'GET READY...');
 for(const b of document.querySelectorAll('[data-map]')){b.classList.toggle('active',Number(b.dataset.map)===nextMapIndex);b.classList.toggle('voted',Number(b.dataset.map)===myVote);b.disabled=false;const votes=$('#votes'+b.dataset.map);if(votes)votes.textContent=String(s.votes?.[Number(b.dataset.map)]||0);}
 $('#mapHostNote').textContent='NEXT: '+MAPS[nextMapIndex].name.toUpperCase()+' · CHANGES NEXT ROUND';
 }
 updateHUD();}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function updateHUD(){if(!me)return;const beast=all.find(p=>p.monster&&p.alive),danger=phase==='playing'&&!me.monster&&me.alive&&beast?Math.max(0,1-Math.hypot(me.x-beast.x,me.z-beast.z)/21):0;document.documentElement.style.setProperty('--fear',danger.toFixed(2));FrogyAudio.setFear(danger);if(danger>.58&&Date.now()-lastHeartbeat>Math.max(1600,2500-danger*650)){lastHeartbeat=Date.now();FrogyAudio.play('heartbeat',{volume:.27});}$('#hudRoom').textContent='ROOM • '+room;$('#hudMap').textContent=MAPS[mapIndex].name;$('#hudStatus').textContent=aftermathActive?'AFTERMATH':phase==='playing'?'ROUND '+round:phase==='intermission'?'ROUND OVER':'LOBBY';$('#hudTime').textContent=String(Math.floor(remaining/60)).padStart(2,'0')+':'+String(remaining%60).padStart(2,'0');$('#hudRole').textContent=!me.alive?'👻 OUT UNTIL NEXT ROUND':me.stunUntil>Date.now()?'⚡ STUNNED · WAIT 3 SECONDS':me.monster?'👹 MONSTER FROG':me.bleedSeconds>0?'🐸 SURVIVOR · HURT ('+me.bleedSeconds+'s)':'🐸 SURVIVOR FROG';$('#hudRole').classList.toggle('monster',me.monster);$('#grabHint').textContent=me.spectating?'WAITING UNTIL NEXT ROUND':me.heldPart?'RELEASE GRIP TO THROW':me.monster?'GRIP NEAR PART TO PICK UP · ELSE RIP/CHOMP':me.weapon==='none'?'GRIP WEAPONS, MEDKITS OR PARTS':'RELEASE GRIP TO DROP / THROW';$('#hudWeapon').textContent=rocketBoostUntil>performance.now()?'🚀 ROCKET BOOST · HOLD A TO RISE · '+Math.ceil((rocketBoostUntil-performance.now())/1000)+'s':me.spectating?'WAITING FOR NEXT ROUND':me.monster?'👊 PUNCH · RIP · CHOMP · ROAR':me.weapon==='blaster'?'🔫 LILY BLASTER':me.weapon==='knife'?'🔪 TOAD SLICER':me.weapon==='sword'?'⚔️ BOG SWORD':me.weapon==='mallet'?'🔨 SWAMP MALLET':'🫧 FIND A WEAPON';}
function clearFx(){beams=[];fx=[];rags=[];puddles=[];worldParts=[];worldBlood=[];partVisual.clear();}
function lobbyName(){chosenName=$('#name').value.trim().slice(0,18)||'Lil Frog';}
$('#publicPlay').onclick=()=>{if(localPractice)stopPractice();lobbyName();send({type:'public',name:chosenName,color:chosenColor});};$('#publicAgain').onclick=()=>send({type:'publicHop',name:chosenName,color:profile.color});$('#create').onclick=()=>{lobbyName();send({type:'create',name:chosenName,color:chosenColor})};$('#join').onclick=()=>{lobbyName();send({type:'join',code:$('#codeInput').value.toUpperCase().trim(),name:chosenName,color:chosenColor})};$('#codeInput').onkeydown=e=>{if(e.key==='Enter')$('#join').click()};$('#colors').onclick=e=>{const b=e.target.closest('[data-color]');if(!b)return;chosenColor=b.dataset.color;document.querySelectorAll('.swatch').forEach(x=>x.classList.toggle('active',x===b))};$('#copyCode').onclick=()=>navigator.clipboard?.writeText(room).then(()=>toast('Room code copied!')).catch(()=>toast('Code: '+room));$('#mapSelect').onclick=e=>{const b=e.target.closest('[data-map]');if(b&&!b.disabled){myVote=Number(b.dataset.map);send({type:'vote',index:myVote});}};$('#leave').onclick=()=>{send({type:'leave'});if(session)session.end()};$('#showLobby').onclick=()=>{if(phase==='playing'){toast('Shop and room changes open between rounds!',2500);return;}ui.lobby.classList.toggle('hidden');if(!ui.lobby.classList.contains('hidden'))toast('Lobby: '+room,1500);};$('#enterVR').onclick=()=>enterVR();$('#playVR').onclick=()=>enterVR();
function updateProfileDisplay(){
 const e=$('#profileStats'),r=$('#rewardTimer');if(e)e.textContent='🏆 '+(profile.stats?.wins||0)+' wins  ·  ⚔ '+(profile.stats?.kills||0)+' eliminations  ·  '+(profile.stats?.rounds||0)+' rounds';
 if(r&&profile.nextRewardAt){const sec=Math.max(0,Math.ceil((profile.nextRewardAt-Date.now())/1000));r.textContent=sec?'🦗 Next +100 Crickets at Eastern midnight in '+Math.floor(sec/3600)+'h '+Math.floor(sec%3600/60)+'m':'🦗 Daily reward available after Eastern midnight';}
}
setInterval(updateProfileDisplay,30000);
$('#soundToggle').onclick=()=>{$('#soundToggle').textContent=FrogyAudio.toggle()?'🔊 SOUND ON':'🔇 SOUND OFF';};
document.addEventListener('pointerdown',e=>{if(e.target.closest('button')){FrogyAudio.unlock();FrogyAudio.play('ui');}},{capture:true});
// Connection begins after all engine modules finish loading.

// ——— WEBGL MICRO-ENGINE ———
const gl=canvas.getContext('webgl',{xrCompatible:true,antialias:true,alpha:false,preserveDrawingBuffer:false});
if(!gl){ui.error.textContent='WebGL is unsupported in this browser.';throw new Error('WebGL unavailable');}
function shader(type,src){let s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
function makeProgram(vs,fs){let p=gl.createProgram();gl.attachShader(p,shader(gl.VERTEX_SHADER,vs));gl.attachShader(p,shader(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p;}
const shapeProg=makeProgram('attribute vec3 aPos,aNorm;uniform mat4 uP,uV,uM;varying float vL,vD;varying vec3 vWorld,vN;void main(){vec4 world=uM*vec4(aPos,1.);vWorld=world.xyz;vN=normalize(mat3(uM)*aNorm);vL=.47+.70*max(0.,dot(vN,normalize(vec3(.24,.86,.44))));vec4 view=uV*world;vD=-view.z;gl_Position=uP*view;}','precision mediump float;uniform vec3 uC,uFog;uniform float uA,uG,uHub;varying float vL,vD;varying vec3 vWorld,vN;void main(){float glow=0.;if(uHub>.5){float a=distance(vWorld,vec3(-6.,3.1,-6.));float b=distance(vWorld,vec3(6.,3.1,-6.));float c=distance(vWorld,vec3(0.,3.1,13.));glow=.48/(1.+.045*a*a)+.48/(1.+.045*b*b)+.48/(1.+.045*c*c);}float rim=.10*pow(1.-abs(vN.y),2.);vec3 lit=uC*(min(2.1,vL+glow+rim+uG));lit+=vec3(.07,.055,.024)*glow;float fog=smoothstep(11.,49.,vD)*.88;gl_FragColor=vec4(mix(lit,uFog,fog),uA);}');
const linesProg=makeProgram('attribute vec3 aPos;uniform mat4 uP,uV;void main(){gl_Position=uP*uV*vec4(aPos,1.);}','precision mediump float;uniform vec4 uC;void main(){gl_FragColor=uC;}');
const texProg=makeProgram('attribute vec3 aPos;attribute vec2 aUV;uniform mat4 uP,uV,uM;varying vec2 vUV;void main(){vUV=aUV;gl_Position=uP*uV*uM*vec4(aPos,1.);}','precision mediump float;varying vec2 vUV;uniform sampler2D uTex;void main(){gl_FragColor=texture2D(uTex,vUV);}');
function info(p,n){return gl.getAttribLocation(p,n)}function loc(p,n){return gl.getUniformLocation(p,n)}
const sp={p:shapeProg,a:info(shapeProg,'aPos'),n:info(shapeProg,'aNorm'),pM:loc(shapeProg,'uP'),v:loc(shapeProg,'uV'),m:loc(shapeProg,'uM'),c:loc(shapeProg,'uC'),aU:loc(shapeProg,'uA'),g:loc(shapeProg,'uG'),fog:loc(shapeProg,'uFog'),hub:loc(shapeProg,'uHub')};
const lp={p:linesProg,a:info(linesProg,'aPos'),pM:loc(linesProg,'uP'),v:loc(linesProg,'uV'),c:loc(linesProg,'uC')};
const tp={p:texProg,a:info(texProg,'aPos'),uv:info(texProg,'aUV'),pM:loc(texProg,'uP'),v:loc(texProg,'uV'),m:loc(texProg,'uM'),tex:loc(texProg,'uTex')};
function mesh(v,n,idx){const vbo=gl.createBuffer(),nbo=gl.createBuffer(),ibo=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vbo);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),gl.STATIC_DRAW);gl.bindBuffer(gl.ARRAY_BUFFER,nbo);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(n),gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ibo);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(idx),gl.STATIC_DRAW);return {v:vbo,n:nbo,i:ibo,c:idx.length};}
function sphereMesh(rows=11,cols=15){let v=[],n=[],idx=[];for(let r=0;r<=rows;r++)for(let c=0;c<=cols;c++){let u=Math.PI*r/rows,t=TAU*c/cols,x=Math.sin(u)*Math.cos(t),y=Math.cos(u),z=Math.sin(u)*Math.sin(t);v.push(x,y,z);n.push(x,y,z);}for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){let a=r*(cols+1)+c,b=a+cols+1;idx.push(a,b,a+1,b,b+1,a+1);}return mesh(v,n,idx);}
function cubeMesh(){let v=[],n=[],ix=[],faces=[[[0,0,1],[[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]],[[0,0,-1],[[1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]]],[[1,0,0],[[1,-1,1],[1,-1,-1],[1,1,-1],[1,1,1]]],[[-1,0,0],[[-1,-1,-1],[-1,-1,1],[-1,1,1],[-1,1,-1]]],[[0,1,0],[[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]]],[[0,-1,0],[[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]]]];for(let f=0;f<6;f++){for(const p of faces[f][1]){v.push(...p);n.push(...faces[f][0]);}let i=f*4;ix.push(i,i+1,i+2,i,i+2,i+3);}return mesh(v,n,ix);}
const sph=sphereMesh(),box=cubeMesh(),wire=gl.createBuffer();
// Both GLBs use the same 20-bone-per-primitive Quest GPU palette path.
// Claude's rigged and textured survivor model is optional until it finishes loading.
// A failed GLB/Quest shader never prevents the original game from loading.
let frogyClaudeAvatar=null,frogyMonsterAvatar=null;
if(window.FrogyGLB){
 try{
  frogyClaudeAvatar=new window.FrogyGLB.Renderer(gl);
  frogyClaudeAvatar.load('/assets/frogy_survivor_finger_rig.glb?v=23')
   .then(()=>console.info('Frogy v23: Claude 46-joint survivor ready (Blink, Talk, true finger bending)'))
   .catch(e=>{frogyClaudeAvatar.error=e;console.warn('Frogy survivor GLB unavailable, using fallback:',e);});
 }catch(e){console.warn('Frogy model shader unavailable, preserving fallback:',e);}
 try{
  frogyMonsterAvatar=new window.FrogyGLB.Renderer(gl,{monster:true});
  frogyMonsterAvatar.load('/assets/frogy_mega_monster.glb?v=23')
   .then(()=>console.info('Frogy v23: 45-joint textured Mega Frog ready'))
   .catch(e=>{frogyMonsterAvatar.error=e;console.warn('Mega Frog renderer unavailable, using procedural fallback:',e);});
 }catch(e){console.warn('Mega Frog WebGL shader unavailable:',e);}
}

function mat(x,y,z,sx,sy,sz,yaw=0){let c=Math.cos(yaw),s=Math.sin(yaw);return new Float32Array([sx*c,0,-sx*s,0,0,sy,0,0,sz*s,0,sz*c,0,x,y,z,1]);}
function matTranslation(x,y,z){return mat(x,y,z,1,1,1);}
function mul(A,B){let o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=A[k*4+r]*B[c*4+k];o[c*4+r]=s;}return o;}
function perspective(fov,asp,near,far){const q=1/Math.tan(fov/2);return new Float32Array([q/asp,0,0,0,0,q,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]);}
function lookAt(eye,tar){let f=norm([tar[0]-eye[0],tar[1]-eye[1],tar[2]-eye[2]]),right=norm([f[2]*-1,0,f[0]]),up=[-right[2]*f[1],right[0]*f[1]-right[2]*f[0]*0,right[0]*f[1]]; // reliable basis calculated below
 const z=norm([eye[0]-tar[0],eye[1]-tar[1],eye[2]-tar[2]]),x=norm(cross([0,1,0],z)),y=cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);}
function norm(a){let l=Math.hypot(...a)||1;return a.map(v=>v/l)}function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]}function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
function oriented(a,b,w,d){let mid=a.map((v,i)=>(v+b[i])/2),axis=norm(b.map((v,i)=>v-a[i]));let other=Math.abs(axis[1])>.92?[1,0,0]:[0,1,0],xx=norm(cross(other,axis)),zz=cross(xx,axis),len=Math.hypot(...a.map((v,i)=>b[i]-v));return new Float32Array([xx[0]*w,xx[1]*w,xx[2]*w,0,axis[0]*len/2,axis[1]*len/2,axis[2]*len/2,0,zz[0]*d,zz[1]*d,zz[2]*d,0,mid[0],mid[1],mid[2],1]);}
let P,V;
function draw(m,mat4,col,glow=0,alpha=1){gl.useProgram(sp.p);gl.uniformMatrix4fv(sp.pM,false,P);gl.uniformMatrix4fv(sp.v,false,V);gl.uniformMatrix4fv(sp.m,false,mat4);gl.uniform3fv(sp.c,col);gl.uniform1f(sp.aU,alpha);gl.uniform1f(sp.g,glow);gl.uniform3fv(sp.fog,isHub()?[.06,.10,.088]:MAPS[mapIndex].fog);gl.uniform1f(sp.hub,isHub()?1:0);gl.bindBuffer(gl.ARRAY_BUFFER,m.v);gl.enableVertexAttribArray(sp.a);gl.vertexAttribPointer(sp.a,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,m.n);gl.enableVertexAttribArray(sp.n);gl.vertexAttribPointer(sp.n,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.i);gl.drawElements(gl.TRIANGLES,m.c,gl.UNSIGNED_SHORT,0);}
function ball(x,y,z,sx,sy,sz,c,g=0,a=1,yaw=0){draw(sph,mat(x,y,z,sx,sy,sz,yaw),c,g,a)}
function block(x,y,z,sx,sy,sz,c,yaw=0){draw(box,mat(x,y,z,sx,sy,sz,yaw),c)}
function rod(a,b,r,color){draw(sph,oriented(a,b,r,r),color)}
function lines(arr,col){if(arr.length<6)return;gl.useProgram(lp.p);gl.uniformMatrix4fv(lp.pM,false,P);gl.uniformMatrix4fv(lp.v,false,V);gl.uniform4fv(lp.c,col);gl.bindBuffer(gl.ARRAY_BUFFER,wire);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(arr),gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(lp.a);gl.vertexAttribPointer(lp.a,3,gl.FLOAT,false,0,0);gl.drawArrays(gl.LINES,0,arr.length/3)}
function setAlpha(on,add=false){if(on){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,add?gl.ONE:gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false)}else{gl.disable(gl.BLEND);gl.depthMask(true)}}
// Procedural horror worlds, 130 m across. Deterministic terrain and shared solid hiding cover.
function hash(i){return (Math.sin(i*91.233+3.8)*12451.5)%1}
function rnd(i){return Math.abs(hash(i))}
function obstacles(t){return MAPS[t].cover}
const grassByMap=[];
function makeGrassMesh(t){const verts=[],normals=[],idx=[],count=t===2?4200:9400,rd=i=>rnd(i*1.351+t*713.3),W=WorldData.SIZE-1.3;
 for(let i=0;i<count;i++){const x=(rd(i+11)-.5)*W*2,z=(rd(i+251)-.5)*W*2;if(Math.hypot(x,z)>W-.5)continue;
  if(t===2&&Math.abs(x)<51&&Math.abs(z)<51)continue;
  const h=(t===0?.22:t===1?.16:.12)+rd(i+111)*.30,w=.045+rd(i+98)*.056,a=rd(i+65)*TAU,c=Math.cos(a),d=Math.sin(a),base=verts.length/3;
  verts.push(x-c*w,0,z-d*w,x+c*w,0,z+d*w,x+.07*d,h,z-.07*c);
  normals.push(0,1,0,0,1,0,0,1,0);idx.push(base,base+1,base+2);
 }
 return mesh(verts,normals,idx);
}
function treeProp(o,t){const x=o.x,z=o.z,h=o.h,c=t===0?[.15,.13,.14]:[.17,.18,.21];
 rod([x,.05,z],[x,h,z],o.r*.54,c);
 for(let n=0;n<3;n++){const a=o.rot+n*2.15,ey=h*(.69+.065*n),q=[x+Math.sin(a)*o.r*(1.45+n*.18),h*(.9+n*.04),z+Math.cos(a)*o.r*(1.45+n*.18)];rod([x,ey,z],q,o.r*.18,c);
  if(t===0){ball(q[0],q[1],q[2],o.r*.9,.45,o.r*.82,[.06,.19,.15]);rod(q,[q[0],q[1]-.6,q[2]],.027,[.14,.26,.18]);}}
 for(let n=0;n<3;n++){let a=o.rot+n*2.1;rod([x,.42,z],[x+Math.sin(a)*o.r*1.35,.12,z+Math.cos(a)*o.r*1.35],.13,[.16,.12,.12]);}
 if(t===0){ball(x,h+.12,z,o.r*1.05,.55,o.r*1.05,[.065,.19,.16]);ball(x,h+.45,z,o.r*.8,.43,o.r*.82,[.05,.15,.13]);}}
// Half-sunk hunting shacks: broken boards, sagging roof and dark entrances.
function shackProp(o){const x=o.x,z=o.z,r=o.r,h=o.h,wood=[.19,.17,.14],splinter=[.26,.21,.16];
 block(x,.18,z,r*.87,.14,r*.69,[.09,.10,.09]);
 for(const side of [-1,1]){block(x+side*r*.83,h*.36,z,r*.095,h*.38,r*.66,wood);block(x,h*.36,z+side*r*.6,r*.80,h*.36,r*.075,wood);}
 // A pitch-black doorway with thick frame, plus boards missing from the front wall.
 block(x,h*.34,z-r*.675,r*.29,h*.37,.027,[.018,.027,.029]);
 for(const side of [-1,1])rod([x+side*r*.31,.05,z-r*.73],[x+side*r*.31,h*.77,z-r*.73],.11,splinter);
 rod([x-r*.36,h*.76,z-r*.74],[x+r*.36,h*.76,z-r*.74],.11,splinter);
 block(x,h*.85,z,r*.98,.14,r*.78,[.12,.14,.14],o.rot*.035);
 for(let i=0;i<7;i++){let xx=x-r*.75+i*r*.25;block(xx,h*.94,z,.019,.13,r*.81,i%3?[.22,.19,.17]:[.12,.13,.12],o.rot*.03);}
 // The haunted window and derelict porch.
 for(const side of [-1,1]){block(x+side*r*.63,h*.45,z-r*.69,r*.16,h*.13,.018,[.03,.04,.04]);rod([x+side*r*.56,h*.20,z-r*.74],[x+side*r*.56,h*.65,z-r*.74],.04,[.29,.27,.23]);}
 for(let i=0;i<5;i++)block(x-r*.64+i*r*.34,.11,z-r*.92,r*.13,.046,r*.18,splinter,Math.sin(i)*.07);
 ball(x,.02,z-r*1.2,r*.68,.05,.28,[.065,.075,.072]);
}
function chapelProp(o){const {x,z,r}=o;
 // Hollow, ruined gothic chapel shell; thick walls are solid cover for hide-and-seek.
 const stone=[.19,.18,.24],roof=[.085,.074,.102];
 block(x,2.85,z,r*.84,2.82,r*.64,stone);
 block(x,5.85,z,r*.98,.54,r*.80,roof);
 // Pointed spire and broken buttresses make this map unmistakably cemetery-like.
 for(const side of [-1,1]){
  for(const dz of [-.5,.1,.6]){
   const zz=z+dz*r;block(x+side*r*.97,2.35,zz,.36,2.25,.46,[.23,.22,.28]);
   rod([x+side*r*.97,4.65,zz],[x+side*r*1.10,5.35,zz],.18,[.25,.25,.29]);
  }
 }
 block(x,8.7,z,r*.21,2.6,r*.22,[.13,.12,.19]);
 rod([x,11.3,z],[x,12.6,z],.20,[.28,.27,.32]);
 rod([x-.7,12.05,z],[x+.7,12.05,z],.16,[.28,.27,.32]);
 // Door and high stained windows are visual detail, not openings through collision.
 block(x,1.65,z-r*.655,1.32,1.68,.055,[.017,.018,.027]);
 for(const side of [-1,1]){block(x+side*3.35,3.55,z-r*.66,.72,1.18,.059,[.10,.19,.28]);block(x+side*3.35,4.33,z-r*.70,.13,.67,.07,[.35,.22,.30]);}
}
function graveProp(o){const {x,z,r,h,type}=o;if(type==='tree'){treeProp(o,1);return;}if(type==='chapel'){chapelProp(o);return;}
 if(type==='crypt'){block(x,1.4,z,r,1.4,r,[.22,.25,.29]);block(x,3.05,z,r*1.16,.3,r*1.16,[.12,.16,.2]);for(const side of [-1,1]){rod([x+side*r*.75,.15,z-r*.87],[x+side*r*.75,2.6,z-r*.87],.19,[.37,.39,.41]);}ball(x,1.15,z-r-.045,.43,.7,.05,[.02,.04,.05]);ball(x,1.15,z-r-.1,.18,.35,.03,[.19,.55,.48],.3);return;}
 block(x,h*.25,z,r*.7,h*.25,r*.37,[.23,.26,.29],o.rot);ball(x,h*.53,z,r*.72,.25,r*.4,[.32,.35,.39]);
 if(rnd(x*39+z)> .65){rod([x,h*.63,z],[x,h*.91,z],r*.16,[.28,.29,.32]);block(x,h*.82,z,r*.43,r*.10,r*.13,[.36,.37,.38]);}
 ball(x,.05,z,r*1.25,.04,r*1.1,[.10,.13,.12]);}
function facilityProp(o){const {x,z,r,h,type}=o;const metal=[.22,.30,.31];
 if(type==='labwall'){
  block(x,h*.5,z,o.rot>1?r*.34:r*1.08,h*.50,o.rot>1?r*1.08:r*.34,[.23,.25,.26]);
  block(x,h-.28,z,o.rot>1?r*.38:r*1.12,.20,o.rot>1?r*1.12:r*.38,[.10,.12,.14]);
  block(x,2.5,z,o.rot>1?r*.39:r*1.16,.095,o.rot>1?r*1.16:r*.39,[.30,.36,.34]);return;
 }
 if(type==='reactor'){
  block(x,2.7,z,r*.92,2.7,r*.92,[.18,.22,.23]);
  for(let i=0;i<5;i++){let a=i*TAU/5;rod([x+Math.cos(a)*r*.75,.2,z+Math.sin(a)*r*.75],[x+Math.cos(a)*r*.75,7.2,z+Math.sin(a)*r*.75],.29,[.41,.41,.38]);}
  ball(x,5.2,z,1.85,1.5,1.85,[.30,.59,.41],.38);ball(x,7.1,z,2.35,.30,2.35,[.15,.16,.17]);return;
 }
 if(type==='crate'){
  block(x,h*.25,z,r,h*.25,r,[.17,.21,.23],o.rot);block(x,h*.61,z,r*.95,h*.12,r*.95,[.31,.34,.32],o.rot);
  for(const a of [-1,1]){rod([x+a*r*.88,0,z-r*.88],[x+a*r*.88,h*.56,z-r*.88],.06,[.53,.52,.38]);}
  ball(x,h*.65,z,.13,.13,.13,[.85,.39,.21],.15);
 }else if(type==='tank'){block(x,h*.4,z,r*.85,h*.4,r*.85,metal);ball(x,h*.83,z,r*.87,.3,r*.87,[.35,.45,.42]);for(const dy of [.38,.62])ball(x,h*dy,z,r*.92,.04,r*.92,[.64,.51,.27]);rod([x+r,.5,z],[x+r,.5,z+r*1.4],.14,[.35,.4,.38]);}
 else{for(const side of [-1,1])rod([x+side*r*.66,.1,z],[x+side*r*.66,h,z],.19,[.29,.38,.37]);block(x,h,z,r*.85,.13,r*.85,metal);rod([x,h,z],[x,h+1.4,z],.08,[.35,.42,.44]);ball(x,h+1.45,z,.21,.21,.21,[.91,.16,.15],.7);}}
function terrain(t){const m=MAPS[t],W=WorldData.SIZE;
 const fullDetailRadius=FrogySettings.state.graphics==='high'?23:15;
 const drawRadius=FrogySettings.state.graphics==='high'?48:35;
 const dressingCount=FrogySettings.state.graphics==='high'?225:130;
 block(0,-.43,0,W,.43,W,m.ground);block(0,-.95,0,W+.9,.16,W+.9,[.035,.055,.056]);
 if(FrogySettings.state.graphics==='high'){if(!grassByMap[t])grassByMap[t]=makeGrassMesh(t);draw(grassByMap[t],mat(0,.012,0,1,1,1),t===0?[.17,.28,.21]:t===1?[.23,.23,.22]:[.18,.25,.22]);}
 // Batched leaf litter, thick grass, bracken, wet gravel and ruined debris.
 // Rounded terrain, rubble clusters and mud instead of a smooth box floor.
 for(let j=0;j<dressingCount;j++){let angle=rnd(j*9.31+t*62)*TAU,r=Math.sqrt(rnd(j*11.17+t*84))*59,x=Math.cos(angle)*r,z=Math.sin(angle)*r;if(Math.hypot(x,z)<5||Math.hypot(x-vrPos.x,z-vrPos.z)>drawRadius)continue;
  const col=t===0?(j%3?[.075,.15,.12]:[.14,.17,.15]):t===1?(j%3?[.15,.16,.16]:[.12,.13,.15]):(j%3?[.11,.16,.17]:[.16,.18,.16]);
  ball(x,.018,z,.4+rnd(j)*1.35,.033,.35+rnd(j*2)*1.25,col);if(j%7===0)ball(x,.11,z,.22,.13,.29,t===0?[.24,.33,.22]:[.18,.22,.24]);}
 if(FrogySettings.state.graphics!=='low')FrogyDetails.draw(t);
 FrogyLandmarks.draw(t);
 for(const o of obstacles(t)){
  const away=Math.hypot(o.x-vrPos.x,o.z-vrPos.z);if(away>drawRadius)continue;
  if(away>fullDetailRadius){if(t===0){rod([o.x,0,o.z],[o.x,Math.min(o.h,4),o.z],.20,[.11,.13,.12]);if(o.type==='tree')ball(o.x,o.h*.9,o.z,o.r*.75,.60,o.r*.75,[.06,.13,.11]);else block(o.x,o.h*.35,o.z,o.r*.84,o.h*.34,o.r*.8,[.16,.17,.15]);}
   else if(t===1)block(o.x,Math.min(o.h,2)*.48,o.z,o.r*.75,Math.min(o.h,2)*.48,o.r*.66,[.20,.21,.25]);
   else block(o.x,Math.min(o.h,3)*.5,o.z,o.r*.85,Math.min(o.h,3)*.5,o.r*.85,[.19,.23,.24]);
   continue;}
  if(t===0){if(o.type==='tree')treeProp(o,t);else if(o.type==='shack')shackProp(o);else{ball(o.x,o.h*.25,o.z,o.r*.9,o.h*.26,o.r*.9,[.18,.23,.22]);ball(o.x,o.h*.53,o.z,o.r*.97,o.h*.2,o.r*.9,[.11,.23,.17]);}}
  else if(t===1)graveProp(o);else facilityProp(o);
 }
 // Dense perimeter treeline, crumbling fence and ruined floodlights.
 for(let j=0;j<84;j++){const a=j/84*TAU,x=Math.cos(a)*64,z=Math.sin(a)*64;
   if(Math.hypot(x-vrPos.x,z-vrPos.z)>52)continue;
   if(t===0){rod([x,.0,z],[x,3.5+rnd(j)*2,z],.26,[.11,.17,.16]);ball(x,4.2+rnd(j),z,1.25,1.35,1.25,[.055,.11,.11]);}
   else if(t===1){rod([x,.03,z],[x,2.4,z],.09,[.2,.25,.27]);ball(x,2.45,z,.13,.13,.13,[.29,.34,.34]);}
   else{rod([x,.05,z],[x,2.7,z],.10,[.21,.30,.31]);if(j%4===0)ball(x,2.65,z,.22,.19,.22,[.68,.22,.16],.35);}}
 if(t===0){
  for(const [x,z,sc] of [[-16,5,1.8],[13,-19,1.4],[29,18,1.3]]){ball(x,.018,z,sc*3,.055,sc*2.4,[.055,.16,.16]);ball(x,.039,z,sc*2.2,.052,sc*1.7,[.08,.22,.21],.08);for(let j=0;j<5;j++){let a=j*TAU/5;rod([x+Math.cos(a)*sc*2,.01,z+Math.sin(a)*sc],[x+Math.cos(a)*sc*2,.55,z+Math.sin(a)*sc],.04,[.27,.30,.19]);}}
  // abandoned bog walkway
  for(let j=0;j<11;j++)block(-26+j*.92,.13,-5+j*.11,.42,.10,1.05,[.18,.16,.13],Math.sin(j)*.1);
 }else if(t===1){
  for(let i=0;i<16;i++){const x=-37+i*4.7;block(x,.025,1.8,1.24,.04,.8,[.16,.16,.17]);}
  for(const [x,z] of [[-26,-15],[28,15],[0,-32]]){rod([x,.1,z],[x,4.7,z],.14,[.27,.29,.31]);ball(x,4.8,z,.36,.32,.36,[.61,.69,.72],.2);}
 }else{
  // Abandoned lab walkway, rusted ventilation units and hazard beams.
  block(0,.035,0,13,.065,13,[.15,.18,.18]);for(let j=-5;j<=5;j++){block(j*2.25,.072,-3,.037,.02,12,[.32,.35,.32]);}
  for(const [x,z] of [[-22,-25],[26,18],[-24,26]]){rod([x,0,z],[x,7,z],.16,[.20,.29,.30]);block(x,7,z,1.15,.22,.75,[.33,.38,.35]);ball(x,6.75,z-.6,.38,.14,.16,[.94,.63,.25],.85);}
  for(let j=0;j<12;j++){const x=-37+(j%6)*14,z=j<6?-34:34;ball(x,.09,z,.55,.17,.72,[.17,.22,.25]);}}
 // Extra per-map scene dressing: always different geometry, optimized for Quest.
 if(FrogySettings.state.graphics!=='low'){
  for(let j=0;j<21;j++){
   const a=(j*2.4+1)*TAU/21,r=18+(j%5)*8,x=Math.cos(a)*r,z=Math.sin(a)*r;
   if(Math.hypot(x-vrPos.x,z-vrPos.z)>42)continue;
   if(t===0){ // Wet swamp lily clusters and fireflies by the water channels.
    ball(x,.047,z,.30+(j%3)*.12,.018,.28+(j%2)*.12,[.09,.23,.13]);
    ball(x+.12,.073,z-.12,.10,.037,.11,[.15,.35,.22]);
    if(j%3===0)ball(x+.4,.85,z-.2,.055,.085,.04,[.48,.77,.38],.22);
   }else if(t===1){ // Cemetery lanterns, cool candlelight and scarred stone.
    block(x,.11,z,.24,.12,.22,[.25,.25,.28]);
    rod([x,.17,z],[x,.77,z],.043,[.28,.31,.32]);
    ball(x,.83,z,.12,.17,.12,j%2?[.90,.70,.34]:[.65,.77,.86],.35);
   }else{ // Industrial warning stripes, red beacons and cable assemblies.
    block(x,.028,z,.56,.025,.095,[.57,.41,.13],j*.4);
    rod([x,.02,z],[x,.84,z+.25],.062,[.22,.27,.30]);
    if(j%3===0)ball(x,.93,z+.26,.13,.11,.12,[.75,.09,.08],.48);
   }
  }
 }
 // Distant, dim moon / distant light
 ball(t===2?-44:30,25,-84,3.4,3.4,.35,t===1?[.56,.62,.71]:[.42,.65,.59],.09);
}
function weather(t){let r=[];for(let i=0;i<240;i++){const x=(rnd(i*17+9)-.5)*124,z=(rnd(i*19+31)-.5)*124,y=((rnd(i*13+3)*8-t*(mapIndex===0?3.1:1.1))%8+8)%8+.4;if(mapIndex===0){r.push(x,y,z,x-.075,y-.43,z+.06);}else if(mapIndex===1&&i%3===0){r.push(x,y*.45,z,x+.15,y*.45+.025,z+.14);}else if(mapIndex===2&&i%5===0){r.push(x,y*.6,z,x+.03,y*.6+.12,z);}}
 lines(r,mapIndex===0?[.26,.44,.45,.19]:mapIndex===1?[.59,.6,.67,.10]:[.58,.73,.66,.12]);}
// Frog models: big eyes, squishy cheeks, smiles, three tiny fingers and silly boots.
function transform(p,ox,oy,oz,scale=1){let yaw=p.yaw||0,c=Math.cos(yaw),s=Math.sin(yaw);return [p.x+(ox*c+oz*s)*scale,p.y+oy*scale,p.z+(-ox*s+oz*c)*scale]}
function dotBall(p,x,y,z,rx,ry,rz,color,scale=1,glow=0){const q=transform(p,x,y,z,scale);ball(q[0],q[1],q[2],rx*scale,ry*scale,rz*scale,color,glow,1,p.yaw||0)}

const angNorm=a=>Math.atan2(Math.sin(a),Math.cos(a));
const mix=(a,b,t)=>a+(b-a)*t;
function frogIdle(id,t){
 const seed=(parseInt(String(id).replace(/\D/g,''),10)||1)*.173;
 const blinkPhase=(t*0.16+seed)%1;
 const blink=(blinkPhase>.965||blinkPhase<.018)?0.12:1;
 const doubleBlink=Math.sin(t*3.5+seed*31)>.997?0.28:1;
 const lick=Math.sin(t*.013+seed*7.7)>.99935?1:0;
 return {blink:Math.min(blink,doubleBlink),lick};
}
function elbowFor(shoulder,hand,side=1,bend=.34){
 const dx=hand[0]-shoulder[0],dy=hand[1]-shoulder[1],dz=hand[2]-shoulder[2];
 const dist=Math.max(.001,Math.hypot(dx,dy,dz));
 const mx=(shoulder[0]+hand[0])*.5,my=(shoulder[1]+hand[1])*.5,mz=(shoulder[2]+hand[2])*.5;
 const sideVec=[-dz/dist,0,dx/dist];
 const up=Math.max(.04,.14-Math.abs(dy)*.08)+bend*.05;
 return [mx+sideVec[0]*bend*side,my+up,mz+sideVec[2]*bend*side];
}
function handPoseFromButtons(buttons={}){
 const thumb=clamp(Math.max(buttons.thumbA||0,buttons.thumbB||0),0,1);
 const outer=clamp(buttons.grip||0,0,1);
 const trigger=clamp(buttons.trigger||0,0,1);
 return [thumb,outer,trigger];
}
function trackedBodyPose(viewPose,dt){
 if(!viewPose)return bodyTrack;
 const vm=viewPose.transform.matrix;
 const gaze=FrogyControls.rotate(-vm[8],-vm[10],turnYaw);
 const yaw=Math.atan2(-gaze[0],-gaze[1]);
 const pitch=Math.asin(clamp(-vm[9],-.92,.92));
 const targetLean=clamp(gaze[0]*.09,-.09,.09);
 const targetPitch=clamp(pitch*.36,-.16,.16);
 const yawDiff=angNorm(yaw-bodyTrack.yaw);
 // Turn the torso toward the actual tracked head every VR frame.
 bodyTrack.yaw=angNorm(bodyTrack.yaw+yawDiff*(1-Math.exp(-Math.max(0,dt)*15)));
 bodyTrack.pitch=mix(bodyTrack.pitch,targetPitch,Math.min(1,dt*7.5));
 bodyTrack.lean=mix(bodyTrack.lean,targetLean,Math.min(1,dt*7.5));
 bodyTrack.height=mix(bodyTrack.height,clamp(vm[13]+referenceShift,.65,2.15),Math.min(1,dt*4.5));
 return bodyTrack;
}
// v16.1 smooth three-digit paws: one palm with a real webbed thumb and two
// tapered fingers. Uses full WebXR grip orientation (including pitch and roll),
// not the avatar's yaw. Point the controller down => the fingers point down.
// The geometry is intentionally small/light enough to render on Quest.
function paw(pos,s,color,orientation=0,pose=[0,0,0],side='right'){
 const c=color||PALETTE.mint;
 const dark=c.map(n=>Math.max(0,n*.78)),light=c.map(n=>Math.min(1,n*.88+.12));
 const [thumbCurl=0,outerCurl=0,triggerCurl=0]=pose||[0,0,0];
 const basis=FrogyPawPose.valid(orientation)?orientation:(()=>{
  const yaw=Number.isFinite(orientation)?orientation:0,C=Math.cos(yaw),S=Math.sin(yaw);
  return [C,0,-S,0,1,0,S,0,C];
 })();
 const mirror=side==='left'?-1:1; // anatomical thumbs face inward on opposing hands
 const at=(x,y,z)=>FrogyPawPose.point(pos,basis,[x*mirror*s,y*s,z*s]);
 const b=(x,y,z,rx,ry,rz,col)=>{
  const p=at(x,y,z),a=basis;
  draw(sph,new Float32Array([a[0]*rx*s,a[1]*rx*s,a[2]*rx*s,0,
   a[3]*ry*s,a[4]*ry*s,a[5]*ry*s,0,a[6]*rz*s,a[7]*rz*s,a[8]*rz*s,0,
   p[0],p[1],p[2],1]),col);
 };
 const finger=(base,mid,tip,w,col,curl=0)=>{
  const m=[mix(base[0],mid[0],1),mix(base[1],mid[1],1-curl*.35),mix(base[2],mid[2],1+curl*.22)];
  const t=[mix(mid[0],tip[0],1),mix(mid[1],tip[1],1-curl*.62),mix(mid[2],tip[2],1+curl*.48)];
  rod(at(...base),at(...m),w*s,col);
  rod(at(...m),at(...t),w*.92*s,col);
  // Rounded *connected* finger pads, not floating ball fingertips.
  b(...m,w*.92,w*.92,w*.92,col);
  b(...t,w*.54,w*.62,w*.54,col);
 };
 // Frog hand model: proportions inspired by Gorilla Tag reach, but with the
 // cute three-finger frog styling from the reference image.
 // Three digits TOTAL: thumb + outer finger + trigger finger.
 b(0,-.12,.03,.12,.20,.13,dark);
 b(0,.02,0,.23,.20,.15,c);
 finger([-.14,.02,.02],[-.235,.12,.02],[-.315,.19,.05],.095,c,thumbCurl);
 finger([-.075,.16,-.01],[-.11,.29,-.03],[-.145,.42,-.06],.100,c,outerCurl);
 finger([.09,.16,-.01],[.11,.29,-.04],[.13,.42,-.08],.104,c,triggerCurl);
}


function frog(p,t,showWeapon=true){
 if(phase==='playing'&&Math.hypot(vrPos.x-p.x,vrPos.z-p.z)>80){if(p.alive!==false){const c=p.monster?[.20,.31,.27]:frogColor(p.color);ball(p.x,p.y+1.0,p.z,p.monster?1.32:.57,p.monster?1.65:1.05,p.monster?1.13:.56,c);}return;}
 const monster=!!p.monster,color=monster?[.20,.31,.27]:frogColor(p.color),sc=monster?1.83:.78,move=clamp(p.moveAmount||0,0,1),bob=Math.sin(t*2.5+(+p.id||1))*.026+Math.sin(t*9+(+p.id||1))*.033*move;
 const bodyYaw=Number.isFinite(p.bodyYaw)?p.bodyYaw:p.yaw,bodyPitch=Number.isFinite(p.bodyPitch)?p.bodyPitch:0,bodyLean=Number.isFinite(p.bodyLean)?p.bodyLean:0,bodyLift=Number.isFinite(p.bodyLift)?p.bodyLift:0;
 const bodyP={...p,yaw:bodyYaw,y:p.y+bodyLift};
 const idle=frogIdle(p.id,t);
 const speech=clamp(Number(p.mouth)||0,0,1),pulse=speech?(.86+.14*Math.sin(t*22+(+p.id||1))):0,open=monster?Math.max(.30,speech*pulse):Math.max(.045,speech*pulse);const bulge=open*(monster?.40:.31);
 if(p.alive===false&&!p.corpse)return; // dead frogs leave a visible body for the aftermath
 // First, use the new monster GLB if available.
 if(monster&&frogyMonsterAvatar?.ready){
  if(frogyMonsterAvatar.draw(p,t,{P,V,modelMatrix:mat,color:[.54,.94,.63],fog:isHub()?[.06,.10,.088]:MAPS[mapIndex].fog}))return;
 }
 // The 46-joint survivor GLB takes priority over procedural geometry.
 // First-person hands are rendered from the new skinned model at the tracked grip pose;
 // the wearer still sees no torso/head, so the camera cannot clip inside the body.
 if(!monster&&frogyClaudeAvatar?.ready){
  const modelOk=frogyClaudeAvatar.draw(p,t,{
   P,V,modelMatrix:mat,color:frogColor(p.color),fog:isHub()?[.06,.10,.088]:MAPS[mapIndex].fog
  });
  if(modelOk){
   // Existing cosmetics, server-side badges and equippable weapons still work.
   cosmeticModel(p,sc);
   if(showWeapon&&p.weapon&&p.weapon!=='none'){
    const handSide=p.heldHand==='left'?-1:1;
    const hand=handSide<0?p.l:p.rr;
    if(Array.isArray(hand)&&hand.length===3&&hand.every(Number.isFinite)){
     const b=handSide<0?p.lBasis:p.rBasis;
     weaponModel(hand,p.weapon,.68*sc,p.yaw,FrogyPawPose.valid(b)?[b[3],b[4],b[5]]:null);
    }
   }
   return;
  }
 }

 // V16 CUDDLEFROG: rounded modular avatar. A compact pear-shaped legless
 // body, oversized squishy head, soft cheeks, round glossy eyes and webbed paws.
 // Simple clean shapes stay readable under cosmetics and different skin colors.
 const shade=color.map(v=>v*.83),light=color.map(v=>Math.min(1,v*.74+.25));
 const cream=monster?[.32,.28,.23]:[.91,.93,.75];
 const faceDepth=-.56,eyebob=bob*.5;
 // A soft shadow and an elastic, seamless plush-toy silhouette.
 ball(p.x,.013,p.z,.42*sc,.015,.40*sc,[.023,.048,.048]);
 dotBall(bodyP,0,.70+bob*.22,.035+bodyPitch*.16,.48,.65,.415,shade,sc);
 dotBall(bodyP,0,.86+bob*.23,-.10+bodyPitch*.22,.475,.66,.41,color,sc);
 dotBall(bodyP,0,.66+bob*.20,-.54,.34,.405,.075,cream,sc);
 // The body tracks the headset, but feet must stay on the actual ground.
 // Never inherit a positive torso tracking lift when the frog is standing.
 const footP={...bodyP,y:p.y};
 for(const side of [-1,1]){
  dotBall(bodyP,side*.255,.26+bob*.12,.045,.115,.22,.125,color,sc);
  dotBall(footP,side*.255,.105,-.145,.17,.095,.215,light,sc);
 }
 // Wide head with two raised frog-eye humps, a rounded muzzle and cheeks.
 dotBall(p,0,1.45+eyebob,-.07,.61,.51,.48,color,sc);
 dotBall(p,0,1.28+eyebob,-.44,.48,.25,.20,light,sc);
 for(const side of [-1,1]){
  const x=side*.34;
  dotBall(p,x,1.82+eyebob,-.32,.285,.31,.27,shade,sc);
  dotBall(p,x,1.83+eyebob,-.40,.264,.285,.245,color,sc);
  // Soft white sclera, calm dark pupils, two reflective highlights.
  const blink=idle.blink;
  dotBall(p,x,1.82+eyebob,-.59,.205,.22*blink,.11,monster?[.82,.78,.65]:[.995,.995,.98],sc);
  dotBall(p,x-side*.035,1.815+eyebob,-.688,.104,.126*blink,.045,monster?[.74,.12,.11]:[.12,.22,.22],sc);
  dotBall(p,x-side*.052,1.88+eyebob,-.725,.038,.045*blink,.015,[1,1,1],sc);
  dotBall(p,side*.47,1.35+eyebob,-.50,.115,.073,.038,monster?[.41,.11,.12]:[.96,.59,.64],sc);
  // Finger-sized nostrils and smiling folds make the face expressive.
  dotBall(p,side*.13,1.49+eyebob,-.665,.028,.019,.014,monster?[.07,.12,.10]:shade,sc);
 }
 const spread=monster?.38:.27,opening=monster?Math.max(.21,open):Math.max(.035,open);
 // Talking mouth expands rather than detaching from the face.
 dotBall(p,0,1.25+eyebob,-.665,.25+opening*.15,.050+opening*.29,.039,[.075,.065,.073],sc);
 dotBall(p,0,1.18+eyebob-opening*.07,-.699,.14,.012+opening*.115,.021,monster?[.81,.12,.11]:[.88,.42,.52],sc);
 if(idle.lick&&!monster){dotBall(p,0,1.17+eyebob,-.78,.06,.018,.14,[.96,.54,.70],sc);}
 if(monster){
  // One silhouette language, but still clearly an imposing Mega Frog.
  for(const side of [-1,1]){
   dotBall(p,side*.53,2.12+eyebob,-.09,.20,.30,.19,[.20,.25,.20],sc);
   dotBall(p,side*.56,2.32+eyebob,-.10,.08,.18,.10,[.57,.12,.17],sc);
  }
  for(let i=-3;i<=3;i++){
   dotBall(p,i*.095,1.30+eyebob,-.73,.040,.075+opening*.05,.042,[.85,.80,.66],sc);
   dotBall(p,i*.095,1.07+eyebob-opening*.2,-.71,.036,.070,.041,[.83,.76,.60],sc);
  }
  dotBall(p,0,.88,-.47,.24,.20,.10,[.27,.22,.19],sc);
 }else{
  // Friendly expressive brow mounds without permanent angry eyebrows.
  for(const side of [-1,1])dotBall(p,side*.33,2.105+eyebob,-.46,.215,.055,.08,light,sc);
 }
 cosmeticModel(p,sc);
 // Gorilla Tag-style arms: two joints, visible paws and tracked reach.
 for(const side of [-1,1]){
  const shoulder=transform(bodyP,side*.395+bodyLean*side*.08,1.02+bob*.22,-.03,sc);
  const tracked=side<0?p.l:p.rr;let hand=tracked&&tracked.length===3&&Math.hypot(tracked[0]-p.x,tracked[2]-p.z)<2.8*sc?tracked:transform(bodyP,side*.90,.64,-.34,sc);
  if((p.lostArms||0)&(side===-1?1:2)){
   ball(shoulder[0],shoulder[1],shoulder[2],.17*sc,.16*sc,.17*sc,[.44,.018,.032]);
   ball(shoulder[0],shoulder[1]-.045*sc,shoulder[2]-.05*sc,.095*sc,.09*sc,.09*sc,[.70,.024,.043]);
   continue;
  }
  const basis=tracked?(side<0?(p.lBasis||p.lYaw):(p.rBasis||p.rYaw)):p.yaw;
  const pose=tracked?(side<0?(p.lCurl||[0,0,0]):(p.rCurl||[0,0,0])):[0,0,0];
  const handSize=sc*(monster?.62:.44),handSide=side<0?'left':'right';
  const reportedFloor=side<0?p.lFloorY:p.rFloorY;
  // Networked paws are a little larger than first-person paws; ground each
  // model independently so spectators and third-person Camera Lab don't see
  // a floating gap even though the wearer's hand is planted.
  if(tracked&&Number.isFinite(reportedFloor))hand=[hand[0],FrogyPawPose.floorAlignedY(reportedFloor,handSize,basis,pose,handSide),hand[2]];
  const elbow=elbowFor(shoulder,hand,side,.34*sc*(monster?1.3:1));
  // Monster-only bulky forearms: visual meshes do not affect contact physics.
  rod(shoulder,elbow,(monster?.225:.096)*sc,color);rod(elbow,hand,(monster?.204:.087)*sc,color);
  if(monster){ball(shoulder[0],shoulder[1],shoulder[2],.26*sc,.29*sc,.27*sc,color);ball(elbow[0],elbow[1],elbow[2],.21*sc,.23*sc,.21*sc,color);}
  paw(hand,handSize,color,basis,pose,handSide);
  if(monster){for(let i=-1;i<=1;i++)ball(hand[0]+i*.14*sc,hand[1]-.08*sc,hand[2]-.24*sc,.036*sc,.08*sc,.11*sc,[.68,.63,.56]);}
  if(showWeapon&&(p.heldHand||'right')===(side===1?'right':'left')&&p.weapon!=='none'&&!monster){const b=side<0?p.lBasis:p.rBasis;weaponModel(hand,p.weapon,.72*sc,p.yaw,FrogyPawPose.valid(b)?[b[3],b[4],b[5]]:null);}
 }
}
function weaponModel(center,type,scale=1,yaw=0,aim=null){
 const [x,y,z]=center,a=scale;
 if(type==='blaster'&&Array.isArray(aim)&&aim.length===3){
  // Precision first-person geometry aligned with the same tracked ray as firing.
  // Most of the gun is in front of the grip; no oversized barrel across the face.
  const d=norm(aim),right=norm(Math.hypot(aim[0],aim[2])>.08?[d[2],0,-d[0]]:[1,0,0]),up=norm([right[1]*d[2]-right[2]*d[1],right[2]*d[0]-right[0]*d[2],right[0]*d[1]-right[1]*d[0]]);
  const pt=(forward,side=0,height=0)=>center.map((v,i)=>v+d[i]*forward*a+right[i]*side*a+up[i]*height*a);
  const metal=[.14,.20,.25],steel=[.60,.75,.78],mint=[.36,.95,.79],edge=[.82,.98,.94],dark=[.06,.095,.115];
  rod(pt(.03),pt(.34),.105*a,metal); rod(pt(.30),pt(.69),.071*a,steel);
  rod(pt(.63),pt(.75),.083*a,dark);ball(...pt(.75),.078*a,.078*a,.078*a,edge,.36);
  for(const sign of [-1,1]){rod(pt(.11,sign*.11,.01),pt(.42,sign*.10,.01),.025*a,steel);rod(pt(.22,sign*.115,.065),pt(.39,sign*.115,.065),.018*a,mint);}
  rod(pt(.16,0,-.02),pt(-.04,0,-.25),.087*a,dark); rod(pt(-.04,0,-.25),pt(-.09,0,-.29),.07*a,steel);
  rod(pt(.18,0,.135),pt(.33,0,.135),.034*a,mint); ball(...pt(.27,0,.16),.048*a,.040*a,.046*a,mint,.3);
  ball(...pt(.18),.12*a,.10*a,.09*a,metal);
  return;
 }
 if(Array.isArray(aim)&&['sword','mallet','knife'].includes(type)){
  // Tracked first-person melee orientation — a wrist tilt changes the blade direction.
  const d=norm(aim),right=norm(Math.hypot(d[0],d[2])>.08?[d[2],0,-d[0]]:[1,0,0]);
  // Put the sword's actual handle in the palm, with its guard and blade OUTSIDE the fingers.
  const pt=(forward,side=0)=>center.map((v,i)=>v+d[i]*(forward+.24)*a+right[i]*side*a);
  if(type==='sword'){
   rod(pt(-.22),pt(.16),.086*a,[.16,.14,.18]);
   rod(pt(.11,-.23),pt(.11,.23),.05*a,[.66,.50,.27]);
   rod(pt(.17),pt(1.15),.073*a,[.76,.85,.89]);
   rod(pt(.22,.045),pt(1.12,.012),.014*a,[.97,.99,1]);
   rod(pt(1.12),pt(1.32),.038*a,[.95,.97,.98]);
  }else if(type==='mallet'){
   rod(pt(-.18),pt(.97),.09*a,[.30,.19,.13]);
   rod(pt(.87,-.35),pt(.87,.35),.20*a,[.21,.28,.32]);
   for(const x of [-.28,.28])ball(...pt(.87,x),.15*a,.20*a,.17*a,[.71,.76,.69]);
  }else{
   rod(pt(-.22),pt(.13),.08*a,[.17,.15,.15]);
   rod(pt(.09,-.13),pt(.09,.13),.038*a,[.56,.47,.31]);
   rod(pt(.13),pt(.66),.044*a,[.80,.88,.90]);
  }
  return;
 }
 if(type==='blaster'){
  // Readable rifle silhouette: long barrel, shoulder stock, magazine, trigger and optics.
  const gunmetal=[.12,.14,.17],steel=[.37,.43,.46],grip=[.12,.085,.069],accent=[.36,.73,.63];
  block(x,y,z-.23*a,.115*a,.12*a,.37*a,gunmetal,yaw); // receiver
  block(x,y+.093*a,z-.25*a,.12*a,.042*a,.21*a,steel,yaw); // upper rail
  block(x,y-.19*a,z-.02*a,.10*a,.22*a,.09*a,grip,yaw); // grip
  block(x,y-.16*a,z-.30*a,.11*a,.17*a,.10*a,[.28,.36,.34],yaw); // magazine
  block(x,y-.03*a,z+.28*a,.115*a,.065*a,.25*a,grip,yaw); // buttstock
  block(x,y-.10*a,z+.49*a,.14*a,.045*a,.13*a,gunmetal,yaw);
  rod([x,y,z-.41*a],[x,y,z-.95*a],.076*a,steel); // long barrel
  rod([x,y,z-.94*a],[x,y,z-1.00*a],.105*a,gunmetal); // muzzle
  ball(x,y,z-1.012*a,.050*a,.05*a,.014*a,[.02,.025,.03]);
  block(x,y+.17*a,z-.28*a,.05*a,.11*a,.065*a,gunmetal,yaw); // optic base
  block(x,y+.24*a,z-.28*a,.105*a,.052*a,.10*a,gunmetal,yaw);
  ball(x,y+.24*a,z-.34*a,.055*a,.05*a,.015*a,[.44,.86,.93],.38);
  rod([x-.14*a,y+.05*a,z-.50*a],[x-.14*a,y+.05*a,z-.90*a],.022*a,[.68,.48,.20]);
  rod([x+.14*a,y+.05*a,z-.50*a],[x+.14*a,y+.05*a,z-.90*a],.022*a,[.68,.48,.20]);
  ball(x,y-.08*a,z-.27*a,.08*a,.08*a,.07*a,[.40,.80,.68],.13);
 }else if(type==='knife'){
  const steel=[.71,.78,.79],edge=[.94,.97,.94],hilt=[.16,.12,.12],guard=[.47,.40,.31];
  block(x,y-.17*a,z-.04*a,.10*a,.30*a,.10*a,hilt,yaw); // textured handle
  for(let i=0;i<5;i++)block(x,y-(.38-i*.095)*a,z-.04*a,.11*a,.012*a,.111*a,[.43,.32,.22],yaw);
  block(x,y+.15*a,z-.04*a,.22*a,.04*a,.13*a,guard,yaw);
  block(x,y+.50*a,z-.04*a,.09*a,.32*a,.048*a,steel,yaw);
  block(x,y+.58*a,z-.09*a,.016*a,.24*a,.027*a,edge,yaw); // bright sharpened edge
  rod([x,y+.72*a,z-.04*a],[x,y+1.01*a,z-.04*a],.055*a,edge); // tapered point
  ball(x,y-.49*a,z-.04*a,.097*a,.07*a,.1*a,guard);
 }

 else if(type==='sword'){
  const hilt=[.14,.14,.19],steel=[.70,.82,.91],edge=[.94,.97,.99];
  rod([x,y-.36*a,z],[x,y+.14*a,z],.095*a,hilt);
  rod([x-.25*a,y+.11*a,z],[x+.25*a,y+.11*a,z],.06*a,[.55,.44,.24]);
  rod([x,y+.14*a,z],[x,y+1.07*a,z],.076*a,steel);
  rod([x+.052*a,y+.22*a,z-.018*a],[x+.022*a,y+1.06*a,z-.018*a],.016*a,edge);
  rod([x,y+1.00*a,z],[x,y+1.27*a,z],.052*a,edge);
  ball(x,y-.41*a,z,.105*a,.10*a,.105*a,[.65,.48,.23]);
 }else if(type==='mallet'){
  const wood=[.29,.18,.11],iron=[.20,.28,.31],bands=[.68,.75,.69];
  rod([x,y-.40*a,z],[x,y+1.03*a,z],.095*a,wood);
  rod([x-.40*a,y+.81*a,z],[x+.40*a,y+.81*a,z],.21*a,iron);
  for(const dx of [-.30,.30])ball(x+dx*a,y+.81*a,z,.13*a,.21*a,.20*a,bands);
  ball(x,y-.39*a,z,.085*a,.085*a,.085*a,bands);
 }
}
function pickupsDraw(t){if(phase!=='playing')return;for(const w of pickups){if(!w.available)continue;let y=.52+Math.sin(t*2+w.x)*.12;
 const isHeal=w.type==='medkit',a=isHeal?[.19,.87,.46]:[.23,.73,.60];ball(w.x,.03,w.z,.75,.026,.75,a,.25);
 for(let j=0;j<5;j++){let r=j*TAU/5+t*.65;ball(w.x+Math.sin(r)*.5,.18+Math.sin(t*2+r)*.08,w.z+Math.cos(r)*.5,.04,.045,.04,isHeal?[.66,1,.78]:[.54,.99,.77],.25);}
 if(isHeal){block(w.x,y+.13,w.z,.27,.23,.13,[.95,.97,.94]);block(w.x,y+.15,w.z-.145,.08,.17,.015,[.11,.70,.34]);block(w.x,y+.15,w.z-.15,.16,.07,.02,[.11,.70,.34]);block(w.x,y+.38,w.z,.18,.035,.12,[.25,.29,.25]);}
 else weaponModel([w.x,y+.17,w.z],w.type,w.type==='blaster'?.85:1.03,Math.sin(t*.9+w.z)*.5);
 }}
function attackFx(m){let p=all.find(x=>x.id===m.id),o=[m.x,m.y,m.z],d=m.dir||[0,0,-1];if(m.kind==='blaster'){
 FrogyAudio.play('shot',{position:m,listener:vrPos});
 const len=Math.max(0,Math.min(55,Number(m.range)||0)),origin=(Array.isArray(m.origin)&&m.origin.length===3)?m.origin:o;
 const end=origin.map((v,i)=>v+d[i]*len);
 beams.push({a:origin,b:end,life:.13,max:.13,color:[.58,1,.93,1]});
 beams.push({a:origin.map((v,i)=>v+d[i]*.16),b:end,life:.075,max:.075,color:[.95,1,1,.85]});
 const muzzle=origin.map((v,i)=>v+d[i]*.25);
 emitSplat(...muzzle,5,[.57,1,.85]);if(len<54.9)emitSplat(...end,8,[.63,.95,.89]);
 fx.push({type:'ring',x:muzzle[0],y:muzzle[1],z:muzzle[2],r:.10,life:.14,max:.14,color:[.83,1,.96]});
 }else if(m.kind==='roar'){fx.push({type:'ring',x:o[0],y:o[1],z:o[2],r:.5,life:.8,max:.8,color:[.88,.49,1]});FrogyAudio.play('roar',{position:m,listener:vrPos});}else{fx.push({type:'ring',x:o[0]+d[0]*.7,y:o[1],z:o[2]+d[2]*.7,r:.16,life:.3,max:.3,color:(m.kind==='chomp'||m.kind==='rip')?[.81,.09,.17]:[1,.84,.45]});FrogyAudio.play(m.kind==='rip'?'rip':m.kind==='chomp'?'chomp':(m.kind==='knife'||m.kind==='sword')?'blade':'hit',{position:m,listener:vrPos});}}
// FROGY_V21_BLOOD_PHYSICS: physically falling red droplets, separate from non-blood effects.
function isBloodParticleColor(color){return Array.isArray(color)&&color[0]>.20&&color[1]<.22&&color[2]<.23;}
function makeBloodDrop(x,y,z,vx,vy,vz,r,color,life=2.0){
 fx.push({type:'bloodDrop',x,y,z,vx,vy,vz,r,color,life,max:life});
}
function emitSplat(x,y,z,n=10,color=[1,.34,.56],jet=null){
 if(!FrogySettings.state.effects)return;
 const blood=isBloodParticleColor(color),low=FrogySettings.state.graphics==='low';
 const count=Math.min(n,low?85:210);
 const bias=Array.isArray(jet)&&jet.length===3?jet:null;
 for(let i=0;i<count;i++){
  const a=rand(0,TAU),u=rand(-1,1),v=Math.sqrt(Math.max(0,1-u*u));
  const speed=rand(.7,blood?4.8:4.0);
  let vx=Math.sin(a)*v*speed,vy=u*speed+1.4,vz=Math.cos(a)*v*speed;
  if(blood){
   // A wound ejects blood away from the body, then gravity takes over.
   if(bias){vx+=bias[0]*rand(.5,3.3);vy+=bias[1]*rand(.5,2.0);vz+=bias[2]*rand(.5,3.3);}
   makeBloodDrop(x,y,z,vx,vy,vz,rand(.018,.055),color,rand(1.45,2.35));
  }else fx.push({type:'bubble',x,y,z,vx,vy,vz,life:rand(.55,1.2),max:1.2,r:rand(.035,.11),color});
 }
}
// Merge close droplets into irregular old-style puddles instead of leaving
// hundreds of circular marks. Only local cosmetic marks are merged; server
// round-long stains remain intact and continue to render with drawBloodPatch.
function bloodDropImpact(q,speed){
 const impact=clamp(q.r*1.5+speed*.012,.045,.20);
 let nearest=null,nearestDist=Infinity;
 for(let i=puddles.length-1;i>=0;i--){
  const p=puddles[i],d=Math.hypot(q.x-p.x,q.z-p.z);
  if(d<Math.max(.16,p.r*.85)&&d<nearestDist){nearest=p;nearestDist=d;}
 }
 if(nearest){nearest.r=Math.min(.85,Math.sqrt(nearest.r*nearest.r+impact*impact*.6));}
 else puddles.push({x:q.x,z:q.z,r:impact,seed:rand(0,100)});
}
function severEffect(m){
 if(!m.side)return; // No new arm to sever if both were previously lost.
 const side=m.side==='left'?-1:1,sc=m.monster?1.93:1,yaw=m.yaw||0;
 const sx=m.x+Math.cos(yaw)*side*.46*sc,sz=m.z+Math.sin(yaw)*side*.46*sc;
 const count=FrogySettings.state.graphics==='low'?30:72;
 emitSplat(sx,m.y+.10,sz,count,[.77,.012,.043],[Math.cos(yaw)*side,.25,Math.sin(yaw)*side]);
 emitSplat(sx,m.y-.02,sz,Math.floor(count*.7),[.39,.015,.021],[Math.cos(yaw)*side,.08,Math.sin(yaw)*side]);
 FrogyAudio.play('rip',{position:m,listener:vrPos});
}
function popFrog(m){
 emitSplat(m.x,m.y+1.25,m.z,FrogySettings.state.graphics==='low'?65:195,[.70,.012,.035]);
 emitSplat(m.x,m.y+.78,m.z,45,[.35,.012,.025]);
 for(let i=0;i<10;i++){
  const a=rand(0,TAU),speed=rand(1.3,4.8);
  rags.push({x:m.x+rand(-.2,.2),y:m.y+1.0,z:m.z+rand(-.2,.2),vx:Math.sin(a)*speed,vy:rand(2.0,4.4),vz:Math.cos(a)*speed,spin:rand(-5,5),ang:0,life:rand(2,4),r:rand(.04,.11),part:'lump',color:i%3?[.38,.028,.036]:frogColor(m.color)});
 }
}
// FROGY_V21_BLOOD_PHYSICS: continuous wound streams have ballistic trajectories.
function ongoingBleeding(dt){
 if(!FrogySettings.state.effects||phase!=='playing')return;
 const now=performance.now();if(now-lastBleedFX<155)return;lastBleedFX=now;
 const maxDistance=FrogySettings.state.graphics==='low'?24:38;
 for(const p of all){
  if(!p.bleeding||p.alive===false||!p.lostArms||Math.hypot(p.x-vrPos.x,p.z-vrPos.z)>maxDistance)continue;
  const sc=p.monster?1.93:1,yaw=p.yaw||0;
  for(const [side,bit] of [[-1,1],[1,2]]){
   if(!(p.lostArms&bit))continue;
   const x=p.x+Math.cos(yaw)*side*.43*sc,z=p.z+Math.sin(yaw)*side*.43*sc,y=p.y+1.06*sc;
   const quantity=FrogySettings.state.graphics==='low'?2:4;
   for(let i=0;i<quantity;i++)makeBloodDrop(
    x,y-rand(0,.09),z,
    side*Math.cos(yaw)*rand(.2,.9),rand(-2.6,-.4),side*Math.sin(yaw)*rand(.2,.9),
    rand(.017,.045),i%3?[.70,.014,.032]:[.38,.008,.019],rand(1.3,2.1));
  }
 }
}
function updateParticles(dt){
 ongoingBleeding(dt);
 // Bound large frame-time spikes so no droplet tunnels through the ground.
 const safeDt=Math.max(0,Math.min(.09,dt)),steps=Math.max(1,Math.ceil(safeDt/.024)),h=safeDt/steps;
 for(const q of fx){
  q.life-=safeDt;
  if(q.type==='bloodDrop'){
   for(let step=0;step<steps&&q.life>0;step++){
    // Gravity, air resistance, and collision with the map's ground plane.
    const drag=Math.exp(-.9*h);
    q.vx*=drag;q.vz*=drag;q.vy=q.vy*drag-9.81*h;
    q.x+=q.vx*h;q.y+=q.vy*h;q.z+=q.vz*h;
    if(q.y<=q.r){
     q.y=q.r;bloodDropImpact(q,Math.hypot(q.vx,q.vy,q.vz));
     q.life=0; // Fluid splats and stays put; it never bounces like a rubber ball.
     break;
    }
   }
  }else if(q.type==='bubble'){
   q.x+=q.vx*safeDt;q.y+=q.vy*safeDt;q.z+=q.vz*safeDt;q.vy-=9.1*safeDt;
   if(q.y<q.r){q.y=q.r;q.vy=Math.abs(q.vy)*.21;q.vx*=.69;q.vz*=.69;}
  }else if(q.type==='ring')q.r+=safeDt*6;
 }
 fx=fx.filter(q=>q.life>0).slice(-(FrogySettings.state.graphics==='low'?220:660));
 // Maintain the original current-round-only puddle behavior and Quest cap.
 puddles=puddles.slice(-160);
 for(const q of rags){q.life-=safeDt;q.ang+=q.spin*safeDt;q.vy-=9*safeDt;q.x+=q.vx*safeDt;q.y+=q.vy*safeDt;q.z+=q.vz*safeDt;if(q.y<q.r){q.y=q.r;q.vy=Math.abs(q.vy)*.36;q.vx*=.72;q.vz*=.72;}}
 rags=rags.filter(q=>q.life>0);beams=beams.filter(q=>(q.life-=safeDt)>0);
 const active=new Set(worldParts.map(p=>p.id));for(const id of partVisual.keys())if(!active.has(id))partVisual.delete(id);
 for(const part of worldParts){const q=partVisual.get(part.id);if(!q){partVisual.set(part.id,{x:part.x,y:part.y,z:part.z,angle:part.angle});continue;}const smooth=1-Math.exp(-safeDt*(part.heldBy?20:11));q.x+=(part.x-q.x)*smooth;q.y+=(part.y-q.y)*smooth;q.z+=(part.z-q.z)*smooth;q.angle+=(part.angle-q.angle)*smooth;}
}
function drawBloodPatch(x,z,r,seed){
 const a=Math.sin(seed*1.19),b=Math.cos(seed*2.5);
 ball(x,.016,z,r,.013,r*.76,[.22,.007,.018]);
 ball(x+r*.23,.020,z-r*.21,r*.43,.011,r*.33,[.39,.013,.030]);
 for(let i=0;i<3;i++){const angle=seed+i*2.12,dist=r*(.75+i*.16);ball(x+Math.cos(angle)*dist,.013,z+Math.sin(angle)*dist,r*.12,.009,r*.14,[.30,.009,.027]);}
}
function drawSharedPart(part){const q=partVisual.get(part.id)||part, c=frogColor(part.color||'mint');let x=q.x,y=q.y,z=q.z;const wobble=Math.sin(q.angle*1.7)*.19;
 if(part.heldBy===clientId&&vrInput[part.heldHand]){const h=vrInput[part.heldHand].hand;x=h[0];y=h[1];z=h[2];}
 // The latest rig has independently skinned survivor arms and head.
 // Preserve the original procedural severed pieces for monsters or fallback.
 if((part.kind==='arm'||part.kind==='head'||part.kind==='chunk')&&(part.monster?frogyMonsterAvatar?.ready:frogyClaudeAvatar?.ready)){
  try{
   if((part.monster?frogyMonsterAvatar:frogyClaudeAvatar).drawPart(part,[x,y,z],performance.now()/1000,{
    P,V,modelMatrix:mat,color:part.monster?[.54,.94,.63]:c,fog:isHub()?[.06,.10,.088]:MAPS[mapIndex].fog
   }))return;
  }catch(e){console.warn('GLB detached part fallback',e);}
 }
 if(part.kind==='arm'){
  // A severed *whole arm* rotates, falls and bounces as a replicated prop.
  // The three-finger palm stays attached to the limb as it tumbles.
  const armSign=part.side==='left'?-1:1,twist=part.angle||0;
  const tip=[x+Math.cos(twist)*armSign*.30,y-.24+Math.sin(twist)*.19,z+Math.sin(twist)*.20];
  const root=[x-Math.cos(twist)*armSign*.30,y+.23-Math.sin(twist)*.19,z-Math.sin(twist)*.20];
  rod(root,tip,.13,c);ball(...root,.14,.14,.13,[.46,.032,.043]);
  paw(tip,.38,c,twist);
 }else if(part.kind==='chunk'){
  const spin=part.angle||0;ball(x,y,z,.23,.16,.20,c);ball(x+.055*Math.sin(spin),y+.045,z-.04,.12,.09,.10,[.32,.055,.064]);
 }else if(part.kind==='head'){
  ball(x,y+Math.abs(wobble)*.07,z,.43,.35,.36,c);
  for(const side of [-1,1]){ball(x+side*.22+wobble,y+.30,z-.25,.18,.21,.19,c);ball(x+side*.22+wobble,y+.30,z-.42,.12,.13,.07,[.97,.96,.90]);ball(x+side*.22+wobble,y+.30,z-.47,.065,.075,.02,[.042,.060,.08]);}
  ball(x,y-.09,z-.29,.23,.07,.06,[.09,.02,.025]);
 }
}
function drawParticles(){
 const maxDist=FrogySettings.state.graphics==='low'?27:42,near=p=>Math.abs(p.x-vrPos.x)<maxDist&&Math.abs(p.z-vrPos.z)<maxDist;
 // Server keeps all round-long stains; each eye only draws nearby marks to protect frame rate.
 let stains=0;for(const patch of worldBlood){if(!near(patch))continue;drawBloodPatch(patch.x,patch.z,patch.r,patch.seed);if(++stains>=72)break;}
 let extra=0;for(const p of puddles){if(!near(p))continue;drawBloodPatch(p.x,p.z,p.r,p.seed||0);if(++extra>=48)break;}
 for(const p of worldParts)if(near(p)||p.heldBy===clientId)drawSharedPart(p);
 for(const p of rags)if(near(p))ball(p.x,p.y,p.z,p.r,p.r*.7,p.r,p.color);
 setAlpha(true);
 let particles=0;const maxParticles=FrogySettings.state.graphics==='low'?130:260;
 for(const p of fx){if(!near(p)||particles++>maxParticles)continue;
  if(p.type==='bloodDrop'){const s=Math.hypot(p.vx,p.vy,p.vz);ball(p.x,p.y,p.z,p.r*.75,p.r*(1+Math.min(1.8,s*.25)),p.r*.75,p.color,.10,clamp(p.life/p.max,0,1));}
  else if(p.type==='bubble')ball(p.x,p.y,p.z,p.r,p.r,p.r,p.color,.15,clamp(p.life/p.max,0,1));
  else{let pts=[];for(let j=0;j<24;j++){let a=j/24*TAU,b=(j+1)/24*TAU;pts.push(p.x+Math.sin(a)*p.r,p.y,p.z+Math.cos(a)*p.r,p.x+Math.sin(b)*p.r,p.y,p.z+Math.cos(b)*p.r);}lines(pts,[...p.color,p.life/p.max]);}
 }
 for(const b of beams)lines([...b.a,...b.b],[...b.color.slice(0,3),b.life/b.max]);setAlpha(false);
}
function localPaw(pos,color=PALETTE.mint,basis=0,pose=[0,0,0],side='right'){paw(pos,.30,color,basis,pose,side);}
// Optional challenge while waiting: curved lily-stone parkour course, distinct from all shops.
// Raised pads are physically collidable in the vertical player movement loop.
// Render directly from the shared physical platform list: heights can never drift.
const FROGY_PARKOUR=FrogyCollision.parkour;
function drawFrogyParkour(t){
 for(let i=0;i<FROGY_PARKOUR.length;i++){
  const q=FROGY_PARKOUR[i],y=q.h;
  ball(q.x,y-.12,q.z,q.r,.15,q.r,[.16,.23,.24]);
  ball(q.x,y-.028,q.z,q.r*.90,.028,q.r*.90,i===FROGY_PARKOUR.length-1?[.48,.63,.30]:[.33,.42,.37]);
  ball(q.x,y+.085,q.z,.30,.02,.30,[.62,.71,.48],.12);
  if(i%2===0){rod([q.x+.70,.02,q.z],[q.x+.70,y+.4,q.z],.055,[.36,.37,.30]);ball(q.x+.70,y+.48,q.z,.13,.13,.13,[.76,.73,.33],.24);}
 }
 block(-11,.05,9.0,1.95,.09,.20,[.55,.42,.22]);
 rod([-11,.05,9.0],[-11,2.9,9.0],.065,[.43,.33,.21]);
 block(-11,2.93,9,.85,.30,.11,[.22,.35,.27]);
}

// Cached per-player nametag textures. Each Quest viewer faces the labels locally;
// clients never broadcast label orientation or draw tags over their own head.
const nameTags=new Map();
// A single nameplate billboard always follows the frog's head and faces EACH
// viewing player. OWNER outranks MOD when a profile has both roles. The role
// plaque is painted ABOVE the player name in the same tracked mesh: no extra
// detached sprites that can float away or double up between XR eyes.
function nameTagTexture(p,t=0){
 const name=String(p.name||'Frog').slice(0,18);
 const role=p.ownerTag?'OWNER':p.modTag?'MOD':'';
 const key=role+'|'+name;
 const old=nameTags.get(p.id);
 // Metallic gradient + modest travelling gleam, updated at most three times a
 // second per visible player (and NEVER twice for the two headset eyes).
 if(old?.title===key&&(!role||t-old.paintTime<.34))return old.texture;
 const c=old?.canvas||document.createElement('canvas');
 if(!old){c.width=512;c.height=160;}
 const ctx=c.getContext('2d');ctx.clearRect(0,0,512,160);
 ctx.textAlign='center';ctx.textBaseline='alphabetic';
 const accent=role==='OWNER'?'#e9b94f':role==='MOD'?'#53b8ff':'#81e2ae';
 // Name stays easily readable against bright scenes and murky swamp fog.
 ctx.fillStyle='rgba(4,20,24,.91)';ctx.beginPath();ctx.roundRect(8,73,496,80,20);ctx.fill();
 ctx.lineWidth=4;ctx.strokeStyle=accent;ctx.stroke();
 ctx.font='bold 43px system-ui, sans-serif';ctx.lineWidth=6;
 ctx.strokeStyle='rgba(2,13,18,.94)';ctx.strokeText(name,256,128,466);
 ctx.fillStyle='#f6fff9';ctx.fillText(name,256,128,466);
 if(role){
  // Distinct metallic BLUE moderator badge and metallic GOLD owner badge.
  const gold=role==='OWNER';
  const dark=gold?'#724004':'#063970',mid=gold?'#e9ab27':'#2889e5';
  const light=gold?'#fff6b9':'#d5f5ff';
  ctx.save();ctx.shadowBlur=12;ctx.shadowColor=gold?'rgba(255,196,55,.72)':'rgba(46,166,255,.70)';
  ctx.fillStyle='rgba(6,13,19,.95)';ctx.beginPath();ctx.roundRect(126,5,260,67,22);ctx.fill();ctx.restore();
  ctx.save();ctx.beginPath();ctx.roundRect(133,10,246,57,18);ctx.clip();
  const metal=ctx.createLinearGradient(0,8,0,69);
  metal.addColorStop(0,light);metal.addColorStop(.19,gold?'#ffcf55':'#8ddaff');
  metal.addColorStop(.48,mid);metal.addColorStop(.55,dark);
  metal.addColorStop(.84,gold?'#d79113':'#1467ae');metal.addColorStop(1,light);
  ctx.fillStyle=metal;ctx.fillRect(132,9,248,60);
  // Slowly moving glossy streak; clipped to the badge, never the player's name.
  const sweep=(((t*.45)%1)+1)%1*410+85;
  ctx.fillStyle='rgba(255,255,255,.31)';ctx.beginPath();
  ctx.moveTo(sweep-58,8);ctx.lineTo(sweep-26,8);
  ctx.lineTo(sweep-68,69);ctx.lineTo(sweep-100,69);ctx.closePath();ctx.fill();
  ctx.restore();
  ctx.beginPath();ctx.roundRect(133,10,246,57,18);
  ctx.lineWidth=4;ctx.strokeStyle=gold?'#fff0a0':'#b0ecff';ctx.stroke();
  ctx.fillStyle=gold?'#542b00':'#052c57';ctx.strokeStyle='rgba(255,255,255,.62)';ctx.lineWidth=1.2;
  ctx.font='900 34px system-ui, sans-serif';ctx.strokeText(role,256,50);
  ctx.fillText(role,256,50);
  // Small sparkles make the role look shiny without spawning world-space text.
  ctx.strokeStyle=light;ctx.lineWidth=2;
  for(const [sx,sy,r] of [[147,24,5],[365,52,4]]){
   ctx.beginPath();ctx.moveTo(sx-r,sy);ctx.lineTo(sx+r,sy);
   ctx.moveTo(sx,sy-r);ctx.lineTo(sx,sy+r);ctx.stroke();
  }
 }
 const tex=old?.texture||gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
 if(!old){for(const [key,value] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,key,value);}
 gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
 if(old)gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,c);
 else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);
 nameTags.set(p.id,{texture:tex,title:key,paintTime:t,canvas:c});return tex;
}
// Combat health is for the Mega Frog only; never expose or draw survivor HP.
// The bar is world geometry, so it is visible in both Quest eyes and Camera Lab.
function drawMonsterHealthBar(p,head){
 if(!head||!p?.monster||p.disguised||p.alive===false||!(p.monsterMaxHp>0)||phase!=='playing')return;
 if(Math.hypot(head.x-p.x,head.z-p.z)>36)return;
 const fraction=clamp((p.monsterHp||0)/p.monsterMaxHp,0,1);
 const yaw=Math.atan2(head.x-p.x,head.z-p.z),y=p.y+4.48;
 block(p.x,y,p.z,1.65,.19,.055,[.035,.055,.064],yaw);
 block(p.x,y,p.z+.004,1.55,.115,.060,[.17,.13,.13],yaw);
 const span=1.52*fraction;
 if(span>.005){
  // Offset the filling bar within the same billboard plane as its frame.
  const right=[Math.cos(yaw),0,-Math.sin(yaw)];
  block(p.x+right[0]*(-.76+span*.5)+Math.sin(yaw)*.07,y,p.z+right[2]*(-.76+span*.5)+Math.cos(yaw)*.07,span,.103,.065,fraction>.4?[.23,.84,.42]:fraction>.18?[.95,.70,.19]:[.96,.22,.22],yaw);
 }
}

function drawNameTag(p,head,t=0){
 if(!head||p.alive===false)return;
 const d=Math.hypot(p.x-head.x,p.z-head.z);if(d>25||d<.5)return;
 const x=p.x,y=p.y+(p.monster?4.9:2.37),z=p.z;
 // Same world-space motion as each frog and SAME per-viewer billboard yaw as
 // regular player nametags. Not tied to an individual eye's camera transform.
 const yaw=Math.atan2(head.x-x,head.z-z);
 gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
 gl.useProgram(tp.p);gl.uniformMatrix4fv(tp.pM,false,P);gl.uniformMatrix4fv(tp.v,false,V);
 gl.uniformMatrix4fv(tp.m,false,mat(x,y,z,p.monster?1.70:1.12,p.monster?.52:.38,1,yaw));
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,nameTagTexture(p,t));gl.uniform1i(tp.tex,0);
 gl.bindBuffer(gl.ARRAY_BUFFER,quadV);gl.enableVertexAttribArray(tp.a);gl.vertexAttribPointer(tp.a,3,gl.FLOAT,false,0,0);
 gl.bindBuffer(gl.ARRAY_BUFFER,quadUV);gl.enableVertexAttribArray(tp.uv);gl.vertexAttribPointer(tp.uv,2,gl.FLOAT,false,0,0);
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,quadI);gl.disable(gl.CULL_FACE);gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_SHORT,0);
 gl.depthMask(true);gl.disable(gl.BLEND);
}


function localTrackedAvatar(head){
 const x=head?.x??vrPos.x,z=head?.z??vrPos.z;
 return {...me,id:clientId||'player',x,y:vrPos.y,z,yaw:bodyTrack.yaw,bodyYaw:bodyTrack.yaw,
  // Body-base height is the virtual floor collider; there is no floaty bodyLift.
  bodyLift:0,bodyPitch:bodyTrack.pitch,bodyLean:bodyTrack.lean,
  avatarScale:2.65, // fixed VISUAL body height; physical hand pushes and collider unchanged
  l:vrInput.left?.visualHand||vrInput.left?.hand||null,rr:vrInput.right?.visualHand||vrInput.right?.hand||null,
  lBasis:vrInput.left?.basis||null,rBasis:vrInput.right?.basis||null,
  lCurl:vrInput.left?.pose||[0,0,0],rCurl:vrInput.right?.pose||[0,0,0],
  lFloorY:vrInput.left?.floorY??null,rFloorY:vrInput.right?.floorY??null,
  mouth:Math.max(me?.mouth||0,FrogVoice?.level?.()||0)};
}
function drawLocalBodyFirstPerson(t,head){
 if(!session||!me||!head)return;
 // v23: camera sees only front torso panels (never the inside of the back,
 // inner core, or head). Third-person camera/mirror still see the whole frog.
 const color=me.monster?[.24,.30,.27]:frogColor(me.color);
 const own=localTrackedAvatar(head);
 if(me.monster&&frogyMonsterAvatar?.ready){
  frogyMonsterAvatar.draw(own,t,{P,V,modelMatrix:mat,color:[.54,.94,.63],firstPerson:true,fog:isHub()?[.06,.10,.088]:MAPS[mapIndex].fog});
 }else if(!me.monster&&frogyClaudeAvatar?.ready){
  frogyClaudeAvatar.draw(own,t,{P,V,modelMatrix:mat,color,fog:isHub()?[.06,.10,.088]:MAPS[mapIndex].fog,firstPerson:true});
 }
 for(const side of [-1,1]){
  const handSide=side<0?'left':'right',q=vrInput[handSide];
  if(!q||((me.lostArms||0)&(side<0?1:2)))continue;
  const palm=q.visualHand||q.hand;if(!palm)continue;
  // Shoulder starts just behind the first-person sightline so upper arms
  // disappear naturally into the wearer's body without a visible cut surface.
  const yaw=bodyTrack.yaw,shoulder=[head.x-Math.sin(yaw)*.15+Math.cos(yaw)*side*.27,head.y-.62,head.z-Math.cos(yaw)*.15+Math.sin(yaw)*side*.27];
  if(Math.hypot(palm[0]-head.x,palm[1]-head.y,palm[2]-head.z)<.13)continue;
  const elbow=elbowFor(shoulder,palm,side,me.monster?.36:.28);
  const up=me.monster?.14:.089,low=me.monster?.133:.084;
  // Forearm ends at the real hand anchor. A small cuff overlaps the GLB paw
  // wrist deliberately to avoid a disconnected gap when rotating the controller.
  rod(shoulder,elbow,up,color);rod(elbow,palm,low,color);
  ball(...shoulder,up*1.3,up*1.2,up*1.3,color);
  ball(...elbow,up*1.03,up*1.03,up*1.03,color);
  ball(...palm,low*.94,low*.94,low*.94,color);
 }
}
// Smooth segmented organic tongue, PURELY VISUAL: no hitbox is created.
// Collision belongs only to the world and the frog body, never to a tongue mesh.
function drawTongue(origin,target,t){
 if(!origin||!target)return;
 const a=origin,b=target,d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]];
 const length=Math.hypot(...d);if(!Number.isFinite(length)||length<.08)return;
 const direction=d.map(x=>x/length);
 let right=[-direction[2],0,direction[0]],sideLength=Math.hypot(...right);
 if(sideLength<.1)right=[1,0,0];else right=right.map(x=>x/sideLength);
 const perpendicular=[direction[1]*right[2]-direction[2]*right[1],direction[2]*right[0]-direction[0]*right[2],direction[0]*right[1]-direction[1]*right[0]];
 const sample=u=>{
  const wave=Math.sin(u*11-t*8)*Math.min(.065,length*.012)*(1-u)*u*3;
  return a.map((v,i)=>v+d[i]*u+perpendicular[i]*wave);
 };
 let previous=sample(0);
 for(let i=1;i<=12;i++){
  const u=i/12,point=sample(u),radius=(.067-.025*u)*(u>.93?.85:1),color=i%3===0?[.99,.55,.64]:[.94,.34+.12*u,.49+.11*u];
  rod(previous,point,radius,color);previous=point;
 }
 // Rounded sticky tongue pad, flared slightly at the target, not a floating dot.
 ball(...b,.097,.060,.072,[.98,.48,.58],.16);
 for(const sign of [-1,1]){
  const spot=b.map((v,i)=>v+right[i]*sign*.055-perpendicular[i]*.012);
  ball(...spot,.036,.024,.029,[1,.71,.75]);
 }
}
function drawPhoneProp(head){
 const cam=window.FrogyCameraAdapter;
 if(!session||!head||!cam||cam.mode!=='handheld'||window.FrogyCameraCapture?.active)return;
 const pose=cam.phonePose;if(!pose?.eye)return;
 const v=pose.eye,x=v[0],y=v[1],z=v[2];
 const face=FrogyViewSafety.phoneFront(v,pose.target||[head.x,head.y,head.z]);
 if(!face)return;
 const yaw=face.yaw,screenPos=face.screen;
 // Keep the phone entirely off other menu pages so it cannot cover buttons.
 if(vrMenuOpen&&vrPage!=='camera')return;
 block(x,y,z,.245,.155,.021,[.065,.092,.13],yaw);
 // Front glass (local +Z) faces the player even when they turn around.
 block(x+Math.sin(yaw)*.025,y,z+Math.cos(yaw)*.025,.228,.133,.008,[.08,.23,.29],yaw);
 const screen=cam.previewTexture;
 if(!screen){ball(x,y+.095,z,.011,.011,.011,[.16,.95,.7]);return;}
 gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
 gl.useProgram(tp.p);gl.uniformMatrix4fv(tp.pM,false,P);gl.uniformMatrix4fv(tp.v,false,V);
 gl.uniformMatrix4fv(tp.m,false,mat(screenPos[0],screenPos[1],screenPos[2],.218,.123,1,yaw));
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,screen);gl.uniform1i(tp.tex,0);
 gl.bindBuffer(gl.ARRAY_BUFFER,quadV);gl.enableVertexAttribArray(tp.a);gl.vertexAttribPointer(tp.a,3,gl.FLOAT,false,0,0);
 gl.bindBuffer(gl.ARRAY_BUFFER,quadUV);gl.enableVertexAttribArray(tp.uv);gl.vertexAttribPointer(tp.uv,2,gl.FLOAT,false,0,0);
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,quadI);gl.disable(gl.CULL_FACE);gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_SHORT,0);gl.disable(gl.BLEND);
}
// Remote snapshot interpolation: visuals only. Server hit/role logic still uses authoritative positions.
function smoothedRemoteFrog(p,now){
 if(!p||p.id===clientId)return p;
 const prev=remoteSmooth.get(p.id);const stamp=performance.now();
 if(!prev){remoteSmooth.set(p.id,{x:p.x,y:p.y,z:p.z,yaw:p.yaw||0,at:stamp,l:p.l?.slice()||null,rr:p.rr?.slice()||null,mouth:p.mouth||0});return p;}
 const distance=Math.hypot(p.x-prev.x,p.z-prev.z);
 // Teleports across spawn/rounds should not smear across the whole map.
 if(distance>7){remoteSmooth.set(p.id,{x:p.x,y:p.y,z:p.z,yaw:p.yaw||0,at:stamp,l:p.l?.slice()||null,rr:p.rr?.slice()||null,mouth:p.mouth||0});return p;}
 const dt=Math.min(.08,Math.max(.001,(stamp-prev.at)/1000));
 const a=1-Math.exp(-dt*15);prev.x+=(p.x-prev.x)*a;prev.y+=(p.y-prev.y)*a;prev.z+=(p.z-prev.z)*a;
 let angle=(p.yaw||0)-prev.yaw;angle=Math.atan2(Math.sin(angle),Math.cos(angle));prev.yaw+=angle*a;prev.at=stamp;
 // Smooth tracked remote hands independently without delaying local controller physics.
 const smoothHand=(which)=>{const target=p[which];if(!Array.isArray(target))return null;
   if(!Array.isArray(prev[which])||Math.hypot(...target.map((n,i)=>n-prev[which][i]))>2.5){prev[which]=target.slice();return target;}
   prev[which]=prev[which].map((v,i)=>v+(target[i]-v)*(1-Math.exp(-dt*22)));return prev[which].slice();};
 prev.mouth+=(clamp(p.mouth||0,0,1)-prev.mouth)*(1-Math.exp(-dt*18));
 return {...p,x:prev.x,y:prev.y,z:prev.z,yaw:prev.yaw,l:smoothHand('l'),rr:smoothHand('rr'),mouth:prev.mouth};
}
function drawScene(t,head=null){gl.disable(gl.BLEND);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);if(isHub()){lobbyEnvironment(t);lobbyProps(t);drawFrogyParkour(t);drawMirrorPreview(t);}else{terrain(mapIndex);weather(t);pickupsDraw(t);}
 if(all.length){for(const p of all){
   if(session&&p.id===clientId)continue;
   if(head&&!window.FrogyCameraCapture?.active&&FrogyViewSafety.hideAvatarInsideHeadset(head,p))continue;
   if(isHub()&&p.spectating&&phase==='playing')continue;
   const displayP=smoothedRemoteFrog(p,t);try{frog(displayP,t);}catch(e){console.warn('Frogy remote avatar draw failed:',p.id,e);ball(p.x,p.y+1.3,p.z,.55,.7,.5,frogColor(p.color));}
   // Colored overhead locator is only shown in the social lobby, not during hide-and-seek.
   if(head&&phase!=='playing'&&p.alive!==false)drawNameTag(p,head,t);
   if(head&&phase==='playing'&&p.monster)drawMonsterHealthBar(p,head);
  }}
 else if(!session){const demo=[{id:'1',x:-2.4,y:0,z:-2,color:'mint',weapon:'blaster',monster:false,alive:true,yaw:.23},{id:'2',x:1.5,y:0,z:-4,color:'pink',weapon:'knife',monster:false,alive:true,yaw:-.5},{id:'3',x:5,y:0,z:-6,color:'lilac',monster:true,weapon:'none',alive:true,yaw:-.6}];for(const p of demo)frog(p,t);}
 // Include the wearer in third-person camera footage, but NEVER in the normal
 // first-person headset rendering (which would block the user's view).
 if(session&&me&&window.FrogyCameraCapture?.thirdPerson&&me.alive!==false){
  frog(localTrackedAvatar(head||window.FrogyCameraCapture?.head),t);
 }
 if(session&&!window.FrogyCameraCapture?.thirdPerson){drawLocalBodyFirstPerson(t,head);const col=me?.monster?[.24,.30,.27]:frogColor(me?.color);for(const side of ['left','right']){const q=vrInput[side];if(!q||((me?.lostArms||0)&(side==='left'?1:2)))continue; // No visible paw for a detached arm.
 // One and ONLY one visible, articulated paw per tracked controller. Contact proxies are
 // physics-only: never render contact discs that resemble second hands.
 if(!(me?.monster?frogyMonsterAvatar?.ready&&frogyMonsterAvatar.drawPaw(q.visualHand||q.hand,side,q.basis,P,V,[.54,.94,.63],q.pose):frogyClaudeAvatar?.ready&&frogyClaudeAvatar.drawPaw(q.visualHand||q.hand,side,q.basis,P,V,frogColor(me.color),q.pose)))
   localPaw(q.visualHand||q.hand,col,q.basis||q.yaw||0,q.pose||[0,0,0],side);
 if(clingActive&&q.wall&&q.triggerHeld){const f=clamp(clingState.seconds/(clingState.hands===2?7.6:4.5),0,1),h=q.visualHand||q.hand;lines([h[0]-.20,h[1]+.24,h[2],h[0]-.20+.4*f,h[1]+.24,h[2]],f>.22?[.31,1,.68,.95]:[1,.42,.25,.95]);}
 if(!me?.monster&&me?.weapon!=='none'&&me.heldHand===side)weaponModel(q.visualHand||q.hand,me.weapon,me.weapon==='sword'?.86:.64,lookYaw,q.ray?.d||null);const e=q.ray;if(isHub()&&!vrMenuOpen)lines([...e.o,...e.o.map((v,i)=>v+e.d[i]*1.35)],[.58,.95,.90,.13]);}}
 if(isHub()&&session&&typeof drawWorldVoteBoard==='function')drawWorldVoteBoard(t);
 if(isHub()&&session&&typeof drawPhysicalTutorial==='function')drawPhysicalTutorial(t);
 if(!isHub())drawParticles();
 if(session)for(const side of ['left','right'])if(tongues[side].active){
  const origin=currentMouth?.o||[head?.x||vrPos.x,head?.y-.22||vrPos.y+1.4,head?.z||vrPos.z];
  drawTongue(origin,tongues[side].point,t);
 }
 for(const p of all)if(p.id!==clientId&&p.tongue&&p.tongue.length===3&&p.alive!==false){
  const origin=transform(p,0,1.25,-.69,p.monster?1.83:.94);
  drawTongue(origin,p.tongue,t);
 }
 if(session&&head&&!window.FrogyCameraCapture?.active){if(!vrMenuOpen)drawPhoneProp(head);if(vrMenuOpen){drawVRMenu(t,head);drawVRLaser();}else if(phase==='playing'){updateBillboard(t);drawBillboard(head);}drawRoundNotice(head);} }
// Head-up display for Quest: a small, head-following information panel.
const board=document.createElement('canvas');board.width=1024;board.height=256;const bc=board.getContext('2d');const boardTexture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,boardTexture);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
const quadV=gl.createBuffer(),quadUV=gl.createBuffer(),quadI=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,quadV);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0]),gl.STATIC_DRAW);gl.bindBuffer(gl.ARRAY_BUFFER,quadUV);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,1,1,1,1,0,0,0]),gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,quadI);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array([0,1,2,0,2,3]),gl.STATIC_DRAW);

// V20.4: live wall-camera mirror at the dressing station, rather than a 2D dancing frog.
// A low-resolution second viewpoint is rendered only while near the mirror,
// and throttled independently of the headset eyes. The scene is never recursively reflected.
const MIRROR_W=320,MIRROR_H=448;
let mirrorPaintAt=0,mirrorCaptureActive=false,mirrorFBO=null,mirrorDepth=null,mirrorTexture=null,mirrorQuadUV=null,lastMirrorHead=null;
function initMirror(){
 if(mirrorFBO)return true;
 const oldTexture=gl.getParameter(gl.TEXTURE_BINDING_2D),oldFBO=gl.getParameter(gl.FRAMEBUFFER_BINDING),oldRender=gl.getParameter(gl.RENDERBUFFER_BINDING);
 const tex=gl.createTexture(),fb=gl.createFramebuffer(),rb=gl.createRenderbuffer();
 try{
  gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,MIRROR_W,MIRROR_H,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
  gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,MIRROR_W,MIRROR_H);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rb);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Mirror framebuffer incomplete');
  mirrorQuadUV=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,mirrorQuadUV);
  // Render-target textures are bottom-up; uploaded 2D canvases use the other UV direction.
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,1,1,0,1]),gl.STATIC_DRAW);
  mirrorTexture=tex;mirrorDepth=rb;mirrorFBO=fb;return true;
 }catch(error){console.warn('Mirror unavailable:',error);gl.deleteTexture(tex);gl.deleteRenderbuffer(rb);gl.deleteFramebuffer(fb);return false;}
 finally{gl.bindTexture(gl.TEXTURE_2D,oldTexture);gl.bindFramebuffer(gl.FRAMEBUFFER,oldFBO);gl.bindRenderbuffer(gl.RENDERBUFFER,oldRender);}
}
function drawMirrorPreview(t){
 if(!session||mirrorCaptureActive)return;
 const x=11,y=1.69,z=-8.28,head=lastMirrorHead;
 if(head&&Math.hypot(head.x-x,head.z-z)<11&&t-mirrorPaintAt>.12&&initMirror()){
  mirrorPaintAt=t;const oldP=P,oldV=V,oldCapture=window.FrogyCameraCapture;
  const fbo=gl.getParameter(gl.FRAMEBUFFER_BINDING),vp=gl.getParameter(gl.VIEWPORT),scissor=gl.getParameter(gl.SCISSOR_BOX);
  const scissorOn=gl.isEnabled(gl.SCISSOR_TEST),depthMask=gl.getParameter(gl.DEPTH_WRITEMASK);
  mirrorCaptureActive=true;
  try{
   gl.bindFramebuffer(gl.FRAMEBUFFER,mirrorFBO);gl.viewport(0,0,MIRROR_W,MIRROR_H);gl.disable(gl.SCISSOR_TEST);
   gl.depthMask(true);gl.clearDepth(1);gl.clearColor(.04,.09,.075,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   // Camera sits just in front of the dressing wall and looks towards the actual wearer.
   // This is a live wall-mounted view, including Claude's current frog and tracked arms.
   const eye=[x,1.73,z+.32],target=[head.x,Math.max(1.1,head.y-.16),Math.max(z+1.5,head.z)];
   P=perspective(69*Math.PI/180,MIRROR_W/MIRROR_H,.08,60);V=lookAt(eye,target);
   window.FrogyCameraCapture={active:true,thirdPerson:true,head};
   drawScene(t,null); // Guard above prevents a reflection recursion.
  }catch(error){if(t-mirrorPaintAt<.14)console.warn('Live mirror capture failed:',error);}
  finally{
   mirrorCaptureActive=false;window.FrogyCameraCapture=oldCapture;P=oldP;V=oldV;
   gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.viewport(...vp);gl.scissor(...scissor);
   if(scissorOn)gl.enable(gl.SCISSOR_TEST);else gl.disable(gl.SCISSOR_TEST);gl.depthMask(depthMask);
  }
 }
 if(!mirrorTexture)return;
 gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
 gl.useProgram(tp.p);gl.uniformMatrix4fv(tp.pM,false,P);gl.uniformMatrix4fv(tp.v,false,V);
 gl.uniformMatrix4fv(tp.m,false,mat(x,y,z,2.24,2.35,1,0));
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,mirrorTexture);gl.uniform1i(tp.tex,0);
 gl.bindBuffer(gl.ARRAY_BUFFER,quadV);gl.enableVertexAttribArray(tp.a);gl.vertexAttribPointer(tp.a,3,gl.FLOAT,false,0,0);
 gl.bindBuffer(gl.ARRAY_BUFFER,mirrorQuadUV);gl.enableVertexAttribArray(tp.uv);gl.vertexAttribPointer(tp.uv,2,gl.FLOAT,false,0,0);
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,quadI);gl.disable(gl.CULL_FACE);
 gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_SHORT,0);gl.disable(gl.BLEND);
}

function updateBillboard(t){if(t-lastBoard<.2)return;lastBoard=t;bc.clearRect(0,0,1024,256);bc.fillStyle='#142b39ed';bc.beginPath();bc.roundRect(8,8,1008,240,34);bc.fill();bc.lineWidth=7;bc.strokeStyle='#c8ffa9';bc.stroke();bc.font='bold 40px sans-serif';bc.fillStyle='#d2ffab';bc.fillText('FROGY  ·  '+room,36,60);bc.font='bold 37px sans-serif';bc.fillStyle='white';bc.fillText(aftermathActive?'AFTERMATH · WATCH THE SCENE':me?.monster?'MONSTER!':'SURVIVOR',36,130);bc.font='31px sans-serif';bc.fillText((me?.weapon||'NONE').toUpperCase(),36,192);bc.font='bold 75px sans-serif';bc.textAlign='right';bc.fillStyle=remaining<15?'#ff9ba9':'#faffb7';bc.fillText(String(Math.floor(remaining/60)).padStart(2,'0')+':'+String(remaining%60).padStart(2,'0'),961,157);bc.textAlign='left';gl.bindTexture(gl.TEXTURE_2D,boardTexture);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,board);}
function drawBillboard(head){if(!me)return;const f=head.forward||[0,0,-1],right=[-f[2],0,f[0]],x=head.x+f[0]*1.5-right[0]*.35,y=head.y+.7,z=head.z+f[2]*1.5-right[2]*.35,yaw=Math.atan2(-f[0],-f[2]);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.useProgram(tp.p);gl.uniformMatrix4fv(tp.pM,false,P);gl.uniformMatrix4fv(tp.v,false,V);gl.uniformMatrix4fv(tp.m,false,mat(x,y,z,1.32,.34,1,yaw));gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,boardTexture);gl.uniform1i(tp.tex,0);gl.bindBuffer(gl.ARRAY_BUFFER,quadV);gl.enableVertexAttribArray(tp.a);gl.vertexAttribPointer(tp.a,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,quadUV);gl.enableVertexAttribArray(tp.uv);gl.vertexAttribPointer(tp.uv,2,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,quadI);gl.disable(gl.CULL_FACE);gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_SHORT,0);gl.disable(gl.BLEND);}
// Headset-visible role / winners bubble. Unlike an HTML toast this is rendered
// inside both Quest eyes and does not require opening the X-button menu.
const noticeCanvas=document.createElement('canvas');noticeCanvas.width=1024;noticeCanvas.height=384;
const noticeContext=noticeCanvas.getContext('2d');
const noticeTexture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,noticeTexture);
for(const [key,val] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,key,val);
function showRoundNotice(kind,title,sub,duration=6000){
 roundNotice={kind,title,sub,until:performance.now()+duration};noticePaintAt=0;
}
function paintRoundNotice(){
 const n=roundNotice;if(!n)return;noticePaintAt=performance.now();
 const c=noticeContext;c.clearRect(0,0,1024,384);
 const monster=n.kind==='monster',winner=n.kind==='winner';
 c.fillStyle=monster?'rgba(63,9,22,.94)':winner?'rgba(40,26,10,.94)':'rgba(6,49,48,.94)';
 c.beginPath();c.roundRect(14,24,996,326,85);c.fill();
 c.lineWidth=12;c.strokeStyle=monster?'#ff6079':winner?'#ffe597':'#a4f7c5';c.stroke();
 c.textAlign='center';c.fillStyle='#fffdf3';
 c.font='bold 63px system-ui, sans-serif';c.fillText(n.title,512,155,945);
 c.font='32px system-ui, sans-serif';
 let lines=[];let current='';for(const word of String(n.sub).split(/\s+/)){const next=(current?current+' ':'')+word;if(c.measureText(next).width>905&&current){lines.push(current);current=word;}else current=next;}
 if(current)lines.push(current);for(let i=0;i<Math.min(2,lines.length);i++)c.fillText(lines[i],512,225+i*44,940);
 gl.bindTexture(gl.TEXTURE_2D,noticeTexture);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,noticeCanvas);
}
function drawRoundNotice(head){
 if(!roundNotice)return;
 if(performance.now()>roundNotice.until){roundNotice=null;return;}
 if(!noticePaintAt||performance.now()-noticePaintAt>2000)paintRoundNotice();
 const f=head.forward||[0,0,-1],distance=1.8;
 const yaw=Math.atan2(-f[0],-f[2]);
 // Center bubble is just below straight-ahead gaze; does not obscure hands.
 const x=head.x+f[0]*distance,y=head.y-.16,z=head.z+f[2]*distance;
 gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
 gl.useProgram(tp.p);gl.uniformMatrix4fv(tp.pM,false,P);gl.uniformMatrix4fv(tp.v,false,V);
 gl.uniformMatrix4fv(tp.m,false,mat(x,y,z,1.54,.57,1,yaw));
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,noticeTexture);gl.uniform1i(tp.tex,0);
 gl.bindBuffer(gl.ARRAY_BUFFER,quadV);gl.enableVertexAttribArray(tp.a);gl.vertexAttribPointer(tp.a,3,gl.FLOAT,false,0,0);
 gl.bindBuffer(gl.ARRAY_BUFFER,quadUV);gl.enableVertexAttribArray(tp.uv);gl.vertexAttribPointer(tp.uv,2,gl.FLOAT,false,0,0);
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,quadI);gl.disable(gl.CULL_FACE);
 gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_SHORT,0);gl.disable(gl.BLEND);
}
// ——— CONTROLS & GAME LOOP ———
function myForward(){return [-Math.sin(lookYaw)*Math.cos(lookPitch),Math.sin(lookPitch),-Math.cos(lookYaw)*Math.cos(lookPitch)];}
function attack(kind=null,direction=null,origin=null){if(!session||phase!=='playing'||!me?.alive||me.spectating||me.stunUntil>Date.now()||session&&vrMenuOpen)return;let k=kind||((me.monster)?'punch':me.weapon);if(k==='none')return;if(localPractice){practiceAttack(k,direction||myForward());return;}send({type:'attack',kind:k,dir:direction||myForward(),origin});}
// One mouth, one recharge timer. Either B/Y uses the SAME cooldown.
function releaseTongue(now,reason='released',wasActive=false){
 const active=wasActive||tongues.left.active||tongues.right.active;
 if(active)tongueReadyAt=profile.sessionGrappleSpam?now:FrogyGrapple.sharedCooldown(now,tongueReadyAt);
 tongues={left:{active:false,readyAt:tongueReadyAt},right:{active:false,readyAt:tongueReadyAt}};
 return active;
}
function commitJump(now){
 vel=FrogyMotion.preserveJump(vel);
 vrPos.y=Math.max(.045,vrPos.y+.038);grounded=false;
 clingActive=false;clingState=FrogyCling.initial();clingLockUntil=now+440;releaseTongue(now,'jump');
 pawContacts={};prevHands={};strokeFiltered={left:null,right:null};strokeGates={left:null,right:null};pendingJumpAt=-Infinity;lastJumpAt=now;
 FrogyAudio.play('jump');toast('JUMP · KEEP YOUR SPEED',880);
}
function jump(){
 if(!session||me?.stunUntil>Date.now()||!FrogyMotion.canJump(phase,me?.alive,me?.spectating,false))return;
 const now=performance.now();if(now-lastJumpAt<230)return;
 if(clingActive||grounded||vrPos.y<.12||FrogyMotion.coyoteJump(lastGroundAt,now)){extraJumpUsed=false;commitJump(now);}
 else if(me?.activeTools?.doubleJump&&!extraJumpUsed&&phase==='playing'){extraJumpUsed=true;vel.y=FrogyMotion.settings.jumpSpeed*.85;grounded=false;lastJumpAt=now;pawContacts={};prevHands={};strokeFiltered={left:null,right:null};FrogyAudio.play('jump');toast('DOUBLE HOP!',900);}
 else pendingJumpAt=now;
}

function desktopKeys(dt){
 if(phase!=='playing'||!me||session)return;
 const fw=[Math.sin(lookYaw),-Math.cos(lookYaw)],side=[Math.cos(lookYaw),Math.sin(lookYaw)];
 const ox=(keys.KeyD?1:0)-(keys.KeyA?1:0),oz=(keys.KeyW?1:0)-(keys.KeyS?1:0),l=Math.hypot(ox,oz);
 if(l){const speed=(keys.ShiftLeft||keys.ShiftRight)?6.7:4.6,tx=(side[0]*ox+fw[0]*oz)/l*speed,tz=(side[1]*ox+fw[1]*oz)/l*speed;
  const accel=grounded?20:8;vel.x+=(tx-vel.x)*Math.min(1,accel*dt);vel.z+=(tz-vel.z)*Math.min(1,accel*dt);
 }
}
function physics(dt){
 // Physics continues while the VR menu is open: never suspend gravity or momentum.
 if(!session||!FrogyMotion.canMove(phase,me?.alive,me?.spectating,false))return;
 const now=performance.now(),wasY=vrPos.y,oldRigX=vrPos.x,oldRigZ=vrPos.z,isMega=phase==='playing'&&!!me?.monster;
 if(me?.stunUntil>Date.now()){vel.x=0;vel.z=0;}
 if(clingActive){vel.y=0;
  // A stationary wall cling must not save up horizontal speed and fling on release.
  const gripBrake=Math.exp(-15*Math.max(0,dt));vel.x*=gripBrake;vel.z*=gripBrake;
  if(Math.hypot(vel.x,vel.z)<.16){vel.x=0;vel.z=0;}
  vrPos.y=clamp(vrPos.y+clingClimb,0,isMega?8:5.5);grounded=false;}
 else{
  vel=FrogyMotion.brakePlantedHold(vel,pawContacts,dt,grounded);
  const advanced=FrogyMotion.integrate(vrPos,vel,grounded,dt,FrogyMotion.speedCap(phase,me)*(me?.monster?1.78:1)*(me?.sessionSpeed?2:1),
   isMega?FrogyMotion.settings.monsterGravity:FrogyMotion.settings.gravity);
  vrPos=advanced.pos;vel=advanced.vel;grounded=advanced.grounded;
 }
 // GorillaLocomotion-style HEAD/BODY collision: sweep only deliberate VIRTUAL
 // motion. Never push the entire world in response to real-life headset leaning.
 const mode=isHub()?'hub':'arena';
 const world=mode==='hub'?null:{SIZE:WorldData.SIZE,cover:obstacles(mapIndex)};
 const virtualMotion={x:(vrPos.x-oldRigX)/Math.max(.001,dt),z:(vrPos.z-oldRigZ)/Math.max(.001,dt)};
 const sweep=FrogyCollision.sweepTrackedBody({x:oldRigX,z:oldRigZ},headPlanar,
  virtualMotion,dt,.23,mode,world,vrPos.y,previousHeadPlanar);
 vrPos.x=sweep.x;vrPos.z=sweep.z;
 if(sweep.blockedX)vel.x=0;
 if(sweep.blockedZ)vel.z=0;
 previousHeadPlanar={...headPlanar};
 const maxY=isMega?8:(rocketBoostUntil>now?13:5.5);
 if(vrPos.y>maxY){vrPos.y=maxY;vel.y=Math.min(vel.y,0);}
 if(isHub()){
  const landing=FrogyCollision.sweptLanding(vrPos.x,vrPos.z,wasY,vrPos.y,vel.y<=0);
  if(landing!==null){vrPos.y=landing;vel.y=0;grounded=true;extraJumpUsed=false;}
  vrPos.x=clamp(vrPos.x,-FrogyCollision.hubBounds+.14,FrogyCollision.hubBounds-.14);
  vrPos.z=clamp(vrPos.z,-FrogyCollision.hubBounds+.14,FrogyCollision.hubBounds-.14);
 }else{
  // Keep the same unobstructed torso policy as v16.10. Map props are valid
  // hand contacts; they are not new invisible body colliders.
  const edge=WorldData.SIZE-.3,dist=Math.hypot(vrPos.x,vrPos.z);
  if(dist>edge){vrPos.x*=edge/dist;vrPos.z*=edge/dist;}
 }
 if(grounded){lastGroundAt=now;extraJumpUsed=false;}
 if(grounded&&FrogyMotion.jumpBuffered(pendingJumpAt,now)&&now-lastJumpAt>230)commitJump(now);
 else if(now-pendingJumpAt>150)pendingJumpAt=-Infinity;
}
function wallHandContact(q){return FrogyCollision.surfaceAt(q,isHub()?'hub':'arena',isHub()?null:{SIZE:WorldData.SIZE,cover:obstacles(mapIndex)})?.type==='wall';}
function pawSurface(raw,world,previousRaw=null,headRaw=null,side=null){
 // Contact detection uses an actual surface and a calibrated *forearm length*.
 // It does not move/render another hand or invent midair contact geometry.
 const mode=isHub()?'hub':'arena';
 const actual=FrogyCollision.reachablePaw(raw,vrPos);
 return FrogyMotion.contactSurface(raw,vrPos,grounded,locomotionStandingHeight,
  FrogySettings.state.reachScale,FrogyCollision,mode,
  isHub()?null:{SIZE:WorldData.SIZE,cover:obstacles(mapIndex)},previousRaw,headRaw,side?pawContacts[side]:null);
}
function tongueMouth(viewerPose){
 const m=viewerPose?.transform?.matrix;if(!m)return null;
 const h=FrogyControls.rotate(m[12],m[14],turnYaw),r=FrogyControls.rotate(-m[8],-m[10],turnYaw);
 const d=norm([r[0],-m[9],r[1]]);
 const o=[vrPos.x+h[0]+d[0]*.23,vrPos.y+referenceShift+m[13]-.22+d[1]*.23,vrPos.z+h[1]+d[2]*.23];
 return {o,d};
}
function toggleQuestMenu(){
 const now=performance.now();if(now-lastMenuToggleAt<240)return false;
 lastMenuToggleAt=now;vrMenuOpen=!vrMenuOpen;vrPanel=null;
 // Drop hand anchors when switching menus: no saved contact impulses on close.
 pawContacts={};
 if(vrMenuOpen)releaseTongue(now,'menu');
 if(vrMenuOpen){vrPage='pond';}
 vrLast=-1;FrogyAudio.play('ui');return true;
}
function handleQuestTrigger(side,ray){
 if(!ray)return;const now=performance.now();
 if(now-(lastTriggerBySide[side]||0)<160)return;
 lastTriggerBySide[side]=now;
 if(phase!=='playing'||vrMenuOpen){if(vrMenuOpen)clickVRMenu(ray.o,ray.d);else if(isHub()){if(typeof clickPhysicalTutorial==='function'&&clickPhysicalTutorial(ray.o,ray.d))return;if(typeof clickWorldVote==='function')clickWorldVote(ray.o,ray.d);}return;}
 attack(null,ray.d,ray.o);
}

function updateVRInputs(frame,dt,viewerPose){
 // Shift the entire headset/controller reference together, ONCE, so a lowered
 // physical waist-level hand is at the visible frog floor. No paw teleporting.
 if(viewerPose&&!floorHeightCalibrated){
  // A local-floor reference is ALREADY floor aligned. The old 52% head-height
  // subtraction lowered the player into the ground by ~0.9m. Never do that.
  if(!usingLocalFloor){const h=viewerPose.transform.matrix[13];referenceShift=h<.85?1.65-h:0;}
  floorHeightCalibrated=true;
 }
 const fresh={left:null,right:null},pushes=[],now=performance.now();
 currentMouth=tongueMouth(viewerPose);
 // Rocket Hop is a paid, time-limited boost: A can be tapped repeatedly midair.
 if(phase==='playing'&&!me?.monster&&rocketBoostHeld&&now<rocketBoostUntil&&!vrMenuOpen){
  vel.y=Math.min(5.0,Math.max(vel.y,-1.5)+17*Math.min(dt,.06));grounded=false;
  rocketFlashAt=now;
 }
 if(now>=rocketBoostUntil)rocketBoostHeld=false;
 let wallClimbDelta=0,headRaw=null;
 if(viewerPose){const h=viewerPose.transform.matrix,p=FrogyControls.rotate(h[12],h[14],turnYaw);
  headRaw=[p[0],h[13]+referenceShift,p[1]];
  if(grounded)locomotionStandingHeight=Math.max(locomotionStandingHeight,Math.min(2.05,headRaw[1]));}
 if(viewerPose){const vm=viewerPose.transform.matrix;headHeight=clamp(vm[13]+referenceShift,.68,2.2);const gaze=FrogyControls.rotate(-vm[8],-vm[10],turnYaw);lookYaw=Math.atan2(-gaze[0],-gaze[1]);const h=FrogyControls.rotate(vm[12],vm[14],turnYaw);headPlanar={x:h[0],z:h[1]};trackedBodyPose(viewerPose,dt);}
 // Never let a secondary XR source create an extra pawn or steal the
 // opposite side. Physical controller inputs take precedence over hand sources.
 const activeSources=FrogyControls.selectControllerSources(session.inputSources);
 for(const side of ['left','right']){
  const src=activeSources[side];if(!src)continue;
  const gp=src.gamepad;
  // IMPORTANT: X/A are processed BEFORE looking up grip/target poses. Otherwise
  // brief Quest controller tracking loss silently disables the menu and jump.
  let buttons=null;
  if(gp){
   const edge=n=>FrogyControls.pressedEdge(lastButtons[side+'_'+n],FrogyControls.button(gp,n));
   const released=n=>FrogyControls.releasedEdge(lastButtons[side+'_'+n],FrogyControls.button(gp,n));
   if(side==='left'){const down=FrogyControls.button(gp,4)||(gp.buttons.length>7&&FrogyControls.button(gp,7));const result=FrogyControls.menuLatch(menuLatchState,down,now);menuLatchState=result.state;if(result.toggle)toggleQuestMenu();}
   if(side==='right'){rocketBoostHeld=FrogyControls.button(gp,4);if(edge(4)&&!(phase==='playing'&&!me?.monster&&rocketBoostUntil>now))jump();}
   if(side==='right'){
    const v=FrogyControls.thumbX(gp),t=FrogyControls.turnAngle(v,dt,FrogySettings.state,stickLatched);
    stickLatched=t.latch;
    if(t.delta){
     // Rotate the world around the player's ACTUAL head, not the XR room
     // origin; otherwise a snap turn physically teleports the eye viewpoint.
     const hm=viewerPose?.transform?.matrix;
     const oldHead=hm?FrogyControls.rotate(hm[12],hm[14],turnYaw):[0,0];
     turnYaw+=t.delta;
     const newHead=hm?FrogyControls.rotate(hm[12],hm[14],turnYaw):[0,0];
     vrPos.x+=oldHead[0]-newHead[0];vrPos.z+=oldHead[1]-newHead[1];
     headPlanar={x:newHead[0],z:newHead[1]};previousHeadPlanar={...headPlanar};
     pawContacts={};prevHands={};strokeFiltered={left:null,right:null};strokeGates={left:null,right:null};lookYaw+=t.delta;vrLast=-1;
    }
   }
   // Snapshot all buttons once, *after* detecting rising and falling edges.
   const gripDown=edge(1),gripUp=released(1),triggerDown=edge(0),grappleDown=edge(5),roarDown=side==='right'&&edge(3);
   for(let n=0;n<gp.buttons.length;n++)lastButtons[side+'_'+n]=!!gp.buttons[n]?.pressed;
   buttons={gripDown,gripUp,triggerDown,grappleDown,triggerHeld:FrogyControls.button(gp,0),roarDown,grip:gp.buttons?.[1]?.value??(gp.buttons?.[1]?.pressed?1:0),trigger:gp.buttons?.[0]?.value??(gp.buttons?.[0]?.pressed?1:0),thumbA:gp.buttons?.[4]?.value??(gp.buttons?.[4]?.pressed?1:0),thumbB:gp.buttons?.[5]?.value??(gp.buttons?.[5]?.pressed?1:0)};
  }
  if(phase==='playing'&&me?.alive&&((me.lostArms||0)&(side==='left'?1:2))){
   delete pawContacts[side];delete prevHands[side];strokeFiltered[side]=null;fresh[side]=null;continue;
  }
  const gripPose=src.gripSpace?frame.getPose(src.gripSpace,refSpace):null;
  const rayPose=src.targetRaySpace?frame.getPose(src.targetRaySpace,refSpace):null;
  const pose=gripPose||rayPose,rp=rayPose||gripPose;
  if(!pose){
   missingControllerSince[side] ||= now;
   if(lastKnownHands[side]&&now-lastKnownHands[side].at<150)fresh[side]={...lastKnownHands[side].input,trackingLost:true};
   delete pawContacts[side];delete prevHands[side];strokeFiltered[side]=null;continue;
  }
  missingControllerSince[side]=0;
  const m=pose.transform.matrix,rm=rp.transform.matrix,rot=FrogyControls.rotate(m[12],m[14],turnYaw);
  const raw=[rot[0],m[13]+referenceShift,rot[1]];
  // Visible hand follows the controller exactly; only the collision probe extends
  // down toward the virtual floor. Previous builds drew hands a meter too low.
  let hand=FrogyCollision.reachablePaw(raw,vrPos);
  const mapCollision=isHub()?null:{SIZE:WorldData.SIZE,cover:obstacles(mapIndex)};
  // Controller-hand visuals stay physically tracked; no fake collision offset.
  const tetherMoving=tongues.left.active||tongues.right.active;
  const surface=tetherMoving?null:pawSurface(raw,hand,prevHands[side],headRaw,side);
  const wallTouch=surface?.type==='wall'&&!surface.swept; // a crossed wall is not an anchored climb contact
  if(wallTouch)lastWallAt[side]=now;
  const clingWall=FrogyCling.wallEligible(wallTouch,lastWallAt[side],buttons?.triggerHeld||false,now);
  // Rewritten locomotion: *only* a planted palm may create velocity.
  // The view-facing hand remains at its real tracked pose (no fake contact mesh).
  const boost=FrogyMotion.locomotionMultiplier(phase,me)*(me?.monster?1.78:1)*(me?.sessionSpeed?2:1);
  const step=FrogyMotion.stepHand(pawContacts[side],raw,headRaw,surface,dt,FrogySettings.state.armPower*boost,now);
  pawContacts[side]=step.contact;
  if(step.push&&!tetherMoving&&!(me?.stunUntil>Date.now())&&FrogyMotion.canMove(phase,me?.alive,me?.spectating,false))pushes.push(step.push);
  // Render actual tracked hand only. Contact data exists solely for physics.
  const rayPos=FrogyControls.rotate(rm[12],rm[14],turnYaw),rayDir=FrogyControls.rotate(-rm[8],-rm[10],turnYaw),d=norm([rayDir[0],-rm[9],rayDir[1]]);
  const ray={o:[rayPos[0]+vrPos.x,rm[13]+referenceShift+vrPos.y,rayPos[1]+vrPos.z],d};
  // The invisible reach probe previously touched ground while the MODEL
  // floated above it. Visual placement uses a separate, cosmetic position.
  const visualHand=[...hand];
  const handBasis=FrogyPawPose.basisFromGrip(m,turnYaw),handPose=handPoseFromButtons(buttons); // GLB paw tracks grip rotation; aim ray remains independent for menu / weapons.
  const floorY=step.contact?.type==='floor'&&Number.isFinite(surface?.point?.[1])?surface.point[1]:null;
  // Ground VISUAL geometry based on rotated fingertip bounds, not a guessed
  // fixed 13.5cm offset. This does not affect the tracked grip or locomotion.
  // v20.1: no visual snap to floor. The collision proxy may reach the ground
  // at waist height, but the visible tracked paw always stays at controller height.
  // floorY remains physics-only and is never assigned to visualHand.
  fresh[side]={hand,visualHand,floorY,raw,ray,src,basis:handBasis,yaw:Math.atan2(-d[0],-d[2]),touch:step.contact?.type||false,wall:clingWall,triggerHeld:buttons?.triggerHeld||false,pose:handPose};
  if(clingWall&&buttons?.triggerHeld&&!vrMenuOpen&&now>=clingLockUntil&&prevHands[side])wallClimbDelta+=FrogyCling.climbStroke(prevHands[side],raw,dt);
  if(buttons){
   const usingPhone=side==='left'&&window.FrogyCameraAdapter?.mode==='handheld';
   if(usingPhone&&buttons.gripDown)window.FrogyCameraAdapter.grabPhone();
   if(usingPhone&&buttons.gripUp)window.FrogyCameraAdapter.dropPhone();
   if(buttons.grappleDown&&!vrMenuOpen&&now-lastTongueButtonAt>140){
    lastTongueButtonAt=now;
    if(phase==='playing'&&me?.monster){if(now-lastElectricAt>250){send({type:'monsterZap',origin:ray.o,dir:d});lastElectricAt=now;}}
    else if(currentMouth){
     // B and Y are the SAME mouth tongue: one active rope, one 7s
     // cooldown shared by both controllers after it releases.
     if(tongues.left.active||tongues.right.active){releaseTongue(now,'manual');}
     else if(FrogyGrapple.canFireShared(tongues,profile.sessionGrappleSpam?now:tongueReadyAt,now)){
      const shot=FrogyGrapple.activate({active:false,readyAt:profile.sessionGrappleSpam?0:tongueReadyAt},now,currentMouth.o,currentMouth.d,isHub()?'hub':'arena',isHub()?null:{SIZE:WorldData.SIZE,cover:obstacles(mapIndex)});
      tongues[side]=shot;
      if(shot.active){pawContacts={};FrogyAudio.play('grab');}
      else tongueReadyAt=profile.sessionGrappleSpam?now:Math.max(tongueReadyAt,shot.readyAt||0);
     }else toast('TONGUE RECHARGING · '+Math.ceil((tongueReadyAt-now)/1000)+'s',650);
    }
   }
   // Hold trigger to fire repeated, individually validated blaster shots.
   // The server still enforces the 255ms fire rate and collision ray trace.
   if(buttons.triggerHeld&&!buttons.triggerDown&&!vrMenuOpen&&!clingWall&&
      phase==='playing'&&me?.alive&&!me?.monster&&me?.weapon==='blaster'&&
      me.heldHand===side&&now-lastAutoBlasterAt>285){
    lastAutoBlasterAt=now;attack('blaster',ray.d,ray.o);
   }
   if(buttons.triggerDown&&(vrMenuOpen||!clingWall)){
    if(me?.weapon==='blaster')lastAutoBlasterAt=now;
    const nearbyWeapon=phase==='playing'&&!vrMenuOpen&&!me?.monster&&me?.weapon==='none'&&pickups.some(w=>w.available&&Math.hypot(w.x-hand[0],.58-hand[1],w.z-hand[2])<1.2); // Includes medkits, so trigger gives a clear full-health message.
    if(nearbyWeapon)send({type:'grab',hand:side,handPosition:hand});
    else handleQuestTrigger(side,ray);
   }
   if(phase==='playing'&&me?.alive&&!me.spectating&&!vrMenuOpen){
    if(buttons.gripDown&&!usingPhone){
     const heldOnHand=me.heldPart&&me.heldPartHand===side;
     const closePart=worldParts.some(q=>!q.heldBy&&Math.hypot(q.x-hand[0],q.y-hand[1],q.z-hand[2])<1.35);
     if(me.monster&&!closePart&&!heldOnHand)attack(side==='left'?'rip':'chomp',d);
     else send({type:'grab',hand:side,handPosition:hand});
    }
    if(buttons.gripUp&&!usingPhone){
     const prev=prevHands[side]||raw,throwV=raw.map((v,i)=>clamp((v-prev[i])/Math.max(.008,dt)*.92,-10.5,10.5));
     send({type:'dropPart',hand:side,velocity:throwV});
     if(!me.monster)send({type:'drop',hand:side,velocity:throwV});
    }
    if(buttons.roarDown&&me.monster)attack('roar',d);
   }
  }
  // Vertical hand tracker noise must never kick the player's body upward.
  prevHands[side]=raw;
  lastKnownHands[side]={at:now,input:fresh[side]};
 }
 // Wall clinging is a separate, timed ability: release trigger to fall.
 const wasClinging=clingActive;
 clingState=FrogyCling.tick(clingState,now,{left:{wall:!!fresh.left?.wall,trigger:!!fresh.left?.triggerHeld},right:{wall:!!fresh.right?.wall,trigger:!!fresh.right?.triggerHeld}},now<clingLockUntil);
 clingActive=clingState.active;clingClimb=clingActive?clamp(wallClimbDelta,-.16,.16):0;
 if(clingActive&&!wasClinging){FrogyAudio.play('cling_attach');clingSoundAt=now;}
 if(!clingActive&&wasClinging){FrogyAudio.play('cling_release');clingClimb=0;}
 if(pushes.length){
  // A can fire while the other controller has already queued a floor stroke
  // this frame. Never apply that stale push after takeoff. A genuine wall push
  // is still permitted in midair, provided the hand itself touches the wall.
  const confirmedPushes=FrogyMotion.confirmPushes(pushes,grounded,vel.y);
  if(confirmedPushes.length){
  const result=FrogyMotion.applyPushes(vel,confirmedPushes,FrogyMotion.speedCap(phase,me)*(me?.monster?1.78:1)*(me?.sessionSpeed?2:1),grounded);
  vel=result.vel;
  if(result.hop){
   grounded=false;vrPos.y+=.035;lastPalmPushOffAt=now;
   pawContacts={}; // No residual floor contact while the frog is airborne.
   FrogyAudio.play('push');
  }else if(now-lastHandThump>320){lastHandThump=now;FrogyAudio.play('push');}
  lastPushAt=now;
  }
 }

 vrInput=fresh;
 trackingWarning=(!fresh.left||!fresh.right)?'TRACKING: '+(fresh.left?'LEFT OK':'LEFT MISSING')+' / '+(fresh.right?'RIGHT OK':'RIGHT MISSING')+' · CHECK QUEST CONTROLLERS':'PAW CONTACT '+[fresh.left?.touch,fresh.right?.touch].filter(Boolean).length+'/2 · TAP X MENU · TAP A JUMP';
}
function onXRSelect(event){if(!session)return;const src=event.inputSource;
 const rp=src.targetRaySpace?event.frame.getPose(src.targetRaySpace,refSpace):null;if(!rp)return;
 const m=rp.transform.matrix,rot=FrogyControls.rotate(m[12],m[14],turnYaw),dir=FrogyControls.rotate(-m[8],-m[10],turnYaw);
 const side=src.handedness||'right';
 // A selectstart event can precede the per-frame trigger handler. Probe the
 // current controller pose too, so grabbing a wall never accidentally fires.
 if(!vrMenuOpen){
  const hp=src.gripSpace?event.frame.getPose(src.gripSpace,refSpace):rp;
  const hm=hp?.transform?.matrix;
  if(hm){const turn=FrogyControls.rotate(hm[12],hm[14],turnYaw),raw=[turn[0],hm[13]+referenceShift,turn[1]],hand=FrogyCollision.reachablePaw(raw,vrPos,headHeight,FrogySettings.state.reachScale);
   if(pawSurface(raw,hand,pawContacts[side]?.type==='floor')?.type==='wall')return;}
  if(vrInput[side]?.wall)return;
 }
if(phase==='playing'&&!me?.monster&&me?.weapon==='none'&&vrInput[side]?.hand&&pickups.some(w=>w.available&&Math.hypot(w.x-vrInput[side].hand[0],.58-vrInput[side].hand[1],w.z-vrInput[side].hand[2])<1.2))return;
 handleQuestTrigger(side,{o:[rot[0]+vrPos.x,m[13]+referenceShift+vrPos.y,rot[1]+vrPos.z],d:norm([dir[0],-m[9],dir[1]])});
}
function netUpdate(now,viewPose=null){if(localPractice||!room||!me||(phase==='playing'&&me.spectating)||now-lastNet<.075)return;lastNet=now;
 let x=vrPos.x,z=vrPos.z,y=vrPos.y,l=null,r=null;
 if(session&&viewPose){const p=viewPose.transform.position,rot=FrogyControls.rotate(p.x,p.z,turnYaw);x+=rot[0];z+=rot[1];l=vrInput.left?.visualHand||vrInput.left?.hand||null;r=vrInput.right?.visualHand||vrInput.right?.hand||null;}
 send({type:'move',x,y,z,yaw:lookYaw,l,r,lYaw:vrInput.left?.yaw??lookYaw,rYaw:vrInput.right?.yaw??lookYaw,
  lBasis:vrInput.left?.basis||null,rBasis:vrInput.right?.basis||null,
  lFloorY:vrInput.left?.floorY??null,rFloorY:vrInput.right?.floorY??null,
  lCurl:vrInput.left?.pose||[0,0,0],rCurl:vrInput.right?.pose||[0,0,0],
  bodyYaw:bodyTrack.yaw,bodyPitch:bodyTrack.pitch,bodyLean:bodyTrack.lean,bodyLift:0,avatarScale:2.65, // fixed VISUAL body height; physical hand pushes and collider unchanged
  tongue:tongues.left.active?tongues.left.point:tongues.right.active?tongues.right.point:null,
  mouth:FrogVoice.level()});}
function resize(){if(session)return;const dpr=Math.min(devicePixelRatio||1,1.6),w=Math.round(window.innerWidth*dpr),h=Math.round(window.innerHeight*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}}
function drawDesktop(time){
 if(session)return;
 // Do not render a playable desktop view, physics, network movement, or player controls.
 requestAnimationFrame(drawDesktop);
}
function frameVR(time,frame){const s=frame.session;s.requestAnimationFrame(frameVR);let now=time/1000,dt=lastTick?clamp(now-lastTick,0,.06):0;lastTick=now;
 if(time-lastPresence>12000){send({type:'vrPresence',active:true});lastPresence=time;}
 const pose=frame.getViewerPose(refSpace);if(!pose)return;
 updateVRInputs(frame,dt,pose);
 if(phase==='playing'&&me?.monster)tongues={left:{active:false,readyAt:0},right:{active:false,readyAt:0}};
 const pulls=[];
 for(const side of ['left','right']){
  const wasActive=tongues[side].active;
  const tug=FrogyGrapple.update(tongues[side],performance.now(),vrPos,vel,dt,vrMenuOpen);
  tongues[side]=tug.state;
  if(wasActive&&!tug.state.active)releaseTongue(performance.now(),'finished',true);
  if(tug.state.active)pulls.push(tug.velocity);
 }
 // Simultaneous grapples blend rather than stacking two launch impulses.
 if(pulls.length)vel={x:pulls.reduce((a,b)=>a+b.x,0)/pulls.length,y:pulls.reduce((a,b)=>a+b.y,0)/pulls.length,z:pulls.reduce((a,b)=>a+b.z,0)/pulls.length};
 const beforePhysics={...vrPos};physics(dt);
 // The tongue is visual-only. When a solid wall prevents the frog body from
 // progressing toward the tether, release instead of repeatedly ramming it.
 for(const side of ['left','right'])if(tongues[side].active){
  const next=FrogyGrapple.releaseIfStalled(tongues[side],performance.now(),beforePhysics,vrPos,dt);
  if(!next.active&&next.releaseReason==='blocked'){
   vel.x*=.12;vel.z*=.12;vel.y=Math.min(vel.y,0);
   pawContacts={};
  }
  tongues[side]=next;
  if(!next.active)releaseTongue(performance.now(),'blocked',true);
 }
 // Physics changes the avatar rig after we sample both controllers. Keep the
 // visible paws and aiming rays attached to their *real* tracked controller
 // locations, not one stale physics frame behind the camera.
 const correction=[vrPos.x-beforePhysics.x,vrPos.y-beforePhysics.y,vrPos.z-beforePhysics.z];
 if(currentMouth)for(let j=0;j<3;j++)currentMouth.o[j]+=correction[j];
 if(correction.some(x=>Math.abs(x)>1e-7))for(const h of Object.values(vrInput))if(h){
  for(const pos of [h.hand,h.ray?.o])if(pos)for(let j=0;j<3;j++)pos[j]+=correction[j];
 }
 netUpdate(now,pose);updateParticles(dt);
 const mm=pose.transform.matrix,headPlan=FrogyControls.rotate(mm[12],mm[14],turnYaw),headDir=FrogyControls.rotate(-mm[8],-mm[10],turnYaw),head={x:vrPos.x+headPlan[0],y:vrPos.y+referenceShift+mm[13],z:vrPos.z+headPlan[1],forward:norm([headDir[0],-mm[9],headDir[1]])};
 lastMirrorHead=head;const layer=s.renderState.baseLayer;gl.bindFramebuffer(gl.FRAMEBUFFER,layer.framebuffer);gl.enable(gl.SCISSOR_TEST);
 for(const view of pose.views){const vp=layer.getViewport(view);if(!vp)continue;
  try{
   gl.viewport(vp.x,vp.y,vp.width,vp.height);gl.scissor(vp.x,vp.y,vp.width,vp.height);
   gl.clearDepth(1);gl.clearColor(...(isHub()?[.018,.026,.033]:MAPS[mapIndex].sky),1);
   gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   P=view.projectionMatrix;V=mul(view.transform.inverse.matrix,mul(mat(0,0,0,1,1,1,-turnYaw),matTranslation(-vrPos.x,-vrPos.y-referenceShift,-vrPos.z)));
   drawScene(now,head);
  }catch(e){xrRenderFailures++;if(xrRenderFailures<5)console.error('Frogy XR eye render failed',view.eye,e);}
 }
 gl.disable(gl.SCISSOR_TEST);
 // Camera Lab remains a beta feature; keep video/microphone capture isolated from movement timing.
 if(window.FrogyCameraAdapter)window.FrogyCameraAdapter.captureFrame({time:now,pose,head});
}
async function enterVR(){FrogyAudio.unlock();FrogyAudio.setMode(phase==='playing'?'playing':'lobby');if(!navigator.xr){setVROnlyStatus('VR requires Quest Browser and HTTPS. Frogy is not playable on desktop or mobile.');return;}
 try{const s=await navigator.xr.requestSession('immersive-vr',{optionalFeatures:['local-floor']});if(gl.makeXRCompatible)await gl.makeXRCompatible();session=s;document.body.classList.remove('vr-only-landing');$('#vrOnlyGate').classList.add('hidden');s.updateRenderState({baseLayer:new XRWebGLLayer(s,gl,{alpha:false,antialias:false,depth:true,framebufferScaleFactor:.85})});try{refSpace=await s.requestReferenceSpace('local-floor');referenceShift=0;usingLocalFloor=true;floorHeightCalibrated=false;}catch{refSpace=await s.requestReferenceSpace('local');referenceShift=0;usingLocalFloor=false;floorHeightCalibrated=false;}
  floorHeightCalibrated=false;vrMenuOpen=false;vrPage='pond';vrPanel=null;menuLatchState={armed:true,releasedAt:null,pressed:false};lastMenuToggleAt=-1e9;lastButtons={};pawContacts={};lastKnownHands={};lastTriggerBySide={left:0,right:0};turnYaw=0;previousHeadPlanar=null;stickLatched=false;prevHands={};strokeFiltered={left:null,right:null};bodyTrack={yaw:0,pitch:0,lean:0,height:1.65};vrPos={x:0,y:0,z:4};vel={x:0,y:0,z:0};grounded=true;locomotionStandingHeight=1.7;lastGroundAt=performance.now();s.addEventListener('selectstart',onXRSelect);s.addEventListener('end',()=>{send({type:'vrPresence',active:false});if(room)send({type:'leave'});session=null;vrInput={left:null,right:null};prevHands={};strokeFiltered={left:null,right:null};clingState=FrogyCling.initial();clingActive=false;tongues={left:{active:false,readyAt:0},right:{active:false,readyAt:0}};tongueReadyAt=0;lastWallAt={left:-Infinity,right:-Infinity};lastTick=0;document.body.classList.remove('in-xr');document.body.classList.add('vr-only-landing');$('#vrOnlyGate').classList.remove('hidden');ui.cross.classList.remove('visible');vrMenuOpen=true;requestAnimationFrame(drawDesktop);});document.body.classList.add('in-xr');ui.cross.classList.remove('visible');pendingJumpAt=-Infinity;clingState=FrogyCling.initial();clingActive=false;tongues={left:{active:false,readyAt:0},right:{active:false,readyAt:0}};tongueReadyAt=0;lastWallAt={left:-Infinity,right:-Infinity};lastTick=0;lastPresence=0;lastBoard=0;autoJoinPond();if(typeof restoreOptedInVoice==='function')restoreOptedInVoice();send({type:'vrPresence',active:true});s.requestAnimationFrame(frameVR);
 }catch(e){setVROnlyStatus('Could not start immersive VR: '+e.message);toast('Could not enter VR: '+e.message,6000);}}
// VR-only: desktop/mobile input cannot move, attack, purchase, or join matches.
canvas.onpointerdown=()=>{};
window.addEventListener('keydown',()=>{});
window.addEventListener('keyup',()=>{});
function startPractice(){setVROnlyStatus('Frogy gameplay is available only inside immersive VR on a supported headset.');}
function stopPractice(){localPractice=false;}
function practiceAttack(kind,dir){
 const origin={x:vrPos.x,y:vrPos.y+1.2,z:vrPos.z},d=dir||myForward();
 attackFx({...origin,kind,dir:d,id:me.id});
 if(!practiceMonster)return;
 const tx=practiceMonster.x-origin.x,tz=practiceMonster.z-origin.z,range=kind==='blaster'?25:2.5;
 if(Math.hypot(tx,tz)<range&&(kind==='blaster'||(tx*d[0]+tz*d[2])>0)){
  emitSplat(practiceMonster.x,1.2,practiceMonster.z,42,[.7,.03,.07]);
  practiceMonster.mouth=1;practiceMonster.hp=Math.max(0,practiceMonster.hp-(kind==='blaster'?25:60));
  if(practiceMonster.hp<=0){popFrog({...practiceMonster,y:0});practiceMonster.x=rand(-25,25);practiceMonster.z=rand(-25,25);practiceMonster.hp=350;}
 }
}
function practiceTick(dt){
 if(!practiceMonster||!me)return;
 // Slow pursuit showcases the monster while keeping desktop exploration usable.
 const dx=vrPos.x-practiceMonster.x,dz=vrPos.z-practiceMonster.z,dist=Math.hypot(dx,dz)||1;
 if(dist>5&&dist<45){practiceMonster.x+=dx/dist*dt*.92;practiceMonster.z+=dz/dist*dt*.92;}
 practiceMonster.yaw=Math.atan2(-dx,dz);practiceMonster.mouth=Math.max(.15,(practiceMonster.mouth||0)-dt*.8);
 me.x=vrPos.x;me.y=vrPos.y;me.z=vrPos.z;me.yaw=lookYaw;
}
// Legacy desktop-practice controls are removed in this VR-only build.
window.addEventListener('resize',resize);window.addEventListener('blur',()=>keys={});
function setVROnlyStatus(message){const box=$('#vrOnlyStatus');if(box)box.textContent=message;}
$('#vrOnlyEnter').addEventListener('click',()=>enterVR());
async function checkVRAvailability(){
 const btn=$('#vrOnlyEnter');
 btn.disabled=true;
 if(!navigator.xr?.isSessionSupported){setVROnlyStatus('A Meta Quest headset and Quest Browser are required. Desktop and mobile gameplay are disabled.');return;}
 try{
  const ok=await navigator.xr.isSessionSupported('immersive-vr');
  if(!ok){setVROnlyStatus('This browser cannot start immersive VR. Open the link in Meta Quest Browser on Quest 2, 3, or 3S.');return;}
  btn.disabled=false;setVROnlyStatus('Ready on Quest. Select ENTER FROGY VR to open the 3D lobby and choose a room.');
 }catch(e){setVROnlyStatus('VR support could not be checked: '+e.message);}
}
checkVRAvailability();
resize();requestAnimationFrame(drawDesktop);
// Meta Quest immersive PWA: launching the installed app icon counts as user activation.
// Keep the on-page ENTER VR button for regular browser use.
// Never auto-enter VR: browser session creation must follow an explicit headset click.

