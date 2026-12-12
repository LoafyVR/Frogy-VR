/* FROGY v20 launch selector. Independent of existing VR game engine. */
(()=>{'use strict';
  const boot=()=>{
    if(document.getElementById('frogyV20PcLink'))return;
    const link=document.createElement('a');
    link.id='frogyV20PcLink';link.href='/pc/?version=20';
    link.textContent='🎮 PLAY ON PC';link.setAttribute('aria-label','Play Frogy Pond Hop on your computer');
    link.style.cssText='display:inline-flex!important;visibility:visible!important;opacity:1!important;align-items:center;justify-content:center;box-sizing:border-box;background:#c6f982;color:#163325;font:800 17px system-ui,sans-serif;text-decoration:none;padding:15px 22px;border-radius:14px;box-shadow:0 6px 20px #0005;margin:8px;min-height:54px;position:relative;z-index:99999;cursor:pointer';
    const vr=document.querySelector('#vrOnlyEnter,#enterVR,#playVR,[data-action="play-vr"]');
    const gate=document.querySelector('#vrOnlyGate,main,.shell');
    if(vr&&vr.parentElement){vr.insertAdjacentElement('afterend',link)}
    else if(gate){gate.insertAdjacentElement('afterbegin',link)}
    else{document.body.prepend(link)}
    const badge=document.createElement('span');badge.id='frogyV20Badge';badge.textContent='FROGY v20 • PC mode added';
    badge.style.cssText='display:block!important;color:#d1f9bc;font:600 12px system-ui,sans-serif;text-align:center;margin:4px 0;position:relative;z-index:99999';
    link.insertAdjacentElement('afterend',badge);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
