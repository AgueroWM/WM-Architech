import { createHouseExperience } from './house-experience.js';
import { chapterAt, scrollProgress, scrollToProgress, stops } from './maison/parcours.js';

const $ = (s) => document.querySelector(s);
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
let quiet = reducedQuery.matches;
let fullInspection = false;
const chapters = [
  {label:'Visualisation extérieure',title:'Faites visiter<br><em>votre projet.</em>',text:'Des sites 3D pour les architectes et les promoteurs. Donnez à vos clients les clés du lieu avant le premier chantier.'},
  {label:'Le seuil',title:'Derrière<br><em>la façade.</em>',text:'Depuis la rue, on aperçoit l’olivier. Franchissez la porte en chêne pour découvrir le patio.'},
  {label:'Visite panoramique',title:'Au cœur de<br><em>la maison.</em>',text:'Passez du patio au séjour. Retrouvez le même arbre depuis l’autre côté de la baie.'},
  {label:'Modélisation depuis les plans',title:'Du trait<br><em>au volume.</em>',text:'Défilez pour voir monter les murs autour du patio, ou choisissez une étape de construction.'},
  {label:'Maquette interactive',title:'À vous de<br><em>faire le tour.</em>',text:'Prenez la main sur la maquette. Tournez autour de la maison pour retrouver la pièce que vous venez de visiter.'}
];
let desiredChapter = -1;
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
  scrollToProgress(journey,stops[index],!quiet);
}
document.querySelector('[data-jump]').onclick=()=>goTo(2);
buttons.forEach((button) => button.addEventListener('click', () => goTo(Number(button.dataset.view))));
$('#discover').addEventListener('click', () => { if(desiredChapter===4) $('#approche').scrollIntoView({behavior:quiet?'instant':'smooth'}); else goTo(Math.min(4,desiredChapter+1)); });
$('#next').addEventListener('click', () => { if(desiredChapter===4) $('#approche').scrollIntoView({behavior:quiet?'instant':'smooth'}); else goTo(desiredChapter+1); });
function changeChapter(index) {
  if(index === desiredChapter) return;
  desiredChapter=index;
  buttons.forEach((b,i)=>{b.classList.toggle('active',i===index);if(i===index)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');});
  $('.hero-copy').classList.add('changing');
  clearTimeout(copyTimer);
  copyTimer=setTimeout(()=>{
    const chapter=chapters[index];
    $('#chapter-number').textContent=String(index+1).padStart(2,'0');
    $('#chapter-label').textContent=chapter.label;
    $('#chapter-title').innerHTML=chapter.title;
    const stillDescriptions=[
      'Découvrez la maison en images. La visite légère réunit la façade, le séjour et le plan.',
      'La porte en chêne marque l’entrée du patio.',
      'Depuis le séjour, la baie ouvre sur le même dallage et sur l’olivier.',
      'Suivez les repères de la porte jusqu’au séjour sur le plan du projet.',
      'Retrouvez les volumes de la maison et découvrez comment présenter votre propre projet.'
    ];
    $('#chapter-description').textContent=document.body.classList.contains('still-tour')?stillDescriptions[index]:chapter.text;
    const actions=['Approcher la maison','Franchir le seuil','Voir le plan','Voir la maquette','Découvrir les services'];
    $('#discover').innerHTML=actions[index]+' <span>↘</span>';
    $('.hero-copy').classList.remove('changing');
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

let fallback=false;
function sceneFailure(error){
  if(fallback)return;
  fallback=true;
  console.warn('Visite en images',error);
  document.body.classList.add('still-tour');
  desiredChapter=-1;
  $('#loader').classList.add('done');
  const update=()=>{
    const chapter=chapterAt(scrollProgress(journey));
    document.body.dataset.scene=String(chapter);changeChapter(chapter);
  };
  update();window.addEventListener('scroll',update,{passive:true});
}
changeChapter(0);

createHouseExperience({isQuiet:()=>quiet,isInspect:()=>fullInspection,onProgress:changeChapter,onReady:()=>{$('#loader').classList.add('done');},onFailure:sceneFailure}).catch(sceneFailure);
