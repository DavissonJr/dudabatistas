# 💜 Plataforma da Duda

Site e painel da live da [dudabatistas](https://www.twitch.tv/dudabatistas) (PokeXGames).

**Para os viewers** (entram com a conta da Twitch):
- **Pontos** por minuto assistido, com bônus por tier de sub.
- **Pokémon no chat**: quando um aparece, `!capturar` (ou o botão no site) tenta a captura. Vai de comuns a lendários, e cada captura dá pontos conforme a raridade (shiny vale o dobro).
- **Treinador** com especialidade e pokémon inicial, coleção, evolução, **mercado** (venda e troca), **arena** e **ranking**.
  A arena tem batalhas automáticas e duelos por turnos, 3 contra 3 e ao vivo: neles, os dois escolhem em segredo e as jogadas são reveladas juntas.
- **Loja** com os prêmios que a Duda cadastrar.

**Para a Duda** (painel): Sorteios, Ao vivo, Resgates em ordem, Loja, Comunidade e Ajustes.

## Sorteios

- **Subs participam automaticamente**, mesmo sem estar na live (a lista vem direto da Twitch).
- **Não-subs** digitam o comando no chat (ex: `!vip`) para entrar.
- **Modo "Todos que estão assistindo"**: quem está na live já concorre sem digitar nada, com a lista
  atualizada em tempo real pela Twitch. Subs continuam com bilhetes extras.
- **Chances configuráveis** por bilhetes: não-sub, Sub Tier 1, Tier 2 e Tier 3.
- Quando um **não-sub** ganha, ele precisa **responder no chat em X minutos**. O painel detecta a mensagem sozinho.
- **Re-roll manual**: a streamer decide quando sortear de novo.
- Anúncio automático do ganhador no chat (opcional), histórico, remover participantes, vários ganhadores por sorteio.

Stack: Next.js 16 · Neon (Postgres) · login com a Twitch · deploy na Vercel.

---

## 🚀 Subir em produção (uns 10 minutos)

### 1. Banco no Neon
1. Crie uma conta em <https://neon.tech> → **New Project** (região `São Paulo` se aparecer).
2. Copie a **connection string** (`postgresql://...?sslmode=require`).
3. Não precisa criar tabelas: o app cria tudo sozinho no primeiro acesso.

### 2. Suba o código pro GitHub
```bash
cd sorteio-duda
git init
git add .
git commit -m "Sorteios da Duda"
# crie um repositório vazio no GitHub e:
git remote add origin https://github.com/SEU_USUARIO/sorteio-duda.git
git push -u origin main
```

### 3. Deploy na Vercel
1. <https://vercel.com/new> → importe o repositório → **Deploy** (o primeiro deploy pode falhar no login, tudo bem).
2. Anote a URL (ex: `https://sorteio-duda.vercel.app`).

### 4. App na Twitch
1. <https://dev.twitch.tv/console/apps> → **Register Your Application**.
2. **OAuth Redirect URLs**: `https://SUA-URL.vercel.app/api/auth/callback`
   (adicione também `http://localhost:3000/api/auth/callback` se for rodar localmente).
3. **Category**: Website Integration · **Client Type**: Confidential.
4. Copie o **Client ID** e gere um **Client Secret**.

### 5. Variáveis de ambiente na Vercel
Em *Project → Settings → Environment Variables*:

| Nome | Valor |
|---|---|
| `DATABASE_URL` | connection string do Neon |
| `TWITCH_CLIENT_ID` | do passo 4 |
| `TWITCH_CLIENT_SECRET` | do passo 4 |
| `SESSION_SECRET` | texto aleatório longo (ex: `openssl rand -hex 32`) |
| `APP_URL` | `https://SUA-URL.vercel.app` (sem `/` no final) |
| `CHANNEL_LOGIN` | `dudabatistas` (é o padrão) |
| `ALLOWED_LOGINS` | opcional: quem mais entra no painel, separado por vírgula. Todo o resto entra como viewer |
| `CRON_SECRET` | opcional, ver "Motor da live" |

Depois: **Deployments → ⋯ → Redeploy**. Pronto! 🎉

> A Duda precisa entrar com a **conta dela** (dona do canal): só a dona consegue ler a lista de subs na Twitch.
>
> Quem já usava o painel antes da plataforma precisa clicar em **Reconectar com a Twitch** (em **Ao vivo**) uma vez,
> para liberar as permissões novas: quem está na live, último seguidor e Pontos do Canal.

---

## 💻 Rodar localmente
```bash
cp .env.example .env.local   # preencha os valores
npm install
npm run dev                  # http://localhost:3000
```

---

## 📡 Motor da live

Com a **overlay no OBS** ou **qualquer página do painel aberta**, o navegador da Duda mantém a plataforma funcionando: dá os pontos, solta os
pokémon, lê os comandos do chat e converte os Pontos do Canal. Pode ter várias abas abertas, nada conta em dobro.

Sem nenhuma das duas, um cron externo pode chamar `GET /api/cron/pulse` a cada minuto com o cabeçalho
`Authorization: Bearer <CRON_SECRET>`. Isso mantém os pontos e os pokémon (a captura pelo site funciona), mas
**os comandos do chat só são lidos com a overlay ou o painel abertos**.

- **Pontos**: todo mundo que está na live junta, mesmo sem entrar no site (o saldo espera na conta da Twitch da pessoa). A
  conta precisa ter pelo menos 7 dias (ajustável). Para gastar na loja, é preciso entrar no site.
- **Conta da streamer** (`CHANNEL_LOGIN`): joga com pontos infinitos, sem gastar nada, e não aparece em nenhum ranking. Os duelos por
  turnos contra ela dão experiência, mas não mudam o ranking de ninguém.
- **Comandos**: `!capturar`, `!capturar great`, `!capturar ultra` (as bolas melhores custam pontos), `!pontos` e `!sequencia`.
- **Sequência**: conta dias de live, não transmissões (duas no mesmo dia, ou uma que caiu e voltou, valem um dia). O dia conta
  com 15 minutos assistidos, pode faltar 1, e o bônus cresce até o 5º dia (tudo ajustável, menos a falta).
- **Clipe da semana**: de segunda a domingo, no horário de Brasília. Um voto por pessoa, até 3 envios, só clipes do canal. A
  semana fecha sozinha, quem enviou o vencedor ganha pontos, e o link do TikTok é publicado em **Painel → Clipes**.
- **Card para compartilhar**: `/captura/<id>` é a página pública e `/api/card/<id>?f=story|post|og` é a imagem.
- **Garantia**: 1h30 de live sem épico faz o próximo vir épico; 6h sem lendário, lendário (ajustável). Conta só o tempo de
  live e continua de uma live para a outra.
- **Arena**: a batalha rápida é automática, contra alguém de ranking parecido, mesmo offline. Quem está com o site aberto pode ser
  desafiado (60 segundos para aceitar) para um duelo por turnos ou para uma luta sem turnos. O treino contra o robô não
  vale nada. Só o duelo por turnos vale ranking, e ele dá 3 vezes mais experiência, nos 3 primeiros do dia contra a mesma
  pessoa. As lutas automáticas dão experiência só até o nível 50; dali ao 100, só no duelo por turnos. Não há limite para jogar nem prêmio em pontos. As telas consultam `/api/arena` a cada 1 a 3 segundos, sem servidor de partidas. As regras e os números do
  equilíbrio ficam em `lib/pokemon/duel.ts`.
- **Overlay do OBS**: `/overlay?k=<chave>`, com o link em **Ajustes → Overlay do OBS**. O passo a passo para a Duda
  fica lá mesmo (`ObsGuide.tsx`). Mostra épico, lendário e shiny. A chave vale como senha do motor da
  live: se vazar, use **Trocar o link**.
- **Visual**: segue o pacote da live (céu lilás, vidro, fonte Nunito; correntes só na overlay e no card). Cores e bordas são variáveis no topo de `globals.css`, com
  uma versão clara e outra escura; as imagens ficam em `public/home`. O tema segue o aparelho até a pessoa escolher no
  botão do topo. A overlay é sempre clara.
- **Pontos do Canal da Twitch**: um app só enxerga resgates de recompensas que ele mesmo criou, e não pode dar nem tirar
  Pontos do Canal. Por isso a ligação é uma recompensa criada em **Ajustes** que troca Pontos do Canal por pontos daqui.
- **Último donate** na página inicial: bits entram sozinhos; doações por fora são escritas em **Ajustes**.

---

## 🎮 Como usar os sorteios na live

1. Entrar com a Twitch → **Novo sorteio** → escolher comando, bilhetes e tempo de resposta → **Criar**.
2. O painel puxa todos os subs na hora (botão **🔄 Atualizar subs** para quem assinou depois).
3. **Deixe a página do sorteio aberta** durante a live: é ela que lê o chat e registra quem digita o comando.
4. **🔒 Fechar inscrições** quando quiser, e **🎲 Sortear!**
5. Se o ganhador for:
   - **Sub**: ganha direto, não precisa responder 💜
   - **Não-sub**: aparece o cronômetro. Qualquer mensagem dele no chat confirma. Se o tempo acabar, a Duda
     escolhe: **🔁 Re-roll** ou **✅ Confirmar** mesmo assim.
6. **➕ Sortear mais um** para vários prêmios no mesmo sorteio (quem já ganhou não sai de novo).

### 👀 Modo "Todos que estão assistindo"
Na hora de criar (ou em **⚙️ Configurar**), escolha **👀 Todos que estão assistindo** em vez de **💬 Comando no chat**.

- Ninguém precisa digitar nada: **todo mundo que está na live concorre**, sub ou não.
- **Subs concorrem mesmo sem estar assistindo** (com os bilhetes extras), igual ao modo do comando. Para exigir
  que sub também esteja na live, desligue **Subs participam automaticamente** em **⚙️ Configurar**.
- A lista de quem está na live vem da Twitch e se atualiza sozinha a cada 10 segundos. Quem sai da live sai
  do sorteio; quem chega entra. Na hora de sortear, o painel confere a lista de novo, então só ganha quem está
  na live naquele momento.
- **Subs têm bilhetes extras** (os mesmos pesos de T1/T2/T3), não-subs ficam com o peso de não-sub.
- **🔒 Congelar lista** para de atualizar: o sorteio fica entre quem estava na live naquele momento.
- Não-sub sorteado continua precisando responder no chat dentro do tempo configurado.
- A Twitch só informa quem está **logado** e com a live aberta (quem assiste deslogado não aparece e, de todo
  jeito, não teria como receber o prêmio). A lista da Twitch pode demorar um pouquinho para refletir quem acabou de
  entrar ou sair.

### Como funcionam as chances
Cada pessoa recebe bilhetes: por padrão não-sub = 1, T1 = 2, T2 = 3, T3 = 5.
A chance é `bilhetes da pessoa ÷ total de bilhetes`. Dá pra mudar a qualquer momento em **⚙️ Configurar**, e a
porcentagem de cada participante aparece na lista.

Opções:
- **Subs participam automaticamente**: desligado, sub também precisa digitar o comando (mas mantém os bilhetes extras).
- **Sub de presente conta como sub**: desligado, quem ganhou sub de presente concorre como não-sub.
- **Ignorar usuários**: bots (Nightbot, StreamElements…) já vêm na lista.

O sorteio usa aleatoriedade criptográfica (`crypto.getRandomValues`).

---

## 🧱 Estrutura
```
src/
  app/
    page.tsx                    → página inicial
    (site)/                     → páginas dos viewers (perfil, pokémon, mercado, arena, loja, ranking)
    dashboard/                  → painel: sorteios, ao vivo, resgates, loja, comunidade, ajustes
    actions/                    → ações do servidor dos viewers e do painel
    overlay/                    → fonte de navegador do OBS (aberta pela chave, sem login)
    giveaway/[id]/GiveawayRoom  → sala do sorteio (roleta, chat, participantes)
    api/                        → login Twitch, sorteios, inscrições, sorteio/re-roll
  lib/
    chat.ts      → leitor do chat da Twitch (WebSocket, anônimo, no navegador)
    giveaway.ts  → regras de chance, sincronização de subs, sorteio ponderado
    twitch.ts    → OAuth + API Helix (subs, anunciar no chat)
    db.ts        → Neon + criação automática das tabelas (mudou o schema? aumente SCHEMA_VERSION)
    schema-platform.ts   → tabelas e funções da plataforma (gastar, vender, trocar: tudo ou nada)
    platform-settings.ts → ajustes e valores padrão
    live.ts      → motor da live (pontos, pokémon, comandos)
    streak.ts    → sequência de dias de live
    clips.ts     → clipe da semana
    card.tsx     → imagem do card (fontes em assets/fonts, licença OFL)
    overlay.ts   → o que a overlay mostra e a chave dela
    arena.ts     → duelos: turnos, batalhas automáticas, desafios e o que cada pessoa pode ver
    pokemon/     → lista de pokémon, captura e regras do duelo (dex.json é gerado por scripts/build-dex.mjs)
```
