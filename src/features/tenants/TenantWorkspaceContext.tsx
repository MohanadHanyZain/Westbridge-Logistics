import {createContext, useContext} from 'react';
import type {TenantMembershipRecord, TenantRecord} from '@/types/tenant';
import type {PublicTenantBranding} from '@/types/tenantBranding';
import type {TenantCompanyProfile} from '@/types/companyProfile';

export interface TenantWorkspaceContextValue {
  readonly tenant: TenantRecord;
  readonly membership: TenantMembershipRecord;
  readonly isAdmin: boolean;
  readonly branchIds: readonly string[];
  readonly boundClientId: string | null;
  readonly boundCourierId?: string | null;
  readonly can: (permissionKey: string, branchId?: string | null) => boolean;
  /** Tenant branding loaded once by the shell (logo, colours, fonts). */
  readonly branding?: PublicTenantBranding | null;
  /** Official letterhead saved from التعريفات الأساسية → بيانات الشركة. */
  readonly companyProfile?: TenantCompanyProfile | null;
  readonly refreshCompanyProfile?: () => Promise<void>;
}

const TenantWorkspaceContext = createContext<TenantWorkspaceContextValue | null>(null);

export const TenantWorkspaceProvider = TenantWorkspaceContext.Provider;

export function useTenantWorkspace(): TenantWorkspaceContextValue {
  const ctx = useContext(TenantWorkspaceContext);
  if (!ctx) {
    throw new Error('useTenantWorkspace must be used inside TenantWorkspaceProvider');
  }
  return ctx;
}
