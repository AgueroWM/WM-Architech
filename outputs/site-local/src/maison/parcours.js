import * as THREE from 'three';

// Progression commune aux liens, au défilement natif et à la caméra.
export const stops = [0, 1, 2.03, 2.66, 4];
export const planStart = 2.66;
export const planEnd = 3.62;
export function chapterAt(p) {
  if (p < 0.58) return 0;
  if (p < 1.92) return 1;
  if (p < 2.59) return 2;
  return p < 3.75 ? 3 : 4;
}
export function scrollProgress(journey) {
  const height = journey.offsetHeight - journey.firstElementChild.clientHeight;
  return THREE.MathUtils.clamp((window.scrollY - journey.offsetTop) / Math.max(1, height), 0, 1) * 4;
}
export function scrollToProgress(journey, progress, smooth) {
  const distance = journey.offsetHeight - journey.firstElementChild.clientHeight;
  window.scrollTo({ top: journey.offsetTop + distance * progress / 4, behavior: smooth ? 'smooth' : 'instant' });
}

export function createPanorama(canvas) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, .1, 12);
  const uniforms = { image: {value: null}, previous: {value: null}, mixAmount: {value: 1}, oldYaw: {value: 0}, oldPitch: {value: 0} };
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms, depthWrite: false,
    vertexShader: 'varying vec3 dir; void main(){dir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 dir; uniform sampler2D image,previous; uniform float mixAmount,oldYaw,oldPitch;
      vec2 uvFor(vec3 d){return vec2(.5+atan(d.x,-d.z)/6.2831853,.5+asin(clamp(d.y,-1.,1.))/3.14159265);}
      void main(){vec3 d=normalize(dir); vec3 old=vec3(d.x*cos(oldYaw)-d.z*sin(oldYaw),d.y,d.x*sin(oldYaw)+d.z*cos(oldYaw));
      vec2 uv=uvFor(old); uv.y=clamp(uv.y+oldPitch/3.14159265,0.,1.);
      gl_FragColor=vec4(mix(texture2D(previous,uv).rgb,texture2D(image,uvFor(d)).rgb,mixAmount),1.);
      #include <colorspace_fragment>
      }`
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(8,48,32), material));
  const cache = new Map();
  function load(station) {
    if (!cache.has(station)) {
      const pending = new THREE.TextureLoader().loadAsync('/assets/maison/'+station+'-360.jpg').then(t => {
        t.colorSpace=THREE.SRGBColorSpace;
        t.wrapS=THREE.RepeatWrapping;
        return t;
      }).catch(e => { cache.delete(station); throw e; });
      cache.set(station,pending);
    }
    return cache.get(station);
  }
  let selected='', requested='', yaw=0, pitch=0, active=false, drag=null, prefetched=false;
  const buttons = [...document.querySelectorAll('[data-station]')];
  const status = document.querySelector('#station-note');
  const action = document.querySelector('#material-detail');
  const detail = document.querySelector('#material-note');
  const step = document.querySelector('#station-step');
  const direction = new THREE.Vector3();
  step.onclick=()=>select(selected==='sejour'?'patio':'sejour');
  function select(station) {
    if (requested===station) return;
    requested=station;
    status.textContent='Ouverture de la vue…';
    load(station).then(texture=>{
      if (requested!==station) return;
      uniforms.previous.value=uniforms.image.value || texture;
      const previousYaw=yaw, previousPitch=pitch;
      yaw=station==='sejour'?-.53:-.38;
      pitch=0;
      uniforms.oldYaw.value=previousYaw-yaw;
      uniforms.oldPitch.value=previousPitch;
      uniforms.mixAmount.value=selected?0:1;
      uniforms.image.value=texture;
      selected=station;
      step.textContent=station==='sejour'?'↗  Vers le patio':'↗  Entrer dans le séjour';
      buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.station===selected)));
      detail.hidden=true; action.setAttribute('aria-expanded','false');
      status.textContent='Glissez pour regarder · Flèches au clavier';
    }).catch(()=>{
      if (requested!==station) return;
      requested='';
      status.textContent='Vue indisponible. Touchez un lieu pour réessayer.';
    });
  }
  buttons.forEach(b=>b.onclick=()=>select(b.dataset.station));
  action.onclick=()=>{
    detail.hidden=!detail.hidden;
    action.setAttribute('aria-expanded',String(!detail.hidden));
  };
  function turn(dx,dy){
    yaw+=dx;
    pitch=THREE.MathUtils.clamp(pitch+dy,-1.13,1.13);
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!active || e.button!==0) return;
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};
    canvas.setPointerCapture(e.pointerId);
    canvas.focus({preventScroll:true});
  });
  canvas.addEventListener('pointermove',e=>{
    if(!active || !drag || drag.id!==e.pointerId) return;
    turn((drag.x-e.clientX)*.004,(e.clientY-drag.y)*.004);
    drag.x=e.clientX;drag.y=e.clientY;
  });
  canvas.addEventListener('lostpointercapture',()=>{drag=null;});
  canvas.addEventListener('keydown',e=>{
    if(!active || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();
    turn(({ArrowLeft:-.12,ArrowRight:.12})[e.key]||0,({ArrowUp:.10,ArrowDown:-.10})[e.key]||0);
  });
  return {
    prepare(){if(!prefetched){prefetched=true;select('patio');}},
    setActive(value){
      if(value===active)return;
      active=value;drag=null;canvas.tabIndex=value?0:-1;
      if(value)canvas.setAttribute('aria-label','Visite panoramique. Utilisez les flèches pour tourner le regard.');
      else {canvas.removeAttribute('aria-label');step.hidden=true;detail.hidden=true;action.setAttribute('aria-expanded','false');}
    },
    render(renderer,aspect,dt,quiet) {
      if(!uniforms.image.value)return false;
      camera.aspect=aspect;camera.fov=aspect<1?82:68;camera.updateProjectionMatrix();
      camera.rotation.order='YXZ';camera.rotation.y=-yaw;camera.rotation.x=pitch;
      camera.updateMatrixWorld();
      const bearing=selected==='patio'?-.49:-.19;
      direction.set(Math.sin(bearing),-.085,-Math.cos(bearing)).multiplyScalar(6).project(camera);
      step.hidden=direction.z>1 || Math.abs(direction.x)>.78 || direction.y<-.45 || direction.y>.65;
      if(!step.hidden){
        step.style.left=(50+direction.x*50)+'%';
        step.style.top=(50-direction.y*50)+'%';
      }
      uniforms.mixAmount.value=quiet?1:Math.min(1,uniforms.mixAmount.value+dt*3);
      renderer.render(scene,camera); return true;
    }
  };
}

export async function createPlanSheet() {
  const response=await fetch('/assets/maison/plan-de-visite.svg');
  if(!response.ok)throw new Error('Dessin indisponible');
  const source=new DOMParser().parseFromString(await response.text(),'image/svg+xml');
  const drawing=document.createElementNS('http://www.w3.org/2000/svg','svg');
  drawing.setAttribute('width','1512');drawing.setAttribute('height','1188');
  drawing.setAttribute('viewBox','77 86.5 946 743');
  for(const id of ['sols','murs-et-cloisons','baies','massif','noms','parcours-propose']){
    drawing.append(source.getElementById(id).cloneNode(true));
  }
  const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(drawing)],{type:'image/svg+xml'}));
  let texture;
  try {texture=await new THREE.TextureLoader().loadAsync(url);} finally {URL.revokeObjectURL(url);}
  texture.colorSpace=THREE.SRGBColorSpace;
  const material=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,toneMapped:false});
  const sheet=new THREE.Mesh(new THREE.PlaneGeometry(22,743/43),material);
  sheet.rotation.x=-Math.PI/2;
  sheet.position.y=.035;
  sheet.visible=false;
  return sheet;
}
