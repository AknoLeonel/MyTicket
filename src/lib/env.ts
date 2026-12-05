import "server-only";

/**
 * Leitura centralizada das variáveis de ambiente do servidor.
 * Sem Supabase/Mercado Pago configurados, o app roda em MODO DEMO:
 * banco em memória + pagamento PIX simulado. Isso permite ver tudo
 * funcionando localmente antes de conectar os serviços reais.
 *
 * Regras de segurança em PRODUÇÃO (NODE_ENV=production), inclusive em deploys
 * de demonstração (ALLOW_DEMO_MODE=true):
 *  - SESSION_SECRET e TICKET_SIGNING_SECRET são obrigatórios (nunca caem no
 *    segredo de desenvolvimento, que está público no repositório);
 *  - ADMIN_PASSWORD é obrigatório e precisa ter >= 12 caracteres;
 *  - venda real (InfinitePay ou Mercado Pago) exige banco persistente (Supabase);
 *  - modo demo nunca liga se o Supabase estiver configurado (um pagamento
 *    simulado jamais pode gravar ingresso no banco real).
 */

const DEV_SECRET = "dev-only-insecure-secret-change-me";
const DEV_ADMIN_PASSWORD = "admin123";
const DEV_PORTARIA_PASSWORD = "portaria123";
/** Tamanho mínimo da senha do painel em produção. */
export const MIN_ADMIN_PASSWORD_LENGTH = 12;

function get(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
}

export const env = {
  // Aceita os nomes criados pela integração Supabase ↔ Vercel (SUPABASE_URL, SUPABASE_SECRET_KEY).
  supabaseUrl: () => get("NEXT_PUBLIC_SUPABASE_URL") ?? get("SUPABASE_URL"),
  supabaseServiceRoleKey: () => get("SUPABASE_SERVICE_ROLE_KEY") ?? get("SUPABASE_SECRET_KEY"),
  mercadoPagoAccessToken: () => get("MERCADOPAGO_ACCESS_TOKEN"),
  mercadoPagoWebhookSecret: () => get("MERCADOPAGO_WEBHOOK_SECRET"),
  /** InfiniteTag da conta InfinitePay, sem o "$" (ex: "psmticket"). */
  infinitePayHandle: () => get("INFINITEPAY_HANDLE")?.replace(/^\$/, "").toLowerCase(),
  /** Chave do Checkout Integrado (opcional, "inchk_..."): liga prazo do link e pagamento único. */
  infinitePayApiKey: () => get("INFINITEPAY_API_KEY"),
  resendApiKey: () => get("RESEND_API_KEY"),
  // EMAIL_FROM explícito; senão monta com o domínio da integração Resend ↔ Vercel.
  emailFrom: () => {
    const from = get("EMAIL_FROM");
    if (from) return from;
    const domain = get("RESEND_EMAIL_DOMAIN");
    return domain ? `Forró Eletrônico <ingressos@${domain}>` : "MyTicket <onboarding@resend.dev>";
  },
  /**
   * Senha do painel/portaria. Fora de produção, sem ADMIN_PASSWORD → "admin123".
   * Em produção é obrigatória (>= 12 caracteres); senão fica indefinida (login 503).
   */
  adminPassword: () => {
    const p = get("ADMIN_PASSWORD");
    if (!isProduction()) return p ?? DEV_ADMIN_PASSWORD;
    return p && p.length >= MIN_ADMIN_PASSWORD_LENGTH ? p : undefined;
  },
  /**
   * Senha SÓ da portaria (abre apenas o leitor de QR). Fora de produção, sem
   * PORTARIA_PASSWORD → "portaria123". Em produção: >= 12 caracteres e diferente
   * da senha do painel; senão fica desligada (só a senha do painel entra).
   */
  portariaPassword: () => {
    const p = get("PORTARIA_PASSWORD");
    if (!isProduction()) return p ?? DEV_PORTARIA_PASSWORD;
    if (!p || p.length < MIN_ADMIN_PASSWORD_LENGTH || p === get("ADMIN_PASSWORD")) return undefined;
    return p;
  },
  ticketSigningSecret: () => {
    const s = get("TICKET_SIGNING_SECRET");
    if (s) return s;
    if (isProduction()) throw new Error("TICKET_SIGNING_SECRET não configurado");
    return DEV_SECRET;
  },
  sessionSecret: () => {
    const s = get("SESSION_SECRET");
    if (s) return s;
    if (isProduction()) throw new Error("SESSION_SECRET não configurado");
    return DEV_SECRET;
  },
};

export function isProduction() {
  return process.env.NODE_ENV === "production";
}

/** Banco: Supabase se configurado, senão memória. */
export function hasSupabase() {
  return Boolean(env.supabaseUrl() && env.supabaseServiceRoleKey());
}

/** Pagamento: Mercado Pago se configurado, senão simulado. */
export function hasMercadoPago() {
  return Boolean(env.mercadoPagoAccessToken());
}

/** InfinitePay (Checkout Integrado) configurado. Tem prioridade sobre o Mercado Pago. */
export function hasInfinitePay() {
  return Boolean(env.infinitePayHandle());
}

/** Existe um meio de pagamento real (InfinitePay ou Mercado Pago). */
export function hasRealPayment() {
  return hasInfinitePay() || hasMercadoPago();
}

/**
 * Modo demonstração = sem pagamento real. Habilita o botão "simular pagamento".
 * Em produção o modo demo SÓ liga se ALLOW_DEMO_MODE=true E sem Supabase — use
 * apenas em deploys descartáveis, nunca com dados reais. Assim um deploy sem
 * Mercado Pago nunca entrega ingresso de graça no banco de verdade.
 */
export function isDemoMode() {
  if (hasRealPayment()) return false;
  if (!isProduction()) return true;
  return get("ALLOW_DEMO_MODE") === "true" && !hasSupabase();
}

/**
 * Venda real exige banco persistente: em produção, Mercado Pago sem Supabase
 * venderia para a memória de cada instância serverless (pedido pago "some",
 * capacidade não é global). Nesse caso as vendas ficam fechadas.
 */
export function realSalesMisconfigured() {
  return isProduction() && hasRealPayment() && !hasSupabase();
}

/** Vendas habilitadas = existe um meio de pagamento (real com banco persistente, ou demo autorizado). */
export function salesEnabled() {
  if (isDemoMode()) return true;
  return hasRealPayment() && !realSalesMisconfigured();
}
