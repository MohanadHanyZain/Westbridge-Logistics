import {useRef, useState, type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {submitContactRequest} from '@/features/platform/contactRequestsService';
import {DashboardPreview, ModulePreview, type ModulePreviewKind} from '@/app/landing/LandingPreviews';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Building2,
  Check,
  CheckCircle2,
  ClipboardList,
  Facebook,
  FileText,
  LayoutDashboard,
  MapPin,
  Menu,
  MessageCircle,
  Monitor,
  Package,
  Send,
  ShieldCheck,
  Smartphone,
  Truck,
  Users,
  Wallet,
  X,
  Youtube,
} from 'lucide-react';

const brandWordmark = '/assets/inforix-wordmark.png';
const introVideoId = 'c9Rf4-FT-Zs';

/* ------------------------------------------------------------------ */
/* Design tokens (single source for colors used across the page)      */
/* ------------------------------------------------------------------ */
const primary = '#174A9C';
const border = '#E4E9F1';
const surface = '#F6F8FB';
const heading = '#12233D';
const body = '#55657C';

const socials = [
  {
    label: 'فيسبوك',
    icon: Facebook,
    href: 'https://www.facebook.com/profile.php?id=61597439563160',
  },
  {
    label: 'يوتيوب',
    icon: Youtube,
    href: 'https://www.youtube.com/@InforixTechnologies',
  },
  {
    label: 'واتساب',
    icon: MessageCircle,
    href: 'https://wa.me/201016987179',
  },
];

const navLinks = [
  {href: '#product', label: 'المنتج'},
  {href: '#features', label: 'المميزات'},
  {href: '#ecosystem', label: 'المنظومة'},
  {href: '#tour', label: 'الفيديو'},
];

/* ------------------------------------------------------------------ */
/* Content                                                             */
/* ------------------------------------------------------------------ */
interface ProductTab {
  readonly key: string;
  readonly label: string;
  readonly icon: typeof Package;
  readonly preview: ModulePreviewKind;
  readonly title: string;
  readonly text: string;
  readonly points: readonly string[];
}

const productTabs: readonly ProductTab[] = [
  {
    key: 'dashboard',
    label: 'لوحة التحكم',
    icon: LayoutDashboard,
    preview: 'dashboard',
    title: 'تعرف على حالة الشركة اليوم في أول دقيقة',
    text: 'لوحة التحكم تعطيك صورة مباشرة عن الشحنات والأرصدة والمهام المعلقة، بدل أن تجمع الأرقام من أكثر من مكان.',
    points: [
      'مؤشرات الشحنات وتوزيع حالاتها لحظيًا',
      'ملخص التسويات المالية للعملاء والمناديب',
      'اختصارات للمهام المعلقة مثل الموافقات وطلبات التسوية',
    ],
  },
  {
    key: 'shipments',
    label: 'إدارة الشحنات',
    icon: Package,
    preview: 'shipments',
    title: 'من إنشاء الشحنة حتى التسليم أو الإرجاع',
    text: 'كل شحنة لها رقم وبوليصة وحالة واضحة. تابعها خطوة بخطوة، واعرف مكانها ومن المسؤول عنها.',
    points: [
      'إنشاء الشحنات وطباعة البوليصات',
      'بحث وفلترة حسب الحالة والفرع والعميل',
      'التسليم الجزئي وإعادة التوصيل والمرتجعات',
    ],
  },
  {
    key: 'branches',
    label: 'إدارة الفروع',
    icon: Building2,
    preview: 'branches',
    title: 'فروع ومخازن ومناطق تغطية منظمة',
    text: 'عرّف فروعك ومخازنك ومناطق كل فرع، لتعرف أين تتحرك الشحنات وأي فرع يخدم أي منطقة.',
    points: [
      'إدارة الفروع والمقرات والمخازن',
      'ربط الأقاليم والمناطق بكل فرع',
      'متابعة النقل والتحويل بين الفروع',
    ],
  },
  {
    key: 'finance',
    label: 'الحسابات والتحصيلات',
    icon: Wallet,
    preview: 'finance',
    title: 'أرصدة العملاء وعهد المناديب واضحة أولًا بأول',
    text: 'تحصيل النقدية والعمولات والتسويات تُسجَّل داخل النظام، فتعرف كم لك وكم عليك دون حسابات يدوية.',
    points: [
      'إجمالي رصيد العميل والمستحق للسداد',
      'عهد النقدية لدى المناديب وسندات التحصيل',
      'التسويات والعمولات والتقارير المالية',
    ],
  },
  {
    key: 'couriers',
    label: 'إدارة المناديب',
    icon: Truck,
    preview: 'couriers',
    title: 'فريق التوصيل يعمل بقائمة مهام واضحة كل يوم',
    text: 'وزّع الشحنات على المناديب، وتابع ما أنجزه كل مندوب وما حصّله من نقدية، وشاهد العمولات المستحقة.',
    points: [
      'توزيع الشحنات وتحديد خطوط السير',
      'تسجيل نتائج التوصيل والتحصيل',
      'كشوف العمولات وحركات كل مندوب',
    ],
  },
  {
    key: 'tracking',
    label: 'متابعة الشحنات',
    icon: MapPin,
    preview: 'tracking',
    title: 'العميل يعرف مكان شحنته بنفسه',
    text: 'صفحة تتبع عامة لشركتك تُحدَّث مع كل مرحلة تمر بها الشحنة، فتقل المكالمات على فريقك.',
    points: [
      'تتبع برقم الشحنة من أي متصفح',
      'سجل زمني لكل حالة والمستخدم الذي حدّثها',
      'موقع إلكتروني لشركتك مربوط بالمنظومة',
    ],
  },
  {
    key: 'reports',
    label: 'التقارير والإحصائيات',
    icon: BarChart3,
    preview: 'reports',
    title: 'أرقام جاهزة تساعدك على القرار',
    text: 'تقارير تنفيذية وتشغيلية توضح حركة الشحنات ونسب التسليم والمرتجعات وأداء الفروع والمناديب.',
    points: [
      'مؤشرات التسليم والمرتجعات والتأخير',
      'الإيرادات والربحية لكل فرع وعميل',
      'تصدير التقارير للمراجعة والاجتماعات',
    ],
  },
];

const features = [
  {
    icon: ClipboardList,
    problem: 'الطلبات تضيع بين الرسائل والدفاتر',
    title: 'بدل الشيتات والرسائل: تشغيل يومي واحد',
    text: 'كل شحنة تُسجَّل مرة واحدة، وتنتقل بين الالتقاط والاستلام والمخزن والتوصيل والتسليم بخطوات واضحة. كل فرد في الفريق يعرف مهمته.',
    wide: true,
  },
  {
    icon: Wallet,
    problem: 'عهد المناديب ومستحقات العملاء تحتاج حسابات يدوية',
    title: 'فلوسك واضحة يومًا بيوم',
    text: 'التحصيل والعمولات والتسويات محسوبة داخل النظام، فتعرف المستحق لكل عميل ومندوب قبل نهاية اليوم.',
    wide: false,
  },
  {
    icon: ShieldCheck,
    problem: 'كل موظف يرى بيانات أكثر مما يحتاج',
    title: 'صلاحيات دقيقة لكل دور',
    text: 'حدّد ما يراه كل مستخدم وما يستطيع تعديله: مدير، محاسب، موظف فرع، أو مندوب.',
    wide: false,
  },
  {
    icon: FileText,
    problem: 'التقارير تتأخر والبيانات متفرقة',
    title: 'قرارات بأرقام حقيقية',
    text: 'تقارير تنفيذية جاهزة عن الشحنات والإيرادات والمرتجعات وأداء كل فرع ومندوب.',
    wide: false,
  },
];

const ecosystem = [
  {
    icon: Monitor,
    title: 'لوحة إدارة الشركة',
    text: 'مركز التشغيل اليومي: الشحنات، الفروع، العملاء، المناديب، الخزائن، الصلاحيات، والتقارير.',
    chip: 'لفريقك داخل الشركة',
  },
  {
    icon: Smartphone,
    title: 'تطبيق العميل',
    text: 'عملاؤك يطلبون الشحنات، يحسبون التكلفة، يتتبعون شحناتهم، ويراجعون كشف الحساب.',
    chip: 'لعملاء شركتك',
  },
  {
    icon: Truck,
    title: 'تطبيق المندوب',
    text: 'قائمة المهام اليومية، تسجيل نتائج التوصيل والتحصيل، ومتابعة العمولات.',
    chip: 'لمناديب التوصيل',
  },
  {
    icon: Users,
    title: 'الموقع الإلكتروني وخدمة التتبع',
    text: 'موقع احترافي لشركتك مربوط بالمنظومة، مع صفحة تتبع سريعة للعملاء.',
    chip: 'لواجهة شركتك العامة',
  },
];

const tourPoints = [
  'واجهة عربية بالكامل مع اتجاه صحيح من اليمين لليسار',
  'صلاحيات منفصلة لكل دور داخل الشركة',
  'بيانات كل شركة معزولة عن غيرها',
  'طباعة بوليصة الشحن وتقارير جاهزة للمراجعة',
];

/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */
function Eyebrow({children}: {children: string}) {
  return (
    <p className="text-[12px] font-semibold tracking-wide" style={{color: primary}}>
      {children}
    </p>
  );
}

function LeadCta({label = 'اطلب عرضًا توضيحيًا'}: {label?: string}) {
  return (
    <a
      href="#contact"
      className="inline-flex h-12 items-center justify-center gap-2 rounded-lg px-6 text-[14px] font-semibold text-white transition-colors hover:bg-[#123B7E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#174A9C] focus-visible:ring-offset-2"
      style={{backgroundColor: primary, boxShadow: '0 10px 24px -14px rgba(23,74,156,0.65)'}}
    >
      {label}
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
    </a>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */
export function HomeHubPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState(productTabs[0].key);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [message, setMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{fullName?: string; companyName?: string; whatsapp?: string}>({});
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{type: 'success' | 'error'; text: string} | null>(null);

  const currentTab = productTabs.find((tab) => tab.key === activeTab) ?? productTabs[0];

  const resetForm = () => {
    setFullName('');
    setCompanyName('');
    setWhatsapp('');
    setMessage('');
    setFieldErrors({});
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setFeedback(null);

    const errors: {fullName?: string; companyName?: string; whatsapp?: string} = {};
    if (fullName.trim().length < 2) errors.fullName = 'اكتب الاسم الكامل (حرفان على الأقل).';
    if (companyName.trim().length < 2) errors.companyName = 'اكتب اسم شركة الشحن.';
    const digits = whatsapp.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) errors.whatsapp = 'اكتب رقم واتساب صحيحًا مع كود الدولة.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      const firstKey = Object.keys(errors)[0];
      document.getElementById(`lead-${firstKey}`)?.focus();
      return;
    }

    setSubmitting(true);
    try {
      await submitContactRequest({
        full_name: fullName,
        company_name: companyName,
        whatsapp,
        message,
      });
      setFeedback({type: 'success', text: 'وصلنا طلبك بنجاح. سنتواصل معك على واتساب في أقرب وقت.'});
      resetForm();
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'تعذر إرسال الطلب. حاول مرة أخرى.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass = (hasError: boolean) =>
    `mt-1.5 h-12 w-full rounded-lg border bg-white px-3.5 text-[14px] outline-none transition-colors placeholder:text-[#98A5B5] focus:ring-2 ${
      hasError ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-[#FEE2E2]' : 'border-[#D5DEE9] focus:border-[#174A9C] focus:ring-[#DCE8FA]'
    }`;

  return (
    <div dir="rtl" lang="ar" className="scroll-smooth bg-white" style={{color: body}}>
      {/* ============================== Header ============================== */}
      <header className="sticky top-0 z-40 border-b bg-white/95 backdrop-blur" style={{borderColor: border}}>
        <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link to="/" className="flex shrink-0 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#174A9C]" aria-label="Inforix — الرئيسية">
            <img src={brandWordmark} alt="Inforix" className="h-12 w-auto max-w-64 object-contain sm:h-16" />
          </Link>

          <nav className="hidden items-center gap-8 lg:flex" aria-label="التنقل الرئيسي">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="text-[14px] font-medium transition-colors hover:text-[#174A9C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#174A9C]"
                style={{color: '#44556D'}}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <a
              href="#contact"
              className="hidden h-10 items-center justify-center gap-1.5 rounded-lg px-5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#123B7E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#174A9C] focus-visible:ring-offset-2 sm:inline-flex"
              style={{backgroundColor: primary}}
            >
              اطلب عرضًا توضيحيًا
            </a>
            <button
              type="button"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border text-[#33445C] lg:hidden"
              style={{borderColor: border}}
              aria-label={menuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div id="mobile-menu" className="border-t bg-white px-5 py-3 lg:hidden" style={{borderColor: border}}>
            <nav className="flex flex-col" aria-label="قائمة الهاتف">
              {navLinks.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg px-2 py-3 text-[15px] font-medium text-[#33445C] hover:bg-[#F6F8FB]"
                >
                  {item.label}
                </a>
              ))}
            </nav>
            <a
              href="#contact"
              onClick={() => setMenuOpen(false)}
              className="mt-2 flex h-12 items-center justify-center gap-2 rounded-lg bg-[#174A9C] text-[14px] font-semibold text-white hover:bg-[#123B7E]"
            >
              اطلب عرضًا توضيحيًا
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        )}
      </header>

      <main>
        {/* ============================== Hero ============================== */}
        <section className="border-b" style={{borderColor: border, backgroundColor: '#FBFCFE'}} aria-labelledby="hero-title">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-12 sm:px-8 sm:pb-20 sm:pt-16 lg:grid-cols-[1.02fr_1fr] lg:gap-14 lg:pb-24 lg:pt-20">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border bg-white px-3 py-1.5 text-[12px] font-semibold text-[#33445C]" style={{borderColor: border}}>
                <span className="h-1.5 w-1.5 rounded-full" style={{backgroundColor: primary}} aria-hidden="true" />
                منظومة إدارة شركات الشحن والتوصيل
              </p>
              <h1 id="hero-title" className="mt-6 text-[2rem] font-bold leading-[1.35] tracking-tight sm:text-[2.6rem] lg:text-[2.85rem]" style={{color: heading}}>
                شحناتك وأموالك وأداء فريقك،
                <br className="hidden sm:block" /> في لوحة واحدة.
              </h1>
              <p className="mt-5 max-w-xl text-[16px] leading-8" style={{color: body}}>
                Inforix تساعدك على إدارة شركة الشحن من مكان واحد: الشحنات والفروع والمناديب والعملاء والتحصيل، مع موقع لشركتك وتطبيق للعميل وتطبيق للمندوب.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <LeadCta />
                <a
                  href="#product"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border bg-white px-6 text-[14px] font-semibold text-[#174A9C] transition-colors hover:bg-[#F3F7FD] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#174A9C] focus-visible:ring-offset-2"
                  style={{borderColor: '#D5DEE9'}}
                >
                  استكشف المنظومة
                </a>
              </div>
              <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2.5 text-[13px]" style={{color: '#5B6B82'}}>
                {['لوحة إدارة الشركة', 'تطبيق العميل والمندوب', 'موقع وتتبع لشركتك'].map((item) => (
                  <li key={item} className="flex items-center gap-1.5">
                    <Check className="h-4 w-4 shrink-0" style={{color: primary}} aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative">
              <DashboardPreview />
              <p className="mt-3 text-center text-[11.5px]" style={{color: '#8896A8'}}>
                معاينة توضيحية من لوحة تحكم Inforix
              </p>
            </div>
          </div>
        </section>

        {/* ============================== Product tour ============================== */}
        <section id="product" className="scroll-mt-20 border-b bg-white py-16 sm:py-20 lg:py-24" style={{borderColor: border}} aria-labelledby="product-title">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <Eyebrow>جولة في المنظومة</Eyebrow>
              <h2 id="product-title" className="mt-3 text-[1.65rem] font-bold leading-snug sm:text-[2.05rem]" style={{color: heading}}>
                شاشات تعمل عليها شركة الشحن كل يوم
              </h2>
              <p className="mt-4 text-[15.5px] leading-8">
                اختر قسمًا لتشاهد ما يفعله داخل المنظومة، وما الفائدة التي يعطيها لك كصاحب شركة.
              </p>
            </div>

            {/* Tabs */}
            <div className="mt-8 -mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0" role="tablist" aria-label="أقسام المنظومة">
              <div className="flex w-max gap-2 sm:w-full sm:flex-wrap">
                {productTabs.map((tab) => {
                  const Icon = tab.icon;
                  const selected = tab.key === activeTab;
                  return (
                    <button
                      key={tab.key}
                      ref={(el) => {
                        tabRefs.current[tab.key] = el;
                      }}
                      type="button"
                      role="tab"
                      id={`product-tab-${tab.key}`}
                      aria-selected={selected}
                      aria-controls={`product-panel-${tab.key}`}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => setActiveTab(tab.key)}
                      onKeyDown={(event) => {
                        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                        event.preventDefault();
                        const index = productTabs.findIndex((item) => item.key === activeTab);
                        const delta = event.key === 'ArrowLeft' ? 1 : -1;
                        const next = productTabs[(index + delta + productTabs.length) % productTabs.length];
                        setActiveTab(next.key);
                        tabRefs.current[next.key]?.focus();
                      }}
                      className={`inline-flex shrink-0 items-center gap-2 rounded-lg border px-4 py-2.5 text-[13.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#174A9C] focus-visible:ring-offset-1 ${
                        selected ? 'border-[#174A9C] bg-[#174A9C] text-white' : 'bg-white text-[#44556D] hover:border-[#B9C8DE] hover:text-[#174A9C]'
                      }`}
                      style={{borderColor: selected ? primary : border}}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              key={currentTab.key}
              id={`product-panel-${currentTab.key}`}
              role="tabpanel"
              aria-labelledby={`product-tab-${currentTab.key}`}
              className="mt-8 grid items-center gap-8 lg:grid-cols-[1fr_1.1fr] lg:gap-14"
            >
              <div>
                <h3 className="text-[1.25rem] font-bold leading-snug sm:text-[1.45rem]" style={{color: heading}}>
                  {currentTab.title}
                </h3>
                <p className="mt-3 text-[15px] leading-8">{currentTab.text}</p>
                <ul className="mt-6 space-y-3">
                  {currentTab.points.map((point) => (
                    <li key={point} className="flex items-start gap-2.5 text-[14px] leading-7" style={{color: '#33445C'}}>
                      <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EAF2FF]">
                        <Check className="h-3 w-3" style={{color: primary}} aria-hidden="true" />
                      </span>
                      {point}
                    </li>
                  ))}
                </ul>
                <a href="#contact" className="mt-7 inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#174A9C] hover:underline">
                  شاهد هذا القسم على بيانات شركتك
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
              <div className="rounded-2xl border p-4 sm:p-6 lg:p-7" style={{borderColor: border, backgroundColor: surface}}>
                <ModulePreview kind={currentTab.preview} />
              </div>
            </div>
          </div>
        </section>

        {/* ============================== Features ============================== */}
        <section id="features" className="scroll-mt-20 border-b py-16 sm:py-20 lg:py-24" style={{borderColor: border, backgroundColor: surface}} aria-labelledby="features-title">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <Eyebrow>لماذا Inforix</Eyebrow>
              <h2 id="features-title" className="mt-3 text-[1.65rem] font-bold leading-snug sm:text-[2.05rem]" style={{color: heading}}>
                أربع مشاكل يومية، وحل واحد متكامل
              </h2>
              <p className="mt-4 text-[15.5px] leading-8">
                بنينا المنظومة حول ما يعطّل شركات الشحن فعلًا: تشغيل متفرق، حسابات يدوية، ضغط على خدمة العملاء، وقرارات بلا أرقام.
              </p>
            </div>

            <div className="mt-10 grid gap-4 lg:grid-cols-3">
              {features.map((feature) => {
                const Icon = feature.icon;
                return (
                  <article
                    key={feature.title}
                    className={`rounded-2xl border bg-white p-6 sm:p-7 ${feature.wide ? 'lg:col-span-3 lg:grid lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-10' : ''}`}
                    style={{borderColor: border}}
                  >
                    <div>
                      <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#EAF2FF]" style={{color: primary}}>
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <p className="mt-5 text-[12px] font-semibold" style={{color: '#7A8899'}}>
                        المشكلة: {feature.problem}
                      </p>
                      <h3 className="mt-1.5 text-[1.1rem] font-bold leading-snug sm:text-[1.2rem]" style={{color: heading}}>
                        {feature.title}
                      </h3>
                      <p className="mt-2.5 max-w-xl text-[14.5px] leading-8">{feature.text}</p>
                    </div>

                    {feature.wide ? (
                      <div className="mt-6 rounded-xl border bg-[#FBFCFE] p-4 sm:p-5 lg:mt-0" style={{borderColor: border}}>
                        <p className="text-[11px] font-semibold" style={{color: '#7A8899'}}>
                          مسار الشحنة داخل المنظومة
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          {['التقاط', 'استلام', 'مخزن', 'توصيل', 'تسليم', 'مرتجع'].map((step, index) => (
                            <span key={step} className="flex items-center gap-2">
                              <span
                                className={`rounded-lg px-3 py-2 text-[12.5px] font-semibold ${
                                  index === 4 ? 'bg-[#123B7E] text-white' : 'border bg-white text-[#33445C]'
                                }`}
                                style={index === 4 ? undefined : {borderColor: border}}
                              >
                                {step}
                              </span>
                              {index < 5 ? <ArrowLeft className="hidden h-3.5 w-3.5 text-[#A9B6C7] sm:block" aria-hidden="true" /> : null}
                            </span>
                          ))}
                        </div>
                        <p className="mt-4 text-[12px] leading-6" style={{color: '#7A8899'}}>
                          كل خطوة تُسجَّل باسم المستخدم ووقتها، فتكون الشحنة واضحة من أولها لآخرها.
                        </p>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* ============================== Ecosystem ============================== */}
        <section id="ecosystem" className="scroll-mt-20 border-b bg-white py-16 sm:py-20 lg:py-24" style={{borderColor: border}} aria-labelledby="ecosystem-title">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <Eyebrow>مكونات المنظومة</Eyebrow>
              <h2 id="ecosystem-title" className="mt-3 text-[1.65rem] font-bold leading-snug sm:text-[2.05rem]" style={{color: heading}}>
                أربعة أجزاء تعمل على بيانات واحدة
              </h2>
              <p className="mt-4 text-[15.5px] leading-8">
                أي تحديث يحدث في جزء يظهر فورًا في باقي الأجزاء، فلا تحتاج إلى إدخال البيانات أكثر من مرة.
              </p>
            </div>

            <div className="mt-12">
              <div className="mx-auto flex max-w-md flex-col items-center">
                <div className="flex w-full items-center gap-3 rounded-xl border bg-[#F6F8FB] px-5 py-4" style={{borderColor: border}}>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#174A9C] text-white">
                    <Monitor className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-[14.5px] font-bold" style={{color: heading}}>لوحة إدارة الشركة</p>
                    <p className="text-[12.5px]">مركز التشغيل الذي يدير منه فريقك كل العمليات</p>
                  </div>
                </div>
                <span className="h-8 w-px bg-[#D5DEE9]" aria-hidden="true" />
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {ecosystem.slice(1).map((item) => {
                  const Icon = item.icon;
                  return (
                    <article key={item.title} className="rounded-2xl border bg-white p-5" style={{borderColor: border}}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EAF2FF]" style={{color: primary}}>
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="rounded-full border px-2.5 py-1 text-[10.5px] font-medium" style={{borderColor: border, color: '#7A8899'}}>
                          {item.chip}
                        </span>
                      </div>
                      <h3 className="mt-4 text-[15px] font-bold" style={{color: heading}}>{item.title}</h3>
                      <p className="mt-2 text-[13.5px] leading-7">{item.text}</p>
                    </article>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* ============================== Trust + video ============================== */}
        <section id="tour" className="scroll-mt-20 border-b py-16 sm:py-20 lg:py-24" style={{borderColor: border, backgroundColor: surface}} aria-labelledby="tour-title">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:gap-14">
            <div className="overflow-hidden rounded-2xl border bg-white p-2.5" style={{borderColor: border}}>
              <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-[#0B1220]">
                <iframe
                  src={`https://www.youtube.com/embed/${introVideoId}?rel=0&modestbranding=1`}
                  title="فيديو تعريفي بمنظومة Inforix لإدارة شركات الشحن"
                  className="absolute inset-0 h-full w-full"
                  loading="lazy"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            </div>

            <div>
              <Eyebrow>شاهد المنظومة</Eyebrow>
              <h2 id="tour-title" className="mt-3 text-[1.65rem] font-bold leading-snug sm:text-[2.05rem]" style={{color: heading}}>
                شاهد كيف تعمل المنظومة قبل أن تقرر
              </h2>
              <p className="mt-4 text-[15.5px] leading-8">
                فيديو قصير يشرح الأجزاء الرئيسية للمنظومة وطريقة ترابطها. وبعد العرض التوضيحي نجهّز نسخة شركتك وندرّب فريقك على التشغيل اليومي.
              </p>
              <ul className="mt-6 space-y-3">
                {tourPoints.map((point) => (
                  <li key={point} className="flex items-start gap-2.5 text-[14px] leading-7" style={{color: '#33445C'}}>
                    <Check className="mt-1 h-4 w-4 shrink-0" style={{color: primary}} aria-hidden="true" />
                    {point}
                  </li>
                ))}
              </ul>

              <div className="mt-8 grid gap-3 sm:grid-cols-3">
                {[
                  {step: '١', title: 'عرض توضيحي', text: 'جلسة مباشرة على احتياج شركتك'},
                  {step: '٢', title: 'تجهيز النسخة', text: 'إعداد شركتك وفروعك وصلاحيات فريقك'},
                  {step: '٣', title: 'تشغيل وتدريب', text: 'تدريب الفريق على العمل اليومي'},
                ].map((item) => (
                  <div key={item.step} className="rounded-xl border bg-white p-4" style={{borderColor: border}}>
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#EAF2FF] text-[12px] font-bold" style={{color: primary}}>
                      {item.step}
                    </span>
                    <p className="mt-3 text-[13.5px] font-bold" style={{color: heading}}>{item.title}</p>
                    <p className="mt-1 text-[12.5px] leading-6">{item.text}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ============================== Lead form ============================== */}
        <section id="contact" className="scroll-mt-20 py-16 text-white sm:py-20 lg:py-24" style={{backgroundColor: '#0C1B31'}} aria-labelledby="contact-title">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 sm:px-8 lg:grid-cols-[1fr_1.05fr] lg:items-start lg:gap-16">
            <div className="lg:pt-2">
              <p className="text-[12px] font-semibold tracking-wide text-[#9FB6D4]">الخطوة التالية</p>
              <h2 id="contact-title" className="mt-3 text-[1.65rem] font-bold leading-snug sm:text-[2.05rem]">
                اطلب عرضًا توضيحيًا لشركتك
              </h2>
              <p className="mt-4 max-w-md text-[15.5px] leading-8 text-[#C7D3E3]">
                اترك بياناتك، وسنتواصل معك على واتساب لتحديد موعد عرض مباشر يوضح كيف تخدم المنظومة طريقة عمل شركتك.
              </p>
              <ul className="mt-8 space-y-3.5">
                {[
                  'عرض مباشر لأقسام المنظومة على احتياج شركتك',
                  'إجابات واضحة عن التشغيل والصلاحيات والبيانات',
                  'خطوات تجهيز نسخة شركتك وتدريب فريقك',
                ].map((point) => (
                  <li key={point} className="flex items-start gap-2.5 text-[14px] leading-7 text-[#DCE5F0]">
                    <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[#7FB2FF]" aria-hidden="true" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl bg-white p-6 text-[#12233D] shadow-[0_24px_60px_-24px_rgba(0,0,0,0.45)] sm:p-8">
              {feedback?.type === 'success' ? (
                <div role="status" className="flex flex-col items-center py-8 text-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#E8F6EE] text-[#157A43]">
                    <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
                  </span>
                  <h3 className="mt-5 text-[1.15rem] font-bold">وصلنا طلبك بنجاح</h3>
                  <p className="mt-2 max-w-sm text-[14px] leading-7 text-[#55657C]">{feedback.text}</p>
                  <button
                    type="button"
                    onClick={() => setFeedback(null)}
                    className="mt-6 inline-flex h-11 items-center justify-center rounded-lg border border-[#D5DEE9] bg-white px-5 text-[13.5px] font-semibold text-[#174A9C] hover:bg-[#F3F7FD]"
                  >
                    إرسال طلب آخر
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate aria-label="نموذج طلب عرض توضيحي">
                  <h3 className="text-[1.05rem] font-bold">بياناتك للتواصل</h3>
                  <p className="mt-1 text-[13px] text-[#6B7B90]">الحقول المعلّمة بـ * مطلوبة.</p>

                  <div className="mt-6 grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="lead-fullName" className="block text-[13px] font-semibold text-[#33445C]">
                        الاسم الكامل <span className="text-[#C02626]" aria-hidden="true">*</span>
                      </label>
                      <input
                        id="lead-fullName"
                        type="text"
                        autoComplete="name"
                        value={fullName}
                        onChange={(event) => {
                          setFullName(event.target.value);
                          if (fieldErrors.fullName) setFieldErrors((prev) => ({...prev, fullName: undefined}));
                        }}
                        placeholder="مثال: أحمد محمد"
                        aria-invalid={Boolean(fieldErrors.fullName)}
                        aria-describedby={fieldErrors.fullName ? 'lead-fullName-error' : undefined}
                        className={inputClass(Boolean(fieldErrors.fullName))}
                        style={{color: heading}}
                      />
                      {fieldErrors.fullName ? (
                        <p id="lead-fullName-error" className="mt-1.5 flex items-center gap-1 text-[12px] font-medium text-[#C02626]">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {fieldErrors.fullName}
                        </p>
                      ) : null}
                    </div>

                    <div>
                      <label htmlFor="lead-companyName" className="block text-[13px] font-semibold text-[#33445C]">
                        اسم الشركة <span className="text-[#C02626]" aria-hidden="true">*</span>
                      </label>
                      <input
                        id="lead-companyName"
                        type="text"
                        autoComplete="organization"
                        value={companyName}
                        onChange={(event) => {
                          setCompanyName(event.target.value);
                          if (fieldErrors.companyName) setFieldErrors((prev) => ({...prev, companyName: undefined}));
                        }}
                        placeholder="اسم شركة الشحن"
                        aria-invalid={Boolean(fieldErrors.companyName)}
                        aria-describedby={fieldErrors.companyName ? 'lead-companyName-error' : undefined}
                        className={inputClass(Boolean(fieldErrors.companyName))}
                        style={{color: heading}}
                      />
                      {fieldErrors.companyName ? (
                        <p id="lead-companyName-error" className="mt-1.5 flex items-center gap-1 text-[12px] font-medium text-[#C02626]">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {fieldErrors.companyName}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-4">
                    <label htmlFor="lead-whatsapp" className="block text-[13px] font-semibold text-[#33445C]">
                      رقم واتساب <span className="text-[#C02626]" aria-hidden="true">*</span>
                    </label>
                    <input
                      id="lead-whatsapp"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      dir="ltr"
                      value={whatsapp}
                      onChange={(event) => {
                        setWhatsapp(event.target.value);
                        if (fieldErrors.whatsapp) setFieldErrors((prev) => ({...prev, whatsapp: undefined}));
                      }}
                      placeholder="01xxxxxxxxx"
                      aria-invalid={Boolean(fieldErrors.whatsapp)}
                      aria-describedby={fieldErrors.whatsapp ? 'lead-whatsapp-error' : 'lead-whatsapp-hint'}
                      className={`${inputClass(Boolean(fieldErrors.whatsapp))} text-right`}
                      style={{color: heading}}
                    />
                    {fieldErrors.whatsapp ? (
                      <p id="lead-whatsapp-error" className="mt-1.5 flex items-center gap-1 text-[12px] font-medium text-[#C02626]">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {fieldErrors.whatsapp}
                      </p>
                    ) : (
                      <p id="lead-whatsapp-hint" className="mt-1.5 text-[12px] text-[#8896A8]">
                        نتواصل معك على هذا الرقم عبر واتساب.
                      </p>
                    )}
                  </div>

                  <div className="mt-4">
                    <label htmlFor="lead-message" className="block text-[13px] font-semibold text-[#33445C]">
                      رسالة <span className="font-normal text-[#8896A8]">(اختياري)</span>
                    </label>
                    <textarea
                      id="lead-message"
                      rows={4}
                      value={message}
                      onChange={(event) => setMessage(event.target.value)}
                      placeholder="أخبرنا باختصار عن شركتك: عدد الفروع، حجم الشحنات اليومية، أو أي نقطة تهمك."
                      className="mt-1.5 w-full resize-y rounded-lg border border-[#D5DEE9] bg-white px-3.5 py-3 text-[14px] leading-7 outline-none transition-colors placeholder:text-[#98A5B5] focus:border-[#174A9C] focus:ring-2 focus:ring-[#DCE8FA]"
                      style={{color: heading}}
                    />
                  </div>

                  {feedback?.type === 'error' ? (
                    <p role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3 text-[13px] font-medium text-[#B91C1C]">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      {feedback.text}
                    </p>
                  ) : null}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg px-6 text-[14.5px] font-semibold text-white transition-colors hover:bg-[#123B7E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#174A9C] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                    style={{backgroundColor: primary}}
                  >
                    {submitting ? 'جارٍ إرسال الطلب...' : 'أرسل طلب عرض توضيحي'}
                    {submitting ? null : <Send className="h-4 w-4" aria-hidden="true" />}
                  </button>
                  <p className="mt-3 text-center text-[12px] text-[#8896A8]">
                    نستخدم بياناتك للتواصل بشأن طلبك فقط.
                  </p>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* ============================== Footer ============================== */}
      <footer className="border-t bg-white" style={{borderColor: border}}>
        <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-14">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.3fr_0.8fr_0.9fr_1fr]">
            <div>
              <Link to="/" className="inline-flex items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#174A9C]" aria-label="Inforix — الرئيسية">
                <img src={brandWordmark} alt="Inforix" className="h-14 w-auto max-w-64 object-contain sm:h-16" />
              </Link>
              <p className="mt-4 max-w-xs text-[13.5px] leading-7">
                منظومة متكاملة لإدارة شركات الشحن والتوصيل: لوحة إدارة الشركة، تطبيق العميل، تطبيق المندوب، والموقع وخدمة التتبع.
              </p>
            </div>

            <div>
              <h3 className="text-[13px] font-bold" style={{color: heading}}>الأقسام</h3>
              <ul className="mt-4 space-y-2.5 text-[13.5px]">
                {[
                  {href: '#product', label: 'جولة في المنظومة'},
                  {href: '#features', label: 'المميزات'},
                  {href: '#ecosystem', label: 'مكونات المنظومة'},
                  {href: '#tour', label: 'الفيديو التعريفي'},
                  {href: '#contact', label: 'طلب عرض توضيحي'},
                ].map((item) => (
                  <li key={item.href}>
                    <a href={item.href} className="transition-colors hover:text-[#174A9C]">{item.label}</a>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-[13px] font-bold" style={{color: heading}}>تواصل معنا</h3>
              <ul className="mt-4 space-y-2.5 text-[13.5px]">
                {socials.map(({label, href}) => (
                  <li key={label}>
                    <a href={href} target="_blank" rel="noreferrer" className="transition-colors hover:text-[#174A9C]">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-[13px] font-bold" style={{color: heading}}>ابدأ الآن</h3>
              <p className="mt-4 text-[13.5px] leading-7">احصل على عرض توضيحي يشرح كيف تخدم المنظومة شركة الشحن الخاصة بك.</p>
              <a
                href="#contact"
                className="mt-4 inline-flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#123B7E]"
                style={{backgroundColor: primary}}
              >
                اطلب عرضًا توضيحيًا
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-4 border-t pt-6 sm:flex-row sm:items-center sm:justify-between" style={{borderColor: border}}>
            <p className="text-[12.5px]" style={{color: '#7A8899'}}>© {new Date().getFullYear()} Inforix. جميع الحقوق محفوظة.</p>
            <div className="flex items-center gap-2.5">
              {socials.map(({label, icon: Icon, href}) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={label}
                  title={label}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border transition-colors hover:border-[#174A9C] hover:text-[#174A9C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#174A9C]"
                  style={{borderColor: border, color: '#5B6B82'}}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </a>
              ))}
              <span className="mx-1 h-4 w-px" style={{backgroundColor: border}} aria-hidden="true" />
              <Link to="/platform/login" className="text-[12.5px] font-medium text-[#5B6B82] transition-colors hover:text-[#174A9C]">
                دخول إدارة المنصة
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
