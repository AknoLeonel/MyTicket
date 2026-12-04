-- =====================================================================
-- MyTicket — esquema inicial (Formosa Fest 2027)
--
-- Modelo de acesso: SOMENTE o servidor (chave service_role) fala com o
-- banco. RLS fica LIGADO em todas as tabelas e NÃO existe nenhuma policy
-- para anon/authenticated → a chave pública não lê nem grava nada.
--
-- Todas as regras críticas (não vender acima da capacidade, pagamento
-- idempotente, check-in único) são garantidas por funções Postgres
-- chamadas via rpc(), dentro de uma transação.
--
-- Valores monetários em centavos (integer). Datas em timestamptz (UTC).
-- =====================================================================

create extension if not exists pgcrypto; -- gen_random_uuid() (nativo no PG13+, mantido por garantia)

-- ---------------------------------------------------------------------
-- Pedidos
-- ---------------------------------------------------------------------
create table if not exists public.orders (
  id                uuid primary key default gen_random_uuid(),
  code              text not null unique,                       -- ex: FF-7K2Q9
  buyer_name        text not null check (length(buyer_name) between 1 and 200),
  buyer_email       text not null check (length(buyer_email) between 3 and 320),
  buyer_phone       text not null check (buyer_phone ~ '^[0-9]{8,15}$'),
  buyer_cpf         text not null check (buyer_cpf ~ '^[0-9]{11}$'),
  quantity          integer not null check (quantity between 1 and 20),
  -- Linhas por lote: [{lotId, lotName, unitPriceCents, quantity}]
  lines             jsonb not null check (jsonb_typeof(lines) = 'array'),
  total_cents       integer not null check (total_cents >= 0),
  status            text not null default 'pending'
                      check (status in ('pending', 'paid', 'expired', 'cancelled')),
  payment_provider  text not null default 'mock' check (payment_provider in ('mercadopago', 'mock')),
  payment_id        text,
  pix_code          text,
  pix_qr_base64     text,
  expires_at        timestamptz not null,
  created_at        timestamptz not null default now(),
  paid_at           timestamptz,
  email_sent_at     timestamptz,                                -- null = e-mail dos ingressos ainda devido
  constraint orders_paid_at_chk check (status <> 'paid' or paid_at is not null)
);

create index if not exists orders_payment_id_idx   on public.orders (payment_id) where payment_id is not null;
create index if not exists orders_email_lower_idx  on public.orders (lower(buyer_email));
create index if not exists orders_cpf_idx          on public.orders (buyer_cpf);
create index if not exists orders_status_idx       on public.orders (status, expires_at);
create index if not exists orders_created_at_idx   on public.orders (created_at desc);
-- Bancos criados com a versão anterior deste arquivo.
alter table public.orders add column if not exists email_sent_at timestamptz;

comment on table public.orders is 'Pedidos de ingresso. Pendentes seguram ingressos até expires_at.';

-- ---------------------------------------------------------------------
-- Ingressos (um por unidade comprada; criados só quando o pedido é pago)
-- ---------------------------------------------------------------------
create table if not exists public.tickets (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null references public.orders (id) on delete restrict,
  position        integer not null check (position >= 1),       -- ordem dentro do pedido
  code            text not null unique,                         -- ex: A3F9-2KQ7
  holder_name     text not null,
  lot_id          text not null,
  lot_name        text not null,
  price_cents     integer not null check (price_cents >= 0),
  status          text not null default 'valid' check (status in ('valid', 'used', 'cancelled')),
  checked_in_at   timestamptz,
  checked_in_by   text,
  created_at      timestamptz not null default now(),
  unique (order_id, position),
  constraint tickets_used_chk check (status <> 'used' or checked_in_at is not null)
);

create index if not exists tickets_order_id_idx   on public.tickets (order_id);
create index if not exists tickets_code_idx       on public.tickets (code);
create index if not exists tickets_status_idx     on public.tickets (status);
create index if not exists tickets_created_at_idx on public.tickets (created_at desc);

comment on table public.tickets is 'Ingressos emitidos. O QR Code assinado aponta para tickets.id.';

-- ---------------------------------------------------------------------
-- RLS: ligado, sem nenhuma policy → só service_role (que ignora RLS) acessa.
-- ---------------------------------------------------------------------
alter table public.orders  enable row level security;
alter table public.tickets enable row level security;
revoke all on public.orders  from anon, authenticated;
revoke all on public.tickets from anon, authenticated;

-- =====================================================================
-- Funções auxiliares
-- =====================================================================

-- Pedido → JSON no formato esperado pelo TypeScript (snake_case; o mapeamento
-- para camelCase é feito em src/lib/db/supabase.ts).
create or replace function public._order_json(o public.orders)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select to_jsonb(o);
$$;

-- Consumo real por lote: {"lote-1": n, ...} = ingressos emitidos (válidos/usados)
-- + quantidades das linhas de pedidos pendentes no prazo. Base do preço
-- (espelho de priceOrder(usedByLot, ...) em src/lib/pricing.ts).
create or replace function public._lot_usage()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_object_agg(lot_id, n), '{}'::jsonb)
    from (
      select lot_id, sum(n)::int as n
        from (
          select t.lot_id, count(*)::int as n
            from tickets t
           where t.status in ('valid', 'used')
           group by t.lot_id
          union all
          select l->>'lotId', sum((l->>'quantity')::int)::int
            from orders o, jsonb_array_elements(o.lines) as l
           where o.status = 'pending' and o.expires_at > now()
           group by l->>'lotId'
        ) u
       group by lot_id
    ) s;
$$;

-- Ingressos "vendidos" + reservados por pendentes no prazo + consumo por lote.
-- Um único SELECT → um único snapshot, mesmo em READ COMMITTED.
drop function if exists public.get_inventory();
create or replace function public.get_inventory()
returns table (sold integer, reserved integer, used_by_lot jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select
    (select count(*)::int from tickets where status in ('valid', 'used')) as sold,
    (select coalesce(sum(quantity), 0)::int from orders
       where status = 'pending' and expires_at > now())                as reserved,
    _lot_usage()                                                        as used_by_lot;
$$;

-- =====================================================================
-- create_order — reserva atômica
--
-- Serializa TODAS as criações de pedido com um advisory lock de transação
-- (pg_advisory_xact_lock): duas compras simultâneas nunca leem o mesmo
-- "taken". O lock é liberado no commit/rollback automaticamente.
--
-- Preço: MESMO algoritmo de priceOrder() em src/lib/pricing.ts — os lotes
-- (p_lots) vêm do TypeScript (src/config/event.ts é a fonte da verdade) e
-- cada ingresso sai do PRIMEIRO lote com sobra pelo consumo real
-- (_lot_usage), podendo um pedido cruzar a virada de lote.
--
-- Um CPF/e-mail só pode ter UM pedido pendente no prazo (anti-"segura estoque").
--
-- p_lots: [{"id","name","priceCents","quantity"}, ...] em ordem.
-- p_provider: provedor que vai cobrar o PIX ('mercadopago' | 'mock').
-- Retorno: {"order": {...}} | {"error": "sold_out"|"insufficient", "remaining": n}
--          | {"error": "pending_exists", "order_id": uuid|null}  (id só se CPF E e-mail batem)
-- Código do pedido gerado no TS; colisão de UNIQUE (23505) → TS tenta de novo.
-- =====================================================================
drop function if exists public.create_order(jsonb, integer, jsonb, integer, text);
create or replace function public.create_order(
  p_buyer               jsonb,
  p_quantity            integer,
  p_lots                jsonb,
  p_reservation_minutes integer,
  p_order_code          text,
  p_provider            text default 'mock'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_capacity  integer;
  v_sold      integer;
  v_reserved  integer;
  v_taken     integer;
  v_remaining integer;
  v_left      integer;
  v_free      integer;
  v_take      integer;
  v_usage     jsonb;
  v_email     text := lower(trim(p_buyer->>'email'));
  v_cpf       text := p_buyer->>'cpf';
  v_pending   public.orders;
  v_lot       jsonb;
  v_lines     jsonb := '[]'::jsonb;
  v_total     integer := 0;
  v_order     public.orders;
begin
  if p_quantity is null or p_quantity < 1 or p_quantity > 20 then
    raise exception 'quantidade inválida: %', p_quantity using errcode = '22023';
  end if;

  -- Seção crítica: um pedido por vez.
  perform pg_advisory_xact_lock(hashtext('myticket.create_order'));

  -- Limpeza preguiçosa: pendentes vencidos viram "expired".
  update orders set status = 'expired'
   where status = 'pending' and expires_at <= now();

  -- Um pedido pendente por CPF/e-mail.
  select * into v_pending from orders
   where status = 'pending' and expires_at > now()
     and (buyer_cpf = v_cpf or buyer_email = v_email)
   limit 1;
  if found then
    return jsonb_build_object(
      'error', 'pending_exists',
      'order_id', case when v_pending.buyer_cpf = v_cpf and v_pending.buyer_email = v_email
                       then v_pending.id end);
  end if;

  select coalesce(sum((l->>'quantity')::int), 0) into v_capacity
    from jsonb_array_elements(p_lots) as l;

  select i.sold, i.reserved into v_sold, v_reserved from get_inventory() i;
  v_taken     := v_sold + v_reserved;
  v_remaining := greatest(0, v_capacity - v_taken);

  if v_remaining = 0 then
    return jsonb_build_object('error', 'sold_out', 'remaining', 0);
  end if;
  if p_quantity > v_remaining then
    return jsonb_build_object('error', 'insufficient', 'remaining', v_remaining);
  end if;

  -- Precificação por consumo real de cada lote (espelho de priceOrder).
  v_usage := _lot_usage();
  v_left  := p_quantity;
  for v_lot in select value from jsonb_array_elements(p_lots) with ordinality order by ordinality loop
    exit when v_left = 0;
    v_free := greatest(0, (v_lot->>'quantity')::int - coalesce((v_usage->>(v_lot->>'id'))::int, 0));
    if v_free > 0 then
      v_take := least(v_left, v_free);
      v_lines := v_lines || jsonb_build_array(jsonb_build_object(
        'lotId',          v_lot->>'id',
        'lotName',        v_lot->>'name',
        'unitPriceCents', (v_lot->>'priceCents')::int,
        'quantity',       v_take
      ));
      v_total  := v_total + v_take * (v_lot->>'priceCents')::int;
      v_left   := v_left - v_take;
    end if;
  end loop;
  if v_left > 0 then
    return jsonb_build_object('error', 'insufficient', 'remaining', v_remaining);
  end if;

  insert into orders (code, buyer_name, buyer_email, buyer_phone, buyer_cpf,
                      quantity, lines, total_cents, status, payment_provider, expires_at)
  values (p_order_code,
          p_buyer->>'name', v_email, p_buyer->>'phone', v_cpf,
          p_quantity, v_lines, v_total, 'pending', coalesce(p_provider, 'mock'),
          now() + make_interval(mins => p_reservation_minutes))
  returning * into v_order;

  return jsonb_build_object('order', _order_json(v_order));
end;
$$;

-- =====================================================================
-- mark_order_paid — idempotente
--
-- Trava a linha do pedido (FOR UPDATE). Se já está pago (ou cancelado),
-- devolve o estado atual com newly_paid = false. Senão marca como pago e
-- cria um ingresso por unidade, usando os códigos gerados no TS
-- (p_ticket_codes, >= quantity). Colisão de código → 23505 → rollback total
-- → TS tenta de novo com códigos novos.
-- Pedido expirado (status 'expired' ou pendente vencido) com pagamento
-- confirmado só é emitido se ainda couber em p_capacity; senão é CANCELADO
-- (sem ingressos → estorno manual): nunca vende acima da capacidade.
-- Pega o mesmo advisory lock de create_order ANTES do lock da linha (mesma
-- ordem de create_order → sem deadlock) para a conferência de capacidade.
-- Retorno: null (não existe) ou {"order", "tickets": [...], "newly_paid"}
-- =====================================================================
drop function if exists public.mark_order_paid(uuid, text, text[]);
create or replace function public.mark_order_paid(
  p_order_id     uuid,
  p_payment_id   text,
  p_ticket_codes text[],
  p_capacity     integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order    public.orders;
  v_line     jsonb;
  v_i        integer;
  v_pos      integer := 0;
  v_newly    boolean := false;
  v_sold     integer;
  v_reserved integer;
begin
  perform pg_advisory_xact_lock(hashtext('myticket.create_order'));

  select * into v_order from orders where id = p_order_id for update;
  if not found then
    return null;
  end if;

  if v_order.status = 'expired' or (v_order.status = 'pending' and v_order.expires_at <= now()) then
    -- As vagas deste pedido já foram liberadas: só emite se ainda couber.
    select i.sold, i.reserved into v_sold, v_reserved from get_inventory() i;
    if v_sold + v_reserved + v_order.quantity > p_capacity then
      update orders
         set status = 'cancelled',
             payment_id = coalesce(payment_id, p_payment_id)
       where id = p_order_id
      returning * into v_order;
      return jsonb_build_object('order', _order_json(v_order), 'tickets', '[]'::jsonb, 'newly_paid', false);
    end if;
  end if;

  if v_order.status in ('pending', 'expired') then
    if coalesce(array_length(p_ticket_codes, 1), 0) < v_order.quantity then
      raise exception 'códigos de ingresso insuficientes' using errcode = '22023';
    end if;

    update orders
       set status = 'paid',
           paid_at = now(),
           payment_id = coalesce(payment_id, p_payment_id)
     where id = p_order_id
    returning * into v_order;

    for v_line in select value from jsonb_array_elements(v_order.lines) with ordinality order by ordinality loop
      for v_i in 1 .. (v_line->>'quantity')::int loop
        v_pos := v_pos + 1;
        insert into tickets (order_id, position, code, holder_name, lot_id, lot_name, price_cents)
        values (v_order.id, v_pos, p_ticket_codes[v_pos], v_order.buyer_name,
                v_line->>'lotId', v_line->>'lotName', (v_line->>'unitPriceCents')::int);
      end loop;
    end loop;
    v_newly := true;
  end if;

  return jsonb_build_object(
    'order', _order_json(v_order),
    'tickets', coalesce((select jsonb_agg(to_jsonb(t) order by t.position)
                           from tickets t where t.order_id = v_order.id), '[]'::jsonb),
    'newly_paid', v_newly
  );
end;
$$;

-- =====================================================================
-- cancel_order — pagamento recusado/estornado
-- Ingressos válidos viram "cancelled"; os já usados ficam como histórico.
-- =====================================================================
create or replace function public.cancel_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
begin
  update orders set status = 'cancelled' where id = p_order_id returning * into v_order;
  if not found then
    return null;
  end if;
  update tickets set status = 'cancelled' where order_id = p_order_id and status = 'valid';
  return _order_json(v_order);
end;
$$;

-- =====================================================================
-- check_in_ticket — atômico
--
-- O UPDATE ... WHERE status = 'valid' RETURNING é a operação atômica: com
-- dois leitores no mesmo QR, o segundo espera o lock da linha, reavalia o
-- WHERE (já 'used') e não atualiza nada → recebe "already_used".
-- Retorno: {"status", "ticket"?, "order"?}
-- =====================================================================
create or replace function public.check_in_ticket(p_ticket_id uuid, p_operator text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ticket public.tickets;
  v_order  public.orders;
begin
  update tickets t
     set status = 'used', checked_in_at = now(), checked_in_by = p_operator
    from orders o
   where t.id = p_ticket_id
     and t.status = 'valid'
     and o.id = t.order_id
     and o.status = 'paid'
  returning t.* into v_ticket;

  if found then
    select * into v_order from orders where id = v_ticket.order_id;
    return jsonb_build_object('status', 'ok', 'ticket', to_jsonb(v_ticket), 'order', _order_json(v_order));
  end if;

  select * into v_ticket from tickets where id = p_ticket_id;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  select * into v_order from orders where id = v_ticket.order_id;

  if v_ticket.status = 'cancelled' then
    return jsonb_build_object('status', 'cancelled', 'ticket', to_jsonb(v_ticket));
  end if;
  if v_order.status is distinct from 'paid' then
    return jsonb_build_object('status', 'not_paid', 'ticket', to_jsonb(v_ticket));
  end if;
  return jsonb_build_object('status', 'already_used', 'ticket', to_jsonb(v_ticket), 'order', _order_json(v_order));
end;
$$;

-- =====================================================================
-- get_admin_stats — números do painel numa única chamada
-- =====================================================================
create or replace function public.get_admin_stats()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'sold',           (select count(*) from tickets where status in ('valid', 'used')),
    'reserved',       (select coalesce(sum(quantity), 0) from orders where status = 'pending' and expires_at > now()),
    'revenue_cents',  (select coalesce(sum(total_cents), 0) from orders where status = 'paid'),
    'paid_orders',    (select count(*) from orders where status = 'paid'),
    'pending_orders', (select count(*) from orders where status = 'pending' and expires_at > now()),
    'checked_in',     (select count(*) from tickets where status = 'used'),
    'used_by_lot',    _lot_usage(),
    'by_lot',         coalesce((
                        select jsonb_agg(jsonb_build_object(
                                 'lot_id', lot_id, 'lot_name', lot_name,
                                 'sold', n, 'revenue_cents', rev) order by lot_id)
                          from (select lot_id, min(lot_name) as lot_name, count(*) as n, sum(price_cents) as rev
                                  from tickets where status in ('valid', 'used')
                                 group by lot_id) s
                      ), '[]'::jsonb)
  );
$$;

-- ---------------------------------------------------------------------
-- Permissões das funções: só service_role executa.
-- (Por padrão o Postgres dá EXECUTE para PUBLIC — removemos.)
-- ---------------------------------------------------------------------
revoke execute on function public._order_json(public.orders)                    from public, anon, authenticated;
revoke execute on function public._lot_usage()                                  from public, anon, authenticated;
revoke execute on function public.get_inventory()                               from public, anon, authenticated;
revoke execute on function public.create_order(jsonb, integer, jsonb, integer, text, text) from public, anon, authenticated;
revoke execute on function public.mark_order_paid(uuid, text, text[], integer)  from public, anon, authenticated;
revoke execute on function public.cancel_order(uuid)                            from public, anon, authenticated;
revoke execute on function public.check_in_ticket(uuid, text)                   from public, anon, authenticated;
revoke execute on function public.get_admin_stats()                             from public, anon, authenticated;

grant execute on function public._order_json(public.orders)                    to service_role;
grant execute on function public._lot_usage()                                  to service_role;
grant execute on function public.get_inventory()                               to service_role;
grant execute on function public.create_order(jsonb, integer, jsonb, integer, text, text) to service_role;
grant execute on function public.mark_order_paid(uuid, text, text[], integer)  to service_role;
grant execute on function public.cancel_order(uuid)                            to service_role;
grant execute on function public.check_in_ticket(uuid, text)                   to service_role;
grant execute on function public.get_admin_stats()                             to service_role;
grant select, insert, update on public.orders, public.tickets                  to service_role;
