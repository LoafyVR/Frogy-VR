'use strict';
/* Frogy v20.2: native WebGL1 glTF 2.0 skinned survivor.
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
 const vert=`attribute vec3 aPos,aNormal;attribute vec2 aUV;attribute vec4 aJoints,aWeights;
 uniform mat4 uP,uV,uM,uBones[20];varying vec3 vNormal;varying vec2 vUV;varying float vDistance,vFirstPersonMask;
 void main(){
 vec4 p=vec4(aPos,1.);mat4 skin=uBones[int(aJoints.x)]*aWeights.x+uBones[int(aJoints.y)]*aWeights.y+uBones[int(aJoints.z)]*aWeights.z+uBones[int(aJoints.w)]*aWeights.w;
 // In first-person hide HEAD/FACE and duplicate skinned HANDS only.
 // Keep torso and skinned UPPER/LOWER arms for a connected arm silhouette.
 float m1=(abs(aJoints.x-5.)<.5||aJoints.x>13.5||abs(aJoints.x-9.)<.5||abs(aJoints.x-13.)<.5)?aWeights.x:0.;
 float m2=(abs(aJoints.y-5.)<.5||aJoints.y>13.5||abs(aJoints.y-9.)<.5||abs(aJoints.y-13.)<.5)?aWeights.y:0.;
 float m3=(abs(aJoints.z-5.)<.5||aJoints.z>13.5||abs(aJoints.z-9.)<.5||abs(aJoints.z-13.)<.5)?aWeights.z:0.;
 float m4=(abs(aJoints.w-5.)<.5||aJoints.w>13.5||abs(aJoints.w-9.)<.5||abs(aJoints.w-13.)<.5)?aWeights.w:0.;
 vFirstPersonMask=m1+m2+m3+m4;
 vec4 world=uM*skin*p;vec4 eye=uV*world;vDistance=-eye.z;vUV=aUV;vNormal=normalize(mat3(uM)*mat3(skin)*aNormal);gl_Position=uP*eye;
 }`;
 const frag=`precision mediump float;uniform sampler2D uTexture;uniform vec4 uBase;uniform float uHasTexture,uTintSkin;uniform vec3 uFrogColor,uFog;uniform float uFirstPerson;
 varying vec3 vNormal;varying vec2 vUV;varying float vDistance,vFirstPersonMask;
 void main(){if(uFirstPerson>.5&&vFirstPersonMask>.38)discard;vec4 c=uBase;if(uHasTexture>.5)c*=texture2D(uTexture,vUV);
 if(uTintSkin>.5){float green=smoothstep(.035,.19,c.g-max(c.r,c.b*.94));vec3 tint=clamp(uFrogColor/vec3(.54,.94,.63),.05,2.7);c.rgb=mix(c.rgb,c.rgb*tint,green*.90);}
 float l=.47+.65*max(0.,dot(normalize(vNormal),normalize(vec3(.24,.86,.44))));vec3 rgb=c.rgb*(l+.13);float fog=smoothstep(11.,49.,vDistance)*.88;
 gl_FragColor=vec4(mix(rgb,uFog,fog),c.a);
 }`;
 function bufferGPU(gl,type,arr){const b=gl.createBuffer();gl.bindBuffer(type,b);gl.bufferData(type,arr,gl.STATIC_DRAW);return b;}
 function bindAttribute(gl,location,buffer,components,type,normalized=false){if(location<0)return;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,components,type,normalized,0,0);}
 function hSeed(id){let s=0;for(const c of String(id??''))s=(s*31+c.charCodeAt(0))%65000;return s/65000;}
 class Renderer {
  constructor(gl){this.gl=gl;this.ready=false;this.error=null;this.asset=null;this.meshes=[];this.textures=[];this.skin=null;this.pawMeshes={};
   if(gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS)<110)throw Error('Not enough vertex uniforms for rigged frog');
   this.program=program(gl,vert,frag);const a=n=>gl.getAttribLocation(this.program,n),u=n=>gl.getUniformLocation(this.program,n);
   this.a={pos:a('aPos'),normal:a('aNormal'),uv:a('aUV'),joints:a('aJoints'),weights:a('aWeights')};
   this.u={p:u('uP'),v:u('uV'),m:u('uM'),bones:u('uBones[0]'),texture:u('uTexture'),base:u('uBase'),hasTexture:u('uHasTexture'),skin:u('uTintSkin'),color:u('uFrogColor'),fog:u('uFog'),firstPerson:u('uFirstPerson')};
   // Independent first-person paws are cropped from Claude's actual mesh and
   // reuse its original UVs and texture. They follow the real grip pose.
   this.pawProgram=program(gl,`attribute vec3 aPos,aNormal;attribute vec2 aUV;
   uniform mat4 uP,uV,uM;uniform vec3 uCenter;uniform float uSide,uScale;uniform vec3 uCurl;
   varying vec2 vUV;varying vec3 vNormal;
   void main(){vec3 d=aPos-uCenter;
    // Point knuckles along the XR aim direction (the local Y basis).
    vec3 local=vec3(d.y*uSide,d.x*uSide,d.z)*uScale;
    // Claude's source mesh does not contain individual finger bones. Apply
    // a small, GPU-only knuckle bend driven by thumb buttons, grip & trigger.
    // Palm/wrist stay fixed: no changes to contact, movement or hitboxes.
    float tip=smoothstep(.045,.155,local.y);
    float thumbWeight=smoothstep(.032,.09,-d.y);
    float indexWeight=smoothstep(.016,.082,d.y);
    float curl=mix(uCurl.z, uCurl.x, thumbWeight);
    curl=mix(curl,uCurl.y,indexWeight*(1.-thumbWeight));
    local.z+=tip*tip*curl*.062;
    local.y-=tip*curl*.025;
   vUV=aUV;vNormal=aNormal;gl_Position=uP*uV*uM*vec4(local,1.);}`,
   `precision mediump float;varying vec2 vUV;varying vec3 vNormal;
   uniform sampler2D uTexture;uniform vec3 uColor;
   void main(){vec4 c=texture2D(uTexture,vUV);float green=smoothstep(.035,.19,c.g-max(c.r,c.b*.94));
   c.rgb=mix(c.rgb,c.rgb*clamp(uColor/vec3(.54,.94,.63),.08,2.7),green*.9);
   float lambert=.72+.32*max(0.,dot(normalize(vNormal),normalize(vec3(.2,.8,.3))));
   gl_FragColor=vec4(c.rgb*lambert,1.);}`);
   const pa=n=>gl.getAttribLocation(this.pawProgram,n),pu=n=>gl.getUniformLocation(this.pawProgram,n);
   this.pa={pos:pa('aPos'),normal:pa('aNormal'),uv:pa('aUV')};
   this.pu={p:pu('uP'),v:pu('uV'),m:pu('uM'),center:pu('uCenter'),side:pu('uSide'),scale:pu('uScale'),curl:pu('uCurl'),texture:pu('uTexture'),color:pu('uColor')};
   this.fallback=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.fallback);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  }
  async load(url){const resp=await fetch(url,{cache:'force-cache'});if(!resp.ok)throw Error('Frog GLB HTTP '+resp.status);this.asset=parseGLB(await resp.arrayBuffer());const a=this.asset,d=a.doc,gl=this.gl;
   if(d.skins?.[0]?.joints?.length!==20||d.meshes?.[0]?.primitives?.length!==3)throw Error('Unexpected Claude frog rig/mesh; using safe legacy avatar');
   this.skin=d.skins[0];this.ibms=readAccessor(a,this.skin.inverseBindMatrices);this.meshes=d.meshes[0].primitives.map((pr,mi)=>{
    const at=pr.attributes, pos=readAccessor(a,at.POSITION),normal=readAccessor(a,at.NORMAL),uv=readAccessor(a,at.TEXCOORD_0),joints=readAccessor(a,at.JOINTS_0),weights=readAccessor(a,at.WEIGHTS_0),indices=readAccessor(a,pr.indices);
    if(!(indices instanceof Uint16Array)||!(joints instanceof Uint8Array)||!(weights instanceof Float32Array))throw Error('Unexpected GLB mesh formats');
    if(indices.length>85000||joints.some(v=>v>19))throw Error('Frog GLB mesh exceeds expected safety limits');
    const gpu={pos:bufferGPU(gl,gl.ARRAY_BUFFER,pos),normal:bufferGPU(gl,gl.ARRAY_BUFFER,normal),uv:bufferGPU(gl,gl.ARRAY_BUFFER,uv),joints:bufferGPU(gl,gl.ARRAY_BUFFER,joints),weights:bufferGPU(gl,gl.ARRAY_BUFFER,weights),indices:bufferGPU(gl,gl.ELEMENT_ARRAY_BUFFER,indices),count:indices.length,material:pr.material||0};
    if(mi===0){
     for(const [side,joint] of [['left',9],['right',13]]){
      const selected=[];
      const belongs=idx=>{for(let k=0;k<4;k++)if(joints[idx*4+k]===joint&&weights[idx*4+k]>.50)return true;return false;};
      for(let i=0;i<indices.length;i+=3)if(belongs(indices[i])&&belongs(indices[i+1])&&belongs(indices[i+2]))selected.push(indices[i],indices[i+1],indices[i+2]);
      if(selected.length>150){this.pawMeshes[side]={...gpu,indices:bufferGPU(gl,gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(selected)),count:selected.length};}
     }
    }
    return gpu;
   });
   const textures=await Promise.all((d.images||[]).map(async img=>{
    const view=d.bufferViews[img.bufferView],data=a.bytes.subarray(view.byteOffset||0,(view.byteOffset||0)+view.byteLength);
    const blob=new Blob([data],{type:img.mimeType||'image/png'});let bitmap;
    if(typeof createImageBitmap==='function')bitmap=await createImageBitmap(blob);
    else bitmap=await new Promise((resolve,reject)=>{const image=new Image();const url=URL.createObjectURL(blob);image.onload=()=>{URL.revokeObjectURL(url);resolve(image);};image.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Frog texture decode failed'));};image.src=url;});
    const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    bitmap.close?.();return t;
   }));this.textures=textures;this.ready=true;return this;
  }
  bones(p,t,scale,yaw){const d=this.asset.doc,joints=this.skin.joints;const translations=d.nodes.map(n=>(n.translation||[0,0,0]).slice()),rotations=d.nodes.map(n=>(n.rotation||ID).slice()),sizes=d.nodes.map(n=>(n.scale||[1,1,1]).slice());
   const phase=(t+hSeed(p.id)*4.0)%3.8;if(phase<.2){rotations[20]=animationAt(this.asset,'Blink',20,phase);rotations[21]=animationAt(this.asset,'Blink',21,phase);}
   const mouth=clamp(Number(p.mouth)||0,0,1),talkTime=(t*1.3+hSeed(p.id))%1.7;
   if(mouth>.015){for(const node of [16,17,18,19])rotations[node]=qMix(ID,animationAt(this.asset,'Talk',node,talkTime),mouth);
    // Extra jaw rotation tracks live microphone amplitude; tongue jiggle follows below.
    rotations[16]=qMul(rotations[16],qAxis([1,0,0],mouth*.21));
   }
   // Layer a small progressive tongue wobble on top of Claude's actual Talk animation.
   // The tongue never becomes a grapple hitbox: gameplay tongue remains independent.
   for(const [n,i] of [[17,0],[18,1],[19,2]]){
    const strength=.022+mouth*.09,wiggle=Math.sin(t*8.7+i*.92+hSeed(p.id)*6)*strength*(.6+i*.28);
    rotations[n]=qMul(rotations[n],qMul(qAxis([0,1,0],wiggle),qAxis([1,0,0],wiggle*.58)));
   }
   // Correct the bind-pose arm direction to follow networked Quest controller hands.
   // Smooth torso physics and hand collision stay untouched, only skinned arm bones move.
   const c=Math.cos(yaw),s=Math.sin(yaw);
   for(const side of [-1,1]){
    const left=side===1,shoulder=left?8:12,upper=left?9:13,elbow=left?10:14,hand=left?11:15;
    const source=left?p.l:p.rr;
    if((p.lostArms||0)&(left?1:2)){sizes[upper]=[.001,.001,.001];continue;}
    if(!Array.isArray(source)||source.length!==3||!source.every(Number.isFinite))continue;
    const dx=source[0]-p.x,dz=source[2]-p.z,local=[(c*dx-s*dz)/scale,(source[1]-p.y)/scale,(s*dx+c*dz)/scale];
    const pivot=[left?.10:-.10,.140979+.12+.11+.015,0];const direction=local.map((v,i)=>v-pivot[i]);const distance=Math.hypot(...direction);
    if(distance<.06||distance>1.25)continue;
    rotations[shoulder]=qFromTo([side,0,0],direction);
    const stretch=clamp(distance/.245,.7,2.45);
    for(const n of [upper,elbow,hand])translations[n][0]*=stretch;
   }
   const world=new Array(d.nodes.length),stack=[...d.scenes[d.scene||0].nodes.map(i=>[i,identity()])];
   while(stack.length){const [i,parent]=stack.pop(),n=d.nodes[i],w=mul(parent,trs(translations[i],rotations[i],sizes[i]));world[i]=w;for(const child of n.children||[])stack.push([child,w]);}
   const palette=new Float32Array(joints.length*16);
   for(let i=0;i<joints.length;i++){
    const m=mul(world[joints[i]],this.ibms.subarray(i*16,(i+1)*16));palette.set(m,i*16);
   }
   return palette;
  }
  draw(p,t,opt){if(!this.ready||p?.monster||p?.alive===false)return false;const gl=this.gl,d=this.asset.doc;
   const scale=clamp(Number(p.avatarScale)||2.65,1.25,2.65)*.82,yaw=(Number.isFinite(p.bodyYaw)?p.bodyYaw:p.yaw||0)+Math.PI;
   const bodyLift=Number.isFinite(p.bodyLift)?p.bodyLift:0,bob=Math.sin(t*2.4+hSeed(p.id)*6)*.012;
   const world=opt.modelMatrix(p.x,p.y+bodyLift+bob,p.z,scale,scale,scale,yaw),palette=this.bones(p,t,scale,yaw);
   gl.useProgram(this.program);gl.uniformMatrix4fv(this.u.p,false,opt.P);gl.uniformMatrix4fv(this.u.v,false,opt.V);gl.uniformMatrix4fv(this.u.m,false,world);gl.uniformMatrix4fv(this.u.bones,false,palette);
   gl.uniform3fv(this.u.color,opt.color);gl.uniform3fv(this.u.fog,opt.fog);gl.uniform1i(this.u.texture,0);gl.uniform1f(this.u.firstPerson,opt.firstPerson?1:0);
   for(const mesh of this.meshes){
    const mat=d.materials[mesh.material]||{},c=mat.pbrMetallicRoughness||{},ref=c.baseColorTexture,tex=ref?d.textures[ref.index]:null,texture=tex?this.textures[tex.source]:null;
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture||this.fallback);gl.uniform1f(this.u.hasTexture,texture?1:0);
    gl.uniform4fv(this.u.base,c.baseColorFactor||[1,1,1,1]);gl.uniform1f(this.u.skin,mesh.material===0?1:0);
    bindAttribute(gl,this.a.pos,mesh.pos,3,gl.FLOAT);bindAttribute(gl,this.a.normal,mesh.normal,3,gl.FLOAT);
    bindAttribute(gl,this.a.uv,mesh.uv,2,gl.FLOAT);bindAttribute(gl,this.a.joints,mesh.joints,4,gl.UNSIGNED_BYTE);bindAttribute(gl,this.a.weights,mesh.weights,4,gl.FLOAT);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.indices);gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
   }
   return true;
  }
  // Render actual Claude hand polygons, UVs and green skin on the real
  // controller pose, with no extra floating hand mesh or simulated contact.
  drawPaw(pos,side,basis,P,V,color,pose=[0,0,0]){
   if(!this.ready||!pos||!pos.every(Number.isFinite)||!this.pawMeshes[side]||!Array.isArray(basis)||basis.length!==9||!basis.every(Number.isFinite))return false;
   const gl=this.gl,g=this.pawMeshes[side],mirror=side==='left'?1:-1;
   const m=new Float32Array([basis[0],basis[1],basis[2],0,basis[3],basis[4],basis[5],0,basis[6],basis[7],basis[8],0,pos[0],pos[1],pos[2],1]);
   gl.useProgram(this.pawProgram);gl.uniformMatrix4fv(this.pu.p,false,P);gl.uniformMatrix4fv(this.pu.v,false,V);gl.uniformMatrix4fv(this.pu.m,false,m);
   gl.uniform3fv(this.pu.center,[mirror*.39,.23,.04]);gl.uniform1f(this.pu.side,mirror);gl.uniform1f(this.pu.scale,1.34);gl.uniform3fv(this.pu.color,color);
   gl.uniform3fv(this.pu.curl,pose.map(v=>clamp(Number(v)||0,0,1)));
   const mat=this.asset.doc.materials[g.material]||{},c=mat.pbrMetallicRoughness||{},ref=c.baseColorTexture,tex=ref?this.asset.doc.textures[ref.index]:null,texture=tex?this.textures[tex.source]:null;
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture||this.fallback);gl.uniform1i(this.pu.texture,0);
   bindAttribute(gl,this.pa.pos,g.pos,3,gl.FLOAT);bindAttribute(gl,this.pa.normal,g.normal,3,gl.FLOAT);bindAttribute(gl,this.pa.uv,g.uv,2,gl.FLOAT);
   gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,g.indices);gl.drawElements(gl.TRIANGLES,g.count,gl.UNSIGNED_SHORT,0);return true;
  }
 }
 const api={Renderer,parseGLB,readAccessor,animationAt,trs,mul,qFromTo,qMix,qMul};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(root)root.FrogyGLB=api;
})(typeof window==='undefined'?null:window);
