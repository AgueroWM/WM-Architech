import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const section=document.querySelector('#atelier');
const el=id=>document.getElementById(id);
const controlsUI={volume:el('volume-slider'),roof:el('roof-slider'),hour:el('hour-slider')};
const state={volume:1,roof:1,hour:14,season:'summer',material:'cedar',view:'axon',floor:0,hotspot:-1};
const hotspotInfo=[
  ['01 / Structure porteuse','Une structure qui se lit.','Les poteaux et les poutres dessinent une trame lisible. Une fiche interactive permet d’expliquer un assemblage, une portée ou un choix de conception.'],
  ['02 / Cloisons shoji','La lumière devient matière.','Le papier diffuse la lumière, tandis que la trame de bois rythme les espaces. Faites varier l’heure pour observer l’ambiance de cette maquette.'],
  ['03 / L’engawa','Entre dedans et dehors.','Cette galerie périphérique accompagne la circulation et prolonge l’espace intérieur vers le jardin. Un volume devient plus facile à comprendre quand on peut le parcourir.']
];
let api;
function setRange(input){const min=Number(input.min);const p=(Number(input.value)-min)/(Number(input.max)-min)*100;input.style.setProperty('--range-fill',`${p}%`);}
function updateUI(){
  el('volume-value').textContent=`${Math.round(state.volume*100)} %`;
  el('roof-value').textContent=state.roof<.1?'Assemblé':state.roof>.9?'Ouvert':'En ouverture';
  const h=Math.floor(state.hour),m=Math.round((state.hour-h)*60);el('hour-value').textContent=`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
  controlsUI.volume.value=state.volume*100;controlsUI.roof.value=state.roof*100;controlsUI.hour.value=state.hour;
  Object.values(controlsUI).forEach(setRange);
  const sets=[['lab-view',state.view],['season',state.season],['material',state.material],['floor',String(state.floor)]];
  for(const [name,value]of sets){document.querySelectorAll(`[data-${name}]`).forEach(button=>{const active=button.getAttribute(`data-${name}`)===value;button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active));});}
  const mode=state.volume<.05?'Plan / RDC':state.view==='inside'?'Immersion intérieure':state.view==='free'?'Exploration libre':`Axonométrie / ${state.floor?'RDC + étage':'RDC'}`;
  el('lab-mode-label').textContent=mode;
  el('lab-guidance').textContent=state.view==='free'?'Glissez pour tourner · pincez ou défilez pour zoomer.':state.view==='inside'?'Un point de vue à hauteur de visiteur.':state.volume<.05?'Un même plan. Faites-le grandir avec le curseur.':'Déplacez le curseur pour passer du plan au volume.';
  section.dataset.labMode=state.view;section.dataset.volume=String(Math.round(state.volume*100));
}
function setView(view){
  state.view=view;
  if(view==='inside'){state.volume=1;state.roof=1;state.floor=0;}
  api?.modeChanged();updateUI();
}
controlsUI.volume.addEventListener('input',e=>{state.volume=Number(e.target.value)/100;if(state.view!=='axon'){state.view='axon';api?.modeChanged();}updateUI();});
controlsUI.roof.addEventListener('input',e=>{state.roof=Number(e.target.value)/100;if(state.view==='inside'){state.view='axon';api?.modeChanged();}updateUI();});
controlsUI.hour.addEventListener('input',e=>{state.hour=Number(e.target.value);updateUI();});
el('flat-view').addEventListener('click',()=>{state.volume=0;setView('axon');});
el('volume-view').addEventListener('click',()=>{state.volume=1;setView('axon');});
document.querySelectorAll('[data-lab-view]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.labView)));
document.querySelectorAll('[data-season]').forEach(b=>b.addEventListener('click',()=>{state.season=b.dataset.season;updateUI();}));
document.querySelectorAll('[data-material]').forEach(b=>b.addEventListener('click',()=>{state.material=b.dataset.material;api?.materialChanged();updateUI();}));
document.querySelectorAll('[data-floor]').forEach(b=>b.addEventListener('click',()=>{state.floor=Number(b.dataset.floor);if(state.floor)setView('axon');else updateUI();}));
function closeHotspot(){state.hotspot=-1;el('hotspot-card').hidden=true;document.querySelectorAll('[data-hotspot]').forEach(b=>b.classList.remove('active'));}
document.querySelectorAll('[data-hotspot]').forEach(b=>b.addEventListener('click',()=>{
  const index=Number(b.dataset.hotspot);if(state.hotspot===index){closeHotspot();return;}state.hotspot=index;
  const [indexText,title,description]=hotspotInfo[index];el('hotspot-index').textContent=indexText;el('hotspot-title').textContent=title;el('hotspot-description').textContent=description;el('hotspot-card').hidden=false;
  document.querySelectorAll('[data-hotspot]').forEach(button=>button.classList.toggle('active',button===b));
}));
el('close-hotspot').addEventListener('click',closeHotspot);
el('lab-reset').addEventListener('click',()=>{Object.assign(state,{volume:1,roof:1,hour:14,season:'summer',material:'cedar',view:'axon',floor:0});closeHotspot();api?.materialChanged();api?.modeChanged();updateUI();});
updateUI();

function woodTexture(){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=512;const c=canvas.getContext('2d');c.fillStyle='#ba976e';c.fillRect(0,0,256,512);
  for(let i=0;i<650;i++){const x=Math.random()*256;c.strokeStyle=`rgba(${Math.random()>.5?'72,48,26':'235,212,170'},${.03+Math.random()*.12})`;c.lineWidth=.4+Math.random();c.beginPath();c.moveTo(x,0);for(let y=0;y<=512;y+=16)c.lineTo(x+Math.sin(y*.02+i)*1.4,y);c.stroke();}
  for(let x=0;x<256;x+=32){c.fillStyle='#574d3322';c.fillRect(x,0,1,512);}
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=4;return texture;
}
function tatamiTexture(){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=512;const c=canvas.getContext('2d');c.fillStyle='#c7c19a';c.fillRect(0,0,256,512);
  for(let y=0;y<512;y+=3){c.strokeStyle=y%6?'#969d6944':'#efdfb255';c.beginPath();c.moveTo(0,y);c.lineTo(256,y);c.stroke();}
  c.fillStyle='#626d4d';c.fillRect(0,0,9,512);c.fillRect(247,0,9,512);
  for(let y=0;y<512;y+=8){c.fillStyle='#c5c19444';c.fillRect(2,y,5,2);c.fillRect(249,y,5,2);}
  const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
}
function initialize(){
  const host=el('lab-canvas');
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance',alpha:false});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;host.appendChild(renderer.domElement);
  const scene=new THREE.Scene();scene.background=new THREE.Color('#e9e7df');scene.fog=new THREE.Fog('#e9e7df',45,100);
  const camera=new THREE.PerspectiveCamera(40,1,.05,150);camera.position.set(15,16,20);camera.lookAt(0,0,0);
  const controls=new OrbitControls(camera,renderer.domElement);controls.enabled=false;controls.enableDamping=true;controls.dampingFactor=.08;controls.target.set(0,1,0);controls.minDistance=8;controls.maxDistance=42;controls.maxPolarAngle=Math.PI*.47;controls.enablePan=false;
  const hemi=new THREE.HemisphereLight('#fff8e3','#b4b5a5',2.4);scene.add(hemi);
  const sun=new THREE.DirectionalLight('#ffe7bb',3.5);sun.position.set(-6,14,8);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-15,right:15,top:15,bottom:-15,near:.5,far:60});sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.0002;sun.shadow.normalBias=.03;sun.shadow.radius=2;scene.add(sun);
  const warm=new THREE.PointLight('#ffbb70',0,15);warm.position.set(0,2.6,0);scene.add(warm);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(160,160),new THREE.MeshStandardMaterial({color:'#e5e4d9',roughness:1}));ground.rotation.x=-Math.PI/2;ground.position.y=-.28;ground.receiveShadow=true;scene.add(ground);
  const grid=new THREE.GridHelper(50,100,'#b3bcac','#d2d6c9');grid.position.y=-.265;grid.material.transparent=true;grid.material.opacity=.35;scene.add(grid);
  const root=new THREE.Group();scene.add(root);
  const planCanvas=document.createElement('canvas');planCanvas.width=1536;planCanvas.height=1264;
  const pc=planCanvas.getContext('2d');const factor=1536/17;const px=x=>(x+8.5)*factor;const pz=z=>(z+7)*factor;
  pc.strokeStyle='#4e6952';pc.fillStyle='#e6e5d9';pc.lineWidth=2;
  pc.fillRect(px(-6),pz(-4.5),12*factor,9*factor);pc.strokeRect(px(-6),pz(-4.5),12*factor,9*factor);
  const segment=(x1,z1,x2,z2,width=2)=>{pc.lineWidth=width;pc.beginPath();pc.moveTo(px(x1),pz(z1));pc.lineTo(px(x2),pz(z2));pc.stroke();};
  pc.fillStyle='#d5d9c7';pc.fillRect(px(-4.95),pz(-3.45),9.9*factor,6.9*factor);
  for(let x=-4.95;x<5;x+=2)segment(x,-3.45,x,3.45,1);
  for(const z of [-3.45,-1.15,1.15,3.45])segment(-4.95,z,4.95,z,1);
  pc.fillStyle='#4e6952';
  for(const x of [-5,-2.5,0,2.5,5])for(const z of [-3.5,3.5])pc.fillRect(px(x-.1),pz(z-.1),.2*factor,.2*factor);
  for(const z of [-3.5,3.5]){segment(-5,z,5,z,4);segment(-5,z-.08,5,z-.08,1);}
  segment(-5,-3.5,-5,3.5,4);segment(5,-3.5,5,3.5,4);
  segment(-5,-3.35,5,-3.35,1);segment(-4.85,-3.5,-4.85,3.5,1);
  for(let x=-5;x<=5;x+=.33)segment(x,-3.5,x,-3.35,1);
  for(let z=-3.5;z<3.5;z+=.33)segment(-5,z,-4.85,z,1);
  segment(1.2,-.7,3,-.7,4);segment(3.75,-.7,4.95,-.7,4);
  pc.strokeRect(px(-1.7),pz(-.2),2.4*factor,1.35*factor);
  for(const x of [-1.15,.15])for(const z of [-.65,1.65])pc.strokeRect(px(x-.35),pz(z-.32),.7*factor,.64*factor);
  pc.strokeRect(px(2.2),pz(-3.1),1.7*factor,.6*factor);
  pc.font='22px Courier New';pc.textAlign='center';pc.fillStyle='#4e6952';
  pc.fillText('SALLE DES HÔTES',px(-.5),pz(2.65));pc.fillText('CABINET',px(3),pz(-1.8));pc.fillText('ENGAWA',px(0),pz(4.17));
  for(let x=-5.8;x<6;x+=.3)segment(x,3.55,x,4.4,1);
  segment(-6,5.7,6,5.7,1);segment(-7,-4.5,-7,4.5,1);
  for(const x of [-6,6]){segment(x,4.8,x,6.1,1);segment(x-.12,5.57,x+.12,5.83,2);}
  for(const z of [-4.5,4.5]){segment(-7.3,z,-6.5,z,1);segment(-7.12,z-.12,-6.88,z+.12,2);}
  pc.fillText('12,00 m',px(0),pz(6.2));pc.save();pc.translate(px(-7.4),pz(0));pc.rotate(-Math.PI/2);pc.fillText('9,00 m',0,0);pc.restore();
  const planTexture=new THREE.CanvasTexture(planCanvas);planTexture.colorSpace=THREE.SRGBColorSpace;planTexture.anisotropy=4;
  const planMaterial=new THREE.MeshBasicMaterial({map:planTexture,transparent:true,depthWrite:false});
  const flatPlan=new THREE.Mesh(new THREE.PlaneGeometry(17,14),planMaterial);flatPlan.rotation.x=-Math.PI/2;flatPlan.position.y=.04;scene.add(flatPlan);
  const woodMap=woodTexture();const straw=tatamiTexture();
  const wood=new THREE.MeshStandardMaterial({color:'#c6ad8f',map:woodMap,roughness:.74});
  const paleWood=new THREE.MeshStandardMaterial({color:'#e0cbb0',map:woodMap,roughness:.85});
  const wall=new THREE.MeshStandardMaterial({color:'#ece5ce',roughness:.97,side:THREE.DoubleSide});
  const black=new THREE.MeshStandardMaterial({color:'#333a30',roughness:.8});
  const stone=new THREE.MeshStandardMaterial({color:'#929988',roughness:1});
  const mats=new THREE.MeshStandardMaterial({map:straw,roughness:1});
  const moss=new THREE.MeshStandardMaterial({color:'#7d8f62',roughness:1});
  const geometryCache=new Map();
  function box(parent,w,h,d,x,y,z,material,edges=false){
    const key=`${w},${h},${d}`;let geometry=geometryCache.get(key);if(!geometry){geometry=new THREE.BoxGeometry(w,h,d);geometryCache.set(key,geometry);}
    const mesh=new THREE.Mesh(geometry,material);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);
    if(edges){const lines=new THREE.LineSegments(new THREE.EdgesGeometry(geometry),new THREE.LineBasicMaterial({color:'#747e66',transparent:true,opacity:.22}));mesh.add(lines);}
    return mesh;
  }
  function cylinder(parent,r1,r2,h,x,y,z,material,segments=20){const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,segments),material);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
  function sphere(parent,r,x,y,z,material){const mesh=new THREE.Mesh(new THREE.SphereGeometry(r,14,10),material);mesh.position.set(x,y,z);mesh.castShadow=true;parent.add(mesh);return mesh;}
  function shoji(parent,x,z,width,rotation=0){
    const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=rotation;parent.add(g);
    box(g,width,2.6,.055,0,1.8,0,wall);
    for(let i=0;i<=4;i++)box(g,.035,2.7,.1,-width/2+i*width/4,1.8,0,wood);
    for(let i=0;i<=7;i++)box(g,width,.027,.09,0,.45+i*.385,0,wood);
    box(g,width,.13,.14,0,.39,0,wood);box(g,width,.1,.14,0,3.18,0,wood);
  }
  const levels=[];
  function makeFloor(isUpper=false){
    const level=new THREE.Group();root.add(level);levels.push(level);
    box(level,12,.24,9,0,0,0,wood,true);
    box(level,14,.12,11,0,-.19,0,stone,true);
    // The encircling timber gallery and its individual floorboards.
    for(let i=0;i<39;i++)box(level,.27,.07,1.05,-5.7+i*.3,.16,4,wood);
    for(let i=0;i<39;i++)box(level,.27,.07,1.05,-5.7+i*.3,.16,-4,wood);
    for(let z=-2.8;z<=2.8;z+=.3){box(level,1.08,.07,.27,-5.4,.16,z,wood);box(level,1.08,.07,.27,5.4,.16,z,wood);}
    for(let x=-4;x<=4;x+=2)for(let z=-2.7;z<=2.7;z+=2.7)box(level,1.96,.05,2.63,x,.16,z,mats,true);
    for(const x of [-5,-2.5,0,2.5,5])for(const z of [-3.5,3.5])box(level,.17,3.3,.17,x,1.78,z,wood,true);
    for(const x of [-5,5])for(const z of [-1.2,1.2])box(level,.17,3.3,.17,x,1.78,z,wood);
    for(const z of [-3.5,3.5]){box(level,10.4,.25,.23,0,3.4,z,wood,true);box(level,10.4,.1,.17,0,3.06,z,wood);}
    for(const x of [-5,5])box(level,.23,.25,7.2,x,3.4,0,wood,true);
    for(let x=-3.75;x<5;x+=2.5)shoji(level,x,-3.45,2.38);
    for(const z of [-2.3,0,2.3])shoji(level,-4.96,z,2.1,Math.PI/2);
    // Rear study and an open sliding partition define circulation through the pavilion.
    box(level,3.5,.12,2.6,2.9,.26,-2,wood);
    shoji(level,2.1,-.68,1.7);shoji(level,4.3,-.68,1.1);
    box(level,1.7,.12,.6,3,1,-2.8,wood);for(const x of [2.3,3.7])box(level,.07,.8,.45,x,.59,-2.8,wood);
    const table=new THREE.Group();level.add(table);table.position.set(-.5,0,.5);
    box(table,2.4,.12,1.35,0,.76,0,wood,true);for(const x of [-.9,.9])for(const z of [-.43,.43])box(table,.09,.55,.09,x,.43,z,wood);
    for(const z of [-1.15,1.15])for(const x of [-.65,.65]){const cushion=box(table,.72,.13,.65,x,.27,z,new THREE.MeshStandardMaterial({color:isUpper?'#918563':'#879278',roughness:1}));cushion.rotation.y=.05;}
    const pot=sphere(table,.19,.1,.97,0,black);pot.scale.set(1,.65,1);cylinder(table,.12,.1,.08,.1,1.08,0,black);
    cylinder(table,.04,.055,.08,-.35,.87,.1,paleWood);cylinder(table,.04,.055,.08,.5,.87,-.1,paleWood);
    // Alcove, a hanging scroll, and a small ikebana arrangement.
    box(level,1.8,.15,1.1,-3.6,.28,-2.7,wood);box(level,.62,1.25,.025,-3.6,1.8,-3.38,paleWood);box(level,.03,.9,.03,-3.58,1.83,-3.35,black);
    cylinder(level,.1,.13,.26,-3.7,.52,-2.8,black);const branch=cylinder(level,.012,.018,.7,-3.7,.95,-2.8,wood,8);branch.rotation.z=-.3;sphere(level,.11,-3.84,1.25,-2.8,moss);
    // Three low steps keep the front entrance visibly open.
    for(let s=0;s<3;s++)box(level,2.6,.12, .52,2.5,-.12-s*.1,4.65+s*.45,stone,true);
    return level;
  }
  const lower=makeFloor(false);const upper=makeFloor(true);upper.position.y=7.6;upper.visible=false;
  // Each level is static: combine parts by material to reduce draw calls on phones.
  for(const level of levels){
    level.updateWorldMatrix(true,true);const inverse=new THREE.Matrix4().copy(level.matrixWorld).invert();const batches=new Map();const originals=[];
    level.traverse(object=>{if(!object.isMesh)return;const matrix=new THREE.Matrix4().multiplyMatrices(inverse,object.matrixWorld);const geometry=object.geometry.clone().applyMatrix4(matrix);if(!batches.has(object.material))batches.set(object.material,[]);batches.get(object.material).push(geometry);originals.push(object);});
    for(const object of originals)object.removeFromParent();
    for(const [material,geometries]of batches){const merged=mergeGeometries(geometries,false);if(merged){const mesh=new THREE.Mesh(merged,material);mesh.castShadow=true;mesh.receiveShadow=true;level.add(mesh);}geometries.forEach(g=>g.dispose());}
  }
  const ceiling=new THREE.Group();root.add(ceiling);box(ceiling,10.1,.07,7.1,0,3.55,0,paleWood);
  for(let x=-4.8;x<=4.8;x+=.48)box(ceiling,.07,.14,7.1,x,3.46,0,wood);
  ceiling.visible=false;
  const roof=new THREE.Group();root.add(roof);
  const roofMaterial=new THREE.MeshStandardMaterial({color:'#4e6257',roughness:.8,side:THREE.DoubleSide,transparent:true});
  const roofVertices=[];const roofUV=[];const seams=[];
  function point(side,u,v){
    const corners=[[-7,-5.5],[7,-5.5],[7,5.5],[-7,5.5]];const p=corners[side],q=corners[(side+1)%4];
    return new THREE.Vector3((p[0]+(q[0]-p[0])*u)*v,1.9*(1-v)+Math.pow(v,6)*.48,(p[1]+(q[1]-p[1])*u)*v);
  }
  for(let side=0;side<4;side++){
    for(let u=0;u<24;u++)for(let v=0;v<12;v++){
      const a=point(side,u/24,v/12),b=point(side,(u+1)/24,v/12),c=point(side,u/24,(v+1)/12),d=point(side,(u+1)/24,(v+1)/12);
      for(const p of [a,c,b,b,c,d])roofVertices.push(p.x,p.y,p.z);
    }
    for(let u=0;u<=24;u++)for(let v=0;v<12;v++){const p=point(side,u/24,v/12),q=point(side,u/24,(v+1)/12);seams.push(p.x,p.y+.015,p.z,q.x,q.y+.015,q.z);}
  }
  const roofGeometry=new THREE.BufferGeometry();roofGeometry.setAttribute('position',new THREE.Float32BufferAttribute(roofVertices,3));roofGeometry.computeVertexNormals();roof.add(new THREE.Mesh(roofGeometry,roofMaterial));
  const seamGeometry=new THREE.BufferGeometry();seamGeometry.setAttribute('position',new THREE.Float32BufferAttribute(seams,3));const seamMaterial=new THREE.LineBasicMaterial({color:'#a6b2a2',transparent:true,opacity:.35});roof.add(new THREE.LineSegments(seamGeometry,seamMaterial));
  for(const x of [-5,5])box(roof,.3,.12,7.3,x,-.1,0,wood);for(const z of [-3.5,3.5])box(roof,10.3,.12,.3,0,-.1,z,wood);
  // A small planted court gives the axonometric model a quiet architectural setting.
  const court=new THREE.Group();root.add(court);box(court,2.3,.06,6.8,7.8,-.14,-.5,moss);
  for(let i=0;i<5;i++){const rock=sphere(court,.3+Math.sin(i*3)*.1,7.6+Math.cos(i*4)*.5,.02,-2.4+i*1.1,stone);rock.scale.set(1.2,.6,.7);}
  const trunk=cylinder(court,.05,.12,1.8,7.8,.8,-2.2,wood,10);trunk.rotation.z=.15;
  for(let i=0;i<5;i++){const leaf=sphere(court,.55,7.9+Math.sin(i*1.7)*.6,1.4+i*.2,-2.2+Math.cos(i*2)*.45,moss);leaf.scale.y=.45;}
  // Floorplan linework and dimensional ticks remain visible in the flat state.
  const drawing=new THREE.Group();scene.add(drawing);const lineMaterial=new THREE.LineBasicMaterial({color:'#607b62',transparent:true,opacity:.65});
  function line(points){const g=new THREE.BufferGeometry().setFromPoints(points.map(p=>new THREE.Vector3(...p)));drawing.add(new THREE.Line(g,lineMaterial));}
  line([[-6,.035,-4.5],[6,.035,-4.5],[6,.035,4.5],[-6,.035,4.5],[-6,.035,-4.5]]);
  line([[-6,.03,6.7],[6,.03,6.7]]);line([[-7.5,.03,-4.5],[-7.5,.03,4.5]]);
  for(const x of [-6,6])line([[x-.13,.03,6.4],[x+.13,.03,7]]);
  for(const z of [-4.5,4.5])line([[-7.8,.03,z-.13],[-7.2,.03,z+.13]]);
  const hotspotPositions=[new THREE.Vector3(5,2.6,3.5),new THREE.Vector3(-3,1.8,-3.5),new THREE.Vector3(4.7,.3,4)];
  const hotspotButtons=[...document.querySelectorAll('[data-hotspot]')];const projected=new THREE.Vector3();
  const axonEye=new THREE.Vector3(15,15,19),insideEye=new THREE.Vector3(3.8,1.7,3.2),insideTarget=new THREE.Vector3(-1.6,1.35,-2.8),cameraTarget=new THREE.Vector3(0,.7,0),wantEye=new THREE.Vector3(),wantTarget=new THREE.Vector3();
  const pale=new THREE.Color('#e9e7df'),night=new THREE.Color('#172a34');
  let modeNeedsReset=false;let active=true;let volume=state.volume,opening=state.roof;let sampleFrames=0,sampleTime=0;const timer=new THREE.Timer();timer.connect(document);
  const colorPresets={cedar:'#c6ad8f',oak:'#edcc96',dark:'#403d31'};
  function resize(){const w=host.clientWidth,h=host.clientHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();}
  new ResizeObserver(resize).observe(host);resize();
  const activeObserver=new IntersectionObserver(entries=>{active=entries[0].isIntersecting;if(!active){sampleFrames=0;sampleTime=0;}},{rootMargin:'80px'});activeObserver.observe(host);
  function modeChanged(){modeNeedsReset=true;controls.enabled=state.view==='free';renderer.domElement.style.touchAction=controls.enabled?'none':'pan-y';}
  function materialChanged(){wood.color.set(colorPresets[state.material]);}
  renderer.setAnimationLoop(()=>{
    timer.update();const delta=timer.getDelta();const dt=Math.min(delta,.05);if(!active||document.hidden)return;
    const quiet=matchMedia('(prefers-reduced-motion: reduce)').matches||document.body.classList.contains('reduced-motion');
    volume=quiet?state.volume:THREE.MathUtils.damp(volume,state.volume,7,dt);opening=quiet?state.roof:THREE.MathUtils.damp(opening,state.roof,6,dt);
    root.scale.y=Math.max(.002,volume);root.visible=volume>.025;
    planMaterial.opacity=1-THREE.MathUtils.smoothstep(volume,.03,.3);flatPlan.visible=volume<.3;
    drawing.visible=volume>.2;ceiling.visible=state.view==='inside';
    upper.visible=state.floor===1;upper.position.y=3.8+opening*3.8;
    roof.position.y=(state.floor===1?7.5+opening*3.8:3.6)+opening*3.6;
    roof.visible=opening<.97&&state.view!=='inside'&&volume>.1;roofMaterial.opacity=1-THREE.MathUtils.smoothstep(opening,.65,1);seamMaterial.opacity=.35*roofMaterial.opacity;
    const angle=(state.hour-6)/16*Math.PI;const daylight=Math.max(0,Math.sin((state.hour-6)/14*Math.PI));const isNight=state.hour>=20;const summer=state.season==='summer';
    sun.position.set(Math.cos(angle)*15,Math.max(1,Math.sin(angle)*(summer?18:8)),Math.sin(angle*.8)*12);sun.intensity=isNight?.06:daylight*(summer?3.6:2.6);sun.color.set(state.hour>17?'#ffc891':'#ffefd4');hemi.intensity=isNight?.45:1.4+daylight*.7;warm.intensity=isNight?75:state.hour>18?30:0;
    const atmosphere=THREE.MathUtils.smoothstep(state.hour,18,22);scene.background.copy(pale).lerp(night,atmosphere);scene.fog.color.copy(scene.background);
    if(state.view==='free'){
      if(modeNeedsReset){camera.position.copy(axonEye);controls.target.set(0,1,0);modeNeedsReset=false;}controls.update(dt);
    }else{
      const morph=THREE.MathUtils.smoothstep(volume,0,1);
      const mobile=host.clientWidth<500;
      wantEye.set(0,28,.03).lerp(axonEye,morph);wantTarget.set(0,.7*morph,0);
      if(mobile){wantEye.multiplyScalar(1.25);}
      if(state.floor===1&&morph>.5){wantEye.y+=4;wantTarget.y+=2;}
      if(state.view==='inside'){wantEye.copy(insideEye);wantTarget.copy(insideTarget);}
      const factor=quiet?1:1-Math.exp(-4.5*dt);camera.position.lerp(wantEye,factor);cameraTarget.lerp(wantTarget,factor);camera.lookAt(cameraTarget);modeNeedsReset=false;
    }
    camera.updateMatrixWorld();
    for(let i=0;i<hotspotButtons.length;i++){
      projected.copy(hotspotPositions[i]);projected.y*=volume;projected.project(camera);
      const visible=state.view!=='inside'&&opening>.7&&volume>.1&&projected.z>-1&&projected.z<1&&Math.abs(projected.x)<.96&&Math.abs(projected.y)<.88;
      const b=hotspotButtons[i];b.style.display=visible?'block':'none';b.style.left=`${(projected.x*.5+.5)*host.clientWidth}px`;b.style.top=`${(-projected.y*.5+.5)*host.clientHeight}px`;
    }
    lineMaterial.opacity=THREE.MathUtils.lerp(.95,.3,volume);
    renderer.render(scene,camera);sampleFrames++;sampleTime+=delta;
    if(sampleTime>=1){el('lab-fps').textContent=String(Math.round(sampleFrames/sampleTime));sampleFrames=0;sampleTime=0;}
  });
  el('lab-loading').hidden=true;
  return {modeChanged,materialChanged};
}
let started=false;
const startObserver=new IntersectionObserver(entries=>{
  if(started||!entries.some(e=>e.isIntersecting))return;started=true;startObserver.disconnect();
  try{api=initialize();}catch(error){console.error('Atelier initialization failed',error);el('lab-loading').textContent='L’atelier 3D ne peut pas démarrer sur cet appareil.';}
},{rootMargin:'300px'});startObserver.observe(section);
