const $ = (s) => document.querySelector(s);
const views = {home: $("#homeView"), create: $("#createView"), projects: $("#projectsView")};
let projects = JSON.parse(localStorage.getItem("vs_projects") || "[]");
let currentProject = null;

function saveProjects(){ localStorage.setItem("vs_projects", JSON.stringify(projects)); renderProjects(); }
function showView(name){
  Object.entries(views).forEach(([key,el])=>el.classList.toggle("hidden",key!==name));
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===name));
  $("#crumb").textContent = ({home:"Visão geral",create:"Criar vídeo",projects:"Meus projetos"})[name];
  if(name==="projects") renderProjects();
  window.scrollTo({top:0,behavior:"smooth"});
}
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.view)));
$("#startCreate").addEventListener("click",()=>showView("create"));
$("#seeProjects").addEventListener("click",()=>showView("projects"));

function buildScript(data){
  const topic=data.topic.trim().replace(/[.!?]+$/,"");
  const tone=data.tone.toLowerCase();
  let hook = tone.includes("misterioso") ? `Existe algo sobre ${topic.toLowerCase()} que quase ninguém percebe...` :
    tone.includes("emocionante") ? `Imagine descobrir algo que pode mudar a maneira como você vê ${topic.toLowerCase()}.` :
    tone.includes("persuasivo") ? `Se você procura uma solução relacionada a ${topic.toLowerCase()}, preste atenção nisso.` :
    `Você já parou para pensar em ${topic.toLowerCase()}? O que vem agora pode surpreender você.`;
  let body = [
    `Primeiro, entenda o ponto principal: ${topic}. É aqui que começa a parte mais interessante dessa história.`,
    `Agora vem um detalhe que merece atenção. Muitas pessoas deixam isso passar, mas conhecer esse ponto muda a perspectiva.`,
    `E tem mais: quando você conecta essas informações, percebe por que esse assunto está chamando tanta atenção.`
  ];
  let ending = data.niche==="Produtos e vendas" ? `Se esse conteúdo ajudou, confira os detalhes e veja se essa solução faz sentido para você.` : `Qual desses pontos mais chamou sua atenção? Compartilhe sua opinião e siga para ver mais conteúdos como este.`;
  const words = [hook,...body,ending];
  const script = words.join("\n\n");
  const scenes = [
    {title:"Gancho visual",voice:hook,visual:`Comece com um close cinematográfico relacionado a “${topic}”. Use movimento rápido de câmera e texto curto na tela para despertar curiosidade.`,caption:"VOCÊ JÁ SABIA?"},
    {title:"Contexto",voice:body[0],visual:`Mostre uma imagem ou sequência que explique visualmente o tema “${topic}”. Use enquadramento vertical e movimento suave.`,caption:"ENTENDA O PONTO PRINCIPAL"},
    {title:"Revelação",voice:body[1],visual:`Apresente um detalhe visual surpreendente relacionado ao assunto. Faça uma aproximação gradual e destaque o elemento principal.`,caption:"UM DETALHE IMPORTANTE"},
    {title:"Conclusão",voice:body[2],visual:`Mostre uma composição que conecte as ideias apresentadas, com transição dinâmica e visual limpo.`,caption:"AGORA TUDO SE CONECTA"},
    {title:"Chamada para ação",voice:ending,visual:"Finalize com uma tela visualmente simples, animação de texto e espaço para a identidade do canal.",caption:"COMENTE E SIGA"}
  ];
  return {script,scenes};
}

$("#creatorForm").addEventListener("submit",e=>{
  e.preventDefault();
  const data={topic:$("#topic").value,niche:$("#niche").value,duration:$("#duration").value,platform:$("#platform").value,voice:$("#voice").value,tone:$("#tone").value};
  const generated=buildScript(data);
  currentProject={id:Date.now(),title:data.topic,created:new Date().toISOString(),data,...generated};
  projects.unshift(currentProject); projects=projects.slice(0,50); saveProjects();
  renderResult(currentProject);
  $("#resultArea").classList.remove("hidden");
  $("#resultArea").scrollIntoView({behavior:"smooth",block:"start"});
});

function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function renderResult(p){
  $("#resultArea").innerHTML=`
  <div class="result-card">
    <div class="result-head"><div><div class="eyebrow">ROTEIRO GERADO • RASCUNHO</div><h2>${escapeHtml(p.title)}</h2><span class="muted">${escapeHtml(p.data.duration)} segundos • ${escapeHtml(p.data.niche)} • ${escapeHtml(p.data.platform)}</span></div>
    <div class="result-actions"><button class="secondary-btn" id="copyScript">Copiar roteiro</button><button class="secondary-btn" id="exportProject">Exportar projeto</button></div></div>
    <h3 style="font:700 13px Manrope;margin:22px 0 8px">Roteiro de narração</h3>
    <div class="script-box" id="scriptText">${escapeHtml(p.script)}</div>
    <h3 style="font:700 13px Manrope;margin:22px 0 8px">Storyboard sugerido</h3>
    <div class="scene-list">${p.scenes.map((s,i)=>`<article class="scene"><div class="scene-number">0${i+1}</div><div><strong>${escapeHtml(s.title)}</strong><p>${escapeHtml(s.visual)}</p><small>TEXTO NA TELA: ${escapeHtml(s.caption)}</small></div></article>`).join("")}</div>
    <p class="muted" style="margin-top:15px">Importante: este é um roteiro-base gerado por regras locais, não por um modelo de IA conectado. Revise fatos e adapte o texto antes de publicar.</p>
  </div>`;
  $("#copyScript").addEventListener("click",async()=>{await navigator.clipboard.writeText(p.script);$("#copyScript").textContent="Copiado ✓";});
  $("#exportProject").addEventListener("click",()=>downloadFile(`${slug(p.title)}-viral-studio.json`,JSON.stringify(p,null,2),"application/json"));
}
function slug(s){return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,50)||"projeto";}
function downloadFile(name,content,type){const a=document.createElement("a");const url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);}
function card(p){return `<article class="project-card"><div class="project-meta">${new Date(p.created).toLocaleDateString("pt-BR")} • ${escapeHtml(p.data.niche)}</div><h3>${escapeHtml(p.title)}</h3><p>${escapeHtml(p.script.slice(0,105))}...</p><button class="secondary-btn" data-open="${p.id}">Abrir projeto →</button></article>`;}
function bindOpen(){document.querySelectorAll("[data-open]").forEach(b=>b.addEventListener("click",()=>{const p=projects.find(x=>x.id===Number(b.dataset.open));if(!p)return;showView("create");$("#resultArea").classList.remove("hidden");renderResult(p);$("#resultArea").scrollIntoView({behavior:"smooth"});}));}
function renderProjects(){
  const html=projects.length?projects.map(card).join(""):`<div class="empty-state">Nenhum projeto salvo ainda. Crie seu primeiro roteiro para vê-lo aqui.</div>`;
  $("#allProjects").innerHTML=html;$("#recentProjects").innerHTML=projects.length?projects.slice(0,3).map(card).join(""):`<div class="empty-state">Ainda não há projetos. Seu primeiro vídeo começa com uma ideia.</div>`;
  bindOpen();
}
renderProjects();
if("serviceWorker" in navigator && location.protocol!=="file:"){window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(console.warn));}
