'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Renderer,parseGLB,readAccessor,animationAt,extractMeshPalette}=require('../public/frog-model.js');
const file=path.join(__dirname,'../public/assets/frogy_survivor_finger_rig.glb');
const raw=fs.readFileSync(file),ab=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),asset=parseGLB(ab);
const d=asset.doc;
const jointNames=d.skins[0].joints.map(i=>d.nodes[i].name);
const nodeIndices=Object.fromEntries(d.nodes.map((n,i)=>[n.name,i]));
function matrix(){return new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);}
function fakeGL(){
 let next=0;const gl={};
 for(const [k,v] of Object.entries({VERTEX_SHADER:35633,FRAGMENT_SHADER:35632,COMPILE_STATUS:35713,LINK_STATUS:35714,MAX_VERTEX_UNIFORM_VECTORS:36347,ARRAY_BUFFER:34962,ELEMENT_ARRAY_BUFFER:34963,STATIC_DRAW:35044,TEXTURE_2D:3553,TEXTURE0:33984,RGBA:6408,UNSIGNED_BYTE:5121,UNSIGNED_SHORT:5123,FLOAT:5126,TEXTURE_MIN_FILTER:10241,TEXTURE_MAG_FILTER:10240,TEXTURE_WRAP_S:10242,TEXTURE_WRAP_T:10243,LINEAR:9729,CLAMP_TO_EDGE:33071,UNPACK_FLIP_Y_WEBGL:37440,TRIANGLES:4}))gl[k]=v;
 const noop=()=>{};for(const fn of ['shaderSource','compileShader','attachShader','linkProgram','bindBuffer','bufferData','bindTexture','texImage2D','texParameteri','pixelStorei','useProgram','uniform3fv','uniform4fv','uniform1f','uniform1i','activeTexture','enableVertexAttribArray','vertexAttribPointer'])gl[fn]=noop;
 gl.uniformMatrix4fv=(loc,transpose,v)=>{assert.equal(transpose,false);assert.ok(v.every(Number.isFinite));gl.matrixLengths.push(v.length);};gl.matrixLengths=[];
 gl.vertexAttribPointer=(loc,components,type,normalized)=>{if(components===4&&type===gl.UNSIGNED_BYTE&&normalized)gl.sawNormalizedSkinWeight=true;};
 for(const fn of ['createShader','createProgram','createBuffer','createTexture','getUniformLocation'])gl[fn]=()=>({id:++next});
 gl.getAttribLocation=()=>++next;gl.getShaderParameter=()=>true;gl.getProgramParameter=()=>true;gl.getShaderInfoLog=()=>'';gl.getProgramInfoLog=()=>'';gl.getParameter=()=>128;
 gl.calls=0;gl.drawElements=(mode,count)=>{assert.equal(mode,gl.TRIANGLES);assert.ok(count>0);gl.calls++;};return gl;
}
async function loadFakeRenderer(){
 const gl=fakeGL(),oldFetch=global.fetch,oldBitmap=global.createImageBitmap;
 try{
  global.fetch=async()=>({ok:true,arrayBuffer:async()=>ab});global.createImageBitmap=async()=>({close(){}});
  const renderer=new Renderer(gl);await renderer.load('/assets/frogy_survivor_finger_rig.glb?v=22');return {renderer,gl};
 }finally{global.fetch=oldFetch;global.createImageBitmap=oldBitmap;}
}
test('New user-supplied GLB: 46 bones, 12 separate meshes, all three joint segments per finger',()=>{
 assert.equal(d.skins[0].joints.length,46);assert.equal(d.meshes.length,12);
 for(const side of ['Left','Right'])for(const finger of ['Index','Middle','Ring'])for(let i=1;i<=3;i++)assert.ok(jointNames.includes(side+finger+i));
 assert.ok(d.animations.some(a=>a.name==='Curl_Trigger'));
 assert.ok(d.animations.some(a=>a.name==='Curl_Grip'));
 assert.ok(d.animations.some(a=>a.name==='Blink'));
 assert.ok(d.animations.some(a=>a.name==='Talk'));
 assert.ok(d.meshes.some(m=>m.name==='PIECE_Hand_L'));
 assert.ok(d.meshes.some(m=>m.name==='PIECE_Hand_R'));
 assert.ok(d.meshes.some(m=>m.name==='BODY_Core'));
 const tris=d.meshes.reduce((sum,m)=>sum+m.primitives.reduce((n,pr)=>n+readAccessor(asset,pr.indices).length/3,0),0);
 assert.equal(tris,13134);
});
test('Every independently skinned mesh fits a 20-matrix WebGL1 palette',()=>{
 for(const mesh of d.meshes)for(const pr of mesh.primitives){
  const joints=readAccessor(asset,pr.attributes.JOINTS_0),weights=readAccessor(asset,pr.attributes.WEIGHTS_0);
  assert.ok(joints instanceof Uint8Array);assert.ok(weights instanceof Uint8Array);
  const map=extractMeshPalette(joints,weights);
  assert.ok(map.boneIndices.length<=20,`${mesh.name} uses too many joints`);
  for(let i=0;i<joints.length;i++)if(weights[i])assert.equal(map.boneIndices[map.remapped[i]],joints[i]);
 }
});
test('Real GLB animation tracks include analog fractional curling for each digit',()=>{
 for(const name of ['LeftIndex2','LeftMiddle2','LeftRing2','RightIndex2','RightMiddle2','RightRing2']){
  const anim=name.includes('Index')?'Curl_Trigger':'Curl_Grip';const no=nodeIndices[name];
  const zero=animationAt(asset,anim,no,0),half=animationAt(asset,anim,no,1),full=animationAt(asset,anim,no,2);
  const dist=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]));
  assert.ok(dist(zero,half)>.05,`${name} did not bend at half pressure`);
  assert.ok(dist(half,full)>.05,`${name} did not bend more at full pressure`);
 }
});
test('WebGL upload, 11 intact skinned mesh draws, and both first-person real-hand mesh draws',async()=>{
 const {renderer,gl}=await loadFakeRenderer();assert.equal(renderer.meshes.length,12);
 const p={id:'frog22',x:1,y:0,z:2,yaw:.2,alive:true,color:'mint',mouth:.6,l:[.7,.8,2.1],rr:[1.3,.8,2.3],lCurl:[0,.5,1],rCurl:[0,1,.5]};
 const palette=renderer.bones(p,.5,2.65,Math.PI+.2);
 assert.equal(palette.length,46*16);assert.ok(palette.every(Number.isFinite));
 assert.equal(renderer.draw(p,.5,{P:matrix(),V:matrix(),modelMatrix:matrix,color:[.54,.94,.63],fog:[.1,.1,.1]}),true);
 assert.equal(gl.calls,11); // BODY_Core must remain hidden while intactassert.equal(gl.sawNormalizedSkinWeight,true);
 for(const side of ['left','right'])assert.equal(renderer.drawPaw([0,1,0],side,[1,0,0,0,1,0,0,0,1],matrix(),matrix(),[.54,.94,.63],[0,.4,.9]),true);
 assert.equal(gl.calls,13);
 assert.ok(gl.matrixLengths.some(n=>n===20*16));assert.ok(!gl.matrixLengths.some(n=>n===46*16),'never upload 46 bone matrices to shader');
});
test('Quest feedback: trigger animates pointer visual (Middle rig), grip animates Index, button animates Ring',async()=>{
 const {renderer}=await loadFakeRenderer();
 const base={id:'finger22',x:0,y:0,z:0,yaw:0,alive:true};
 const neutral=renderer.bones({...base,lCurl:[0,0,0]},.5,2.65,0,false);
 const trigger=renderer.bones({...base,lCurl:[0,0,1]},.5,2.65,0,false);
 const grip=renderer.bones({...base,lCurl:[0,1,0]},.5,2.65,0,false);
 const varied=(a,b,name)=>{const k=jointNames.indexOf(name);assert.ok(k>=0);return a.subarray(k*16,k*16+16).some((v,i)=>Math.abs(v-b[k*16+i])>1e-4);};
 assert.ok(varied(neutral,trigger,'LeftMiddle3'));
 assert.ok(!varied(neutral,trigger,'LeftIndex3'));
 assert.ok(varied(neutral,grip,'LeftIndex3'));
 assert.ok(!varied(neutral,grip,'LeftRing3'));
 const thumb=renderer.bones({...base,lCurl:[1,0,0]},.5,2.65,0,false);
 assert.ok(varied(neutral,thumb,'LeftRing3'));
 assert.ok(!varied(neutral,thumb,'LeftIndex3'));
});
test('Existing approved movement file is preserved exactly from v21',()=>{
 const current=fs.readFileSync(path.join(__dirname,'../public/movement.js'));
 assert.equal(crypto.createHash('sha256').update(current).digest('hex'),'b1e2ecc4ae305bdc2564baa879f4cd16b61e060b6732a05f6e31f6cb02aefbfc');
});
test('Game wires new model, real-hand paw renderer, and separate trigger/grip inputs',()=>{
 const script=fs.readFileSync(path.join(__dirname,'../public/game.js'),'utf8');
 assert.match(script,/frogy_survivor_finger_rig\.glb\?v=23/);
 assert.match(script,/frogyClaudeAvatar\.drawPaw\(q\.visualHand/);
 assert.match(script,/const outer=clamp\(buttons\.grip\|\|0/);
 assert.match(script,/const trigger=clamp\(buttons\.trigger\|\|0/);
 assert.match(script,/lCurl:vrInput\.left\?\.pose/);
});

test('Real model head and arms render as throwable, externally positioned pieces',async()=>{
 const {renderer,gl}=await loadFakeRenderer();
 const cfg={P:matrix(),V:matrix(),modelMatrix:(x,y,z,sx,sy,sz,yaw)=>new Float32Array([sx,0,0,0,0,sy,0,0,0,0,sz,0,x,y,z,1]),color:[.54,.94,.63],fog:[.1,.1,.1]};
 assert.equal(renderer.drawPart({kind:'head',id:'head1',angle:.2},[1,1,2],.5,cfg),true);
 assert.equal(gl.calls,1);
 assert.equal(renderer.drawPart({kind:'arm',side:'left',id:'arm1',angle:.5},[1,1,2],.5,cfg),true);
 assert.equal(gl.calls,3);
 assert.equal(renderer.drawPart({kind:'arm',side:'right',id:'arm2',angle:1},[1,1,2],.5,cfg),true);
 assert.equal(gl.calls,5);
 assert.equal(renderer.drawPart({kind:'head',monster:true},[1,1,2],.5,cfg),false);
});
