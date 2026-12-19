'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
const game=read('public/game.js');
const model=read('public/frog-model.js');

test('v20.4 preserves locomotion module byte-for-byte from player-approved v20.3',()=>{
 const {createHash}=require('node:crypto');
 const sha=s=>createHash('sha256').update(s).digest('hex');
 assert.equal(sha(read('public/movement.js')),'b1e2ecc4ae305bdc2564baa879f4cd16b61e060b6732a05f6e31f6cb02aefbfc');
});
test('VR menu still receives trigger clicks while motion, jumping, and controller turning are not gated',()=>{
 assert.match(game,/if\(phase!=='playing'\|\|vrMenuOpen\).*clickVRMenu\(ray\.o,ray\.d\)/);
 assert.match(game,/const surface=tetherMoving\?null:pawSurface\(/);
 assert.match(game,/if\(step\.push&&!tetherMoving&&/);
 assert.match(game,/FrogyMotion\.canJump\(phase,me\?\.alive,me\?\.spectating,false\)/);
 assert.match(game,/FrogyMotion\.canMove\(phase,me\?\.alive,me\?\.spectating,false\)/);
 assert.match(game,/if\(side==='right'\)\{/);
 assert.doesNotMatch(game,/tetherMoving\|\|vrMenuOpen\)\?null:pawSurface/);
 assert.doesNotMatch(game,/if\(step\.push&&!tetherMoving&&!vrMenuOpen/);
});
test('live mirror captures real 3D frog at render target instead of fake canvas dancer',()=>{
 assert.match(game,/function initMirror\(\)/);
 assert.match(game,/mirrorCaptureActive=true/);
 assert.match(game,/window\.FrogyCameraCapture=\{active:true,thirdPerson:true,head\}/);
 assert.match(game,/drawScene\(t,null\);/);
 assert.doesNotMatch(game,/DANCE MODE/);
});
test('first-person avatar skips head while keeping arms and independently posed model paws',()=>{
 assert.match(model,/Keep torso and skinned UPPER\/LOWER arms/);
 assert.match(model,/uniform vec3 uCurl/);
 assert.match(model,/gl\.uniform1f\(this\.pu\.scale,1\.34\)/);
 assert.match(game,/drawPaw\(q\.visualHand\|\|q\.hand,side,q\.basis,P,V,frogColor\(me\.color\),q\.pose\)/);
 assert.match(game,/FrogyPawPose\.basisFromGrip\(m,turnYaw\)/); // v21 follows XR grip pose, not pointer aim
});
test('Voice connection still opt-in and blink frames unchanged',()=>{
 const voice=read('public/voice.js');
 assert.match(voice,/getUserMedia\(/);
 assert.match(model,/if\(phase<\.2\)\{rotations\[20\]=animationAt\(this\.asset,'Blink'/);
 assert.match(model,/Extra jaw rotation tracks live microphone amplitude/);
});
