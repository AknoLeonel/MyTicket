-- 0004 — Pagamento pela InfinitePay (Checkout Integrado).
--
-- O comprador paga PIX ou cartão na página da InfinitePay. Guardamos o link dessa
-- página no pedido (checkout_url) e aceitamos o novo provedor 'infinitepay'.
-- O payment_id (transaction_nsu) só é gravado quando o pagamento é confirmado.
--
-- Pode rodar mais de uma vez sem problema.

alter table public.orders add column if not exists checkout_url text;

alter table public.orders drop constraint if exists orders_payment_provider_check;
alter table public.orders add constraint orders_payment_provider_check
  check (payment_provider in ('infinitepay', 'mercadopago', 'mock', 'manual'));
