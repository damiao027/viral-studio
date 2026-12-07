const $=id=>document.getElementById(id);
const state={
  media:[],
  scenes:[],
  voice:null,        // áudio importado pelo usuário
  generatedVoice:null, // {url, duration, segments:[{groupId, url, duration}]}
  music:null,
  voiceMode:'tts',   // 'tts' | 'upload'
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

// ============================================================================
// 1. MOTOR DE VOZ NEURAL HUMANA (PT-BR) + FALLBACK OFFLINE
// ============================================================================
// Gera áudio MP3 real (Blob/URL) para que:
// 1) A voz soe natural e humana (pt-BR-FranciscaNeural / pt-BR-AntonioNeural)
// 2) O áudio seja gravado DIRETAMENTE dentro do WebAudio -> MediaRecorder do vídeo
// 3) O tempo de cada cena acompanhe a duração real exata de cada bloco narrado!

function getSelectedNeuralVoiceName(){
  return $('voiceGender').value==='female' ? 'pt-BR-FranciscaNeural' : 'pt-BR-AntonioNeural';
}

function escapeXml(s=''){
  return String(s).replace(/[<>&'"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;',"'":'&apos;','"':'&quot;'}[c]));
}

// Síntese neural via Edge TTS WebSocket endpoint (vozes neurais Microsoft PT-BR gratuitas)
async function synthesizeEdgeNeuralSegment(text, voiceName, rateStr){
  const reqId=crypto.randomUUID().replace(/-/g,'');
  const wsUrl=`wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=6A5AA1D4EAFF4E9FB37E23D68491D6F4&ConnectionId=${reqId}`;

  return new Promise((resolve, reject)=>{
    let ws;
    const chunks=[];
    const timer=setTimeout(()=>{
      try{if(ws)ws.close()}catch{}
      reject(new Error('Tempo limite na síntese neural.'));
    }, 15000);

    try{
      ws=new WebSocket(wsUrl);
      ws.binaryType='arraybuffer';
    }catch(e){
      clearTimeout(timer);
      reject(e);
      return;
    }

    ws.onopen=()=>{
      const ts=new Date().toUTCString();
      const configMsg=`X-Timestamp:${ts}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}`;
      ws.send(configMsg);

      const ssml=`<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='pt-BR'><voice name='${voiceName}'><prosody pitch='+0Hz' rate='${rateStr}' volume='+0%'>${escapeXml(text)}</prosody></voice></speak>`;
      const ssmlMsg=`X-RequestId:${reqId}\r\nX-Timestamp:${ts}\r\nContent-Type:application/ssml+xml\r\nPath:ssml\r\n\r\n${ssml}`;
      ws.send(ssmlMsg);
    };

    ws.onmessage=(ev)=>{
      if(typeof ev.data==='string'){
        if(ev.data.includes('Path:turn.end')){
          clearTimeout(timer);
          try{ws.close()}catch{}
          if(!chunks.length){
            reject(new Error('Nenhum dado de áudio recebido.'));
            return;
          }
          const blob=new Blob(chunks,{type:'audio/mp3'});
          resolve(blob);
        }
      }else if(ev.data instanceof ArrayBuffer){
        const view=new DataView(ev.data);
        if(view.byteLength>2){
          const headerLen=view.getUint16(0);
          const audioOffset=2+headerLen;
          if(audioOffset<ev.data.byteLength){
            chunks.push(ev.data.slice(audioOffset));
          }
        }
      }
    };

    ws.onerror=()=>{
      clearTimeout(timer);
      reject(new Error('Falha de conexão com o serviço de voz neural.'));
    };
  });
}

// Fallback alternativo via endpoint TTS HTTP público caso WebSocket seja bloqueado pela rede/navegador
async function synthesizeFallbackHttpSegment(text, gender){
  const q=encodeURIComponent(text.slice(0,200));
  const url=`https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=pt-BR&q=${q}`;
  const res=await fetch(url);
  if(!res.ok)throw new Error('Fallback TTS indisponível.');
  return await res.blob();
}

async function getAudioBlobDuration(blob){
  const url=URL.createObjectURL(blob);
  return new Promise((resolve)=>{
    const a=new Audio(url);
    const done=(d)=>{URL.revokeObjectURL(url);resolve(d||2.5)};
    a.onloadedmetadata=()=>done(a.duration);
    a.onerror=()=>done(2.5);
    setTimeout(()=>done(2.5),5000);
  });
}

// Gera os áudios reais para cada grupo de fala do roteiro
async function generateAllNeuralSegments(silent=false){
  if(!state.scenes.length){
    if(!silent)alert('Cole o roteiro e clique em “Dividir em cenas” primeiro.');
    return null;
  }

  // Agrupa cenas que pertencem ao mesmo parágrafo/bloco de fala
  const groups=[];
  const map=new Map();
  state.scenes.forEach(s=>{
    if(!map.has(s.groupId)){
      const g={groupId:s.groupId, text:s.captionText, scenes:[]};
      map.set(s.groupId,g);
      groups.push(g);
    }
    map.get(s.groupId).scenes.push(s);
  });

  const voiceName=getSelectedNeuralVoiceName();
  const rateStr=$('ttsRate').value||'-4%';
  const btn=$('generateVoiceBtn');
  const statusEl=$('ttsStatus');

  btn.disabled=true;
  btn.textContent='Gerando voz neural…';

  // Limpa URLs anteriores
  if(state.generatedVoice?.segments){
    state.generatedVoice.segments.forEach(seg=>{try{URL.revokeObjectURL(seg.url)}catch{}});
  }
  if(state.generatedVoice?.fullUrl){
    try{URL.revokeObjectURL(state.generatedVoice.fullUrl)}catch{}
  }

  const segments=[];
  const allBlobs=[];
  let usedFallback=false;

  try{
    for(let i=0;i<groups.length;i++){
      const g=groups[i];
      statusEl.textContent=`Sintetizando voz neural humana: bloco ${i+1} de ${groups.length}…`;
      let blob=null;
      try{
        blob=await synthesizeEdgeNeuralSegment(g.text, voiceName, rateStr);
      }catch(err){
        console.warn('Edge neural falhou, tentando fallback HTTP:', err);
        usedFallback=true;
        blob=await synthesizeFallbackHttpSegment(g.text, $('voiceGender').value);
      }
      const dur=await getAudioBlobDuration(blob);
      const url=URL.createObjectURL(blob);
      segments.push({groupId:g.groupId, url, duration:dur, blob});
      allBlobs.push(blob);

      // Atualiza automaticamente a duração das cenas visuais deste grupo para bater com a fala real!
      const perScene=Number((Math.max(2.0, dur) / g.scenes.length).toFixed(2));
      g.scenes.forEach(sc=>sc.duration=perScene);
    }

    const combinedBlob=new Blob(allBlobs,{type:'audio/mp3'});
    const fullUrl=URL.createObjectURL(combinedBlob);
    const totalDur=segments.reduce((acc,x)=>acc+x.duration,0);

    state.generatedVoice={segments, fullUrl, duration:totalDur};

    const dl=$('downloadVoiceLink');
    dl.href=fullUrl;
    dl.classList.remove('hidden');

    renderScenes();
    drawPreview();
    updateAudioStatus();
    statusEl.textContent=`✅ Voz neural gerada (${totalDur.toFixed(1)}s · ${usedFallback?'modo compatibilidade':'PT-BR Neural HD'}). Tempos das cenas sincronizados!`;
    return state.generatedVoice;
  }catch(err){
    console.error(err);
    statusEl.textContent='⚠️ Não foi possível gerar a voz online agora. Verifique sua conexão ou envie um arquivo MP3 de fala.';
    if(!silent)alert('Não foi possível gerar a voz neural online: '+(err.message||err));
    return null;
  }finally{
    btn.disabled=false;
    btn.textContent='✦ Gerar áudio da narração agora';
  }
}

$('testVoiceBtn').onclick=async()=>{
  const btn=$('testVoiceBtn');
  btn.disabled=true;
  btn.textContent='Carregando amostra…';
  try{
    const sampleText=state.scenes[0]?.captionText || $('script').value.trim().split(/\n/)[0] || 'Deus conhece até aquilo que você não consegue contar para ninguém.';
    let blob;
    try{
      blob=await synthesizeEdgeNeuralSegment(sampleText, getSelectedNeuralVoiceName(), $('ttsRate').value||'-4%');
    }catch{
      blob=await synthesizeFallbackHttpSegment(sampleText, $('voiceGender').value);
    }
    const url=URL.createObjectURL(blob);
    const a=new Audio(url);
    a.volume=Math.min(1, Number($('voiceVol').value)||1);
    a.onended=()=>URL.revokeObjectURL(url);
    await a.play();
  }catch(e){
    alert('Não foi possível reproduzir a amostra: '+(e.message||e));
  }finally{
    btn.disabled=false;
    btn.textContent='▶ Ouvir amostra da voz';
  }
};

$('generateVoiceBtn').onclick=()=>generateAllNeuralSegments(false);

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
    hintEl.textContent='Desative “Gerar voz neural natural” acima para enviar um MP3/WAV';
  }else{
    bEl.textContent='Upload de fala';
    hintEl.textContent=state.voice?`Arquivo: ${state.voice.file.name}`:'Importe um áudio gravado ou gerado por outra ferramenta';
  }
  updateAudioStatus();
  if(state.scenes.length)recalculateSceneTimings();
}

$('modeTtsBtn').onclick=()=>setVoiceMode('tts');
$('modeUploadBtn').onclick=()=>setVoiceMode('upload');

// ============================================================================
// 2. ROTEIRO, CENAS E PERSISTÊNCIA DE LEGENDA
// ============================================================================
function estimateSpeechSeconds(text){
  const words=(text.trim().match(/\S+/g)||[]).length;
  return Math.max(2.6, (words / 2.35) + 0.45);
}

function splitScript(){
  const raw=$('script').value.trim();
  if(!raw){alert('Cole seu roteiro primeiro.');return}
  const motivational=$('motivationalMode')?.checked;
  const baseCut=Number($('duration').value)||2.5;

  let blocks=raw.split(/\n\s*\n/).map(x=>x.trim()).filter(Boolean);
  if(blocks.length<2){
    blocks=(raw.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[raw]).map(x=>x.trim()).filter(Boolean);
  }

  const newScenes=[];
  blocks.forEach((blockText,bIdx)=>{
    const isHook=motivational && bIdx===0;
    const isCta=motivational && bIdx===blocks.length-1 && blocks.length>1;
    const speechDur=estimateSpeechSeconds(blockText);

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
        captionText:blockText,
        text:blockText,
        mediaId:null,
        duration:subDur,
        motion:$('motion').value,
        role:isHook?'hook':(isCta?'cta':'body')
      });
    }
  });

  state.scenes=newScenes;
  state.generatedVoice=null;
  $('downloadVoiceLink').classList.add('hidden');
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
    state.scenes.forEach(sc=>{if(sc.groupId===gid){sc.captionText=val;sc.text=val;}});
    state.generatedVoice=null;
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

// ============================================================================
// 3. BUSCA PIXABAY (COM SELEÇÃO DE RESOLUÇÃO SEGURA PARA MOBILE/WEB)
// ============================================================================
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
    // Prioriza 'medium' (HD 720p/1080p leve) antes de 'large' (4K pesado que trava decodificador no celular)
    const best=v.videos?.medium?.url ? v.videos.medium : (v.videos?.small?.url ? v.videos.small : v.videos?.large);
    return best?.url?{id:String(v.id),url:best.url,width:best.width,height:best.height,duration:v.duration,thumb:best.thumbnail||v.videos?.small?.thumbnail||'',user:v.user||'Pixabay',tags:v.tags||'Vídeo',pageURL:v.pageURL}:null;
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
    await new Promise(r=>setTimeout(r,450));
  }
  renderScenes();
  drawPreview();
};

// ============================================================================
// 4. RENDERIZAÇÃO VISUAL (CANVAS)
// ============================================================================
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
  const blockH=lines.length*lineH;
  const startY=isHook ? (canvas.height*0.52 - blockH/2) : (canvas.height - 420 - blockH);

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
    ctx.fillText('Viral Studio v5',540,910);
    ctx.font='38px sans-serif';
    ctx.fillText('Voz Neural Humana & Exportação Segura',540,990);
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

// ============================================================================
// 5. ÁUDIO E EXPORTAÇÃO BLINDADA CONTRA TRAVAMENTOS
// ============================================================================
function updateAudioStatus(){
  const parts=[];
  if(state.voiceMode==='tts'){
    const g=$('voiceGender').value==='female'?'Francisca (Feminina)':'Antonio (Masculino)';
    const ready=state.generatedVoice ? `pronta (${state.generatedVoice.duration.toFixed(1)}s)` : 'será gerada automaticamente ao exportar';
    parts.push(`Voz Neural: ${g} · ${ready}`);
  }else if(state.voice){
    parts.push(`Fala enviada: ${state.voice.file.name}`);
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

// Carrega vídeo com timeout estrito e limpeza de decodificador para nunca travar na cena 9/11
async function loadVideoSafe(url, timeoutMs=6500){
  return new Promise((resolve)=>{
    const v=document.createElement('video');
    v.crossOrigin='anonymous';
    v.muted=true;
    v.playsInline=true;
    v.loop=true;
    v.preload='auto';

    let settled=false;
    const finish=(ok)=>{
      if(settled)return;
      settled=true;
      clearTimeout(timer);
      v.onloadeddata=null;
      v.onerror=null;
      if(!ok){
        try{v.pause();v.removeAttribute('src');v.load()}catch{}
        resolve(null);
      }else{
        resolve(v);
      }
    };

    const timer=setTimeout(()=>finish(false), timeoutMs);
    v.onloadeddata=()=>finish(true);
    v.onerror=()=>finish(false);
    v.src=url;
    v.load();
  });
}

function disposeVideoElement(v){
  if(!v)return;
  try{
    v.pause();
    v.removeAttribute('src');
    v.load();
  }catch{}
}

async function exportVideo(){
  if(!state.scenes.length){alert('Crie pelo menos uma cena.');return}
  if(!window.MediaRecorder||!canvas.captureStream){alert('Este navegador não oferece exportação de vídeo. Atualize o Chrome e tente novamente.');return}
  let mime=supportedMime();
  if(!mime){alert('Seu navegador não oferece um formato de gravação compatível.');return}

  const setStatus=t=>$('exportStatus').textContent=t;
  $('exportBtn').disabled=true;
  $('exportBtn').textContent='Preparando…';

  // Se o usuário escolheu Voz Neural e ainda não gerou, gera agora antes de começar a gravar!
  if(state.voiceMode==='tts' && !state.generatedVoice){
    setStatus('Gerando narração com voz neural humana antes de iniciar o vídeo…');
    await generateAllNeuralSegments(true);
  }

  const stream=canvas.captureStream(30);
  let audioCtx=null, mediaEls=[], rec=null, finished=false;
  const activeSegmentAudios=[];

  const bgBuffer=document.createElement('canvas');
  bgBuffer.width=canvas.width;
  bgBuffer.height=canvas.height;
  const bgCtx=bgBuffer.getContext('2d');

  try{
    const hasUploadedVoice=state.voiceMode==='upload' && state.voice;
    const hasNeuralVoice=state.voiceMode==='tts' && state.generatedVoice?.segments?.length;
    const hasMusic=!!state.music;

    audioCtx=new (window.AudioContext||window.webkitAudioContext)();
    const dest=audioCtx.createMediaStreamDestination();

    // Oscilador inaudível mantém a trilha de áudio aberta sem cortes no MediaRecorder
    const silentOsc=audioCtx.createOscillator();
    const silentGain=audioCtx.createGain();
    silentGain.gain.value=0.0001;
    silentOsc.connect(silentGain).connect(dest);
    silentOsc.start();

    const voiceGainNode=audioCtx.createGain();
    voiceGainNode.gain.value=Number($('voiceVol').value)||1;
    voiceGainNode.connect(dest);

    if(hasUploadedVoice){
      const a=new Audio(state.voice.url);
      const src=audioCtx.createMediaElementSource(a);
      src.connect(voiceGainNode);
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

    const options={videoBitsPerSecond:5500000};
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
        setStatus(`✅ Vídeo exportado com sucesso! (${(blob.size/1024/1024).toFixed(1)} MB · ${actualType.includes('mp4')?'MP4':'WebM'})`);
        resolve();
      };
      rec.onerror=e=>reject(e.error||new Error('Erro do gravador do navegador.'));
    });

    $('exportBtn').textContent='Exportando…';
    if(audioCtx.state==='suspended')await audioCtx.resume();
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

    // Pré-carrega a primeira cena antes do loop
    let currentVideo=null;
    const firstMedia=state.media.find(x=>x.id===state.scenes[0]?.mediaId);
    if(firstMedia?.type==='video'){
      currentVideo=await loadVideoSafe(firstMedia.url, 6500);
    }

    for(let i=0;i<state.scenes.length;i++){
      state.index=i;
      const s=state.scenes[i];
      const prevScene=i>0?state.scenes[i-1]:null;
      const nextScene=i<state.scenes.length-1?state.scenes[i+1]:null;

      const sameGroupAsPrev=prevScene && prevScene.groupId===s.groupId;
      const sameGroupAsNext=nextScene && nextScene.groupId===s.groupId;

      setStatus(`Exportando cena ${i+1} de ${state.scenes.length}…`);
      renderScenes();

      // Toca o segmento de áudio neural sincronizado dentro do AudioContext (grava direto no vídeo!)
      if(hasNeuralVoice && s.groupId!==lastSpokenGroupId){
        lastSpokenGroupId=s.groupId;
        const seg=state.generatedVoice.segments.find(x=>x.groupId===s.groupId);
        if(seg){
          const segAudio=new Audio(seg.url);
          const segSrc=audioCtx.createMediaElementSource(segAudio);
          segSrc.connect(voiceGainNode);
          activeSegmentAudios.push(segAudio);
          await segAudio.play().catch(e=>console.warn('Falha ao tocar segmento neural:',e));
        }
      }

      // Inicia reprodução do vídeo da cena atual (se carregou dentro do timeout)
      if(currentVideo){
        currentVideo.currentTime=0;
        await currentVideo.play().catch(()=>{});
      }

      // Pré-carrega a PRÓXIMA cena em paralelo enquanto a atual roda, com timeout de 5s para nunca travar!
      let nextVideoPromise=Promise.resolve(null);
      if(nextScene){
        const nextMedia=state.media.find(x=>x.id===nextScene.mediaId);
        if(nextMedia?.type==='video'){
          nextVideoPromise=loadVideoSafe(nextMedia.url, 5500);
        }
      }

      const start=performance.now();
      const dur=Math.max(1.5,(s.duration||2.5))*1000;

      while(performance.now()-start<dur){
        const now=performance.now();
        const elapsed=now-start;
        const p=Math.min(1,elapsed/dur);

        if(currentVideo && currentVideo.readyState>=2){
          ctx.fillStyle='#0c121e';
          ctx.fillRect(0,0,canvas.width,canvas.height);
          drawImageCover(currentVideo,p);
          const vig=ctx.createLinearGradient(0,canvas.height*0.45,0,canvas.height);
          vig.addColorStop(0,'rgba(0,0,0,0)');
          vig.addColorStop(1,'rgba(0,0,0,0.58)');
          ctx.fillStyle=vig;
          ctx.fillRect(0,canvas.height*0.45,canvas.width,canvas.height*0.55);
        }else{
          drawSceneBackground(s,p);
        }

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

        bgCtx.clearRect(0,0,canvas.width,canvas.height);
        bgCtx.drawImage(canvas,0,0);
        hasPreviousBg=true;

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

      // Libera imediatamente o decodificador de hardware da cena que terminou!
      disposeVideoElement(currentVideo);
      currentVideo=await nextVideoPromise;
    }

    rec.stop();
    await stopped;
  }catch(err){
    console.error(err);
    if(rec&&rec.state!=='inactive'){try{rec.stop()}catch{}}
    setStatus('Erro na exportação: '+(err.message||err));
  }finally{
    mediaEls.forEach(a=>{try{a.pause()}catch{}});
    activeSegmentAudios.forEach(a=>{try{a.pause()}catch{}});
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
