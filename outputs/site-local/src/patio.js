import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const stage = document.querySelector('#model');
const cut = document.querySelector('#cut');
const plan = document.querySelector('#plan');

function mountHouse() {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#dedacc');
  const camera = new THREE.OrthographicCamera(-16,16,12,-12,0.1,200);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.target.set(0, 1, 0);
  orbit.maxPolarAngle = Math.PI * 0.47;
  orbit.enablePan = false;
  orbit.enableZoom = false;
  scene.add(new THREE.HemisphereLight(0xfff6e3,0xa29886,2));
  const sun = new THREE.DirectionalLight(0xffeed6,2.5);
  sun.position.set(-12,24,8);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera,{left:-20,right:20,top:20,bottom:-20});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048,2048);
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  const roof = new THREE.Group();
  scene.add(roof);
  roof.visible = false;
  function block(x,y,z,w,h,d,color,parent=scene) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color}));
    mesh.position.set(x,y,z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const wall = '#c5aa88', floor = '#e1d6bf', oak = '#937653';
  block(0,-0.22,0,21,0.4,15,'#b2ab98');
  block(0,0,-4.1,19,0.18,5.8,floor);
  block(6,0,2.8,7,0.18,8,floor);
  block(1.65,0,2.8,1.65,0.15,8,'#dfcfb7');
  block(0,1.5,-7,19,3,0.23,wall);
  block(9.5,1.5,0,0.23,3,14,wall);
  block(-9.5,1.5,-4.1,0.23,3,6,wall);
  block(-9.5,1,2.8,0.23,2,8,wall);
  block(6,1.5,6.8,7,3,0.23,wall);
  for (const x of [-4,1]) block(x,1.45,-4.8,0.15,2.9,4.3,wall);
  for (const x of [-6.9,-1.5]) {
    block(x,0.32,-5.1,2.1,0.5,2.3,'#e5dfcf');
    block(x,0.6,-5.75,1.65,0.13,0.52,'#faf5e8');
  }
  for (const x of [-7,-2.5]) block(x,1.48,-1.22,4.7,2.95,0.2,wall);
  for (const z of [-1.2,1.4,4,6.7]) block(2.5,1.48,z,0.12,2.96,0.12,oak);
  block(7.8,0.46,2.8,1.15,0.74,3.2,'#dbd4bf');
  block(8.34,0.8,2.8,0.2,0.65,3.2,'#d5cbb6');
  block(5.8,0.28,2.8,1.35,0.4,1.85,'#bda78b');
  block(6,3.12,2.8,8.9,0.28,8.5,floor,roof);
  block(0,3.12,-4.2,19.6,0.28,6.2,floor,roof);
  block(-4,1.1,2.5,0.38,2.2,0.38,oak);
  for(let i=0;i<9;i++){
    const angle=i*2.4;
    const crown=new THREE.Mesh(new THREE.IcosahedronGeometry(1.25,1),new THREE.MeshStandardMaterial({color:i%2?'#79816a':'#899078',flatShading:true}));
    crown.position.set(-4+Math.cos(angle),2.7+0.5*Math.sin(i),2.5+Math.sin(angle));
    crown.scale.set(1.2,0.75,1);
    crown.castShadow=true;
    scene.add(crown);
  }
  function draw(){renderer.render(scene,camera);}
  function setView(top){
    camera.position.set(...(top?[0,38,0.01]:[-23,23,25]));
    orbit.enableRotate=!top;
    orbit.update();
    plan.setAttribute('aria-pressed',String(top));
    draw();
  }
  orbit.addEventListener('change',draw);
  cut.onclick=()=>{
    roof.visible=!roof.visible;
    cut.textContent=roof.visible?'Toiture fermée':'Toiture ouverte';
    cut.setAttribute('aria-pressed',String(!roof.visible));
    draw();
  };
  plan.onclick=()=>setView(plan.getAttribute('aria-pressed')!=='true');
  new ResizeObserver(()=>{
    const aspect=stage.clientWidth/stage.clientHeight;
    const halfWidth=Math.max(13,10*aspect);
    Object.assign(camera,{left:-halfWidth,right:halfWidth,top:halfWidth/aspect,bottom:-halfWidth/aspect});
    camera.updateProjectionMatrix();
    renderer.setSize(stage.clientWidth,stage.clientHeight,false);
    draw();
  }).observe(stage);
  setView(false);
}
const observer=new IntersectionObserver(entries=>{
  if(!entries.some(entry=>entry.isIntersecting)) return;
  observer.disconnect();
  try { mountHouse(); }
  catch { stage.textContent='La maquette 3D est indisponible sur cet appareil. La vue depuis le séjour se trouve juste en dessous.'; }
},{rootMargin:'400px'});
observer.observe(stage);
