-- ============================================================================
-- Nova Bank Phase 18: Admin-set support email
-- Run once in the Nova Bank Supabase project SQL Editor, after Phase 17.
-- Safe to re-run. No DO blocks.
-- Seeds the support_email setting. The admin sets the actual address in
-- Admin, Pay, Payment and support settings. It is shown on the failed
-- transaction page, and Contact support opens the user's email app
-- addressed to it. Empty means customers use the in-app support page.
-- ============================================================================
insert into public.site_settings (key, value)
values ('support_email', '{"email":""}'::jsonb)
on conflict (key) do nothing;
