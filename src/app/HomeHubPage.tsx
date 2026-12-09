import {useState} from 'react';
import {Link} from 'react-router-dom';
import {BRAND_CONFIG} from '@/config/brand';
import rakeezLogo from '../../assets/Rakeez Logo with Turquoise Arrow.png';
import laptopMockup from '../../assets/Fast Delivery Laptop Mockup.png';
import clientPhone from '../../assets/clientphone.png';
import agentPhone from '../../assets/agentphone .png';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Facebook,
  Globe2,
  Instagram,
  Linkedin,
  MessageCircle,
  MessagesSquare,
  PackageCheck,
  Phone,
  ScanBarcode,
  Smartphone,
  Truck,
  Users,
  Wallet,
  Youtube,
} from 'lucide-react';

const navLinks = [
  {href: '#system', labelAr: 'منظومة ركيز', labelEn: 'Rakeez platform'},
  {href: '#website', labelAr: 'الموقع الإلكتروني', labelEn: 'Company website'},
  {href: '#client-app', labelAr: 'تطبيق العميل', labelEn: 'Merchant app'},
  {href: '#courier-app', labelAr: 'تطبيق المندوب', labelEn: 'Courier app'},
  {href: '#request', labelAr: 'اطلب نسختك', labelEn: 'Get started'},
];

const systemPoints = [
  {
    ar: 'تسجيل بيانات المناطق التي تغطيها الشركة وأنواع الخدمات التي تقدمها وأسعار الشحن والتحصيل.',
    en: 'Set up service areas, shipping services, and shipping and collection rates.',
  },
  {
    ar: 'تسجيل بيانات المندوبين وطريقة حساب عمولاتهم على اختلاف المناطق.',
    en: 'Manage couriers and configure commission rules across different areas.',
  },
  {
    ar: 'تسجيل بيانات العملاء وأسعار الشحن الخاصة بهم في حالة التعاقدات أو قائمة أسعار معينة في حالة التعامل الحر.',
    en: 'Manage customer profiles and contract-specific or standard shipping prices.',
  },
];

const websitePoints = [
  {ar: 'موقع احترافي لشركتك مرتبط بالمنظومة والتطبيقات.', en: 'A professional company website connected to your platform and apps.'},
  {ar: 'عرض الخدمات وأسعارها وتتبع الشحنات.', en: 'Show services and prices, and let customers track shipments.'},
  {ar: 'دخول العملاء إلى المنظومة من خلال الموقع.', en: 'Give customers access to their portal from your website.'},
];

const clientAppPoints = [
  {ar: 'إنشاء حساب جديد لدى الشركة والتسجيل مباشرة من التطبيق.', en: 'Register with the shipping company directly from the app.'},
  {ar: 'إدخال الشحنات وحساب تكلفة الشحن.', en: 'Create shipments and calculate shipping costs.'},
  {ar: 'تتبع الشحنات ومتابعة كشف الحساب.', en: 'Track shipments and review account statements.'},
];

const courierAppPoints = [
  {ar: 'متابعة المهام المسندة من الشركة.', en: 'Keep track of tasks assigned by the company.'},
  {ar: 'إجراء الحركات على الشحنات والتحصيلات.', en: 'Update shipment progress and record collections.'},
  {ar: 'متابعة كشف الحساب والعمولات المسددة.', en: 'Review account statements and paid commissions.'},
  {ar: 'التواصل مع العميل عن طريق الشات.', en: 'Communicate with customers through chat.'},
];

const socials = [
  {labelAr: 'فيسبوك', labelEn: 'Facebook', icon: Facebook, href: '#', hover: 'hover:bg-[#1877F2]'},
  {labelAr: 'واتساب', labelEn: 'WhatsApp', icon: MessageCircle, href: 'https://wa.me/201016987179', hover: 'hover:bg-[#25D366]'},
  {labelAr: 'إنستغرام', labelEn: 'Instagram', icon: Instagram, href: '#', hover: 'hover:bg-[#E4405F]'},
  {labelAr: 'لينكدإن', labelEn: 'LinkedIn', icon: Linkedin, href: '#', hover: 'hover:bg-[#0A66C2]'},
  {labelAr: 'ماسنجر', labelEn: 'Messenger', icon: MessagesSquare, href: '#', hover: 'hover:bg-[#0084FF]'},
  {labelAr: 'يوتيوب', labelEn: 'YouTube', icon: Youtube, href: '#', hover: 'hover:bg-[#FF0000]'},
];

const modules = [
  {icon: PackageCheck, titleAr: 'إدارة الشحنات', titleEn: 'Shipment management', textAr: 'من إنشاء الشحنة حتى التسليم أو الإرجاع مع تتبع كامل لكل حالة.', textEn: 'Manage every step from shipment creation to delivery or return, with complete status tracking.'},
  {icon: Truck, titleAr: 'العمليات اليومية', titleEn: 'Daily operations', textAr: 'قوائم الالتقاط والاستلام والتوصيل والمرتجعات والنقل بين الفروع.', textEn: 'Coordinate pickups, warehouse intake, deliveries, returns, and branch transfers.'},
  {icon: Wallet, titleAr: 'المالية والتسويات', titleEn: 'Finance & settlements', textAr: 'التحصيل والعهد والعمولات وتسويات العملاء والمناديب والخزائن.', textEn: 'Manage collections, custody, commissions, customer settlements, and cashboxes.'},
  {icon: ScanBarcode, titleAr: 'التتبع والباركود', titleEn: 'Tracking & barcodes', textAr: 'باركود لكل شحنة وتتبع لحظي للعميل والمندوب وإدارة الشركة.', textEn: 'Give every shipment a barcode and provide live tracking to customers, couriers, and staff.'},
  {icon: Users, titleAr: 'العملاء والمندوبون', titleEn: 'Customers & couriers', textAr: 'ملفات العملاء والأسعار الخاصة والمناديب والخطوط والعمولات.', textEn: 'Manage customer profiles, custom prices, couriers, routes, and commissions.'},
  {icon: Building2, titleAr: 'الفروع والمناطق', titleEn: 'Branches & service areas', textAr: 'تغطية جغرافية وصلاحيات مرتبطة بكل فرع ومستخدم.', textEn: 'Configure geographic coverage and permissions for each branch and user.'},
];

export function HomeHubPage() {
  const platformTarget = '/platform/login';
  const [locale, setLocale] = useState<'ar' | 'en'>(() =>
    typeof localStorage !== 'undefined' && localStorage.getItem('rakeez_home_locale') === 'ar' ? 'ar' : 'en',
  );
  const isEnglish = locale === 'en';
  const text = (arabic: string, english: string) => isEnglish ? english : arabic;

  const toggleLocale = () => {
    const nextLocale = isEnglish ? 'ar' : 'en';
    localStorage.setItem('rakeez_home_locale', nextLocale);
    setLocale(nextLocale);
  };

  return (
    <div dir={isEnglish ? 'ltr' : 'rtl'} lang={locale} className="min-h-screen bg-[#F3F6FA] text-[#202B3C]">
      <header className="sticky top-0 z-40 border-b border-[#E1E8F1] bg-white">
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-2 px-3 sm:grid sm:grid-cols-[auto_1fr_auto] sm:gap-4 sm:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label={`${BRAND_CONFIG.appName} — ${text('الرئيسية', 'Home')}`}>
            <img src={rakeezLogo} alt={BRAND_CONFIG.appName} className="h-8 w-auto max-w-28 object-contain sm:h-10 sm:max-w-44" />
          </Link>

          <nav className="hidden items-center justify-center gap-1 lg:flex" aria-label={text('التنقل الرئيسي', 'Main navigation')}>
          {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-lg px-3 py-2 text-[13.5px] font-semibold text-[#4A5A6E] hover:text-[#174A9C]"
              >
                {isEnglish ? item.labelEn : item.labelAr}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={toggleLocale}
              aria-label={text('Switch to English', 'التبديل إلى العربية')}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#D6E2F0] bg-white px-2.5 py-2 text-[11px] font-bold text-[#174A9C] hover:border-[#2876D2] sm:px-3 sm:text-[12px]"
            >
              <Globe2 className="h-4 w-4" aria-hidden="true" />
              <span className="sm:hidden">{isEnglish ? 'عربي' : 'EN'}</span>
              <span className="hidden sm:inline">{isEnglish ? 'العربية' : 'English'}</span>
            </button>
            <a
              href="#request"
              aria-label={text('اطلب نسختك الآن', 'Get started')}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-[#174A9C] px-2.5 py-2 text-[12px] font-bold text-white hover:bg-[#2876D2] sm:px-3.5 sm:text-[13px]"
            >
              {text('اطلب نسختك الآن', 'Get started')}
              <ArrowLeft className={`hidden h-4 w-4 sm:block ${isEnglish ? 'rotate-180' : ''}`} aria-hidden="true" />
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="border-b border-[#E1E8F1] bg-white">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 pb-14 pt-12 sm:px-6 lg:grid-cols-[1.05fr_.95fr] lg:items-center lg:pb-20 lg:pt-16">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full bg-[#E8F1FC] px-3 py-1.5 text-[11.5px] font-bold text-[#174A9C]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#20B9B0]" aria-hidden="true" />
                {text('منظومة ركيز لوجيستك', 'Rakeez Logistics Platform')}
              </span>

              <h1 className="mt-5 text-[2.1rem] font-bold leading-[1.25] tracking-tight text-[#202B3C] sm:text-[2.9rem]">
                {text('ركيز لوجيستك', 'Rakeez Logistics')}
              </h1>

              <p className="mt-4 max-w-2xl text-[15px] leading-8 text-[#4A5A6E] sm:text-base">
                {text(
                  'منظومة متكاملة مخصصة لإدارة شركات الشحن والتوصيل ونقل الطرود والخدمات البريدية في مصر والوطن العربي، تم تطويرها بأحدث قواعد البيانات وأحدث لغات البرمجة، إلى جانب تطبيقين للهواتف للعميل والمندوب.',
                  'A complete platform for managing shipping, delivery, parcel transport, and postal services across Egypt and the Arab region—alongside dedicated merchant and courier mobile apps.',
                )}
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <a
                  href="#request"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2876D2] px-6 py-3.5 text-sm font-bold text-white hover:bg-[#174A9C]"
                >
                  {text('اطلب نسختك الآن', 'Get started')}
                  <ArrowLeft className={`h-4 w-4 ${isEnglish ? 'rotate-180' : ''}`} aria-hidden="true" />
                </a>
                <a
                  href="#system"
                  className="inline-flex items-center justify-center rounded-xl border border-[#D6E2F0] bg-white px-6 py-3.5 text-sm font-bold text-[#174A9C] hover:border-[#2876D2]"
                >
                  {text('استكشف المنظومة', 'Explore the platform')}
                </a>
              </div>

              <div className="mt-8">
                <p className="text-[12px] font-semibold text-[#6B7C90]">
                  {text('تابعنا وتواصل معنا', 'Follow and contact us')}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {socials.map(({labelAr, labelEn, icon: Icon, href, hover}) => {
                    const label = isEnglish ? labelEn : labelAr;
                    return (
                    <a
                      key={label}
                      href={href}
                      target={href.startsWith('http') ? '_blank' : undefined}
                      rel={href.startsWith('http') ? 'noreferrer' : undefined}
                      aria-label={label}
                      title={label}
                      className={`flex h-9 w-9 items-center justify-center rounded-lg border border-[#D6E2F0] bg-white text-[#4A5A6E] transition-colors hover:text-white ${hover}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </a>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="relative">
              <div className="overflow-hidden rounded-2xl border border-[#E1E8F1] bg-[#F3F6FA]">
                <img
                  src="/images/hero-logistics.png"
                  alt={text('عمليات شحن وتوصيل منظمة داخل منظومة ركيز', 'Organized shipping and delivery operations with Rakeez')}
                  className="h-[300px] w-full object-cover sm:h-[380px] lg:h-[430px]"
                  loading="eager"
                />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-3">
                {[
                  {label: text('شحنات', 'Shipments'), value: text('شحن وتوصيل', 'Ship & deliver')},
                  {label: text('تحصيل', 'Collections'), value: text('COD وعهد', 'COD & custody')},
                  {label: text('تتبع', 'Tracking'), value: text('لحظي', 'Live updates')},
                ].map((item) => (
                  <div key={item.label} className="rounded-xl border border-[#E1E8F1] bg-white px-3 py-2.5 text-center">
                    <p className="text-[11px] font-semibold text-[#6B7C90]">{item.label}</p>
                    <p className="mt-0.5 text-[12.5px] font-bold text-[#174A9C]">{item.value}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* System */}
        <section id="system" className="scroll-mt-24 bg-[#F3F6FA] py-14 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="max-w-3xl">
              <p className="text-xs font-bold text-[#2876D2]">
                {text('منظومة ركيز لوجيستك', 'Rakeez Logistics Platform')}
              </p>
              <h2 className="mt-2 text-2xl font-bold text-[#202B3C] sm:text-3xl">
                {text('كل تفاصيل التشغيل في نظام واحد', 'Every part of your operation in one system')}
              </h2>
              <p className="mt-3 text-sm leading-8 text-[#4A5A6E]">
                {text(
                  'تستطيع من خلالها تسجيل بيانات المناطق التي تغطيها وأنواع الخدمات التي تقدمها وأسعار الشحن والتحصيل، كما تستطيع تسجيل بيانات المندوبين وطريقة حساب عمولاتهم على اختلاف المناطق، وتسجيل بيانات العملاء وأسعار الشحن الخاصة بهم في حالة التعاقدات أو قائمة أسعار معينة في حالة التعامل الحر.',
                  'Set up your service areas, shipping services, shipping and collection rates, courier commission rules, customer profiles, and contract or standard price lists—all in one place.',
                )}
              </p>
            </div>

            <ul className="mt-7 grid gap-3 sm:grid-cols-3">
              {systemPoints.map((point) => (
                <li key={point.ar} className="flex items-start gap-2 rounded-xl border border-[#E1E8F1] bg-white p-4">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#20B9B0]" aria-hidden="true" />
                  <span className="text-[12.5px] leading-6 text-[#4A5A6E]">{isEnglish ? point.en : point.ar}</span>
                </li>
              ))}
            </ul>

            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {modules.map(({icon: Icon, titleAr, titleEn, textAr, textEn}) => (
                <article key={titleAr} className="rounded-xl border border-[#E1E8F1] bg-white p-5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#E8F1FC] text-[#2876D2]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-[14.5px] font-bold text-[#202B3C]">{text(titleAr, titleEn)}</h3>
                  <p className="mt-1.5 text-[12.5px] leading-6 text-[#6B7C90]">{text(textAr, textEn)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Website */}
        <section id="website" className="scroll-mt-24 border-y border-[#E1E8F1] bg-white py-14 sm:py-20">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="text-xs font-bold text-[#2876D2]">{text('موقع إلكتروني احترافي', 'Professional website')}</p>
              <h2 className="mt-2 text-2xl font-bold text-[#202B3C] sm:text-3xl">
                {text('موقع شركتك مرتبط بالمنظومة والتطبيقات', 'Your company website, connected to your platform and apps')}
              </h2>
              <p className="mt-3 text-sm leading-8 text-[#4A5A6E]">
                {text(
                  'كما نقدم لك موقعًا إلكترونيًا احترافيًا لشركتك وربطه بالمنظومة والتطبيقات لعرض الخدمات وأسعارها وتتبع الشحنات، وعن طريق الموقع يستطيع العملاء الدخول إلى المنظومة.',
                  'Give your shipping company a professional website connected to the platform and apps, where customers can explore services, view prices, track shipments, and access their portal.',
                )}
              </p>
              <ul className="mt-6 space-y-3">
                {websitePoints.map((point) => (
                  <li key={point.ar} className="flex items-start gap-2 text-[13px] leading-6 text-[#4A5A6E]">
                    <Globe2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2876D2]" aria-hidden="true" />
                    {isEnglish ? point.en : point.ar}
                  </li>
                ))}
              </ul>
            </div>
            <div className="overflow-hidden rounded-2xl border border-[#E1E8F1] bg-[#F3F6FA]">
              <img
                src={laptopMockup}
                alt={text('نموذج الموقع الإلكتروني لشركة الشحن', 'Shipping company website mockup')}
                className="h-full min-h-[280px] w-full object-contain"
                loading="lazy"
              />
            </div>
          </div>
        </section>

        {/* Client app */}
        <section id="client-app" className="scroll-mt-24 bg-[#F3F6FA] py-14 sm:py-20">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:items-center">
            <div className="order-2 overflow-hidden rounded-2xl border border-[#E1E8F1] bg-white p-4 lg:order-1">
              <img
                src={clientPhone}
                alt={text('واجهة تطبيق العميل على الهاتف', 'Merchant mobile app interface')}
                className="mx-auto max-h-[440px] w-full object-contain"
                loading="lazy"
              />
            </div>
            <div className="order-1 lg:order-2">
              <p className="text-xs font-bold text-[#2876D2]">{text('تطبيق العميل', 'Merchant app')}</p>
              <h2 className="mt-2 text-2xl font-bold text-[#202B3C] sm:text-3xl">
                {text('تطبيق للهواتف الذكية للعميل والتاجر', 'A mobile app for customers and merchants')}
              </h2>
              <p className="mt-3 text-sm leading-8 text-[#4A5A6E]">
                {text(
                  'كما نقدم لكم تطبيقًا للهواتف الذكية يمكن تحميله والتسجيل عليه لفتح حساب جديد لدى الشركة، ويستطيع العميل إدخال شحناته وحساب تكلفة الشحن وتتبع الشحنات ومتابعة كشف حسابه بالإضافة إلى العديد من المزايا الأخرى.',
                  'Customers can register with your company, create shipments, calculate shipping costs, track deliveries, and review account statements—all from a convenient mobile app.',
                )}
              </p>
              <ul className="mt-6 space-y-3">
                {clientAppPoints.map((point) => (
                  <li key={point.ar} className="flex items-start gap-2 text-[13px] leading-6 text-[#4A5A6E]">
                    <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#20B9B0]" aria-hidden="true" />
                    {isEnglish ? point.en : point.ar}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Courier app */}
        <section id="courier-app" className="scroll-mt-24 border-y border-[#E1E8F1] bg-white py-14 sm:py-20">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="text-xs font-bold text-[#2876D2]">{text('تطبيق المندوب', 'Courier app')}</p>
              <h2 className="mt-2 text-2xl font-bold text-[#202B3C] sm:text-3xl">
                {text('كل مهام المندوب في الهاتف', 'Every courier task, on their phone')}
              </h2>
              <p className="mt-3 text-sm leading-8 text-[#4A5A6E]">
                {text(
                  'نقدم لك أيضًا تطبيقًا للمندوب يستطيع من خلاله متابعة المهام المسندة له من الشركة وإجراء الحركات على الشحنات ومتابعة كشف حسابه والتحصيلات والعمولات المسددة له والتواصل مع العميل عن طريق المحادثات.',
                  'Couriers can follow assigned tasks, update shipment progress, record collections, review statements and commissions, and communicate with customers through chat.',
                )}
              </p>
              <ul className="mt-6 space-y-3">
                {courierAppPoints.map((point) => (
                  <li key={point.ar} className="flex items-start gap-2 text-[13px] leading-6 text-[#4A5A6E]">
                    <Truck className="mt-0.5 h-4 w-4 shrink-0 text-[#2876D2]" aria-hidden="true" />
                    {isEnglish ? point.en : point.ar}
                  </li>
                ))}
              </ul>
            </div>
            <div className="overflow-hidden rounded-2xl border border-[#E1E8F1] bg-[#F3F6FA] p-4">
              <img
                src={agentPhone}
                alt={text('واجهة تطبيق المندوب على الهاتف', 'Courier mobile app interface')}
                className="mx-auto max-h-[440px] w-full object-contain"
                loading="lazy"
              />
            </div>
          </div>
        </section>

        {/* Request */}
        <section id="request" className="scroll-mt-24 bg-[#F3F6FA] py-14 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="grid gap-8 rounded-2xl border border-[#D6E2F0] bg-[#174A9C] p-6 text-white sm:p-10 lg:grid-cols-[1.2fr_.8fr] lg:items-center">
              <div>
                <p className="text-xs font-bold text-[#9FD9D5]">{text('اطلب نسختك الآن', 'Get started')}</p>
                <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                  {text('ابدأ تشغيل شركة الشحن على منظومة ركيز', 'Run your shipping company with Rakeez')}
                </h2>
                <p className="mt-3 max-w-2xl text-[13.5px] leading-7 text-[#D6E2F0]">
                  {text(
                    'تواصل معنا لتجهيز نسخة شركتك: الموقع الإلكتروني، لوحة الإدارة، تطبيق العميل، وتطبيق المندوب، مع تدريب فريق العمل على دورة التشغيل الكاملة.',
                    'Contact us to set up your company website, management portal, customer app, and courier app—with training for your team on the complete workflow.',
                  )}
                </p>
              </div>
              <div className="rounded-xl border border-white/20 bg-white/10 p-5">
                <p className="text-[13px] font-bold">{text('تواصل مباشر', 'Contact us directly')}</p>
                <a
                  href="https://wa.me/201016987179"
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-[13px] font-bold text-[#174A9C] hover:bg-[#E8F1FC]"
                >
                  <Phone className="h-4 w-4" aria-hidden="true" />
                  {text('واتساب · 01016987179', 'WhatsApp · 01016987179')}
                </a>
                <a
                  href={`mailto:${BRAND_CONFIG.supportEmail}`}
                  className="mt-2 flex items-center gap-2 rounded-lg border border-white/25 px-4 py-2.5 text-[13px] font-bold text-white hover:bg-white/10"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  {BRAND_CONFIG.supportEmail}
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E1E8F1] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5">
            <img src={rakeezLogo} alt="" className="h-8 w-auto max-w-36 object-contain" />
            <div>
              <p className="text-[13px] font-bold text-[#202B3C]">{text('ركيز لوجيستك', 'Rakeez Logistics')}</p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:items-end">
            <p className="text-[11.5px] font-semibold text-[#6B7C90]">{text('تطوير شركة ركيز Rakeez 2026', 'Developed by Rakeez · 2026')}</p>
            <Link to={platformTarget} className="text-[11px] font-semibold text-[#6B7C90] underline-offset-4 hover:text-[#174A9C] hover:underline">
              {text('دخول إدارة المنصة', 'Platform administration login')}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
