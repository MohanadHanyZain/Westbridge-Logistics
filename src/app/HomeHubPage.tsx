import {Link} from 'react-router-dom';
import {BRAND_CONFIG} from '@/config/brand';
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
  {href: '#system', label: 'منظومة ركيز'},
  {href: '#website', label: 'الموقع الإلكتروني'},
  {href: '#client-app', label: 'تطبيق العميل'},
  {href: '#courier-app', label: 'تطبيق المندوب'},
  {href: '#request', label: 'اطلب نسختك'},
];

const systemPoints = [
  'تسجيل بيانات المناطق التي تغطيها الشركة وأنواع الخدمات التي تقدمها وأسعار الشحن والتحصيل.',
  'تسجيل بيانات المندوبين وطريقة حساب عمولاتهم على اختلاف المناطق.',
  'تسجيل بيانات العملاء وأسعار الشحن الخاصة بهم في حالة التعاقدات أو قائمة أسعار معينة في حالة التعامل الحر.',
];

const websitePoints = [
  'موقع احترافي لشركتك مرتبط بالمنظومة والتطبيقات.',
  'عرض الخدمات وأسعارها وتتبع الشحنات.',
  'دخول العملاء إلى المنظومة من خلال الموقع.',
];

const clientAppPoints = [
  'إنشاء حساب جديد لدى الشركة والتسجيل مباشرة من التطبيق.',
  'إدخال الشحنات وحساب تكلفة الشحن.',
  'تتبع الشحنات ومتابعة كشف الحساب.',
];

const courierAppPoints = [
  'متابعة المهام المسندة من الشركة.',
  'إجراء الحركات على الشحنات والتحصيلات.',
  'متابعة كشف الحساب والعمولات المسددة.',
  'التواصل مع العميل عن طريق الشات.',
];

const socials = [
  {label: 'فيسبوك', icon: Facebook, href: '#', hover: 'hover:bg-[#1877F2]'},
  {label: 'واتساب', icon: MessageCircle, href: 'https://wa.me/201016987179', hover: 'hover:bg-[#25D366]'},
  {label: 'إنستغرام', icon: Instagram, href: '#', hover: 'hover:bg-[#E4405F]'},
  {label: 'لينكدإن', icon: Linkedin, href: '#', hover: 'hover:bg-[#0A66C2]'},
  {label: 'ماسنجر', icon: MessagesSquare, href: '#', hover: 'hover:bg-[#0084FF]'},
  {label: 'يوتيوب', icon: Youtube, href: '#', hover: 'hover:bg-[#FF0000]'},
];

const modules = [
  {icon: PackageCheck, title: 'إدارة الشحنات', text: 'من إنشاء الشحنة حتى التسليم أو الإرجاع مع تتبع كامل لكل حالة.'},
  {icon: Truck, title: 'العمليات اليومية', text: 'قوائم الالتقاط والاستلام والتوصيل والمرتجعات والنقل بين الفروع.'},
  {icon: Wallet, title: 'المالية والتسويات', text: 'التحصيل والعهد والعمولات وتسويات العملاء والمناديب والخزائن.'},
  {icon: ScanBarcode, title: 'التتبع والباركود', text: 'باركود لكل شحنة وتتبع لحظي للعميل والمندوب وإدارة الشركة.'},
  {icon: Users, title: 'العملاء والمندوبون', text: 'ملفات العملاء والأسعار الخاصة والمناديب والخطوط والعمولات.'},
  {icon: Building2, title: 'الفروع والمناطق', text: 'تغطية جغرافية وصلاحيات مرتبطة بكل فرع ومستخدم.'},
];

export function HomeHubPage() {
  const platformTarget = '/platform/login';

  return (
    <div className="min-h-screen bg-[#F3F6FA] text-[#202B3C]">
      <header className="sticky top-0 z-40 border-b border-[#E1E8F1] bg-white">
        <div className="mx-auto grid h-[68px] max-w-7xl grid-cols-[auto_1fr_auto] items-center gap-4 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5" aria-label={`${BRAND_CONFIG.appName} — الرئيسية`}>
            <img src="/assets/logo.png" alt="" className="h-9 w-9 object-contain" />
            <img src="/assets/logo2.png" alt={BRAND_CONFIG.appName} className="hidden h-8 w-auto object-contain sm:block" />
            <img src="/assets/logo2.png" alt={BRAND_CONFIG.appName} className="h-8 w-auto object-contain sm:hidden" />
          </Link>

          <nav className="hidden items-center justify-center gap-1 lg:flex" aria-label="التنقل الرئيسي">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-lg px-3 py-2 text-[13.5px] font-semibold text-[#4A5A6E] hover:text-[#174A9C]"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to={platformTarget}
              className="hidden rounded-lg border border-[#D6E2F0] px-3.5 py-2 text-[13px] font-bold text-[#174A9C] hover:border-[#2876D2] sm:inline-flex"
            >
              دخول المنصة
            </Link>
            <a
              href="#request"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#174A9C] px-3.5 py-2 text-[13px] font-bold text-white hover:bg-[#2876D2]"
            >
              اطلب نسختك الآن
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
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
                منظومة ركيز لوجيستك
              </span>

              <h1 className="mt-5 text-[2.1rem] font-bold leading-[1.25] tracking-tight text-[#202B3C] sm:text-[2.9rem]">
                ركيز لوجيستك
              </h1>

              <p className="mt-4 max-w-2xl text-[15px] leading-8 text-[#4A5A6E] sm:text-base">
                منظومة متكاملة مخصصة لإدارة شركات الشحن والتوصيل ونقل الطرود والخدمات البريدية في مصر
                والوطن العربي، تم تطويرها بأحدث قواعد البيانات وأحدث لغات البرمجة، إلى جانب تطبيقين
                للهواتف للعميل والمندوب.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <a
                  href="#request"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2876D2] px-6 py-3.5 text-sm font-bold text-white hover:bg-[#174A9C]"
                >
                  اطلب نسختك الآن
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </a>
                <a
                  href="#system"
                  className="inline-flex items-center justify-center rounded-xl border border-[#D6E2F0] bg-white px-6 py-3.5 text-sm font-bold text-[#174A9C] hover:border-[#2876D2]"
                >
                  استكشف المنظومة
                </a>
              </div>

              <div className="mt-8">
                <p className="text-[12px] font-semibold text-[#6B7C90]">تابعنا وتواصل معنا</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {socials.map(({label, icon: Icon, href, hover}) => (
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
                  ))}
                </div>
              </div>
            </div>

            <div className="relative">
              <div className="overflow-hidden rounded-2xl border border-[#E1E8F1] bg-[#F3F6FA]">
                <img
                  src="/images/hero-logistics.png"
                  alt="عمليات شحن وتوصيل منظمة داخل منظومة ركيز"
                  className="h-[300px] w-full object-cover sm:h-[380px] lg:h-[430px]"
                  loading="eager"
                />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-3">
                {[
                  {label: 'شحنات', value: 'شحن وتوصيل'},
                  {label: 'تحصيل', value: 'COD وعهد'},
                  {label: 'تتبع', value: 'لحظي'},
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
              <p className="text-xs font-bold text-[#2876D2]">منظومة ركيز لوجيستك</p>
              <h2 className="mt-2 text-2xl font-bold text-[#202B3C] sm:text-3xl">
                كل تفاصيل التشغيل في نظام واحد
              </h2>
              <p className="mt-3 text-sm leading-8 text-[#4A5A6E]">
                تستطيع من خلالها تسجيل بيانات المناطق التي تغطيها وأنواع الخدمات التي تقدمها وأسعار
                الشحن والتحصيل، كما تستطيع تسجيل بيانات المندوبين وطريقة حساب عمولاتهم على اختلاف
                المناطق، وتسجيل بيانات العملاء وأسعار الشحن الخاصة بهم في حالة التعاقدات أو قائمة أسعار
                معينه في حالة التعامل الحر.
              </p>
            </div>

            <ul className="mt-7 grid gap-3 sm:grid-cols-3">
              {systemPoints.map((point) => (
                <li key={point} className="flex items-start gap-2 rounded-xl border border-[#E1E8F1] bg-white p-4">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#20B9B0]" aria-hidden="true" />
                  <span className="text-[12.5px] leading-6 text-[#4A5A6E]">{point}</span>
                </li>
              ))}
            </ul>

            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {modules.map(({icon: Icon, title, text}) => (
                <article key={title} className="rounded-xl border border-[#E1E8F1] bg-white p-5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#E8F1FC] text-[#2876D2]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-[14.5px] font-bold text-[#202B3C]">{title}</h3>
                  <p className="mt-1.5 text-[12.5px] leading-6 text-[#6B7C90]">{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Website */}
        <section id="website" className="scroll-mt-24 border-y border-[#E1E8F1] bg-white py-14 sm:py-20">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="text-xs font-bold text-[#2876D2]">موقع إلكتروني احترافي</p>
              <h2 className="mt-2 text-2xl font-bold text-[#202B3C] sm:text-3xl">
                موقع شركتك مرتبط بالمنظومة والتطبيقات
              </h2>
              <p className="mt-3 text-sm leading-8 text-[#4A5A6E]">
                كما نقدم لك موقع إلكتروني احترافي لشركتك وربطه بالمنظومة والتطبيقات لعرض الخدمات
                وأسعارها وتتبع الشحنات، وعن طريق الموقع يستطيعون الدخول للمنظومة.
              </p>
              <ul className="mt-6 space-y-3">
                {websitePoints.map((point) => (
                  <li key={point} className="flex items-start gap-2 text-[13px] leading-6 text-[#4A5A6E]">
                    <Globe2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2876D2]" aria-hidden="true" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-[#E1E8F1] bg-[#F3F6FA] p-4">
              <div className="rounded-xl border border-[#E1E8F1] bg-white p-4">
                <div className="flex items-center justify-between">
                  <img src="/assets/logo2.png" alt="" className="h-7 w-auto object-contain" />
                  <span className="rounded-full bg-[#E8F1FC] px-2.5 py-1 text-[10.5px] font-bold text-[#174A9C]">
                    شركة الشحن
                  </span>
                </div>
                <div className="mt-4 h-28 rounded-lg bg-[#174A9C]" />
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {['الخدمات', 'الأسعار', 'تتبع الشحنة'].map((label) => (
                    <div key={label} className="rounded-lg border border-[#E1E8F1] px-2 py-3 text-center text-[11px] font-semibold text-[#4A5A6E]">
                      {label}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Client app */}
        <section id="client-app" className="scroll-mt-24 bg-[#F3F6FA] py-14 sm:py-20">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:items-center">
            <div className="order-2 rounded-2xl border border-[#E1E8F1] bg-white p-4 lg:order-1">
              <div className="mx-auto w-full max-w-[300px] rounded-[22px] border border-[#D6E2F0] bg-[#F3F6FA] p-3">
                <div className="rounded-[16px] bg-white p-3">
                  <p className="text-[11px] font-bold text-[#6B7C90]">تطبيق العميل</p>
                  <p className="mt-1 text-[15px] font-bold text-[#174A9C]">شحناتي</p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {['إجمالي الشحنات', 'تم التسليم', 'قيد التوصيل', 'قيد التحصيل'].map((label) => (
                      <div key={label} className="rounded-lg border border-[#E1E8F1] px-2 py-2.5">
                        <p className="text-[9.5px] text-[#6B7C90]">{label}</p>
                        <p className="mt-1 text-[13px] font-bold text-[#202B3C]">—</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 space-y-2">
                    {['إضافة شحنة جديدة', 'تتبع شحنة', 'كشف الحساب'].map((label) => (
                      <div key={label} className="flex items-center justify-between rounded-lg bg-[#F3F6FA] px-3 py-2 text-[11px] font-semibold text-[#4A5A6E]">
                        {label}
                        <ArrowLeft className="h-3.5 w-3.5 text-[#2876D2]" aria-hidden="true" />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="order-1 lg:order-2">
              <p className="text-xs font-bold text-[#2876D2]">تطبيق العميل</p>
              <h2 className="mt-2 text-2xl font-bold text-[#202B3C] sm:text-3xl">
                تطبيق للهواتف الذكية للعميل والتاجر
              </h2>
              <p className="mt-3 text-sm leading-8 text-[#4A5A6E]">
                كما نقدم لكم تطبيق للهواتف الذكية يمكن تحميله والتسجيل عليه لفتح حساب جديد لدى الشركة،
                ويستطيع العميل إدخال شحناته وحساب تكلفة الشحن وتتبع الشحنات ومتابعة كشف حسابه بالإضافة
                إلى العديد من المزايا الأخرى.
              </p>
              <ul className="mt-6 space-y-3">
                {clientAppPoints.map((point) => (
                  <li key={point} className="flex items-start gap-2 text-[13px] leading-6 text-[#4A5A6E]">
                    <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#20B9B0]" aria-hidden="true" />
                    {point}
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
              <p className="text-xs font-bold text-[#2876D2]">تطبيق المندوب</p>
              <h2 className="mt-2 text-2xl font-bold text-[#202B3C] sm:text-3xl">
                كل مهام المندوب في الهاتف
              </h2>
              <p className="mt-3 text-sm leading-8 text-[#4A5A6E]">
                نقدم لك أيضاً تطبيق للمندوب يستطيع من خلاله متابعة المهام المسندة له من الشركة وإجراء
                الحركات على الشحنات ومتابعة كشف حسابه والتحصيلات والعمولات المسددة له والتواصل مع
                العميل عن طريق الشات، ويشمل أيضاً العديد من المزايا.
              </p>
              <ul className="mt-6 space-y-3">
                {courierAppPoints.map((point) => (
                  <li key={point} className="flex items-start gap-2 text-[13px] leading-6 text-[#4A5A6E]">
                    <Truck className="mt-0.5 h-4 w-4 shrink-0 text-[#2876D2]" aria-hidden="true" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-[#E1E8F1] bg-[#F3F6FA] p-4">
              <div className="mx-auto w-full max-w-[320px] rounded-[22px] border border-[#D6E2F0] bg-white p-4">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-bold text-[#202B3C]">مهام اليوم</p>
                  <span className="rounded-full bg-[#E8F1FC] px-2 py-0.5 text-[10px] font-bold text-[#174A9C]">مندوب</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {['قيد الالتقاط', 'قيد التوصيل', 'لم يتم التوصيل', 'قيد الارتجاع'].map((label) => (
                    <div key={label} className="rounded-lg border border-[#E1E8F1] px-2 py-2.5">
                      <p className="text-[9.5px] text-[#6B7C90]">{label}</p>
                      <p className="mt-1 text-[13px] font-bold text-[#202B3C]">—</p>
                    </div>
                  ))}
                </div>
                <div className="mt-3 rounded-lg bg-[#174A9C] px-3 py-2.5 text-center text-[11px] font-bold text-white">
                  مسح باركود الشحنة
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Request */}
        <section id="request" className="scroll-mt-24 bg-[#F3F6FA] py-14 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="grid gap-8 rounded-2xl border border-[#D6E2F0] bg-[#174A9C] p-6 text-white sm:p-10 lg:grid-cols-[1.2fr_.8fr] lg:items-center">
              <div>
                <p className="text-xs font-bold text-[#9FD9D5]">اطلب نسختك الآن</p>
                <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                  ابدأ تشغيل شركة الشحن على منظومة ركيز
                </h2>
                <p className="mt-3 max-w-2xl text-[13.5px] leading-7 text-[#D6E2F0]">
                  تواصل معنا لتجهيز نسخة شركتك: الموقع الإلكتروني، لوحة الإدارة، تطبيق العميل، وتطبيق
                  المندوب، مع تدريب فريق العمل على دورة التشغيل الكاملة.
                </p>
              </div>
              <div className="rounded-xl border border-white/20 bg-white/10 p-5">
                <p className="text-[13px] font-bold">تواصل مباشر</p>
                <a
                  href="https://wa.me/201016987179"
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-[13px] font-bold text-[#174A9C] hover:bg-[#E8F1FC]"
                >
                  <Phone className="h-4 w-4" aria-hidden="true" />
                  واتساب · 01016987179
                </a>
                <a
                  href={`mailto:${BRAND_CONFIG.supportEmail}`}
                  className="mt-2 flex items-center gap-2 rounded-lg border border-white/25 px-4 py-2.5 text-[13px] font-bold text-white hover:bg-white/10"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  {BRAND_CONFIG.supportEmail}
                </a>
                <Link
                  to={platformTarget}
                  className="mt-2 flex items-center justify-center rounded-lg border border-white/25 px-4 py-2.5 text-[13px] font-bold text-white hover:bg-white/10"
                >
                  دخول المنصة
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E1E8F1] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5">
            <img src="/assets/logo.png" alt="" className="h-7 w-7 object-contain" />
            <div>
              <p className="text-[13px] font-bold text-[#202B3C]">ركيز لوجيستك</p>
              <p className="text-[11px] text-[#6B7C90]">منظومة إدارة شركات الشحن والتوصيل</p>
            </div>
          </div>
          <p className="text-[11.5px] font-semibold text-[#6B7C90]">تطوير ركيز Rakeez 2026</p>
        </div>
      </footer>
    </div>
  );
}
