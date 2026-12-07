const $=id=>document.getElementById(id);
const state={
  media:[],
  scenes:[],
  voice:null,
  music:null,
  voiceMode:'tts', // 'tts' | 'upload'
  voices:[],
  index:0,
  recording:false,
  searchResults:{},
  searching:{},
  usedIds:new Set()
};
const CACHE_KEY='viralStudioPixabayCacheV2', KEY_NAME='viralStudioPixabayKey';
const canvas=$('preview'), ctx=canvas.getContext('2d');

const SAMPLE_SALMO_139 = `Deus conhece até aquilo que você não consegue contar para ninguém.

Senhor, Tu conheces meu coração, meus pensamentos e até minhas lágrimas escondidas.

Mesmo quando não encontro palavras, Tu sabes o que se passa dentro de mim. Nunca estou longe da Tua presença.

Cura minhas feridas, acalma minha alma e fortalece minha fé.

Em nome de Jesus, amém! Se você crê, escreva: Amém!`;

$('apiKey').value=localStorage.getItem(KEY_NAME)||'';
$('saveKeyBtn').onclick=()=>{const k=$('apiKey').value.trim();if(!k){alert('Cole sua chave API primeiro.');return}localStorage.setItem(KEY_NAME,k);$('keyStatus').textContent='Chave salva neste navegador.';};
$('clearKeyBtn').onclick=()=>{localStorage.removeItem(KEY_NAME);$('apiKey').value='';$('keyStatus').textContent='Chave removida deste navegador.';};

function fileUrl(file){return URL.createObjectURL(file)}

// --- Gerenciamento de Voz Natural (Web Speech API) vs Upload ---
function loadSystemVoices(){
  if(!('speechSynthesis' in window))return;
  const all=speechSynthesis.getVoices()||[];
  const pt=all.filter(v=>/pt[-_]?BR|pt/i.test(v.lang));
  state.voices=pt.length?pt:all;
  filterVoicesByGender();
}

function isFemaleVoice(v){
  const n=(v.name||'').toLowerCase();
  return /female|feminina|francisca|thalita|maria|luciana|vitoria|camila|leticia|google português|microsoft francisca|helena|elena/.test(n);
}

function isMaleVoice(v){
  const n=(v.name||'').toLowerCase();
  return /male|masculina|antonio|daniel|felipe|ricardo|thiago|microsoft antonio|microsoft daniel|jorge|carlos/.test(n);
}

function filterVoicesByGender(){
  const sel=$('ttsVoiceSelect');
  if(!sel)return;
  const gender=$('voiceGender').value;
  let filtered=state.voices.filter(v=>gender==='female'?isFemaleVoice(v):isMaleVoice(v));
  if(!filtered.length)filtered=state.voices;
  if(!filtered.length){
    sel.innerHTML='<option value="">Voz padrão do dispositivo</option>';
    return;
  }
  sel.innerHTML=filtered.map(v=>{
    const idx=state.voices.indexOf(v);
    return `<option value="${idx}">${escapeHtml(v.name)} (${v.lang})</option>`;
  }).join('');
}

if('speechSynthesis' in window){
  loadSystemVoices();
  speechSynthesis.onvoiceschanged=loadSystemVoices;
}
$('voiceGender').onchange=filterVoicesByGender;

function setVoiceMode(mode){
  state.voiceMode=mode;
  const isTts=mode==='tts';
  $('modeTtsBtn').classList.toggle('active',isTts);
  $('modeUploadBtn').classList.toggle('active',!isTts);
  $('ttsConfigArea').style.display=isTts?'block':'none';

  const card=$('voiceUploadCard');
  const input=$('voiceInput');
  card.classList.toggle('disabled',isTts);
  card.setAttribute('aria-disabled',isTts?'true':'false');
  input.disabled=isTts;

  const bEl=card.querySelector('b');
  const hintEl=$('voiceUploadHint');
  if(isTts){
    bEl.textContent='Upload de fala (inativo)';
    hintEl.textContent='Desative “Gerar voz natural” acima para enviar um MP3/WAV';
  }else{
    bEl.textContent='Upload de fala';
    hintEl.textContent=state.voice?`Arquivo: ${state.voice.file.name}`:'Importe um áudio gravado ou gerado por outra ferramenta';
  }
  updateAudioStatus();
  if(state.scenes.length)recalculateSceneTimings();
}

$('modeTtsBtn').onclick=()=>setVoiceMode('tts');
$('modeUploadBtn').onclick=()=>setVoiceMode('upload');

$('testVoiceBtn').onclick=()=>{
  if(!('speechSynthesis' in window)){alert('Seu navegador não suporta síntese de voz.');return}
  speechSynthesis.cancel();
  const sampleText=state.scenes[0]?.captionText||$('script').value.trim().split(/\n/)[0]||'Deus conhece até aquilo que você não consegue contar para ninguém.';
  const u=new SpeechSynthesisUtterance(sampleText);
  u.lang='pt-BR';
  u.rate=Number($('ttsRate').value)||0.95;
  u.pitch=$('voiceGender').value==='female'?1.06:0.88;
  const vIdx=$('ttsVoiceSelect').value;
  if(vIdx!==''&&state.voices[+vIdx])u.voice=state.voices[+vIdx];
  speechSynthesis.speak(u);
};

// --- Estima duração natural da narração por bloco de fala ---
function estimateSpeechSeconds(text){
  const words=(text.trim().match(/\S+/g)||[]).length;
  const rate=Number($('ttsRate')?.value)||0.95;
  // ~2.4 palavras por segundo em tom pausado/motivacional
  return Math.max(2.6, (words / (2.45 * rate)) + 0.45);
}

// --- Divisão inteligente em cenas com persistência de legenda durante a narração ---
function splitScript(){
  const raw=$('script').value.trim();
  if(!raw){alert('Cole seu roteiro primeiro.');return}
  const motivational=$('motivationalMode')?.checked;
  const baseCut=Number($('duration').value)||2.5;

  // Cada parágrafo representa um bloco contínuo de narração e legenda
  let blocks=raw.split(/\n\s*\n/).map(x=>x.trim()).filter(Boolean);
  if(blocks.length<2){
    blocks=(raw.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[raw]).map(x=>x.trim()).filter(Boolean);
  }

  const newScenes=[];
  blocks.forEach((blockText,bIdx)=>{
    const isHook=motivational && bIdx===0;
    const isCta=motivational && bIdx===blocks.length-1 && blocks.length>1;
    const speechDur=estimateSpeechSeconds(blockText);

    // No Modo Motivacional, blocos de fala maiores que ~3.6s são divididos em múltiplos cortes visuais de 2-3s,
    // mantendo EXATAMENTE a mesma legenda (captionText) e o mesmo groupId enquanto a narração continua.
    let subCount=1;
    if(motivational && !isHook && speechDur > 3.6){
      subCount=Math.max(2, Math.round(speechDur / baseCut));
    }

    const subDur=isHook ? Math.max(3.0, Math.min(3.5, speechDur)) : Number((speechDur / subCount).toFixed(2));
    const groupId=crypto.randomUUID();

    for(let sub=0; sub<subCount; sub++){
      newScenes.push({
        id:crypto.randomUUID(),
        groupId,
        groupIndex:bIdx,
        subIndex:sub,
        subTotal:subCount,
        captionText:blockText, // Legenda permanece contínua enquanto a narração desse bloco durar
        text:blockText,        // Usado para busca semântica de paisagem
        mediaId:null,
        duration:subDur,
        motion:$('motion').value,
        role:isHook?'hook':(isCta?'cta':'body')
      });
    }
  });

  state.scenes=newScenes;
  state.index=0;
  state.searchResults={};
  renderScenes();
  drawPreview();
}

function recalculateSceneTimings(){
  if(!state.scenes.length)return;
  const groups=new Map();
  state.scenes.forEach(s=>{
    if(!groups.has(s.groupId))groups.set(s.groupId,[]);
    groups.get(s.groupId).push(s);
  });

  // Se houver upload de áudio com duração conhecida, distribui proporcionalmente ao tamanho do texto
  const totalWords=Array.from(groups.values()).reduce((acc,arr)=>acc+(arr[0].captionText.match(/\S+/g)||[]).length,0)||1;
  const uploadedDur=(state.voiceMode==='upload' && state.voice?.duration>1)?state.voice.duration:null;

  groups.forEach(arr=>{
    const txt=arr[0].captionText;
    const words=(txt.match(/\S+/g)||[]).length||1;
    const groupDur=uploadedDur ? Math.max(2.2, (words/totalWords)*uploadedDur) : estimateSpeechSeconds(txt);
    const perScene=Number((groupDur/arr.length).toFixed(2));
    arr.forEach(s=>s.duration=perScene);
  });
  renderScenes();
}

$('sampleBtn').onclick=()=>{
  $('script').value=SAMPLE_SALMO_139;
  $('motivationalMode').checked=true;
  splitScript();
};
$('splitBtn').onclick=splitScript;
$('ttsRate').onchange=recalculateSceneTimings;

$('mediaInput').onchange=e=>{
  for(const f of e.target.files){
    state.media.push({id:crypto.randomUUID(),file:f,name:f.name,url:fileUrl(f),type:f.type.startsWith('video')?'video':'image',remote:false});
  }
  renderMedia();
  renderScenes();
  e.target.value='';
};

function renderMedia(){
  const el=$('mediaBin');
  if(!state.media.length){
    el.innerHTML='<p class="muted">Suas mídias importadas e vídeos encontrados aparecerão aqui.</p>';
    return;
  }
  el.innerHTML=state.media.map(m=>`<div class="media-thumb">${m.type==='image'?`<img src="${m.url}">`:`<video src="${m.url}" muted playsinline></video>`}<small>${escapeHtml(m.name||'Vídeo Pixabay')}</small></div>`).join('');
}

function escapeHtml(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}

function renderScenes(){
  const el=$('scenes');
  $('sceneCounter').textContent=state.scenes.length?`${state.index+1} / ${state.scenes.length}`:'0 / 0';
  if(!state.scenes.length){
    el.innerHTML='<div class="empty">Cole um roteiro (ou toque em “Exemplo Salmo 139”) e clique em “Dividir em cenas”.</div>';
    return;
  }
  el.innerHTML=state.scenes.map((s,i)=>{
    const m=state.media.find(x=>x.id===s.mediaId), results=state.searchResults[s.id]||[];
    let badge='<span class="scene-badge">Cena '+(i+1)+' · '+s.duration.toFixed(1)+'s</span>';
    if(s.role==='hook')badge=`<span class="scene-badge hook">⚡ GANCHO · ${s.duration.toFixed(1)}s</span>`;
    else if(s.role==='cta')badge=`<span class="scene-badge cta">🙏 CTA FINAL · ${s.duration.toFixed(1)}s</span>`;
    else if(s.subTotal>1)badge=`<span class="scene-badge cont">Corte ${s.subIndex+1}/${s.subTotal} (mesma legenda) · ${s.duration.toFixed(1)}s</span>`;

    return `<article class="scene ${i===state.index?'active':''}" data-index="${i}">
      <div class="scene-pic">${m?(m.type==='image'?`<img src="${m.url}" style="width:100%;height:100%;object-fit:cover;border-radius:8px">`:'🎬<br>'+s.duration.toFixed(1)+'s'):'Cena '+(i+1)}</div>
      <div class="scene-main">
        ${badge}
        <textarea data-text="${i}">${escapeHtml(s.captionText)}</textarea>
        <div class="scene-tools">
          <select data-media="${i}"><option value="">Sem mídia</option>${state.media.map(x=>`<option value="${x.id}" ${s.mediaId===x.id?'selected':''}>${escapeHtml((x.name||'Vídeo Pixabay').slice(0,24))}</option>`).join('')}</select>
          <button data-search="${i}" class="search-btn">⌕ Buscar vídeo</button>
          <button data-up="${i}">↑</button>
          <button data-down="${i}">↓</button>
          <button data-preview="${i}">Prévia</button>
          <button data-del="${i}">Excluir</button>
        </div>
        <div class="search-results">${state.searching[s.id]?'<small class="muted">Buscando vídeos no Pixabay…</small>':results.length?results.map(v=>`<div class="result-card"><img src="${v.thumb}" alt=""><div class="result-info"><b>${escapeHtml(v.tags||'Vídeo')}</b><small>${v.width}×${v.height} · ${v.duration}s · por ${escapeHtml(v.user)}</small><a href="${v.pageURL}" target="_blank" rel="noopener">Ver no Pixabay</a></div><button data-choose="${i}" data-id="${v.id}">Usar</button></div>`).join(''):'<small class="muted">Toque em “Buscar vídeo” para preencher com paisagem.</small>'}</div>
      </div>
    </article>`;
  }).join('');

  el.querySelectorAll('[data-text]').forEach(x=>x.oninput=()=>{
    const idx=+x.dataset.text;
    const val=x.value;
    const gid=state.scenes[idx].groupId;
    // Atualiza a legenda em todos os cortes visuais que compartilham a mesma fala
    state.scenes.forEach(sc=>{if(sc.groupId===gid){sc.captionText=val;sc.text=val;}});
    drawPreview();
  });
  el.querySelectorAll('[data-media]').forEach(x=>x.onchange=()=>{state.scenes[+x.dataset.media].mediaId=x.value||null;renderScenes();drawPreview()});
  el.querySelectorAll('[data-search]').forEach(x=>x.onclick=()=>searchScene(+x.dataset.search));
  el.querySelectorAll('[data-choose]').forEach(x=>x.onclick=()=>chooseVideo(+x.dataset.choose,x.dataset.id));
  el.querySelectorAll('[data-up]').forEach(x=>x.onclick=()=>move(+x.dataset.up,-1));
  el.querySelectorAll('[data-down]').forEach(x=>x.onclick=()=>move(+x.dataset.down,1));
  el.querySelectorAll('[data-preview]').forEach(x=>x.onclick=()=>{state.index=+x.dataset.preview;renderScenes();drawPreview()});
  el.querySelectorAll('[data-del]').forEach(x=>x.onclick=()=>{state.scenes.splice(+x.dataset.del,1);state.index=Math.max(0,Math.min(state.index,state.scenes.length-1));renderScenes();drawPreview()});
}

function move(i,d){const j=i+d;if(j<0||j>=state.scenes.length)return;[state.scenes[i],state.scenes[j]]=[state.scenes[j],state.scenes[i]];state.index=j;renderScenes();drawPreview()}

// --- Busca Pixabay com diversidade garantida ---
const NATURE_VARIATIONS=[
  'sunrise mountains clouds nature',
  'forest sunlight trees mist',
  'ocean waves golden hour coast',
  'starry night sky mountains',
  'waterfall river green forest',
  'meadow sunlight wind nature',
  'calm lake reflection sunrise'
];

function makeQuery(text, sceneIndex=0){
  const landscape=$('landscapeOnly')?.checked;
  if(landscape){
    const clean=text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    const map=[
      [/mar|oceano|praia|agua|ondas|rio|lago|lagrima/,'ocean waves river water nature'],
      [/montanh|serra|pico|alto|forca|fortalece/,'mountains sunrise landscape'],
      [/floresta|arvore|mata|verde|acalma/,'forest mist trees nature'],
      [/ceu|nuvem|sol|amanhecer|presenca|deus|senhor/,'sunrise sky rays clouds'],
      [/estrada|caminho|jornada|palavra/,'scenic path nature sunlight'],
      [/cura|ferida|alma|coracao|amem/,'golden sunset landscape calm']
    ];
    const found=map.filter(([re])=>re.test(clean)).map(x=>x[1]);
    const variation=NATURE_VARIATIONS[sceneIndex % NATURE_VARIATIONS.length];
    return [...new Set([...found, variation])].join(' ').slice(0,100);
  }
  const STOP=new Set('a o os as um uma uns umas de da do das dos e em no na nos nas por para com sem que se ao aos à às é foi ser sua seu suas seus como mais muito este esta isso esse essa pelo pela pelos pelas'.split(' '));
  let words=(text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').match(/[a-z0-9]+/g)||[]).filter(w=>w.length>2&&!STOP.has(w));
  return [...new Set(words)].slice(0,7).join(' ')||text.slice(0,90);
}

function readCache(){try{return JSON.parse(localStorage.getItem(CACHE_KEY)||'{}')}catch{return {}}}

async function pixabaySearch(query){
  const key=localStorage.getItem(KEY_NAME)||$('apiKey').value.trim();
  if(!key)throw new Error('Salve sua chave API na seção “Pixabay”.');
  const cache=readCache(), cacheKey=query.toLowerCase()+'|people:'+!!$('avoidPeople')?.checked+'|landscape:'+!!$('landscapeOnly')?.checked;
  if(cache[cacheKey]&&Date.now()-cache[cacheKey].time<24*60*60*1000)return cache[cacheKey].hits;

  const category=$('landscapeOnly')?.checked?'&category=nature':'';
  const url=`https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}&lang=pt&per_page=50&safesearch=true&video_type=film${category}`;
  const res=await fetch(url);
  if(!res.ok){
    const msg=await res.text();
    throw new Error(res.status===429?'Limite temporário da API atingido. Aguarde e tente mais tarde.':`Pixabay respondeu ${res.status}: ${msg.slice(0,140)}`);
  }
  const data=await res.json();
  const humanWords=['people','person','man','woman','child','children','crowd','face','portrait','human','girl','boy','couple','hand','hands','pessoa','pessoas','homem','mulher','crianca','rosto','multidao','mao'];
  const hits=(data.hits||[]).filter(v=>{
    const tags=(v.tags||'').toLowerCase();
    if($('avoidPeople')?.checked && humanWords.some(w=>tags.includes(w)))return false;
    if($('landscapeOnly')?.checked && !/nature|landscape|mountain|ocean|sea|forest|sunset|sunrise|sky|water|river|lake|field|tree|cloud|waterfall|valley|natureza|paisagem/i.test(tags))return false;
    return true;
  }).map(v=>{
    const choices=[v.videos?.large,v.videos?.medium,v.videos?.small].filter(x=>x?.url);
    const best=choices.sort((a,b)=>(b.width*b.height)-(a.width*a.height))[0];
    return best?{id:String(v.id),url:best.url,width:best.width,height:best.height,duration:v.duration,thumb:best.thumbnail||v.videos?.medium?.thumbnail||'',user:v.user||'Pixabay',tags:v.tags||'Vídeo',pageURL:v.pageURL}:null;
  }).filter(Boolean).sort((a,b)=>Number(b.height>b.width)-Number(a.height>a.width));

  cache[cacheKey]={time:Date.now(),hits};
  try{localStorage.setItem(CACHE_KEY,JSON.stringify(cache))}catch{}
  return hits;
}

async function searchScene(i){
  const s=state.scenes[i];
  if(!s)return;
  state.searching[s.id]=true;
  renderScenes();
  try{
    const query=makeQuery(s.text, i);
    let hits=await pixabaySearch(query);
    let unique=hits.filter(v=>!state.usedIds.has(v.id));
    if(!unique.length){
      // Fallback com variação de natureza para nunca repetir vídeo
      const fallbackHits=await pixabaySearch(NATURE_VARIATIONS[(i+3)%NATURE_VARIATIONS.length]);
      unique=fallbackHits.filter(v=>!state.usedIds.has(v.id));
      if(unique.length)hits=unique;
    }
    state.searchResults[s.id]=(unique.length?unique:hits).slice(0,6);
    if(!state.searchResults[s.id].length)throw new Error('Não encontrei vídeos para esta cena.');
  }catch(e){
    state.searchResults[s.id]=[];
    alert(e.message);
  }finally{
    state.searching[s.id]=false;
    renderScenes();
  }
}

function chooseVideo(i,id){
  const s=state.scenes[i], v=(state.searchResults[s.id]||[]).find(x=>x.id===id);
  if(!v)return;
  const existing=state.media.find(x=>x.id==='pixabay-'+v.id);
  let m=existing;
  if(!m){
    m={id:'pixabay-'+v.id,name:`Pixabay · ${v.tags.slice(0,28)}`,url:v.url,type:'video',remote:true,source:v.pageURL,user:v.user};
    state.media.push(m);
  }
  s.mediaId=m.id;
  state.usedIds.add(v.id);
  renderMedia();
  renderScenes();
  drawPreview();
}

$('autoSearchBtn').onclick=async()=>{
  if(!state.scenes.length){alert('Divida o roteiro em cenas primeiro.');return}
  state.usedIds.clear();
  for(let i=0;i<state.scenes.length;i++){
    await searchScene(i);
    const s=state.scenes[i], hits=state.searchResults[s.id]||[];
    const unused=hits.find(h=>!state.usedIds.has(h.id))||hits[0];
    if(unused)chooseVideo(i,unused.id);
    await new Promise(r=>setTimeout(r,550));
  }
  renderScenes();
  drawPreview();
};

// --- Renderização do Canvas (Transições limpas + Legenda persistente por bloco de narração) ---
function wrapText(text,max){
  const words=text.split(/\s+/), lines=[];
  let line='';
  for(const w of words){
    const t=line?line+' '+w:w;
    if(ctx.measureText(t).width>max&&line){lines.push(line);line=w}
    else line=t;
  }
  if(line)lines.push(line);
  return lines;
}

function drawImageCover(img,t=0){
  const iw=img.videoWidth||img.naturalWidth, ih=img.videoHeight||img.naturalHeight;
  if(!iw||!ih)return;
  const scale=Math.max(canvas.width/iw,canvas.height/ih)*(1+($('motion').value==='zoom'?.09*t:0));
  const w=iw*scale, h=ih*scale;
  let x=(canvas.width-w)/2, y=(canvas.height-h)/2;
  if($('motion').value==='pan')x-=Math.sin(t*Math.PI)*w*.05;
  ctx.drawImage(img,x,y,w,h);
}

// Desenha APENAS o fundo visual (sem legenda) para permitir transições sem misturar textos
function drawSceneBackground(s,t=0){
  ctx.fillStyle='#0c121e';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  if(!s)return;
  const m=state.media.find(x=>x.id===s.mediaId);
  if(m){
    if(m.type==='image'){
      let img=m._img;
      if(!img){img=new Image();img.crossOrigin='anonymous';img.src=m.url;m._img=img;img.onload=()=>drawPreview()}
      if(img.complete)drawImageCover(img,t);
    }else{
      let v=m._video;
      if(!v){v=document.createElement('video');v.crossOrigin='anonymous';v.src=m.url;v.muted=true;v.playsInline=true;v.loop=true;m._video=v;v.onloadeddata=()=>{v.play().catch(()=>{});drawPreview()}}
      if(v.readyState>=2)drawImageCover(v,t);
      else if(!v._loading){v._loading=true;v.load()}
    }
  }else{
    const grad=ctx.createLinearGradient(0,0,canvas.width,canvas.height);
    grad.addColorStop(0,'#1c273e');
    grad.addColorStop(1,'#3e2e6b');
    ctx.fillStyle=grad;
    ctx.fillRect(0,0,canvas.width,canvas.height);
  }
  // Vinheta suave cinematográfica para destacar legibilidade
  const vig=ctx.createLinearGradient(0,canvas.height*0.45,0,canvas.height);
  vig.addColorStop(0,'rgba(0,0,0,0)');
  vig.addColorStop(1,'rgba(0,0,0,0.58)');
  ctx.fillStyle=vig;
  ctx.fillRect(0,canvas.height*0.45,canvas.width,canvas.height*0.55);
}

function drawCaptionOverlay(s, alpha=1){
  if(!$('showCaptions').checked || !s || !s.captionText || alpha<=0.01)return;
  ctx.save();
  ctx.globalAlpha=Math.max(0,Math.min(1,alpha));

  const isHook=s.role==='hook';
  const isCta=s.role==='cta';
  const fontSize=isHook?74:(isCta?68:64);
  ctx.font=`800 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign='center';
  ctx.textBaseline='middle';

  const lines=wrapText(s.captionText, canvas.width-150).slice(0,4);
  const lineH=fontSize+22;
  // Posicionado na área segura (acima dos botões de interface do Shorts/Reels/TikTok)
  const blockH=lines.length*lineH;
  const startY=isHook ? (canvas.height*0.52 - blockH/2) : (canvas.height - 420 - blockH);

  // Fundo sutil arredondado apenas se não for o gancho limpo
  if(!isHook){
    const maxW=Math.max(...lines.map(l=>ctx.measureText(l).width))+52;
    const boxX=(canvas.width-maxW)/2, boxY=startY-20, boxH=blockH+40, r=22;
    ctx.fillStyle=isCta?'rgba(28, 22, 54, 0.78)':'rgba(10, 14, 22, 0.62)';
    ctx.beginPath();
    ctx.roundRect(boxX,boxY,maxW,boxH,r);
    ctx.fill();
  }

  ctx.shadowColor='rgba(0,0,0,0.85)';
  ctx.shadowBlur=16;
  ctx.shadowOffsetY=4;
  ctx.fillStyle=isHook?'#fff7d6':'#ffffff';

  lines.forEach((l,i)=>{
    ctx.fillText(l, canvas.width/2, startY + i*lineH + lineH/2);
  });
  ctx.restore();
}

function drawPreview(t=0){
  const s=state.scenes[state.index];
  if(!s){
    ctx.fillStyle='#101827';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='#aeb8ca';
    ctx.textAlign='center';
    ctx.font='bold 56px sans-serif';
    ctx.fillText('Viral Studio v4',540,910);
    ctx.font='38px sans-serif';
    ctx.fillText('Modo Vídeo Motivacional',540,990);
    return;
  }
  drawSceneBackground(s,t);
  drawCaptionOverlay(s,1);
}

$('prevBtn').onclick=()=>{if(state.scenes.length){state.index=Math.max(0,state.index-1);renderScenes();drawPreview()}};
$('nextBtn').onclick=()=>{if(state.scenes.length){state.index=Math.min(state.scenes.length-1,state.index+1);renderScenes();drawPreview()}};
$('duration').onchange=()=>{if(state.scenes.length)splitScript()};
$('motion').onchange=drawPreview;
$('showCaptions').onchange=drawPreview;
$('motivationalMode').onchange=()=>{if(state.scenes.length)splitScript()};

// --- Controle de Áudio e Volumes ---
function updateAudioStatus(){
  const parts=[];
  if(state.voiceMode==='tts'){
    const g=$('voiceGender').value==='female'?'Voz Feminina':'Voz Masculina';
    parts.push(`Narração: ${g} (gerada automaticamente)`);
  }else if(state.voice){
    parts.push(`Fala: ${state.voice.file.name}`);
  }else{
    parts.push('Fala: nenhum arquivo enviado');
  }
  if(state.music)parts.push(`Música: ${state.music.file.name}`);
  $('audioStatus').textContent=parts.join(' · ');
}

function setAudio(which,file){
  if(state[which]?.url)URL.revokeObjectURL(state[which].url);
  if(!file){
    state[which]=null;
    updateAudioStatus();
    return;
  }
  const url=fileUrl(file);
  const item={file,url,duration:0};
  state[which]=item;
  const probe=new Audio(url);
  probe.onloadedmetadata=()=>{
    item.duration=probe.duration||0;
    if(which==='voice' && state.voiceMode==='upload')recalculateSceneTimings();
  };
  if(which==='voice')$('voiceUploadHint').textContent=`Arquivo: ${file.name}`;
  updateAudioStatus();
}

$('voiceInput').onchange=e=>setAudio('voice',e.target.files[0]);
$('musicInput').onchange=e=>setAudio('music',e.target.files[0]);
$('voiceVol').oninput=e=>$('voiceVolLabel').textContent=Math.round(e.target.value*100)+'%';
$('musicVol').oninput=e=>$('musicVolLabel').textContent=Math.round(e.target.value*100)+'%';

function supportedMime(){
  return ['video/mp4;codecs=h264,aac','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(x=>MediaRecorder.isTypeSupported(x))||'';
}

// --- Exportação com sincronia de transição, legenda persistente e áudio ---
async function exportVideo(){
  if(!state.scenes.length){alert('Crie pelo menos uma cena.');return}
  if(!window.MediaRecorder||!canvas.captureStream){alert('Este navegador não oferece exportação de vídeo. Atualize o Chrome e tente novamente.');return}
  let mime=supportedMime();
  if(!mime){alert('Seu navegador não oferece um formato de gravação compatível.');return}

  const stream=canvas.captureStream(30);
  let audioCtx=null, mediaEls=[], rec=null, finished=false;
  const setStatus=t=>$('exportStatus').textContent=t;

  // Offscreen canvas apenas para guardar o FUNDO da cena anterior (sem texto!) para o dissolve limpo
  const bgBuffer=document.createElement('canvas');
  bgBuffer.width=canvas.width;
  bgBuffer.height=canvas.height;
  const bgCtx=bgBuffer.getContext('2d');

  try{
    const hasUploadedVoice=state.voiceMode==='upload' && state.voice;
    const hasMusic=!!state.music;
    const useTts=state.voiceMode==='tts' && ('speechSynthesis' in window);

    if(hasUploadedVoice || hasMusic || useTts){
      audioCtx=new (window.AudioContext||window.webkitAudioContext)();
      const dest=audioCtx.createMediaStreamDestination();
      // Mantém o fluxo de áudio ativo no destino desde o início da gravação
      const silentOsc=audioCtx.createOscillator();
      const silentGain=audioCtx.createGain();
      silentGain.gain.value=0.0001;
      silentOsc.connect(silentGain).connect(dest);
      silentOsc.start();

      if(hasUploadedVoice){
        const a=new Audio(state.voice.url);
        const src=audioCtx.createMediaElementSource(a), gain=audioCtx.createGain();
        gain.gain.value=Number($('voiceVol').value)||1;
        src.connect(gain).connect(dest);
        mediaEls.push(a);
      }
      if(hasMusic){
        const a=new Audio(state.music.url);
        a.loop=true;
        const src=audioCtx.createMediaElementSource(a), gain=audioCtx.createGain();
        gain.gain.value=Number($('musicVol').value)||0.18;
        src.connect(gain).connect(dest);
        mediaEls.push(a);
      }
      dest.stream.getAudioTracks().forEach(t=>stream.addTrack(t));
    }

    const options={videoBitsPerSecond:6500000};
    if(mime)options.mimeType=mime;
    rec=new MediaRecorder(stream,options);
    const chunks=[];
    rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};

    const stopped=new Promise((resolve,reject)=>{
      rec.onstop=()=>{
        if(finished)return;
        finished=true;
        const actualType=chunks[0]?.type||mime||'video/webm';
        const blob=new Blob(chunks,{type:actualType});
        if(!blob.size){reject(new Error('O navegador gerou um arquivo vazio.'));return}
        const url=URL.createObjectURL(blob), a=document.createElement('a');
        a.href=url;
        a.download='viral-studio-motivacional.'+(actualType.includes('mp4')?'mp4':'webm');
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(()=>URL.revokeObjectURL(url),120000);
        const audioNote=useTts?' (Nota: a síntese de voz do navegador toca durante a gravação; para garantir faixa de voz embutida em qualquer aparelho, você também pode importar o MP3 da narração.)':'';
        setStatus(`Vídeo exportado! ${(blob.size/1024/1024).toFixed(1)} MB · ${actualType.includes('mp4')?'MP4':'WebM'}.${audioNote}`);
        resolve();
      };
      rec.onerror=e=>reject(e.error||new Error('Erro do gravador do navegador.'));
    });

    $('exportBtn').disabled=true;
    $('exportBtn').textContent='Exportando…';
    setStatus('Preparando gravação sincronizada… mantenha esta aba aberta.');

    if(audioCtx)await audioCtx.resume();
    for(const a of mediaEls){
      a.currentTime=0;
      await a.play().catch(()=>{});
    }

    state.index=0;
    drawPreview(0);
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    rec.start(1000);

    const transition=$('transition')?.value||'dissolve';
    const fadeMs=transition==='cut'?0:550;
    let hasPreviousBg=false;
    let lastSpokenGroupId=null;

    for(let i=0;i<state.scenes.length;i++){
      state.index=i;
      const s=state.scenes[i];
      const prevScene=i>0?state.scenes[i-1]:null;
      const nextScene=i<state.scenes.length-1?state.scenes[i+1]:null;

      // Verifica se a legenda continua a mesma da cena anterior ou para a próxima cena
      const sameGroupAsPrev=prevScene && prevScene.groupId===s.groupId;
      const sameGroupAsNext=nextScene && nextScene.groupId===s.groupId;

      renderScenes();

      // Dispara a narração TTS uma única vez por bloco contínuo de fala
      if(useTts && s.groupId!==lastSpokenGroupId){
        lastSpokenGroupId=s.groupId;
        speechSynthesis.cancel();
        const u=new SpeechSynthesisUtterance(s.captionText);
        u.lang='pt-BR';
        u.rate=Number($('ttsRate').value)||0.95;
        u.pitch=$('voiceGender').value==='female'?1.06:0.88;
        u.volume=Math.min(1, Number($('voiceVol').value)||1);
        const vIdx=$('ttsVoiceSelect').value;
        if(vIdx!==''&&state.voices[+vIdx])u.voice=state.voices[+vIdx];
        speechSynthesis.speak(u);
      }

      const m=state.media.find(x=>x.id===s.mediaId);
      let video=null;
      if(m?.type==='video'){
        video=m._video||document.createElement('video');
        m._video=video;
        video.crossOrigin='anonymous';
        video.src=m.url;
        video.muted=true;
        video.playsInline=true;
        video.loop=true;
        await new Promise((resolve)=>{
          if(video.readyState>=2)resolve();
          else{
            const done=()=>resolve();
            video.addEventListener('loadeddata',done,{once:true});
            video.addEventListener('error',done,{once:true});
            video.load();
            setTimeout(done,12000);
          }
        });
        if(video.error)throw new Error('Não foi possível carregar um vídeo remoto. Baixe o clipe no Pixabay e importe-o localmente.');
        video.currentTime=0;
        await video.play().catch(()=>{});
      }

      const start=performance.now();
      const dur=Math.max(1.5,(s.duration||2.5))*1000;

      while(performance.now()-start<dur){
        const now=performance.now();
        const elapsed=now-start;
        const p=Math.min(1,elapsed/dur);

        // 1. Desenha APENAS o fundo da cena atual
        if(video&&video.readyState>=2){
          ctx.fillStyle='#0c121e';
          ctx.fillRect(0,0,canvas.width,canvas.height);
          drawImageCover(video,p);
          const vig=ctx.createLinearGradient(0,canvas.height*0.45,0,canvas.height);
          vig.addColorStop(0,'rgba(0,0,0,0)');
          vig.addColorStop(1,'rgba(0,0,0,0.58)');
          ctx.fillStyle=vig;
          ctx.fillRect(0,canvas.height*0.45,canvas.width,canvas.height*0.55);
        }else{
          drawSceneBackground(s,p);
        }

        // 2. Aplica transição visual SOMENTE no fundo (nunca mistura legendas!)
        if(fadeMs && transition==='dissolve' && i>0 && hasPreviousBg && elapsed<fadeMs){
          ctx.save();
          ctx.globalAlpha=Math.max(0, 1 - elapsed/fadeMs);
          ctx.drawImage(bgBuffer,0,0,canvas.width,canvas.height);
          ctx.restore();
        }
        if(fadeMs && transition==='fade'){
          const edge=Math.min(1, elapsed/fadeMs, (dur-elapsed)/fadeMs);
          ctx.fillStyle=`rgba(0,0,0,${1-Math.max(0,edge)})`;
          ctx.fillRect(0,0,canvas.width,canvas.height);
        }

        // 3. Salva o estado atual do fundo limpo (sem legenda) para a próxima transição
        bgCtx.clearRect(0,0,canvas.width,canvas.height);
        bgCtx.drawImage(canvas,0,0);
        hasPreviousBg=true;

        // 4. Desenha a legenda POR CIMA:
        // Se for o mesmo bloco de fala, a legenda permanece 100% estável mesmo trocando o vídeo!
        // Se mudou o bloco de fala, faz fade-in rápido no início e fade-out antes do fim para nunca sobrepor.
        let captionAlpha=1;
        const capFade=240;
        if(!sameGroupAsPrev && elapsed<capFade){
          captionAlpha=elapsed/capFade;
        }else if(!sameGroupAsNext && (dur-elapsed)<capFade){
          captionAlpha=Math.max(0,(dur-elapsed)/capFade);
        }
        drawCaptionOverlay(s, captionAlpha);

        await new Promise(r=>setTimeout(r,33));
      }

      if(video)video.pause();
      setStatus(`Exportando cena ${i+1} de ${state.scenes.length}…`);
    }

    if('speechSynthesis' in window)speechSynthesis.cancel();
    rec.stop();
    await stopped;
  }catch(err){
    console.error(err);
    if(rec&&rec.state!=='inactive'){try{rec.stop()}catch{}}
    setStatus('Erro na exportação: '+(err.message||err));
  }finally{
    if('speechSynthesis' in window)speechSynthesis.cancel();
    mediaEls.forEach(a=>{try{a.pause()}catch{}});
    if(audioCtx)try{await audioCtx.close()}catch{}
    stream.getTracks().forEach(t=>t.stop());
    $('exportBtn').disabled=false;
    $('exportBtn').textContent='▶ Exportar vídeo';
    state.index=0;
    renderScenes();
    drawPreview();
  }
}

$('exportBtn').onclick=exportVideo;
setVoiceMode('tts');
drawPreview();
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
