import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';

interface CompanyLetterheadProps {
  readonly className?: string;
  readonly compact?: boolean;
}

/**
 * Official document header used by every printed screen (waybills, statements,
 * settlement sheets and reports). It always shows the tenant logo and saved
 * company data so documents carry the shipping company's identity, never the
 * platform's.
 */
export function CompanyLetterhead({className = '', compact = false}: CompanyLetterheadProps) {
  const {tenant, companyProfile, branding} = useTenantWorkspace();
  const name = companyProfile?.company_name || tenant.name;
  const logo = branding?.logo_path ?? '/assets/logo.png';
  const contact = [companyProfile?.mobile, companyProfile?.email, companyProfile?.website]
    .filter((value): value is string => Boolean(value && value.trim()))
    .join(' · ');
  const legal = [
    companyProfile?.commercial_register ? `س.ت: ${companyProfile.commercial_register}` : '',
    companyProfile?.tax_card_number ? `ب.ض: ${companyProfile.tax_card_number}` : '',
    companyProfile?.tax_region ? `منطقة الضرائب: ${companyProfile.tax_region}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className={`report-surface ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-300 pb-3">
        <div className="flex items-start gap-3">
          <img src={logo} alt={name} className={compact ? 'h-10 w-auto max-w-24 object-contain' : 'h-14 w-auto max-w-32 object-contain'} />
          <div>
            <p className={compact ? 'text-sm font-bold text-slate-900' : 'text-lg font-bold text-slate-900'}>{name}</p>
            {companyProfile?.activity ? (
              <p className="mt-0.5 text-[11px] text-slate-600">{companyProfile.activity}</p>
            ) : null}
            {companyProfile?.owner_name ? (
              <p className="mt-0.5 text-[11px] text-slate-600">المالك: {companyProfile.owner_name}</p>
            ) : null}
          </div>
        </div>
        <div className="text-left text-[10.5px] leading-5 text-slate-600" dir="rtl">
          {contact ? <p dir="ltr">{contact}</p> : null}
          {legal ? <p>{legal}</p> : null}
        </div>
      </div>
      {companyProfile?.report_header ? (
        <p className="mt-2 text-center text-[12px] font-bold text-slate-800">{companyProfile.report_header}</p>
      ) : null}
    </div>
  );
}

export function CompanyLetterheadFooter({className = ''}: {readonly className?: string}) {
  const {companyProfile, tenant} = useTenantWorkspace();
  const text = companyProfile?.report_footer?.trim();
  return (
    <div className={`report-surface mt-4 border-t border-slate-300 pt-2 text-center text-[10.5px] text-slate-600 ${className}`}>
      {text ? <p>{text}</p> : null}
      <p className="mt-0.5">
        {companyProfile?.company_name || tenant.name}
        {companyProfile?.mobile ? ` · ${companyProfile.mobile}` : ''}
      </p>
    </div>
  );
}
