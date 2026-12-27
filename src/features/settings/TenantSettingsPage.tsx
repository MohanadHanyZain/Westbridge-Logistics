import {LoadingState} from '@/components/ui/LoadingState';
import {PushNotificationCard} from '@/components/common/PushNotificationCard';
import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {buildTenantBasePath} from '@/config/brand';
import {
  getTenantMapsSettings,
  purgeExpiredCourierLocations,
  updateTenantMapsSettings,
} from '@/features/couriers/couriersService';
import {
  getTenantMessagingSettings,
  updateTenantMessagingSettings,
} from '@/features/messaging/messagingService';
import * as tenantService from '@/features/tenants/tenantService';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {formatDateTime, isValidUsername} from '@/lib/formatters';
import {updateMyCredentials, useAuth} from '@/lib/auth';
import {updateMyAvatar, uploadAvatarFile} from '@/features/security/avatarService';
import {translateUi, useLocale} from '@/lib/i18n';
import {AccountSubjectType} from '@/types/common';
import type {TenantSubscriptionOverview} from '@/types/tenant';
import {
  Bell,
  Camera,
  Crown,
  Globe,
  HardDrive,
  MapPinned,
  Moon,
  Sun,
  LogOut,
  Save,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

export function TenantSettingsPage() {
  const {tenant, isAdmin, membership} = useTenantWorkspace();
  const {signOut, refreshContext, profile} = useAuth();
  const navigate = useNavigate();
  const locale = useLocale();
  const t = (text: string) => translateUi(text, locale);
  const isClientAccount = membership.account_subject_type === AccountSubjectType.CLIENT;
  const isCourierAccount = membership.account_subject_type === AccountSubjectType.COURIER;
  const [theme, setTheme] = useState<'light' | 'dark'>(
    () => (typeof localStorage !== 'undefined' && localStorage.getItem('shipflow_theme') === 'dark' ? 'dark' : 'light'),
  );
  const basePath = `${buildTenantBasePath(tenant.slug)}/app`;

  const changeLocale = (nextLocale: 'ar' | 'en') => {
    localStorage.setItem('shipflow_locale', nextLocale);
    document.documentElement.dir = nextLocale === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = nextLocale;
    window.dispatchEvent(new Event('shipflow-language-change'));
  };

  const changeTheme = (nextTheme: 'light' | 'dark') => {
    setTheme(nextTheme);
    localStorage.setItem('shipflow_theme', nextTheme);
    window.dispatchEvent(new Event('shipflow-theme-change'));
  };

  const [retentionDays, setRetentionDays] = useState(365);
  const [maxSizeMb, setMaxSizeMb] = useState(5);
  const [notifyShipmentStatus, setNotifyShipmentStatus] = useState(true);
  const [notifyNewMessage, setNotifyNewMessage] = useState(true);
  const [notifySettlement, setNotifySettlement] = useState(true);

  const [locationRetentionDays, setLocationRetentionDays] = useState(90);
  const [gpsIntervalSeconds, setGpsIntervalSeconds] = useState(30);
  const [requireGpsOnDelivery, setRequireGpsOnDelivery] = useState(false);

  const [subOverview, setSubOverview] = useState<TenantSubscriptionOverview | null>(null);
  const subscriptionSectionEnabled: boolean = false;

  const [accountUsername, setAccountUsername] = useState(membership.username);
  const [accountPassword, setAccountPassword] = useState('');
  const [savingCredentials, setSavingCredentials] = useState(false);
  const [credentialsFeedback, setCredentialsFeedback] = useState<{type: 'error' | 'success'; text: string} | null>(
    null,
  );
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarFeedback, setAvatarFeedback] = useState<{type: 'error' | 'success'; text: string} | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingMaps, setSavingMaps] = useState(false);
  const [purging, setPurging] = useState(false);
  const [feedback, setFeedback] = useState<{type: 'error' | 'success'; text: string} | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const hasSubOverview =
        Object.keys(tenantService).includes('getTenantSubscriptionOverview') &&
        typeof tenantService.getTenantSubscriptionOverview === 'function';
      const [s, m, overview] = await Promise.all([
        getTenantMessagingSettings(tenant.id),
        getTenantMapsSettings(tenant.id).catch(() => ({
          tenant_id: tenant.id,
          location_retention_days: 90,
          gps_ping_interval_seconds: 30,
          require_gps_on_delivery: false,
        })),
        hasSubOverview
          ? tenantService.getTenantSubscriptionOverview(tenant.id).catch(() => null)
          : Promise.resolve(null),
      ]);
      setRetentionDays(s.message_retention_days);
      setMaxSizeMb(s.attachment_max_size_mb);
      setNotifyShipmentStatus(s.notify_on_shipment_status);
      setNotifyNewMessage(s.notify_on_new_message);
      setNotifySettlement(s.notify_on_settlement);

      setLocationRetentionDays(m.location_retention_days);
      setGpsIntervalSeconds(
        m.gps_ping_interval_seconds >= 15 && m.gps_ping_interval_seconds <= 600
          ? m.gps_ping_interval_seconds
          : 30,
      );
      setRequireGpsOnDelivery(m.require_gps_on_delivery);
      setSubOverview(overview);
    } catch (err) {
      setFeedback({type: 'error', text: err instanceof Error ? err.message : 'تعذر تحميل الإعدادات.'});
    } finally {
      setLoading(false);
    }
  }, [tenant.id]);

  useEffect(() => {
    if (!isClientAccount && !isCourierAccount) {
      void loadSettings();
    }
  }, [loadSettings, isClientAccount, isCourierAccount]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setFeedback(null);
    setSaving(true);
    try {
      const updated = await updateTenantMessagingSettings(tenant.id, {
        message_retention_days: retentionDays,
        attachment_max_size_mb: maxSizeMb,
        notify_on_shipment_status: notifyShipmentStatus,
        notify_on_new_message: notifyNewMessage,
        notify_on_settlement: notifySettlement,
      });
      setRetentionDays(updated.message_retention_days);
      setMaxSizeMb(updated.attachment_max_size_mb);
      setNotifyShipmentStatus(updated.notify_on_shipment_status);
      setNotifyNewMessage(updated.notify_on_new_message);
      setNotifySettlement(updated.notify_on_settlement);
      setFeedback({type: 'success', text: 'تم حفظ إعدادات الرسائل والمرفقات والإشعارات بنجاح.'});
    } catch (err) {
      setFeedback({type: 'error', text: err instanceof Error ? err.message : 'تعذر حفظ الإعدادات.'});
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMaps = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setFeedback(null);
    setSavingMaps(true);
    try {
      const updated = await updateTenantMapsSettings(tenant.id, {
        location_retention_days: locationRetentionDays,
        gps_ping_interval_seconds: gpsIntervalSeconds,
        require_gps_on_delivery: requireGpsOnDelivery,
      });
      setLocationRetentionDays(updated.location_retention_days);
      setGpsIntervalSeconds(updated.gps_ping_interval_seconds);
      setRequireGpsOnDelivery(updated.require_gps_on_delivery);
      setFeedback({type: 'success', text: 'تم حفظ سياسة الخرائط وتحديد المواقع بنجاح.'});
    } catch (err) {
      setFeedback({type: 'error', text: err instanceof Error ? err.message : 'تعذر حفظ إعدادات الخرائط.'});
    } finally {
      setSavingMaps(false);
    }
  };

  const handlePurgeExpiredLocations = async () => {
    if (!isAdmin) return;
    setFeedback(null);
    setPurging(true);
    try {
      const deletedCount = await purgeExpiredCourierLocations(tenant.id);
      setFeedback({
        type: 'success',
        text: `تم تنظيف سجلات المواقع المنتهية الصلاحية (${deletedCount} سجل محذوف).`,
      });
    } catch (err) {
      setFeedback({type: 'error', text: err instanceof Error ? err.message : 'تعذر تنظيف السجلات.'});
    } finally {
      setPurging(false);
    }
  };

  const handleCredentialsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCredentialsFeedback(null);
    if (accountUsername && !isValidUsername(accountUsername)) {
      setCredentialsFeedback({type: 'error', text: 'صيغة اسم المستخدم غير صالحة (3–32 حرفًا إنجليزيًا/رقميًا).'});
      return;
    }
    if (accountPassword && accountPassword.length < 8) {
      setCredentialsFeedback({type: 'error', text: 'كلمة المرور يجب أن لا تقل عن 8 أحرف.'});
      return;
    }
    if (accountUsername === membership.username && !accountPassword) {
      setCredentialsFeedback({type: 'error', text: 'لم يتم إدخال أي تغيير على بيانات الدخول.'});
      return;
    }
    setSavingCredentials(true);
    try {
      await updateMyCredentials({
        tenantId: tenant.id,
        newUsername: accountUsername !== membership.username ? accountUsername : undefined,
        newPassword: accountPassword || undefined,
      });
      setAccountPassword('');
      await refreshContext();
      setCredentialsFeedback({type: 'success', text: 'تم تحديث بيانات الدخول بنجاح.'});
    } catch (err) {
      setCredentialsFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحديث بيانات الدخول.',
      });
    } finally {
      setSavingCredentials(false);
    }
  };

  const handleAvatarChange = async (file: File | null | undefined) => {
    if (!file) return;
    setAvatarBusy(true);
    setAvatarFeedback(null);
    try {
      const url = await uploadAvatarFile(file);
      await updateMyAvatar(url);
      await refreshContext();
      setAvatarFeedback({type: 'success', text: 'تم تحديث صورتك الشخصية.'});
    } catch (err) {
      setAvatarFeedback({type: 'error', text: err instanceof Error ? err.message : 'تعذر تحديث الصورة الشخصية.'});
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleAvatarRemove = async () => {
    setAvatarBusy(true);
    setAvatarFeedback(null);
    try {
      await updateMyAvatar(null);
      await refreshContext();
      setAvatarFeedback({type: 'success', text: 'تم حذف الصورة الشخصية.'});
    } catch (err) {
      setAvatarFeedback({type: 'error', text: err instanceof Error ? err.message : 'تعذر حذف الصورة الشخصية.'});
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      navigate(`${buildTenantBasePath(tenant.slug)}/login`, {replace: true});
    } catch (err) {
      setFeedback({type: 'error', text: err instanceof Error ? err.message : 'تعذر تسجيل الخروج.'});
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          {t(isClientAccount || isCourierAccount ? 'إعدادات الحساب' : 'إعدادات الشركة والملفات')}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {t(isClientAccount || isCourierAccount ? 'إدارة تفضيلات المظهر واللغة.' : 'تخصيص تفضيلات العرض والتنبيهات والملفات.')}
        </p>
      </div>

      <section className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Settings2 className="h-5 w-5 text-[#2876D2]" />
          <h2 className="text-base font-extrabold text-slate-900">{t('إعدادات المظهر واللغة')}</h2>
        </div>
        <div className="mt-5 grid gap-6 md:grid-cols-2">
          <div>
            <p className="text-sm font-bold text-slate-800">{t('المظهر')}</p>
            <p className="mt-1 text-xs text-slate-500">{t('اختر مظهر النظام')}</p>
            <div className="mt-3 flex gap-2">
              {([
                ['light', 'فاتح', Sun],
                ['dark', 'داكن', Moon],
              ] as const).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={theme === value}
                  onClick={() => changeTheme(value)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold ${
                    theme === value
                      ? 'border-[var(--tenant-brand)] bg-[var(--tenant-brand-soft)] text-[var(--app-link,#1E3A5F)]'
                      : 'border-[var(--color-border,#E2E8F0)] bg-[var(--color-bg-surface,#FFFFFF)] text-[var(--color-text-secondary,#475569)] hover:bg-[var(--color-bg-subtle,#F1F5F9)]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t(label)}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-sm font-bold text-slate-800">{t('اللغة')}</p>
            <p className="mt-1 text-xs text-slate-500">{t('اختر اللغة المفضلة للواجهة')}</p>
            <div className="mt-3 flex gap-2">
              {([
                ['ar', '🇪🇬', 'العربية'],
                ['en', '🇺🇸', 'English'],
              ] as const).map(([value, flag, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={locale === value}
                  onClick={() => changeLocale(value)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold ${
                    locale === value
                      ? 'border-[var(--tenant-brand)] bg-[var(--tenant-brand-soft)] text-[var(--app-link,#1E3A5F)]'
                      : 'border-[var(--color-border,#E2E8F0)] bg-[var(--color-bg-surface,#FFFFFF)] text-[var(--color-text-secondary,#475569)] hover:bg-[var(--color-bg-subtle,#F1F5F9)]'
                  }`}
                >
                  <span aria-hidden="true">{flag}</span>
                  {t(label)}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-5 border-t border-slate-100 pt-4">
          <p className="text-sm font-bold text-slate-800">{t('الإشعارات')}</p>
          <p className="mt-1 text-xs text-slate-500">{t('إشعارات هذا الجهاز لكل حساب على حدة.')}</p>
          <div className="mt-3">
            <PushNotificationCard tenantId={tenant.id} />
          </div>
        </div>
        <p role="status" className="mt-4 text-xs text-slate-500">{t('تم حفظ تفضيلات العرض على هذا الجهاز.')}</p>
        <div className="mt-5 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
          >
            <LogOut className="h-4 w-4" />
            {t('خروج')}
          </button>
        </div>
      </section>

      <section className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[var(--tenant-brand)]" />
          <h2 className="text-base font-extrabold text-slate-900">{t('بيانات الدخول')}</h2>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          {t('اسم المستخدم وكلمة المرور الخاصة بحسابك في هذه الشركة.')}
        </p>
        {membership.must_change_password && (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
            يُرجى تعيين كلمة مرور شخصية جديدة لاستكمال تفعيل حسابك.
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-[#F3F6FA] p-3">
          {profile?.avatar_path ? (
            <img src={profile.avatar_path} alt={profile.display_name} className="h-14 w-14 rounded-full border border-white object-cover" />
          ) : (
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--tenant-brand)] text-base font-bold text-white">
              {(profile?.display_name ?? membership.username).slice(0, 2)}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-slate-800">الصورة الشخصية</p>
            <p className="text-[10.5px] text-slate-500">تظهر بجانب اسمك في الشريط العلوي وقائمة الحساب.</p>
            {avatarFeedback ? (
              <p className={`mt-1 text-[10.5px] font-semibold ${avatarFeedback.type === 'error' ? 'text-red-600' : 'text-emerald-700'}`}>
                {avatarFeedback.text}
              </p>
            ) : null}
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">
            <Camera className="h-3.5 w-3.5" />
            {avatarBusy ? 'جارٍ الرفع...' : 'رفع صورة'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              disabled={avatarBusy}
              onChange={(event) => void handleAvatarChange(event.target.files?.[0])}
            />
          </label>
          {profile?.avatar_path ? (
            <button
              type="button"
              disabled={avatarBusy}
              onClick={() => void handleAvatarRemove()}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
            >
              حذف
            </button>
          ) : null}
        </div>

        <form onSubmit={handleCredentialsSubmit} className="mt-5 grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="settings-username" className="mb-1.5 block text-xs font-semibold text-slate-700">
              {t('اسم المستخدم')}
            </label>
            <input
              id="settings-username"
              type="text"
              dir="ltr"
              autoComplete="username"
              value={accountUsername}
              onChange={(e) => setAccountUsername(e.target.value.toLowerCase())}
              className="w-full font-mono-tabular text-sm"
            />
          </div>
          <div>
            <label htmlFor="settings-password" className="mb-1.5 block text-xs font-semibold text-slate-700">
              {t('كلمة المرور الجديدة')}
            </label>
            <input
              id="settings-password"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              placeholder="اتركه فارغًا إن لم ترغب بالتغيير"
              value={accountPassword}
              onChange={(e) => setAccountPassword(e.target.value)}
              className="w-full text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={savingCredentials}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {savingCredentials ? 'جارٍ الحفظ' : 'حفظ بيانات الدخول'}
            </button>
          </div>
        </form>
        {credentialsFeedback && (
          <p
            role="status"
            className={`mt-3 text-xs font-semibold ${
              credentialsFeedback.type === 'error' ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {credentialsFeedback.text}
          </p>
        )}
      </section>

      {!isClientAccount && !isCourierAccount && (
      <>
      {!isAdmin && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>عرض فقط — تعديل سياسات الشركة والاحتفاظ مقتصر على مالك الشركة أو المدير العام.</span>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          <LoadingState className="py-4" label="جارٍ تحميل إعدادات الشركة" />
        </div>
      ) : (
        <form onSubmit={handleSave} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">سياسة التخزين والاحتفاظ بالرسائل</h2>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="set-retention" className="block text-xs font-medium text-slate-700">
                  مدة الاحتفاظ بسجل المحادثات والمرفقات (بالأيام)
                </label>
                <input
                  id="set-retention"
                  type="number"
                  min={30}
                  max={3650}
                  disabled={!isAdmin}
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs disabled:bg-slate-50"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  النطاق المسموح: من 30 يومًا حتى 3650 يومًا (الافتراضي: 365 يومًا).
                </p>
              </div>

              <div>
                <label htmlFor="set-max-mb" className="block text-xs font-medium text-slate-700">
                  الحد الأقصى لحجم الملف المرفق (ميجابايت)
                </label>
                <input
                  id="set-max-mb"
                  type="number"
                  min={1}
                  max={25}
                  disabled={!isAdmin}
                  value={maxSizeMb}
                  onChange={(e) => setMaxSizeMb(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs disabled:bg-slate-50"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  الصيغ المسموحة: JPEG وPNG وWEBP وPDF، وتُعرض الملفات من خلال روابط آمنة مؤقتة.
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">تفضيلات الإشعارات الفورية</h2>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={notifyShipmentStatus}
                  onChange={(e) => setNotifyShipmentStatus(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <div>
                  <p className="font-semibold text-slate-900">تغييرات حالة الشحنات والتعذر</p>
                  <p className="mt-0.5 text-slate-500">
                    إرسال إشعار فوري للتاجر والمندوب عند تسجيل حركة أو حالة توصيل جديدة.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={notifyNewMessage}
                  onChange={(e) => setNotifyNewMessage(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <div>
                  <p className="font-semibold text-slate-900">الرسائل الجديدة في المحادثات</p>
                  <p className="mt-0.5 text-slate-500">
                    إشعار الأطراف المصرح لها عند وصول رسالة خارجية أو استفسار من التاجر/المندوب.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={notifySettlement}
                  onChange={(e) => setNotifySettlement(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <div>
                  <p className="font-semibold text-slate-900">التسويات المالية والتحصيل</p>
                  <p className="mt-0.5 text-slate-500">
                    تفعيل تنبيهات قيود التسوية والتحصيل عند اعتماد كشوفات التجار والمندوبين.
                  </p>
                </div>
              </label>
            </div>
          </section>

          {isAdmin && (
            <div className="lg:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'جاري الحفظ...' : 'حفظ الإعدادات'}</span>
              </button>
            </div>
          )}
            </form>
          )}

          {/* Phase 14 Maps & GPS Location Retention Policy */}
          {!loading && (
            <form onSubmit={handleSaveMaps} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MapPinned className="h-4 w-4 text-slate-700" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    سياسة الخرائط وتتبع مواقع المندوبين
                  </h2>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    disabled={purging}
                    onClick={() => void handlePurgeExpiredLocations()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{purging ? 'جاري التنظيف...' : 'تنظيف السجلات المنتهية'}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="set-loc-retention" className="block text-xs font-medium text-slate-700">
                    مدة الاحتفاظ بسجل مواقع المندوبين (بالأيام)
                  </label>
                  <input
                    id="set-loc-retention"
                    type="number"
                    min={7}
                    max={365}
                    disabled={!isAdmin}
                    value={locationRetentionDays}
                    onChange={(e) => setLocationRetentionDays(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs disabled:bg-slate-50"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    النطاق المسموح: من 7 أيام حتى 365 يومًا (الافتراضي: 90 يومًا).
                  </p>
                </div>

                <div>
                  <label htmlFor="set-gps-interval" className="block text-xs font-medium text-slate-700">
                    فاصل تسجيل موقع المندوب (بالثواني)
                  </label>
                  <input
                    id="set-gps-interval"
                    type="number"
                    min={15}
                    max={600}
                    disabled={!isAdmin}
                    value={gpsIntervalSeconds}
                    onChange={(e) => setGpsIntervalSeconds(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs disabled:bg-slate-50"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    من 15 إلى 600 ثانية (الافتراضي 30). لا يُسجَّل نقطة جديدة إذا لم يتحرك المندوب أكثر من 20 مترًا.
                  </p>
                </div>
              </div>

              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 text-xs">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={requireGpsOnDelivery}
                  onChange={(e) => setRequireGpsOnDelivery(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <div>
                  <p className="font-semibold text-slate-900">إلزام توثيق إحداثيات GPS عند تسجيل التسليم أو التعذر</p>
                  <p className="mt-0.5 text-slate-500">
                    عند تفعيل هذا الخيار يُطلب من المندوب التقاط الموقع في نافذة تنفيذ التوصيل قبل الحفظ.
                  </p>
                </div>
              </label>

              {isAdmin && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingMaps}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{savingMaps ? 'جاري الحفظ...' : 'حفظ سياسة المواقع'}</span>
                  </button>
                </div>
              )}
            </form>
          )}

      {/* Subscription quotas are intentionally hidden: the product no longer sells plans or limits. */}
      {subscriptionSectionEnabled && !loading && subOverview && (
        <section
          aria-label="باقة الاشتراك والحدود والنطاقات وسجل الدعم"
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Crown className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                باقة الاشتراك والحدود والنطاقات وسجل الدعم
              </h2>
            </div>
            {subOverview.subscription && (
              <span className="font-mono-tabular text-xs font-semibold text-slate-800">
                {subOverview.subscription.plan_name_ar} ({subOverview.subscription.plan_code}) ·{' '}
                {subOverview.subscription.billing_cycle === 'annual' ? 'سنوي' : 'شهري'}
              </span>
            )}
          </div>

          {subOverview.subscription && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              {(
                [
                  {
                    label: 'الفروع النشطة',
                    used: subOverview.usage.active_branches,
                    max: subOverview.subscription.effective_max_branches,
                  },
                  {
                    label: 'حسابات المستخدمين',
                    used: subOverview.usage.active_users,
                    max: subOverview.subscription.effective_max_users,
                  },
                  {
                    label: 'المناديب النشطون',
                    used: subOverview.usage.active_couriers,
                    max: subOverview.subscription.effective_max_couriers,
                  },
                  {
                    label: 'شحنات الشهر الحالي',
                    used: subOverview.usage.month_shipments,
                    max: subOverview.subscription.effective_max_monthly_shipments,
                  },
                ] as const
              ).map((quota) => {
                const ratio = quota.max ? Math.min(1, quota.used / quota.max) : 0;
                const barWidthClass =
                  quota.max === null
                    ? 'w-1/4 bg-emerald-600'
                    : ratio >= 0.9
                      ? 'w-full bg-red-600'
                      : ratio >= 0.7
                        ? 'w-3/4 bg-amber-500'
                        : ratio >= 0.4
                          ? 'w-1/2 bg-slate-700'
                          : ratio > 0
                            ? 'w-1/4 bg-slate-700'
                            : 'w-0 bg-slate-300';
                return (
                  <div key={quota.label} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-700">{quota.label}</span>
                      <span className="font-mono-tabular font-bold text-slate-900">
                        {quota.max === null ? `${quota.used} / مفتوح` : `${quota.used} / ${quota.max}`}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full rounded-full ${barWidthClass}`} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Globe className="h-3.5 w-3.5 text-slate-700" />
                <span>النطاقات المربوطة بالشركة</span>
              </div>
              {subOverview.domains.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">لا توجد نطاقات مسجلة.</p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100 text-xs">
                  {subOverview.domains.map((dom) => (
                    <li key={dom.id} className="flex items-center justify-between py-2">
                      <div>
                        <span className="font-mono-tabular font-semibold text-slate-900" dir="ltr">
                          {dom.domain}
                        </span>
                        {dom.is_primary && (
                          <span className="mr-2 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-white">
                            رئيسي
                          </span>
                        )}
                      </div>
                      <span
                        className={`font-medium ${
                          dom.verification_status === 'verified' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {dom.verification_status === 'verified' ? 'تم التأكيد' : 'بانتظار التأكيد'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <ShieldCheck className="h-3.5 w-3.5 text-slate-700" />
                <span>سجل زيارات الدعم الفني المركزي</span>
              </div>
              {subOverview.support_sessions.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">لم يتم تسجيل أي دخول دعم فني لهذه الشركة.</p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100 text-xs">
                  {subOverview.support_sessions.map((ses) => (
                    <li key={ses.id} className="py-2">
                      <div className="flex items-center justify-between">
                        <span className="font-mono-tabular font-semibold text-slate-900">
                          {ses.support_username ?? 'فريق المنصة'}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-slate-500">
                          {formatDateTime(ses.created_at, tenant.default_timezone, tenant.default_locale)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-slate-600">{ses.reason}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}


      {/* Quick Links to Domain Policies */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <Settings2 className="h-4 w-4 text-slate-700" />
          <h2 className="text-sm font-semibold text-slate-900">روابط السياسات التشغيلية والمالية الأخرى</h2>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
          <Link
            to={`${basePath}/clients/registrations`}
            className="rounded-lg border border-slate-200 p-3 hover:bg-slate-50"
          >
            <p className="font-semibold text-slate-900">إعدادات تسجيل التجار الذاتي</p>
            <p className="mt-0.5 text-slate-500">تفعيل ومراجعة طلبات حسابات التجار</p>
          </Link>
          <Link
            to={`${basePath}/operations/delivery`}
            className="rounded-lg border border-slate-200 p-3 hover:bg-slate-50"
          >
            <p className="font-semibold text-slate-900">سياسة محاولات التوصيل و POD</p>
            <p className="mt-0.5 text-slate-500">الحد الأقصى للمحاولات ورسوم الإعادة</p>
          </Link>
          <Link
            to={`${basePath}/clients/settlements`}
            className="rounded-lg border border-slate-200 p-3 hover:bg-slate-50"
          >
            <p className="font-semibold text-slate-900">سياسة الاعتماد المالي المزدوج</p>
            <p className="mt-0.5 text-slate-500">تحديد متطلبات اعتماد المدير العام للتسويات</p>
          </Link>
        </div>
      </section>
      </>
      )}
    </div>
  );
}
