# Viral Studio v5 — Voz Neural Humana & Exportação Blindada

Editor PWA mobile-first para GitHub Pages com **Voz Neural Humana (PT-BR)**, **Modo Vídeo Motivacional**, legendas sincronizadas sem sobreposição e pipeline de exportação com liberação de decodificadores de vídeo.

## Como atualizar no GitHub Pages
1. Baixe e descompacte o arquivo `viral-studio-v5.zip`.
2. Abra seu repositório `viral-studio` no GitHub.
3. Clique em **Add file** → **Upload files**.
4. Envie os 6 arquivos (`index.html`, `styles.css`, `app.js`, `manifest.webmanifest`, `sw.js`, `README.md`) para a raiz do repositório, substituindo os anteriores.
5. Clique em **Commit changes**.

## O que foi corrigido na v5
- **Fim do travamento na exportação (cena 9 de 11):**
  - Liberação imediata de memória (`disposeVideoElement`) ao concluir cada cena, evitando esgotamento dos decodificadores de vídeo do celular/navegador após 8–9 clipes seguidos.
  - Priorização automática da faixa `medium` (HD leve) do Pixabay em vez de `large` (4K pesado).
  - Timeout estrito de 5,5s no pré-carregamento da próxima cena: se um servidor remoto demorar ou falhar, o exportador continua fluidamente sem nunca congelar.
- **Voz Neural Humana (Feminina e Masculina) gravada dentro do vídeo:**
  - Substituída a voz robótica (`speechSynthesis`) por síntese neural realista (`pt-BR-FranciscaNeural` e `pt-BR-AntonioNeural`), gerando áudio MP3 real conectado diretamente ao `AudioContext` da exportação (e disponível também para download em MP3).
