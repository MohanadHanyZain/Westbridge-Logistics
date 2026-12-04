UPDATE public.tenant_branding
SET storefront_config = jsonb_set(
  COALESCE(storefront_config, '{}'::jsonb),
  '{default_locale}',
  '"en"'::jsonb,
  true
)
WHERE COALESCE(storefront_config ->> 'default_locale', 'ar') = 'ar';
