import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import './atelier.js';

const $ = (s) => document.querySelector(s);
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
let quiet = reducedQuery.matches;
let fullInspection = false;
let hovered = false;
let ready = false;
const chapters = [
  {label:'La première impression', title:'Vous dessinez<br>des espaces.<br><em>Faites-les vivre.</em>', text:'Des sites web 3D qui donnent à vos futurs clients une nouvelle façon de découvrir votre architecture.', caption:'Le pavillon, entre matière et silence.', pos:[11,7.2,15.8], target:[-2.8,3.4,0]},
  {label:'Faire ressentir', title:'La lumière.<br>La matière.<br><em>Une présence.</em>', text:'Un rendu montre une image. Une expérience révèle les volumes, les ambiances et tout ce qui donne sa présence à votre projet.', caption:'Une lumière se comprend en changeant de regard.', pos:[-10.5,5.4,13], target:[-2.3,3.9,0]},
  {label:'Inviter à explorer', title:'Tout votre<br>savoir-faire.<br><em>À découvrir.</em>', text:'Laissez vos visiteurs explorer vos projets, découvrir leurs lignes et comprendre la précision de votre travail.', caption:'Du volume à la ligne. L’intention se dévoile.', pos:[9,9.8,10.8], target:[-2.4,3.4,0]},
  {label:'Créer la préférence', title:'Une signature<br>qui se voit.<br><em>Et qui se retient.</em>', text:'Votre site devient le prolongement de votre démarche : une présence singulière, à la hauteur des espaces que vous concevez.', caption:'Chaque détail participe à une même intention.', pos:[-11.8,7.8,-12], target:[-2.8,3.9,0]},
  {label:'La rencontre', title:'Un autre regard.<br>Une première<br><em>rencontre.</em>', text:'Architectes, designers d’intérieur, concepteurs : imaginons une expérience qui donne envie de découvrir vos projets. Et de vous rencontrer.', caption:'Tout commence par un nouveau point de vue.', pos:[11.5,6,17.8], target:[-2.6,3.4,0]},
];
let currentChapter = 0;
let desiredChapter = 0;
let copyTimer;
const journey = $('.journey');
window.addEventListener('scroll',()=>$('.header').classList.toggle('scrolled',scrollY>journey.offsetHeight-innerHeight*.7),{passive:true});
const buttons = [...document.querySelectorAll('.view-selector [data-view]')];
const motionButton = $('#motion');

function syncMotion() {
  document.body.classList.toggle('reduced-motion', quiet);
  motionButton.setAttribute('aria-pressed', String(quiet));
  motionButton.querySelector('span').textContent = quiet ? 'OFF' : 'ON';
}
syncMotion();
motionButton.addEventListener('click', () => { quiet = !quiet; syncMotion(); });
reducedQuery.addEventListener('change', (e) => { quiet=e.matches; syncMotion(); });

function goTo(index) {
  const span = journey.offsetHeight - innerHeight;
  window.scrollTo({top:journey.offsetTop + (index / 4) * span, behavior:quiet?'instant':'smooth'});
}
buttons.forEach((button) => button.addEventListener('click', () => goTo(Number(button.dataset.view))));
$('#discover').addEventListener('click', () => { if(desiredChapter===4) openContact(); else $('#seuil').scrollIntoView({behavior:quiet?'instant':'smooth'}); });
$('#next').addEventListener('click', () => { if(desiredChapter===4) $('#approche').scrollIntoView({behavior:quiet?'instant':'smooth'}); else goTo(desiredChapter+1); });
function changeChapter(index) {
  if(index === desiredChapter) return;
  desiredChapter=index;
  buttons.forEach((b,i)=>{b.classList.toggle('active',i===index);if(i===index)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');});
  $('#view-progress').style.top=`${index*20}%`;
  $('.hero-copy').classList.add('changing');
  clearTimeout(copyTimer);
  copyTimer=setTimeout(()=>{
    const chapter=chapters[index];
    $('#chapter-number').textContent=String(index+1).padStart(2,'0');
    $('#chapter-label').textContent=chapter.label;
    $('#chapter-title').innerHTML=chapter.title;
    $('#chapter-description').textContent=chapter.text;
    $('#view-caption').textContent=chapter.caption;
    $('#discover').innerHTML=index===4?'Imaginons votre expérience <span>↗</span>':'Du plan à l’espace <span>↘</span>';
    $('.hero-copy').classList.remove('changing');
    currentChapter=index;
  },quiet?0:180);
}

$('#inspect').addEventListener('click',()=>{
  fullInspection=!fullInspection;
  $('#inspect').setAttribute('aria-pressed',String(fullInspection));
  $('#inspect').innerHTML=fullInspection?'Retrouver la matière <span>⌖</span>':'Révéler la structure <span>⌖</span>';
});

// Le brief est enregistré sur l'appareil, sans envoi réseau.
const dialog=$('#contact-dialog');
function openContact(){dialog.showModal();}
document.querySelectorAll('[data-contact]').forEach(b=>b.addEventListener('click',openContact));
$('.dialog-close').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
$('#brief-form').addEventListener('submit',e=>{
  e.preventDefault();
  const data=new FormData(e.currentTarget);
  const text=`MON PROJET D’EXPÉRIENCE WEB 3D\n\nActivité : ${data.get('activity')}\n\nMon projet :\n${data.get('project')}\n`;
  const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='mon-projet-web-3d.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting)e.target.classList.add('in-view');}),{threshold:.15});observer.observe($('#approche'));

// A quiet, locally synthesized soundscape; audio starts only after a click.
let audioContext, master, soundOn=false;
$('#sound').addEventListener('click',async()=>{
  try {
    if(!audioContext){
      audioContext=new AudioContext();master=audioContext.createGain();master.gain.value=0;master.connect(audioContext.destination);
      for(const frequency of [110,164.81,220,277.18]){
        const oscillator=audioContext.createOscillator();const gain=audioContext.createGain();oscillator.type='sine';oscillator.frequency.value=frequency;gain.gain.value=.018;oscillator.connect(gain);gain.connect(master);oscillator.start();
      }
      const length=audioContext.sampleRate*4;const buffer=audioContext.createBuffer(1,length,audioContext.sampleRate);const samples=buffer.getChannelData(0);let last=0;
      for(let i=0;i<length;i++){last=(last+(Math.random()*2-1)*.015)/1.015;samples[i]=last;}
      const source=audioContext.createBufferSource();source.buffer=buffer;source.loop=true;const filter=audioContext.createBiquadFilter();filter.type='lowpass';filter.frequency.value=350;source.connect(filter);filter.connect(master);source.start();
    }
    await audioContext.resume();soundOn=!soundOn;master.gain.setTargetAtTime(soundOn?.5:0,audioContext.currentTime,.6);
    $('#sound').setAttribute('aria-pressed',String(soundOn));$('#sound').setAttribute('aria-label',soundOn?'Désactiver l’ambiance sonore':'Activer l’ambiance sonore');$('#sound>span').textContent=soundOn?'Son activé':'Son désactivé';
  }catch {$('#sound>span').textContent='Son indisponible';}
});
document.addEventListener('visibilitychange',()=>{if(audioContext&&master)master.gain.setTargetAtTime(document.hidden?0:soundOn?.5:0,audioContext.currentTime,.2);});

function sceneFailure(error){console.error('Scene initialization failed:',error);$('#loader').classList.add('done');$('#scene-error').hidden=false;}
async function buildScene(){
  const host=$('#stage');
  const mobile=()=>innerWidth<=700;
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,mobile()?1.5:1.7));renderer.setSize(host.clientWidth,host.clientHeight);
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  host.appendChild(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();sceneFailure('WebGL context lost');});
  const scene=new THREE.Scene();scene.background=new THREE.Color('#193247');scene.fog=new THREE.FogExp2('#193247',.016);
  const camera=new THREE.PerspectiveCamera(41,host.clientWidth/host.clientHeight,.1,220);
  const environment=new RoomEnvironment();const pmrem=new THREE.PMREMGenerator(renderer);const environmentTarget=pmrem.fromScene(environment,.08);scene.environment=environmentTarget.texture;scene.environmentIntensity=.22;environment.dispose();pmrem.dispose();
  scene.add(new THREE.HemisphereLight('#c1dfef','#1c2a38',2.0));
  const key=new THREE.DirectionalLight('#e4e6ed',2.4);key.position.set(-9,14,10);scene.add(key);
  const rim=new THREE.DirectionalLight('#79b7d8',2.8);rim.position.set(8,8,-10);scene.add(rim);
  const amber=new THREE.PointLight('#ffb56a',150,18);amber.position.set(2,3,4);scene.add(amber);

  const sky=new THREE.Mesh(new THREE.SphereGeometry(180,32,20),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{},vertexShader:'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec3 vP;void main(){float h=normalize(vP).y;vec3 c=mix(vec3(.065,.115,.16),vec3(.012,.029,.055),smoothstep(-.02,.65,h));gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'}));scene.add(sky);

  // Restrained, layered mountain silhouettes establish scale without enclosing the scene.
  for(let layer=0;layer<3;layer++){
    const coords=[];const z=-100-layer*15;
    const height=x=>Math.sin(x*.025+layer*1.8)*1.2+Math.sin(x*.055)*.45;
    for(let i=0;i<260;i++){
      const x=-260+i*2;const h=height(x);
      coords.push(x,-8,z,x,h,z,x+2,-8,z);
      coords.push(x,h,z,x+2,height(x+2),z,x+2,-8,z);
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
    const mountains=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:['#263d4b','#2b4250','#304655'][layer],fog:false,side:THREE.DoubleSide}));scene.add(mountains);
  }
  const waterUniform={value:0};
  const water=new Reflector(new THREE.PlaneGeometry(350,350),{textureWidth:mobile()?512:1024,textureHeight:mobile()?512:1024,clipBias:.002,color:0x8099ac,shader:{
    uniforms:{color:{value:new THREE.Color(0x8099ac)},tDiffuse:{value:null},textureMatrix:{value:new THREE.Matrix4()},uTime:waterUniform},
    vertexShader:'uniform mat4 textureMatrix;varying vec4 vUv;varying vec3 vWorld;void main(){vUv=textureMatrix*vec4(position,1.);vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform sampler2D tDiffuse;uniform vec3 color;uniform float uTime;varying vec4 vUv;varying vec3 vWorld;
    void main(){vec4 uv=vUv;float ripple=sin(vWorld.x*2.7+uTime*.24)*sin(vWorld.z*5.2-uTime*.4);uv.x+=ripple*.0008*uv.w;uv.y+=sin(vWorld.z*8.+uTime*.4)*.0007*uv.w;vec3 reflection=texture2DProj(tDiffuse,uv).rgb;float fade=1.-exp(-length(vWorld.xz)*.022);vec3 water=mix(reflection*.42+vec3(.008,.018,.03),vec3(.035,.065,.095),fade);gl_FragColor=vec4(water,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`
  }});water.rotation.x=-Math.PI/2;water.position.y=-.05;scene.add(water);

  const snowCount=mobile()?450:1000;const snowArray=new Float32Array(snowCount*3);const snowSpeeds=new Float32Array(snowCount);
  for(let i=0;i<snowCount;i++){snowArray[i*3]=(Math.random()-.5)*50;snowArray[i*3+1]=Math.random()*27;snowArray[i*3+2]=(Math.random()-.5)*40;snowSpeeds[i]=.15+Math.random()*.35;}
  const snowGeometry=new THREE.BufferGeometry();snowGeometry.setAttribute('position',new THREE.BufferAttribute(snowArray,3));
  const snow=new THREE.Points(snowGeometry,new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{},vertexShader:'void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(36./-p.z,.8,2.7);gl_Position=projectionMatrix*p;}',fragmentShader:'void main(){float d=length(gl_PointCoord-.5);float a=(1.-smoothstep(.1,.5,d))*.5;gl_FragColor=vec4(.78,.89,.96,a);}'}));scene.add(snow);

  const shared={center:{value:new THREE.Vector2(.5,.5)},resolution:{value:new THREE.Vector2(host.clientWidth*renderer.getPixelRatio(),host.clientHeight*renderer.getPixelRatio())},radius:{value:86*renderer.getPixelRatio()},hover:{value:0},full:{value:0}};
  const wireMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,depthTest:true,uniforms:shared,vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform vec2 center;uniform vec2 resolution;uniform float radius;uniform float hover;uniform float full;void main(){float d=length(gl_FragCoord.xy-center*resolution);float mask=(1.-smoothstep(radius*.65,radius,d))*hover;float a=max(mask,full*.62);if(a<.01)discard;gl_FragColor=vec4(.42,.83,1.,a*.8);}'});

  const gltf=await new GLTFLoader().loadAsync('/assets/pavilion.glb',event=>{
    const percent=event.total?Math.round(event.loaded/event.total*100):Math.min(90,Math.round(event.loaded/8035140*100));
    $('#load-progress').style.width=percent+'%';$('#load-status').textContent=`Chargement de la scène 3D · ${percent} %`;
  });
  const model=gltf.scene;
  const bounds=new THREE.Box3().setFromObject(model);const size=bounds.getSize(new THREE.Vector3());const center=bounds.getCenter(new THREE.Vector3());
  model.position.set(-center.x,-bounds.min.y,-center.z);const scale=8/size.y;
  const building=new THREE.Group();building.add(model);building.scale.setScalar(scale);scene.add(building);
  const pickable=[];const wireGroup=new THREE.Group();model.add(wireGroup);
  const sourceMeshes=[];model.traverse(obj=>{if(obj.isMesh)sourceMeshes.push(obj);});
  for(const mesh of sourceMeshes){
    pickable.push(mesh);
    const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    for(const material of materials){
      material.roughness=.88;material.metalness=0;
      material.onBeforeCompile=shader=>{
        shader.uniforms.uInspectCenter=shared.center;shader.uniforms.uResolution=shared.resolution;shader.uniforms.uRadius=shared.radius;shader.uniforms.uHover=shared.hover;shader.uniforms.uFull=shared.full;
        shader.fragmentShader='uniform vec2 uInspectCenter;uniform vec2 uResolution;uniform float uRadius;uniform float uHover;uniform float uFull;\n'+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`#include <opaque_fragment>
          float inspectDistance=length(gl_FragCoord.xy-uInspectCenter*uResolution);
          float inspectMask=max((1.-smoothstep(uRadius*.65,uRadius,inspectDistance))*uHover,uFull*.7);
          gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.018,.065,.11),inspectMask*.88);`);
      };
    }
    const edges=new THREE.LineSegments(new THREE.WireframeGeometry(mesh.geometry),wireMaterial);edges.position.copy(mesh.position);edges.quaternion.copy(mesh.quaternion);edges.scale.copy(mesh.scale).multiplyScalar(1.0004);mesh.parent.add(edges);
  }
  building.updateMatrixWorld(true);
  const pointer=new THREE.Vector2(2,2);const mouse=new THREE.Vector2();const smoothMouse=new THREE.Vector2();const raycaster=new THREE.Raycaster();let pointerDirty=false;let overCanvas=false;
  window.addEventListener('pointermove',event=>{
    mouse.set(event.clientX/innerWidth-.5,event.clientY/innerHeight-.5);
    const rect=renderer.domElement.getBoundingClientRect();const x=(event.clientX-rect.left)/rect.width;const y=(event.clientY-rect.top)/rect.height;
    pointer.set(x*2-1,-y*2+1);shared.center.value.set(x,1-y);pointerDirty=true;
    overCanvas=event.target===renderer.domElement;
    $('#inspect-cursor').style.transform=`translate(${event.clientX-rect.left}px,${event.clientY-rect.top}px)`;
  },{passive:true});
  window.addEventListener('pointerout',event=>{if(!event.relatedTarget){hovered=false;overCanvas=false;$('#inspect-cursor').classList.remove('visible');}});

  const eye=new THREE.Vector3();const target=new THREE.Vector3();const desiredEye=new THREE.Vector3();const desiredTarget=new THREE.Vector3();const a=new THREE.Vector3();const b=new THREE.Vector3();const sphericalA=new THREE.Spherical();const sphericalB=new THREE.Spherical();const sphericalPose=new THREE.Spherical();let positionProgress=0;
  function resize(){
    renderer.setPixelRatio(Math.min(devicePixelRatio,mobile()?1.5:1.7));renderer.setSize(host.clientWidth,host.clientHeight);camera.aspect=host.clientWidth/host.clientHeight;camera.fov=mobile()?46:41;camera.updateProjectionMatrix();shared.resolution.value.set(host.clientWidth*renderer.getPixelRatio(),host.clientHeight*renderer.getPixelRatio());shared.radius.value=86*renderer.getPixelRatio();
  }
  resize();
  window.addEventListener('resize',resize);
  const timer=new THREE.Timer();timer.connect(document);
  function getPose(index,property,out){
    out.fromArray(chapters[index][property]);
    const pose=chapters[index].pos;
    const distance=Math.hypot(pose[0],pose[2]);
    if(property==='pos') { const factor=Math.max(1,20/distance);out.x*=factor;out.z*=factor; }
    else { out.x=-pose[2]/distance*3.25;out.z=pose[0]/distance*3.25; }
    if(mobile()){
      if(property==='pos'){out.x*=1.6;out.z*=1.6;out.y+=3;}
      else {out.x=0;out.y=1.8;}
    }
    return out;
  }
  getPose(0,'pos',eye);getPose(0,'target',target);
  let frameCount=0;
  renderer.setAnimationLoop(()=>{
    timer.update();const dt=Math.min(timer.getDelta(),.05);const time=timer.getElapsed();
    if(document.hidden||scrollY>journey.offsetHeight)return;
    const raw=THREE.MathUtils.clamp((scrollY-journey.offsetTop)/(journey.offsetHeight-innerHeight),0,1)*4;
    changeChapter(Math.round(raw));
    positionProgress=quiet?Math.round(raw):THREE.MathUtils.damp(positionProgress,raw,5,dt);
    const low=Math.min(3,Math.floor(positionProgress));const high=low+1;const mix=THREE.MathUtils.smoothstep(positionProgress-low,0,1);
    sphericalA.setFromVector3(getPose(low,'pos',a));sphericalB.setFromVector3(getPose(high,'pos',b));
    const turn=Math.atan2(Math.sin(sphericalB.theta-sphericalA.theta),Math.cos(sphericalB.theta-sphericalA.theta));
    sphericalPose.set(THREE.MathUtils.lerp(sphericalA.radius,sphericalB.radius,mix),THREE.MathUtils.lerp(sphericalA.phi,sphericalB.phi,mix),sphericalA.theta+turn*mix);
    desiredEye.setFromSpherical(sphericalPose);
    desiredTarget.lerpVectors(getPose(low,'target',a),getPose(high,'target',b),mix);
    if(!mobile()){const radius=Math.hypot(desiredEye.x,desiredEye.z);desiredTarget.x=-desiredEye.z/radius*3.25;desiredTarget.z=desiredEye.x/radius*3.25;}
    smoothMouse.lerp(mouse,1-Math.exp(-3*dt));
    eye.copy(desiredEye);if(!quiet){eye.x+=smoothMouse.x*.6;eye.y-=smoothMouse.y*.25;}
    camera.position.copy(eye);camera.lookAt(desiredTarget);camera.updateMatrixWorld();
    if(pointerDirty||frameCount%12===0){
      raycaster.setFromCamera(pointer,camera);hovered=overCanvas&&raycaster.intersectObjects(pickable,false).length>0;pointerDirty=false;
      $('#inspect-cursor').classList.toggle('visible',hovered&&!mobile()&&!fullInspection);
    }
    shared.hover.value=THREE.MathUtils.damp(shared.hover.value,hovered?1:0,8,dt);
    const automatic=desiredChapter===2?.45:0;
    shared.full.value=THREE.MathUtils.damp(shared.full.value,fullInspection?1:automatic,5,dt);
    if(!quiet){water.material.uniforms.uTime.value=time;for(let i=0;i<snowCount;i++){snowArray[i*3+1]-=snowSpeeds[i]*dt;snowArray[i*3]+=Math.sin(time*.2+i)*.018*dt;if(snowArray[i*3+1]<-.1)snowArray[i*3+1]=27;}snowGeometry.attributes.position.needsUpdate=true;}
    if(scrollY<journey.offsetHeight){renderer.render(scene,camera);}
    frameCount++;
  });
  renderer.render(scene,camera);
  ready=true;$('#load-progress').style.width='100%';$('#load-status').textContent='Entrez dans une autre dimension.';
  $('#loader').classList.add('done');
}
buildScene().catch(sceneFailure);
