-- Store generated Stripe Checkout links and session metadata on invoices
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS stripe_checkout_url text,
  ADD COLUMN IF NOT EXISTS stripe_session_id text,
  ADD COLUMN IF NOT EXISTS stripe_payment_mode text;
