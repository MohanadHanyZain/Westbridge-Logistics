export interface TenantCompanyProfile {
  readonly tenant_id: string;
  readonly company_name: string;
  readonly mobile: string | null;
  readonly owner_name: string | null;
  readonly email: string | null;
  readonly activity: string | null;
  readonly website: string | null;
  readonly commercial_register: string | null;
  readonly tax_region: string | null;
  readonly tax_card_number: string | null;
  readonly report_header: string | null;
  readonly report_footer: string | null;
  readonly hide_platform_footer?: boolean;
  readonly updated_at?: string;
}

export interface TenantCompanyProfileInput {
  readonly company_name: string;
  readonly mobile: string;
  readonly owner_name: string;
  readonly email: string;
  readonly activity: string;
  readonly website: string;
  readonly commercial_register: string;
  readonly tax_region: string;
  readonly tax_card_number: string;
  readonly report_header: string;
  readonly report_footer: string;
  readonly hide_platform_footer: boolean;
}

export const EMPTY_COMPANY_PROFILE: TenantCompanyProfileInput = {
  company_name: '',
  mobile: '',
  owner_name: '',
  email: '',
  activity: '',
  website: '',
  commercial_register: '',
  tax_region: '',
  tax_card_number: '',
  report_header: '',
  report_footer: '',
  hide_platform_footer: false,
};
