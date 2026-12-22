export type StorageDocumentType =
  | 'receipt'
  | 'client_return'
  | 'transfer_out'
  | 'transfer_in'
  | 'discharge';

export type StorageDocumentStatus = 'draft' | 'approved' | 'cancelled';

export type StoragePickupStatus = 'pending' | 'assigned' | 'picked_up' | 'received' | 'cancelled';

export const STORAGE_DOCUMENT_LABELS: Record<StorageDocumentType, string> = {
  receipt: 'إذن استلام منتجات',
  client_return: 'إرجاع منتجات للعميل',
  transfer_out: 'تحويل منتجات لفرع آخر',
  transfer_in: 'استلام منتجات من فرع آخر',
  discharge: 'تفريغ محتوى شحنة',
};

export const STORAGE_DOCUMENT_STATUS_LABELS: Record<StorageDocumentStatus, string> = {
  draft: 'مسودة',
  approved: 'معتمد',
  cancelled: 'ملغي',
};

export const STORAGE_PICKUP_STATUS_LABELS: Record<StoragePickupStatus, string> = {
  pending: 'جديد',
  assigned: 'تم تعيين مندوب',
  picked_up: 'تم الالتقاط',
  received: 'تم الاستلام بالمخزن',
  cancelled: 'ملغي',
};

export const STORAGE_MOVEMENT_LABELS: Record<string, string> = {
  receipt: 'استلام',
  client_return: 'إرجاع للعميل',
  transfer_out: 'تحويل صادر',
  transfer_in: 'تحويل وارد',
  discharge: 'تفريغ شحنة',
  discharge_return: 'تفريغ مرتجع شحنة',
  shipment_out: 'صرف مع شحنة',
  shipment_cancel_restore: 'استرداد من شحنة ملغاة',
  pickup_received: 'استلام من طلب التقاط',
  stocktake: 'تسوية جرد',
  adjustment: 'تسوية',
};

export interface StorageProductRecord {
  readonly id: string;
  readonly tenant_id: string;
  readonly client_id: string;
  readonly client_name: string;
  readonly code: string;
  readonly name: string;
  readonly weight_kg: number;
  readonly price: number;
  readonly stock_quantity: number;
  readonly branch_quantity?: number;
  readonly barcode?: string | null;
  readonly sku?: string | null;
  readonly short_description?: string | null;
  readonly min_stock_alert?: number;
  readonly handling_fee?: number;
  readonly is_active: boolean;
  readonly archived_at: string | null;
  readonly created_at: string;
}

export interface StorageDocumentRecord {
  readonly id: string;
  readonly tenant_id: string;
  readonly code: string;
  readonly document_type: StorageDocumentType;
  readonly client_id: string | null;
  readonly client_name?: string | null;
  readonly branch_id: string | null;
  readonly branch_name?: string | null;
  readonly destination_branch_id?: string | null;
  readonly destination_branch_name?: string | null;
  readonly source_document_id?: string | null;
  readonly shipment_id: string | null;
  readonly shipment_number?: string | null;
  readonly status: StorageDocumentStatus;
  readonly document_date: string;
  readonly notes: string | null;
  readonly approved_at: string | null;
  readonly approved_by_name?: string | null;
  readonly item_count?: number;
  readonly created_at: string;
}

export interface StorageDocumentItemRecord {
  readonly id: string;
  readonly document_id: string;
  readonly product_id: string;
  readonly product_code: string;
  readonly product_name: string;
  readonly quantity: number;
  readonly unit_price: number;
  readonly unit_weight: number;
}

export interface StorageMovementRecord {
  readonly id: string;
  readonly tenant_id: string;
  readonly product_id: string;
  readonly product_code: string;
  readonly product_name: string;
  readonly branch_name: string | null;
  readonly shipment_id: string | null;
  readonly shipment_number: string | null;
  readonly document_id: string | null;
  readonly reference_code: string | null;
  readonly movement_type: string;
  readonly quantity: number;
  readonly balance_after: number;
  readonly created_at: string;
}

export interface StoragePickupRequestRecord {
  readonly id: string;
  readonly tenant_id: string;
  readonly code: string;
  readonly client_id: string;
  readonly client_name?: string | null;
  readonly assigned_courier_id: string | null;
  readonly courier_name?: string | null;
  readonly status: StoragePickupStatus;
  readonly requested_date: string;
  readonly notes: string | null;
  readonly item_count?: number;
  readonly created_at: string;
}

export interface StoragePickupRequestItemRecord {
  readonly id: string;
  readonly request_id: string;
  readonly product_id: string;
  readonly product_code: string;
  readonly product_name: string;
  readonly quantity: number;
}

export interface StorageStocktakeRecord {
  readonly id: string;
  readonly tenant_id: string;
  readonly code: string;
  readonly branch_id: string;
  readonly branch_name?: string | null;
  readonly client_id: string | null;
  readonly client_name?: string | null;
  readonly status: 'draft' | 'approved' | 'cancelled';
  readonly document_date: string;
  readonly notes: string | null;
  readonly created_at: string;
}

export interface StorageStocktakeItemRecord {
  readonly id: string;
  readonly stocktake_id: string;
  readonly product_id: string;
  readonly product_code: string;
  readonly product_name: string;
  readonly product_barcode: string | null;
  readonly book_quantity: number;
  readonly actual_quantity: number;
  readonly difference: number;
  readonly counted: boolean;
}
