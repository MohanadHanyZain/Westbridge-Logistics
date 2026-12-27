import {useCallback, useEffect, useMemo, useState, type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {ActiveStatus} from '@/components/ui/ActiveStatus';
import {StatusBadge} from '@/components/ui/StatusBadge';
import {buildTenantBasePath} from '@/config/brand';
import {listClients} from '@/features/clients/clientsService';
import {listTenantUsersDirectory} from '@/features/security/securityService';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {
  addSupportTicketComment,
  assignSupportTicket,
  createSupportTicket,
  createSupportTicketAsStaff,
  deleteSupportDepartment,
  deleteSupportTeam,
  listSupportDepartments,
  listSupportTeams,
  listSupportTicketComments,
  listSupportTickets,
  saveSupportDepartment,
  saveSupportTeam,
  setSupportTicketAttachment,
  setSupportTicketStatus,
} from '@/features/support/supportService';
import {getSignedAttachmentUrl, uploadPrivateAttachment} from '@/features/messaging/messagingService';
import {formatDateTime} from '@/lib/formatters';
import type {StatusTone} from '@/lib/status/statusTones';
import type {ClientRecord} from '@/types/pricing';
import type {TenantUserDirectoryItem} from '@/types/security';
import {
  SUPPORT_TICKET_STATUS_LABELS,
  type SupportDepartmentRecord,
  type SupportTeamRecord,
  type SupportTicketCommentRecord,
  type SupportTicketRecord,
  type SupportTicketStatus,
} from '@/types/support';
import {CheckCircle2, ImagePlus, MessageSquare, Paperclip, Plus, RotateCcw, Trash2, Users, X} from 'lucide-react';

const TICKET_STATUS_TONES: Record<SupportTicketStatus, StatusTone> = {
  new: 'warning',
  in_progress: 'info',
  closed: 'success',
};

function Modal({
  title,
  onClose,
  children,
}: {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: React.ReactNode;
}) {
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center">
      <div className="my-3 w-full max-w-xl rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="text-slate-400 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Departments
// ---------------------------------------------------------------------------
export function SupportDepartmentsPage() {
  const {tenant} = useTenantWorkspace();
  const [rows, setRows] = useState<readonly SupportDepartmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<SupportDepartmentRecord | null>(null);
  const [form, setForm] = useState({name: '', active: true});
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await listSupportDepartments(tenant.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الأقسام.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const openForm = (row: SupportDepartmentRecord | null) => {
    setEditing(row);
    setForm({name: row?.name ?? '', active: row?.is_active ?? true});
    setOpen(true);
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.name.trim()) {
      setError('اسم القسم مطلوب.');
      return;
    }
    try {
      await saveSupportDepartment(tenant.id, {id: editing?.id, name: form.name, isActive: form.active});
      setOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ القسم.');
    }
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">أقسام الدعم</h1>
          <p className="mt-1 text-sm text-slate-600">الأقسام التي يختار منها العميل عند إنشاء شكوى.</p>
        </div>
        <button type="button" onClick={() => openForm(null)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">
          <Plus className="h-4 w-4" /> قسم جديد
        </button>
      </header>
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table data-responsive-table="true" className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3">الاسم</th>
              <th className="px-4 py-3">الكود</th>
              <th className="px-4 py-3">عدد الشكاوي</th>
              <th className="px-4 py-3">فعال</th>
              <th className="px-4 py-3">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">لا يوجد أقسام.</td></tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td data-label="الاسم" className="px-4 py-3 font-semibold">{row.name}</td>
                  <td data-label="الكود" className="px-4 py-3 font-mono-tabular">{row.code}</td>
                  <td data-label="عدد الشكاوي" className="px-4 py-3">{row.ticket_count ?? 0}</td>
                  <td data-label="فعال" className="px-4 py-3">
                    <ActiveStatus active={row.is_active} />
                  </td>
                  <td data-label="إجراء" className="px-4 py-3">
                    <div className="flex gap-1">
                      <button type="button" onClick={() => openForm(row)} className="rounded border border-slate-200 px-2 py-1 text-[11px]">تعديل</button>
                      <button
                        type="button"
                        onClick={() => void deleteSupportDepartment(tenant.id, row.id).then(load).catch((err: Error) => setError(err.message))}
                        className="rounded border border-red-200 p-1 text-red-700"
                        aria-label={`حذف ${row.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {open ? (
        <Modal title={editing ? 'تعديل قسم' : 'قسم دعم جديد'} onClose={() => setOpen(false)}>
          <form onSubmit={(event) => void handleSave(event)} className="mt-3 space-y-3">
            <label className="block text-xs font-semibold text-slate-600">
              اسم القسم
              <input value={form.name} onChange={(event) => setForm((prev) => ({...prev, name: event.target.value}))} className="mt-1 w-full" required />
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input type="checkbox" checked={form.active} onChange={(event) => setForm((prev) => ({...prev, active: event.target.checked}))} />
              فعال
            </label>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">إلغاء</button>
              <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">حفظ</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Teams
// ---------------------------------------------------------------------------
export function SupportTeamsPage() {
  const {tenant} = useTenantWorkspace();
  const [teams, setTeams] = useState<readonly SupportTeamRecord[]>([]);
  const [departments, setDepartments] = useState<readonly SupportDepartmentRecord[]>([]);
  const [users, setUsers] = useState<readonly TenantUserDirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SupportTeamRecord | null>(null);
  const [form, setForm] = useState({name: '', memberIds: [] as string[], departmentIds: [] as string[]});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [teamRows, deptRows, userRows] = await Promise.all([
        listSupportTeams(tenant.id),
        listSupportDepartments(tenant.id),
        listTenantUsersDirectory(tenant.id),
      ]);
      setTeams(teamRows);
      setDepartments(deptRows);
      setUsers(userRows.filter((user) => user.account_subject_type === 'staff' && user.is_active));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل فرق الدعم.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const openForm = (team: SupportTeamRecord | null) => {
    setEditing(team);
    setForm({
      name: team?.name ?? '',
      memberIds: team?.members.map((member) => member.user_id) ?? [],
      departmentIds: [...(team?.department_ids ?? [])],
    });
    setOpen(true);
  };

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.name.trim() || form.memberIds.length === 0 || form.departmentIds.length === 0) {
      setError('الاسم والأعضاء والأقسام إجبارية.');
      return;
    }
    try {
      await saveSupportTeam(tenant.id, {
        id: editing?.id,
        name: form.name,
        memberIds: form.memberIds,
        departmentIds: form.departmentIds,
      });
      setOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ الفريق.');
    }
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">فرق الدعم</h1>
          <p className="mt-1 text-sm text-slate-600">كل فريق مسؤول عن مجموعة أقسام ويضم الموظفين المسؤولين عنها.</p>
        </div>
        <button type="button" onClick={() => openForm(null)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">
          <Plus className="h-4 w-4" /> فريق جديد
        </button>
      </header>
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}

      <div className="grid gap-3 sm:grid-cols-2">
        {loading ? <p className="text-sm text-slate-500">جارٍ التحميل...</p> : teams.length === 0 ? (
          <p className="text-sm text-slate-500">لا يوجد فرق.</p>
        ) : (
          teams.map((team) => (
            <div key={team.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900">{team.name}</p>
                  <p className="font-mono-tabular text-[11px] text-slate-500">{team.code}</p>
                </div>
                <div className="flex gap-1">
                  <button type="button" onClick={() => openForm(team)} className="rounded border border-slate-200 px-2 py-1 text-[11px]">تعديل</button>
                  <button
                    type="button"
                    onClick={() => void deleteSupportTeam(tenant.id, team.id).then(load).catch((err: Error) => setError(err.message))}
                    className="rounded border border-red-200 p-1 text-red-700"
                    aria-label={`حذف ${team.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">الأقسام: {team.department_names.join(' · ') || '—'}</p>
              <p className="mt-1 text-[11px] text-slate-500">الأعضاء: {team.members.map((member) => member.display_name).join(' · ') || '—'}</p>
            </div>
          ))
        )}
      </div>

      {open ? (
        <Modal title={editing ? 'تعديل فريق' : 'فريق دعم جديد'} onClose={() => setOpen(false)}>
          <form onSubmit={(event) => void handleSave(event)} className="mt-3 space-y-3">
            <label className="block text-xs font-semibold text-slate-600">
              اسم الفريق
              <input value={form.name} onChange={(event) => setForm((prev) => ({...prev, name: event.target.value}))} className="mt-1 w-full" required />
            </label>
            <div>
              <p className="text-xs font-semibold text-slate-600">الأعضاء *</p>
              <div className="mt-1 max-h-32 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                {users.map((user) => (
                  <label key={user.user_id} className="flex items-center gap-2 text-[11px]">
                    <input type="checkbox" checked={form.memberIds.includes(user.user_id)} onChange={() => setForm((prev) => ({...prev, memberIds: toggle(prev.memberIds, user.user_id)}))} />
                    {user.display_name} — {user.role_name}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-600">الأقسام *</p>
              <div className="mt-1 max-h-32 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                {departments.map((department) => (
                  <label key={department.id} className="flex items-center gap-2 text-[11px]">
                    <input type="checkbox" checked={form.departmentIds.includes(department.id)} onChange={() => setForm((prev) => ({...prev, departmentIds: toggle(prev.departmentIds, department.id)}))} />
                    {department.name}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">إلغاء</button>
              <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">حفظ</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tickets (staff)
// ---------------------------------------------------------------------------
export function SupportTicketsPage() {
  const {tenant} = useTenantWorkspace();
  const [tickets, setTickets] = useState<readonly SupportTicketRecord[]>([]);
  const [departments, setDepartments] = useState<readonly SupportDepartmentRecord[]>([]);
  const [clients, setClients] = useState<readonly ClientRecord[]>([]);
  const [users, setUsers] = useState<readonly TenantUserDirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<SupportTicketRecord | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({clientId: '', departmentId: '', subject: '', description: ''});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ticketRows, deptRows, clientRows, userRows] = await Promise.all([
        listSupportTickets(tenant.id),
        listSupportDepartments(tenant.id),
        listClients(tenant.id),
        listTenantUsersDirectory(tenant.id),
      ]);
      setTickets(ticketRows);
      setDepartments(deptRows.filter((row) => row.is_active));
      setClients(clientRows);
      setUsers(userRows.filter((user) => user.account_subject_type === 'staff' && user.is_active));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الشكاوي.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.clientId || !form.departmentId || !form.subject.trim() || !form.description.trim()) {
      setError('كل الحقول إجبارية.');
      return;
    }
    try {
      await createSupportTicketAsStaff(tenant.id, {
        clientId: form.clientId,
        departmentId: form.departmentId,
        subject: form.subject,
        description: form.description,
      });
      setCreateOpen(false);
      setForm({clientId: '', departmentId: '', subject: '', description: ''});
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء الشكوى.');
    }
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">الشكاوي</h1>
          <p className="mt-1 text-sm text-slate-600">شكاوي العملاء مع القسم والموظف المسؤول والحالة.</p>
        </div>
        <button type="button" onClick={() => setCreateOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">
          <Plus className="h-4 w-4" /> شكوى جديدة
        </button>
      </header>
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table data-responsive-table="true" className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3">الكود</th>
              <th className="px-4 py-3">تاريخ الإنشاء</th>
              <th className="px-4 py-3">العنوان</th>
              <th className="px-4 py-3">العميل</th>
              <th className="px-4 py-3">القسم</th>
              <th className="px-4 py-3">الحالة</th>
              <th className="px-4 py-3">الموظف</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : tickets.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">لا توجد شكاوي.</td></tr>
            ) : (
              tickets.map((ticket) => (
                <tr key={ticket.id} onClick={() => setActive(ticket)} className="cursor-pointer hover:bg-slate-50">
                  <td data-label="الكود" className="px-4 py-3 font-mono-tabular">{ticket.code}</td>
                  <td data-label="التاريخ" className="px-4 py-3">{formatDateTime(ticket.created_at)}</td>
                  <td data-label="العنوان" className="px-4 py-3 font-semibold">{ticket.subject}</td>
                  <td data-label="العميل" className="px-4 py-3">{ticket.client_name ?? '—'}</td>
                  <td data-label="القسم" className="px-4 py-3">{ticket.department_name ?? '—'}</td>
                  <td data-label="الحالة" className="px-4 py-3">
                    <StatusBadge tone={TICKET_STATUS_TONES[ticket.status]}>
                      {SUPPORT_TICKET_STATUS_LABELS[ticket.status]}
                    </StatusBadge>
                  </td>
                  <td data-label="الموظف" className="px-4 py-3">{ticket.assigned_name ?? 'بدون مسؤول'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {createOpen ? (
        <Modal title="شكوى جديدة" onClose={() => setCreateOpen(false)}>
          <form onSubmit={(event) => void handleCreate(event)} className="mt-3 space-y-3">
            <label className="block text-xs font-semibold text-slate-600">العميل
              <select value={form.clientId} onChange={(event) => setForm((prev) => ({...prev, clientId: event.target.value}))} className="mt-1 w-full" required>
                <option value="">اختر...</option>
                {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-600">القسم
              <select value={form.departmentId} onChange={(event) => setForm((prev) => ({...prev, departmentId: event.target.value}))} className="mt-1 w-full" required>
                <option value="">اختر...</option>
                {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-600">العنوان
              <input value={form.subject} onChange={(event) => setForm((prev) => ({...prev, subject: event.target.value}))} className="mt-1 w-full" required />
            </label>
            <label className="block text-xs font-semibold text-slate-600">التفاصيل
              <textarea rows={3} value={form.description} onChange={(event) => setForm((prev) => ({...prev, description: event.target.value}))} className="mt-1 w-full" required />
            </label>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">إلغاء</button>
              <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">حفظ</button>
            </div>
          </form>
        </Modal>
      ) : null}

      {active ? (
        <TicketDetail
          ticket={active}
          users={users}
          isStaff
          onClose={() => setActive(null)}
          onChanged={async () => {
            await load();
            setActive(null);
          }}
        />
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ticket detail + comments
// ---------------------------------------------------------------------------
function TicketDetail({
  ticket,
  users,
  isStaff,
  onClose,
  onChanged,
}: {
  readonly ticket: SupportTicketRecord;
  readonly users: readonly TenantUserDirectoryItem[];
  readonly isStaff: boolean;
  readonly onClose: () => void;
  readonly onChanged: () => Promise<void>;
}) {
  const {tenant} = useTenantWorkspace();
  const [comments, setComments] = useState<readonly SupportTicketCommentRecord[]>([]);
  const [body, setBody] = useState('');
  const [assignee, setAssignee] = useState(ticket.assigned_user_id ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadComments = useCallback(async () => {
    try {
      setComments(await listSupportTicketComments(tenant.id, ticket.id));
    } catch {
      setComments([]);
    }
  }, [tenant.id, ticket.id]);

  useEffect(() => {
    void loadComments();
  }, [loadComments]);

  const handleComment = async () => {
    if (!body.trim()) return;
    setBusy(true);
    try {
      await addSupportTicketComment(tenant.id, ticket.id, body, isStaff ? 'فريق الدعم' : 'العميل');
      setBody('');
      await loadComments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إضافة التعليق.');
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (status: SupportTicketStatus) => {
    setBusy(true);
    try {
      await setSupportTicketStatus(tenant.id, ticket.id, status);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث الحالة.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`${ticket.code} · ${ticket.subject}`} onClose={onClose}>
      {error ? <p role="alert" className="mt-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}
      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-slate-600">
        <p>الحالة: <strong>{SUPPORT_TICKET_STATUS_LABELS[ticket.status]}</strong></p>
        <p>القسم: <strong>{ticket.department_name ?? '—'}</strong></p>
        <p>العميل: <strong>{ticket.client_name ?? '—'}</strong></p>
        <p>الموظف: <strong>{ticket.assigned_name ?? 'بدون مسؤول'}</strong></p>
        <p>تاريخ الإنشاء: {formatDateTime(ticket.created_at)}</p>
        <p>آخر تعديل: {formatDateTime(ticket.updated_at)}</p>
      </div>
      <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">{ticket.description}</p>
      {ticket.attachment_path ? (
        <button
          type="button"
          onClick={() => {
            void getSignedAttachmentUrl('message-attachments', ticket.attachment_path!)
              .then((url) => window.open(url, '_blank', 'noopener,noreferrer'))
              .catch(() => setError('تعذر فتح الصورة المرفقة.'));
          }}
          className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Paperclip className="h-3.5 w-3.5" /> عرض الصورة المرفقة
        </button>
      ) : null}

      {isStaff ? (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="min-w-40 flex-1 text-[11px] font-semibold text-slate-600">تعيين إلى
            <select value={assignee} onChange={(event) => setAssignee(event.target.value)} className="mt-1 w-full">
              <option value="">اختر الموظف...</option>
              {users.map((user) => <option key={user.user_id} value={user.user_id}>{user.display_name}</option>)}
            </select>
          </label>
          <button
            type="button"
            disabled={!assignee || busy}
            onClick={() => void assignSupportTicket(tenant.id, ticket.id, assignee).then(onChanged).catch((err: Error) => setError(err.message))}
            className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
          >
            تعيين
          </button>
        </div>
      ) : null}

      <div className="mt-4">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800"><MessageSquare className="h-3.5 w-3.5" /> التعليقات</h3>
        <div className="mt-1 max-h-40 space-y-2 overflow-y-auto">
          {comments.length === 0 ? <p className="text-[11px] text-slate-500">لا يوجد تعليقات.</p> : comments.map((comment) => (
            <div key={comment.id} className="rounded-lg border border-slate-200 px-2.5 py-1.5">
              <p className="text-[10px] font-bold text-slate-500">{comment.author_name} · {formatDateTime(comment.created_at)}</p>
              <p className="text-[11.5px] text-slate-700">{comment.body}</p>
            </div>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <input value={body} onChange={(event) => setBody(event.target.value)} placeholder="اكتب تعليقًا..." className="flex-1" />
          <button type="button" disabled={busy || !body.trim()} onClick={() => void handleComment()} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">إضافة</button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
        {ticket.status !== 'closed' ? (
          <button type="button" disabled={busy} onClick={() => void changeStatus('closed')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">
            <CheckCircle2 className="h-3.5 w-3.5" /> إغلاق
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => void changeStatus('in_progress')} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">
            <RotateCcw className="h-3.5 w-3.5" /> إعادة فتح
          </button>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Client portal support
// ---------------------------------------------------------------------------
export function ClientSupportPage() {
  const {tenant, boundClientId} = useTenantWorkspace();
  const [tickets, setTickets] = useState<readonly SupportTicketRecord[]>([]);
  const [departments, setDepartments] = useState<readonly SupportDepartmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({departmentId: '', subject: '', description: ''});
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [active, setActive] = useState<SupportTicketRecord | null>(null);

  const load = useCallback(async () => {
    if (!boundClientId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [ticketRows, deptRows] = await Promise.all([
        listSupportTickets(tenant.id),
        listSupportDepartments(tenant.id),
      ]);
      setTickets(ticketRows.filter((ticket) => ticket.client_id === boundClientId));
      setDepartments(deptRows.filter((row) => row.is_active));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الشكاوي.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, boundClientId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.departmentId || !form.subject.trim() || !form.description.trim()) {
      setError('القسم والعنوان والتفاصيل إجبارية.');
      return;
    }
    try {
      const ticketId = await createSupportTicket(tenant.id, {
        departmentId: form.departmentId,
        subject: form.subject,
        description: form.description,
      });
      if (proofFile && ticketId) {
        try {
          const draft = await uploadPrivateAttachment(
            tenant.id,
            'message-attachments',
            'message',
            ticketId,
            proofFile,
            5,
          );
          await setSupportTicketAttachment(tenant.id, ticketId, draft.object_path);
        } catch {
          // Ticket is saved even when the image upload fails.
        }
      }
      setOpen(false);
      setProofFile(null);
      setForm({departmentId: '', subject: '', description: ''});
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء الشكوى.');
    }
  };

  const basePath = `${buildTenantBasePath(tenant.slug)}/app`;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">الشكاوي والدعم</h1>
          <p className="mt-1 text-sm text-slate-600">تابع شكاويك وتواصل مع فريق الدعم.</p>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">
          <Plus className="h-4 w-4" /> شكوى جديدة
        </button>
      </header>
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table data-responsive-table="true" className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3">الكود</th>
              <th className="px-4 py-3">التاريخ</th>
              <th className="px-4 py-3">العنوان</th>
              <th className="px-4 py-3">القسم</th>
              <th className="px-4 py-3">الحالة</th>
              <th className="px-4 py-3">الموظف</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : tickets.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">لا يوجد شكاوي.</td></tr>
            ) : (
              tickets.map((ticket) => (
                <tr key={ticket.id} onClick={() => setActive(ticket)} className="cursor-pointer hover:bg-slate-50">
                  <td data-label="الكود" className="px-4 py-3 font-mono-tabular">{ticket.code}</td>
                  <td data-label="التاريخ" className="px-4 py-3">{formatDateTime(ticket.created_at)}</td>
                  <td data-label="العنوان" className="px-4 py-3 font-semibold">{ticket.subject}</td>
                  <td data-label="القسم" className="px-4 py-3">{ticket.department_name ?? '—'}</td>
                  <td data-label="الحالة" className="px-4 py-3">{SUPPORT_TICKET_STATUS_LABELS[ticket.status]}</td>
                  <td data-label="الموظف" className="px-4 py-3">{ticket.assigned_name ?? 'بدون مسؤول'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Link to={basePath} className="text-xs font-semibold text-[var(--tenant-brand)]">العودة للوحة</Link>

      {open ? (
        <Modal title="شكوى جديدة" onClose={() => setOpen(false)}>
          <form onSubmit={(event) => void handleCreate(event)} className="mt-3 space-y-3">
            <label className="block text-xs font-semibold text-slate-600">القسم
              <select value={form.departmentId} onChange={(event) => setForm((prev) => ({...prev, departmentId: event.target.value}))} className="mt-1 w-full" required>
                <option value="">اختر القسم...</option>
                {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-600">العنوان
              <input value={form.subject} onChange={(event) => setForm((prev) => ({...prev, subject: event.target.value}))} className="mt-1 w-full" required />
            </label>
            <label className="block text-xs font-semibold text-slate-600">التفاصيل
              <textarea rows={3} value={form.description} onChange={(event) => setForm((prev) => ({...prev, description: event.target.value}))} className="mt-1 w-full" required />
            </label>
            <label className="block text-xs font-semibold text-slate-600">
              صورة توضيحية (اختياري)
              <input
                type="file"
                accept="image/*"
                aria-label="صورة الشكوى"
                onChange={(event) => setProofFile(event.target.files?.[0] ?? null)}
                className="mt-1 w-full text-[11px]"
              />
            </label>
            {proofFile ? (
              <p className="inline-flex items-center gap-1 text-[11px] text-emerald-700">
                <ImagePlus className="h-3.5 w-3.5" /> {proofFile.name}
              </p>
            ) : null}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">إلغاء</button>
              <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">إرسال</button>
            </div>
          </form>
        </Modal>
      ) : null}

      {active ? (
        <TicketDetail
          ticket={active}
          users={[]}
          isStaff={false}
          onClose={() => setActive(null)}
          onChanged={async () => {
            await load();
            setActive(null);
          }}
        />
      ) : null}
    </div>
  );
}

export function useStaffUsers(tenantId: string) {
  const [users, setUsers] = useState<readonly TenantUserDirectoryItem[]>([]);
  useEffect(() => {
    void listTenantUsersDirectory(tenantId)
      .then((rows) => setUsers(rows.filter((user) => user.account_subject_type === 'staff')))
      .catch(() => setUsers([]));
  }, [tenantId]);
  return useMemo(() => users, [users]);
}

export const SupportIcons = {Users};
