-- Name, email + mobile entries from the home page coupon pop-up.
-- The backend writes with the service role; no anon policy, so the list is
-- never readable from the browser.

CREATE TABLE IF NOT EXISTS public.popup_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL,
  source_page text,
  consent_text text NOT NULL,
  entries integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT popup_leads_email_key UNIQUE (email),
  CONSTRAINT popup_leads_email_lower CHECK (email = lower(email))
);

ALTER TABLE public.popup_leads ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS popup_leads_created_idx ON public.popup_leads (created_at DESC);
