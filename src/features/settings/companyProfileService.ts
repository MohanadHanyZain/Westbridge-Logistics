import {getSupabaseClient} from '@/lib/supabase/client';
import type {TenantCompanyProfile, TenantCompanyProfileInput} from '@/types/companyProfile';

function requireClient() {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('إعدادات الاتصال بقاعدة البيانات غير مهيأة.');
  }
  return client;
}

/**
 * Loads the official company letterhead. Returns null when the tenant has not
 * saved a profile yet (the shell then falls back to the tenant record), rather
 * than throwing so that a missing migration never blocks the interface.
 */
export async function getTenantCompanyProfile(
  tenantId: string,
): Promise<TenantCompanyProfile | null> {
  const client = getSupabaseClient();
  if (!client) {
    return null;
  }
  const {data, error} = await client.rpc('get_tenant_company_profile', {
    p_tenant_id: tenantId,
  });
  if (error) {
    return null;
  }
  if (!data) {
    return null;
  }
  const row = (Array.isArray(data) ? data[0] : data) as TenantCompanyProfile | undefined;
  return row ?? null;
}

export async function saveTenantCompanyProfile(
  tenantId: string,
  input: TenantCompanyProfileInput,
): Promise<TenantCompanyProfile> {
  const name = input.company_name.trim();
  if (name.length < 2) {
    throw new Error('اسم الشركة مطلوب (حرفان على الأقل).');
  }
  if (input.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    throw new Error('البريد الإلكتروني غير صحيح.');
  }

  const client = requireClient();
  const {data, error} = await client.rpc('save_tenant_company_profile', {
    p_tenant_id: tenantId,
    p_payload: {
      company_name: name,
      mobile: input.mobile.trim(),
      owner_name: input.owner_name.trim(),
      email: input.email.trim(),
      activity: input.activity.trim(),
      website: input.website.trim(),
      commercial_register: input.commercial_register.trim(),
      tax_region: input.tax_region.trim(),
      tax_card_number: input.tax_card_number.trim(),
      report_header: input.report_header.trim(),
      report_footer: input.report_footer.trim(),
      hide_platform_footer: input.hide_platform_footer,
    },
  });
  if (error || !data) {
    throw new Error(error?.message ?? 'تعذر حفظ بيانات الشركة.');
  }
  const row = (Array.isArray(data) ? data[0] : data) as TenantCompanyProfile;
  return row;
}

export function companyProfileToInput(
  profile: TenantCompanyProfile | null | undefined,
  fallbackName = '',
  fallbackMobile = '',
  fallbackEmail = '',
): TenantCompanyProfileInput {
  return {
    company_name: profile?.company_name ?? fallbackName,
    mobile: profile?.mobile ?? fallbackMobile,
    owner_name: profile?.owner_name ?? '',
    email: profile?.email ?? fallbackEmail,
    activity: profile?.activity ?? '',
    website: profile?.website ?? '',
    commercial_register: profile?.commercial_register ?? '',
    tax_region: profile?.tax_region ?? '',
    tax_card_number: profile?.tax_card_number ?? '',
    report_header: profile?.report_header ?? '',
    report_footer: profile?.report_footer ?? '',
    hide_platform_footer: profile?.hide_platform_footer ?? false,
  };
}
