import {InstallAppSection} from '@/components/common/InstallAppSection';
import {ScreenSkeleton} from '@/components/ui/Skeleton';
import {applyTenantPwa} from '@/lib/pwa/tenantPwa';
import {useEffect, useMemo, useState, type FormEvent} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {useTenantSlug} from '@/lib/tenant/TenantRuntimeContext';
import {applyCompanyDocumentMeta} from '@/lib/tenant/documentMeta';
import {buildTenantBasePath} from '@/config/brand';
import * as tenantService from '@/features/tenants/tenantService';
import {EGYPTIAN_BANKS, type PayoutMethod} from '@/types/pricing';
import type {
  PublicStorefrontGov,
  PublicStorefrontRegion,
  PublicStorefrontService,
  PublicTenantInfo,
  SubmitClientRegistrationResult,
} from '@/types/tenant';
import {brandCssVars, fontStack, normalizePublicBranding} from '@/features/tenants/brandingService';
import type {
  StorefrontFeature,
  PublicTenantBranding,
  StorefrontLocale,
  StorefrontSocialLink,
} from '@/types/tenantBranding';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Facebook,
  Globe,
  Instagram,
  Linkedin,
  LogIn,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Music2,
  PackageCheck,
  PackageSearch,
  Phone,
  ShieldCheck,
  Truck,
  Twitter,
  Wallet,
  Youtube,
  X,
} from 'lucide-react';

function featureIcon(feature: StorefrontFeature) {
  if (feature.icon_key === 'wallet') return Wallet;
  if (feature.icon_key === 'shield') return ShieldCheck;
  if (feature.icon_key === 'map') return MapPin;
  if (feature.icon_key === 'support') return Phone;
  if (feature.icon_key === 'package') return PackageCheck;
  return Truck;
}

function socialIcon(platform: StorefrontSocialLink['platform']) {
  if (platform === 'facebook') return Facebook;
  if (platform === 'instagram') return Instagram;
  if (platform === 'linkedin') return Linkedin;
  if (platform === 'youtube') return Youtube;
  if (platform === 'twitter') return Twitter;
  if (platform === 'tiktok') return Music2;
  if (platform === 'whatsapp') return MessageCircle;
  return Globe;
}

function whatsappDigits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '');
}

export function TenantPublicPage() {
  const companySlug = useTenantSlug();
  const navigate = useNavigate();
  const [tenant, setTenant] = useState<PublicTenantInfo | null>(null);
  const [services, setServices] = useState<readonly PublicStorefrontService[]>([]);
  const [governorates, setGovernorates] = useState<readonly PublicStorefrontGov[]>([]);
  const [regions, setRegions] = useState<readonly PublicStorefrontRegion[]>([]);
  const [branding, setBranding] = useState<PublicTenantBranding>(() => normalizePublicBranding(null));
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [locale, setLocale] = useState<StorefrontLocale>('ar');
  const [trackingCode, setTrackingCode] = useState('');
  const [trackingNotice, setTrackingNotice] = useState<string | null>(null);

  const [companyName, setCompanyName] = useState('');
  const [contactName, setContactName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [mobile, setMobile] = useState('');
  const [governorateId, setGovernorateId] = useState('');
  const [regionId, setRegionId] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>('cash');
  const [bankName, setBankName] = useState<string>(EGYPTIAN_BANKS[0]);
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [walletPhone, setWalletPhone] = useState('');
  const [submittingReg, setSubmittingReg] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regResult, setRegResult] = useState<SubmitClientRegistrationResult | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const startedAt = Date.now();
    void (async () => {
      try {
        let payload: Awaited<ReturnType<typeof tenantService.fetchPublicTenantStorefront>> = null;
        try {
          payload = await tenantService.fetchPublicTenantStorefront(companySlug);
        } catch {
          payload = null;
        }
        if (!active) return;
        if (payload?.tenant) {
          setTenant(payload.tenant);
          setServices(payload.services ?? []);
          setGovernorates(payload.governorates ?? []);
          setRegions(payload.regions ?? []);
          const normalized = normalizePublicBranding(payload.branding ?? null);
          setBranding(normalized);
          const saved = localStorage.getItem(`storefront_locale_${companySlug}`);
          setLocale(saved === 'en' ? 'en' : saved === 'ar' ? 'ar' : normalized.storefront_config.default_locale);
          if ((payload.governorates ?? []).length > 0) {
            const firstGov = payload.governorates[0];
            setGovernorateId(firstGov.id);
            const firstRegion = (payload.regions ?? []).find((region) => region.governorate_id === firstGov.id);
            setRegionId(firstRegion?.id ?? '');
          }
          return;
        }
        const basic = typeof tenantService.fetchPublicTenantBySlug === 'function'
          ? await tenantService.fetchPublicTenantBySlug(companySlug)
          : null;
        if (!active) return;
        setTenant(basic);
        setServices([]);
        setGovernorates([]);
        setRegions([]);
        const normalized = normalizePublicBranding(null);
        setBranding(normalized);
        const saved = localStorage.getItem(`storefront_locale_${companySlug}`);
        setLocale(saved === 'en' ? 'en' : saved === 'ar' ? 'ar' : normalized.storefront_config.default_locale);
      } catch {
        if (active) setTenant(null);
      } finally {
        // Keep the skeleton on screen for a short, steady moment so it does not flash.
        const elapsed = Date.now() - startedAt;
        const remaining = Math.max(0, 900 - elapsed);
        window.setTimeout(() => {
          if (active) setLoading(false);
        }, remaining);
      }
    })();
    return () => {
      active = false;
    };
  }, [companySlug]);

  useEffect(() => {
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    applyCompanyDocumentMeta(tenant?.name ?? companySlug, branding.logo_path, tenant?.public_tagline);
  }, [companySlug, tenant?.name, tenant?.public_tagline, branding.logo_path]);

  useEffect(() => {
    if (branding.storefront_config.content_animation === 'none') return;
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-storefront-reveal]'));
    if (!('IntersectionObserver' in window) || nodes.length === 0) {
      nodes.forEach((node) => node.classList.add('is-visible'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      {threshold: 0.12},
    );
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [branding, locale]);

  const filteredRegions = useMemo(
    () => governorateId ? regions.filter((region) => region.governorate_id === governorateId) : regions,
    [regions, governorateId],
  );

  const basePath = buildTenantBasePath(companySlug);
  const config = branding.storefront_config;

  useEffect(() => {
    if (!tenant) return;
    applyTenantPwa({
      name: tenant.name,
      shortName: tenant.name.trim().slice(0, 12) || tenant.name,
      logoUrl: branding.logo_path,
      startUrl: `${window.location.origin}${basePath}/login`,
      themeColor: branding.primary_color,
      backgroundColor: '#ffffff',
      slug: tenant.slug,
    });
  }, [tenant, branding.logo_path, branding.primary_color, basePath]);

  const themeVars = useMemo(() => brandCssVars(branding), [branding]);
  const heroImage = branding.hero_image_path || '/assets/hero-template.jpg';
  const text = (ar: string, en: string) => locale === 'ar' ? ar : en;

  const changeLocale = (nextLocale: StorefrontLocale) => {
    setLocale(nextLocale);
    localStorage.setItem(`storefront_locale_${companySlug}`, nextLocale);
  };

  const handleTrack = (event: FormEvent) => {
    event.preventDefault();
    const cleaned = trackingCode.trim();
    if (!cleaned) {
      setTrackingNotice(text('يرجى إدخال رقم الشحنة أولًا.', 'Enter a shipment number first.'));
      return;
    }
    navigate(`${basePath}/track/${encodeURIComponent(cleaned)}`);
  };

  const handleRegistration = async (event: FormEvent) => {
    event.preventDefault();
    if (!tenant) return;
    setRegError(null);
    setRegResult(null);
    setSubmittingReg(true);
    try {
      const result = await tenantService.submitClientRegistrationRequest(tenant.slug, {
        company_name: companyName,
        contact_name: contactName || undefined,
        email,
        phone,
        mobile: mobile || phone,
        governorate_id: governorateId,
        region_id: regionId,
        address_line: addressLine,
        payout_method: payoutMethod,
        bank_name: payoutMethod === 'bank_transfer' ? bankName : undefined,
        bank_account_number: payoutMethod === 'bank_transfer' ? bankAccountNumber : undefined,
        wallet_phone: payoutMethod === 'vodafone_cash' ? walletPhone : undefined,
      });
      setRegResult(result);
      setCompanyName('');
      setContactName('');
      setEmail('');
      setPhone('');
      setMobile('');
      setAddressLine('');
      setBankAccountNumber('');
      setWalletPhone('');
    } catch (error) {
      setRegError(error instanceof Error ? error.message : text('تعذر إرسال الطلب.', 'Unable to submit the request.'));
    } finally {
      setSubmittingReg(false);
    }
  };

  if (loading) {
    return <ScreenSkeleton />;
  }

  if (!tenant) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-12">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6">
          <h1 className="text-lg font-bold text-slate-900">{text('الشركة غير متاحة', 'Company unavailable')}</h1>
          <p className="mt-2 text-sm leading-7 text-slate-600">
            {text('تعذر العثور على شركة نشطة بالعنوان المطلوب.', 'No active company was found for this address.')}
          </p>
          <Link to="/" className="mt-4 inline-flex rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white">
            {text('العودة للرئيسية', 'Back to home')}
          </Link>
        </div>
      </div>
    );
  }

  const heroTitle =
    text(config.hero_title_ar, config.hero_title_en) ||
    branding.hero_title ||
    text(`مرحبًا بكم في ${tenant.name}`, `Welcome to ${tenant.name}`);
  const heroSubtitle =
    text(config.hero_subtitle_ar, config.hero_subtitle_en) ||
    branding.hero_subtitle ||
    tenant.public_tagline ||
    text('حلول شحن موثوقة وتتبع واضح من الاستلام حتى التسليم.', 'Reliable shipping and clear tracking from pickup to delivery.');

  const supportPhone = tenant.public_support_phone ?? '';
  const supportEmail = tenant.public_support_email ?? '';
  const whatsappNumber = whatsappDigits(config.whatsapp_number) || whatsappDigits(supportPhone);
  const companyAddress = text(config.company_address_ar, config.company_address_en);
  const mapQuery = config.company_map_query.trim() || companyAddress;
  const contactAccounts = config.contact_accounts.filter((account) => account.visible);
  const visibleStats = config.stats.filter((stat) => stat.visible);
  const visibleFeatures = config.features.filter((feature) => feature.visible);
  const visibleFaq = config.faq_items.filter((item) => item.visible);
  const visiblePricing = config.pricing.filter((row) => row.visible);
  const navLinks = config.nav_links.filter((link) => link.visible);

  const joinSectionVisible = tenant.allow_client_self_registration;

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      lang={locale}
      style={{...themeVars, fontFamily: fontStack(branding.font_family)}}
      className="min-h-screen bg-white text-slate-900"
    >
      {/* ============ Navbar ============ */}
      <header className="sticky top-0 z-50 border-b border-slate-200/70 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:h-[72px]">
          <Link to={basePath || '/'} className="flex min-w-0 items-center gap-3">
            {branding.logo_path ? (
              <img src={branding.logo_path} alt={tenant.name} className="h-9 w-auto max-w-40 object-contain" />
            ) : (
              <span
                className="flex h-9 w-9 items-center justify-center rounded-xl text-sm font-black"
                style={{backgroundColor: branding.primary_color, color: 'var(--tenant-brand-contrast)'}}
              >
                {tenant.name.slice(0, 2).toUpperCase()}
              </span>
            )}
            <span className="truncate text-[15px] font-extrabold tracking-tight">{tenant.name}</span>
          </Link>

          <nav className="hidden items-center gap-0.5 lg:flex" aria-label={text('القائمة الرئيسية', 'Main navigation')}>
            {navLinks.map((link) => (
              <a
                key={link.id}
                href={link.url}
                className="rounded-lg px-3 py-2 text-[12.5px] font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950"
              >
                {text(link.label_ar, link.label_en)}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              to={`${basePath}/login`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-[12px] font-bold text-slate-800 transition-colors hover:border-slate-900 hover:text-slate-950"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              {text('تسجيل الدخول', 'Sign in')}
            </Link>
            <button
              type="button"
              onClick={() => changeLocale(locale === 'ar' ? 'en' : 'ar')}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-bold text-slate-700 transition-colors hover:border-slate-300"
              aria-label={locale === 'ar' ? 'Switch to English' : 'التبديل للعربية'}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{locale === 'ar' ? 'EN' : 'AR'}</span>
            </button>
            {joinSectionVisible ? (
              <a
                href="#join"
                className="hidden h-9 items-center rounded-lg border border-slate-200 px-3.5 text-[12px] font-bold text-slate-800 transition-colors hover:border-slate-900 hover:text-slate-950 sm:inline-flex"
              >
                {text('انضم معنا', 'Join us')}
              </a>
            ) : null}
            <a
              href="#tracking-inline"
              className="hidden h-9 items-center gap-1.5 rounded-lg px-3.5 text-[12px] font-bold shadow-sm transition-opacity hover:opacity-90 sm:inline-flex"
              style={{backgroundColor: branding.primary_color, color: 'var(--tenant-brand-contrast)'}}
            >
              <PackageSearch className="h-3.5 w-3.5" />
              {text('تتبع شحنتك', 'Track shipment')}
            </a>
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 sm:hidden"
              aria-label={text('القائمة', 'Menu')}
            >
              {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav className="border-t border-slate-100 bg-white px-4 pb-4 pt-2 sm:hidden">
            <div className="mx-auto grid max-w-7xl gap-0.5">
              {navLinks.map((link) => (
                <a
                  key={link.id}
                  href={link.url}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {text(link.label_ar, link.label_en)}
                </a>
              ))}
              <Link
                to={`${basePath}/login`}
                onClick={() => setMenuOpen(false)}
                className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2.5 text-center text-sm font-bold text-slate-800"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                {text('تسجيل الدخول', 'Sign in')}
              </Link>
              <a
                href="#tracking-inline"
                onClick={() => setMenuOpen(false)}
                className="mt-2 rounded-lg px-3 py-2.5 text-center text-sm font-bold"
                style={{backgroundColor: branding.primary_color, color: 'var(--tenant-brand-contrast)'}}
              >
                {text('تتبع شحنتك', 'Track shipment')}
              </a>
              {joinSectionVisible ? (
                <a href="#join" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2.5 text-center text-sm font-bold text-slate-800">
                  {text('انضم معنا', 'Join us')}
                </a>
              ) : null}
            </div>
          </nav>
        )}
      </header>

      <main className="flex flex-col">
        {/* ============ Hero ============ */}
        <section
          id="hero"
          data-storefront-reveal
          className="relative isolate overflow-hidden"
          style={{
            backgroundColor: config.hero_overlay_color,
            backgroundImage: `linear-gradient(100deg, rgba(11,18,32,${Math.min(0.94, config.hero_overlay_opacity + 0.28)}) 0%, rgba(11,18,32,${config.hero_overlay_opacity}) 58%, rgba(11,18,32,${Math.max(0.3, config.hero_overlay_opacity - 0.2)}) 100%), url(${heroImage})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-24 lg:py-28">
            <div className="max-w-2xl text-white">
              <h1 className="text-[2.1rem] font-extrabold leading-[1.16] tracking-tight sm:text-5xl lg:text-[3.4rem]">
                {heroTitle}
              </h1>
              <p className="mt-5 max-w-xl text-[15px] leading-8 text-white/75 sm:text-lg">{heroSubtitle}</p>

              {/* Inline tracking */}
              <div id="tracking-inline" className="mt-8 max-w-xl scroll-mt-28">
                <form onSubmit={handleTrack} className="flex flex-col gap-2 rounded-2xl bg-white/10 p-2.5 backdrop-blur-md sm:flex-row">
                  <div className="relative flex-1">
                    <PackageSearch className="pointer-events-none absolute end-3 top-3.5 h-4 w-4 text-white/50" />
                    <input
                      value={trackingCode}
                      onChange={(event) => setTrackingCode(event.target.value)}
                      placeholder={text(config.tracking_placeholder_ar, config.tracking_placeholder_en)}
                      aria-label={text('رقم الشحنة أو البوليصة', 'Shipment or waybill number')}
                      dir="ltr"
                      className="h-11 w-full rounded-xl border border-white/20 bg-white/95 pe-10 ps-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-11 shrink-0 rounded-xl px-5 text-sm font-bold transition-opacity hover:opacity-90"
                    style={{backgroundColor: branding.primary_color, color: 'var(--tenant-brand-contrast)'}}
                  >
                    {text(config.tracking_button_ar, config.tracking_button_en)}
                  </button>
                </form>
                {trackingNotice ? (
                  <p role="status" className="mt-2 text-xs font-semibold text-white/80">{trackingNotice}</p>
                ) : null}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <a
                  href="#join"
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 text-sm font-bold text-white backdrop-blur transition-colors hover:bg-white/20"
                >
                  {text(config.hero_cta_label_ar, config.hero_cta_label_en)}
                  <ArrowLeft className="h-4 w-4" />
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* ============ Stats ============ */}
        {visibleStats.length > 0 && (
          <section data-storefront-reveal className="border-b border-slate-200 bg-white">
            <div className="mx-auto grid max-w-7xl grid-cols-2 gap-y-6 px-4 py-8 sm:px-6 lg:grid-cols-4">
              {visibleStats.map((stat) => (
                <div key={stat.id} className="px-2 text-center lg:px-6">
                  <p className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl" style={{color: branding.secondary_color}}>
                    {text(stat.value_ar, stat.value_en)}
                  </p>
                  <p className="mt-1 text-[11.5px] font-semibold text-slate-500">{text(stat.label_ar, stat.label_en)}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ============ Why us ============ */}
        {visibleFeatures.length > 0 && (
          <section id="features" data-storefront-reveal className="bg-slate-50/70 py-16 sm:py-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6">
              <div className="max-w-2xl">
                <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl" style={{color: branding.secondary_color}}>
                  {text('لماذا نحن', 'Why choose us')}
                </h2>
                <p className="mt-2 text-sm leading-7 text-slate-600">
                  {text('أربعة أسباب تجعل الشحن معنا أسهل وأكثر أمانًا.', 'Four reasons that make shipping with us easier and safer.')}
                </p>
              </div>
              <div className="mt-9 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {visibleFeatures.slice(0, 4).map((feature) => {
                  const Icon = featureIcon(feature);
                  return (
                    <article
                      key={feature.id}
                      className="group rounded-2xl border border-slate-200 bg-white p-5 transition-shadow hover:shadow-[0_18px_40px_-32px_rgba(15,23,42,.55)]"
                    >
                      <span
                        className="flex h-11 w-11 items-center justify-center rounded-xl"
                        style={{backgroundColor: `${branding.primary_color}14`, color: branding.primary_color}}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <h3 className="mt-4 text-[15px] font-extrabold text-slate-900">{text(feature.title_ar, feature.title_en)}</h3>
                      <p className="mt-2 text-[12.5px] leading-6 text-slate-600">{text(feature.text_ar, feature.text_en)}</p>
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* ============ Pricing (optional) ============ */}
        {config.pricing_visible && visiblePricing.length > 0 && (
          <section id="services-pricing" data-storefront-reveal className="border-b border-slate-200 bg-white py-16 sm:py-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6">
              <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl" style={{color: branding.secondary_color}}>
                {text('أسعار الشحن حسب المحافظة', 'Shipping rates by governorate')}
              </h2>
              <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {visiblePricing.map((row) => (
                  <article key={row.id} className="rounded-xl border border-slate-200 p-5">
                    <p className="text-sm font-extrabold text-slate-900">{text(row.governorate_name_ar, row.governorate_name_en)}</p>
                    <p className="mt-3 text-2xl font-extrabold" style={{color: branding.primary_color}}>
                      {row.price.toLocaleString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US')} {text('ج.م', 'EGP')}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {text('مدة التوصيل', 'Delivery time')}: {row.delivery_days} {text('يوم', 'days')}
                    </p>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ============ Join / registration ============ */}
        {joinSectionVisible && (
          <section id="join" data-storefront-reveal className="scroll-mt-24 bg-white py-16 sm:py-20">
            <div className="mx-auto max-w-5xl px-4 sm:px-6">
              <div className="rounded-3xl border border-slate-200 bg-slate-50/60 p-6 sm:p-10">
                <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl" style={{color: branding.secondary_color}}>
                  {text('انضم معنا', 'Join us')}
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-600">
                  {text('أنشئ حساب شحن جديد وأرسل شحناتك مع فريق الشركة.', 'Create a new shipping account and send your shipments with the company team.')}
                </p>

                {regResult && (
                  <div role="status" className="mt-5 flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                    <CheckCircle2 className="h-5 w-5 shrink-0" />
                    {regResult.auto_approved
                      ? text(`تم قبول الحساب وتفعيله تلقائيًا بكود (${regResult.client_code ?? '—'}).`, `The account was approved automatically with code (${regResult.client_code ?? '—'}).`)
                      : text('تم استلام طلب الحساب وهو قيد المراجعة.', 'Your account request was received and is under review.')}
                  </div>
                )}
                {regError && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{regError}</p>}

                <form onSubmit={handleRegistration} className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <StoreInput label={text('اسم النشاط *', 'Business name *')} value={companyName} onChange={setCompanyName} required />
                  <StoreInput label={text('اسم المسؤول', 'Contact name')} value={contactName} onChange={setContactName} />
                  <StoreInput label={text('البريد الإلكتروني *', 'Email *')} value={email} onChange={setEmail} required type="email" dir="ltr" />
                  <StoreInput label={text('رقم الهاتف / الموبايل *', 'Phone *')} value={phone} onChange={setPhone} required dir="ltr" />
                  <StoreInput label={text('موبايل إضافي', 'Additional mobile')} value={mobile} onChange={setMobile} dir="ltr" />
                  <label className="store-label">
                    {text('المحافظة *', 'Governorate *')}
                    <select
                      required
                      value={governorateId}
                      onChange={(event) => {
                        setGovernorateId(event.target.value);
                        const firstRegion = regions.find((region) => region.governorate_id === event.target.value);
                        setRegionId(firstRegion?.id ?? '');
                      }}
                      className="store-field"
                    >
                      {governorates.map((gov) => <option key={gov.id} value={gov.id}>{gov.name}</option>)}
                    </select>
                  </label>
                  <label className="store-label">
                    {text('المنطقة *', 'Region *')}
                    <select required value={regionId} onChange={(event) => setRegionId(event.target.value)} className="store-field">
                      {filteredRegions.map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}
                    </select>
                  </label>
                  <StoreInput label={text('عنوان الالتقاط بالتفصيل *', 'Pickup address *')} value={addressLine} onChange={setAddressLine} required className="sm:col-span-2" />
                  <label className="store-label">
                    {text('طريقة استلام المستحقات *', 'Payout method *')}
                    <select value={payoutMethod} onChange={(event) => setPayoutMethod(event.target.value as PayoutMethod)} className="store-field">
                      <option value="cash">{text('نقدي', 'Cash')}</option>
                      <option value="bank_transfer">{text('تحويل بنكي', 'Bank transfer')}</option>
                      <option value="vodafone_cash">Vodafone Cash</option>
                    </select>
                  </label>
                  {payoutMethod === 'bank_transfer' && (
                    <>
                      <label className="store-label">{text('اسم البنك', 'Bank')}
                        <select value={bankName} onChange={(event) => setBankName(event.target.value)} className="store-field">
                          {EGYPTIAN_BANKS.map((bank) => <option key={bank} value={bank}>{bank}</option>)}
                        </select>
                      </label>
                      <StoreInput label={text('رقم الحساب / IBAN', 'Account / IBAN')} value={bankAccountNumber} onChange={setBankAccountNumber} required dir="ltr" />
                    </>
                  )}
                  {payoutMethod === 'vodafone_cash' && (
                    <StoreInput label={text('رقم المحفظة', 'Wallet number')} value={walletPhone} onChange={setWalletPhone} required dir="ltr" />
                  )}
                  <div className="sm:col-span-2 lg:col-span-3">
                    <button
                      type="submit"
                      disabled={submittingReg}
                      className="h-11 rounded-xl px-6 text-sm font-bold transition-opacity hover:opacity-90 disabled:opacity-60"
                      style={{backgroundColor: branding.primary_color, color: 'var(--tenant-brand-contrast)'}}
                    >
                      {submittingReg ? '...' : text('إنشاء حساب جديد', 'Create a new account')}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </section>
        )}

        {/* ============ App ============ */}
        <InstallAppSection
          appName={tenant.name}
          logoUrl={branding.logo_path}
          primaryColor={branding.primary_color}
        />

        {/* ============ FAQ ============ */}
        {config.faq_visible && visibleFaq.length > 0 && (
          <section id="faq" data-storefront-reveal className="border-t border-slate-200 bg-slate-50/70 py-16 sm:py-20">
            <div className="mx-auto max-w-3xl px-4 sm:px-6">
              <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl" style={{color: branding.secondary_color}}>
                {text('الأسئلة الشائعة', 'Frequently asked questions')}
              </h2>
              <div className="mt-7 divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                {visibleFaq.slice(0, 4).map((item) => (
                  <details key={item.id} className="group">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-[13.5px] font-bold text-slate-900 [&::-webkit-details-marker]:hidden">
                      {text(item.question_ar, item.question_en)}
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
                    </summary>
                    <p className="px-5 pb-4 text-[12.5px] leading-7 text-slate-600">{text(item.answer_ar, item.answer_en)}</p>
                  </details>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ============ Services / coverage / custom (optional) ============ */}
        {services.length > 0 && (
          <section id="services" data-storefront-reveal className="border-t border-slate-200 bg-white py-14">
            <div className="mx-auto max-w-7xl px-4 sm:px-6">
              <h2 className="text-2xl font-extrabold" style={{color: branding.secondary_color}}>{text('خدمات الشحن', 'Shipping services')}</h2>
              <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {services.map((service) => (
                  <article key={service.id} className="rounded-xl border border-slate-200 p-5">
                    <p className="text-sm font-bold text-slate-900">{service.name}</p>
                    <p className="mt-1 text-xs text-slate-500">{service.estimated_days_min}–{service.estimated_days_max} {text('يوم عمل', 'working days')}</p>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        {config.custom_sections.filter((section) => section.visible).map((section) => (
          <section key={section.id} data-storefront-reveal className="border-t border-slate-200 bg-white py-14 sm:py-16">
            <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-2">
              <div className={section.image_side === 'left' ? 'lg:order-2' : ''}>
                <h2 className="text-2xl font-extrabold sm:text-3xl" style={{color: branding.secondary_color}}>{text(section.title_ar, section.title_en)}</h2>
                <p className="mt-4 whitespace-pre-line text-sm leading-8 text-slate-600">{text(section.text_ar, section.text_en)}</p>
                {section.button_url && (
                  <a href={section.button_url} className="mt-5 inline-flex h-10 items-center rounded-lg px-5 text-sm font-bold" style={{backgroundColor: branding.primary_color, color: 'var(--tenant-brand-contrast)'}}>
                    {text(section.button_label_ar, section.button_label_en)}
                  </a>
                )}
              </div>
              {section.image_path ? (
                <img src={section.image_path} alt="" className={`h-72 w-full rounded-2xl border border-slate-200 object-cover ${section.image_side === 'left' ? 'lg:order-1' : ''}`} />
              ) : null}
            </div>
          </section>
        ))}

        {/* ============ Company details + map ============ */}
        <section id="contact" data-storefront-reveal className="border-t border-slate-200 bg-white py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="grid gap-8 lg:grid-cols-2">
              <div>
                <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl" style={{color: branding.secondary_color}}>
                  {text('تفاصيل الشركة', 'Company details')}
                </h2>
                <p className="mt-2 text-sm leading-7 text-slate-600">
                  {text('بيانات التواصل والمقر الرسمي للشركة.', 'Company contact details and head office location.')}
                </p>
                <div className="mt-6 space-y-3">
                  {companyAddress && (
                    <div className="flex items-start gap-3 rounded-xl border border-slate-200 p-4">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{color: branding.primary_color}} />
                      <div>
                        <p className="text-[11px] font-bold text-slate-400">{text('المقر', 'Address')}</p>
                        <p className="mt-0.5 text-[13px] font-semibold text-slate-800">{companyAddress}</p>
                      </div>
                    </div>
                  )}
                  {supportPhone && (
                    <a href={`tel:${supportPhone}`} className="flex items-center gap-3 rounded-xl border border-slate-200 p-4 transition-colors hover:border-slate-300">
                      <Phone className="h-4 w-4 shrink-0" style={{color: branding.primary_color}} />
                      <div>
                        <p className="text-[11px] font-bold text-slate-400">{text('الهاتف', 'Phone')}</p>
                        <p className="mt-0.5 text-[13px] font-semibold text-slate-800" dir="ltr">{supportPhone}</p>
                      </div>
                    </a>
                  )}
                  {supportEmail && (
                    <a href={`mailto:${supportEmail}`} className="flex items-center gap-3 rounded-xl border border-slate-200 p-4 transition-colors hover:border-slate-300">
                      <Mail className="h-4 w-4 shrink-0" style={{color: branding.primary_color}} />
                      <div>
                        <p className="text-[11px] font-bold text-slate-400">{text('البريد الإلكتروني', 'Email')}</p>
                        <p className="mt-0.5 text-[13px] font-semibold text-slate-800" dir="ltr">{supportEmail}</p>
                      </div>
                    </a>
                  )}
                  {contactAccounts.map((account) => (
                    <div key={account.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-4">
                      {account.kind === 'email' ? <Mail className="h-4 w-4 shrink-0" style={{color: branding.primary_color}} /> : <Phone className="h-4 w-4 shrink-0" style={{color: branding.primary_color}} />}
                      <div>
                        <p className="text-[11px] font-bold text-slate-400">{text(account.label_ar, account.label_en)}</p>
                        <p className="mt-0.5 text-[13px] font-semibold text-slate-800" dir="ltr">{account.value}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              {mapQuery ? (
                <div className="overflow-hidden rounded-2xl border border-slate-200">
                  <iframe
                    title={text('موقع الشركة على خرائط جوجل', 'Company location on Google Maps')}
                    src={`https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&z=14&output=embed`}
                    className="h-full min-h-[320px] w-full"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                </div>
              ) : null}
            </div>
          </div>
        </section>
      </main>

      {/* ============ Footer ============ */}
      {config.footer_visible && (
        <footer className="border-t border-slate-800 bg-slate-950 text-slate-300">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
            <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                {branding.logo_path ? (
                  <span className="inline-flex rounded-xl bg-white p-2">
                    <img src={branding.logo_path} alt={tenant.name} className="h-8 w-auto max-w-36 object-contain" />
                  </span>
                ) : (
                  <span className="text-base font-extrabold text-white">{tenant.name}</span>
                )}
                <p className="mt-4 text-[12px] leading-6 text-slate-400">
                  {text(config.footer_text_ar, config.footer_text_en) || text('خدمات الشحن والتوصيل والتتبع.', 'Shipping, delivery and tracking services.')}
                </p>
                <div className="mt-4 flex items-center gap-2">
                  {config.social_links.filter((link) => link.visible).map((link) => {
                    const Icon = socialIcon(link.platform);
                    return (
                      <a key={link.id} href={link.url} target="_blank" rel="noreferrer" aria-label={link.platform} className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 text-slate-300 transition-colors hover:border-slate-500 hover:text-white">
                        <Icon className="h-3.5 w-3.5" />
                      </a>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{text('روابط سريعة', 'Quick links')}</p>
                <ul className="mt-3 space-y-2 text-[12px]">
                  <li><a href="#tracking-inline" className="hover:text-white">{text('تتبع شحنتك', 'Track shipment')}</a></li>
                  {joinSectionVisible && <li><a href="#join" className="hover:text-white">{text('انضم معنا', 'Join us')}</a></li>}
                  <li><a href="#faq" className="hover:text-white">{text('الأسئلة الشائعة', 'FAQ')}</a></li>
                  <li><Link to={`${basePath}/login`} className="hover:text-white">{text('تسجيل الدخول', 'Sign in')}</Link></li>
                </ul>
              </div>

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{text('تواصل معنا', 'Contact us')}</p>
                <ul className="mt-3 space-y-2 text-[12px]">
                  {supportPhone && (
                    <li>
                      <a href={`tel:${supportPhone}`} className="inline-flex items-center gap-2 hover:text-white">
                        <Phone className="h-3.5 w-3.5" /><span dir="ltr">{supportPhone}</span>
                      </a>
                    </li>
                  )}
                  {supportEmail && (
                    <li>
                      <a href={`mailto:${supportEmail}`} className="inline-flex items-center gap-2 hover:text-white">
                        <Mail className="h-3.5 w-3.5" /><span dir="ltr">{supportEmail}</span>
                      </a>
                    </li>
                  )}
                  {whatsappNumber && (
                    <li>
                      <a href={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 hover:text-white">
                        <MessageCircle className="h-3.5 w-3.5" />WhatsApp
                      </a>
                    </li>
                  )}
                  {companyAddress && <li className="text-slate-400">{companyAddress}</li>}
                </ul>
              </div>

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{text('قانوني', 'Legal')}</p>
                <ul className="mt-3 space-y-2 text-[12px]">
                  <li><Link to={`${basePath}/privacy`} className="hover:text-white">{text('سياسة الخصوصية', 'Privacy policy')}</Link></li>
                  <li><Link to={`${basePath}/privacy#terms`} className="hover:text-white">{text('الشروط والأحكام', 'Terms and conditions')}</Link></li>
                </ul>
              </div>
            </div>

            <div className="mt-10 flex flex-col items-center justify-between gap-2 border-t border-slate-800 pt-6 text-[11px] text-slate-500 sm:flex-row">
              <p>© {new Date().getFullYear()} {tenant.name}. {text('جميع الحقوق محفوظة.', 'All rights reserved.')}</p>
              <p>{text('شعار الشركة وبيانات التواصل الرسمية.', 'Official company logo and contact details.')}</p>
            </div>
          </div>
        </footer>
      )}

      {/* ============ Floating WhatsApp ============ */}
      {whatsappNumber ? (
        <a
          href={`https://wa.me/${whatsappNumber}`}
          target="_blank"
          rel="noreferrer"
          aria-label={text('تواصل معنا على واتساب', 'Contact us on WhatsApp')}
          className="fixed bottom-5 end-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_14px_30px_-10px_rgba(37,211,102,.75)] transition-transform hover:scale-105"
        >
          <MessageCircle className="h-6 w-6" />
        </a>
      ) : null}
    </div>
  );
}

function StoreInput({
  label,
  value,
  onChange,
  required = false,
  type = 'text',
  dir,
  className = '',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: 'text' | 'email';
  dir?: 'ltr';
  className?: string;
}) {
  return (
    <label className={`store-label ${className}`}>
      {label}
      <input
        type={type}
        required={required}
        dir={dir}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="store-field"
      />
    </label>
  );
}
