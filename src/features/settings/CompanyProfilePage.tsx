import {useEffect, useState, type FormEvent} from 'react';
import {Building2, Printer, Save} from 'lucide-react';
import {CompanyLetterhead, CompanyLetterheadFooter} from '@/components/common/CompanyLetterhead';
import {LoadingOverlay} from '@/components/ui/LoadingState';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {
  companyProfileToInput,
  saveTenantCompanyProfile,
} from '@/features/settings/companyProfileService';
import type {TenantCompanyProfileInput} from '@/types/companyProfile';

const FIELDS: ReadonlyArray<{
  readonly key: Exclude<keyof TenantCompanyProfileInput, 'report_header' | 'report_footer' | 'hide_platform_footer'>;
  readonly label: string;
  readonly placeholder?: string;
  readonly type?: string;
  readonly dir?: 'ltr' | 'rtl';
}> = [
  {key: 'company_name', label: 'اسم الشركة', placeholder: 'اسم شركة الشحن كما يظهر في المستندات'},
  {key: 'mobile', label: 'رقم الموبيل', placeholder: '01xxxxxxxxx', type: 'tel', dir: 'ltr'},
  {key: 'owner_name', label: 'اسم المالك'},
  {key: 'email', label: 'البريد الإلكتروني', placeholder: 'name@company.com', type: 'email', dir: 'ltr'},
  {key: 'activity', label: 'النشاط', placeholder: 'الشحن والتوصيل والخدمات البريدية'},
  {key: 'website', label: 'الموقع الإلكتروني', placeholder: 'https://', dir: 'ltr'},
  {key: 'commercial_register', label: 'رقم السجل التجاري', dir: 'ltr'},
  {key: 'tax_region', label: 'منطقة الضرائب'},
  {key: 'tax_card_number', label: 'رقم البطاقة الضريبية', dir: 'ltr'},
];

export function CompanyProfilePage() {
  const {tenant, companyProfile, refreshCompanyProfile, isAdmin} = useTenantWorkspace();
  const [form, setForm] = useState<TenantCompanyProfileInput>(() =>
    companyProfileToInput(companyProfile, tenant.name),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setForm(companyProfileToInput(companyProfile, tenant.name));
  }, [companyProfile, tenant.name]);

  const update = (key: keyof TenantCompanyProfileInput, value: string) =>
    setForm((current) => ({...current, [key]: value}));

  const updateFlag = (key: keyof TenantCompanyProfileInput, value: boolean) =>
    setForm((current) => ({...current, [key]: value}));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await saveTenantCompanyProfile(tenant.id, form);
      await refreshCompanyProfile?.();
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ بيانات الشركة.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {saving ? <LoadingOverlay label="جارٍ حفظ بيانات الشركة" /> : null}

      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">التعريفات الأساسية</p>
          <h1 className="mt-1 flex items-center gap-2 text-xl font-extrabold text-slate-900 sm:text-2xl">
            <Building2 className="h-5 w-5 text-[var(--tenant-brand)]" aria-hidden="true" />
            بيانات الشركة
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            هذه البيانات هي الهوية الرسمية التي تظهر في كل المطبوعات: البوالص، كشوف الحساب، الفواتير والتقارير.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 print:hidden"
        >
          <Printer className="h-3.5 w-3.5" />
          معاينة الطباعة
        </button>
      </section>

      {!isAdmin ? (
        <div role="note" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          عرض فقط: تعديل بيانات الشركة متاح لمالك الشركة أو مديرها.
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      ) : null}
      {saved ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          تم حفظ بيانات الشركة وتحديثها في المنظومة بالكامل.
        </div>
      ) : null}

      <form onSubmit={(event) => void handleSubmit(event)} className="grid gap-5 xl:grid-cols-[1.25fr_.75fr]">
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <h2 className="text-sm font-bold text-slate-900">البيانات الأساسية</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {FIELDS.map((field) => (
                <label key={field.key} className="block">
                  <span className="store-label">{field.label}</span>
                  <input
                    type={field.type ?? 'text'}
                    dir={field.dir}
                    value={form[field.key]}
                    onChange={(event) => update(field.key, event.target.value)}
                    placeholder={field.placeholder}
                    disabled={!isAdmin}
                    className="store-field"
                    required={field.key === 'company_name'}
                  />
                </label>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <h2 className="text-sm font-bold text-slate-900">نصوص المستندات</h2>
            <p className="mt-1 text-xs text-slate-500">
              تظهر في أعلى وأسفل كل بوليصة أو فاتورة أو تقرير مطبوع.
            </p>
            <div className="mt-4 grid gap-4">
              <label className="block">
                <span className="store-label">رأس التقرير</span>
                <textarea
                  rows={2}
                  value={form.report_header}
                  onChange={(event) => update('report_header', event.target.value)}
                  disabled={!isAdmin}
                  className="store-field"
                  placeholder="مثال: شركة معتمدة في الشحن والتوصيل — خدمة العملاء 24/7"
                />
              </label>
              <label className="block">
                <span className="store-label">تذييل التقرير</span>
                <textarea
                  rows={2}
                  value={form.report_footer}
                  onChange={(event) => update('report_footer', event.target.value)}
                  disabled={!isAdmin}
                  className="store-field"
                  placeholder="مثال: هذا المستند صادر إلكترونيًا من منظومة إنفوريكس"
                />
              </label>
              <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={form.hide_platform_footer}
                  onChange={(event) => updateFlag('hide_platform_footer', event.target.checked)}
                  disabled={!isAdmin}
                  className="mt-0.5"
                />
                <span>
                  <span className="block text-xs font-bold text-slate-800">
                    إخفاء تذييل «تطوير شركة إنفوريكس»
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    استخدمه عند تسليم المنظومة باسم شركة العميل (White-Label).
                  </span>
                </span>
              </label>
            </div>
          </section>

          {isAdmin ? (
            <div className="flex items-center justify-end gap-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--tenant-brand)] px-5 py-2.5 text-sm font-bold text-white hover:brightness-95 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? 'جارٍ الحفظ...' : 'حفظ بيانات الشركة'}
              </button>
            </div>
          ) : null}
        </div>

        <aside className="space-y-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-bold text-slate-700">معاينة رأس المستند</p>
            <div className="mt-3 rounded-lg border border-dashed border-slate-300 bg-white p-3">
              <CompanyLetterhead compact />
              <p className="mt-3 text-center text-[10.5px] text-slate-400">نموذج بوليصة / كشف حساب</p>
              <CompanyLetterheadFooter />
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-[11.5px] leading-6 text-slate-600">
            <p className="text-xs font-bold text-slate-800">أين تُستخدم هذه البيانات؟</p>
            <ul className="mt-2 list-inside list-disc space-y-1">
              <li>طباعة بوالص الشحن وملصقات الباركود.</li>
              <li>كشوف حساب العملاء والمناديب.</li>
              <li>قيد التسوية والتقارير التنفيذية.</li>
              <li>صفحة تتبع الشحنة العامة.</li>
            </ul>
          </div>
        </aside>
      </form>
    </div>
  );
}
