import {useState, type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {submitContactRequest} from '@/features/platform/contactRequestsService';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Facebook,
  Globe2,
  MessageCircle,
  PackageCheck,
  ScanBarcode,
  Smartphone,
  Truck,
  Users,
  Wallet,
  Youtube,
} from 'lucide-react';

const brandIcon = '/assets/inforix-icon.png';
const brandWordmark = '/assets/inforix-wordmark.png';
const introVideoId = 'c9Rf4-FT-Zs';

const socials = [
  {
    label: 'فيسبوك',
    icon: Facebook,
    href: 'https://www.facebook.com/profile.php?id=61597439563160',
    tone: 'hover:bg-[#1877F2]',
  },
  {
    label: 'يوتيوب',
    icon: Youtube,
    href: 'https://www.youtube.com/@InforixTechnologies',
    tone: 'hover:bg-[#FF0000]',
  },
  {
    label: 'واتساب',
    icon: MessageCircle,
    href: 'https://wa.me/201016987179',
    tone: 'hover:bg-[#25D366]',
  },
];

const navLinks = [
  {href: '#about', label: 'عن النظام'},
  {href: '#features', label: 'المميزات'},
  {href: '#elements', label: 'مكونات النظام'},
  {href: '#contact', label: 'تواصل معنا'},
];

const mainFeatures = [
  {
    icon: PackageCheck,
    title: 'إدارة الشحنات من البداية للنهاية',
    text: 'إنشاء الشحنات وطباعة البوليصات ومتابعة كل شحنة خطوة بخطوة حتى التسليم أو الإرجاع.',
  },
  {
    icon: Truck,
    title: 'تشغيل يومي منظم',
    text: 'قوائم الالتقاط والاستلام بالمخزن والتوصيل وإعادة التوصيل والمرتجعات والنقل بين الفروع في مكان واحد.',
  },
  {
    icon: Wallet,
    title: 'فلوسك محسوبة وواضحة',
    text: 'تحصيل النقدية من المناديب، عهد المناديب وعمولاتهم، مستحقات العملاء، الخزائن، والتقارير المالية.',
  },
  {
    icon: ScanBarcode,
    title: 'تتبع وباركود لكل شحنة',
    text: 'باركود خاص بكل شحنة، ورابط تتبع للعميل يعرف منه مكان شحنته في أي وقت.',
  },
  {
    icon: Users,
    title: 'عملاؤك ومناديبك في مكان واحد',
    text: 'ملفات العملاء وأسعار كل عميل، وبيانات المناديب والخطوط والعمولات وسجل كل حركة.',
  },
  {
    icon: Building2,
    title: 'فروع ومناطق تغطية',
    text: 'حدد المحافظات والمناطق التي تعمل بها، وصلاحيات كل فرع ومستخدم بدقة.',
  },
];

const systemElements = [
  {
    icon: Globe2,
    title: 'لوحة إدارة الشركة',
    text: 'مركز التشغيل اليومي لشركتك. منها تدير كل شيء بصلاحيات محددة لكل موظف.',
    features: [
      'لوحة واحدة لكل الفروع والمستخدمين والصلاحيات',
      'متابعة الشحنات والعمليات اليومية لحظة بلحظة',
      'التقارير التنفيذية لأرباح الشركة وحجم العمل',
      'تنبيهات وإشعارات داخلية لفريق العمل',
    ],
  },
  {
    icon: Smartphone,
    title: 'تطبيق العميل',
    text: 'تطبيق على الموبايل لعملائك وتجارك، يربطهم بشركتك مباشرة.',
    features: [
      'تسجيل حساب جديد لطلب التعامل مع الشركة',
      'إدخال الشحنات وحساب تكلفة الشحن فورًا',
      'تتبع الشحنات ومتابعة كشف الحساب',
      'طلب الالتقاط والتواصل مع الدعم',
    ],
  },
  {
    icon: Truck,
    title: 'تطبيق المندوب',
    text: 'تطبيق لكل مندوب توصيل، يحدد له مهامه ويحسب عمولته.',
    features: [
      'قائمة المهام اليومية لكل مندوب',
      'تسجيل نتائج التوصيل والتحصيل من الموبايل',
      'كشف حساب وعمولات واضحة لكل مندوب',
      'تواصل مباشر مع العملاء',
    ],
  },
  {
    icon: Globe2,
    title: 'الموقع الإلكتروني لشركتك',
    text: 'موقع احترافي خاص بشركة الشحن، مربوط بالمنظومة ويتحدث معها تلقائيًا.',
    features: [
      'عرض الخدمات والأسعار وطرق التواصل',
      'تتبع الشحنات من الموقع',
      'دخول مباشر للعملاء إلى حساباتهم',
      'بيانات الشركة وفروعها ومواعيد العمل',
    ],
  },
  {
    icon: ScanBarcode,
    title: 'خدمة تتبع الشحنات',
    text: 'صفحة تتبع سريعة للعميل لا تحتاج تسجيل دخول.',
    features: [
      'رابط تتبع خاص بكل شحنة',
      'حالة الشحنة وتاريخ كل مرحلة',
      'بيانات المستلم والتحصيل',
      'يعمل على الموبايل بسهولة',
    ],
  },
  {
    icon: Wallet,
    title: 'وحدة الحسابات والخزائن',
    text: 'إدارة أموال الشركة وعهد المناديب ومستحقات العملاء بدقة.',
    features: [
      'الخزائن والحركات المالية اليومية',
      'تحصيل الشحنات وعهد المناديب',
      'سداد مستحقات العملاء وعمولات المناديب',
      'كشوف حساب ومراجعة يومية',
    ],
  },
];

export function HomeHubPage() {
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{type: 'success' | 'error'; text: string} | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setFeedback(null);
    if (fullName.trim().length < 2 || companyName.trim().length < 2) {
      setFeedback({type: 'error', text: 'يرجى كتابة الاسم واسم الشركة.'});
      return;
    }
    const digits = whatsapp.replace(/\D/g, '');
    if (digits.length < 8) {
      setFeedback({type: 'error', text: 'يرجى كتابة رقم واتساب صحيح.'});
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
      setFullName('');
      setCompanyName('');
      setWhatsapp('');
      setMessage('');
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'تعذر إرسال الطلب. حاول مرة أخرى.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div dir="rtl" lang="ar" className="min-h-screen bg-[#F3F6FA] text-[#202B3C]">
      <header className="sticky top-0 z-40 border-b border-[#E1E8F1] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label="إنفوريكس — الرئيسية">
            <img src={brandWordmark} alt="Inforix Technologies" className="h-9 w-auto max-w-44 object-contain" />
          </Link>
          <nav className="hidden items-center gap-1 lg:flex" aria-label="التنقل الرئيسي">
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
          <a
            href="#contact"
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#174A9C] px-3.5 py-2 text-[12.5px] font-bold text-white hover:bg-[#2876D2]"
          >
            اطلب عرضًا
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </header>

      <main>
        {/* Hero + intro video */}
        <section className="border-b border-[#E1E8F1] bg-white">
          <div className="mx-auto max-w-7xl px-4 pb-14 pt-10 sm:px-6 lg:pb-20">
            <div className="mx-auto max-w-3xl text-center">
              <span className="inline-flex items-center gap-2 rounded-full bg-[#E8F1FC] px-3 py-1.5 text-[11.5px] font-bold text-[#174A9C]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#20B9B0]" aria-hidden="true" />
                منظومة إدارة شركات الشحن
              </span>
              <h1 className="mt-4 text-[2.1rem] font-bold leading-[1.3] tracking-tight text-[#202B3C] sm:text-[2.8rem]">
                كل شركة الشحن التي تديرها... في منظومة واحدة اسمها إنفوريكس
              </h1>
              <p className="mx-auto mt-4 max-w-2xl text-[15px] leading-8 text-[#4A5A6E] sm:text-base">
                من أول الشحنة إلى آخر جنيه: الشحنات، المناديب، العملاء، الفروع، التحصيل، والعمولات.
                منظومة تشغيل متكاملة مع موقع لشركتك وتطبيق للعميل وتطبيق للمندوب.
              </p>
              <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <a
                  href="#contact"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2876D2] px-6 py-3.5 text-sm font-bold text-white hover:bg-[#174A9C] sm:w-auto"
                >
                  اطلب عرضًا لشركتك
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </a>
                <a
                  href="#features"
                  className="inline-flex w-full items-center justify-center rounded-xl border border-[#D6E2F0] bg-white px-6 py-3.5 text-sm font-bold text-[#174A9C] hover:border-[#2876D2] sm:w-auto"
                >
                  تعرف على المميزات
                </a>
              </div>
            </div>

            <div className="mx-auto mt-10 max-w-4xl">
              <div className="overflow-hidden rounded-2xl border border-[#E1E8F1] bg-[#0B1220] shadow-[0_24px_60px_-40px_rgba(15,23,42,.55)]">
                <div className="relative aspect-video w-full">
                  <iframe
                    src={`https://www.youtube.com/embed/${introVideoId}?rel=0&modestbranding=1`}
                    title="مقدمة منظومة إنفوريكس لإدارة شركات الشحن"
                    className="absolute inset-0 h-full w-full"
                    loading="lazy"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* About */}
        <section id="about" className="scroll-mt-24 bg-[#F3F6FA] py-14 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="grid gap-10 lg:grid-cols-[1fr_1fr] lg:items-center">
              <div>
                <p className="text-xs font-bold text-[#2876D2]">عن النظام</p>
                <h2 className="mt-2 text-2xl font-bold text-[#202B3C] sm:text-3xl">
                  إنفوريكس تجعل شركة الشحن تعمل بفريق أقل وتنظيم أكبر
                </h2>
                <p className="mt-4 text-[14.5px] leading-8 text-[#4A5A6E]">
                  إنفوريكس منظومة متكاملة لإدارة شركات الشحن والتوصيل ونقل الطرود والخدمات البريدية.
                  صممناها لصاحب شركة الشحن: كل ما تحتاجه لمعرفة شحناتك وأموالك وفريقك في شاشة واحدة.
                  من الاستلام من العميل، إلى التسليم، إلى تحصيل النقدية ودفع المستحقات والعمولات.
                </p>
                <p className="mt-3 text-[14.5px] leading-8 text-[#4A5A6E]">
                  تستطيع تسجيل المناطق التي تغطيها الشركة وأنواع الخدمات وأسعار الشحن والتحصيل،
                  وبيانات المناديب وطريقة حساب عمولاتهم، وبيانات العملاء وأسعار كل عميل.
                  وكل ذلك مرتبط بموقع شركتك الإلكتروني وتطبيق العميل وتطبيق المندوب.
                </p>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2">
                {[
                  'تعمل بفريق أبسط: كل البيانات في مكان واحد بدل الشيتات والأوراق',
                  'تعرف أرباح كل شحنة وكل مندوب بدون حسابات يدوية',
                  'عميلك يتابع شحنته بنفسه فيقل الاتصال التليفوني على فريقك',
                  'تقارير جاهزة تساعدك على القرار في نفس اللحظة',
                ].map((point) => (
                  <li
                    key={point}
                    className="flex items-start gap-2 rounded-xl border border-[#E1E8F1] bg-white p-4"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#20B9B0]" aria-hidden="true" />
                    <span className="text-[12.5px] leading-6 text-[#4A5A6E]">{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Main features */}
        <section id="features" className="scroll-mt-24 border-y border-[#E1E8F1] bg-white py-14 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-bold text-[#2876D2]">المميزات الرئيسية</p>
              <h2 className="mt-2 text-2xl font-bold text-[#202B3C] sm:text-3xl">
                كل ما يهمك في إدارة شركة الشحن
              </h2>
              <p className="mt-3 text-sm leading-8 text-[#4A5A6E]">
                مميزات عملية يومية توفّر وقت فريقك وتمنع الأخطاء وتضع أرقامك أمامك بوضوح.
              </p>
            </div>
            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {mainFeatures.map(({icon: Icon, title, text}) => (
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

        {/* System elements */}
        <section id="elements" className="scroll-mt-24 bg-[#F3F6FA] py-14 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-bold text-[#2876D2]">مكونات النظام</p>
              <h2 className="mt-2 text-2xl font-bold text-[#202B3C] sm:text-3xl">
                منظومة متكاملة من عدة أجزاء تعمل معًا
              </h2>
              <p className="mt-3 text-sm leading-8 text-[#4A5A6E]">
                كل جزء له مهمة واضحة، والبيانات تنتقل بينها تلقائيًا.
              </p>
            </div>
            <div className="mt-8 grid gap-4 lg:grid-cols-2">
              {systemElements.map(({icon: Icon, title, text, features}) => (
                <article key={title} className="rounded-xl border border-[#E1E8F1] bg-white p-5 sm:p-6">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#E8F1FC] text-[#2876D2]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="text-[15px] font-bold text-[#202B3C]">{title}</h3>
                      <p className="mt-1 text-[12.5px] leading-6 text-[#6B7C90]">{text}</p>
                    </div>
                  </div>
                  <ul className="mt-4 space-y-2 border-t border-[#EEF2F7] pt-4">
                    {features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2 text-[12.5px] leading-6 text-[#4A5A6E]">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#20B9B0]" aria-hidden="true" />
                        {feature}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Get in touch */}
        <section
          id="contact"
          className="relative scroll-mt-24 overflow-hidden border-t border-[#E1E8F1] bg-[#174A9C] py-14 text-white sm:py-20"
          style={{
            backgroundImage:
              'radial-gradient(60% 80% at 85% 10%, rgba(32,185,176,.35) 0%, transparent 60%), radial-gradient(55% 70% at 10% 90%, rgba(40,118,210,.55) 0%, transparent 60%)',
          }}
        >
          <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.05fr] lg:items-center">
            <div>
              <p className="text-xs font-bold text-[#9FD9D5]">تواصل معنا</p>
              <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                جاهز تشغل شركتك على إنفوريكس؟
              </h2>
              <p className="mt-4 max-w-xl text-[14px] leading-8 text-[#D6E2F0]">
                اكتب بياناتك ورقم واتسابك، وسنتواصل معك لعرض المنظومة وتجهيز نسخة شركتك:
                لوحة الإدارة، موقع الشركة، تطبيق العميل، وتطبيق المندوب، مع تدريب فريقك.
              </p>
              <div className="mt-6 space-y-2 text-[13px] text-[#D6E2F0]">
                <p className="flex items-center gap-2">
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  واتساب: <span dir="ltr" className="font-bold text-white">010 1698 7179</span>
                </p>
              </div>
            </div>

            <form
              onSubmit={handleSubmit}
              className="rounded-2xl border border-white/15 bg-white p-5 text-[#202B3C] shadow-[0_30px_70px_-45px_rgba(0,0,0,.6)] sm:p-6"
              aria-label="نموذج التواصل"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-[#4A5A6E]">
                  الاسم
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="اكتب اسمك"
                    className="mt-1.5 w-full rounded-lg border border-[#D6E2F0] bg-white px-3 py-2.5 text-sm text-[#202B3C] outline-none focus:border-[#2876D2]"
                  />
                </label>
                <label className="block text-xs font-semibold text-[#4A5A6E]">
                  اسم الشركة
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(event) => setCompanyName(event.target.value)}
                    placeholder="اسم شركة الشحن"
                    className="mt-1.5 w-full rounded-lg border border-[#D6E2F0] bg-white px-3 py-2.5 text-sm text-[#202B3C] outline-none focus:border-[#2876D2]"
                  />
                </label>
              </div>
              <label className="mt-4 block text-xs font-semibold text-[#4A5A6E]">
                رقم واتساب
                <input
                  type="tel"
                  required
                  dir="ltr"
                  value={whatsapp}
                  onChange={(event) => setWhatsapp(event.target.value)}
                  placeholder="01xxxxxxxxx"
                  className="mt-1.5 w-full rounded-lg border border-[#D6E2F0] bg-white px-3 py-2.5 text-sm text-[#202B3C] outline-none focus:border-[#2876D2]"
                />
              </label>
              <label className="mt-4 block text-xs font-semibold text-[#4A5A6E]">
                رسالتك (اختياري)
                <textarea
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  rows={4}
                  placeholder="اكتب أي تفاصيل تحب أن نعرفها عن شركتك"
                  className="mt-1.5 w-full rounded-lg border border-[#D6E2F0] bg-white px-3 py-2.5 text-sm text-[#202B3C] outline-none focus:border-[#2876D2]"
                />
              </label>

              {feedback && (
                <p
                  role={feedback.type === 'error' ? 'alert' : 'status'}
                  className={`mt-4 rounded-lg border px-3 py-2.5 text-xs font-semibold ${
                    feedback.type === 'error'
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  }`}
                >
                  {feedback.text}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2876D2] px-5 py-3 text-sm font-bold text-white hover:bg-[#174A9C] disabled:opacity-60"
              >
                {submitting ? 'جارٍ الإرسال...' : 'إرسال الطلب'}
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E1E8F1] bg-white">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <img src={brandIcon} alt="" className="h-10 w-10 object-contain" />
              <img src={brandWordmark} alt="Inforix Technologies" className="h-9 w-auto max-w-48 object-contain" />
            </div>
            <div className="flex items-center gap-2">
              {socials.map(({label, icon: Icon, href, tone}) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={label}
                  title={label}
                  className={`flex h-10 w-10 items-center justify-center rounded-lg border border-[#D6E2F0] bg-white text-[#4A5A6E] transition-colors hover:text-white ${tone}`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>
          <div className="mt-6 flex flex-col gap-2 border-t border-[#EEF2F7] pt-5 text-[12px] text-[#6B7C90] sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} Inforix Technologies. جميع الحقوق محفوظة.</p>
            <Link
              to="/platform/login"
              className="font-semibold underline-offset-4 hover:text-[#174A9C] hover:underline"
            >
              دخول إدارة المنصة
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
