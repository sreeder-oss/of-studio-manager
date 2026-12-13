-- Add unguessable 32-char public share tokens to invoices and estimates
-- so clients can view branded proposals (/proposal/:token) and invoices (/pay/:token) without login.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS public_token text UNIQUE DEFAULT encode(gen_random_bytes(16), 'hex');

ALTER TABLE public.estimates
  ADD COLUMN IF NOT EXISTS public_token text UNIQUE DEFAULT encode(gen_random_bytes(16), 'hex');

UPDATE public.invoices
  SET public_token = encode(gen_random_bytes(16), 'hex')
  WHERE public_token IS NULL;

UPDATE public.estimates
  SET public_token = encode(gen_random_bytes(16), 'hex')
  WHERE public_token IS NULL;
