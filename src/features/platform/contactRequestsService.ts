import {getSupabaseClient} from '@/lib/supabase/client';

export interface ContactRequestInput {
  readonly full_name: string;
  readonly company_name: string;
  readonly whatsapp: string;
  readonly message?: string;
}

export interface ContactRequestRecord {
  readonly id: string;
  readonly full_name: string;
  readonly company_name: string;
  readonly whatsapp: string;
  readonly message: string | null;
  readonly status: 'new' | 'contacted' | 'closed';
  readonly created_at: string;
}

export async function submitContactRequest(input: ContactRequestInput): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('تعذر إرسال الطلب الآن. حاول مرة أخرى بعد قليل.');
  }
  const {error} = await client.from('platform_contact_requests').insert({
    full_name: input.full_name.trim(),
    company_name: input.company_name.trim(),
    whatsapp: input.whatsapp.trim(),
    message: input.message?.trim() ? input.message.trim() : null,
  });
  if (error) {
    throw new Error('تعذر إرسال الطلب الآن. تأكد من البيانات وحاول مرة أخرى.');
  }
}

export async function listContactRequests(): Promise<readonly ContactRequestRecord[]> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('إعدادات الاتصال بقاعدة البيانات غير مهيأة.');
  }
  const {data, error} = await client
    .from('platform_contact_requests')
    .select('id, full_name, company_name, whatsapp, message, status, created_at')
    .order('created_at', {ascending: false})
    .limit(200);
  if (error) {
    throw new Error('تعذر تحميل طلبات التواصل.');
  }
  return (data ?? []) as readonly ContactRequestRecord[];
}

export async function updateContactRequestStatus(
  id: string,
  status: ContactRequestRecord['status'],
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('إعدادات الاتصال بقاعدة البيانات غير مهيأة.');
  }
  const {error} = await client.from('platform_contact_requests').update({status}).eq('id', id);
  if (error) {
    throw new Error('تعذر تحديث حالة الطلب.');
  }
}
