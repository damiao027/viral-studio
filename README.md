# Viral Studio v4 — Modo Vídeo Motivacional

Editor PWA mobile-first para GitHub Pages com **Modo Vídeo Motivacional**, geração de voz natural (feminina e masculina), upload de narração/trilha sonora, legendas sincronizadas sem sobreposição e busca automática de paisagens sem pessoas no Pixabay.

## Como atualizar no GitHub Pages
1. Baixe e descompacte o arquivo `viral-studio-v4.zip`.
2. Abra seu repositório `viral-studio` no GitHub.
3. Clique em **Add file** → **Upload files**.
4. Arraste os 6 arquivos (`index.html`, `styles.css`, `app.js`, `manifest.webmanifest`, `sw.js`, `README.md`) para a raiz do repositório, substituindo os anteriores.
5. Clique em **Commit changes**.
6. Abra o link do GitHub Pages e recarregue a página (o Service Worker atualizará automaticamente para `v4`).

## Novidades da v4 (Modo Vídeo Motivacional)
- **Voz Natural (Feminina e Masculina) + Upload de Áudio:** Escolha gerar voz diretamente no navegador (inativando automaticamente o upload de fala para evitar conflito) ou alterne para enviar seu próprio arquivo MP3/WAV, sempre com controle independente de volume para fala e música de fundo.
- **Legendas contínuas durante a narração:** Blocos de fala maiores são divididos em cortes visuais dinâmicos de 2 a 3 segundos, mas a legenda permanece estável e legível na tela enquanto a narração daquela frase continuar.
- **Transições sem sobreposição de texto:** O efeito dissolver ocorre apenas entre os vídeos/imagens de fundo, enquanto a legenda entra e sai suavemente sem nunca misturar dois textos.
- **Gancho e CTA destacados:** A primeira cena (gancho de 3s) e a última cena (CTA final) recebem destaque visual e tipográfico automático, posicionados na área segura do formato vertical 9:16.
- **Diversidade de paisagens sem pessoas:** Variação automática de termos de natureza por cena e bloqueio de repetição de clipes no mesmo projeto.
