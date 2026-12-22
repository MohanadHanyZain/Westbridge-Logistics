export interface SupportDepartmentRecord {
  readonly id: string;
  readonly tenant_id: string;
  readonly code: string;
  readonly name: string;
  readonly is_active: boolean;
  readonly ticket_count?: number;
  readonly created_at: string;
}

export interface SupportTeamMember {
  readonly user_id: string;
  readonly display_name: string;
}

export interface SupportTeamRecord {
  readonly id: string;
  readonly tenant_id: string;
  readonly code: string;
  readonly name: string;
  readonly is_active: boolean;
  readonly members: readonly SupportTeamMember[];
  readonly department_ids: readonly string[];
  readonly department_names: readonly string[];
  readonly created_at: string;
}

export type SupportTicketStatus = 'new' | 'in_progress' | 'closed';

export const SUPPORT_TICKET_STATUS_LABELS: Record<SupportTicketStatus, string> = {
  new: 'جديدة',
  in_progress: 'قيد المعالجة',
  closed: 'مغلقة',
};

export interface SupportTicketRecord {
  readonly id: string;
  readonly tenant_id: string;
  readonly code: string;
  readonly client_id: string;
  readonly client_name: string | null;
  readonly department_id: string | null;
  readonly department_name: string | null;
  readonly subject: string;
  readonly description: string;
  readonly attachment_path: string | null;
  readonly status: SupportTicketStatus;
  readonly assigned_user_id: string | null;
  readonly assigned_name: string | null;
  readonly created_by_name: string | null;
  readonly created_at: string;
  readonly updated_at: string;
  readonly closed_at: string | null;
  readonly comment_count?: number;
}

export interface SupportTicketCommentRecord {
  readonly id: string;
  readonly ticket_id: string;
  readonly user_id: string | null;
  readonly author_name: string;
  readonly body: string;
  readonly is_internal: boolean;
  readonly created_at: string;
}

export type ClientRequestType = 'settlement' | 'return' | 'packaging';
export type ClientRequestStatus = 'new' | 'scheduled' | 'delivered' | 'completed' | 'cancelled';
export type ClientRequestDeliveryMethod = 'office' | 'courier' | 'instapay' | 'wallet' | 'bank';

export const CLIENT_REQUEST_TYPE_LABELS: Record<ClientRequestType, string> = {
  settlement: 'طلب تسوية مالية',
  return: 'طلب مرتجع',
  packaging: 'طلب تغليف / مواد تغليف',
};

export const CLIENT_REQUEST_STATUS_LABELS: Record<ClientRequestStatus, string> = {
  new: 'جديد',
  scheduled: 'قيد التجهيز',
  delivered: 'تم التسليم',
  completed: 'منتهي',
  cancelled: 'ملغي',
};

export const CLIENT_REQUEST_DELIVERY_LABELS: Record<ClientRequestDeliveryMethod, string> = {
  office: 'مقر الشركة',
  courier: 'إرسال مع المندوب',
  instapay: 'InstaPay',
  wallet: 'Smart Wallet',
  bank: 'إيداع بنكي',
};

export interface ClientRequestRecord {
  readonly id: string;
  readonly tenant_id: string;
  readonly code: string;
  readonly client_id: string;
  readonly client_name: string | null;
  readonly request_type: ClientRequestType;
  readonly beneficiary: string;
  readonly delivery_method: ClientRequestDeliveryMethod;
  readonly notes: string | null;
  readonly status: ClientRequestStatus;
  readonly delivery_date: string | null;
  readonly delivered_at?: string | null;
  readonly courier_id: string | null;
  readonly courier_name: string | null;
  readonly courier_name_snapshot?: string | null;
  readonly return_manifest_id: string | null;
  readonly packaging_mode?: 'materials' | 'products' | null;
  readonly packaging_material_type?: string | null;
  readonly packaging_quantity?: number | null;
  readonly packaging_fee?: number | null;
  readonly packaging_details?: ReadonlyArray<{product_id?: string; name?: string; quantity?: number; packaging_type?: string}> | null;
  readonly created_at: string;
  readonly completed_at: string | null;
}
