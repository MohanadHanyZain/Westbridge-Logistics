import {useCallback, useEffect, useMemo, useState} from 'react';
import {Link, Navigate, NavLink, Outlet, useLocation, useNavigate} from 'react-router-dom';
import type {LucideIcon} from 'lucide-react';
import {useTenantSlug} from '@/lib/tenant/TenantRuntimeContext';
import {applyCompanyDocumentMeta} from '@/lib/tenant/documentMeta';
import {applyTenantPwa} from '@/lib/pwa/tenantPwa';
import {buildTenantBasePath} from '@/config/brand';
import {isStorageModuleEnabled} from '@/config/features';
import {flushPushQueue} from '@/lib/pwa/push';
import {getMyTenantPermissions} from '@/features/security/securityService';
import {getClientById} from '@/features/clients/clientsService';
import {TenantWorkspaceProvider} from '@/features/tenants/TenantWorkspaceContext';
import {getTenantCompanyProfile} from '@/features/settings/companyProfileService';
import {useAuth} from '@/lib/auth';
import {hasEffectivePermission} from '@/lib/permissions';
import {AccountSubjectType} from '@/types/common';
import {translateUi, useLocale} from '@/lib/i18n';
import type {MyTenantPermissionsBundle} from '@/types/security';
import type {TenantCompanyProfile} from '@/types/companyProfile';
import {getUnreadNotificationsCount, subscribeToMessagingUpdates} from '@/features/messaging/messagingService';
import {
  getTenantBranding,
  normalizePublicBranding,
} from '@/features/tenants/brandingService';
import type {PublicTenantBranding} from '@/types/tenantBranding';
import {PageLoader} from '@/components/ui/LoadingState';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Banknote,
  BarChart3,
  Barcode,
  BellRing,
  BookOpen,
  Building2,
  ChevronDown,
  CircleUserRound,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Coins,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Map,
  MapPin,
  MapPinned,
  ChevronLeft,
  Menu,
  MessagesSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Package,
  PackageCheck,
  PackagePlus,
  ReceiptText,
  RotateCcw,
  Route,
  Scale,
  Search,
  Settings,
  Shield,
  Truck,
  Upload,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  Wallet,
  Webhook,
  X,
} from 'lucide-react';

interface SidebarLink {
  readonly to: string;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly end?: boolean;
}

interface SidebarGroup {
  readonly id: string;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly items: readonly SidebarLink[];
}

/** Single section that holds the current page. The sidebar is an accordion:
 *  only one section can be open at a time. Pages outside any section return null. */
function getActiveSection(pathname: string): string | null {
  if (pathname.includes('/finance/cashboxes') || pathname.includes('/definitions/')) return 'definitions';
  if (pathname.includes('/clients/settlements')) return 'clients';
  if (pathname.includes('/couriers/settlements')) return 'couriers';
  if (pathname.includes('/operations/pickup')) return 'operations';
  if (pathname.includes('/storage/pickups') || pathname.includes('/pickups')) return 'pickups';
  if (pathname.includes('/shipments')) return 'shipments';
  if (
    !pathname.includes('/operations/transfers') &&
    (pathname.includes('/operations/') || pathname.includes('/portal/pickups'))
  ) {
    return 'operations';
  }
  if (pathname.includes('/storage')) return 'storage';
  if (pathname.includes('/pricing') || pathname.includes('/clients')) return 'clients';
  if (pathname.includes('/couriers')) return 'couriers';
  if (pathname.includes('/finance') || pathname.includes('/portal/finance')) return 'finance';
  if (pathname.includes('/accounting') || pathname.includes('/reports')) return 'accounting';
  if (pathname.includes('/support')) return 'support';
  if (pathname.includes('/requests')) return 'requests';
  if (pathname.includes('/security')) return 'security';
  return null;
}

function initials(name: string): string {
  const clean = name.trim();
  if (!clean) return '؟';
  const parts = clean.split(/\s+/).slice(0, 2);
  return parts.map((part) => part.slice(0, 1)).join('');
}

function SidebarRow({
  item,
  depth = false,
  collapsed = false,
  onNavigate,
}: {
  readonly item: SidebarLink;
  readonly depth?: boolean;
  readonly collapsed?: boolean;
  readonly onNavigate: () => void;
}) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      aria-label={collapsed ? item.label : undefined}
      className={({isActive}) =>
        [
          'group relative flex items-center rounded-lg transition-colors duration-150',
          collapsed
            ? 'h-9 justify-center px-0'
            : depth
              ? 'px-2.5 py-1 text-[12px] leading-5'
              : 'gap-2.5 px-2.5 py-1.5 text-[12.5px] leading-5',
          isActive
            ? 'bg-[var(--color-primary-soft,#EEF3F8)] font-semibold text-[var(--color-primary,#1E3A5F)]'
            : 'font-medium text-[var(--color-text-secondary,#475569)] hover:bg-[#F1F5F9] hover:text-[#0F172A]',
        ].join(' ')
      }
    >
      {({isActive}) => (
        <>
          <span
            aria-hidden="true"
            className={`absolute inset-y-1 start-0 w-[3px] rounded-full bg-[var(--color-primary,#1E3A5F)] transition-opacity duration-150 ${
              isActive ? 'opacity-100' : 'opacity-0'
            }`}
          />
          {!depth || collapsed ? (
            <Icon
              strokeWidth={1.9}
              className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                isActive ? 'text-[var(--color-primary,#1E3A5F)]' : 'text-[var(--color-text-muted,#64748B)] group-hover:text-[#0F172A]'
              }`}
            />
          ) : null}
          {!collapsed ? <span className="truncate">{item.label}</span> : null}
        </>
      )}
    </NavLink>
  );
}

export function TenantAdminShellPage() {
  const companySlug = useTenantSlug();
  const location = useLocation();
  const navigate = useNavigate();
  const {memberships, profile, signOut} = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => typeof localStorage !== 'undefined' && localStorage.getItem('rakeez_sidebar_collapsed') === '1',
  );
  const [accountOpen, setAccountOpen] = useState(false);
  const [openSection, setOpenSection] = useState<string | null>(() => getActiveSection(location.pathname));
  const [clientStorageEnabled, setClientStorageEnabled] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(
    () => (typeof localStorage !== 'undefined' && localStorage.getItem('shipflow_theme') === 'dark' ? 'dark' : 'light'),
  );
  const [tenantBranding, setTenantBranding] = useState<PublicTenantBranding | null>(null);
  const [companyProfile, setCompanyProfile] = useState<TenantCompanyProfile | null>(null);
  const locale = useLocale();
  const t = (text: string) => translateUi(text, locale);
  const activeMembership = memberships.find(
    (m) => m.tenants?.slug === companySlug.trim().toLowerCase() && m.is_active,
  );
  const isCourierPortalPath = location.pathname.endsWith('/operations/courier-portal');
  const [permBundle, setPermBundle] = useState<MyTenantPermissionsBundle>({
    client_id: null,
    branch_ids: [],
    permissions: [],
  });
  const [permissionsLoading, setPermissionsLoading] = useState(
    () =>
      Boolean(activeMembership) &&
      (isCourierPortalPath ||
        (activeMembership?.role_key !== 'company_owner' &&
          activeMembership?.role_key !== 'company_admin')),
  );
  const [permissionsError, setPermissionsError] = useState<string | null>(null);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);

  useEffect(() => {
    if (!sidebarOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [sidebarOpen]);

  useEffect(() => {
    setSidebarOpen(false);
    setAccountOpen(false);
    const matched = getActiveSection(location.pathname);
    if (matched) setOpenSection(matched);
  }, [location.pathname]);

  // Make every table responsive on small screens, even tables that were not
  // marked with data-responsive-table and data-label attributes.
  useEffect(() => {
    const enhance = () => {
      document.querySelectorAll('.tenant-app-shell table:not([data-enhanced])').forEach((table) => {
        const headers = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent?.trim() ?? '');
        const rows = table.querySelectorAll('tbody tr');
        rows.forEach((row) => {
          Array.from(row.children).forEach((cell, index) => {
            if (cell instanceof HTMLTableCellElement && !cell.dataset.label) {
              cell.dataset.label = cell.colSpan > 1 ? '' : headers[index] ?? '';
            }
          });
        });
        if (headers.length > 0 && !table.hasAttribute('data-responsive-table')) {
          table.setAttribute('data-responsive-table', 'true');
        }
        table.setAttribute('data-enhanced', 'true');
      });
    };
    enhance();
    const root = document.querySelector('.tenant-app-shell main') ?? document.body;
    const timer = window.setTimeout(enhance, 400);
    const observer = new MutationObserver(() => {
      window.clearTimeout(timer);
      window.setTimeout(enhance, 150);
    });
    observer.observe(root, {childList: true, subtree: true});
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [location.pathname]);

  useEffect(() => {
    const syncTheme = () => {
      setTheme(localStorage.getItem('shipflow_theme') === 'dark' ? 'dark' : 'light');
    };
    window.addEventListener('shipflow-theme-change', syncTheme);
    return () => window.removeEventListener('shipflow-theme-change', syncTheme);
  }, []);

  const tenantId = activeMembership?.tenants?.id ?? null;

  useEffect(() => {
    applyCompanyDocumentMeta(
      companyProfile?.company_name || activeMembership?.tenants?.name,
      tenantBranding?.logo_path,
    );
  }, [companyProfile?.company_name, activeMembership?.tenants?.name, tenantBranding?.logo_path]);

  // Inside the app the manifest must stay the company one, so an install from
  // the browser menu never falls back to the platform name and logo.
  useEffect(() => {
    const name = companyProfile?.company_name || activeMembership?.tenants?.name;
    if (!name) return;
    applyTenantPwa({
      name,
      shortName: name.trim().slice(0, 12) || name,
      logoUrl: tenantBranding?.logo_path ?? null,
      startUrl: `${window.location.origin}${buildTenantBasePath(companySlug)}/login`,
      themeColor: tenantBranding?.primary_color ?? '#2876D2',
      backgroundColor: '#ffffff',
      slug: companySlug || undefined,
    });
  }, [
    companyProfile?.company_name,
    activeMembership?.tenants?.name,
    tenantBranding?.logo_path,
    tenantBranding?.primary_color,
    companySlug,
  ]);

  useEffect(() => {
    if (!tenantId) {
      setTenantBranding(null);
      return;
    }
    let cancelled = false;
    void getTenantBranding(tenantId)
      .then((branding) => {
        if (!cancelled) setTenantBranding(normalizePublicBranding(branding));
      })
      .catch(() => {
        if (!cancelled) setTenantBranding(normalizePublicBranding(null));
      });
    return () => {
      cancelled = true;
    };
  }, [tenantId]);

  const reloadCompanyProfile = useCallback(async () => {
    if (!tenantId) {
      setCompanyProfile(null);
      return;
    }
    const row = await getTenantCompanyProfile(tenantId).catch(() => null);
    setCompanyProfile(row);
  }, [tenantId]);

  useEffect(() => {
    void reloadCompanyProfile();
  }, [reloadCompanyProfile]);

  useEffect(() => {
    if (!tenantId) {
      setPermissionsLoading(false);
      return;
    }
    let cancelled = false;
    const hasAdminAccess =
      activeMembership?.account_subject_type === AccountSubjectType.STAFF &&
      (activeMembership.role_key === 'company_owner' || activeMembership.role_key === 'company_admin') &&
      !isCourierPortalPath;
    setPermissionsLoading(!hasAdminAccess);
    setPermissionsError(null);
    if (hasAdminAccess) {
      setPermBundle({client_id: null, branch_ids: [], permissions: []});
    } else {
      void (async () => {
        try {
          const bundle = await getMyTenantPermissions(tenantId);
          if (!cancelled) {
            setPermBundle(bundle);
          }
        } catch (error) {
          if (!cancelled) {
            setPermissionsError(error instanceof Error ? error.message : 'تعذر تحميل صلاحيات الحساب.');
          }
        } finally {
          if (!cancelled) setPermissionsLoading(false);
        }
      })();
    }

    const refreshUnread = () => {
      void getUnreadNotificationsCount(tenantId)
        .then((count) => {
          if (!cancelled) setUnreadNotifCount(count);
        })
        .catch(() => undefined);
    };

    refreshUnread();
    const unsubscribe = subscribeToMessagingUpdates(tenantId, activeMembership?.user_id, {
      onNotificationChanged: refreshUnread,
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [tenantId, activeMembership?.user_id, isCourierPortalPath]);

  // Drain the Web Push queue while someone has the app open, so a new
  // notification reaches the device even when no cron job runs. This effect
  // stays above the early returns below, or the hook order breaks.
  useEffect(() => {
    void flushPushQueue();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void flushPushQueue();
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(onVisible, 60000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, []);

  const roleKey = activeMembership?.role_key ?? '';
  const isCourierAccount =
    activeMembership?.account_subject_type === AccountSubjectType.COURIER ||
    roleKey === 'delivery_agent' ||
    Boolean(permBundle.courier_id);
  const isClientAccount =
    activeMembership?.account_subject_type === AccountSubjectType.CLIENT ||
    Boolean(permBundle.client_id);
  const isAdmin =
    !isCourierAccount &&
    !isClientAccount &&
    activeMembership?.account_subject_type === AccountSubjectType.STAFF &&
    (roleKey === 'company_owner' || roleKey === 'company_admin');

  const toggleSection = (section: string) => {
    // Accordion behaviour: opening a section closes every other section.
    setOpenSection((current) => (current === section ? null : section));
  };

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((current) => {
      const next = !current;
      try {
        localStorage.setItem('rakeez_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // Storage can be blocked in private mode; the session state still works.
      }
      return next;
    });
  };

  useEffect(() => {
    if (!isClientAccount || !tenantId) {
      setClientStorageEnabled(false);
      return;
    }
    let cancelled = false;
    const clientId = permBundle.client_id;
    if (!clientId) {
      setClientStorageEnabled(false);
      return;
    }
    void getClientById(tenantId, clientId)
      .then((client) => {
        if (!cancelled) setClientStorageEnabled(Boolean(client?.storage_enabled));
      })
      .catch(() => {
        if (!cancelled) setClientStorageEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isClientAccount, tenantId, permBundle.client_id]);

  const can = useCallback(
    (permissionKey: string, branchId?: string | null) => {
      if (isAdmin) return true;
      return hasEffectivePermission(
        isCourierAccount || isClientAccount ? '' : roleKey,
        permBundle.permissions,
        permissionKey,
        permBundle.branch_ids,
        branchId,
      );
    },
    [isAdmin, isCourierAccount, isClientAccount, roleKey, permBundle.permissions, permBundle.branch_ids],
  );

  const workspaceValue = useMemo(() => {
    if (!activeMembership || !activeMembership.tenants) return null;
    return {
      tenant: activeMembership.tenants,
      membership: activeMembership,
      isAdmin,
      branchIds: permBundle.branch_ids,
      boundClientId: permBundle.client_id,
      boundCourierId: permBundle.courier_id ?? null,
      can,
      branding: tenantBranding,
      companyProfile,
      refreshCompanyProfile: reloadCompanyProfile,
    };
  }, [activeMembership, isAdmin, permBundle.branch_ids, permBundle.client_id, permBundle.courier_id, can, tenantBranding, companyProfile, reloadCompanyProfile]);

  if (!activeMembership || !activeMembership.tenants || !workspaceValue) {
    return null;
  }
  if (permissionsLoading) {
    return <PageLoader label={t('جارٍ تحميل صلاحيات الحساب')} />;
  }
  if (permissionsError) {
    return (
      <div role="alert" className="m-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        تعذر تحميل صلاحيات الحساب: {permissionsError}
      </div>
    );
  }
  if (isCourierAccount && isClientAccount) {
    return (
      <div role="alert" className="m-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        تعذر تحديد نوع الحساب المرتبط. تواصل مع إدارة الشركة لتصحيح ربط الحساب.
      </div>
    );
  }

  const tenant = activeMembership.tenants;
  const basePath = `${buildTenantBasePath(tenant.slug)}/app`;

  const definitionLinks: SidebarLink[] = [
    {to: `${basePath}/definitions/company`, label: 'بيانات الشركة', icon: Building2},
    {to: `${basePath}/definitions/branches`, label: 'الفروع', icon: Building2},
    {to: `${basePath}/definitions/geography`, label: 'الأقاليم والمناطق', icon: Map},
    {to: `${basePath}/definitions/services`, label: 'خدمات الشحن', icon: Package},
    {to: `${basePath}/definitions/exceptions`, label: 'أسباب التعذر والإرجاع', icon: AlertTriangle},
    {to: `${basePath}/definitions/cashboxes`, label: 'الخزائن وأمناؤها', icon: Wallet},
    {to: `${basePath}/finance/cashboxes`, label: 'إدارة الخزائن والحركات', icon: Banknote},
    {to: `${basePath}/definitions/accounting-refs`, label: 'الحركات واليوميات والحسابات', icon: BookOpen},
  ];

  const clientLinks: SidebarLink[] = [
    {to: `${basePath}/clients`, label: 'قائمة العملاء', icon: Users, end: true},
    {to: `${basePath}/clients/new`, label: 'إنشاء عميل', icon: UserPlus, end: true},
    {to: `${basePath}/clients/registrations`, label: 'الحسابات المسجلة', icon: UserCheck, end: true},
    {to: `${basePath}/pricing/price-lists`, label: 'قوائم أسعار الشحن', icon: ReceiptText},
    {to: `${basePath}/pricing/calculator`, label: 'حاسبة الأسعار', icon: Coins},
    {to: `${basePath}/clients/settlements`, label: 'قيد التسوية مع العملاء', icon: FileSpreadsheet, end: true},
  ];

  const courierPortalPath = `${basePath}/operations/courier-portal`;
  const allowedClientPath =
    location.pathname === basePath ||
    location.pathname.startsWith(`${basePath}/shipments`) ||
    location.pathname.startsWith(`${basePath}/portal/`) ||
    location.pathname.startsWith(`${basePath}/reports`) ||
    location.pathname.startsWith(`${basePath}/messaging`) ||
    location.pathname.startsWith(`${basePath}/notifications`) ||
    location.pathname === `${basePath}/security/integrations` ||
    location.pathname === `${basePath}/settings`;

  if (
    isCourierAccount &&
    location.pathname !== courierPortalPath &&
    location.pathname !== `${basePath}/messaging` &&
    location.pathname !== `${basePath}/notifications` &&
    location.pathname !== `${basePath}/settings`
  ) {
    return <Navigate to={courierPortalPath} replace />;
  }
  if (!isCourierAccount && location.pathname === courierPortalPath) {
    return <Navigate to={basePath} replace />;
  }
  if (isClientAccount && !allowedClientPath) {
    return <Navigate to={basePath} replace />;
  }
  if (isClientAccount && location.pathname.startsWith(`${basePath}/portal/storage`) && !clientStorageEnabled) {
    return <Navigate to={basePath} replace />;
  }
  if (!isClientAccount && location.pathname.startsWith(`${basePath}/portal/`)) {
    return <Navigate to={basePath} replace />;
  }

  const shipmentLinks: SidebarLink[] = [
    {to: `${basePath}/shipments`, label: 'قائمة الشحنات', icon: Package, end: true},
    {to: `${basePath}/shipments/new`, label: 'إنشاء شحنة', icon: PackagePlus, end: true},
    {to: `${basePath}/shipments/import`, label: 'استيراد Excel', icon: Upload, end: true},
    {to: `${basePath}/shipments/warehouse`, label: 'شحنات في المخزون', icon: PackageCheck, end: true},
    {to: `${basePath}/shipments/out-for-delivery`, label: 'الشحنات قيد التوصيل', icon: Truck, end: true},
    {to: `${basePath}/shipments/rescheduled`, label: 'انتظار إعادة التوصيل', icon: Clock, end: true},
    {to: `${basePath}/shipments/returns`, label: 'المرتجعات والمتعثرة', icon: RotateCcw, end: true},
    {to: `${basePath}/shipments/tracking`, label: 'الباركود والتتبع', icon: Barcode, end: true},
    {to: `${basePath}/shipments/intake`, label: 'استلام الشحنات غير المسلمة', icon: PackageCheck, end: true},
  ];

  const pickupLinks: SidebarLink[] = [
    {to: `${basePath}/pickups`, label: 'طلبات الالتقاط', icon: ClipboardList, end: true},
  ];

  const operationLinks: SidebarLink[] = [
    {to: `${basePath}/operations/pickup`, label: 'قوائم الالتقاط', icon: ClipboardList, end: true},
    {to: `${basePath}/operations/warehouse`, label: 'قوائم الاستلام بالمخزن', icon: PackageCheck, end: true},
    {to: `${basePath}/operations/delivery`, label: 'قوائم التوصيل', icon: Truck, end: true},
    {to: `${basePath}/operations/redelivery`, label: 'قوائم إعادة التوصيل', icon: Clock, end: true},
    {to: `${basePath}/operations/returns`, label: 'قوائم المرتجعات', icon: RotateCcw, end: true},
    {to: `${basePath}/operations/returns/delivery`, label: 'قوائم توصيل المرتجعات', icon: Truck, end: true},
    {to: `${basePath}/operations/returns/handover`, label: 'قوائم تسليم المرتجعات', icon: PackageCheck, end: true},
  ];

  const supportLinks: SidebarLink[] = [
    {to: `${basePath}/support/tickets`, label: 'الشكاوي', icon: MessagesSquare, end: true},
    {to: `${basePath}/support/departments`, label: 'أقسام الدعم', icon: ClipboardList, end: true},
    {to: `${basePath}/support/teams`, label: 'فريق الدعم', icon: UserCheck, end: true},
  ];

  const requestLinks: SidebarLink[] = [
    {to: `${basePath}/requests/settlements`, label: 'طلبات التسوية المالية', icon: Banknote, end: true},
    {to: `${basePath}/requests/returns`, label: 'طلبات المرتجعات', icon: RotateCcw, end: true},
    {to: `${basePath}/requests/packaging`, label: 'طلبات التغليف', icon: PackagePlus, end: true},
  ];

  const securityLinks: SidebarLink[] = [
    {to: `${basePath}/security/users`, label: 'المستخدمون', icon: UserCog},
    {to: `${basePath}/security/roles`, label: 'الأدوار والصلاحيات', icon: KeyRound},
    {to: `${basePath}/security/sessions`, label: 'سجل الدخول والجلسات', icon: Activity},
    {to: `${basePath}/security/integrations`, label: 'رموز API والتكاملات', icon: Webhook},
  ];

  const courierLinks: SidebarLink[] = [
    {to: `${basePath}/couriers`, label: 'قائمة المندوبين', icon: Truck, end: true},
    {to: `${basePath}/couriers/new`, label: 'إنشاء مندوب', icon: UserPlus, end: true},
    {to: `${basePath}/couriers/commissions`, label: 'قوائم عمولات المندوبين', icon: Coins, end: true},
    {to: `${basePath}/couriers/routes`, label: 'خطوط سير المندوبين', icon: Route, end: true},
    {to: `${basePath}/couriers/settlements`, label: 'قيد التسوية مع المندوبين', icon: FileSpreadsheet, end: true},
    {to: `${basePath}/couriers/movements`, label: 'تحركات مندوب الشحن', icon: MapPinned, end: true},
  ];

  const financeLinks: SidebarLink[] = [
    {to: `${basePath}/finance/collections`, label: 'التحصيل من المندوبين', icon: Coins, end: true},
    {to: `${basePath}/finance/prepaid-collections`, label: 'تحصيل الشحنات المسددة مسبقًا', icon: ReceiptText, end: true},
    {to: `${basePath}/clients/settlements`, label: 'سداد مستحقات العملاء', icon: FileSpreadsheet, end: true},
    {to: `${basePath}/couriers/settlements`, label: 'سداد عمولة المندوبين', icon: Banknote, end: true},
    {to: `${basePath}/finance/cashboxes`, label: 'الخزائن والحركات المالية', icon: Wallet, end: true},
  ];

  const storageLinks: SidebarLink[] = [
    {to: `${basePath}/storage/products`, label: 'قائمة المنتجات', icon: Package, end: true},
    {to: `${basePath}/storage/receipts`, label: 'أذون استلام المنتجات', icon: PackageCheck, end: true},
    {to: `${basePath}/storage/movements`, label: 'حركات المنتجات', icon: ClipboardList, end: true},
    {to: `${basePath}/storage/returns`, label: 'إرجاع منتجات للعميل', icon: RotateCcw, end: true},
    {to: `${basePath}/storage/transfers-out`, label: 'تحويل منتجات لفرع آخر', icon: ArrowLeftRight, end: true},
    {to: `${basePath}/storage/transfers-in`, label: 'استلام منتجات من فرع آخر', icon: PackageCheck, end: true},
    {to: `${basePath}/storage/discharge`, label: 'تفريغ محتوى الشحنات', icon: Package, end: true},
    {to: `${basePath}/storage/stocktake`, label: 'جرد المخزن', icon: ClipboardCheck, end: true},
    {to: `${basePath}/storage/pickups`, label: 'قائمة طلبات الالتقاط', icon: ClipboardList, end: true},
  ];

  const accountingLinks: SidebarLink[] = [
    {to: `${basePath}/accounting/chart-of-accounts`, label: 'دليل الحسابات', icon: BookOpen, end: true},
    {to: `${basePath}/accounting/trial-balance`, label: 'حساب الأستاذ العام', icon: Scale, end: true},
    {to: `${basePath}/accounting/account-statement`, label: 'كشف حساب', icon: FileSpreadsheet, end: true},
    {to: `${basePath}/accounting/journal-entries`, label: 'قيود اليومية', icon: ReceiptText, end: true},
    {to: `${basePath}/reports`, label: 'التقارير التنفيذية', icon: BarChart3, end: true},
  ];

  const clientShipmentLinks: SidebarLink[] = [
    {to: `${basePath}/portal/shipments`, label: 'شحناتي', icon: Package, end: true},
    ...(can('shipments.create')
      ? [{to: `${basePath}/shipments/new`, label: 'إنشاء شحنة جديدة', icon: PackagePlus, end: true}]
      : []),
    {to: `${basePath}/portal/tracking`, label: 'تتبع شحنة', icon: Barcode, end: true},
    {to: `${basePath}/portal/search`, label: 'البحث والاستعلام', icon: Search, end: true},
  ];

  const isStaffAdmin = !isClientAccount && !isCourierAccount;

  const homeLink: SidebarLink | null = isClientAccount
    ? {to: basePath, label: t('بوابة العميل'), icon: LayoutDashboard, end: true}
    : isCourierAccount
      ? {to: courierPortalPath, label: t('بوابة المندوب'), icon: Truck}
      : {to: basePath, label: t('لوحة التحكم'), icon: LayoutDashboard, end: true};

  const groups: SidebarGroup[] = isClientAccount
    ? [
        {id: 'shipments', label: 'الشحنات', icon: Package, items: clientShipmentLinks},
        {
          id: 'pickups',
          label: 'طلبات الالتقاط',
          icon: ClipboardList,
          items: [{to: `${basePath}/portal/pickups`, label: 'طلبات الالتقاط والعناوين', icon: Truck, end: true}],
        },
        ...(isStorageModuleEnabled && clientStorageEnabled
          ? [
              {
                id: 'storage',
                label: 'التخزين',
                icon: Package,
                items: [{to: `${basePath}/portal/storage`, label: 'منتجاتي وطلبات الالتقاط', icon: Package, end: true}],
              },
            ]
          : []),
        {
          id: 'support',
          label: 'الدعم الفني',
          icon: MessagesSquare,
          items: [{to: `${basePath}/portal/support`, label: 'الشكاوي', icon: MessagesSquare, end: true}],
        },
        {
          id: 'requests',
          label: 'طلبات العملاء',
          icon: ClipboardList,
          items: [{to: `${basePath}/portal/requests`, label: 'التسوية والمرتجعات والتغليف', icon: ClipboardList, end: true}],
        },
        {
          id: 'finance',
          label: 'التفاصيل المالية',
          icon: FileSpreadsheet,
          items: [{to: `${basePath}/portal/finance`, label: 'قيد التسوية وكشف الحساب', icon: FileSpreadsheet, end: true}],
        },
        {
          id: 'security',
          label: 'التكاملات',
          icon: Webhook,
          items: [{to: `${basePath}/security/integrations`, label: 'رموز API والتكاملات', icon: Webhook, end: true}],
        },
      ]
    : isCourierAccount
      ? [
          {
            id: 'operations',
            label: 'العمليات اليومية',
            icon: ClipboardList,
            items: [{to: courierPortalPath, label: 'الشحنات والمهام', icon: Package, end: true}],
          },
        ]
      : [
          {id: 'shipments', label: 'الشحنات', icon: Package, items: shipmentLinks},
          {id: 'pickups', label: 'طلبات الالتقاط', icon: ClipboardList, items: pickupLinks},
          {id: 'operations', label: 'العمليات اليومية', icon: ClipboardList, items: operationLinks},
          {id: 'finance', label: 'العمليات المالية', icon: Wallet, items: financeLinks},
          {id: 'clients', label: 'العملاء', icon: Users, items: clientLinks},
          {id: 'couriers', label: 'مندوبو التوصيل', icon: MapPin, items: courierLinks},
          {id: 'accounting', label: 'الحسابات', icon: Scale, items: accountingLinks},
          ...(isStorageModuleEnabled
            ? [{id: 'storage', label: 'التخزين', icon: Package, items: storageLinks}]
            : []),
          {id: 'support', label: 'الدعم الفني', icon: MessagesSquare, items: supportLinks},
          {id: 'requests', label: 'طلبات العملاء', icon: ClipboardList, items: requestLinks},
          {id: 'definitions', label: 'التعريفات الأساسية', icon: Building2, items: definitionLinks},
          ...(isStaffAdmin ? [{id: 'security', label: 'الأمان', icon: Shield, items: securityLinks}] : []),
        ];

  const roleLabel = isClientAccount ? 'بوابة العميل' : isCourierAccount ? 'بوابة المندوب' : 'لوحة الشركة';

  // Breadcrumbs derived from the live navigation tree, so they always match routes.
  const breadcrumbs = (() => {
    const crumbs: {label: string; to?: string}[] = [{label: roleLabel, to: basePath}];
    const relative = location.pathname.startsWith(basePath)
      ? location.pathname.slice(basePath.length) || '/'
      : '/';
    type Candidate = {rel: string; group: string | null; label: string; to: string};
    const candidates: Candidate[] = [];
    for (const group of groups) {
      for (const item of group.items) {
        const rel = item.to.startsWith(basePath) ? item.to.slice(basePath.length) : item.to;
        if (rel && !rel.includes(':')) {
          candidates.push({rel, group: t(group.label), label: t(item.label), to: item.to});
        }
      }
    }
    candidates.push(
      {rel: '/operations/transfers', group: t('العمليات اليومية'), label: t('النقل بين الفروع'), to: `${basePath}/operations/transfers`},
      {rel: '/settings', group: null, label: t('الإعدادات'), to: `${basePath}/settings`},
    );
    let best: Candidate | null = null;
    for (const candidate of candidates) {
      if (relative === candidate.rel || relative.startsWith(`${candidate.rel}/`)) {
        if (!best || candidate.rel.length > best.rel.length) best = candidate;
      }
    }
    if (!best) return crumbs;
    if (best.group) crumbs.push({label: best.group});
    if (relative === best.rel) {
      crumbs.push({label: best.label});
    } else {
      crumbs.push({label: best.label, to: best.to});
      crumbs.push({label: t('التفاصيل')});
    }
    return crumbs;
  })();
  const displayName = profile?.display_name?.trim() || activeMembership.username;
  const avatar = profile?.avatar_path ?? null;

  const avatarMark = (size = 'h-9 w-9') =>
    avatar ? (
      <img src={avatar} alt={displayName} className={`${size} shrink-0 rounded-full object-cover`} />
    ) : (
      <span
        className={`${size} flex shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white`}
        style={{backgroundColor: 'var(--tenant-brand, #1E3A5F)'}}
      >
        {initials(displayName)}
      </span>
    );

  const renderSidebar = (onNavigate: () => void, collapsed = false) => (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--color-bg-surface,#FFFFFF)]">
      <div
        className={`flex h-14 shrink-0 items-center border-b border-[var(--color-border,#E2E8F0)] ${
          collapsed ? 'justify-center px-2' : 'px-4'
        }`}
      >
        <Link
          to={basePath}
          title={collapsed ? tenant.name : undefined}
          aria-label={collapsed ? tenant.name : undefined}
          className="flex min-w-0 items-center gap-2.5"
        >
          {tenantBranding?.logo_path ? (
            <img
              src={tenantBranding.logo_path}
              alt={tenant.name}
              className={`${collapsed ? 'h-8 w-8' : 'h-8 w-auto max-w-24'} object-contain`}
            />
          ) : (
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-black text-white"
              style={{backgroundColor: 'var(--color-primary, #1E3A5F)'}}
            >
              {tenant.name.slice(0, 2).toUpperCase()}
            </span>
          )}
          {!collapsed ? (
            <span className="min-w-0">
              <span className="block truncate text-[13.5px] font-semibold text-[var(--color-text-primary,#0F172A)]">{tenant.name}</span>
              <span className="block truncate text-[11px] font-medium text-[var(--color-text-muted,#64748B)]">{roleLabel}</span>
            </span>
          ) : null}
        </Link>
      </div>

      <nav
        aria-label={
          isClientAccount
            ? 'القائمة الجانبية لبوابة العميل'
            : isCourierAccount
              ? 'القائمة الجانبية للمندوب'
              : 'القائمة الجانبية للشركة'
        }
        className="app-sidebar-nav app-sidebar-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 py-1"
      >
        <div className="space-y-0.5">
          {homeLink ? <SidebarRow item={homeLink} collapsed={collapsed} onNavigate={onNavigate} /> : null}

          {groups.map((group) => {
            const isOpen = !collapsed && openSection === group.id;
            const GroupIcon = group.icon;
            const groupLabel = t(group.label);
            return (
              <div key={group.id} className="app-sidebar-group">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  title={collapsed ? groupLabel : undefined}
                  aria-label={collapsed ? groupLabel : undefined}
                  onClick={() => {
                    if (collapsed) {
                      setSidebarCollapsed(false);
                      setOpenSection(group.id);
                    } else {
                      toggleSection(group.id);
                    }
                  }}
                  className={`flex w-full items-center rounded-lg text-[13px] font-medium leading-5 transition-colors ${
                    collapsed
                      ? 'h-9 justify-center px-0'
                      : 'justify-between gap-2 px-2.5 py-1.5'
                  } ${
                    isOpen
                      ? 'bg-[var(--color-primary-soft,#EEF3F8)] font-semibold text-[var(--color-primary,#1E3A5F)]'
                      : 'text-[var(--color-text-secondary,#475569)] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                  }`}
                >
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <GroupIcon
                      strokeWidth={1.9}
                      className={`h-[17px] w-[17px] shrink-0 ${
                        isOpen
                          ? 'text-[var(--color-primary,#1E3A5F)]'
                          : 'text-[var(--color-text-muted,#64748B)]'
                      }`}
                    />
                    {!collapsed ? <span className="truncate">{groupLabel}</span> : null}
                  </span>
                  {!collapsed ? (
                    <ChevronDown
                      strokeWidth={2}
                      className={`h-3.5 w-3.5 shrink-0 text-[var(--color-text-muted,#64748B)] transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[var(--color-primary,#1E3A5F)]' : ''
                      }`}
                    />
                  ) : null}
                </button>

                {isOpen ? (
                  <div className="ms-2 space-y-px border-s border-[var(--color-border,#E2E8F0)] ps-2">
                    {group.items.map((item) => (
                      <SidebarRow
                        key={`${group.id}-${item.to}-${item.label}`}
                        item={{...item, label: t(item.label)}}
                        depth
                        onNavigate={onNavigate}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}

          {!isClientAccount && !isCourierAccount ? (
            <SidebarRow
              item={{
                to: `${basePath}/operations/transfers`,
                label: t('النقل بين الفروع'),
                icon: ArrowLeftRight,
                end: true,
              }}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          ) : null}

          <div className="pt-0.5">
            <SidebarRow
              item={{
                to: `${basePath}/settings`,
                label: t('الإعدادات'),
                icon: Settings,
                end: true,
              }}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          </div>
        </div>
      </nav>

      <div className="hidden shrink-0 border-t border-[var(--color-border,#E2E8F0)] p-2 lg:block">
        <button
          type="button"
          onClick={toggleSidebarCollapsed}
          title={collapsed ? 'توسيع القائمة' : 'طي القائمة'}
          aria-label={collapsed ? 'توسيع القائمة' : 'طي القائمة'}
          className={`flex h-9 w-full items-center rounded-lg text-[13px] font-medium text-[var(--color-text-secondary,#475569)] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] ${
            collapsed ? 'justify-center px-0' : 'gap-2 px-2.5'
          }`}
        >
          {collapsed ? (
            <PanelLeftOpen strokeWidth={1.9} className="h-[17px] w-[17px]" />
          ) : (
            <>
              <PanelLeftClose strokeWidth={1.9} className="h-[17px] w-[17px]" />
              <span>طي القائمة</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  const iconButtonClass =
    'relative flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-[var(--tenant-brand)]';

  const handleSignOut = async () => {
    await signOut();
    navigate('/', {replace: true});
  };

  if (tenant.status === 'suspended') {
    return (
      <div dir="rtl" className="flex min-h-screen items-center justify-center bg-[#F3F6FA] px-4 py-12">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm">
          <img src="/assets/rakeez-wordmark.png" alt="ركيز" className="mx-auto h-12 w-auto max-w-56 object-contain" />
          <div className="mx-auto mt-5 flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-amber-700">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-7 w-7" aria-hidden="true">
              <path d="M12 9v4" strokeLinecap="round" />
              <path d="M12 17h.01" strokeLinecap="round" />
              <path d="M10.3 3.9 2.4 17.5A1.9 1.9 0 0 0 4 20.4h16a1.9 1.9 0 0 0 1.6-2.9L13.7 3.9a1.9 1.9 0 0 0-3.4 0Z" strokeLinejoin="round" />
            </svg>
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900">خدمة «{tenant.name}» متوقفة مؤقتًا</h1>
          <p className="mt-3 text-sm leading-8 text-slate-600">
            نعتذر عن إيقاف الخدمة لحين تجديد اشتراك المنظومة. بعد تجديد الاشتراك تعود الخدمة
            إلى العمل تلقائيًا دون فقدان أي بيانات.
          </p>
          <p className="mt-2 text-sm leading-8 text-slate-600">
            لتجديد الاشتراك، تواصل مع فريق ركيز عبر واتساب:
          </p>
          <a
            href="https://wa.me/201016987179"
            target="_blank"
            rel="noreferrer"
            className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-[#2876D2] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#174A9C]"
          >
            تجديد الاشتراك
          </a>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="mt-3 block w-full text-xs font-semibold text-slate-500 underline underline-offset-4 hover:text-slate-800"
          >
            تسجيل الخروج
          </button>
        </div>
      </div>
    );
  }

  return (
    <TenantWorkspaceProvider value={workspaceValue}>
      <div
        data-app-theme={theme}
        className="tenant-app-shell flex min-h-screen text-slate-900"
      >
        <aside
          className={`sticky top-0 hidden h-screen shrink-0 overflow-hidden border-s border-[var(--color-border,#E2E8F0)] bg-[var(--color-bg-surface,#FFFFFF)] transition-[width] duration-200 lg:block print:hidden ${
            sidebarCollapsed ? 'w-[68px]' : 'w-[260px]'
          }`}
        >
          {renderSidebar(() => setSidebarOpen(false), sidebarCollapsed)}
        </aside>

        {sidebarOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden print:hidden">
            <div className="w-[280px] shrink-0 border-s border-[var(--color-border,#E2E8F0)] bg-white shadow-xl">{renderSidebar(() => setSidebarOpen(false), false)}</div>
            <button
              type="button"
              aria-label="إغلاق القائمة"
              onClick={() => setSidebarOpen(false)}
              className="flex-1 bg-slate-900/40"
            />
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur print:hidden">
            <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-2">
                <button
                  type="button"
                  aria-label="فتح القائمة الجانبية"
                  onClick={() => setSidebarOpen((prev) => !prev)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 lg:hidden"
                >
                  {sidebarOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
                </button>
                <Link to={basePath} className="flex min-w-0 items-center gap-2 lg:hidden">
                  {tenantBranding?.logo_path ? (
                    <img src={tenantBranding.logo_path} alt="" className="h-7 w-auto max-w-16 object-contain" />
                  ) : null}
                  <span className="min-w-0">
                    <span className="block max-w-40 truncate text-[13px] font-extrabold text-slate-900">{tenant.name}</span>
                    <span className="block text-[10px] font-semibold text-slate-400">{roleLabel}</span>
                  </span>
                </Link>
              </div>

              <div className="relative ms-auto flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => setAccountOpen((open) => !open)}
                  aria-label={t('حسابي')}
                  aria-expanded={accountOpen}
                  className="relative ms-1 flex items-center gap-2 rounded-full py-0.5 pe-1 ps-2.5 hover:bg-slate-100"
                >
                  <span className="hidden text-right sm:block">
                    <span className="block max-w-28 truncate text-[11.5px] font-bold text-slate-800">{displayName}</span>
                    <span className="block text-[10px] font-semibold text-slate-400">{roleLabel}</span>
                  </span>
                  {avatarMark('h-8 w-8')}
                </button>

                <Link to={`${basePath}/messaging`} aria-label={t('الرسائل والمحادثات')} className={iconButtonClass}>
                  <MessagesSquare strokeWidth={1.9} className="h-[18px] w-[18px]" />
                </Link>
                <Link
                  to={`${basePath}/notifications`}
                  aria-label={unreadNotifCount > 0 ? `${t('الإشعارات')} · ${unreadNotifCount}` : t('الإشعارات')}
                  className={iconButtonClass}
                >
                  <BellRing strokeWidth={1.9} className="h-[18px] w-[18px]" />
                  {unreadNotifCount > 0 && (
                    <span className="absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--tenant-brand)] px-1 text-[9px] font-bold text-white">
                      {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                    </span>
                  )}
                </Link>

                {accountOpen && (
                  <>
                    <button
                      type="button"
                      aria-label="إغلاق قائمة الحساب"
                      onClick={() => setAccountOpen(false)}
                      className="fixed inset-0 z-40 cursor-default"
                    />
                    <div className="absolute end-0 top-12 z-50 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_20px_50px_-24px_rgba(32,43,60,.45)]">
                      <div className="flex items-center gap-3 border-b border-slate-100 bg-[#F3F6FA] px-4 py-3.5">
                        {avatarMark('h-11 w-11')}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">{displayName}</p>
                          <p className="truncate text-[11px] font-semibold text-slate-500">{roleLabel}</p>
                          <p className="truncate text-[10.5px] text-slate-400">{activeMembership.username}</p>
                        </div>
                      </div>
                      <div className="p-1.5">
                        <Link
                          to={`${basePath}/settings`}
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50 hover:text-[var(--tenant-brand)]"
                        >
                          <CircleUserRound className="h-4 w-4 text-slate-400" />
                          الإعدادات
                        </Link>
                        <Link
                          to={`${basePath}/messaging`}
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50 hover:text-[var(--tenant-brand)]"
                        >
                          <MessagesSquare className="h-4 w-4 text-slate-400" />
                          الرسائل
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleSignOut()}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] font-semibold text-red-600 hover:bg-red-50"
                        >
                          <LogOut className="h-4 w-4" />
                          تسجيل الخروج
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </header>

          <nav aria-label="مسار التنقل" className="border-b border-[var(--color-border,#E2E8F0)] bg-[var(--color-bg-surface,#FFFFFF)] print:hidden">
            <ol className="mx-auto flex w-full max-w-[1600px] items-center gap-1.5 overflow-x-auto px-4 py-2 text-[12px] text-[var(--color-text-muted,#64748B)] sm:px-5 lg:px-6">
              {breadcrumbs.map((crumb, index) => {
                const isLast = index === breadcrumbs.length - 1;
                return (
                  <li key={`${crumb.label}-${index}`} className="inline-flex shrink-0 items-center gap-1.5">
                    {index > 0 ? <ChevronLeft className="h-3 w-3 text-slate-400" aria-hidden="true" /> : null}
                    {crumb.to && !isLast ? (
                      <Link to={crumb.to} className="font-medium hover:text-[var(--color-primary,#1E3A5F)] hover:underline">
                        {crumb.label}
                      </Link>
                    ) : (
                      <span aria-current={isLast ? 'page' : undefined} className={isLast ? 'font-semibold text-[var(--color-text-primary,#0F172A)]' : 'font-medium'}>
                        {crumb.label}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>

          <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-5 sm:px-5 sm:py-6 lg:px-6">
            <Outlet />
          </main>

          {companyProfile?.hide_platform_footer === true ? null : (
            <footer className="border-t border-slate-200 px-4 py-3 text-center print:hidden">
              <p className="text-[10.5px] font-bold text-slate-400">تطوير شركة ركيز Rakeez 2026</p>
            </footer>
          )}
        </div>
      </div>
    </TenantWorkspaceProvider>
  );
}
