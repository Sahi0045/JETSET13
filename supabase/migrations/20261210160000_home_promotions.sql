-- Holiday offers on the home page, managed in Admin > Holiday offers.
-- The backend reads and writes with the service role; no anon policy, so the
-- table is never readable straight from the browser.

CREATE TABLE IF NOT EXISTS public.home_promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  badge text NOT NULL DEFAULT '',
  image_url text NOT NULL,
  destination_code text,
  cta_label text NOT NULL DEFAULT 'Find flights',
  cta_url text NOT NULL DEFAULT '/flights',
  starts_on date,
  ends_on date,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT home_promotions_dates CHECK (starts_on IS NULL OR ends_on IS NULL OR starts_on <= ends_on),
  CONSTRAINT home_promotions_destination CHECK (destination_code IS NULL OR destination_code ~ '^[A-Z]{3}$')
);

ALTER TABLE public.home_promotions ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS home_promotions_live_idx ON public.home_promotions (active, sort_order);

INSERT INTO public.home_promotions (title, subtitle, badge, image_url, destination_code, cta_label, starts_on, ends_on, sort_order)
SELECT * FROM (VALUES
  ('Christmas in New York', 'Ice rinks, lights and window displays. Fly in for the holidays, with your seat confirmed before you pay.', 'Christmas', '/images/holidays/christmas-new-york.webp', 'JFK', 'Find flights', DATE '2026-12-01', DATE '2026-12-25', 1),
  ('New Year''s Eve in Dubai', 'Watch the fireworks over the Burj Khalifa and start the year somewhere new.', 'New Year', '/images/holidays/new-year-dubai.webp', 'DXB', 'Find flights', DATE '2026-12-10', DATE '2026-12-31', 2),
  ('Winter sun in Cancún', 'Trade the cold for turquoise water and white sand.', 'Winter getaway', '/images/destinations/photo-1510097467424-192d713fd8b2.webp', 'CUN', 'Find flights', DATE '2026-12-01', DATE '2027-03-31', 3)
) AS seed(title, subtitle, badge, image_url, destination_code, cta_label, starts_on, ends_on, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.home_promotions);
