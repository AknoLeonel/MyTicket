-- =====================================================================
-- 0003 — revendedores (venda em dinheiro) e patrocinadores (cortesias)
--
-- - partners: revendedor ou patrocinador, com cota de ingressos e um link
--   de acesso secreto (/revenda/<access_token>).
-- - partner_payments: repasses de dinheiro do revendedor para a organização.
-- - orders.channel: 'online' (site/PIX) | 'revenda' | 'cortesia'.
--   SÓ 'online' conta na capacidade, nos lotes e na receita do site.
-- - create_offline_sale: venda atômica POR PARCEIRO (trava a linha do
--   parceiro → duas vendas simultâneas nunca passam da cota). O pedido já
--   nasce pago, com os ingressos emitidos.
--
-- Rode no SQL Editor do Supabase DEPOIS do 0001 e do 0002.
-- É idempotente: pode rodar de novo sem problema.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Parceiros
-- ---------------------------------------------------------------------
create table if not exists public.partners (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('revendedor', 'patrocinador')),
  name          text not null check (length(name) between 1 and 120),
  phone         text not null default '' check (phone ~ '^[0-9]{0,15}$'),
  quota         integer not null check (quota between 0 and 1000),
  access_token  text not null unique check (length(access_token) >= 20),
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table if not exists public.partner_payments (
  id            uuid primary key default gen_random_uuid(),
  partner_id    uuid not null references public.partners (id) on delete restrict,
  amount_cents  integer not null check (amount_cents <> 0),   -- negativo = correção
  note          text not null default '' check (length(note) <= 200),
  created_by    text not null default '',
  created_at    timestamptz not null default now()
);
create index if not exists partner_payments_partner_idx on public.partner_payments (partner_id, created_at desc);

alter table public.partners         enable row level security;
alter table public.partner_payments enable row level security;
revoke all on public.partners, public.partner_payments from anon, authenticated;

-- ---------------------------------------------------------------------
-- Pedidos: canal de venda + parceiro. Venda fora do site não tem CPF/e-mail.
-- ---------------------------------------------------------------------
alter table public.orders add column if not exists channel text not null default 'online';
alter table public.orders add column if not exists partner_id uuid references public.partners (id) on delete restrict;
create index if not exists orders_partner_idx on public.orders (partner_id, created_at desc) where partner_id is not null;

-- Remove as checagens antigas de comprador/provedor qualquer que seja o nome gerado.
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
     where conrelid = 'public.orders'::regclass and contype = 'c'
       and (pg_get_constraintdef(oid) ~ '(buyer_email|buyer_phone|buyer_cpf|payment_provider)')
  loop
    execute format('alter table public.orders drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.orders drop constraint if exists orders_channel_check;
alter table public.orders add constraint orders_channel_check
  check (channel in ('online', 'revenda', 'cortesia') and ((channel = 'online') = (partner_id is null)));

alter table public.orders drop constraint if exists orders_payment_provider_check;
alter table public.orders add constraint orders_payment_provider_check
  check (payment_provider in ('mercadopago', 'mock', 'manual'));

alter table public.orders drop constraint if exists orders_buyer_email_check;
alter table public.orders add constraint orders_buyer_email_check
  check (length(buyer_email) between 3 and 320 or (channel <> 'online' and buyer_email = ''));

alter table public.orders drop constraint if exists orders_buyer_phone_check;
alter table public.orders add constraint orders_buyer_phone_check
  check (buyer_phone ~ '^[0-9]{8,15}$' or (channel <> 'online' and buyer_phone ~ '^[0-9]{0,15}$'));

alter table public.orders drop constraint if exists orders_buyer_cpf_check;
alter table public.orders add constraint orders_buyer_cpf_check
  check (buyer_cpf ~ '^[0-9]{11}$' or (channel <> 'online' and buyer_cpf = ''));

-- =====================================================================
-- Contas do SITE: só pedidos 'online'. create_order e mark_order_paid
-- chamam estas funções pelo nome, então passam a ignorar revenda/cortesia.
-- =====================================================================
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
            join orders o on o.id = t.order_id
           where t.status in ('valid', 'used') and o.channel = 'online'
           group by t.lot_id
          union all
          select l->>'lotId', sum((l->>'quantity')::int)::int
            from orders o, jsonb_array_elements(o.lines) as l
           where o.status = 'pending' and o.expires_at > now() and o.channel = 'online'
           group by l->>'lotId'
        ) u
       group by lot_id
    ) s;
$$;

create or replace function public.get_inventory()
returns table (sold integer, reserved integer, used_by_lot jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select
    (select count(*)::int from tickets t join orders o on o.id = t.order_id
       where t.status in ('valid', 'used') and o.channel = 'online')          as sold,
    (select coalesce(sum(quantity), 0)::int from orders
       where status = 'pending' and expires_at > now() and channel = 'online') as reserved,
    _lot_usage()                                                             as used_by_lot;
$$;

create or replace function public.get_admin_stats()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'sold',           (select count(*) from tickets t join orders o on o.id = t.order_id
                         where t.status in ('valid', 'used') and o.channel = 'online'),
    'reserved',       (select coalesce(sum(quantity), 0) from orders
                         where status = 'pending' and expires_at > now() and channel = 'online'),
    'revenue_cents',  (select coalesce(sum(total_cents), 0) from orders where status = 'paid' and channel = 'online'),
    'paid_orders',    (select count(*) from orders where status = 'paid' and channel = 'online'),
    'pending_orders', (select count(*) from orders where status = 'pending' and expires_at > now() and channel = 'online'),
    'checked_in',     (select count(*) from tickets t join orders o on o.id = t.order_id
                         where t.status = 'used' and o.channel = 'online'),
    'used_by_lot',    _lot_usage(),
    'by_lot',         coalesce((
                        select jsonb_agg(jsonb_build_object(
                                 'lot_id', lot_id, 'lot_name', lot_name,
                                 'sold', n, 'revenue_cents', rev) order by lot_id)
                          from (select t.lot_id, min(t.lot_name) as lot_name, count(*) as n, sum(t.price_cents) as rev
                                  from tickets t join orders o on o.id = t.order_id
                                 where t.status in ('valid', 'used') and o.channel = 'online'
                                 group by t.lot_id) s
                      ), '[]'::jsonb),
    'offline',        jsonb_build_object(
                        'revenda_tickets',  (select count(*) from tickets t join orders o on o.id = t.order_id
                                              where t.status in ('valid', 'used') and o.channel = 'revenda'),
                        'revenda_cents',    (select coalesce(sum(t.price_cents), 0) from tickets t join orders o on o.id = t.order_id
                                              where t.status in ('valid', 'used') and o.channel = 'revenda'),
                        'cortesia_tickets', (select count(*) from tickets t join orders o on o.id = t.order_id
                                              where t.status in ('valid', 'used') and o.channel = 'cortesia'),
                        'received_cents',   (select coalesce(sum(amount_cents), 0) from partner_payments),
                        'checked_in',       (select count(*) from tickets t join orders o on o.id = t.order_id
                                              where t.status = 'used' and o.channel <> 'online')
                      )
  );
$$;

-- =====================================================================
-- get_partner_summaries — parceiros com emitidos, vendido, repassado, entradas.
-- p_partner_id null = todos.
-- =====================================================================
create or replace function public.get_partner_summaries(p_partner_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'partner',    to_jsonb(p),
           'issued',     coalesce(s.issued, 0),
           'sold_cents', coalesce(s.sold_cents, 0),
           'checked_in', coalesce(s.checked_in, 0),
           'paid_cents', coalesce(pp.paid_cents, 0)
         ) order by p.kind desc, p.name), '[]'::jsonb)
    from partners p
    left join lateral (
      select count(*) filter (where t.status in ('valid', 'used'))                  as issued,
             coalesce(sum(t.price_cents) filter (where t.status in ('valid', 'used')), 0) as sold_cents,
             count(*) filter (where t.status = 'used')                              as checked_in
        from orders o join tickets t on t.order_id = o.id
       where o.partner_id = p.id
    ) s on true
    left join lateral (
      select coalesce(sum(amount_cents), 0) as paid_cents from partner_payments where partner_id = p.id
    ) pp on true
   where p_partner_id is null or p.id = p_partner_id;
$$;

-- =====================================================================
-- create_offline_sale — venda do revendedor / cortesia do patrocinador
--
-- Trava a linha do parceiro (FOR NO KEY UPDATE): vendas simultâneas do mesmo
-- parceiro são serializadas e a cota nunca é ultrapassada. Patrocinador
-- sempre sai a R$ 0 ("Cortesia"), qualquer que seja o preço enviado.
-- Códigos do pedido/ingressos vêm do TS; colisão (23505) → TS tenta de novo.
-- Retorno: {"order","tickets"} | {"error": "partner_not_found"|"inactive"}
--          | {"error": "quota_exceeded", "remaining": n}
-- =====================================================================
create or replace function public.create_offline_sale(
  p_partner_id       uuid,
  p_buyer_name       text,
  p_buyer_phone      text,
  p_quantity         integer,
  p_unit_price_cents integer,
  p_lot_name         text,
  p_order_code       text,
  p_ticket_codes     text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_partner   public.partners;
  v_issued    integer;
  v_remaining integer;
  v_cortesia  boolean;
  v_unit      integer;
  v_lot_id    text;
  v_lot_name  text;
  v_order     public.orders;
  v_i         integer;
begin
  if p_quantity is null or p_quantity < 1 or p_quantity > 20 then
    raise exception 'quantidade inválida: %', p_quantity using errcode = '22023';
  end if;
  if coalesce(array_length(p_ticket_codes, 1), 0) < p_quantity then
    raise exception 'códigos de ingresso insuficientes' using errcode = '22023';
  end if;

  select * into v_partner from partners where id = p_partner_id for no key update;
  if not found then
    return jsonb_build_object('error', 'partner_not_found');
  end if;
  if not v_partner.active then
    return jsonb_build_object('error', 'inactive');
  end if;

  select count(*) into v_issued
    from orders o join tickets t on t.order_id = o.id
   where o.partner_id = v_partner.id and t.status in ('valid', 'used');
  v_remaining := greatest(0, v_partner.quota - v_issued);
  if p_quantity > v_remaining then
    return jsonb_build_object('error', 'quota_exceeded', 'remaining', v_remaining);
  end if;

  v_cortesia := v_partner.kind = 'patrocinador';
  v_unit     := case when v_cortesia then 0 else greatest(0, coalesce(p_unit_price_cents, 0)) end;
  v_lot_id   := case when v_cortesia then 'cortesia' else 'revenda' end;
  v_lot_name := case when v_cortesia then 'Cortesia' else left(coalesce(p_lot_name, 'Revenda'), 80) end;

  insert into orders (code, buyer_name, buyer_email, buyer_phone, buyer_cpf,
                      quantity, lines, total_cents, status, payment_provider,
                      expires_at, paid_at, channel, partner_id)
  values (p_order_code, left(trim(p_buyer_name), 200), '', coalesce(p_buyer_phone, ''), '',
          p_quantity,
          jsonb_build_array(jsonb_build_object('lotId', v_lot_id, 'lotName', v_lot_name,
                                               'unitPriceCents', v_unit, 'quantity', p_quantity)),
          v_unit * p_quantity, 'paid', 'manual',
          now(), now(), case when v_cortesia then 'cortesia' else 'revenda' end, v_partner.id)
  returning * into v_order;

  for v_i in 1 .. p_quantity loop
    insert into tickets (order_id, position, code, holder_name, lot_id, lot_name, price_cents)
    values (v_order.id, v_i, p_ticket_codes[v_i], v_order.buyer_name, v_lot_id, v_lot_name, v_unit);
  end loop;

  return jsonb_build_object(
    'order', _order_json(v_order),
    'tickets', coalesce((select jsonb_agg(to_jsonb(t) order by t.position)
                           from tickets t where t.order_id = v_order.id), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------
-- Permissões: só service_role.
-- ---------------------------------------------------------------------
revoke execute on function public._lot_usage()                 from public, anon, authenticated;
revoke execute on function public.get_inventory()              from public, anon, authenticated;
revoke execute on function public.get_admin_stats()            from public, anon, authenticated;
revoke execute on function public.get_partner_summaries(uuid)  from public, anon, authenticated;
revoke execute on function public.create_offline_sale(uuid, text, text, integer, integer, text, text, text[]) from public, anon, authenticated;

grant execute on function public._lot_usage()                 to service_role;
grant execute on function public.get_inventory()              to service_role;
grant execute on function public.get_admin_stats()            to service_role;
grant execute on function public.get_partner_summaries(uuid)  to service_role;
grant execute on function public.create_offline_sale(uuid, text, text, integer, integer, text, text, text[]) to service_role;
grant select, insert, update on public.partners, public.partner_payments to service_role;
