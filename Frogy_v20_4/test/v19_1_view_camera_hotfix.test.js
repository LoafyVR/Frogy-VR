'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const V=require('../public/view-safety');const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const head={x:1,y:1.67,z:2},survivor={x:1,y:0,z:2,monster:false},monster={x:1,y:0,z:2,monster:true};
assert.equal(V.hideAvatarInsideHeadset(head,survivor),true,'a frog overlapping the headset is culled in first person');
assert.equal(V.hideAvatarInsideHeadset(head,monster),true,'large monster torso cannot swallow the headset view');
assert.equal(V.hideAvatarInsideHeadset(head,{...survivor,x:4}),false,'nearby but separate avatars remain visible');
assert.equal(V.hideAvatarInsideHeadset({x:1,y:7,z:2},survivor),false,'overhead view is not wrongly culled');
assert.equal(V.hideAvatarInsideHeadset(null,survivor),false,'capture/mirror remains unaffected');
// Test four phone rotations; screen must always be on the phone's LOCAL +Z/front side.
for(const target of [[0,1,1],[1,1,0],[0,1,-1],[-1,1,0]]){
 const face=V.phoneFront([0,1,0],target);const direction=[target[0],target[2]];
 assert(Math.abs(Math.hypot(face.screen[0],face.screen[2])-.036)<1e-8,'screen offset distance');
 assert(face.screen[0]*direction[0]+face.screen[2]*direction[1]>.035,'screen faces target at any yaw');
}
assert.equal(V.phoneFront([],[]),null,'invalid camera poses rejected');
const game=read('public/game.js');
assert(game.includes('FrogyViewSafety.phoneFront(v,pose.target'), 'phone front derived from pinned lens target, not a fixed z offset');
assert(game.includes('mat(screenPos[0],screenPos[1],screenPos[2],.148,.253,1,yaw)'), 'phone video displays on front');
assert(game.includes("if(!vrMenuOpen)drawPhoneProp(head)"),'phone cannot obscure other menu pages');
assert(game.includes("if(isHub()&&!vrMenuOpen)lines("),'aim guide limited to hub, not always on in gameplay');
assert(game.includes('FrogyViewSafety.hideAvatarInsideHeadset(head,p)'),'close remote visual guard active');
const boot=read('public/bootstrap.js');
assert(boot.indexOf("'view-safety.js'")<boot.indexOf("'game.js'"),'helper loads before render');
assert(boot.includes("'view-safety.js'"),'helper loaded');
const movement=fs.readFileSync(path.join(root,'public/movement.js'));
assert.equal(crypto.createHash('sha256').update(movement).digest('hex'),'2a7a0289f698cb0abddda6631b56993167f1d073ce38fb58bd05268a18f4957a','approved movement byte-identical');
console.log('PASS Frogy 19.1 — camera phone front, near-view protection, non-intrusive lasers, approved movement unchanged');
