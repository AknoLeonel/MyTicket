-- =====================================================================
-- 0002 — lotes por DATA + capacidade global
--
-- Agora o preço vira por quantidade E por data (ex.: R$ 30 nos 100 primeiros,
-- R$ 35 depois, R$ 40 na última semana, R$ 50 no dia). O TypeScript envia em
-- p_lots SOMENTE os lotes abertos no momento (src/lib/pricing.ts activeLots),
-- e a capacidade total do evento vem em p_capacity — ela soma o consumo de
-- TODOS os lotes, inclusive os que já fecharam por data.
--
-- Rode este arquivo no SQL Editor do Supabase DEPOIS do 0001_init.sql.
-- É idempotente: pode rodar de novo sem problema.
-- =====================================================================

drop function if exists public.create_order(jsonb, integer, jsonb, integer, text, text);
drop function if exists public.create_order(jsonb, integer, jsonb, integer, text, text, integer);

create or replace function public.create_order(
  p_buyer               jsonb,
  p_quantity            integer,
  p_lots                jsonb,
  p_reservation_minutes integer,
  p_order_code          text,
  p_provider            text default 'mock',
  p_capacity            integer default null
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

  -- Capacidade GLOBAL do evento (p_capacity). Sem ela (chamada antiga),
  -- cai na soma das quantidades dos lotes, como na versão 0001.
  if p_capacity is not null then
    v_capacity := p_capacity;
  else
    select coalesce(sum((l->>'quantity')::int), 0) into v_capacity
      from jsonb_array_elements(p_lots) as l;
  end if;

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

revoke execute on function public.create_order(jsonb, integer, jsonb, integer, text, text, integer) from public, anon, authenticated;
grant execute on function public.create_order(jsonb, integer, jsonb, integer, text, text, integer) to service_role;
