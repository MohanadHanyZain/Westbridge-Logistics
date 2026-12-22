import {getSupabaseClient} from '@/lib/supabase/client';
import type {
  StorageDocumentItemRecord,
  StorageDocumentRecord,
  StorageDocumentType,
  StorageMovementRecord,
  StoragePickupRequestItemRecord,
  StoragePickupRequestRecord,
  StorageProductRecord,
  StorageStocktakeItemRecord,
  StorageStocktakeRecord,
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
  branchId?: string | null,
): Promise<readonly StorageProductRecord[]> {
  const supabase = requireClient();
  const {data, error} = await supabase.rpc('list_storage_products', {
    p_tenant_id: tenantId,
    p_client_id: clientId ?? null,
    p_branch_id: branchId ?? null,
  });
  if (error) throw new Error(error.message || 'تعذر تحميل قائمة المنتجات.');
  return ((data ?? []) as StorageProductRecord[]).map((row) => ({
    ...row,
    weight_kg: Number(row.weight_kg ?? 0),
    price: Number(row.price ?? 0),
    stock_quantity: Number(row.stock_quantity ?? 0),
    branch_quantity: Number(row.branch_quantity ?? 0),
    min_stock_alert: Number(row.min_stock_alert ?? 0),
    handling_fee: Number(row.handling_fee ?? 0),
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
  readonly barcode?: string;
  readonly sku?: string;
  readonly minStockAlert?: number;
  readonly shortDescription?: string;
  readonly handlingFee?: number;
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
    p_barcode: input.barcode?.trim() || null,
    p_sku: input.sku?.trim() || null,
    p_min_stock_alert: input.minStockAlert ?? 0,
    p_short_description: input.shortDescription?.trim() || null,
    p_handling_fee: input.handlingFee ?? 0,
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
    barcode: product.barcode ?? undefined,
    sku: product.sku ?? undefined,
    minStockAlert: product.min_stock_alert,
    shortDescription: product.short_description ?? undefined,
    handlingFee: product.handling_fee,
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
const DOCUMENT_SELECT =
  '*, clients(name), branches!storage_documents_branch_id_fkey(name), destination:branches!storage_documents_destination_branch_id_fkey(name), shipments(shipment_number), storage_document_items(count)';

export async function listStorageDocuments(
  tenantId: string,
  documentType: StorageDocumentType,
): Promise<readonly StorageDocumentRecord[]> {
  const supabase = requireClient();
  const {data, error} = await supabase
    .from('storage_documents')
    .select(DOCUMENT_SELECT)
    .eq('tenant_id', tenantId)
    .eq('document_type', documentType)
    .order('created_at', {ascending: false})
    .limit(200);
  if (error) throw new Error(error.message || 'تعذر تحميل المستندات.');
  return ((data ?? []) as readonly Record<string, unknown>[]).map((row) => mapDocument(row));
}

export async function listPendingTransferIns(
  tenantId: string,
  branchId?: string | null,
): Promise<readonly StorageDocumentRecord[]> {
  const supabase = requireClient();
  let query = supabase
    .from('storage_documents')
    .select(DOCUMENT_SELECT)
    .eq('tenant_id', tenantId)
    .eq('document_type', 'transfer_in')
    .eq('status', 'draft')
    .order('created_at', {ascending: false})
    .limit(100);
  if (branchId) query = query.eq('branch_id', branchId);
  const {data, error} = await query;
  if (error) throw new Error(error.message || 'تعذر تحميل التحويلات الواردة.');
  return ((data ?? []) as readonly Record<string, unknown>[]).map((row) => mapDocument(row));
}

function mapDocument(row: Record<string, unknown>): StorageDocumentRecord {
  const clients = row.clients as {name?: string} | null;
  const branches = row.branches as {name?: string} | null;
  const destination = row.destination as {name?: string} | null;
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
    destination_branch_id: (row.destination_branch_id as string | null) ?? null,
    destination_branch_name: destination?.name ?? null,
    source_document_id: (row.source_document_id as string | null) ?? null,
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
  readonly destinationBranchId?: string | null;
  readonly sourceDocumentId?: string | null;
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
    p_destination_branch_id: input.destinationBranchId ?? null,
    p_source_document_id: input.sourceDocumentId ?? null,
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

export async function receiveStorageTransfer(
  tenantId: string,
  transferInId: string,
  items: readonly {productId: string; quantity: number}[],
  notes?: string,
): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.rpc('receive_storage_transfer', {
    p_tenant_id: tenantId,
    p_transfer_in_id: transferInId,
    p_items: items.map((item) => ({product_id: item.productId, quantity: item.quantity})),
    p_notes: notes ?? null,
  });
  if (error) throw new Error(error.message || 'تعذر استلام التحويل.');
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
  branchId?: string | null,
): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.rpc('update_storage_pickup_request_status', {
    p_tenant_id: tenantId,
    p_request_id: requestId,
    p_status: status,
    p_courier_id: courierId ?? null,
    p_branch_id: branchId ?? null,
  });
  if (error) throw new Error(error.message || 'تعذر تحديث طلب الالتقاط.');
}

// ---------------------------------------------------------------------------
// Discharge candidates: storage-backed shipments whose returns are in warehouse.
// ---------------------------------------------------------------------------
export interface StorageDischargeCandidate {
  readonly id: string;
  readonly shipment_number: string;
  readonly client_id: string;
  readonly client_name: string | null;
  readonly operational_status: string;
  readonly delivered_pieces_count: number;
  readonly pieces_count: number;
  readonly branch_id: string | null;
}

export async function listStorageDischargeCandidates(
  tenantId: string,
): Promise<readonly StorageDischargeCandidate[]> {
  const supabase = requireClient();
  const {data, error} = await supabase.rpc('list_storage_discharge_candidates', {
    p_tenant_id: tenantId,
  });
  if (error) throw new Error(error.message || 'تعذر تحميل الشحنات القابلة للتفريغ.');
  return ((data ?? []) as readonly Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    shipment_number: String(row.shipment_number),
    client_id: String(row.client_id),
    client_name: (row.client_name as string | null) ?? null,
    operational_status: String(row.operational_status),
    delivered_pieces_count: Number(row.delivered_pieces_count ?? 0),
    pieces_count: Number(row.pieces_count ?? 0),
    branch_id: (row.branch_id as string | null) ?? null,
  }));
}

// ---------------------------------------------------------------------------
// Stocktaking
// ---------------------------------------------------------------------------
export async function listStorageStocktakes(
  tenantId: string,
): Promise<readonly StorageStocktakeRecord[]> {
  const supabase = requireClient();
  const {data, error} = await supabase
    .from('storage_stocktakes')
    .select('*, branches(name), clients(name)')
    .eq('tenant_id', tenantId)
    .order('created_at', {ascending: false})
    .limit(100);
  if (error) throw new Error(error.message || 'تعذر تحميل مستندات الجرد.');
  return ((data ?? []) as readonly Record<string, unknown>[]).map((row) => {
    const branch = row.branches as {name?: string} | null;
    const client = row.clients as {name?: string} | null;
    return {
      id: String(row.id),
      tenant_id: String(row.tenant_id),
      code: String(row.code),
      branch_id: String(row.branch_id),
      branch_name: branch?.name ?? null,
      client_id: (row.client_id as string | null) ?? null,
      client_name: client?.name ?? null,
      status: row.status as StorageStocktakeRecord['status'],
      document_date: String(row.document_date ?? ''),
      notes: (row.notes as string | null) ?? null,
      created_at: String(row.created_at ?? ''),
    };
  });
}

export async function createStorageStocktake(
  tenantId: string,
  input: {branchId: string; clientId: string | null; documentDate: string; notes: string},
): Promise<StorageStocktakeRecord> {
  const supabase = requireClient();
  const {data, error} = await supabase.rpc('create_storage_stocktake', {
    p_tenant_id: tenantId,
    p_branch_id: input.branchId,
    p_client_id: input.clientId,
    p_document_date: input.documentDate,
    p_notes: input.notes,
  });
  if (error) throw new Error(error.message || 'تعذر إنشاء مستند الجرد.');
  const row = data as Record<string, unknown>;
  return {
    id: String(row.id),
    tenant_id: String(row.tenant_id),
    code: String(row.code),
    branch_id: String(row.branch_id),
    client_id: (row.client_id as string | null) ?? null,
    status: row.status as StorageStocktakeRecord['status'],
    document_date: String(row.document_date ?? ''),
    notes: (row.notes as string | null) ?? null,
    created_at: String(row.created_at ?? ''),
  };
}

export async function getStorageStocktakeItems(
  tenantId: string,
  stocktakeId: string,
): Promise<readonly StorageStocktakeItemRecord[]> {
  const supabase = requireClient();
  const {data, error} = await supabase
    .from('storage_stocktake_items')
    .select('*, storage_products(code, name, barcode)')
    .eq('tenant_id', tenantId)
    .eq('stocktake_id', stocktakeId);
  if (error) throw new Error(error.message || 'تعذر تحميل أصناف الجرد.');
  return ((data ?? []) as readonly Record<string, unknown>[]).map((row) => {
    const product = row.storage_products as {code?: string; name?: string; barcode?: string | null} | null;
    return {
      id: String(row.id),
      stocktake_id: String(row.stocktake_id),
      product_id: String(row.product_id),
      product_code: product?.code ?? '—',
      product_name: product?.name ?? '—',
      product_barcode: product?.barcode ?? null,
      book_quantity: Number(row.book_quantity ?? 0),
      actual_quantity: Number(row.actual_quantity ?? 0),
      difference: Number(row.difference ?? 0),
      counted: Boolean(row.counted),
    };
  });
}

export async function updateStorageStocktakeItem(
  tenantId: string,
  stocktakeId: string,
  productId: string,
  actualQuantity: number,
): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.rpc('update_storage_stocktake_item', {
    p_tenant_id: tenantId,
    p_stocktake_id: stocktakeId,
    p_product_id: productId,
    p_actual_quantity: actualQuantity,
  });
  if (error) throw new Error(error.message || 'تعذر حفظ كمية الجرد.');
}

export async function approveStorageStocktake(tenantId: string, stocktakeId: string): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.rpc('approve_storage_stocktake', {
    p_tenant_id: tenantId,
    p_stocktake_id: stocktakeId,
  });
  if (error) throw new Error(error.message || 'تعذر اعتماد الجرد.');
}

export async function receiveStoragePickupAsReceipt(
  tenantId: string,
  requestId: string,
  branchId: string,
): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.rpc('receive_storage_pickup_as_receipt', {
    p_tenant_id: tenantId,
    p_request_id: requestId,
    p_branch_id: branchId,
  });
  if (error) throw new Error(error.message || 'تعذر استلام الطلب وإنشاء إذن الاستلام.');
}
