'use strict';
(function(){
 const canvas=document.getElementById('preview'),status=document.getElementById('status');
 const gl=canvas.getContext('webgl',{antialias:true,alpha:false});if(!gl){status.textContent='WebGL is unavailable';return;}
 let renderer=null,angle=0,loading=false,activePointer=false,lastX=0;const talk=document.getElementById('talk'),colorSelect=document.getElementById('color');
 const palette={mint:[.54,.94,.63],pink:[1,.63,.77],blue:[.51,.82,1],lilac:[.74,.63,1]};
 function proj(fov,aspect,near,far){let f=1/Math.tan(fov/2);return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]);}
 const normalize=v=>{let l=Math.hypot(...v)||1;return v.map(x=>x/l);};
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
 function lookAt(eye,target){const z=normalize(eye.map((v,i)=>v-target[i])),x=normalize(cross([0,1,0],z)),y=cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);}
 function modelMat(x,y,z,sx,sy,sz,yaw){const c=Math.cos(yaw),s=Math.sin(yaw);return new Float32Array([sx*c,0,-sx*s,0,0,sy,0,0,sz*s,0,sz*c,0,x,y,z,1]);}
 canvas.addEventListener('pointerdown',e=>{activePointer=true;lastX=e.clientX;canvas.setPointerCapture(e.pointerId);});canvas.addEventListener('pointerup',()=>activePointer=false);
 canvas.addEventListener('pointermove',e=>{if(!activePointer)return;angle+=(e.clientX-lastX)*.006;lastX=e.clientX;});
 document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{const v=b.dataset.view;angle=v==='front'?0:v==='side'?Math.PI/2:Math.PI;}));
 async function boot(){
  if(loading)return;loading=true;
  const monster=document.getElementById('character').value==='monster';
  try{const next=new FrogyGLB.Renderer(gl,{monster});await next.load(monster?'/assets/frogy_mega_monster.glb?v=23':'/assets/frogy_survivor_finger_rig.glb?v=23');renderer=next;status.textContent=monster?'New 45-joint Mega Frog · 19,630 triangles · 16 animations':'46-joint survivor · 13,134 triangles · articulated fingers';requestAnimationFrame(draw);}
  catch(e){status.textContent='Unable to preview model: '+e.message;console.error(e);}
  finally{loading=false;}
 }
 document.getElementById('character').addEventListener('change',boot);
 function draw(ms){
  const w=Math.min(Math.floor(canvas.clientWidth*devicePixelRatio),1400),h=Math.min(Math.floor(canvas.clientHeight*devicePixelRatio),1100);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}gl.viewport(0,0,w,h);gl.clearColor(.075,.14,.155,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);
  const eye=[Math.sin(angle)*3.5,1.25,-Math.cos(angle)*3.5],P=proj(50*Math.PI/180,w/h,.08,40),V=lookAt(eye,[0,1,0]);
  const p={id:'preview',x:0,y:0,z:0,yaw:0,monster:document.getElementById('character').value==='monster',alive:true,mouth:talk.checked?.80:0,color:colorSelect.value,lCurl:[Number(document.getElementById('thumb').value)/100,Number(document.getElementById('grip').value)/100,Number(document.getElementById('trigger').value)/100],rCurl:[Number(document.getElementById('thumb').value)/100,Number(document.getElementById('grip').value)/100,Number(document.getElementById('trigger').value)/100]};
  try{if(!renderer){requestAnimationFrame(draw);return;}renderer.draw(p,ms/1000,{P,V,modelMatrix:modelMat,color:p.monster?[.54,.94,.63]:palette[p.color],fog:[.075,.14,.155]});}
  catch(e){status.textContent='Render error: '+e.message;console.error(e);return;}
  requestAnimationFrame(draw);
 }
 boot();
})();
