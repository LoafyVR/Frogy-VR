'use strict';
/* Frogy v22: native WebGL1 glTF 2.0 skinned survivor with 46-joint rig.
 * No CDN, external renderer, dynamic eval, or dependency on network accounts.
 * Does not affect headset camera, paw contact, movement, or hitboxes.
 */
(function(root){
 const ID=[0,0,0,1], EPS=1e-8;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const norm3=v=>{const d=Math.hypot(...v)||1;return v.map(x=>x/d);};
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const qNorm=q=>{let d=Math.hypot(...q)||1;return q.map(x=>x/d);};
 function qMul(a,b){return [a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];}
 function qAxis(a,angle){const v=norm3(a),s=Math.sin(angle/2);return [v[0]*s,v[1]*s,v[2]*s,Math.cos(angle/2)];}
 function qMix(a,b,f){let c=b;if(a.reduce((s,v,i)=>s+v*b[i],0)<0)c=b.map(x=>-x);return qNorm(a.map((v,i)=>v*(1-f)+c[i]*f));}
 function qFromTo(a,b){a=norm3(a);b=norm3(b);const dot=clamp(a.reduce((s,v,i)=>s+v*b[i],0),-1,1);if(dot>1-1e-6)return ID.slice();if(dot<-1+1e-6){const axis=norm3(Math.abs(a[0])<.8?cross(a,[1,0,0]):cross(a,[0,1,0]));return qAxis(axis,Math.PI);}return qNorm([...cross(a,b),1+dot]);}
 const identity=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
 function mul(a,b){const m=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++){let v=0;for(let k=0;k<4;k++)v+=a[k*4+r]*b[c*4+k];m[c*4+r]=v;}return m;}
 function trs(t,q,s){const [x,y,z,w]=q,[sx,sy,sz]=s,xx=x*x,yy=y*y,zz=z*z,xy=x*y,xz=x*z,yz=y*z,xw=x*w,yw=y*w,zw=z*w;return new Float32Array([
 (1-2*(yy+zz))*sx,2*(xy+zw)*sx,2*(xz-yw)*sx,0,
 2*(xy-zw)*sy,(1-2*(xx+zz))*sy,2*(yz+xw)*sy,0,
 2*(xz+yw)*sz,2*(yz-xw)*sz,(1-2*(xx+yy))*sz,0,t[0],t[1],t[2],1
 ]);}
 function parseGLB(buffer){const view=new DataView(buffer);if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2)throw Error('This is not a glTF 2.0 binary GLB');if(view.getUint32(8,true)!==buffer.byteLength)throw Error('GLB file length mismatch');let offset=12,doc=null,bytes=null;while(offset+8<=buffer.byteLength){const length=view.getUint32(offset,true),type=view.getUint32(offset+4,true);offset+=8;if(offset+length>buffer.byteLength)throw Error('Invalid GLB chunk bounds');if(type===0x4e4f534a)doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,offset,length)));if(type===0x004e4942)bytes=new Uint8Array(buffer,offset,length);offset+=length;}if(!doc||!bytes)throw Error('GLB missing JSON or BIN');return {doc,bytes};}
 const TYPES={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
 const DIMS={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
 function readAccessor(asset,index){const a=asset.doc.accessors[index],bv=asset.doc.bufferViews[a.bufferView];if(!a||!bv)throw Error('Invalid accessor');const Type=TYPES[a.componentType],components=DIMS[a.type];if(!Type||!components||a.sparse)throw Error('Unsupported accessor');const size=Type.BYTES_PER_ELEMENT,offset=(bv.byteOffset||0)+(a.byteOffset||0),stride=bv.byteStride||components*size;const src=new DataView(asset.bytes.buffer,asset.bytes.byteOffset,asset.bytes.byteLength),out=new Type(a.count*components);for(let i=0;i<a.count;i++)for(let k=0;k<components;k++){const o=offset+i*stride+k*size;if(o+size>asset.bytes.byteLength)throw Error('Accessor beyond GLB');let value;switch(a.componentType){case 5120:value=src.getInt8(o);break;case 5121:value=src.getUint8(o);break;case 5122:value=src.getInt16(o,true);break;case 5123:value=src.getUint16(o,true);break;case 5125:value=src.getUint32(o,true);break;default:value=src.getFloat32(o,true);}out[i*components+k]=value;}return out;}
 function animationAt(asset,name,node,t){const key=name+':'+node;asset._tracks ||= {};let track=asset._tracks[key];if(!track){const a=asset.doc.animations?.find(x=>x.name===name);if(!a)return ID.slice();const channel=a.channels.find(c=>c.target.node===node&&c.target.path==='rotation');if(!channel)return ID.slice();const s=a.samplers[channel.sampler];track={times:readAccessor(asset,s.input),qs:readAccessor(asset,s.output)};asset._tracks[key]=track;}const {times,qs}=track;const total=times[times.length-1],when=clamp(t,0,total);let idx=0;while(idx<times.length-2&&times[idx+1]<when)idx++;const delta=times[idx+1]-times[idx],f=delta>EPS?(when-times[idx])/delta:0;return qMix(Array.from(qs.subarray(idx*4,idx*4+4)),Array.from(qs.subarray((idx+1)*4,(idx+1)*4+4)),f);}
 function createShader(gl,type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
 function program(gl,vs,fs){const p=gl.createProgram();gl.attachShader(p,createShader(gl,gl.VERTEX_SHADER,vs));gl.attachShader(p,createShader(gl,gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p;}
 // WebGL1 uniform-vector budget: each independently skinned mesh uses ONLY its
 // own <=20-bone palette. The full source rig has 46 bones, but no shader ever
 // requests 46 matrices, so this runs on controllers with modest GPU limits.
 const MAX_MESH_BONES=20;
 const vert=`attribute vec3 aPos,aNormal;attribute vec2 aUV;attribute vec4 aJoints,aWeights;
 uniform mat4 uP,uV,uM,uBones[20];uniform float uPaw,uSide,uPawScale,uMonsterPaw;uniform vec3 uCenter;
 varying vec3 vNormal;varying vec2 vUV;varying float vDistance;
 void main(){
 mat4 skin=uBones[int(aJoints.x)]*aWeights.x+uBones[int(aJoints.y)]*aWeights.y+uBones[int(aJoints.z)]*aWeights.z+uBones[int(aJoints.w)]*aWeights.w;
 vec4 skinned=skin*vec4(aPos,1.);
 vec3 pos=skinned.xyz;
 if(uPaw>.5){vec3 d=pos-uCenter;pos=(uMonsterPaw>.5?vec3(d.x*uSide,-d.y,d.z):vec3(d.y*uSide,d.x*uSide,d.z))*uPawScale;}
 vec4 eye=uV*uM*vec4(pos,1.);
 vDistance=-eye.z;vUV=aUV;
 vec3 litNormal=mat3(skin)*aNormal;
 if(uPaw>.5)litNormal=(uMonsterPaw>.5?vec3(litNormal.x*uSide,-litNormal.y,litNormal.z):vec3(litNormal.y*uSide,litNormal.x*uSide,litNormal.z));
 vNormal=normalize(mat3(uM)*litNormal);
 gl_Position=uP*eye;
 }`;
 const frag=`precision mediump float;uniform sampler2D uTexture;uniform vec4 uBase;uniform float uHasTexture;uniform vec3 uFrogColor,uFog;uniform float uFirstPerson;
 varying vec3 vNormal;varying vec2 vUV;varying float vDistance;
 void main(){if(uFirstPerson>.5&&vDistance<.30)discard;vec4 c=uBase;if(uHasTexture>.5)c*=texture2D(uTexture,vUV);
 float green=smoothstep(.035,.19,c.g-max(c.r,c.b*.94));vec3 tint=clamp(uFrogColor/vec3(.54,.94,.63),.05,2.7);c.rgb=mix(c.rgb,c.rgb*tint,green*.90);
 float l=.47+.65*max(0.,dot(normalize(vNormal),normalize(vec3(.24,.86,.44))));vec3 rgb=c.rgb*(l+.13);float fog=smoothstep(11.,49.,vDistance)*.88;
 gl_FragColor=vec4(mix(rgb,uFog,fog),c.a);
 }`;
 function bufferGPU(gl,type,arr){const b=gl.createBuffer();gl.bindBuffer(type,b);gl.bufferData(type,arr,gl.STATIC_DRAW);return b;}
 function bindAttribute(gl,location,buffer,components,type,normalized=false){if(location<0)return;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,components,type,normalized,0,0);}
 function hSeed(id){let s=0;for(const c of String(id??''))s=(s*31+c.charCodeAt(0))%65000;return s/65000;}
 // The model's Curl_Trigger/Curl_Grip animations peak halfway through
 // their four-second tracks. Sample [0..2s] using actual analog pressure.
 function fingerRotation(asset,nodeName,value){
  const i=asset.nodeByName[nodeName];if(i===undefined)return null;
  const track=/Index/.test(nodeName)?'Curl_Trigger':'Curl_Grip';
  return animationAt(asset,track,i,clamp(value,0,1)*2);
 }
 function extractMeshPalette(joints,weights,maxBones=MAX_MESH_BONES){
  const used=new Set();
  for(let i=0;i<joints.length;i++)if(weights[i]>0)used.add(joints[i]);
  const boneIndices=Array.from(used).sort((a,b)=>a-b);
  if(boneIndices.length>maxBones)throw Error('One GLB piece uses '+boneIndices.length+' skin joints; max '+maxBones);
  const local=new Map(boneIndices.map((v,i)=>[v,i]));
  const remapped=new Uint8Array(joints.length);
  for(let i=0;i<joints.length;i++)remapped[i]=weights[i]?local.get(joints[i]):0;
  return {boneIndices,remapped};
 }
 class Renderer {
  constructor(gl,options={}){
   this.monster=!!options.monster;
   this.gl=gl;this.ready=false;this.error=null;this.asset=null;this.meshes=[];this.textures=[];this.skin=null;this.pawMeshes={};this.pawGroups={left:[],right:[]};
   if(gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS)<110)throw Error('Not enough vertex uniforms for a 20-bone skinned mesh');
   this.program=program(gl,vert,frag);
   const a=n=>gl.getAttribLocation(this.program,n),u=n=>gl.getUniformLocation(this.program,n);
   this.a={pos:a('aPos'),normal:a('aNormal'),uv:a('aUV'),joints:a('aJoints'),weights:a('aWeights')};
   this.u={p:u('uP'),v:u('uV'),m:u('uM'),bones:u('uBones[0]'),texture:u('uTexture'),base:u('uBase'),hasTexture:u('uHasTexture'),color:u('uFrogColor'),fog:u('uFog'),firstPerson:u('uFirstPerson'),paw:u('uPaw'),monsterPaw:u('uMonsterPaw'),center:u('uCenter'),side:u('uSide'),pawScale:u('uPawScale')};
   this.fallback=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.fallback);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
   this._emptyPalette=new Float32Array(MAX_MESH_BONES*16);
   for(let i=0;i<MAX_MESH_BONES;i++)this._emptyPalette.set(identity(),i*16);
  }
  async load(url){
   const response=await fetch(url,{cache:'force-cache'});if(!response.ok)throw Error('Frog GLB HTTP '+response.status);
   const asset=this.asset=parseGLB(await response.arrayBuffer()),d=asset.doc,gl=this.gl;
   this.skin=d.skins?.[0];const expected=this.monster?45:46;if(!this.skin||this.skin.joints.length!==expected)throw Error('Expected '+expected+' joint '+(this.monster?'monster':'survivor')+' rig');
   // glTF node names are not unique: mesh nodes may share Jaw/Head/Hand
   // names with actual rig joints. Always bind animations to skin joints.
   asset.nodeByName=Object.fromEntries(this.skin.joints.map(i=>[d.nodes[i].name,i]));
   this.ibms=readAccessor(asset,this.skin.inverseBindMatrices);
   if(this.ibms.length!==this.skin.joints.length*16)throw Error('Invalid inverse bind matrices');
   const names=new Set(d.meshes.map(m=>m.name));
   for(const required of (this.monster?['Head','Jaw','Arm_L','Arm_R','Hand_L','Hand_R','Body_Upper','Body_Lower']:['PIECE_Head','PIECE_Arm_L','PIECE_Arm_R','PIECE_Hand_L','PIECE_Hand_R','BODY_Core']))if(!names.has(required))throw Error('Missing '+required);
   this.meshes=[];this.pawMeshes={};this.pawGroups={left:[],right:[]};
   for(const mesh of d.meshes){
    for(const prim of mesh.primitives){
     if(prim.mode!==undefined&&prim.mode!==4)throw Error('Only TRIANGLES GLB mesh supported');
     const at=prim.attributes;
     const pos=readAccessor(asset,at.POSITION),normal=readAccessor(asset,at.NORMAL),uv=readAccessor(asset,at.TEXCOORD_0);
     const joints=readAccessor(asset,at.JOINTS_0),weights=readAccessor(asset,at.WEIGHTS_0),indices=readAccessor(asset,prim.indices);
     if(!(indices instanceof Uint16Array)||!(joints instanceof Uint8Array)||!(weights instanceof Uint8Array||weights instanceof Float32Array))throw Error('Unsupported GLB indices or bone types');
     if(pos.length/3>65535||indices.length>85000||joints.some(v=>v>=expected))throw Error('GLB piece exceeds safe limits');
     // Survivor weights are normalized byte; monster weights are float. Both are valid glTF 2.0.
     const palette=extractMeshPalette(joints,weights);
     const gpu={name:mesh.name,material:prim.material||0,
       pos:bufferGPU(gl,gl.ARRAY_BUFFER,pos),normal:bufferGPU(gl,gl.ARRAY_BUFFER,normal),uv:bufferGPU(gl,gl.ARRAY_BUFFER,uv),
       joints:bufferGPU(gl,gl.ARRAY_BUFFER,palette.remapped),weights:bufferGPU(gl,gl.ARRAY_BUFFER,weights),
       indices:bufferGPU(gl,gl.ELEMENT_ARRAY_BUFFER,indices),count:indices.length,boneIndices:palette.boneIndices,weightFloat:weights instanceof Float32Array};
     this.meshes.push(gpu);
     if(mesh.name===(this.monster?'Hand_L':'PIECE_Hand_L')){this.pawMeshes.left=gpu;this.pawGroups.left.push(gpu);}
     if(mesh.name===(this.monster?'Hand_R':'PIECE_Hand_R')){this.pawMeshes.right=gpu;this.pawGroups.right.push(gpu);}
    }
   }
   this.textures=await Promise.all((d.images||[]).map(async img=>{
    const v=d.bufferViews[img.bufferView],data=asset.bytes.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength);
    const blob=new Blob([data],{type:img.mimeType||'image/png'});let bitmap;
    if(typeof createImageBitmap==='function')bitmap=await createImageBitmap(blob);
    else bitmap=await new Promise((resolve,reject)=>{const image=new Image(),url=URL.createObjectURL(blob);image.onload=()=>{URL.revokeObjectURL(url);resolve(image);};image.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Frog texture decode failed'));};image.src=url;});
    const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    bitmap.close?.();return tex;
   }));
   this.ready=true;return this;
  }
  // Build all 46 matrices on CPU. Each GPU draw only receives the small
  // subset needed by its own mesh. This is vital for WebGL1 compatibility.
  bones(p,t,scale,yaw,arms=true){
   const d=this.asset.doc,joints=this.skin.joints;
   const translations=d.nodes.map(n=>(n.translation||[0,0,0]).slice());
   const rotations=d.nodes.map(n=>(n.rotation||ID).slice());
   const sizes=d.nodes.map(n=>(n.scale||[1,1,1]).slice());
   const node=n=>this.asset.nodeByName[n];
   if(this.monster){
    const blinkTime=(t+hSeed(p.id)*3)%4.2;
    if(blinkTime<.333)for(const n of ['Eyelid_L','Eyelid_R']){const i=node(n);if(i!==undefined)rotations[i]=animationAt(this.asset,'Blink',i,blinkTime);}
    const mouth=clamp(Number(p.mouth)||0,0,1);
    if(mouth>.012){for(const n of ['Jaw','Tongue_01','Tongue_02','Tongue_03']){const i=node(n);if(i!==undefined)rotations[i]=qMix(rotations[i],animationAt(this.asset,'Jaw_Talk',i,mouth*.333),mouth);}}
    const breathe=(t*.3)%3.0;for(const n of ['Spine','Body']){const i=node(n);if(i!==undefined)rotations[i]=qMix(rotations[i],animationAt(this.asset,'Breathe',i,breathe),.6);}
    for(const side of ['L','R']){const pose=side==='L'?(p.lCurl||[0,0,0]):(p.rCurl||[0,0,0]);const amounts={Thumb:clamp(pose[0]||0,0,1),Grip:clamp(pose[1]||0,0,1),Trigger:clamp(pose[2]||0,0,1)};
      for(const [key,amount] of Object.entries(amounts)){const clip=key+'_'+side;for(const finger of (key==='Grip'?['Middle','Ring']:[key==='Thumb'?'Thumb':'Index']))for(const segment of ['01','02','03']){const i=node(finger+'_'+side+'_'+segment);if(i!==undefined)rotations[i]=qMix(rotations[i],animationAt(this.asset,clip,i,amount),amount);}}
    }
    // A survivor may knock the monster's arm out; the intact opposite arm stays functional.
    for(const [bit,side] of [[1,'L'],[2,'R']])if((p.lostArms||0)&bit){const i=node('Shoulder_'+side);if(i!==undefined)sizes[i]=[.001,.001,.001];}
    return this.skinMatrices(d,joints,translations,rotations,sizes);
   }
   const blink=(t+hSeed(p.id)*4.0)%3.8;
   if(blink<.2)for(const name of ['LeftEyelid','RightEyelid']){const i=node(name);rotations[i]=animationAt(this.asset,'Blink',i,blink);}
   const mouth=clamp(Number(p.mouth)||0,0,1),talkTime=(t*1.3+hSeed(p.id))%1.7;
   if(mouth>.015){
    for(const name of ['Jaw','Tongue1','Tongue2','Tongue3']){const i=node(name);rotations[i]=qMix(rotations[i],animationAt(this.asset,'Talk',i,talkTime),mouth);}
    rotations[node('Jaw')]=qMul(rotations[node('Jaw')],qAxis([1,0,0],mouth*.21));
   }
   for(const [name,i] of [['Tongue1',0],['Tongue2',1],['Tongue3',2]]){
    const wiggle=Math.sin(t*8.7+i*.92+hSeed(p.id)*6)*(.022+mouth*.09)*(.6+i*.28),n=node(name);
    rotations[n]=qMul(rotations[n],qMul(qAxis([0,1,0],wiggle),qAxis([1,0,0],wiggle*.58)));
   }
   // v23 mapping based on player Quest feedback: imported mesh has its pointed and gripped
   // digits exchanged relative to anatomical bone names. Keep ring thumb-like digit independent.
   for(const [side,pose] of [['Left',p.lCurl||[0,0,0]],['Right',p.rCurl||[0,0,0]]]){
    const thumb=clamp(Number(pose?.[0])||0,0,1),grip=clamp(Number(pose?.[1])||0,0,1),trigger=clamp(Number(pose?.[2])||0,0,1);
    for(const finger of ['Index','Middle','Ring']){
     const amount=finger==='Index'?grip:finger==='Middle'?trigger:thumb;
     for(const digit of [1,2,3]){
      const name=side+finger+digit,i=node(name),q=fingerRotation(this.asset,name,amount);
      if(i!==undefined&&q)rotations[i]=q;
     }
    }
   }
   if(arms){
    const c=Math.cos(yaw),s=Math.sin(yaw);
    for(const side of [-1,1]){
     const left=side===1,prefix=left?'Left':'Right',upper=node(prefix+'UpperArm'),elbow=node(prefix+'LowerArm'),hand=node(prefix+'Hand'),shoulder=node(prefix+'Shoulder');
     const source=left?p.l:p.rr;
     if((p.lostArms||0)&(left?1:2)){sizes[upper]=[.001,.001,.001];continue;}
     if(!Array.isArray(source)||source.length!==3||!source.every(Number.isFinite))continue;
     const dx=source[0]-p.x,dz=source[2]-p.z;
     const local=[(c*dx-s*dz)/scale,(source[1]-p.y)/scale,(s*dx+c*dz)/scale];
     const pivot=[left?.10:-.10,.387,0];const direction=local.map((v,i)=>v-pivot[i]);const distance=Math.hypot(...direction);
     if(distance<.06||distance>1.25)continue;
     rotations[shoulder]=qFromTo([side,0,0],direction);
     const stretch=clamp(distance/.245,.7,2.45);
     for(const n of [upper,elbow,hand])translations[n][0]*=stretch;
    }
   }
   return this.skinMatrices(d,joints,translations,rotations,sizes);
  }
  skinMatrices(d,joints,translations,rotations,sizes){
   const world=new Array(d.nodes.length);
   const stack=[...d.scenes[d.scene||0].nodes.map(i=>[i,identity()])];
   while(stack.length){
    const [i,parent]=stack.pop(),n=d.nodes[i],w=mul(parent,trs(translations[i],rotations[i],sizes[i]));world[i]=w;
    for(const child of n.children||[])stack.push([child,w]);
   }
   const palette=new Float32Array(joints.length*16);
   for(let i=0;i<joints.length;i++)palette.set(mul(world[joints[i]],this.ibms.subarray(i*16,(i+1)*16)),i*16);
   return palette;
  }
  meshPalette(mesh,global){
   const palette=this._emptyPalette.slice();
   for(let i=0;i<mesh.boneIndices.length;i++){
    const j=mesh.boneIndices[i];palette.set(global.subarray(j*16,j*16+16),i*16);
   }
   return palette;
  }
  begin(P,V,M,color,fog,paw=false,side=1,firstPerson=false){
   const gl=this.gl;gl.useProgram(this.program);
   gl.uniformMatrix4fv(this.u.p,false,P);gl.uniformMatrix4fv(this.u.v,false,V);gl.uniformMatrix4fv(this.u.m,false,M);
   gl.uniform3fv(this.u.color,color);gl.uniform3fv(this.u.fog,fog||[.08,.13,.16]);
   gl.uniform1i(this.u.texture,0);gl.uniform1f(this.u.paw,paw?1:0);gl.uniform1f(this.u.monsterPaw,this.monster&&paw?1:0);gl.uniform1f(this.u.firstPerson,firstPerson?1:0);
   gl.uniform1f(this.u.side,side);gl.uniform1f(this.u.pawScale,this.monster?.76:1.25);
   gl.uniform3fv(this.u.center,this.monster?[side*.76,.14,.45]:[side*.33,.305,.016]);
  }
  drawMesh(mesh,global){
   const gl=this.gl,d=this.asset.doc;
   gl.uniformMatrix4fv(this.u.bones,false,this.meshPalette(mesh,global));
   const mat=d.materials[mesh.material]||{},base=mat.pbrMetallicRoughness||{},ref=base.baseColorTexture,tex=ref?d.textures[ref.index]:null,texture=tex?this.textures[tex.source]:null;
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture||this.fallback);
   gl.uniform1f(this.u.hasTexture,texture?1:0);gl.uniform4fv(this.u.base,base.baseColorFactor||[1,1,1,1]);
   bindAttribute(gl,this.a.pos,mesh.pos,3,gl.FLOAT);bindAttribute(gl,this.a.normal,mesh.normal,3,gl.FLOAT);bindAttribute(gl,this.a.uv,mesh.uv,2,gl.FLOAT);
   bindAttribute(gl,this.a.joints,mesh.joints,4,gl.UNSIGNED_BYTE,false);bindAttribute(gl,this.a.weights,mesh.weights,4,mesh.weightFloat?gl.FLOAT:gl.UNSIGNED_BYTE,!mesh.weightFloat);
   gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.indices);gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
  }
  draw(p,t,opt){
   if(!this.ready||!!p?.monster!==this.monster||(p?.alive===false&&!p?.corpse))return false;
   const scale=this.monster?1.55:clamp(Number(p.avatarScale)||2.65,1.25,2.65)*.82,yaw=(Number.isFinite(p.bodyYaw)?p.bodyYaw:p.yaw||0)+Math.PI;
   const lift=Number.isFinite(p.bodyLift)?p.bodyLift:0,bob=Math.sin(t*2.4+hSeed(p.id)*6)*.012;
   const M=opt.modelMatrix(p.x,p.y+lift+bob+(this.monster?.25:0),p.z,scale,scale,scale,yaw);
   const global=this.bones(p,t,scale,yaw);
   this.begin(opt.P,opt.V,M,opt.color,opt.fog,false,1,!!opt.firstPerson);
   for(const mesh of this.meshes){
    if(this.monster){
      if(mesh.name.startsWith('Chunk_'))continue; // interior/detachable shells are NEVER exposed while intact
      if(opt.firstPerson&&!/^Body_/.test(mesh.name))continue;
      if(p.headLost&&/^(Head|Jaw|Tongue|Eye_|Eyelid_)/.test(mesh.name))continue;
      if((p.lostArms||0)&1&&/^(Arm_L|Hand_L)$/.test(mesh.name))continue;
      if((p.lostArms||0)&2&&/^(Arm_R|Hand_R)$/.test(mesh.name))continue;
    }else{
      if(mesh.name==='BODY_Core')continue; // red internal core may not protrude through intact shell
      if(opt.firstPerson&&!/Torso_.*Front$/.test(mesh.name))continue;
      if(p.headLost&&mesh.name==='PIECE_Head')continue;
      if((p.lostChunks||0)&1&&mesh.name==='PIECE_Torso_ChestFront')continue;
      if((p.lostChunks||0)&2&&mesh.name==='PIECE_Torso_BellyFront')continue;
      if((p.lostChunks||0)&4&&mesh.name==='PIECE_Torso_LowerFront')continue;
      if((p.lostArms||0)&1&&/Arm_L|Hand_L/.test(mesh.name))continue;
      if((p.lostArms||0)&2&&/Arm_R|Hand_R/.test(mesh.name))continue;
    }
    this.drawMesh(mesh,global);
   }
   return true;
  }
  // Give severed survivor parts the actual textured Claude geometry instead
  // of the old simple spheres. Positions/velocities remain server-authoritative.
  drawPart(part,xyz,t,opt){
   if(!this.ready||!!part?.monster!==this.monster||!Array.isArray(xyz)||xyz.length!==3||!xyz.every(Number.isFinite))return false;
   let names,center;
   if(part.kind==='head'){names=this.monster?['Head','Jaw','Eye_L','Eye_R']:['PIECE_Head'];center=this.monster?[0,1.25,.45]:[0,.55,0];}
   else if(part.kind==='arm'){
    const left=part.side==='left';names=this.monster?[left?'Arm_L':'Arm_R',left?'Hand_L':'Hand_R']:[left?'PIECE_Arm_L':'PIECE_Arm_R',left?'PIECE_Hand_L':'PIECE_Hand_R'];
    center=this.monster?[left?.78:-.78,.70,.22]:[left?.32:-.32,.30,.02];
   }else if(part.kind==='chunk'){const piece=Number(part.piece)||1;names=this.monster?[piece&4?'Chunk_Belly':piece&2?'Chunk_Back':'Chunk_Chest']:[piece&4?'PIECE_Torso_LowerFront':piece&2?'PIECE_Torso_BellyFront':'PIECE_Torso_ChestFront'];center=this.monster?[0,.98,.40]:[0,.33,.08];}
   else return false;
   const scale=this.monster?1.50:2.05,angle=Number(part.angle)||0;
   const M=mul(opt.modelMatrix(...xyz,scale,scale,scale,angle),trs(center.map(x=>-x),ID,[1,1,1]));
   const global=this.bones({id:part.id,mouth:0},t,scale,0,false);
   this.begin(opt.P,opt.V,M,opt.color,opt.fog);
   for(const mesh of this.meshes)if(names.includes(mesh.name))this.drawMesh(mesh,global);
   return true;
  }
  // Draw the SAME skinned hand mesh from the GLB with finger bones animated
  // from analog controller pressures. World position/rotation is TRACKED;
  // visual skinning never changes the collision or locomotion calculations.
  drawPaw(pos,side,basis,P,V,color,pose=[0,0,0]){
   if(!this.ready||!pos||!pos.every(Number.isFinite)||!this.pawMeshes[side]||!Array.isArray(basis)||basis.length!==9||!basis.every(Number.isFinite))return false;
   const right=side==='left',mirror=right?1:-1;
   const model=new Float32Array([basis[0],basis[1],basis[2],0,basis[3],basis[4],basis[5],0,basis[6],basis[7],basis[8],0,pos[0],pos[1],pos[2],1]);
   const p={id:'hand',lCurl:right?pose:[0,0,0],rCurl:right?[0,0,0]:pose,mouth:0};
   const global=this.bones(p,2,1,0,false);
   this.begin(P,V,model,color,[.08,.13,.16],true,mirror);
   for(const mesh of this.pawGroups[side])this.drawMesh(mesh,global);
   return true;
  }
 }
 const api={Renderer,parseGLB,readAccessor,animationAt,extractMeshPalette,fingerRotation,trs,mul,qFromTo,qMix,qMul};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(root)root.FrogyGLB=api;
})(typeof window==='undefined'?null:window);
