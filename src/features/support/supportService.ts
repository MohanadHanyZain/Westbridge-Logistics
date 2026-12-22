import {getSupabaseClient} from '@/lib/supabase/client';
import type {
  ClientRequestDeliveryMethod,
  ClientRequestRecord,
  ClientRequestStatus,
  ClientRequestType,
  SupportDepartmentRecord,
  SupportTeamMember,
  SupportTeamRecord,
  SupportTicketCommentRecord,
  SupportTicketRecord,
  SupportTicketStatus,
} from '@/types/support';

function requireClient() {
  const client = getSupabaseClient();
  if (!client) throw new Error('إعدادات الاتصال بقاعدة البيانات غير مهيأة.');
  return client;
}

// ---------------------------------------------------------------------------
// Departments
// ---------------------------------------------------------------------------
export async function listSupportDepartments(tenantId: string): Promise<readonly SupportDepartmentRecord[]> {
  const supabase = requireClient();
  const {data, error} = await supabase
    .from('support_departments')
    .select('*, support_tickets(count)')
    .eq('tenant_id', tenantId)
    .order('code');
  if (error) throw new Error(error.message || 'تعذر تحميل أقسام الدعم.');
  return ((data ?? []) as readonly Record<string, unknown>[]).map((row) => {
    const tickets = row.support_tickets as readonly {count?: number}[] | null;
    return {
      id: String(row.id),
      tenant_id: String(row.tenant_id),
      code: String(row.code),
      name: String(row.name),
      is_active: Boolean(row.is_active),
      ticket_count: tickets?.[0]?.count ?? 0,
      created_at: String(row.created_at ?? ''),
    };
  });
}

export async function saveSupportDepartment(
  tenantId: string,
  input: {id?: string; code?: string; name: string; isActive: boolean},
): Promise<void> {
  const supabase = requireClient();
  if (input.id) {
    const {error} = await supabase
      .from('support_departments')
      .update({name: input.name.trim(), is_active: input.isActive})
      .eq('id', input.id)
      .eq('tenant_id', tenantId);
    if (error) throw new Error(error.message || 'تعذر تحديث القسم.');
    return;
  }
  const {data: existing} = await supabase
    .from('support_departments')
    .select('code')
    .eq('tenant_id', tenantId)
    .order('created_at', {ascending: false})
    .limit(1);
  const lastCode = existing?.[0]?.code as string | undefined;
  const nextNumber = lastCode ? Number(lastCode.replace(/\D/g, '')) + 1 : 1;
  const code = input.code?.trim() || `DEP-${String(nextNumber).padStart(4, '0')}`;
  const {error} = await supabase.from('support_departments').insert({
    tenant_id: tenantId,
    code,
    name: input.name.trim(),
    is_active: input.isActive,
  });
  if (error) throw new Error(error.message || 'تعذر إنشاء القسم.');
}

export async function deleteSupportDepartment(tenantId: string, id: string): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.from('support_departments').delete().eq('id', id).eq('tenant_id', tenantId);
  if (error) throw new Error(error.message || 'تعذر حذف القسم.');
}

// ---------------------------------------------------------------------------
// Teams
// ---------------------------------------------------------------------------
export async function listSupportTeams(tenantId: string): Promise<readonly SupportTeamRecord[]> {
  const supabase = requireClient();
  const {data, error} = await supabase
    .from('support_teams')
    .select('*, support_team_members(user_id), support_team_departments(department_id, support_departments(name))')
    .eq('tenant_id', tenantId)
    .order('code');
  if (error) throw new Error(error.message || 'تعذر تحميل فرق الدعم.');

  const rows = (data ?? []) as readonly Record<string, unknown>[];
  const userIds = new Set<string>();
  rows.forEach((row) => {
    (row.support_team_members as readonly {user_id?: string}[] | null)?.forEach((member) => {
      if (member.user_id) userIds.add(member.user_id);
    });
  });

  const names = new Map<string, string>();
  if (userIds.size > 0) {
    const {data: profiles} = await supabase
      .from('profiles')
      .select('id, display_name')
      .in('id', Array.from(userIds));
    (profiles ?? []).forEach((profile) => {
      names.set(String(profile.id), String(profile.display_name ?? '—'));
    });
  }

  return rows.map((row) => {
    const members = (row.support_team_members as readonly {user_id?: string}[] | null) ?? [];
    const departments =
      (row.support_team_departments as readonly {department_id?: string; support_departments?: {name?: string}}[] | null) ?? [];
    return {
      id: String(row.id),
      tenant_id: String(row.tenant_id),
      code: String(row.code),
      name: String(row.name),
      is_active: Boolean(row.is_active),
      members: members.map((member) => ({
        user_id: String(member.user_id),
        display_name: names.get(String(member.user_id)) ?? '—',
      })),
      department_ids: departments.map((department) => String(department.department_id)),
      department_names: departments.map((department) => department.support_departments?.name ?? '—'),
      created_at: String(row.created_at ?? ''),
    };
  });
}

export async function saveSupportTeam(
  tenantId: string,
  input: {id?: string; name: string; memberIds: readonly string[]; departmentIds: readonly string[]},
): Promise<void> {
  const supabase = requireClient();
  let teamId = input.id;
  if (teamId) {
    const {error} = await supabase
      .from('support_teams')
      .update({name: input.name.trim()})
      .eq('id', teamId)
      .eq('tenant_id', tenantId);
    if (error) throw new Error(error.message || 'تعذر تحديث الفريق.');
  } else {
    const {data: existing} = await supabase
      .from('support_teams')
      .select('code')
      .eq('tenant_id', tenantId)
      .order('created_at', {ascending: false})
      .limit(1);
    const lastCode = existing?.[0]?.code as string | undefined;
    const nextNumber = lastCode ? Number(lastCode.replace(/\D/g, '')) + 1 : 1;
    const {data, error} = await supabase
      .from('support_teams')
      .insert({
        tenant_id: tenantId,
        code: `TEAM-${String(nextNumber).padStart(4, '0')}`,
        name: input.name.trim(),
      })
      .select('id')
      .single();
    if (error || !data) throw new Error(error?.message || 'تعذر إنشاء الفريق.');
    teamId = String(data.id);
  }

  await supabase.from('support_team_members').delete().eq('team_id', teamId).eq('tenant_id', tenantId);
  await supabase.from('support_team_departments').delete().eq('team_id', teamId).eq('tenant_id', tenantId);

  if (input.memberIds.length > 0) {
    const {error} = await supabase.from('support_team_members').insert(
      input.memberIds.map((userId) => ({tenant_id: tenantId, team_id: teamId, user_id: userId})),
    );
    if (error) throw new Error(error.message || 'تعذر حفظ أعضاء الفريق.');
  }
  if (input.departmentIds.length > 0) {
    const {error} = await supabase.from('support_team_departments').insert(
      input.departmentIds.map((departmentId) => ({
        tenant_id: tenantId,
        team_id: teamId,
        department_id: departmentId,
      })),
    );
    if (error) throw new Error(error.message || 'تعذر حفظ أقسام الفريق.');
  }
}

export async function deleteSupportTeam(tenantId: string, id: string): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.from('support_teams').delete().eq('id', id).eq('tenant_id', tenantId);
  if (error) throw new Error(error.message || 'تعذر حذف الفريق.');
}

// ---------------------------------------------------------------------------
// Tickets
// ---------------------------------------------------------------------------
export async function listSupportTickets(tenantId: string): Promise<readonly SupportTicketRecord[]> {
  const supabase = requireClient();
  const {data, error} = await supabase
    .from('support_tickets')
    .select(
      '*, clients(name), support_departments(name), support_ticket_comments(count)',
    )
    .eq('tenant_id', tenantId)
    .order('created_at', {ascending: false})
    .limit(300);
  if (error) throw new Error(error.message || 'تعذر تحميل الشكاوي.');

  const rows = (data ?? []) as readonly Record<string, unknown>[];
  const userIds = new Set<string>();
  rows.forEach((row) => {
    if (row.assigned_user_id) userIds.add(String(row.assigned_user_id));
    if (row.created_by) userIds.add(String(row.created_by));
  });
  const names = new Map<string, string>();
  if (userIds.size > 0) {
    const {data: profiles} = await supabase
      .from('profiles')
      .select('id, display_name')
      .in('id', Array.from(userIds));
    (profiles ?? []).forEach((profile) => names.set(String(profile.id), String(profile.display_name ?? '—')));
  }

  return rows.map((row) => {
    const client = row.clients as {name?: string} | null;
    const department = row.support_departments as {name?: string} | null;
    const comments = row.support_ticket_comments as readonly {count?: number}[] | null;
    return {
      id: String(row.id),
      tenant_id: String(row.tenant_id),
      code: String(row.code),
      client_id: String(row.client_id),
      client_name: client?.name ?? null,
      department_id: (row.department_id as string | null) ?? null,
      department_name: department?.name ?? null,
      subject: String(row.subject),
      description: String(row.description),
      attachment_path: (row.attachment_path as string | null) ?? null,
      status: row.status as SupportTicketStatus,
      assigned_user_id: (row.assigned_user_id as string | null) ?? null,
      assigned_name: row.assigned_user_id ? names.get(String(row.assigned_user_id)) ?? null : null,
      created_by_name: row.created_by ? names.get(String(row.created_by)) ?? null : null,
      created_at: String(row.created_at ?? ''),
      updated_at: String(row.updated_at ?? ''),
      closed_at: (row.closed_at as string | null) ?? null,
      comment_count: comments?.[0]?.count ?? 0,
    };
  });
}

export async function listSupportTicketComments(
  tenantId: string,
  ticketId: string,
): Promise<readonly SupportTicketCommentRecord[]> {
  const supabase = requireClient();
  const {data, error} = await supabase
    .from('support_ticket_comments')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('ticket_id', ticketId)
    .order('created_at');
  if (error) throw new Error(error.message || 'تعذر تحميل التعليقات.');
  return ((data ?? []) as readonly Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    ticket_id: String(row.ticket_id),
    user_id: (row.user_id as string | null) ?? null,
    author_name: String(row.author_name ?? '—'),
    body: String(row.body),
    is_internal: Boolean(row.is_internal),
    created_at: String(row.created_at ?? ''),
  }));
}

export async function createSupportTicket(
  tenantId: string,
  input: {departmentId: string; subject: string; description: string; attachmentPath?: string},
): Promise<string> {
  const supabase = requireClient();
  const {data, error} = await supabase.rpc('create_support_ticket', {
    p_tenant_id: tenantId,
    p_department_id: input.departmentId,
    p_subject: input.subject,
    p_description: input.description,
    p_attachment_path: input.attachmentPath ?? null,
  });
  if (error) throw new Error(error.message || 'تعذر إنشاء الشكوى.');
  return String((data as {id?: string} | null)?.id ?? '');
}

export async function setSupportTicketAttachment(
  tenantId: string,
  ticketId: string,
  objectPath: string,
): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase
    .from('support_tickets')
    .update({attachment_path: objectPath})
    .eq('id', ticketId)
    .eq('tenant_id', tenantId);
  if (error) throw new Error(error.message || 'تعذر حفظ صورة الشكوى.');
}

export async function createSupportTicketAsStaff(
  tenantId: string,
  input: {clientId: string; departmentId: string; subject: string; description: string},
): Promise<void> {
  const supabase = requireClient();
  const {data: existing} = await supabase
    .from('support_tickets')
    .select('code')
    .eq('tenant_id', tenantId)
    .order('created_at', {ascending: false})
    .limit(1);
  const lastCode = existing?.[0]?.code as string | undefined;
  const nextNumber = lastCode ? Number(lastCode.replace(/\D/g, '')) + 1 : 1;
  const {error} = await supabase.from('support_tickets').insert({
    tenant_id: tenantId,
    code: `TKT-${String(nextNumber).padStart(6, '0')}`,
    client_id: input.clientId,
    department_id: input.departmentId,
    subject: input.subject.trim(),
    description: input.description.trim(),
  });
  if (error) throw new Error(error.message || 'تعذر إنشاء الشكوى.');
}

export async function assignSupportTicket(
  tenantId: string,
  ticketId: string,
  userId: string,
): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.rpc('assign_support_ticket', {
    p_tenant_id: tenantId,
    p_ticket_id: ticketId,
    p_user_id: userId,
  });
  if (error) throw new Error(error.message || 'تعذر تعيين الشكوى.');
}

export async function setSupportTicketStatus(
  tenantId: string,
  ticketId: string,
  status: SupportTicketStatus,
): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.rpc('set_support_ticket_status', {
    p_tenant_id: tenantId,
    p_ticket_id: ticketId,
    p_status: status,
  });
  if (error) throw new Error(error.message || 'تعذر تحديث حالة الشكوى.');
}

export async function addSupportTicketComment(
  tenantId: string,
  ticketId: string,
  body: string,
  authorName: string,
  isInternal = false,
): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.from('support_ticket_comments').insert({
    tenant_id: tenantId,
    ticket_id: ticketId,
    body: body.trim(),
    author_name: authorName,
    is_internal: isInternal,
  });
  if (error) throw new Error(error.message || 'تعذر إضافة التعليق.');
}

// ---------------------------------------------------------------------------
// Client requests
// ---------------------------------------------------------------------------
export async function listClientRequests(
  tenantId: string,
  requestType?: ClientRequestType,
): Promise<readonly ClientRequestRecord[]> {
  const supabase = requireClient();
  let query = supabase
    .from('client_requests')
    .select('*, clients(name), couriers(name)')
    .eq('tenant_id', tenantId)
    .order('created_at', {ascending: false})
    .limit(300);
  if (requestType) query = query.eq('request_type', requestType);
  const {data, error} = await query;
  if (error) throw new Error(error.message || 'تعذر تحميل طلبات العملاء.');
  return ((data ?? []) as readonly Record<string, unknown>[]).map((row) => {
    const client = row.clients as {name?: string} | null;
    const courier = row.couriers as {name?: string} | null;
    return {
      id: String(row.id),
      tenant_id: String(row.tenant_id),
      code: String(row.code),
      client_id: String(row.client_id),
      client_name: client?.name ?? null,
      request_type: row.request_type as ClientRequestType,
      beneficiary: String(row.beneficiary),
      delivery_method: row.delivery_method as ClientRequestDeliveryMethod,
      notes: (row.notes as string | null) ?? null,
      status: row.status as ClientRequestStatus,
      delivery_date: (row.delivery_date as string | null) ?? null,
      courier_id: (row.courier_id as string | null) ?? null,
      courier_name: courier?.name ?? null,
      return_manifest_id: (row.return_manifest_id as string | null) ?? null,
      packaging_mode: (row.packaging_mode as 'materials' | 'products' | null) ?? null,
      packaging_material_type: (row.packaging_material_type as string | null) ?? null,
      packaging_quantity: row.packaging_quantity == null ? null : Number(row.packaging_quantity),
      packaging_fee: Number(row.packaging_fee ?? 0),
      packaging_details: (row.packaging_details as ClientRequestRecord['packaging_details']) ?? null,
      created_at: String(row.created_at ?? ''),
      completed_at: (row.completed_at as string | null) ?? null,
    };
  });
}

export async function createClientRequest(
  tenantId: string,
  input: {
    requestType: ClientRequestType;
    beneficiary: string;
    deliveryMethod: ClientRequestDeliveryMethod;
    notes: string;
    clientId?: string | null;
    packagingMode?: 'materials' | 'products' | null;
    packagingMaterialType?: string | null;
    packagingQuantity?: number | null;
    packagingFee?: number;
    packagingDetails?: ReadonlyArray<{product_id?: string; name?: string; quantity?: number; packaging_type?: string}> | null;
  },
): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.rpc('create_client_request', {
    p_tenant_id: tenantId,
    p_request_type: input.requestType,
    p_beneficiary: input.beneficiary,
    p_delivery_method: input.deliveryMethod,
    p_notes: input.notes,
    p_client_id: input.clientId ?? null,
    p_packaging_mode: input.packagingMode ?? null,
    p_packaging_material_type: input.packagingMaterialType ?? null,
    p_packaging_quantity: input.packagingQuantity ?? null,
    p_packaging_fee: input.packagingFee ?? 0,
    p_packaging_details: input.packagingDetails ?? null,
  });
  if (error) throw new Error(error.message || 'تعذر إنشاء الطلب.');
}

export async function setClientRequestPackagingFee(
  tenantId: string,
  requestId: string,
  fee: number,
): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.rpc('set_client_request_packaging_fee', {
    p_tenant_id: tenantId,
    p_request_id: requestId,
    p_fee: fee,
  });
  if (error) throw new Error(error.message || 'تعذر حفظ رسوم التغليف.');
}

export async function updateClientRequestStatus(
  tenantId: string,
  requestId: string,
  status: ClientRequestStatus,
  courierId?: string | null,
): Promise<void> {
  const supabase = requireClient();
  const {error} = await supabase.rpc('update_client_request_status', {
    p_tenant_id: tenantId,
    p_request_id: requestId,
    p_status: status,
    p_courier_id: courierId ?? null,
    p_return_manifest_id: null,
  });
  if (error) throw new Error(error.message || 'تعذر تحديث الطلب.');
}

export type {SupportTeamMember};
