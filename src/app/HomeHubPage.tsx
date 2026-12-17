import {useState, type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {submitContactRequest} from '@/features/platform/contactRequestsService';
import {ArrowLeft, Check, Facebook, MessageCircle, Youtube} from 'lucide-react';

const brandWordmark = '/assets/inforix-wordmark.png';
const introVideoId = 'c9Rf4-FT-Zs';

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
  {href: '#about', label: 'عن المنظومة'},
  {href: '#features', label: 'المميزات'},
  {href: '#elements', label: 'المكونات'},
  {href: '#contact', label: 'تواصل معنا'},
];

const mainFeatures = [
  {
    title: 'إدارة الشحنات كاملة',
    text: 'إنشاء الشحنات وطباعة البوليصات ومتابعة كل شحنة حتى التسليم أو الإرجاع.',
  },
  {
    title: 'تشغيل يومي منظم',
    text: 'الالتقاط والاستلام والتوصيل وإعادة التوصيل والمرتجعات والنقل بين الفروع.',
  },
  {
    title: 'حسابات وتحصيل واضح',
    text: 'تحصيل النقدية وعهد المناديب والعمولات ومستحقات العملاء والتقارير المالية.',
  },
  {
    title: 'تتبع وباركود لكل شحنة',
    text: 'باركود خاص بكل شحنة ورابط تتبع للعميل يعرف منه مكان شحنته في أي وقت.',
  },
];

const systemElements = [
  {
    title: 'لوحة إدارة الشركة',
    text: 'مركز التشغيل اليومي: الشحنات، الفروع، المستخدمين، الصلاحيات، والتقارير التنفيذية.',
  },
  {
    title: 'تطبيق العميل',
    text: 'تطبيق لعملائك لطلب الشحنات وحساب التكلفة وتتبع الشحنات وكشف الحساب.',
  },
  {
    title: 'تطبيق المندوب',
    text: 'قائمة المهام اليومية وتسجيل نتائج التوصيل والتحصيل وكشف العمولات.',
  },
  {
    title: 'الموقع الإلكتروني وخدمة التتبع',
    text: 'موقع احترافي لشركتك مربوط بالمنظومة، مع صفحة تتبع سريعة للعملاء.',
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
    <div dir="rtl" lang="ar" className="min-h-screen bg-white text-ink">
      <header className="sticky top-0 z-40 border-b border-[#E5EAF1] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-20 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link to="/" className="flex shrink-0 items-center" aria-label="Inforix — الرئيسية">
            <img src={brandWordmark} alt="Inforix" className="h-12 w-auto max-w-56 object-contain sm:h-14" />
          </Link>
          <nav className="hidden items-center gap-7 lg:flex" aria-label="التنقل الرئيسي">
            {navLinks.map((item) => (
              <a key={item.href} href={item.href} className="text-[13.5px] font-medium text-[#5B6B82] hover:text-[#174A9C]">
                {item.label}
              </a>
            ))}
          </nav>
          <a
            href="#contact"
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md bg-[#174A9C] px-4 text-[13px] font-semibold text-white hover:bg-[#123B7E]"
          >
            اطلب عرضًا
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="border-b border-[#E5EAF1] bg-white">
          <div className="mx-auto max-w-6xl px-5 pb-16 pt-14 sm:px-8 sm:pt-20">
            <div className="max-w-3xl">
              <p className="text-[12px] font-semibold tracking-wide text-[#174A9C]">منظومة إدارة شركات الشحن</p>
              <h1 className="mt-4 text-[2rem] font-bold leading-[1.35] tracking-tight text-ink sm:text-[2.75rem]">
                كل عمليات شركة الشحن في منظومة واحدة
              </h1>
              <p className="mt-5 max-w-2xl text-[15.5px] leading-8 text-[#5B6B82]">
                الشحنات، المناديب، العملاء، الفروع، التحصيل، والعمولات — مع موقع لشركتك وتطبيق للعميل وتطبيق للمندوب.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-5">
                <a
                  href="#contact"
                  className="inline-flex h-11 items-center gap-2 rounded-md bg-[#174A9C] px-6 text-sm font-semibold text-white hover:bg-[#123B7E]"
                >
                  اطلب عرضًا لشركتك
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </a>
                <a href="#about" className="text-sm font-semibold text-[#174A9C] hover:underline">
                  تعرف على المنظومة
                </a>
              </div>
            </div>

            <div className="mt-14 max-w-4xl">
              <div className="overflow-hidden rounded-lg border border-[#E5EAF1] bg-[#0B1220]">
                <div className="relative aspect-video w-full">
                  <iframe
                    src={`https://www.youtube.com/embed/${introVideoId}?rel=0&modestbranding=1`}
                    title="مقدمة منظومة Inforix لإدارة شركات الشحن"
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
        <section id="about" className="scroll-mt-24 border-b border-[#E5EAF1] bg-[#F8FAFC] py-16 sm:py-20">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 sm:px-8 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
            <div>
              <p className="text-[12px] font-semibold text-[#174A9C]">عن المنظومة</p>
              <h2 className="mt-3 text-2xl font-bold leading-snug text-ink sm:text-[1.9rem]">
                تنظيم أكبر وفريق أبسط
              </h2>
            </div>
            <div>
              <p className="text-[15px] leading-8 text-[#5B6B82]">
                Inforix منظومة متكاملة لإدارة شركات الشحن والتوصيل ونقل الطرود. صممناها لصاحب شركة الشحن:
                كل ما تحتاجه لمعرفة شحناتك وأموالك وفريقك في مكان واحد، من الاستلام حتى التسليم والتحصيل.
              </p>
              <ul className="mt-7 grid gap-3 sm:grid-cols-2">
                {[
                  'كل البيانات في مكان واحد بدل الشيتات والأوراق',
                  'أرباح كل شحنة وكل مندوب بدون حسابات يدوية',
                  'تتبع ذاتي للعميل يقلل الاتصال على فريقك',
                  'تقارير جاهزة تساعدك على القرار بسرعة',
                ].map((point) => (
                  <li key={point} className="flex items-start gap-2.5 text-[13.5px] leading-6 text-[#334155]">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-[#174A9C]" aria-hidden="true" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-24 border-b border-[#E5EAF1] bg-white py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-[12px] font-semibold text-[#174A9C]">المميزات الرئيسية</p>
              <h2 className="mt-3 text-2xl font-bold leading-snug text-ink sm:text-[1.9rem]">
                مميزات عملية لشركة الشحن
              </h2>
            </div>
            <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
              {mainFeatures.map(({title, text}, index) => (
                <div key={title} className="border-t border-[#E5EAF1] pt-5">
                  <span className="text-[12px] font-semibold tabular-nums text-[#94A3B8]">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <h3 className="mt-2 text-[16px] font-bold text-ink">{title}</h3>
                  <p className="mt-2 text-[13.5px] leading-7 text-[#5B6B82]">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* System elements */}
        <section id="elements" className="scroll-mt-24 border-b border-[#E5EAF1] bg-[#F8FAFC] py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-[12px] font-semibold text-[#174A9C]">مكونات المنظومة</p>
              <h2 className="mt-3 text-2xl font-bold leading-snug text-ink sm:text-[1.9rem]">
                أربعة أجزاء تعمل معًا
              </h2>
            </div>
            <div className="mt-10 grid gap-5 sm:grid-cols-2">
              {systemElements.map(({title, text}) => (
                <div key={title} className="rounded-lg border border-[#E5EAF1] bg-white p-6">
                  <h3 className="text-[16px] font-bold text-ink">{title}</h3>
                  <p className="mt-2 text-[13.5px] leading-7 text-[#5B6B82]">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Contact */}
        <section id="contact" className="scroll-mt-24 bg-[#0E1B2E] py-16 text-white sm:py-20">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 sm:px-8 lg:grid-cols-[1fr_1.05fr] lg:items-start lg:gap-16">
            <div className="lg:pt-2">
              <p className="text-[12px] font-semibold text-[#9FB6D4]">تواصل معنا</p>
              <h2 className="mt-3 text-2xl font-bold leading-snug sm:text-[1.9rem]">
                جاهز تشغل شركتك على Inforix؟
              </h2>
              <p className="mt-4 max-w-md text-[14.5px] leading-8 text-[#C7D3E3]">
                اكتب بياناتك وسنتواصل معك لعرض المنظومة وتجهيز نسخة شركتك مع تدريب فريقك.
              </p>
            </div>

            <form
              onSubmit={handleSubmit}
              className="rounded-lg bg-white p-6 text-ink shadow-xl sm:p-7"
              aria-label="نموذج التواصل"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-[12px] font-semibold text-[#5B6B82]">
                  الاسم
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="اكتب اسمك"
                    className="mt-1.5 w-full rounded-md border border-[#D8E1EC] bg-white px-3 py-2.5 text-sm text-ink outline-none focus:border-[#174A9C]"
                  />
                </label>
                <label className="block text-[12px] font-semibold text-[#5B6B82]">
                  اسم الشركة
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(event) => setCompanyName(event.target.value)}
                    placeholder="اسم شركة الشحن"
                    className="mt-1.5 w-full rounded-md border border-[#D8E1EC] bg-white px-3 py-2.5 text-sm text-ink outline-none focus:border-[#174A9C]"
                  />
                </label>
              </div>
              <label className="mt-4 block text-[12px] font-semibold text-[#5B6B82]">
                رقم واتساب
                <input
                  type="tel"
                  required
                  dir="ltr"
                  value={whatsapp}
                  onChange={(event) => setWhatsapp(event.target.value)}
                  placeholder="01xxxxxxxxx"
                  className="mt-1.5 w-full rounded-md border border-[#D8E1EC] bg-white px-3 py-2.5 text-sm text-ink outline-none focus:border-[#174A9C]"
                />
              </label>
              <label className="mt-4 block text-[12px] font-semibold text-[#5B6B82]">
                رسالتك (اختياري)
                <textarea
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  rows={4}
                  placeholder="أي تفاصيل تحب أن نعرفها عن شركتك"
                  className="mt-1.5 w-full rounded-md border border-[#D8E1EC] bg-white px-3 py-2.5 text-sm text-ink outline-none focus:border-[#174A9C]"
                />
              </label>

              {feedback && (
                <p
                  role={feedback.type === 'error' ? 'alert' : 'status'}
                  className={`mt-4 rounded-md border px-3 py-2.5 text-xs font-semibold ${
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
                className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-[#174A9C] px-5 text-sm font-semibold text-white hover:bg-[#123B7E] disabled:opacity-60"
              >
                {submitting ? 'جارٍ الإرسال...' : 'إرسال الطلب'}
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </section>
      </main>

      <footer className="bg-white">
        <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <Link to="/" className="inline-flex w-fit items-center" aria-label="Inforix — الرئيسية">
              <img src={brandWordmark} alt="Inforix" className="h-14 w-auto max-w-64 object-contain" />
            </Link>
            <div className="flex items-center gap-2">
              {socials.map(({label, icon: Icon, href}) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={label}
                  title={label}
                  className="flex h-9 w-9 items-center justify-center rounded-md border border-[#E5EAF1] text-[#5B6B82] hover:border-[#174A9C] hover:text-[#174A9C]"
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>
          <div className="mt-7 flex flex-col gap-2 border-t border-[#E5EAF1] pt-5 text-[12px] text-[#7A8899] sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} Inforix. جميع الحقوق محفوظة.</p>
            <Link to="/platform/login" className="font-medium hover:text-[#174A9C]">
              دخول إدارة المنصة
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
