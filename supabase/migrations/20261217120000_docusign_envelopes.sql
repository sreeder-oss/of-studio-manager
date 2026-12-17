-- Track DocuSign eSignature envelopes on estimates (proposals) and change orders
-- Includes docusign_transaction_id persisted before POST to prevent duplicate envelopes.

ALTER TABLE public.estimates
  ADD COLUMN IF NOT EXISTS docusign_envelope_id text,
  ADD COLUMN IF NOT EXISTS docusign_status text,
  ADD COLUMN IF NOT EXISTS docusign_signer_email text,
  ADD COLUMN IF NOT EXISTS docusign_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS docusign_completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS docusign_transaction_id text;

ALTER TABLE public.change_orders
  ADD COLUMN IF NOT EXISTS docusign_envelope_id text,
  ADD COLUMN IF NOT EXISTS docusign_status text,
  ADD COLUMN IF NOT EXISTS docusign_signer_email text,
  ADD COLUMN IF NOT EXISTS docusign_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS docusign_completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS docusign_transaction_id text;

CREATE INDEX IF NOT EXISTS idx_estimates_docusign_envelope_id
  ON public.estimates (docusign_envelope_id)
  WHERE docusign_envelope_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_change_orders_docusign_envelope_id
  ON public.change_orders (docusign_envelope_id)
  WHERE docusign_envelope_id IS NOT NULL;
