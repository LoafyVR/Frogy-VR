/* Frogy 19.1: view-only helpers. Never feed these positions back into movement,
 * weapons, world collisions, or the network. They only prevent near-eye mesh
 * obstruction and place a screen on the visible front of the camera phone. */
(function(root,factory){
 'use strict'; const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.FrogyViewSafety=api;
})(typeof window!=='undefined'?window:null,function(){
 'use strict';
 const finite=(v)=>Number.isFinite(v);
 function hideAvatarInsideHeadset(head,p){
  if(!head||!p||![head.x,head.y,head.z,p.x,p.y,p.z].every(finite))return false;
  // Only cull the close-up of a frog when the camera is literally inside
  // its body. Do not cull in camera previews, mirrors, or ordinary combat.
  const radial=Math.hypot(head.x-p.x,head.z-p.z);
  const bodyCenter=(p.y||0)+(p.monster?1.20:.79);
  const headCenter=(p.y||0)+(p.monster?2.65:1.36);
  const insideBody=Math.abs(head.y-bodyCenter)<(p.monster?1.15:.65);
  const insideFace=Math.abs(head.y-headCenter)<(p.monster?1.12:.50);
  return radial<(p.monster?.86:.49)&&(insideBody||insideFace);
 }
 function phoneFront(eye,target,offset=.036){
  if(!Array.isArray(eye)||!Array.isArray(target)||eye.length!==3||target.length!==3||![...eye,...target].every(finite))return null;
  // The world phone's visible screen is on its LOCAL +Z face. Offset along
  // that face after yaw rotation, not along a fixed world Z axis.
  const yaw=Math.atan2(target[0]-eye[0],target[2]-eye[2]);
  return {yaw,screen:[eye[0]+Math.sin(yaw)*offset,eye[1],eye[2]+Math.cos(yaw)*offset]};
 }
 return {hideAvatarInsideHeadset,phoneFront};
});
