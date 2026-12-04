import {getSupabaseClient} from '@/lib/supabase/client';

const AVATAR_BUCKET = 'user-avatars';

export function validateAvatarFile(file: File): void {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('اختر صورة بصيغة JPG أو PNG أو WEBP.');
  }
  if (file.size > 3 * 1024 * 1024) {
    throw new Error('حجم الصورة يجب ألا يتجاوز 3 ميجابايت.');
  }
}

export async function uploadAvatarFile(file: File): Promise<string> {
  validateAvatarFile(file);
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('إعدادات الاتصال بقاعدة البيانات غير مهيأة.');
  }
  const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const objectPath = `${crypto.randomUUID()}.${extension}`;
  const {error} = await client.storage
    .from(AVATAR_BUCKET)
    .upload(objectPath, file, {cacheControl: '3600', upsert: false, contentType: file.type});
  if (error) {
    throw new Error(error.message || 'تعذر رفع الصورة الشخصية.');
  }
  return client.storage.from(AVATAR_BUCKET).getPublicUrl(objectPath).data.publicUrl;
}

export async function updateMyAvatar(avatarPath: string | null): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('إعدادات الاتصال بقاعدة البيانات غير مهيأة.');
  }
  const {error} = await client.rpc('update_my_profile_avatar', {p_avatar_path: avatarPath});
  if (error) {
    throw new Error(error.message || 'تعذر حفظ الصورة الشخصية.');
  }
}

export async function updateMemberAvatar(
  tenantId: string,
  membershipId: string,
  avatarPath: string | null,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('إعدادات الاتصال بقاعدة البيانات غير مهيأة.');
  }
  const {error} = await client.rpc('update_member_profile_avatar', {
    p_tenant_id: tenantId,
    p_membership_id: membershipId,
    p_avatar_path: avatarPath,
  });
  if (error) {
    throw new Error(error.message || 'تعذر حفظ صورة المستخدم.');
  }
}
