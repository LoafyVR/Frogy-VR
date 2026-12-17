'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const game=read('public/game.js'),feat=read('public/features.js'),model=read('public/frog-model.js'),server=read('server.js');

test('v21 retains approved v20.4 movement physics',()=>{
 const hash=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'public/movement.js'))).digest('hex');
 assert.equal(hash,'b1e2ecc4ae305bdc2564baa879f4cd16b61e060b6732a05f6e31f6cb02aefbfc');
 assert.match(game,/const surface=tetherMoving\?null:pawSurface\(/);
 assert.match(game,/if\(step\.push&&!tetherMoving&&/);
});
test('v21 wearer has no inside-view torso; tracked connected arms still rendered',()=>{
 const local=game.slice(game.indexOf('function drawLocalBodyFirstPerson('),game.indexOf('// Smooth segmented organic tongue'));
 assert.doesNotMatch(local,/frogyClaudeAvatar\.draw\(/);
 assert.match(local,/rod\(shoulder,elbow,up,color\);rod\(elbow,palm,low,color\)/);
 assert.match(game,/frogyClaudeAvatar\.drawPaw\(q\.visualHand\|\|q\.hand/);
 assert.match(game,/FrogyPawPose\.basisFromGrip\(m,turnYaw\)/);
 assert.match(game,/frog\(localTrackedAvatar\(head\|\|window\.FrogyCameraCapture\?\.head\),t\)/);
 assert.match(model,/\*\.82,yaw=/);
});
test('v21 physically synced clocks appear above vote board and in Pond',()=>{
 assert.match(feat,/function voteRoundStartText/);
 assert.match(feat,/voteCountdownCanvas/);
 assert.match(feat,/voteCountdownTex/);
 assert.match(feat,/ROUND ENDS IN/);
 assert.match(feat,/roundStartSeconds/);
 assert.match(server,/secondsUntilRoundStart:/);
 assert.match(server,/seconds:r\.phaseEnd/);
});
test('v21 keeps eight-second in-arena aftermath and server-authoritative throwable parts',()=>{
 assert.match(server,/AFTERMATH_MS=8000/);
 assert.match(server,/function scheduleFinal\(r,winner,reason\)/);
 assert.match(server,/r\.finalPending=\{winner,reason,endsAt\}/);
 assert.match(server,/if\(r\.finalPending\)finish\(r,r\.finalPending\.winner,r\.finalPending\.reason\)/);
 assert.match(server,/newPart\(r,target,'chunk',null,dir\)/);
 assert.match(game,/part\.kind==='chunk'/);
 assert.match(game,/case 'finalAftermath':/);
});
test('v21 splashes blood onto surfaces without bouncy blood drops; Quest caps retained',()=>{
 assert.match(game,/function bloodDropImpact/);
 assert.match(game,/q\.type==='bloodDrop'/);
 assert.match(game,/q\.life=0; \/\/ Fluid splats/);
 assert.match(game,/puddles=puddles\.slice\(-160\)/);
 assert.match(game,/FrogySettings\.state\.graphics==='low'/);
});
test('v21 preserves Blink animation',()=>{
 assert.match(model,/if\(phase<\.2\)\{rotations\[20\]=animationAt\(this\.asset,'Blink'/);
});
