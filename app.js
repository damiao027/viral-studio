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

const clean = value => value.trim().replace(/[.!?]+$/g,"");
const lower = value => value.toLocaleLowerCase("pt-BR");
function isFaithTopic(data){
  const text = lower(`${data.topic} ${data.niche}`);
  return /fé|espiritual|oração|oracao|salmo|bíblia|biblia|deus|jesus|cristo|igreja|evangelho/.test(text);
}
function makeFaithContent(data){
  const topic = clean(data.topic);
  const t = lower(topic);
  const psalm139 = /139/.test(t) && /salmo/.test(t);
  const morning = /manhã|manha|amanhecer|ao acordar|começar o dia|comecar o dia/.test(t);
  if(psalm139){
    const opening = morning
      ? "Antes de começar este dia, lembre-se: Deus conhece você por inteiro. O Salmo 139 nos lembra que você nunca está invisível para Ele."
      : "O Salmo 139 nos lembra de uma verdade profunda: Deus conhece você por inteiro e sabe o que se passa no seu coração.";
    const reflection = "Ele conhece seus pensamentos, suas lutas e até as lágrimas que ninguém vê. Sua presença permanece mesmo nos dias difíceis.";
    const application = morning
      ? "Entregue a Ele suas preocupações. Peça sabedoria para escolher, serenidade para enfrentar desafios e amor para tratar as pessoas."
      : "Converse com Deus com sinceridade. Entregue suas preocupações e peça que Ele oriente suas escolhas e seus próximos passos.";
    const prayer = "Senhor, obrigado porque Tu me conheces e estás comigo. Guia meus passos, acalma meu coração e ajuda-me a viver este dia com fé. Amém.";
    const close = "Se esta oração falou com você, escreva AMÉM e compartilhe com alguém que precisa dessa mensagem.";
    return {hook:opening,body:[reflection,application],prayer,ending:close,title: morning?"Comece o dia na presença de Deus | Salmo 139":"Deus conhece você por inteiro | Salmo 139",captions:["DEUS CONHECE VOCÊ","VOCÊ NÃO ESTÁ INVISÍVEL","ENTREGUE SEU DIA A DEUS","UMA ORAÇÃO DE CONFIANÇA","ESCREVA AMÉM"]};
  }
  const hook = `Talvez você esteja precisando ouvir esta mensagem sobre ${topic.toLowerCase()} hoje.`;
  const reflection = "A fé não significa que todos os dias serão fáceis. Significa encontrar força para continuar, buscar sabedoria nas decisões e lembrar que você pode apresentar suas preocupações a Deus.";
  const application = "Separe um instante para refletir: o que você precisa entregar a Deus hoje? Faça isso com sinceridade e procure transformar essa confiança em atitudes de amor, paciência e esperança.";
  const prayer = "Senhor, ilumina meus pensamentos e minhas escolhas. Dá-me força para enfrentar o que não posso controlar, humildade para aprender e um coração disposto a fazer o bem. Amém.";
  return {hook,body:[reflection,application],prayer,ending:"Se esta mensagem fortaleceu sua fé, escreva AMÉM e compartilhe com alguém que também precisa de uma palavra de esperança.",title:`Uma mensagem de fé sobre ${topic}`,captions:["UMA PALAVRA PARA HOJE","ENCONTRE FORÇA NA FÉ","REflITA COM CARINHO","FAÇA ESTA ORAÇÃO","COMPARTILHE ESPERANÇA"]};
}
function makeGeneralContent(data){
  const topic=clean(data.topic), t=topic.toLowerCase();
  const hook = data.tone.includes("Misterioso") ? `Existe um aspecto de ${t} que merece ser observado com mais atenção.` : data.tone.includes("Emocionante") ? `Às vezes, uma nova perspectiva sobre ${t} pode mudar a forma como enxergamos as coisas.` : data.tone.includes("Persuasivo") ? `Antes de escolher qualquer solução relacionada a ${t}, considere estes pontos.` : `O que você precisa entender sobre ${t} vai além de uma primeira impressão.`;
  const templates={
    "Curiosidades":[`Para começar, observe o que torna ${t} tão interessante. O contexto é importante para entender o assunto sem tirar conclusões precipitadas.`,`Um segundo ponto é separar informação confirmada de suposição. Isso ajuda a perceber o que realmente sabemos e o que ainda precisa ser investigado.`],
    "Histórias":[`Toda história fica mais clara quando conhecemos o contexto. Em ${t}, vale prestar atenção às escolhas, aos desafios e às consequências que ajudam a explicar o caminho percorrido.`,`O detalhe mais importante não é apenas o que aconteceu, mas o que podemos aprender com essa sequência de acontecimentos.`],
    "Motivação":[`Grandes mudanças raramente acontecem de uma só vez. O primeiro passo é definir uma atitude pequena e possível que aproxime você do resultado que deseja.`,`Quando surgir um obstáculo, ajuste o plano em vez de abandonar o objetivo. Consistência vale mais do que esperar pelo momento perfeito.`],
    "Produtos e vendas":[`Antes de comprar, pense no problema que você deseja resolver e confira se este produto atende à sua necessidade.`,`Compare características, medidas, avaliações verificadas, garantia e condições de entrega. Uma boa escolha é aquela que faz sentido para você, não apenas a que parece atraente no anúncio.`],
    "Educação":[`Vamos dividir o assunto em uma ideia simples: primeiro, entenda o conceito central de ${t}. Depois, observe como ele aparece em situações do dia a dia.`,`Para fixar o aprendizado, tente explicar essa ideia com suas próprias palavras e procure um exemplo prático. Isso ajuda a identificar o que já ficou claro e o que merece revisão.`],
    "Tecnologia":[`Para entender ${t}, comece pela função que ele desempenha e pelo problema que pretende resolver. O contexto de uso faz diferença.`,`Também é importante avaliar benefícios, limitações, privacidade e facilidade de uso antes de adotar qualquer tecnologia.`]
  };
  const body=templates[data.niche]||[`O primeiro passo para compreender ${t} é identificar a ideia principal e observar o contexto em que ela aparece. Evite tirar conclusões com base em apenas um detalhe.`,`Depois, considere diferentes perspectivas e procure exemplos concretos. Assim, você consegue formar uma opinião mais consciente sobre o assunto.`];
  const ending=data.niche==="Produtos e vendas"?"Quer conferir se essa opção combina com o que você procura? Veja as informações completas antes de decidir e deixe sua dúvida nos comentários.":"Qual desses pontos fez mais sentido para você? Conte nos comentários e siga para acompanhar os próximos conteúdos.";
  return {hook,body,prayer:null,ending,title:`${topic} explicado de forma simples`,captions:["PRESTE ATENÇÃO","ENTENDA O CONTEXTO","UM PONTO IMPORTANTE","PENSE NISSO","CONTE SUA OPINIÃO"]};
}
function fitToDuration(parts){ return parts; }
function buildScript(data){
  const faith=isFaithTopic(data);
  const content=faith?makeFaithContent(data):makeGeneralContent(data);
  let parts=content.prayer?[content.hook,...content.body,content.prayer,content.ending]:[content.hook,...content.body,content.ending];
  parts=fitToDuration(parts,Number(data.duration));
  const labels=content.prayer?["Abertura","Reflexão","Aplicação","Oração","Convite"]:["Gancho","Contexto","Desenvolvimento","Conclusão","Chamada para ação"];
  const captions=content.captions;
  const script=parts.join("\n\n");
  const scenes=parts.map((voice,i)=>({title:labels[i]||`Cena ${i+1}`,voice,visual:i===0?`Abra com uma imagem vertical que represente “${clean(data.topic)}”, com movimento suave e foco no gancho.`:i===parts.length-1?"Finalize com uma tela limpa, texto grande e espaço para a identidade do canal.":`Mostre imagens de apoio coerentes com a fala: ${voice.slice(0,95)}...`,caption:captions[i]||"REFLITA SOBRE ISSO"}));
  const tags=faith?["#oração","#fé","#salmo139","#deus","#palavradedeus"]:[`#${slug(data.niche).replace(/-/g,"")}`,"#shorts","#reels","#tiktok","#aprendizado"];
  return {script,scenes,title:content.title,description:`${content.title}. Assista, reflita e compartilhe sua opinião.`,hashtags:tags.join(" "),generator:"Motor local de roteiro — sem IA externa"};
}

$("#creatorForm").addEventListener("submit",e=>{
  e.preventDefault();
  const data={topic:$("#topic").value,niche:$("#niche").value,duration:$("#duration").value,platform:$("#platform").value,voice:$("#voice").value,tone:$("#tone").value};
  const generated=buildScript(data);
  currentProject={id:Date.now(),title:generated.title,created:new Date().toISOString(),data,...generated};
  projects.unshift(currentProject); projects=projects.slice(0,50); saveProjects();
  renderResult(currentProject);
  $("#resultArea").classList.remove("hidden");
  $("#resultArea").scrollIntoView({behavior:"smooth",block:"start"});
});

function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function renderResult(p){
  $("#resultArea").innerHTML=`
  <div class="result-card">
    <div class="result-head"><div><div class="eyebrow">ROTEIRO GERADO • ${escapeHtml(p.generator||"MOTOR LOCAL")}</div><h2>${escapeHtml(p.title||p.data.topic)}</h2><span class="muted">${escapeHtml(p.data.duration)} segundos • ${escapeHtml(p.data.niche)} • ${escapeHtml(p.data.platform)}</span></div>
    <div class="result-actions"><button class="secondary-btn" id="copyScript">Copiar roteiro</button><button class="secondary-btn" id="exportProject">Exportar projeto</button></div></div>
    <h3 style="font:700 13px Manrope;margin:22px 0 8px">Roteiro de narração</h3>
    <div class="script-box" id="scriptText">${escapeHtml(p.script)}</div>
    <h3 style="font:700 13px Manrope;margin:22px 0 8px">Título sugerido</h3><div class="script-box">${escapeHtml(p.title||p.data.topic)}</div>
    <h3 style="font:700 13px Manrope;margin:22px 0 8px">Descrição e hashtags</h3><div class="script-box">${escapeHtml(p.description||"")}\n\n${escapeHtml(p.hashtags||"")}</div>
    <h3 style="font:700 13px Manrope;margin:22px 0 8px">Storyboard sugerido</h3>
    <div class="scene-list">${p.scenes.map((s,i)=>`<article class="scene"><div class="scene-number">0${i+1}</div><div><strong>${escapeHtml(s.title)}</strong><p><b>Narração:</b> ${escapeHtml(s.voice||"")}</p><p><b>Visual:</b> ${escapeHtml(s.visual)}</p><small>TEXTO NA TELA: ${escapeHtml(s.caption)}</small></div></article>`).join("")}</div>
    <p class="muted" style="margin-top:15px">Este roteiro é criado por modelos e regras locais no navegador, sem conexão com IA externa. Revise informações, referências e adequação ao seu público antes de publicar.</p>
  </div>`;
  $("#copyScript").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(p.script);$("#copyScript").textContent="Copiado ✓";}catch(e){$("#copyScript").textContent="Selecione e copie o texto";}});
  $("#exportProject").addEventListener("click",()=>downloadFile(`${slug(p.title||p.data.topic)}-viral-studio.json`,JSON.stringify(p,null,2),"application/json"));
}
function slug(s){return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,50)||"projeto";}
function downloadFile(name,content,type){const a=document.createElement("a");const url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function card(p){return `<article class="project-card"><div class="project-meta">${new Date(p.created).toLocaleDateString("pt-BR")} • ${escapeHtml(p.data.niche)}</div><h3>${escapeHtml(p.title||p.data.topic)}</h3><p>${escapeHtml(p.script.slice(0,105))}...</p><button class="secondary-btn" data-open="${p.id}">Abrir projeto →</button></article>`;}
function bindOpen(){document.querySelectorAll("[data-open]").forEach(b=>b.addEventListener("click",()=>{const p=projects.find(x=>x.id===Number(b.dataset.open));if(!p)return;showView("create");$("#resultArea").classList.remove("hidden");renderResult(p);$("#resultArea").scrollIntoView({behavior:"smooth"});}));}
function renderProjects(){
  const html=projects.length?projects.map(card).join(""):`<div class="empty-state">Nenhum projeto salvo ainda. Crie seu primeiro roteiro para vê-lo aqui.</div>`;
  $("#allProjects").innerHTML=html;$("#recentProjects").innerHTML=projects.length?projects.slice(0,3).map(card).join(""):`<div class="empty-state">Ainda não há projetos. Seu primeiro vídeo começa com uma ideia.</div>`;
  bindOpen();
}
renderProjects();
if("serviceWorker" in navigator && location.protocol!=="file:"){window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(console.warn));}
