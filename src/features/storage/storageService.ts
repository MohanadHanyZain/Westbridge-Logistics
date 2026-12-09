import {getSupabaseClient} from '@/lib/supabase/client';
import type {
  StorageDocumentItemRecord,
  StorageDocumentRecord,
  StorageDocumentType,
  StorageMovementRecord,
  StoragePickupRequestItemRecord,
  StoragePickupRequestRecord,
  StorageProductRecord,
} from '@/types/storage';

function requireClient() {
  const client = getSupabaseClient();
  if (!client) throw new Error('إعدادات الاتصال بقاعدة البيانات غير مهيأة.');
  return client;
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------
export async function listStorageProducts(
  tenantId: string,
  clientId?: string | null,
): Promise<readonly StorageProductRecord[]> {
  const supabase = requireClient();
  let query = supabase
    .from('v_storage_products')
    .select('*')
    .eq('tenant_id', tenantId)
    .is('archived_at', null)
    .order('code');
  if (clientId) query = query.eq('client_id', clientId);
  const {data, error} = await query;
  if (error) throw new Error(error.message || 'تعذر تحميل قائمة المنتجات.');
  return ((data ?? []) as StorageProductRecord[]).map((row) => ({
    ...row,
    weight_kg: Number(row.weight_kg ?? 0),
    price: Number(row.price ?? 0),
    stock_quantity: Number(row.stock_quantity ?? 0),
  }));
}

export async function listStorageEnabledClients(tenantId: string) {
  const supabase = requireClient();
  const {data, error} = await supabase
    .from('clients')
    .select('id, code, name, storage_enabled')
    .eq('tenant_id', tenantId)
    .eq('storage_enabled', true)
    .is('archived_at', null)
    .order('name');
  if (error) throw new Error(error.message || 'تعذر تحميل العملاء المفعّلين للتخزين.');
  return (data ?? []) as readonly {id: string; code: string; name: string; storage_enabled: boolean}[];
}

export interface SaveStorageProductInput {
  readonly productId?: string;
  readonly clientId: string;
  readonly name: string;
  readonly weightKg: number;
  readonly price: number;
  readonly isActive: boolean;
}

export async function saveStorageProduct(
  tenantId: string,
  input: SaveStorageProductInput,
): Promise<StorageProductRecord> {
  const supabase = requireClient();
  const {data, error} = await supabase.rpc('save_storage_product', {
    p_tenant_id: tenantId,
    p_product_id: input.productId ?? null,
    p_client_id: input.clientId,
    p_name: input.name,
    p_weight_kg: input.weightKg,
    p_price: input.price,
    p_is_active: input.isActive,
  });
  if (error) throw new Error(error.message || 'تعذر حفظ المنتج.');
  return data as StorageProductRecord;
}

export async function setStorageProductActive(
  tenantId: string,
  product: StorageProductRecord,
  isActive: boolean,
): Promise<void> {
  await saveStorageProduct(tenantId, {
    productId: product.id,
    clientId: product.client_id,
    name: product.name,
    weightKg: product.weight_kg,
    price: product.price,
    isActive,
  });
}

export async function attachShipmentStorageLines(
  tenantId: string,
  shipmentId: string,
  items: readonly {productId: string; quantity: number}[],
): Promise<number> {
  const supabase = requireClient();
  const {data, error} = await supabase.rpc('attach_shipment_storage_lines', {
    p_tenant_id: tenantId,
    p_shipment_id: shipmentId,
    p_items: items.map((item) => ({product_id: item.productId, quantity: item.quantity})),
  });
  if (error) throw new Error(error.message || 'تعذر ربط منتجات المخزن بالشحنة.');
  return Number(data ?? items.length);
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------
export async function listStorageDocuments(
  tenantId: string,
  documentType: StorageDocumentType,
): Promise<readonly StorageDocumentRecord[]> {
  const supabase = requireClient();
  const {data, error} = await supabase
    .from('storage_documents')
    .select('*, clients(name), branches(name), shipments(shipment_number), storage_document_items(count)')
    .eq('tenant_id', tenantId)
    .eq('document_type', documentType)
    .order('created_at', {ascending: false})
    .limit(200);
  if (error) throw new Error(error.message || 'تعذر تحميل المستندات.');
  return ((data ?? []) as readonly Record<string, unknown>[]).map((row) => mapDocument(row));
}

function mapDocument(row: Record<string, unknown>): StorageDocumentRecord {
  const clients = row.clients as {name?: string} | null;
  const branches = row.branches as {name?: string} | null;
  const shipments = row.shipments as {shipment_number?: string} | null;
  const items = row.storage_document_items as readonly {count?: number}[] | null;
  return {
    id: String(row.id),
    tenant_id: String(row.tenant_id),
    code: String(row.code),
    document_type: row.document_type as StorageDocumentType,
    client_id: (row.client_id as string | null) ?? null,
    client_name: clients?.name ?? null,
    branch_id: (row.branch_id as string | null) ?? null,
    branch_name: branches?.name ?? null,
    shipment_id: (row.shipment_id as string | null) ?? null,
    shipment_number: shipments?.shipment_number ?? null,
    status: row.status as StorageDocumentRecord['status'],
    document_date: String(row.document_date ?? ''),
    notes: (row.notes as string | null) ?? null,
    approved_at: (row.approved_at as string | null) ?? null,
    item_count: items?.[0]?.count ?? 0,
    created_at: String(row.created_at ?? ''),
  };
}

export interface CreateStorageDocumentInput {
  readonly documentType: StorageDocumentType;
  readonly clientId: string | null;
  readonly branchId: string | null;
  readonly shipmentId: string | null;
  readonly documentDate: string;
  readonly notes: string;
}

export async function createStorageDocument(
  tenantId: string,
  input: CreateStorageDocumentInput,
): Promise<StorageDocumentRecord> {
  const supabase = requireClient();
  const {data, error} = await supabase.rpc('create_storage_document', {
    p_tenant_id: tenantId,
    p_document_type: input.documentType,
    p_client_id: input.clientId,
    p_branch_id: input.branchId,
    p_shipment_id: input.shipmentId,
    p_document_date: input.documentDate,
    p_notes: input.notes,
  });
  if (error) throw new Error(error.message || 'تعذر إنشاء المستند.');
  return mapDocument(data as Record<string, unknown>);
}

export async function addStorageDocumentItems(
  tenantId: string,
  documentId: string,
  items: readonly {productId: string; quantity: number; unitPrice: number; unitWeight: number}[],
): Promise<number> {
  const supabase = requireClient();
  const {data, error} = await supabase.rpc('add_storage_document_items', {
    p_tenant_id: tenantId,
    p_document_id: documentId,
    p_items: items.map((item) => ({
      product_id: item.productId,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      unit_weight: item.unitWeight,
    })),
  });
  if (error) throw new Error(error.message || 'تعذر إضافة المنتجات للمستند.');
  return Number(data ?? items.length);
}

export async function getStorageDocumentItems(
  tenantId: string,
  documentId: string,
): Promise<readonly StorageDocumentItemRecord[]> {
  const supabase = requireClient();
  const {data, error} = await supabase
    .from('storage_document_items')
    .select('*, storage_products(code, name)')
    .eq('tenant_id', tenantId)
    .eq('document_id', documentId)
    .order('created_at');
  if (error) throw new Error(error.message || 'تعذر تحميل منتجات المستند.');
  return ((data ?? []) as readonly Record<string, unknown>[]).map((row) => {
    const product = row.storage_products as {code?: string; name?: string} | null;
    return {
      id: String(row.id),
      document_id: String(row.document_id),
      product_id: String(row.product_id),
      product_code: product?.code ?? '—',
      product_name: product?.name ?? '—',
      quantity: Number(row.quantity ?? 0),
      unit_price: Number(row.unit_price ?? 0),
      unit_weight: Number(row.unit_weight ?? 0),
    };
  });
}

export async function approveStorageDocument(tenantId: string, documentId: string): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.rpc('approve_storage_document', {
    p_tenant_id: tenantId,
    p_document_id: documentId,
  });
  if (error) throw new Error(error.message || 'تعذر اعتماد المستند.');
}

export async function cancelStorageDocument(tenantId: string, documentId: string): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.rpc('cancel_storage_document', {
    p_tenant_id: tenantId,
    p_document_id: documentId,
  });
  if (error) throw new Error(error.message || 'تعذر إلغاء المستند.');
}

// ---------------------------------------------------------------------------
// Movements
// ---------------------------------------------------------------------------
export async function listStorageMovements(
  tenantId: string,
  clientId?: string | null,
): Promise<readonly StorageMovementRecord[]> {
  const supabase = requireClient();
  const {data, error} = await supabase
    .from('storage_movements')
    .select('*, storage_products(code, name, client_id), branches(name), shipments(shipment_number)')
    .eq('tenant_id', tenantId)
    .order('created_at', {ascending: false})
    .limit(300);
  if (error) throw new Error(error.message || 'تعذر تحميل حركات المنتجات.');
  return ((data ?? []) as readonly Record<string, unknown>[])
    .map((row) => {
      const product = row.storage_products as {code?: string; name?: string; client_id?: string} | null;
      const branch = row.branches as {name?: string} | null;
      const shipment = row.shipments as {shipment_number?: string} | null;
      return {
        id: String(row.id),
        tenant_id: String(row.tenant_id),
        product_id: String(row.product_id),
        product_code: product?.code ?? '—',
        product_name: product?.name ?? '—',
        product_client_id: product?.client_id ?? null,
        branch_name: branch?.name ?? null,
        shipment_id: (row.shipment_id as string | null) ?? null,
        shipment_number: shipment?.shipment_number ?? null,
        document_id: (row.document_id as string | null) ?? null,
        reference_code: (row.reference_code as string | null) ?? null,
        movement_type: String(row.movement_type),
        quantity: Number(row.quantity ?? 0),
        balance_after: Number(row.balance_after ?? 0),
        created_at: String(row.created_at ?? ''),
      };
    })
    .filter((row) => !clientId || row.product_client_id === clientId);
}

// ---------------------------------------------------------------------------
// Pickup requests
// ---------------------------------------------------------------------------
export async function listStoragePickupRequests(
  tenantId: string,
): Promise<readonly StoragePickupRequestRecord[]> {
  const supabase = requireClient();
  const {data, error} = await supabase
    .from('storage_pickup_requests')
    .select('*, clients(name), couriers(name), storage_pickup_request_items(count)')
    .eq('tenant_id', tenantId)
    .order('created_at', {ascending: false})
    .limit(200);
  if (error) throw new Error(error.message || 'تعذر تحميل طلبات الالتقاط.');
  return ((data ?? []) as readonly Record<string, unknown>[]).map((row) => {
    const clients = row.clients as {name?: string} | null;
    const couriers = row.couriers as {name?: string} | null;
    const items = row.storage_pickup_request_items as readonly {count?: number}[] | null;
    return {
      id: String(row.id),
      tenant_id: String(row.tenant_id),
      code: String(row.code),
      client_id: String(row.client_id),
      client_name: clients?.name ?? null,
      assigned_courier_id: (row.assigned_courier_id as string | null) ?? null,
      courier_name: couriers?.name ?? null,
      status: row.status as StoragePickupRequestRecord['status'],
      requested_date: String(row.requested_date ?? ''),
      notes: (row.notes as string | null) ?? null,
      item_count: items?.[0]?.count ?? 0,
      created_at: String(row.created_at ?? ''),
    };
  });
}

export async function getStoragePickupRequestItems(
  tenantId: string,
  requestId: string,
): Promise<readonly StoragePickupRequestItemRecord[]> {
  const supabase = requireClient();
  const {data, error} = await supabase
    .from('storage_pickup_request_items')
    .select('*, storage_products(code, name)')
    .eq('tenant_id', tenantId)
    .eq('request_id', requestId);
  if (error) throw new Error(error.message || 'تعذر تحميل منتجات الطلب.');
  return ((data ?? []) as readonly Record<string, unknown>[]).map((row) => {
    const product = row.storage_products as {code?: string; name?: string} | null;
    return {
      id: String(row.id),
      request_id: String(row.request_id),
      product_id: String(row.product_id),
      product_code: product?.code ?? '—',
      product_name: product?.name ?? '—',
      quantity: Number(row.quantity ?? 0),
    };
  });
}

export async function createStoragePickupRequest(
  tenantId: string,
  items: readonly {productId: string; quantity: number}[],
  notes: string,
): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.rpc('create_storage_pickup_request', {
    p_tenant_id: tenantId,
    p_items: items.map((item) => ({product_id: item.productId, quantity: item.quantity})),
    p_notes: notes,
  });
  if (error) throw new Error(error.message || 'تعذر إنشاء طلب الالتقاط.');
}

export async function updateStoragePickupStatus(
  tenantId: string,
  requestId: string,
  status: 'assigned' | 'picked_up' | 'received' | 'cancelled',
  courierId?: string | null,
): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.rpc('update_storage_pickup_request_status', {
    p_tenant_id: tenantId,
    p_request_id: requestId,
    p_status: status,
    p_courier_id: courierId ?? null,
  });
  if (error) throw new Error(error.message || 'تعذر تحديث طلب الالتقاط.');
}

// ---------------------------------------------------------------------------
// Discharge candidates: shipments whose returns are back in the warehouse.
// ---------------------------------------------------------------------------
export interface StorageDischargeCandidate {
  readonly id: string;
  readonly shipment_number: string;
  readonly client_id: string;
  readonly client_name: string | null;
  readonly operational_status: string;
  readonly delivered_pieces_count: number;
  readonly pieces_count: number;
}

export async function listStorageDischargeCandidates(
  tenantId: string,
): Promise<readonly StorageDischargeCandidate[]> {
  const supabase = requireClient();
  const {data, error} = await supabase
    .from('shipments')
    .select('id, shipment_number, client_id, operational_status, delivered_pieces_count, pieces_count, clients(name)')
    .eq('tenant_id', tenantId)
    .in('operational_status', ['return_in_warehouse', 'returned', 'partially_delivered'])
    .order('updated_at', {ascending: false})
    .limit(100);
  if (error) throw new Error(error.message || 'تعذر تحميل الشحنات القابلة للتفريغ.');
  return ((data ?? []) as readonly Record<string, unknown>[]).map((row) => {
    const clients = row.clients as {name?: string} | null;
    return {
      id: String(row.id),
      shipment_number: String(row.shipment_number),
      client_id: String(row.client_id),
      client_name: clients?.name ?? null,
      operational_status: String(row.operational_status),
      delivered_pieces_count: Number(row.delivered_pieces_count ?? 0),
      pieces_count: Number(row.pieces_count ?? 0),
    };
  });
}
