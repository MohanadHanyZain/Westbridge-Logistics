import type {ReactNode} from 'react';
import {
  BarChart3,
  Building2,
  CheckCircle2,
  CircleDollarSign,
  MapPin,
  Package,
  Search,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';

/**
 * Illustrative UI previews built from the real Rakeez screens.
 * They are rendered with HTML/CSS (not images) to keep the landing page fast.
 */

function Frame({title, children, className = ''}: {title: string; children: ReactNode; className?: string}) {
  return (
    <div className={`overflow-hidden rounded-xl border border-[#DDE4EE] bg-white shadow-[0_18px_40px_-24px_rgba(15,35,70,0.35)] ${className}`}>
      <div className="flex items-center justify-between gap-2 border-b border-[#E8EDF4] bg-[#F7F9FC] px-3 py-2">
        <div className="flex items-center gap-1.5" aria-hidden="true">
          <span className="h-2 w-2 rounded-full bg-[#D5DDE8]" />
          <span className="h-2 w-2 rounded-full bg-[#D5DDE8]" />
          <span className="h-2 w-2 rounded-full bg-[#D5DDE8]" />
        </div>
        <span className="truncate rounded-md bg-white px-2.5 py-0.5 text-[10px] font-medium text-[#6B7B90] ring-1 ring-[#E8EDF4]">
          {title}
        </span>
        <span className="w-8" aria-hidden="true" />
      </div>
      {children}
    </div>
  );
}

function StatusPill({tone, children}: {tone: 'blue' | 'green' | 'amber' | 'teal' | 'slate'; children: ReactNode}) {
  const tones: Record<string, string> = {
    blue: 'bg-[#EAF2FF] text-[#1D4E9E]',
    green: 'bg-[#E8F6EE] text-[#157A43]',
    amber: 'bg-[#FDF3E3] text-[#A5620A]',
    teal: 'bg-[#E6F6F4] text-[#0B7A70]',
    slate: 'bg-[#EEF1F6] text-[#516077]',
  };
  return <span className={`inline-flex rounded-md px-1.5 py-0.5 text-[9px] font-semibold ${tones[tone]}`}>{children}</span>;
}

function MiniKpi({label, value, hint, tone = 'blue'}: {label: string; value: string; hint?: string; tone?: 'blue' | 'green' | 'amber' | 'teal'}) {
  const dot: Record<string, string> = {
    blue: 'bg-[#2876D2]',
    green: 'bg-[#1E9E57]',
    amber: 'bg-[#D97706]',
    teal: 'bg-[#0D9488]',
  };
  return (
    <div className="rounded-lg border border-[#E8EDF4] bg-white p-2.5">
      <div className="flex items-center gap-1.5">
        <span className={`h-1.5 w-1.5 rounded-full ${dot[tone]}`} aria-hidden="true" />
        <span className="text-[9.5px] font-medium text-[#6B7B90]">{label}</span>
      </div>
      <p className="mt-1 text-[17px] font-bold leading-none tabular-nums text-[#16243A]">{value}</p>
      {hint ? <p className="mt-1 text-[9px] text-[#8896A8]">{hint}</p> : null}
    </div>
  );
}

/** Main dashboard preview used in the hero and in the product tour. */
export function DashboardPreview({compact = false}: {compact?: boolean}) {
  return (
    <Frame title="rakeez-lg.vercel.app / لوحة التحكم">
      <div className="flex">
        <aside className="hidden w-16 shrink-0 flex-col items-center gap-3 border-l border-[#EEF2F7] bg-[#F9FBFD] py-4 sm:flex" aria-hidden="true">
          <span className="h-7 w-7 rounded-lg bg-[#174A9C]" />
          {[Package, Truck, Users, Wallet, BarChart3].map((Icon, idx) => (
            <span
              key={idx}
              className={`flex h-7 w-7 items-center justify-center rounded-lg ${idx === 0 ? 'bg-[#EAF2FF] text-[#174A9C]' : 'text-[#8A98AA]'}`}
            >
              <Icon className="h-3.5 w-3.5" />
            </span>
          ))}
        </aside>
        <div className="min-w-0 flex-1 p-3 sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold text-[#16243A]">نظرة عامة</p>
              <p className="text-[9px] text-[#8896A8]">ملخص عمليات اليوم</p>
            </div>
            <span className="hidden items-center gap-1 rounded-md border border-[#E5EAF1] px-2 py-1 text-[9px] font-medium text-[#516077] sm:inline-flex">
              <Search className="h-2.5 w-2.5" /> بحث سريع
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
            <MiniKpi label="إجمالي الشحنات" value="1,248" hint="هذا الشهر" />
            <MiniKpi label="قيد التوصيل" value="186" hint="مع المناديب" tone="teal" />
            <MiniKpi label="تم التسليم" value="942" hint="بنسبة 75%" tone="green" />
            <MiniKpi label="مرتجعات" value="38" hint="قيد المعالجة" tone="amber" />
          </div>

          <div className="mt-3 grid gap-2 lg:grid-cols-[1.15fr_1fr]">
            <div className="rounded-lg border border-[#E8EDF4] p-3">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold text-[#16243A]">حالات الشحنات</p>
                <span className="text-[9px] text-[#8896A8]">توزيع مباشر</span>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <div
                  className="relative h-24 w-24 shrink-0 rounded-full"
                  style={{
                    background:
                      'conic-gradient(#3B82F6 0 25%, #14B8A6 25% 42%, #22A85A 42% 76%, #E5A33F 76% 90%, #8B9BB0 90% 100%)',
                  }}
                  aria-hidden="true"
                >
                  <div className="absolute inset-[22%] flex flex-col items-center justify-center rounded-full bg-white">
                    <span className="text-[14px] font-bold leading-none text-[#16243A]">1,248</span>
                    <span className="mt-0.5 text-[7.5px] text-[#8896A8]">شحنة</span>
                  </div>
                </div>
                <ul className="min-w-0 flex-1 space-y-1.5 text-[9px] text-[#516077]">
                  <li className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-sm bg-[#3B82F6]" />قيد الالتقاط</span><b className="tabular-nums text-[#16243A]">312</b></li>
                  <li className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-sm bg-[#14B8A6]" />قيد التوصيل</span><b className="tabular-nums text-[#16243A]">186</b></li>
                  <li className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-sm bg-[#22A85A]" />تم التسليم</span><b className="tabular-nums text-[#16243A]">942</b></li>
                  <li className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-sm bg-[#E5A33F]" />مرتجعات</span><b className="tabular-nums text-[#16243A]">38</b></li>
                </ul>
              </div>
            </div>

            {!compact && (
              <div className="rounded-lg border border-[#E8EDF4] p-3">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-bold text-[#16243A]">أحدث الشحنات</p>
                  <span className="text-[9px] text-[#2876D2]">عرض الكل</span>
                </div>
                <ul className="mt-2 space-y-2">
                  {[
                    {id: 'INF-48213', city: 'القاهرة ← الإسكندرية', tone: 'green' as const, label: 'تم التسليم'},
                    {id: 'INF-48212', city: 'الجيزة ← المنصورة', tone: 'teal' as const, label: 'قيد التوصيل'},
                    {id: 'INF-48211', city: 'طنطا ← أسيوط', tone: 'blue' as const, label: 'في المخزن'},
                  ].map((row) => (
                    <li key={row.id} className="flex items-center justify-between gap-2 text-[9px]">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#16243A]">{row.id}</p>
                        <p className="truncate text-[#8896A8]">{row.city}</p>
                      </div>
                      <StatusPill tone={row.tone}>{row.label}</StatusPill>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </Frame>
  );
}

function ShipmentsPreview() {
  const rows = [
    {id: 'INF-48213', client: 'مؤسسة النور', city: 'الإسكندرية', status: 'تم التسليم', tone: 'green' as const, amount: '145.00'},
    {id: 'INF-48212', client: 'شركة المدار', city: 'المنصورة', status: 'قيد التوصيل', tone: 'teal' as const, amount: '98.50'},
    {id: 'INF-48211', client: 'متجر واحة', city: 'أسيوط', status: 'في المخزن', tone: 'blue' as const, amount: '210.00'},
    {id: 'INF-48210', client: 'مؤسسة النور', city: 'طنطا', status: 'مرتجع', tone: 'amber' as const, amount: '132.00'},
  ];
  return (
    <Frame title="الشحنات / قائمة الشحنات">
      <div className="p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold text-[#16243A]">قائمة الشحنات</p>
            <p className="text-[9px] text-[#8896A8]">بحث، فلترة، وطباعة البوليصات</p>
          </div>
          <span className="rounded-md bg-[#174A9C] px-2.5 py-1 text-[9px] font-semibold text-white">+ شحنة جديدة</span>
        </div>
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#E5EAF1] px-2.5 py-1.5 text-[9px] text-[#8896A8]">
          <Search className="h-3 w-3" /> ابحث برقم الشحنة أو اسم العميل
        </div>
        <div className="mt-2.5 overflow-hidden rounded-lg border border-[#E8EDF4]">
          <table className="w-full text-right text-[9px]">
            <thead className="bg-[#F7F9FC] text-[#6B7B90]">
              <tr>
                <th className="px-2.5 py-2 font-medium">رقم الشحنة</th>
                <th className="hidden px-2.5 py-2 font-medium sm:table-cell">العميل</th>
                <th className="px-2.5 py-2 font-medium">الوجهة</th>
                <th className="px-2.5 py-2 font-medium">الحالة</th>
                <th className="hidden px-2.5 py-2 font-medium md:table-cell">المبلغ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F7]">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="px-2.5 py-2 font-semibold text-[#16243A]">{row.id}</td>
                  <td className="hidden px-2.5 py-2 text-[#516077] sm:table-cell">{row.client}</td>
                  <td className="px-2.5 py-2 text-[#516077]">{row.city}</td>
                  <td className="px-2.5 py-2"><StatusPill tone={row.tone}>{row.status}</StatusPill></td>
                  <td className="hidden px-2.5 py-2 tabular-nums text-[#16243A] md:table-cell">{row.amount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Frame>
  );
}

function BranchesPreview() {
  const branches = [
    {name: 'الفرع الرئيسي', city: 'القاهرة', tone: 'blue' as const, label: 'نشط'},
    {name: 'فرع الإسكندرية', city: 'الإسكندرية', tone: 'blue' as const, label: 'نشط'},
    {name: 'فرع المنصورة', city: 'المنصورة', tone: 'blue' as const, label: 'نشط'},
    {name: 'مخزن أسيوط', city: 'أسيوط', tone: 'slate' as const, label: 'قيد التجهيز'},
  ];
  return (
    <Frame title="الإعدادات / الفروع والمقرات">
      <div className="p-3 sm:p-4">
        <p className="text-[11px] font-bold text-[#16243A]">إدارة الفروع والمقرات</p>
        <p className="text-[9px] text-[#8896A8]">فروع، مخازن، ومناطق تغطية كل فرع</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {branches.map((branch) => (
            <div key={branch.name} className="rounded-lg border border-[#E8EDF4] p-2.5">
              <div className="flex items-start justify-between gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EAF2FF] text-[#174A9C]">
                  <Building2 className="h-3.5 w-3.5" />
                </span>
                <StatusPill tone={branch.tone}>{branch.label}</StatusPill>
              </div>
              <p className="mt-2 text-[10px] font-bold text-[#16243A]">{branch.name}</p>
              <p className="mt-0.5 flex items-center gap-1 text-[9px] text-[#8896A8]">
                <MapPin className="h-2.5 w-2.5" /> {branch.city}
              </p>
            </div>
          ))}
        </div>
      </div>
    </Frame>
  );
}

function FinancePreview() {
  const rows = [
    {name: 'مؤسسة النور', balance: '4,280.00', due: '1,250.00'},
    {name: 'شركة المدار', balance: '2,940.50', due: '840.00'},
    {name: 'متجر واحة', balance: '1,120.00', due: '0.00'},
  ];
  return (
    <Frame title="الحسابات / التسويات والتحصيلات">
      <div className="p-3 sm:p-4">
        <p className="text-[11px] font-bold text-[#16243A]">التسويات المالية</p>
        <p className="text-[9px] text-[#8896A8]">أرصدة العملاء وعهد المناديب</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-[#E8EDF4] p-2.5">
            <div className="flex items-center gap-1.5 text-[9px] text-[#6B7B90]"><Users className="h-3 w-3 text-[#2876D2]" /> العملاء</div>
            <p className="mt-1 text-[15px] font-bold tabular-nums text-[#16243A]">18,420.00</p>
            <p className="text-[8.5px] text-[#8896A8]">إجمالي الأرصدة</p>
          </div>
          <div className="rounded-lg border border-[#E8EDF4] p-2.5">
            <div className="flex items-center gap-1.5 text-[9px] text-[#6B7B90]"><Truck className="h-3 w-3 text-[#0D9488]" /> المناديب</div>
            <p className="mt-1 text-[15px] font-bold tabular-nums text-[#16243A]">6,750.00</p>
            <p className="text-[8.5px] text-[#8896A8]">عهد نقدية قيد التحصيل</p>
          </div>
        </div>
        <div className="mt-2.5 overflow-hidden rounded-lg border border-[#E8EDF4]">
          <table className="w-full text-right text-[9px]">
            <thead className="bg-[#F7F9FC] text-[#6B7B90]">
              <tr>
                <th className="px-2.5 py-2 font-medium">العميل</th>
                <th className="px-2.5 py-2 font-medium">إجمالي الرصيد</th>
                <th className="px-2.5 py-2 font-medium">المستحق للسداد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F7]">
              {rows.map((row) => (
                <tr key={row.name}>
                  <td className="px-2.5 py-2 font-semibold text-[#16243A]">{row.name}</td>
                  <td className="px-2.5 py-2 tabular-nums text-[#516077]">{row.balance}</td>
                  <td className="px-2.5 py-2 tabular-nums font-semibold text-[#174A9C]">{row.due}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Frame>
  );
}

function CouriersPreview() {
  const couriers = [
    {name: 'أحمد محمود', area: 'مدينة نصر', tasks: 14, done: 9},
    {name: 'كريم عادل', area: 'المعادي', tasks: 11, done: 8},
    {name: 'مصطفى سيد', area: 'شبرا', tasks: 12, done: 5},
  ];
  return (
    <Frame title="المناديب / مهام التوصيل">
      <div className="p-3 sm:p-4">
        <p className="text-[11px] font-bold text-[#16243A]">متابعة المناديب</p>
        <p className="text-[9px] text-[#8896A8]">المهام اليومية والتحصيل والعمولات</p>
        <ul className="mt-3 space-y-2">
          {couriers.map((c) => (
            <li key={c.name} className="rounded-lg border border-[#E8EDF4] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#EAF2FF] text-[9px] font-bold text-[#174A9C]">{c.name.slice(0, 1)}</span>
                  <div>
                    <p className="text-[10px] font-bold text-[#16243A]">{c.name}</p>
                    <p className="text-[8.5px] text-[#8896A8]">{c.area}</p>
                  </div>
                </div>
                <span className="text-[9px] font-semibold tabular-nums text-[#516077]">{c.done} / {c.tasks} مهمة</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#EEF2F7]">
                <div className="h-full rounded-full bg-[#0D9488]" style={{width: `${Math.round((c.done / c.tasks) * 100)}%`}} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Frame>
  );
}

function TrackingPreview() {
  const steps = [
    {label: 'تم إنشاء الشحنة واستلامها من العميل', time: '10:15 ص', done: true},
    {label: 'الشحنة في مخزن الفرع', time: '01:40 م', done: true},
    {label: 'خرجت للتوصيل مع المندوب', time: '09:05 ص', done: true},
    {label: 'تم التسليم للعميل', time: '11:22 ص', done: true},
  ];
  return (
    <Frame title="خدمة التتبع / صفحة العميل">
      <div className="p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold text-[#16243A]">تتبع حالة الشحنة</p>
            <p className="text-[9px] text-[#8896A8]">رابط تتبع عام يعمل من أي متصفح</p>
          </div>
          <StatusPill tone="green">تم التسليم</StatusPill>
        </div>
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#E5EAF1] px-2.5 py-2">
          <Package className="h-3.5 w-3.5 text-[#2876D2]" />
          <span className="font-mono text-[10px] font-bold tracking-wide text-[#16243A]">INF-48213</span>
        </div>
        <ol className="mt-3 space-y-2.5 pr-1">
          {steps.map((step, idx) => (
            <li key={step.label} className="relative flex items-start gap-2.5 pr-4">
              {idx < steps.length - 1 ? <span className="absolute right-[5px] top-4 h-[calc(100%+4px)] w-px bg-[#DDE7F3]" aria-hidden="true" /> : null}
              <span className="relative mt-0.5 flex h-3 w-3 shrink-0 items-center justify-center rounded-full bg-[#1E9E57]">
                <CheckCircle2 className="h-2.5 w-2.5 text-white" />
              </span>
              <div className="flex flex-1 items-start justify-between gap-2">
                <p className="text-[9.5px] font-medium text-[#16243A]">{step.label}</p>
                <span className="shrink-0 text-[8.5px] tabular-nums text-[#8896A8]">{step.time}</span>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </Frame>
  );
}

function ReportsPreview() {
  const bars = [
    {label: 'الالتقاط', value: 42, color: '#3B82F6'},
    {label: 'المخزن', value: 68, color: '#60A5FA'},
    {label: 'التوصيل', value: 86, color: '#14B8A6'},
    {label: 'التسليم', value: 94, color: '#22A85A'},
    {label: 'المرتجع', value: 18, color: '#E5A33F'},
  ];
  return (
    <Frame title="التقارير / التقارير التنفيذية">
      <div className="p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold text-[#16243A]">التقارير التنفيذية والتشغيلية</p>
            <p className="text-[9px] text-[#8896A8]">مؤشرات الأداء والربحية لكل فرع</p>
          </div>
          <span className="hidden items-center gap-1 rounded-md border border-[#E5EAF1] px-2 py-1 text-[9px] text-[#516077] sm:inline-flex">آخر 30 يومًا</span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <MiniKpi label="معدل التسليم" value="92%" tone="green" />
          <MiniKpi label="نجاح المحاولة الأولى" value="87%" tone="blue" />
          <MiniKpi label="معدل المرتجعات" value="3.1%" tone="amber" />
        </div>
        <div className="mt-3 rounded-lg border border-[#E8EDF4] p-3">
          <p className="text-[10px] font-bold text-[#16243A]">حركة الشحنات حسب المرحلة</p>
          <div className="mt-3 flex h-24 items-end justify-between gap-3" dir="ltr">
            {bars.map((bar) => (
              <div key={bar.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                <span className="text-[8px] font-semibold tabular-nums text-[#516077]">{bar.value}%</span>
                <div className="w-full max-w-[28px] rounded-t-md" style={{height: `${bar.value}%`, backgroundColor: bar.color}} />
                <span className="text-[8.5px] text-[#6B7B90]">{bar.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Frame>
  );
}

function ClientAppPreview() {
  return (
    <Frame title="تطبيق العميل / بوابة التاجر">
      <div className="p-3 sm:p-4">
        <p className="text-[11px] font-bold text-[#16243A]">بوابة العميل</p>
        <p className="text-[9px] text-[#8896A8]">طلب شحنة، تتبع، وكشف حساب</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <MiniKpi label="إجمالي الشحنات" value="126" tone="blue" />
          <MiniKpi label="قيد التوصيل" value="14" tone="teal" />
          <MiniKpi label="تم التسليم" value="98" tone="green" />
          <MiniKpi label="انتظار الشحن" value="9" tone="amber" />
        </div>
        <div className="mt-2.5 rounded-lg border border-[#E8EDF4] p-2.5">
          <div className="flex items-center justify-between text-[9.5px]">
            <span className="flex items-center gap-1.5 font-semibold text-[#16243A]"><CircleDollarSign className="h-3 w-3 text-[#174A9C]" /> المستحق للسداد</span>
            <span className="font-bold tabular-nums text-[#174A9C]">1,250.00</span>
          </div>
          <div className="mt-2 flex gap-1.5" aria-hidden="true">
            <div className="h-1.5 flex-1 rounded-full bg-[#2876D2]" />
            <div className="h-1.5 w-1/3 rounded-full bg-[#EEF2F7]" />
          </div>
        </div>
      </div>
    </Frame>
  );
}

export type ModulePreviewKind =
  | 'dashboard'
  | 'shipments'
  | 'branches'
  | 'finance'
  | 'couriers'
  | 'tracking'
  | 'reports'
  | 'clientApp';

export function ModulePreview({kind}: {kind: ModulePreviewKind}) {
  switch (kind) {
    case 'dashboard':
      return <DashboardPreview compact />;
    case 'shipments':
      return <ShipmentsPreview />;
    case 'branches':
      return <BranchesPreview />;
    case 'finance':
      return <FinancePreview />;
    case 'couriers':
      return <CouriersPreview />;
    case 'tracking':
      return <TrackingPreview />;
    case 'reports':
      return <ReportsPreview />;
    case 'clientApp':
      return <ClientAppPreview />;
  }
}
