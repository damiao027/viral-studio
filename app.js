const $=id=>document.getElementById(id);
const state={media:[],scenes:[],voice:null,music:null,index:0,urls:[],recording:false};
const canvas=$('preview'),ctx=canvas.getContext('2d');let raf=0;
function fileUrl(file){return URL.createObjectURL(file)}
function splitScript(){const raw=$('script').value.trim();if(!raw){alert('Cole seu roteiro primeiro.');return}
 let parts=raw.split(/\n\s*\n/).map(x=>x.trim()).filter(Boolean);
 if(parts.length<2){const sentences=raw.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[raw];parts=[];let chunk='';for(const s of sentences){chunk+=(chunk?' ':'')+s.trim();if(chunk.length>115){parts.push(chunk);chunk=''}}if(chunk)parts.push(chunk)}
 state.scenes=parts.map((text,i)=>({text,mediaId:null,duration:Number($('duration').value),motion:$('motion').value}));
 state.index=0;renderScenes();drawPreview();
}
$('splitBtn').onclick=splitScript;
$('mediaInput').onchange=e=>{for(const f of e.target.files){const item={id:crypto.randomUUID(),file:f,url:fileUrl(f),type:f.type.startsWith('video')?'video':'image'};state.media.push(item)}
 renderMedia();renderScenes();e.target.value=''};
function renderMedia(){const el=$('mediaBin');if(!state.media.length){el.innerHTML='<p class="muted">Suas mídias importadas aparecerão aqui.</p>';return}
 el.innerHTML=state.media.map(m=>`<div class="media-thumb" data-id="${m.id}">${m.type==='image'?`<img src="${m.url}">`:`<video src="${m.url}" muted></video>`}<small>${m.file.name}</small></div>`).join('')}
function renderScenes(){const el=$('scenes');$('sceneCounter').textContent=state.scenes.length?`${state.index+1} / ${state.scenes.length}`:'0 / 0';if(!state.scenes.length){el.innerHTML='<div class="empty">Cole um roteiro e toque em “Dividir em cenas”.</div>';return}
 el.innerHTML=state.scenes.map((s,i)=>{const m=state.media.find(x=>x.id===s.mediaId);return `<article class="scene ${i===state.index?'active':''}" data-index="${i}"><div class="scene-pic">${m?(m.type==='image'?`<img src="${m.url}" style="width:100%;height:100%;object-fit:cover;border-radius:8px">`:'🎬'): 'Cena '+(i+1)}</div><div><textarea data-text="${i}">${escapeHtml(s.text)}</textarea><div class="scene-tools"><select data-media="${i}"><option value="">Sem mídia</option>${state.media.map(x=>`<option value="${x.id}" ${s.mediaId===x.id?'selected':''}>${escapeHtml(x.file.name.slice(0,20))}</option>`).join('')}</select><button data-up="${i}">↑</button><button data-down="${i}">↓</button><button data-preview="${i}">Prévia</button><button data-del="${i}">Excluir</button></div></div></article>`}).join('');
 el.querySelectorAll('[data-text]').forEach(x=>x.oninput=()=>state.scenes[+x.dataset.text].text=x.value);
 el.querySelectorAll('[data-media]').forEach(x=>x.onchange=()=>{state.scenes[+x.dataset.media].mediaId=x.value||null;renderScenes();drawPreview()});
 el.querySelectorAll('[data-up]').forEach(x=>x.onclick=()=>move(+x.dataset.up,-1));
 el.querySelectorAll('[data-down]').forEach(x=>x.onclick=()=>move(+x.dataset.down,1));
 el.querySelectorAll('[data-preview]').forEach(x=>x.onclick=()=>{state.index=+x.dataset.preview;renderScenes();drawPreview()});
 el.querySelectorAll('[data-del]').forEach(x=>x.onclick=()=>{state.scenes.splice(+x.dataset.del,1);state.index=Math.max(0,Math.min(state.index,state.scenes.length-1));renderScenes();drawPreview()});
}
function escapeHtml(s){return s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function move(i,d){const j=i+d;if(j<0||j>=state.scenes.length)return;[state.scenes[i],state.scenes[j]]=[state.scenes[j],state.scenes[i]];state.index=j;renderScenes();drawPreview()}
function wrapText(text,max){const words=text.split(/\s+/),lines=[];let line='';for(const w of words){const t=line?line+' '+w:w;if(ctx.measureText(t).width>max&&line){lines.push(line);line=w}else line=t}if(line)lines.push(line);return lines}
function drawImageCover(img,t=0){const iw=img.videoWidth||img.naturalWidth,ih=img.videoHeight||img.naturalHeight;if(!iw||!ih)return;const scale=Math.max(canvas.width/iw,canvas.height/ih)*(1+( $('motion').value==='zoom'?0.10*t:0));const w=iw*scale,h=ih*scale;let x=(canvas.width-w)/2,y=(canvas.height-h)/2;if($('motion').value==='pan')x-=Math.sin(t*Math.PI)*w*.06;ctx.drawImage(img,x,y,w,h)}
function drawPreview(t=0){ctx.fillStyle='#101827';ctx.fillRect(0,0,canvas.width,canvas.height);const s=state.scenes[state.index];if(!s){ctx.fillStyle='#aeb8ca';ctx.textAlign='center';ctx.font='bold 60px sans-serif';ctx.fillText('Viral Studio',540,920);ctx.font='40px sans-serif';ctx.fillText('Sua prévia aparecerá aqui',540,1010);return}
 const m=state.media.find(x=>x.id===s.mediaId);if(m){if(m.type==='image'){let img=m._img;if(!img){img=new Image();img.src=m.url;m._img=img;img.onload=()=>drawPreview()}if(img.complete)drawImageCover(img,t)}
 else {let v=m._video;if(!v){v=document.createElement('video');v.src=m.url;v.muted=true;v.playsInline=true;m._video=v}if(v.readyState>=2)drawImageCover(v,t);else{v.onloadeddata=()=>drawPreview()}}}
 else{const grad=ctx.createLinearGradient(0,0,canvas.width,canvas.height);grad.addColorStop(0,'#202d48');grad.addColorStop(1,'#513b83');ctx.fillStyle=grad;ctx.fillRect(0,0,canvas.width,canvas.height)}
 if($('showCaptions').checked){ctx.font='bold 68px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';const lines=wrapText(s.text,canvas.width-140).slice(0,5);const lineH=86;const start=canvas.height-260-lines.length*lineH;ctx.fillStyle='rgba(0,0,0,.62)';const max=Math.max(...lines.map(l=>ctx.measureText(l).width))+38;ctx.fillRect((canvas.width-max)/2,start-18,max,lines.length*lineH+36);ctx.fillStyle='#fff';lines.forEach((l,i)=>ctx.fillText(l,canvas.width/2,start+i*lineH+lineH/2))}
}
$('prevBtn').onclick=()=>{if(state.scenes.length){state.index=Math.max(0,state.index-1);renderScenes();drawPreview()}};
$('nextBtn').onclick=()=>{if(state.scenes.length){state.index=Math.min(state.scenes.length-1,state.index+1);renderScenes();drawPreview()}};
$('duration').onchange=()=>state.scenes.forEach(s=>s.duration=+$('duration').value);
$('motion').onchange=drawPreview;$('showCaptions').onchange=drawPreview;
function setAudio(which,file){if(state[which]?.url)URL.revokeObjectURL(state[which].url);state[which]=file?{file,url:fileUrl(file)}:null;const names=[state.voice?.file.name,state.music?.file.name].filter(Boolean);$('audioStatus').textContent=names.length?'Áudios: '+names.join(' · '):'Nenhum áudio importado.'}
$('voiceInput').onchange=e=>setAudio('voice',e.target.files[0]);$('musicInput').onchange=e=>setAudio('music',e.target.files[0]);
function supportedMime(){return ['video/mp4;codecs=h264,aac','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(x=>MediaRecorder.isTypeSupported(x))||''}
async function exportVideo(){if(!state.scenes.length){alert('Crie pelo menos uma cena.');return}if(!window.MediaRecorder||!canvas.captureStream){alert('Este navegador não oferece exportação de vídeo. Tente Chrome atualizado.');return}
 const mime=supportedMime();if(!mime){alert('Formato de gravação não suportado neste navegador.');return}
 const fps=30,stream=canvas.captureStream(fps);let audioCtx=null,mediaEls=[];
 try{if(state.voice||state.music){audioCtx=new AudioContext();const dest=audioCtx.createMediaStreamDestination();for(const [track,vol] of [[state.voice,1],[state.music,.18]]){if(!track)continue;const a=new Audio(track.url);a.loop=track===state.music;a.volume=1;const src=audioCtx.createMediaElementSource(a);const gain=audioCtx.createGain();gain.gain.value=vol;src.connect(gain).connect(dest);mediaEls.push(a)}dest.stream.getAudioTracks().forEach(t=>stream.addTrack(t));}
 const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:10000000});const chunks=[];rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};rec.onstop=()=>{const blob=new Blob(chunks,{type:mime});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='viral-studio-video.'+(mime.includes('mp4')?'mp4':'webm');a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);$('exportStatus').textContent=`Exportação concluída: ${(blob.size/1024/1024).toFixed(1)} MB · ${mime.includes('mp4')?'MP4':'WebM'}.`;};
 $('exportBtn').disabled=true;$('exportBtn').textContent='Exportando…';$('exportStatus').textContent='Renderizando cenas. Mantenha esta página aberta.';
 if(audioCtx)await audioCtx.resume();mediaEls.forEach(a=>{a.currentTime=0;a.play().catch(()=>{})});rec.start(500);
 const total=state.scenes.reduce((a,s)=>a+(s.duration||4),0);let elapsed=0;
 for(let i=0;i<state.scenes.length;i++){state.index=i;renderScenes();const s=state.scenes[i],m=state.media.find(x=>x.id===s.mediaId);let video=null;if(m?.type==='video'){video=m._video||document.createElement('video');m._video=video;if(video.src!==m.url)video.src=m.url;video.muted=true;video.playsInline=true;await new Promise(resolve=>{if(video.readyState>=2)resolve();else{video.onloadeddata=resolve;video.onerror=resolve}});video.currentTime=0;video.play().catch(()=>{})}
 const start=performance.now(),dur=(s.duration||4)*1000;while(performance.now()-start<dur){const p=Math.min(1,(performance.now()-start)/dur);if(video&&video.readyState>=2){ctx.fillStyle='#111';ctx.fillRect(0,0,canvas.width,canvas.height);drawImageCover(video,p)}else drawPreview(p);await new Promise(r=>setTimeout(r,33))}if(video)video.pause();elapsed+=dur}
 rec.stop();mediaEls.forEach(a=>a.pause());if(audioCtx)await audioCtx.close();$('exportBtn').textContent='▶ Exportar vídeo';$('exportBtn').disabled=false;state.index=0;renderScenes();drawPreview();
 }catch(err){console.error(err);$('exportStatus').textContent='Não foi possível exportar: '+err.message;$('exportBtn').disabled=false;$('exportBtn').textContent='▶ Exportar vídeo';}
}
$('exportBtn').onclick=exportVideo;
drawPreview();
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
