'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Renderer,parseGLB,readAccessor,animationAt}=require('../public/frog-model.js');
const filename=path.join(__dirname,'../public/assets/frogy_survivor_claude.glb');
const raw=fs.readFileSync(filename);const arrayBuffer=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength);
const fixture=parseGLB(arrayBuffer);
test('Claude model: real glTF2 GLB has complete humanoid+frog bones and textures',()=>{
 const d=fixture.doc;
 assert.equal(d.skins[0].joints.length,20);
 assert.equal(d.meshes[0].primitives.length,3);
 assert.ok(d.materials.length>=3);
 assert.ok(d.images.length>=1);
 assert.ok(d.animations.some(a=>a.name==='Blink'));
 assert.ok(d.animations.some(a=>a.name==='Talk'));
 assert.deepEqual(['Jaw','Tongue1','Tongue2','Tongue3','LeftEyelid','RightEyelid'],[16,17,18,19,20,21].map(i=>d.nodes[i].name));
 const triangles=d.meshes[0].primitives.reduce((n,p)=>n+readAccessor(fixture,p.indices).length/3,0);
 assert.equal(triangles,29422);
});
test('Claude model: animated eyelids and speaking jaw plus tongue joints move',()=>{
 const closed=animationAt(fixture,'Blink',20,.09),open=animationAt(fixture,'Blink',20,0);
 assert.ok(Math.abs(closed[0]-open[0])>.5);
 for(const node of [16,17,18,19]){
  const a=animationAt(fixture,'Talk',node,0),b=animationAt(fixture,'Talk',node,.38);
  assert.ok(a.some((v,i)=>Math.abs(v-b[i])>.0005),`animation for joint ${node} is not static`);
 }
});
function fakeGL(){let next=0;const gl={};
 for(const [k,v] of Object.entries({VERTEX_SHADER:35633,FRAGMENT_SHADER:35632,COMPILE_STATUS:35713,LINK_STATUS:35714,MAX_VERTEX_UNIFORM_VECTORS:36347,ARRAY_BUFFER:34962,ELEMENT_ARRAY_BUFFER:34963,STATIC_DRAW:35044,TEXTURE_2D:3553,TEXTURE0:33984,RGBA:6408,UNSIGNED_BYTE:5121,UNSIGNED_SHORT:5123,FLOAT:5126,TEXTURE_MIN_FILTER:10241,TEXTURE_MAG_FILTER:10240,TEXTURE_WRAP_S:10242,TEXTURE_WRAP_T:10243,LINEAR:9729,CLAMP_TO_EDGE:33071,UNPACK_FLIP_Y_WEBGL:37440,TRIANGLES:4}))gl[k]=v;
 const noop=()=>{};for(const fn of ['shaderSource','compileShader','attachShader','linkProgram','bindBuffer','bufferData','bindTexture','texImage2D','texParameteri','pixelStorei','useProgram','uniformMatrix4fv','uniform3fv','uniform4fv','uniform1f','uniform1i','activeTexture','enableVertexAttribArray','vertexAttribPointer'])gl[fn]=noop;
 for(const fn of ['createShader','createProgram','createBuffer','createTexture','getUniformLocation'])gl[fn]=()=>({number:++next});
 gl.getAttribLocation=()=>++next;gl.getShaderParameter=()=>true;gl.getProgramParameter=()=>true;gl.getShaderInfoLog=()=>'';gl.getProgramInfoLog=()=>'';gl.getParameter=()=>256;
 gl.drawCalls=0;gl.drawElements=(mode,count)=>{assert.equal(mode,gl.TRIANGLES);assert.ok(count>0);gl.drawCalls++;};return gl;
}
test('Claude model: WebGL upload and skinned draw with 20 finite matrices',async()=>{
 const gl=fakeGL(),originalFetch=global.fetch,originalCreate=global.createImageBitmap;
 try{
  global.fetch=async()=>({ok:true,arrayBuffer:async()=>arrayBuffer});global.createImageBitmap=async()=>({close(){}});
  const renderer=new Renderer(gl);await renderer.load('/assets/frogy_survivor_claude.glb');
  assert.ok(renderer.ready);assert.equal(renderer.meshes.length,3);
  const p={id:'frog-001',x:1,y:0,z:2,yaw:.1,alive:true,mouth:.8,color:'mint',l:[0.45,.85,1.6],rr:[1.5,.85,1.7]};
  const palette=renderer.bones(p,.09,2.65,Math.PI+.1);
  assert.equal(palette.length,20*16);assert.ok(palette.every(Number.isFinite));
  const id=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  assert.equal(renderer.draw(p,.09,{P:id(),V:id(),modelMatrix:id,color:[.54,.94,.63],fog:[.1,.1,.1]}),true);
  assert.equal(gl.drawCalls,3);
  p.mouth=0;const quiet=renderer.bones(p,.32,2.65,Math.PI+.1),talking=renderer.bones({...p,mouth:1},.32,2.65,Math.PI+.1);
  assert.ok(quiet.some((v,i)=>Math.abs(v-talking[i])>.00001),'mouth should animate the skinned mesh');
 }finally{global.fetch=originalFetch;global.createImageBitmap=originalCreate;}
});
