import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { chargerMaison } from './maison/charger-maison.js';
import { chapterAt, createPanorama, createPlanSheet, planEnd, planStart, scrollProgress, scrollToProgress } from './maison/parcours.js';

const clamp = THREE.MathUtils.clamp;
const smooth = THREE.MathUtils.smoothstep;
const damp = THREE.MathUtils.damp;

function makeAtmosphere(texture,shore) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { time: { value: 0 }, dusk: { value: 0.35 }, panorama: {value:texture}, shore: {value:shore} },
    vertexShader: `varying vec3 direction;
      void main(){ direction=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 direction; uniform float time; uniform float dusk; uniform sampler2D panorama,shore;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      float fbm(vec2 p){float v=0.,a=.5; for(int i=0;i<5;i++){v+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return v;}
      void main(){
        vec3 d=normalize(direction); float h=max(d.y,0.);
        vec3 horizon=mix(vec3(.68,.62,.51),vec3(.16,.22,.29),dusk);
        vec3 zenith=mix(vec3(.16,.29,.38),vec3(.012,.035,.075),dusk);
        vec2 skyUv=vec2(atan(d.z,d.x)/6.2831853+.5+time*.00015,asin(clamp(d.y,-1.,1.))/3.14159265+.5);
        vec3 photographed=texture2D(panorama,skyUv).rgb;
        vec3 c=photographed*mix(vec3(1.1,1.06,1.),vec3(.16,.27,.43),dusk);
        vec3 sunDir=normalize(vec3(-.62,.16,-.78));
        float sun=max(dot(d,sunDir),0.);
        c+=vec3(.85,.40,.12)*pow(sun,28.)*(1.-dusk*.8);
        vec2 p=d.xz/(h+.22)*2.2+vec2(time*.005,0);
        float cloud=smoothstep(.43,.72,fbm(p+fbm(p*.6)*.8));
        cloud*=smoothstep(.015,.13,h)*(1.-smoothstep(.65,.95,h));
        vec3 cloudColor=mix(vec3(.77,.75,.66),vec3(.13,.18,.24),dusk);
        c=mix(c,cloudColor,cloud*.06);
        // Horizon photographique : bande équatoriale extraite de Lakes, Sergej Majboroda, Poly Haven (CC0).
        float latitude=max(.501,asin(clamp(d.y,-1.,1.))/3.14159265+.5);
        vec2 shoreUv=vec2(atan(d.z,d.x)/6.2831853+.93,clamp((latitude-.4642857)/.1785714,0.,1.));
        vec3 bank=texture2D(shore,shoreUv).rgb;
        bank=mix(vec3(dot(bank,vec3(.2126,.7152,.0722))),bank,.70)*vec3(1.09,1.01,.96);
        c=mix(mix(bank,vec3(.35,.32,.28),.11)*(1.-dusk*.55),c,smoothstep(.523,.58,latitude));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
}

function makeWater(mobile) {
  const water = new Reflector(new THREE.PlaneGeometry(800,800), {
    textureWidth: mobile ? 512 : 1024,
    textureHeight: mobile ? 512 : 1024,
    clipBias: 0.003,
    shader: {
      uniforms: {
        color: { value: new THREE.Color('#8da0a6') },
        tDiffuse: { value: null }, textureMatrix: { value: new THREE.Matrix4() },
        time: { value: 0 }, dusk: { value: 0.35 }
      },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 reflectedUv; varying vec3 world;
        void main(){ reflectedUv=textureMatrix*vec4(position,1.);world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float time; uniform float dusk;
        varying vec4 reflectedUv; varying vec3 world;
        void main(){
          vec4 uv=reflectedUv;
          float a=sin(world.x*1.7+world.z*2.1+time*.5);
          float b=sin(world.z*5.3-time*.7+sin(world.x*.75));
          float c=sin(world.z*15.+world.x*2.-time);
          float amplitude=.0015/(1.+length(world.xz)*.032);
          uv.xy+=vec2(a*.65+b*.3,b*.65+c*.12)*amplitude*uv.w;
          vec3 reflection=texture2DProj(tDiffuse,uv).rgb;
          float distanceFade=1.-exp(-length(world.xz)*.003);
          vec3 depth=mix(vec3(.07,.105,.12),vec3(.018,.035,.055),dusk);
          float grazing=1.-clamp(normalize(cameraPosition-world).y,0.,1.);
          vec3 col=mix(depth,reflection*.75,.32+.42*pow(grazing,2.));
          float glint=pow(max(0.,a*.35+b*.45+c*.2),18.)*.025;
          col+=vec3(.7,.6,.42)*glint;
          gl_FragColor=vec4(col,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    }
  });
  water.rotation.x = -Math.PI / 2;
  water.position.y = -0.18;
  return water;
}


export async function createHouseExperience({isQuiet,isInspect,onProgress,onReady,onFailure}) {
  const host=document.querySelector('#stage');
  const journey=document.querySelector('.journey');
  const mobile=()=>innerWidth<760;
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,mobile()?1.4:1.7));
  // Les lightmaps sont calibrées dans Blender avec AgX : même rendu des tons ici.
  renderer.toneMapping=THREE.AgXToneMapping;
  renderer.toneMappingExposure=1.05;
  host.append(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();onFailure('Contexte graphique interrompu.');});
  const scene=new THREE.Scene();
  scene.fog=new THREE.FogExp2('#7b8c91',.0045);
  const camera=new THREE.PerspectiveCamera(40,1,.05,650);
  const textures=new THREE.TextureLoader();
  const [skyTexture,shoreTexture]=await Promise.all([textures.loadAsync('/assets/lake-sky.jpg'),textures.loadAsync('/assets/maison/rive.webp')]);
  skyTexture.colorSpace=THREE.SRGBColorSpace;
  skyTexture.wrapS=THREE.RepeatWrapping;
  shoreTexture.colorSpace=THREE.SRGBColorSpace;
  shoreTexture.wrapS=THREE.RepeatWrapping;
  const skyMaterial=makeAtmosphere(skyTexture,shoreTexture);
  const sky=new THREE.Mesh(new THREE.SphereGeometry(450,48,24),skyMaterial);
  scene.add(sky);
  const water=makeWater(mobile());
  water.position.y=-.36;
  scene.add(water);
  // Maison patio : modèle Blender à lumière précalculée (lightmaps). Aucune lumière dynamique,
  // aucune ombre temps réel : le coût par image reste faible, même à l'intérieur.
  const maison=await chargerMaison(renderer,{onProgress:event=>{
    const progress=Math.min(100,Math.round(event.loaded/(event.total||2600000)*100));
    document.querySelector('#load-progress').style.width=progress+'%';
    document.querySelector('#load-status').textContent='Préparation du lieu · '+progress+' %';
  }});
  scene.add(maison.root);
  const rim=new THREE.CurvePath();
  const outline=[[-9.35,7.35],[-1.2,7.35],[-1.2,.3],[9.35,.3],[9.35,-7.35],[-9.35,-7.35],[-9.35,7.35]];
  for(let i=1;i<outline.length;i++){
    const point=([x,z])=>new THREE.Vector3(x,3.51,z);
    rim.add(new THREE.LineCurve3(point(outline[i-1]),point(outline[i])));
  }
  const roofTrace=new THREE.Line(new THREE.BufferGeometry().setFromPoints(rim.getSpacedPoints(180)),
    new THREE.LineBasicMaterial({color:'#fff0cb',transparent:true,depthWrite:false}));
  scene.add(roofTrace);
  scene.environment=maison.envMap;
  const pano=createPanorama(renderer.domElement);
  const sheet=await createPlanSheet();
  scene.add(sheet);
  const shared={
    pointer:{value:new THREE.Vector2(-10,-10)},
    resolution:{value:new THREE.Vector2()},
    inspect:{value:0},hover:{value:0},section:{value:10}
  };
  const pickable=[];
  const wireMaterial=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:shared,
    vertexShader:`varying vec3 world;void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform vec2 pointer,resolution;uniform float inspect,hover,section;varying vec3 world;
      void main(){if(world.y>section)discard;
      float mask=(1.-smoothstep(45.,110.,length(gl_FragCoord.xy-pointer*resolution)))*hover;
      float opacity=max(mask*.75,inspect*.6);
      if(opacity<.015)discard;gl_FragColor=vec4(.72,.88,.88,opacity);}`
  });
  // Arêtes (et non tous les triangles) : un relevé lisible de l'architecture.
  const lined=[];
  for(const name of ['Structure','Toiture','Menuiseries','Exterieur'])maison.groupes[name]?.traverse(o=>{if(o.isMesh)lined.push(o);});
  Object.values(maison.pieces).forEach(p=>p.traverse(o=>{if(o.isMesh&&/^(Sol_|Baie_|Fenetre_)/.test(o.name))lined.push(o);}));
  for(const mesh of lined){
    pickable.push(mesh);
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry,25),wireMaterial));
  }
  for(const material of maison.materiaux){
    const previous=material.onBeforeCompile;
    material.onBeforeCompile=(shader,r)=>{
      previous.call(material,shader,r);
      shader.uniforms.inspect=shared.inspect;shader.uniforms.hover=shared.hover;
      shader.uniforms.pointer=shared.pointer;shader.uniforms.resolution=shared.resolution;
      shader.uniforms.section=shared.section;
      shader.vertexShader='varying vec3 inspectWorld;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n inspectWorld=(modelMatrix*vec4(position,1.)).xyz;');
      shader.fragmentShader='varying vec3 inspectWorld;uniform float section,inspect,hover;uniform vec2 pointer,resolution;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\n if(inspectWorld.y>section)discard;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`#include <opaque_fragment>
        float mask=(1.-smoothstep(45.,110.,length(gl_FragCoord.xy-pointer*resolution)))*hover;
        gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.025,.07,.08),max(mask,inspect)*.88);`);
    };
    material.needsUpdate=true;
  }
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.enabled=false;
  renderer.domElement.style.touchAction='pan-y';
  controls.enableDamping=true;
  controls.enablePan=false;
  controls.minDistance=6;controls.maxDistance=60;
  controls.maxPolarAngle=Math.PI*.48;
  let free=false,roofOpen=false;
  const explore=document.querySelector('#explore');
  explore.onclick=()=>{
    free=!free;
    controls.enabled=free;
    renderer.domElement.style.touchAction=free?'none':'pan-y';
    controls.target.copy(look);
    explore.setAttribute('aria-pressed',String(free));
    explore.textContent=free?'Reprendre la visite ↗':'Explorer librement ↗';
    if(free)controls.update();
  };
  const assembly=document.querySelector('#assembly');
  assembly.oninput=()=>scrollToProgress(journey,planStart+(planEnd-planStart)*Number(assembly.value)/100,false);
  document.querySelectorAll('[data-build]').forEach(b=>b.onclick=()=>scrollToProgress(journey,planStart+(planEnd-planStart)*Number(b.dataset.build),!isQuiet()));
  const roofButton=document.querySelector('#roof-toggle');
  roofButton.onclick=()=>{
    roofOpen=!roofOpen;
    roofButton.setAttribute('aria-pressed',String(roofOpen));
    roofButton.textContent=roofOpen?'Reposer le toit ↓':'Soulever le toit ↑';
  };
  const pointButtons=[...document.querySelectorAll('[data-point]')];
  const pointPositions=[new THREE.Vector3(3,1.5,2.6),new THREE.Vector3(-2.1,1.6,3)];
  const details=[
    ['Un jardin au cœur du plan.','Le patio apporte de la lumière au centre de la maison. En tournant autour, on comprend comment les pièces s’organisent autour de cet espace.'],
    ['Le seuil devient un espace.','La galerie abritée prolonge les pièces vers le jardin. Sa profondeur et les ombres révèlent la transition entre intérieur et extérieur.']
  ];
  const card=document.querySelector('.point-detail');
  pointButtons.forEach((button,index)=>button.onclick=()=>{
    card.querySelector('h3').textContent=details[index][0];
    card.querySelector('p').textContent=details[index][1];
    card.hidden=false;
  });
  card.querySelector('button').onclick=()=>card.hidden=true;
  const pointer=new THREE.Vector2(2,2),mouse=new THREE.Vector2(),raycaster=new THREE.Raycaster();
  let hover=false,pointDirty=false;
  renderer.domElement.addEventListener('pointermove',event=>{
    const rect=renderer.domElement.getBoundingClientRect();
    const x=(event.clientX-rect.left)/rect.width,y=(event.clientY-rect.top)/rect.height;
    pointer.set(x*2-1,1-y*2);shared.pointer.value.set(x,1-y);
    mouse.set(x-.5,y-.5);pointDirty=true;
  });
  renderer.domElement.addEventListener('pointerleave',()=>{hover=false;pointer.set(2,2);});
  const V=(x,y,z)=>new THREE.Vector3(x,y,z);
  const look=new THREE.Vector3(), eye=new THREE.Vector3();
  const start=V(17,7.4,30), entrance=V(-5.1,2.75,15.1);
  const patio=maison.vues.Patio?.oeil || V(-1.6,1.6,5.6);
  const threshold=new THREE.CatmullRomCurve3([entrance,V(-2.6,1.75,10),V(-2.08,1.59,7.45),V(-2.08,1.59,6.36),patio]);
  const gaze=new THREE.CatmullRomCurve3([V(-2.08,1.52,6.9),V(-2.08,1.55,6.85),V(-1.7,1.53,5.5),V(-.4,1.53,2.7),V(4.5,1.6,-1.5)]);
  const door=maison.root.getObjectByName('Porte_Entree_Pivotante');
  const hinge=new THREE.Group();
  if(door){
    const parent=door.parent;
    parent.add(hinge);
    hinge.position.copy(parent.worldToLocal(V(-2.64,0,6.87)));
    hinge.updateWorldMatrix(true,false);
    hinge.attach(door);
  }
  const ortho=new THREE.OrthographicCamera(-16,16,12,-12,.1,180);
  const paper=new THREE.Color('#eae6da');
  const planLabel=document.querySelector('#build-state');
  const portal=document.querySelector('.portal-fade');
  const planCameraTarget=new THREE.Vector3();
  function resize(){
    const width=host.clientWidth,height=host.clientHeight;
    renderer.setSize(width,height);camera.aspect=width/height;
    camera.fov=mobile()?47:40;
    camera.updateProjectionMatrix();
    shared.resolution.value.set(width*renderer.getPixelRatio(),height*renderer.getPixelRatio());
  }
  new ResizeObserver(resize).observe(host);resize();
  const timer=new THREE.Timer();timer.connect(document);
  let progress=scrollProgress(journey),lastRaw=progress,lastChapter=-1,frame=0,light=.35;
  const introStart=performance.now();
  renderer.setAnimationLoop(()=>{
    timer.update();
    const dt=Math.min(timer.getDelta(),.12),time=timer.getElapsed();
    if(document.hidden || scrollY>journey.offsetHeight+8)return;
    const raw=scrollProgress(journey);
    if(free && Math.abs(raw-lastRaw)>.0003){
      free=false;controls.enabled=false;explore.setAttribute('aria-pressed','false');explore.textContent='Explorer librement ↗';
      renderer.domElement.style.touchAction='pan-y';
    }
    lastRaw=raw;
    progress=isQuiet() || Math.abs(progress-raw)<.001?raw:damp(progress,raw,13,dt);
    const chapter=chapterAt(progress),plan=chapter===3,inside=chapter===2;
    const intro=(performance.now()-introStart)/1000;
    roofTrace.visible=!isQuiet() && progress<.13 && intro<2.5;
    if(roofTrace.visible){
      roofTrace.geometry.setDrawRange(0,Math.floor(181*smooth(intro,0,1.35)));
      roofTrace.material.opacity=1-smooth(intro,1.35,2.5);
    }
    onProgress(chapter);
    if(chapter!==lastChapter){
      document.body.dataset.scene=String(chapter);
      document.querySelector('.assembly-controls').hidden=!plan;
      card.hidden=true;
      if(!plan){roofOpen=false;roofButton.setAttribute('aria-pressed','false');roofButton.textContent='Soulever le toit ↑';}
      lastChapter=chapter;
    }
    if(progress>1.08)pano.prepare();
    pano.setActive(inside);
    const dim=(at,width)=>1-smooth(Math.abs(progress-at),0,width);
    portal.style.opacity=isQuiet()?'0':String(Math.max(dim(1.92,.09)*.92,dim(2.59,.09)*.95,dim(3.75,.09)*.9));
    if(inside && pano.render(renderer,camera.aspect,dt,isQuiet())){
      pointButtons.forEach(b=>b.hidden=true);
      return;
    }
    scene.background=plan?paper:null;
    sky.visible=water.visible=!plan;
    sheet.visible=plan;
    const build=clamp((progress-planStart)/(planEnd-planStart),0,1);
    const growth=smooth(build,.13,.74);
    shared.section.value=plan?THREE.MathUtils.lerp(.04,6,growth):12;
    maison.root.visible=!plan || build>.065;
    maison.toiture.visible=!plan || build>.75;
    maison.toiture.position.y=plan?THREE.MathUtils.lerp(2.2,0,smooth(build,.76,1))+(roofOpen?5:0):0;
    if(plan && build>.75)shared.section.value=14;
    if(plan){
      sheet.material.opacity=1-smooth(build,.12,.41);
      assembly.value=String(Math.round(build*100));
      planLabel.textContent=build<.16?'Le tracé':build<.55?'Les murs':build<.76?'Les pièces':'La toiture';
      const tilt=smooth(build,.04,.8);
      const aspect=camera.aspect;
      const half=Math.max(mobile()?14.8:15.5,(mobile()?12.5:20)/aspect);
      ortho.left=-half*aspect;ortho.right=half*aspect;ortho.top=half;ortho.bottom=-half;
      ortho.updateProjectionMatrix();
      ortho.position.set(12*tilt,37,Math.max(.001,19*tilt));
      ortho.lookAt(0,0,0);
      // Laisser une marge éditoriale à gauche sur ordinateur, sous la maquette sur mobile.
      ortho.translateX(mobile()?0:-half*aspect*.23);
      if(mobile())ortho.translateY(-half*.12);
      roofButton.hidden=build<.75;
      document.querySelectorAll('[data-build]').forEach(b=>b.setAttribute('aria-pressed',String(Math.abs(build-Number(b.dataset.build))<.12)));
    }else if(!free){
      if(progress<=1){
        const t=smooth(progress,0,1);
        eye.lerpVectors(start,entrance,t);eye.y+=Math.sin(t*Math.PI)*1.2;
        look.set(THREE.MathUtils.lerp(-5,-2.08,t),THREE.MathUtils.lerp(1.1,1.52,t),THREE.MathUtils.lerp(3,6.9,t));
        if(!isQuiet())eye.y+=(1-smooth((performance.now()-introStart)/1000,0,1.4))*2*(1-t);
        if(mobile()){eye.x+=4*(1-t);eye.z+=11*(1-t);look.x+=5*(1-t);}
      }else if(progress<2.59){
        const t=smooth(progress,1,1.92);
        threshold.getPoint(t,eye);gaze.getPoint(t,look);
      }else{
        eye.set(18,8,mobile()?38:27);look.set(mobile()?0:-4,1,1);
      }
      if(!isQuiet() && progress<1.14){eye.x+=mouse.x*.22;eye.y-=mouse.y*.09;}
      camera.position.copy(eye);camera.lookAt(look);
    }else controls.update();
    hinge.rotation.y=plan?0:-smooth(progress,1.15,1.52)*Math.PI*.48;
    light=Number(document.querySelector('#daylight').value)/100;
    skyMaterial.uniforms.dusk.value=light;
    skyMaterial.uniforms.time.value=water.material.uniforms.time.value=isQuiet()?0:time;
    water.material.uniforms.dusk.value=light;
    maison.setExposition({lumiere:plan?1.04:1.12-light*.38,reflets:1-light*.35});
    document.querySelector('#daylight-label').textContent=Math.round(100-light*100)+' %';
    if(pointDirty && !plan && frame%4===0){
      raycaster.setFromCamera(pointer,camera);
      hover=raycaster.intersectObjects(pickable,false).length>0;pointDirty=false;
    }
    shared.hover.value=damp(shared.hover.value,hover&&!free&&!inside&&!plan?1:0,9,dt);
    shared.inspect.value=damp(shared.inspect.value,isInspect()&&chapter===4?1:0,7,dt);
    pointButtons.forEach((button,index)=>{
      planCameraTarget.copy(pointPositions[index]).project(camera);
      const visible=chapter===1&&progress<1.22&&planCameraTarget.z<1&&Math.abs(planCameraTarget.x)<.73&&Math.abs(planCameraTarget.y)<.60;
      button.hidden=!visible;
      if(visible)button.style.transform='translate('+((planCameraTarget.x*.5+.5)*host.clientWidth)+'px,'+((-planCameraTarget.y*.5+.5)*host.clientHeight)+'px)';
    });
    renderer.render(scene,plan?ortho:camera);frame++;
  });
  onReady();
}
