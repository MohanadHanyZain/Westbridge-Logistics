import {useEffect, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {useTenantSlug} from '@/lib/tenant/TenantRuntimeContext';
import {applyCompanyDocumentMeta} from '@/lib/tenant/documentMeta';
import {buildTenantBasePath} from '@/config/brand';
import {LoadingState} from '@/components/ui/LoadingState';
import {normalizePublicBranding} from '@/features/tenants/brandingService';
import * as tenantService from '@/features/tenants/tenantService';
import type {PublicTenantInfo} from '@/types/tenant';
import type {PublicTenantBranding, StorefrontLocale} from '@/types/tenantBranding';
import {ArrowRight, MessageCircle, Phone} from 'lucide-react';

const DEFAULT_PRIVACY_AR = `نحترم خصوصيتك ونحافظ على بياناتك.

نجمع بيانات الحساب والشحنات اللازمة لتشغيل الخدمة فقط، مثل الاسم ورقم الهاتف والعنوان وبيانات الشحنة.

نستخدم البيانات لتنفيذ الشحن والتوصيل والتحصيل ومتابعة الشكاوى، ولا نبيعها لأي طرف آخر.

قد نشارك البيانات مع مندوبي التوصيل أو شركاء التشغيل بالقدر اللازم لإتمام الشحنة فقط.

يمكنك طلب تعديل بياناتك أو حذفها بالتواصل مع خدمة العملاء.

نحتفظ بسجلات الشحن للمدة التي يطلبها التشغيل والمحاسبة، ثم نحذفها أو نزيل صفة التعريف عنها.

باستخدامك الموقع أو الخدمة فإنك توافق على هذه السياسة.`;

const DEFAULT_PRIVACY_EN = `We respect your privacy and protect your data.

We collect the account and shipment data needed to run the service only, such as name, phone number, address and shipment details.

We use the data to execute shipping, delivery, cash collection and complaint follow-up. We do not sell it to any other party.

We may share data with delivery agents or operating partners only as needed to complete the shipment.

You can request a correction or deletion of your data by contacting customer service.

We keep shipment records for the period required by operations and accounting, then delete them or remove identifying details.

By using this website or service you agree to this policy.`;

/**
 * Privacy page for one shipping company. The text comes from the company
 * settings so every company can edit it. A full default text ships with the
 * platform so the page is never empty.
 */
export function TenantPrivacyPage() {
  const companySlug = useTenantSlug();
  const navigate = useNavigate();
  const [tenant, setTenant] = useState<PublicTenantInfo | null>(null);
  const [branding, setBranding] = useState<PublicTenantBranding>(() => normalizePublicBranding(null));
  const [locale, setLocale] = useState<StorefrontLocale>('ar');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const payload = await tenantService.fetchPublicTenantStorefront(companySlug).catch(() => null);
        if (!active) return;
        const basic = payload?.tenant ?? await tenantService.fetchPublicTenantBySlug(companySlug).catch(() => null);
        if (!active) return;
        setTenant(basic);
        const normalized = normalizePublicBranding(payload?.branding ?? null);
        setBranding(normalized);
        const saved = localStorage.getItem(`storefront_locale_${companySlug}`);
        setLocale(saved === 'en' ? 'en' : saved === 'ar' ? 'ar' : normalized.storefront_config.default_locale);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [companySlug]);

  useEffect(() => {
    applyCompanyDocumentMeta(
      tenant ? `${tenant.name} — ${locale === 'ar' ? 'سياسة الخصوصية' : 'Privacy policy'}` : companySlug,
      branding.logo_path,
    );
  }, [tenant, companySlug, branding.logo_path, locale]);

  const text = (ar: string, en: string) => locale === 'ar' ? ar : en;
  const basePath = buildTenantBasePath(companySlug);
  const config = branding.storefront_config;
  const policy = text(config.privacy_text_ar, config.privacy_text_en).trim()
    || (locale === 'ar' ? DEFAULT_PRIVACY_AR : DEFAULT_PRIVACY_EN);
  const supportPhone = tenant?.public_support_phone ?? '';
  const whatsapp = (config.whatsapp_number || supportPhone).replace(/\D/g, '');
  const paragraphs = policy.split(/\n{2,}/);

  return (
    <div dir={locale === 'ar' ? 'rtl' : 'ltr'} lang={locale} className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to={basePath || '/'} className="flex min-w-0 items-center gap-2.5">
            {branding.logo_path ? (
              <img src={branding.logo_path} alt={tenant?.name ?? ''} className="h-8 w-auto max-w-32 object-contain" />
            ) : (
              <span className="text-sm font-extrabold text-slate-900">{tenant?.name ?? companySlug}</span>
            )}
          </Link>
          <button type="button" onClick={() => navigate(-1)} className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900">
            <ArrowRight className="h-4 w-4" />
            {text('رجوع', 'Back')}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        {loading ? (
          <LoadingState label={text('جارٍ تحميل الصفحة', 'Loading page')} />
        ) : (
          <article className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-10">
            <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">{text('سياسة الخصوصية', 'Privacy policy')}</h1>
            <p className="mt-2 text-xs font-semibold text-slate-500">
              {text('آخر تحديث', 'Last update')}: {new Date().toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-GB')}
            </p>
            <div className="mt-7 space-y-4 text-[13.5px] leading-8 text-slate-700">
              {paragraphs.map((paragraph, index) => (
                <p key={index} className="whitespace-pre-line">{paragraph}</p>
              ))}
            </div>

            <h2 id="terms" className="mt-10 scroll-mt-24 text-lg font-extrabold text-slate-900">
              {text('الشروط والأحكام', 'Terms and conditions')}
            </h2>
            <div className="mt-3 space-y-3 text-[13.5px] leading-8 text-slate-700">
              <p>{text('تخضع الشحنة لسياسة الشركة في الوزن والأبعاد والمواد الممنوعة.', 'Shipments follow the company rules on weight, dimensions and prohibited goods.')}</p>
              <p>{text('يجب أن تكون بيانات المستلم صحيحة وكاملة حتى يتم التسليم.', 'Recipient details must be correct and complete for delivery.')}</p>
              <p>{text('تسري أحكام القانون المصري على أي نزاع ينشأ عن استخدام الخدمة.', 'Egyptian law applies to any dispute that arises from using the service.')}</p>
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-6">
              {supportPhone ? (
                <a href={`tel:${supportPhone}`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-4 text-xs font-bold text-slate-700">
                  <Phone className="h-4 w-4" />
                  {text('اتصل بنا', 'Call us')}
                </a>
              ) : null}
              {whatsapp ? (
                <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#25D366] px-4 text-xs font-bold text-white">
                  <MessageCircle className="h-4 w-4" />
                  WhatsApp
                </a>
              ) : null}
            </div>
          </article>
        )}
      </main>
    </div>
  );
}
