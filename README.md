# Viral Studio — PWA 0.1.0

Primeiro protótipo do nosso estúdio de vídeos curtos. Interface em português, instalável como PWA e com armazenamento local no navegador.

## O que funciona nesta versão
- Painel inicial e navegação.
- Formulário de criação de projeto.
- Geração local de um roteiro-base e storyboard com cinco cenas.
- Salvamento dos projetos no `localStorage` do navegador.
- Copiar roteiro e exportar projeto em JSON.
- Manifest e service worker para instalação/offline.

## O que ainda não funciona
Esta versão **não chama uma IA externa**, não gera imagens/voz e não exporta MP4. O roteiro é montado por regras locais para validar o fluxo e a interface. A próxima etapa é conectar um provedor de IA com chave protegida no servidor, depois voz e renderização.

## Testar no computador
É necessário servir os arquivos por HTTP (não abrir `index.html` diretamente), para testar o service worker.

Com Python instalado:
```bash
python -m http.server 8000
```
Abra `http://localhost:8000`.

## Publicar gratuitamente no GitHub Pages
1. Crie uma conta no GitHub, se ainda não tiver.
2. Crie um repositório público chamado `viral-studio`.
3. Envie todos os arquivos desta pasta para a raiz do repositório.
4. Vá em **Settings → Pages**.
5. Em **Build and deployment**, escolha **Deploy from a branch**, selecione `main` e `/ (root)`, e salve.
6. Aguarde a publicação e abra o endereço informado pelo GitHub Pages.
7. No Android, abra o endereço no Chrome e use **Adicionar à tela inicial** ou **Instalar app**, quando disponível.

## Observações
- Os dados ficam apenas no navegador/dispositivo em que foram criados. Limpar os dados do navegador pode apagá-los.
- Para uso comercial com vários usuários, será necessário adicionar autenticação, banco de dados, backend e controles de custo.
- Fontes do Google são usadas como melhoria visual; o app continua funcional sem elas.
