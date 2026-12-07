-- Payment links have no quote or inquiry. With both columns NOT NULL, the
-- payments row a link checkout writes was refused (23502), the checkout
-- answered PAYMENT_LINK_UNAVAILABLE, and no payment link could ever be paid.
-- Quote payments still set both ids; the foreign keys stay as they are.
ALTER TABLE public.payments ALTER COLUMN quote_id DROP NOT NULL;
ALTER TABLE public.payments ALTER COLUMN inquiry_id DROP NOT NULL;
