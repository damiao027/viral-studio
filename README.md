# Viral Studio v2 — Pixabay

Editor PWA mobile-first para GitHub Pages, com busca de vídeos por cena pela API oficial do Pixabay.

## Atualizar no GitHub Pages
1. Baixe e descompacte este ZIP.
2. Abra seu repositório `viral-studio` no GitHub.
3. Entre em `Add file` → `Upload files`.
4. Envie os seis arquivos desta pasta para a raiz do repositório, substituindo os arquivos antigos de mesmo nome.
5. Toque em `Commit changes`.
6. Abra o site do GitHub Pages e atualize. Se a versão antiga continuar aparecendo, feche a aba e abra novamente.

## Configurar o Pixabay
1. Abra o Viral Studio no navegador em que deseja usar o editor.
2. Na seção `Pixabay · busca automática`, cole sua chave API e toque em `Salvar chave`.
3. Cole o roteiro e toque em `Dividir em cenas`.
4. Toque em `Buscar e preencher todas as cenas automaticamente` ou busque vídeo individualmente em cada cena.
5. Confira os resultados e, se necessário, toque em `Usar` para escolher outro clipe. Os resultados incluem link para a página do criador no Pixabay.

A chave é guardada no armazenamento local do navegador, não no código do GitHub. Não a compartilhe nem a publique. Ela pode ser vista por alguém com acesso ao seu aparelho/navegador e pelas ferramentas de desenvolvedor. Para uma aplicação pública multiusuário, use um backend/proxy com segredo protegido.

## Recursos
- Divide roteiro em cenas por parágrafo ou blocos de frases.
- Busca clipes de vídeo por texto de cada cena e tenta evitar repetir o mesmo clipe no projeto.
- Prioriza resultados verticais quando disponíveis.
- Importa imagens, vídeos, narração e música locais.
- Permite editar, reordenar e excluir cenas.
- Prévia vertical 9:16 com legenda e movimento simples.
- Exporta em tempo real via MediaRecorder, conforme os formatos suportados pelo navegador.

## Limitações
Os vídeos encontrados são clipes de biblioteca, não vídeos exclusivos gerados por IA; outras pessoas também podem usar o mesmo material. A busca usa a API gratuita do Pixabay, sujeita aos limites e regras oficiais: cache de 24 horas, limite padrão de 100 requisições por 60 segundos e proibição de downloads sistemáticos em massa. Vídeos remotos podem ter restrições de CORS no navegador; se a prévia ou exportação falhar, abra o link do Pixabay, baixe o clipe e importe-o no editor como arquivo local. A exportação pode ser pesada em celulares e o formato MP4 depende do navegador.


## Atualização v3
- Transição entre cenas: dissolver (sobreposição gradual), fade para preto ou corte direto.
- Exportação revisada com espera pelo encerramento do MediaRecorder, validação do arquivo e limpeza dos recursos. O formato final depende do navegador (normalmente WebM no Chrome Android).
- Preferências de busca: evitar pessoas e modo motivacional com paisagens/natureza. Os filtros usam as etiquetas/categorias do Pixabay e não garantem 100% de exclusão de pessoas em todo clipe.
- Se um vídeo remoto bloquear a captura por restrição de CORS, baixe-o pela página do Pixabay e importe o arquivo no editor antes de exportar.
