# MyTicket — Forró Eletro 2026

Plataforma de venda de ingressos (estilo Sympla) para o **Forró Eletro 2026** com **RDEZ**, **Novo Swing**, **Du Boladão** e **DJ Ryan Andrade** — 26/12/2026 na **Pousada Rancho Verde** (Av. da Matriz, 782, Formosa do Rio Preto - BA).

- **Lotes automáticos por quantidade e por data:**
  - até 9/12: **R$ 25** (1º lote)
  - de 10/12 a 18/12: **R$ 35**
  - de 19/12 a 25/12 (última semana): **R$ 40**
  - 26/12 (dia do show): **R$ 50** — vendas online encerram no fim do show
  - Um pedido que passa de uma virada de lote é cobrado nos dois lotes.
- **Pagamento por PIX ou cartão** (InfinitePay): o comprador paga na página segura da InfinitePay e volta para o site com o ingresso; confirmação automática por webhook. O Mercado Pago (PIX no próprio site) continua disponível como alternativa.
- **Ingresso digital** com QR Code assinado (HMAC). Fica disponível na tela, por e-mail e em "Meus ingressos".
- **Portaria:** leitor de QR pela câmera do celular, com tela verde para "Liberado" e vermelha para "Já utilizado" ou "Inválido", vibração e som. Também aceita digitar o código do ingresso.
- **Painel admin:** vendas, receita por lote, check-ins, busca de pedidos e exportação em CSV.
- **Revendedores e patrocinadores:** cada parceiro recebe um link próprio. O revendedor vende em dinheiro pelo celular (preço da tabela por data: R$ 25 até 9/12, R$ 35 até 18/12, R$ 40 na última semana, R$ 50 no dia) e o ingresso com QR sai na hora. O patrocinador emite suas cortesias (4 por padrão). O painel mostra quanto cada revendedor vendeu e quanto falta repassar. Esses ingressos não contam nos lotes nem na lotação do site.
- **Mobile-first e SEO:** schema.org `MusicEvent`, imagem Open Graph dinâmica, sitemap, robots e animações com `motion`.

## Rodar localmente (modo demonstração)

Sem nenhuma chave configurada, o app roda em **modo demo**: os dados ficam em memória (salvos em `.data/`) e há um botão para **simular o pagamento PIX**.

```powershell
npm install
```

```powershell
npm run dev
```

- Site: http://localhost:3000
- Painel: http://localhost:3000/admin (senha de desenvolvimento: `admin123`; só portaria: `portaria123`)
- Leitor da portaria: http://localhost:3000/admin/scanner

Outros comandos: `npm test` (testes), `npm run lint`, `npm run build`.

## Revendedores e patrocinadores

1. No painel, abra **Revenda** e cadastre o parceiro (revendedor: 100 ingressos; patrocinador: 4 cortesias; dá para mudar).
2. Clique em **Enviar no WhatsApp** para mandar o link de acesso só para ele.
3. O revendedor abre o link no celular, digita o nome do comprador, recebe o dinheiro e toca em **Recebi R$ … · emitir**. O ingresso sai na hora: ele manda pelo WhatsApp ou mostra o QR na tela.
4. Quando ele entregar o dinheiro, registre em **Acerto (repasses)**. O painel mostra quanto falta.
5. Venda errada: **Cancelar** na lista de vendas (o QR deixa de valer e a cota volta). Link vazou: **Gerar link novo**.

## Editar dados do show

Todas as informações do evento ficam em **`src/config/event.ts`**: nome, data, local, contatos, atrações, capacidade, lotes (preço em centavos, quantidade e datas de início/fim), máximo de ingressos por pedido e tempo de reserva do PIX.
Atrações com `confirmed: false` não aparecem no site; `time` é o horário no palco. Patrocinadores ficam em `sponsors` (logo quadrado em `public/sponsors/`). Para fotos dos artistas, coloque a imagem em `public/artists/` e preencha o campo `image`.

---

# O que você precisa conectar

O código está pronto. Para vender de verdade, faltam as contas e as chaves abaixo. Todas as variáveis estão listadas em [`.env.example`](.env.example).

### 1. Supabase (banco de dados) — obrigatório

1. Crie um projeto em https://supabase.com, de preferência na região São Paulo.
2. Abra **SQL Editor** e rode, **nesta ordem**:
   1. [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) — tabelas, funções atômicas de compra, pagamento e check-in, RLS.
   2. [`supabase/migrations/0002_lotes_por_data.sql`](supabase/migrations/0002_lotes_por_data.sql) — preços que mudam por data e capacidade total.
   3. [`supabase/migrations/0003_revendedores.sql`](supabase/migrations/0003_revendedores.sql) — revendedores, patrocinadores e repasses.
   4. [`supabase/migrations/0004_infinitepay.sql`](supabase/migrations/0004_infinitepay.sql) — pagamento pela InfinitePay.
3. Em **Project Settings → API**, copie:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY` (é secreta: nunca coloque no front-end)

> A migration ainda não foi executada num Postgres real. Rode primeiro num projeto de teste e faça uma compra de ponta a ponta antes de abrir as vendas.

### 2. InfinitePay (PIX ou cartão) — obrigatório

1. No app ou site da InfinitePay, ative o **Checkout Integrado** (Configurações do Checkout).
2. Anote sua **InfiniteTag** (o nome de usuário com `$`) → `INFINITEPAY_HANDLE` (com ou sem o `$`).
3. Opcional, recomendado: crie uma **chave de API** (`inchk_...`) → `INFINITEPAY_API_KEY`. Com ela o link de pagamento expira junto com a reserva (30 min) e aceita um único pagamento.
4. Não há webhook para cadastrar: o site informa o endereço `https://www.psmticket.com.br/api/webhooks/infinitepay` em cada pagamento. Por isso `NEXT_PUBLIC_SITE_URL` precisa estar em **https**.
5. Todo pagamento é conferido na InfinitePay (`/payment_check`) antes de emitir o ingresso.
6. **Estorno:** é feito no app da InfinitePay. O pedido não é cancelado sozinho no site; avise para cancelar o ingresso.

Com `INFINITEPAY_HANDLE` configurado, a InfinitePay tem prioridade sobre o Mercado Pago.

### 2b. Mercado Pago (PIX) — alternativa

1. Crie ou acesse sua conta em https://www.mercadopago.com.br/developers e crie uma **aplicação** (Checkout Transparente / Pagamentos online).
2. **Cadastre uma chave PIX** na conta Mercado Pago. Sem ela o PIX não é gerado.
3. Copie o **Access Token** de produção → `MERCADOPAGO_ACCESS_TOKEN`. Para testar, use antes o de teste.
4. Em **Webhooks**, configure:
   - URL: `https://psmticket.com.br/api/webhooks/mercadopago`
   - Evento: **Pagamentos**
   - Copie a **assinatura secreta** → `MERCADOPAGO_WEBHOOK_SECRET`
5. O webhook só funciona com `NEXT_PUBLIC_SITE_URL` em **https**. Se o webhook falhar, a página do pedido consulta o Mercado Pago sozinha a cada poucos segundos.

### 3. Resend (e-mail com o ingresso) — recomendado

1. Crie uma conta em https://resend.com e **verifique seu domínio** (registros DNS).
2. `RESEND_API_KEY` = a chave da API. `EMAIL_FROM` = por exemplo `Forró Eletro <ingressos@psmticket.com.br>`.
3. Sem Resend, o ingresso continua disponível na tela do pedido e em "Meus ingressos"; só o e-mail não é enviado.

### 4. Vercel (hospedagem)

1. Em https://vercel.com, **Add New → Project** e importe o repositório `AknoLeonel/MyTicket`. O framework (Next.js) é detectado sozinho.
2. Em **Settings → Environment Variables**, cadastre todas as variáveis abaixo e faça o deploy.
3. Em **Settings → Domains**, conecte o domínio (`psmticket.com.br` e `www.psmticket.com.br`) e atualize `NEXT_PUBLIC_SITE_URL` e a URL do webhook no Mercado Pago.

| Variável | Valor |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://psmticket.com.br` |
| `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | Supabase |
| `INFINITEPAY_HANDLE` / `INFINITEPAY_API_KEY` | InfinitePay (a chave é opcional) |
| `MERCADOPAGO_ACCESS_TOKEN` / `MERCADOPAGO_WEBHOOK_SECRET` | Mercado Pago (alternativa) |
| `RESEND_API_KEY` / `EMAIL_FROM` | Resend |
| `TICKET_SIGNING_SECRET` | texto aleatório longo (assina os QR Codes; **não troque depois de vender**, senão os QR antigos deixam de valer) |
| `SESSION_SECRET` | texto aleatório longo (sessão do painel) |
| `ADMIN_PASSWORD` | senha do **painel completo** (pedidos, revenda, leitor), **mínimo 12 caracteres** |
| `PORTARIA_PASSWORD` | senha **só da portaria**: abre apenas o leitor de QR. Mínimo 12 caracteres, diferente da do painel |
| `TRUSTED_PROXY_HOPS` | `1` (padrão da Vercel) |
| `ALLOW_DEMO_MODE` | `false` em produção |

Para gerar os segredos aleatórios (PowerShell):

```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
```

### Travas de segurança em produção

- Sem InfinitePay nem Mercado Pago, as vendas ficam **fechadas**: o pagamento simulado nunca liga por engano.
- Com pagamento real mas sem Supabase, as vendas também ficam fechadas, para não vender para um banco em memória.
- Sem `SESSION_SECRET`, `TICKET_SIGNING_SECRET` ou uma `ADMIN_PASSWORD` forte, o painel não abre.
- Trocar `PORTARIA_PASSWORD` desconecta só os celulares da portaria; trocar `ADMIN_PASSWORD` desconecta o painel; trocar `SESSION_SECRET` desconecta todos.

### Checklist antes de abrir as vendas

- [ ] Data, horário, local e atrações confirmados em `src/config/event.ts`
- [ ] Textos do FAQ revisados (meia-entrada, reembolso, transferência)
- [ ] Migration rodada no Supabase
- [ ] Compra real feita e estornada na InfinitePay, chegando como "Pago" e com e-mail recebido
- [ ] Leitor testado no celular da portaria, em **https**, com o QR impresso e na tela de outro celular
- [ ] Internet na portaria testada. O leitor precisa de conexão; tenha um roteador ou 4G de reserva

## Estrutura

```
src/config/event.ts        dados do show (edite aqui)
src/lib/pricing.ts         regra dos lotes
src/lib/db/                banco (memória em demo / Supabase em produção)
src/lib/payments/          InfinitePay, Mercado Pago PIX + simulador
src/lib/orders/service.ts  compra → PIX → pagamento → ingressos → e-mail
src/lib/tickets/qr.ts      QR assinado do ingresso
src/app/                   páginas: /, /checkout, /pedido, /ingresso, /meus-ingressos, /admin
supabase/migrations/       SQL do banco
```
