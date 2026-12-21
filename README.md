# Farm de Aura

App de tarefas competitivo entre amigos. Cada tarefa do dia a dia vale aura, e a galera disputa ranking, duelos e temporadas, com bonecos 3D.

Funciona como site e pode ser instalado no celular como app. Os dados de todo mundo ficam numa planilha do Google, que sincroniza os aparelhos a cada 8 segundos.

## O que tem aqui

| Arquivo | Para que serve |
|---|---|
| `index.html` | O app inteiro |
| `config.js` | Onde você cola a URL da planilha |
| `sync.js` | Conversa com a planilha e sincroniza os dados |
| `apps-script.gs` | O "servidor": vai dentro da planilha do Google |
| `manifest.webmanifest`, `sw.js`, ícones | Deixam o site instalável como app |

## Passo 1: a planilha (servidor)

1. Crie uma planilha nova no Google Sheets. Pode chamar de "Farm de Aura - dados".
2. Vá em **Extensões > Apps Script**.
3. Apague o código que aparecer e cole todo o conteúdo de `apps-script.gs`. Salve.
4. No menu de funções lá em cima, escolha **autorizar** e clique em **Executar**. Aceite as permissões (Planilha e Drive). O Google pode mostrar "app não verificado": clique em Avançado e continue, porque o app é seu.
5. Clique em **Implantar > Nova implantação**.
   - Tipo: **App da Web**
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
6. Clique em Implantar e copie a **URL do app da Web** (termina em `/exec`).

A planilha cria sozinha a aba `dados` com as tarefas iniciais (missa, cama, treino, terço e outras). As fotos de prova ficam numa pasta "Farm de Aura - fotos" no seu Drive.

## Passo 2: ligar o site na planilha

Abra `config.js` e cole a URL entre as aspas:

```js
window.FARM_API = 'https://script.google.com/macros/s/SEU_CODIGO/exec';
```

## Passo 3: colocar no ar (GitHub Pages)

1. Crie um repositório público no GitHub, por exemplo `farm-de-aura`.
2. Envie todos os arquivos desta pasta (Add file > Upload files).
3. Vá em **Settings > Pages**. Em Branch, escolha `main` e a pasta `/ (root)`. Salve.
4. Em um ou dois minutos o site fica em `https://SEU-USUARIO.github.io/farm-de-aura/`.

## Passo 4: chamar a galera

Mande o link. Cada um abre, monta o boneco na aba **Eu** e já entra na disputa. Ninguém precisa de conta.

Para instalar como app:
- **Android (Chrome):** menu de três pontos > **Instalar app** ou **Adicionar à tela inicial**.
- **iPhone (Safari):** botão Compartilhar > **Adicionar à Tela de Início**.

## Mesmo boneco em outro aparelho

Cada boneco fica ligado ao aparelho por um código secreto. Na aba **Eu**, em "Seu acesso", toque em **Copiar** e, no outro aparelho, cole o código em "Entrar com um código". Não mande seu código para ninguém: com ele dá para mexer no seu boneco.

Se trocar de celular sem copiar o código antes, o boneco antigo fica perdido. Vale guardar o código em algum lugar.

## Segurança

- Cada um só consegue alterar os próprios pontos. A planilha recusa escrita com chave errada.
- Tarefas, duelos e temporadas podem ser criados por qualquer jogador.
- Quem tiver o link do site consegue entrar no jogo. Compartilhe só com a galera.
- Você, como dono da planilha, vê e pode corrigir tudo. Não mexa na coluna `chave`.

## Lembrete, backup e administrador
Depois de colar o apps-script.gs novo, rode a função `instalar` uma vez pelo editor (botão Executar) e autorize.
Ela liga o lembrete das 21h (só para quem ainda não marcou nada no dia), o backup semanal da planilha
(pasta "Farm de Aura - backups", guarda os 8 últimos) e cria a chave de administrador, que aparece no registro.
No app, aba Eu > "Sou o administrador", cole essa chave. A chave não vai para o GitHub: fica nas propriedades do script.
No iPhone, o lembrete só funciona com o app adicionado à Tela de Início (iOS 16.4 ou mais novo).

## Atualizar o servidor depois

Se mudar o `apps-script.gs`, vá em **Implantar > Gerenciar implantações**, clique no lápis, escolha **Nova versão** e implante. A URL continua a mesma.

## Limites

- A planilha do Google aguenta bem um grupo de amigos (até umas 30 pessoas).
- A sincronização é a cada 8 segundos, não instantânea.
- Sem a URL em `config.js`, o app abre em modo de teste e guarda tudo só no aparelho.
