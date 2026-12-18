'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const motion=require('../public/movement.js');
const model=require('../public/frog-model.js');

test('v20.3: calibrating tracked eye and palms together puts waist contact on visible floor',()=>{
 const offset=motion.comfortFloorOffset(1.7);
 assert.ok(offset>.80&&offset<1.0);
 const source={surfaceAt:(p,mode,map,range)=>p[1]>=-.35&&p[1]<=range?{type:'floor',point:[p[0],0,p[2]],normal:[0,1,0]}:null};
 const args=(height,isGrounded=true)=>motion.contactSurface([0,height,0],{x:0,y:0,z:0},isGrounded,1.7,1,source,'hub',null);
 assert.equal(args(.10)?.type,'floor');
 assert.equal(args(.48),null,'a floating waist-high visible paw must NOT push');
 assert.equal(args(.10,false),null,'no floor thrust during a jump');
});
test('v20.3: camera local avatar is drawn by scene ONCE',()=>{
 const camera=read('public/frogy-camera-adapter-v166.js');
 assert.match(camera,/root\.FrogyCameraCapture=\{\.\.\.captureFlag,head\}/);
 assert.doesNotMatch(camera,/frog\(own,t\)/);
 const game=read('public/game.js');
 assert.match(game,/frog\(localTrackedAvatar\(head\|\|window\.FrogyCameraCapture\?\.head\),t\)/);
});
test('v20.3: body follows head per frame and first-person Claude paws render from model',()=>{
 const game=read('public/game.js');
 assert.match(game,/headPlanar=\{x:h\[0\],z:h\[1\]\};trackedBodyPose\(viewerPose,dt\)/);
 assert.match(game,/frogyClaudeAvatar\.drawPaw\(q\.visualHand\|\|q\.hand,side/);
 assert.match(game,/drawLocalBodyFirstPerson\(t,head\)/); // v21 wearer-only body hidden to prevent inside-mesh view
 assert.match(game,/rod\(elbow,palm,low,color\)/);
 assert.match(read('public/frog-model.js'),/uFirstPerson/);
 assert.match(read('public/frog-model.js'),/this\.pawMeshes\[side\]/);
 assert.match(read('server.js'),/avatarScale:p\.avatarScale/);
});
function fakeGL(){let next=0;const gl={};
 for(const [k,v] of Object.entries({VERTEX_SHADER:35633,FRAGMENT_SHADER:35632,COMPILE_STATUS:35713,LINK_STATUS:35714,MAX_VERTEX_UNIFORM_VECTORS:36347,ARRAY_BUFFER:34962,ELEMENT_ARRAY_BUFFER:34963,STATIC_DRAW:35044,TEXTURE_2D:3553,TEXTURE0:33984,RGBA:6408,UNSIGNED_BYTE:5121,UNSIGNED_SHORT:5123,FLOAT:5126,TEXTURE_MIN_FILTER:10241,TEXTURE_MAG_FILTER:10240,TEXTURE_WRAP_S:10242,TEXTURE_WRAP_T:10243,LINEAR:9729,CLAMP_TO_EDGE:33071,UNPACK_FLIP_Y_WEBGL:37440,TRIANGLES:4}))gl[k]=v;
 for(const fn of ['shaderSource','compileShader','attachShader','linkProgram','bindBuffer','bufferData','bindTexture','texImage2D','texParameteri','pixelStorei','useProgram','uniformMatrix4fv','uniform3fv','uniform4fv','uniform1f','uniform1i','activeTexture','enableVertexAttribArray','vertexAttribPointer'])gl[fn]=()=>{};
 for(const fn of ['createShader','createProgram','createBuffer','createTexture','getUniformLocation'])gl[fn]=()=>({number:++next});
 gl.getAttribLocation=()=>++next;gl.getShaderParameter=()=>true;gl.getProgramParameter=()=>true;gl.getParameter=()=>256;
 gl.drawCalls=0;gl.drawElements=(mode,count)=>{assert.equal(mode,gl.TRIANGLES);assert.ok(count>0);gl.drawCalls++;};return gl;
}
test('v20.3: GLB contains independently renderable textured hand triangles',async()=>{
 const raw=fs.readFileSync(path.join(root,'public/assets/frogy_survivor_claude.glb'));
 const file=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength);
 const gl=fakeGL(),oldFetch=global.fetch,oldBitmap=global.createImageBitmap;
 try{
  global.fetch=async()=>({ok:true,arrayBuffer:async()=>file});global.createImageBitmap=async()=>({close(){}});
  const r=new model.Renderer(gl);await r.load('/assets/frogy_survivor_claude.glb');
  assert.ok(r.ready&&r.pawMeshes.left?.count>300&&r.pawMeshes.right?.count>300);
  const id=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  assert.equal(r.drawPaw([.5,0,0],'left',[1,0,0,0,1,0,0,0,1],id(),id(),[.54,.94,.63]),true);
  assert.equal(r.drawPaw([-.5,0,0],'right',[1,0,0,0,1,0,0,0,1],id(),id(),[.54,.94,.63]),true);
  assert.equal(gl.drawCalls,2);
  assert.equal(r.draw({id:'a',x:0,y:0,z:0,alive:true,avatarScale:1.6},1,{P:id(),V:id(),modelMatrix:id,color:[.54,.94,.63],fog:[.1,.1,.1],firstPerson:true}),true);
 }finally{global.fetch=oldFetch;global.createImageBitmap=oldBitmap;}
});
