'use client'

import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FileClock,
  FileUp,
  Filter,
  Flame,
  FlaskConical,
  GraduationCap,
  Grid2X2,
  HardDriveDownload,
  Heart,
  HeartPulse,
  Inbox,
  KeyRound,
  LayoutGrid,
  List,
  LoaderCircle,
  LogOut,
  MapPin,
  Menu,
  MessageSquareText,
  Moon,
  Pencil,
  Phone,
  Mail,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Star,
  Sun,
  ThumbsUp,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  UserRoundCog,
  Users,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentType, type FormEvent, type ReactNode } from 'react'
import {
  bellSchedule,
  getAcademicEndpoint,
  getScheduleState,
  mutationContracts,
  normalizeAcademicResponse,
  type AcademicRecord,
  type AcademicResponse,
  type AcademicScreen,
  type BackendRole,
  type BackendUser,
  type Metric,
  type MutationFieldSource,
  type ScheduleState,
  type TelemetrySnapshot,
} from '@/lib/academic-contract'
import { backendFetch, clearAuthSession, readAuthSession, saveAuthSession } from '@/lib/backend-client'
import { mutateAcademicEndpoint, useLiveResource } from '@/lib/use-live-resource'

import { type SchoolSummary, useInstitutionalDirectory, useRoleScopeDepts, DepartmentOptions, FORM_MODAL_BACKDROP_CLASS, FORM_MODAL_SCRIM_CLASS, FORM_MODAL_PANEL_CLASS, FORM_MODAL_HEADER_CLASS, FORM_MODAL_CLOSE_CLASS, FORM_LABEL_CLASS, FORM_INPUT_CLASS, FORM_TEXTAREA_CLASS, FORM_CANCEL_BTN_CLASS, FORM_SUBMIT_BTN_CLASS, Panel, ConfirmActionModal, LoadingSkeleton, useBulkSelection, runBulkRequests, BulkActionBar } from '../components/shared/app-primitives'
import { TimetableMasterView } from '../components/timetable/timetable-views'
import { FacultyAvatar } from '../components/cards/domain-cards'
export function FacultyDirectoryTableView({
  records,
  user,
  clockState,
  onInspectFaculty,
}: {
  records: AcademicRecord[]
  user: BackendUser
  clockState?: ScheduleState
  onInspectFaculty: (staffId: string, name: string) => void
}) {
  const { isGlobal, deanSchool, allowedDepts, defaultDept, canGovernDept } = useRoleScopeDepts(user)
  const singleDeptMode = !isGlobal && user.role !== 'DEAN'
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'TEACHING' | 'NON_TEACHING'>('ALL')
  const [workloadFilter, setWorkloadFilter] = useState<'ALL' | 'OVERLOADED' | 'OPTIMAL' | 'LIGHT'>('ALL')
  const [cadreFilter, setCadreFilter] = useState<'ALL' | 'PROFESSOR' | 'ASSOCIATE' | 'ASSISTANT' | 'TECHNICAL'>('ALL')
  const [sortBy, setSortBy] = useState<'workload_desc' | 'workload_asc' | 'name_asc' | 'dept_asc' | 'pnr_asc'>('workload_desc')
  const [deptFilter, setDeptFilter] = useState<string>(() => (singleDeptMode ? defaultDept : 'ALL'))
  const [searchTerm, setSearchTerm] = useState('')
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const [availDay, setAvailDay] = useState<string>(
    clockState?.day && clockState.day !== 'SUNDAY' ? clockState.day : 'MONDAY'
  )
  const [availPeriod, setAvailPeriod] = useState<number>(clockState?.period || 1)
  const [availFilter, setAvailFilter] = useState<'ALL' | 'FREE' | 'BUSY'>('ALL')

  useEffect(() => {
    if (singleDeptMode && defaultDept && deptFilter !== defaultDept) {
      setDeptFilter(defaultDept)
    }
  }, [singleDeptMode, defaultDept, deptFilter])
  const canManageStaff = ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR'].includes(user.role)
  const canDeleteStaff = ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN'].includes(user.role)
  const [staffModal, setStaffModal] = useState<{
    mode: 'create' | 'edit'
    staff_id: string
    full_name: string
    department_id: string
    category: 'TEACHING' | 'NON_TEACHING'
    designation: string
    official_email: string
    lab_responsibility: string
  } | null>(null)
  const [deletingStaff, setDeletingStaff] = useState<{ id: string; name: string } | null>(null)
  const [staffSaving, setStaffSaving] = useState(false)
  const [staffModalError, setStaffModalError] = useState<string | null>(null)

  const handleSaveStaff = async (e: FormEvent) => {
    e.preventDefault()
    if (!staffModal) return
    setStaffSaving(true)
    setStaffModalError(null)
    try {
      const url = staffModal.mode === 'create'
        ? '/api/v1/staff'
        : `/api/v1/staff/${encodeURIComponent(staffModal.staff_id)}`
      const raw = await backendFetch(url, {
        method: staffModal.mode === 'create' ? 'POST' : 'PUT',
        body: JSON.stringify({
          staff_id: staffModal.staff_id.trim() || undefined,
          full_name: staffModal.full_name.trim(),
          department_id: staffModal.department_id,
          category: staffModal.category,
          designation: staffModal.designation.trim(),
          official_email: staffModal.official_email.trim(),
          lab_responsibility: staffModal.lab_responsibility.trim(),
        }),
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.status === 'error' || res?.success === false) {
        throw new Error(res?.message || 'Failed to save staff member')
      }
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `Staff member "${staffModal.full_name.trim()}" saved.`, type: 'success' },
      }))
      setStaffModal(null)
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setStaffModalError(err?.message || 'Failed to save staff member.')
    } finally {
      setStaffSaving(false)
    }
  }

  const handleConfirmDeleteStaff = async () => {
    if (!deletingStaff) return
    setStaffSaving(true)
    setStaffModalError(null)
    try {
      const raw = await backendFetch(`/api/v1/staff/${encodeURIComponent(deletingStaff.id)}`, {
        method: 'DELETE',
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.status === 'error' || res?.success === false) {
        throw new Error(res?.message || 'Failed to remove staff member')
      }
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `Staff member "${deletingStaff.name}" removed.`, type: 'success' },
      }))
      setDeletingStaff(null)
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setStaffModalError(err?.message || 'Failed to delete staff member.')
    } finally {
      setStaffSaving(false)
    }
  }

  useEffect(() => {
    if (clockState?.day && clockState.day !== 'SUNDAY') setAvailDay(clockState.day)
    if (clockState?.period) setAvailPeriod(clockState.period)
  }, [clockState?.day, clockState?.period])

  const freeFacResource = useLiveResource<{
    success: boolean
    data: {
      availableFacultyCount: number
      busyFacultyCount: number
      availableFaculty: Array<{ staff_id: string }>
      busyFaculty: Array<{ staff_id: string; conflict_details: string | null }>
    }
  }>(`/api/v1/availability/free-faculty?day=${encodeURIComponent(availDay)}&period=${availPeriod}&department=ALL`)

  const { freeSet, busyMap } = useMemo(() => {
    const fSet = new Set<string>()
    const bMap: Record<string, string> = {}
    const payload = freeFacResource.data?.data
    if (payload) {
      ; (payload.availableFaculty || []).forEach((f) => fSet.add(String(f.staff_id)))
        ; (payload.busyFaculty || []).forEach((f) => {
          bMap[String(f.staff_id)] = f.conflict_details || 'Scheduled in class'
        })
    }
    return { freeSet: fSet, busyMap: bMap }
  }, [freeFacResource.data])

  const filtered = useMemo(() => {
    let list = records.filter((r) => {
      const meta = r.meta || {}
      const sid = String(meta.staff_id || r.id)
      const isNonTeach = String(meta.category || '').toUpperCase() === 'NON_TEACHING'
      if (categoryFilter !== 'ALL') {
        const cat = String(meta.category || '').toUpperCase()
        if (cat !== categoryFilter) return false
      }
      if (availFilter === 'FREE') {
        if (isNonTeach || !freeSet.has(sid)) return false
      } else if (availFilter === 'BUSY') {
        if (isNonTeach || !busyMap[sid]) return false
      }
      if (deptFilter !== 'ALL') {
        const d = String(meta.department_id || '').toUpperCase()
        if (d !== deptFilter) return false
      }

      // Cadre filter
      const desig = String(meta.designation || '').toUpperCase()
      if (cadreFilter === 'PROFESSOR' && (!desig.includes('PROFESSOR') || desig.includes('ASST') || desig.includes('ASSOCIATE'))) return false
      if (cadreFilter === 'ASSOCIATE' && !desig.includes('ASSOCIATE')) return false
      if (cadreFilter === 'ASSISTANT' && (!desig.includes('ASSISTANT') && !desig.includes('ASST'))) return false
      if (cadreFilter === 'TECHNICAL' && String(meta.category || '').toUpperCase() !== 'NON_TEACHING') return false

      // Workload filter
      const totalPeriods = Number(meta.total_periods_per_week ?? 16)
      if (workloadFilter === 'OVERLOADED' && totalPeriods <= 18) return false
      if (workloadFilter === 'OPTIMAL' && (totalPeriods < 14 || totalPeriods > 18)) return false
      if (workloadFilter === 'LIGHT' && totalPeriods >= 14) return false

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const nameMatch = r.title.toLowerCase().includes(q)
        const pnrMatch = String(meta.pnr || meta.staff_id || r.id).toLowerCase().includes(q)
        const desigMatch = String(meta.designation || '').toLowerCase().includes(q)
        const emailMatch = String(meta.official_email || meta.email || '').toLowerCase().includes(q)
        if (!nameMatch && !pnrMatch && !desigMatch && !emailMatch) return false
      }
      return true
    })

    list.sort((a, b) => {
      const metaA = a.meta || {}
      const metaB = b.meta || {}
      if (sortBy === 'workload_desc') return Number(metaB.total_periods_per_week ?? 16) - Number(metaA.total_periods_per_week ?? 16)
      if (sortBy === 'workload_asc') return Number(metaA.total_periods_per_week ?? 16) - Number(metaB.total_periods_per_week ?? 16)
      if (sortBy === 'name_asc') return a.title.localeCompare(b.title)
      if (sortBy === 'dept_asc') return String(metaA.department_id || '').localeCompare(String(metaB.department_id || ''))
      if (sortBy === 'pnr_asc') return String(metaA.pnr || a.id).localeCompare(String(metaB.pnr || b.id))
      return 0
    })

    return list
  }, [records, categoryFilter, workloadFilter, cadreFilter, sortBy, deptFilter, searchTerm, availFilter, freeSet, busyMap])

  const teachingCount = records.filter((r) => String(r.meta?.category || '').toUpperCase() === 'TEACHING').length
  const nonTeachingCount = records.filter((r) => String(r.meta?.category || '').toUpperCase() === 'NON_TEACHING').length
  const freeMatchedCount = useMemo(
    () => records.filter((r) => String(r.meta?.category || '').toUpperCase() !== 'NON_TEACHING' && freeSet.has(String(r.meta?.staff_id || r.id))).length,
    [records, freeSet]
  )
  const busyMatchedCount = useMemo(
    () => records.filter((r) => String(r.meta?.category || '').toUpperCase() !== 'NON_TEACHING' && Boolean(busyMap[String(r.meta?.staff_id || r.id)])).length,
    [records, busyMap]
  )

  const deletableStaffIds = useMemo(
    () =>
      canDeleteStaff
        ? filtered
            .filter((r) => canGovernDept(String(r.meta?.department_id || 'CSE')))
            .map((r) => String(r.meta?.staff_id || r.id))
        : [],
    [canDeleteStaff, filtered, canGovernDept]
  )
  const staffSel = useBulkSelection(deletableStaffIds)
  const [bulkDeletingStaff, setBulkDeletingStaff] = useState(false)
  const [confirmBulkDeleteStaff, setConfirmBulkDeleteStaff] = useState(false)

  const handleBulkDeleteStaff = async () => {
    setBulkDeletingStaff(true)
    try {
      await runBulkRequests(
        staffSel.selectedList,
        (id) => `/api/v1/staff/${encodeURIComponent(id)}`,
        { method: 'DELETE', label: 'faculty / staff profiles' }
      )
      staffSel.clear()
      setConfirmBulkDeleteStaff(false)
    } finally {
      setBulkDeletingStaff(false)
    }
  }

  return (
    <div className="space-y-4">
      {canDeleteStaff && deletableStaffIds.length > 0 && (
        <BulkActionBar
          totalCount={deletableStaffIds.length}
          selectedCount={staffSel.selectedCount}
          allSelected={staffSel.allSelected}
          onToggleAll={staffSel.toggleAll}
          onClear={staffSel.clear}
          onDeleteSelected={() => setConfirmBulkDeleteStaff(true)}
          deleting={bulkDeletingStaff}
          itemLabel="staff records"
          deleteLabel="Delete Selected"
        />
      )}
      {confirmBulkDeleteStaff && (
        <ConfirmActionModal
          title="Delete Selected Faculty & Staff?"
          subject={`${staffSel.selectedCount} selected profile(s)`}
          description="Removes all selected faculty and technical staff profiles from the directory and releases assigned slots."
          confirmLabel={`Delete ${staffSel.selectedCount} Profiles`}
          loading={bulkDeletingStaff}
          onClose={() => setConfirmBulkDeleteStaff(false)}
          onConfirm={handleBulkDeleteStaff}
        />
      )}
      {/* Category Pills & Filters */}
      <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl space-y-3 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center gap-2 w-full sm:w-80">
            <div className="relative flex-1">
              <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#758386]" />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by faculty name, Staff ID, email..."
                className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-9 pr-3 text-xs outline-none focus:border-[#08747c]"
              />
            </div>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              className="md:hidden inline-flex h-9 items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] shrink-0 cursor-pointer"
            >
              <Filter size={13} />
              <span>{mobileFiltersOpen ? 'Hide' : 'Filters'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1">
              <button
                onClick={() => setCategoryFilter('ALL')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${categoryFilter === 'ALL'
                    ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                    : 'text-[#647376] dark:text-[#8ea5a3]'
                  }`}
              >
                All Staff ({records.length})
              </button>
              <button
                onClick={() => setCategoryFilter('TEACHING')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${categoryFilter === 'TEACHING'
                    ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                    : 'text-[#647376] dark:text-[#8ea5a3]'
                  }`}
              >
                Faculty ({teachingCount})
              </button>
              <button
                onClick={() => setCategoryFilter('NON_TEACHING')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${categoryFilter === 'NON_TEACHING'
                    ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                    : 'text-[#647376] dark:text-[#8ea5a3]'
                  }`}
              >
                Technical Staff ({nonTeachingCount})
              </button>
            </div>

            <select
              value={deptFilter}
              disabled={singleDeptMode}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none disabled:opacity-75"
            >
              <DepartmentOptions showAllOption={!singleDeptMode} allLabel="All Departments" includeValue={deptFilter} allowedDepts={allowedDepts} />
            </select>
          </div>
        </div>

        {/* Workload, Cadre, and Sorting Bar */}
        <div className={`${mobileFiltersOpen ? 'flex' : 'hidden md:flex'} flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-[#edf2f1] dark:border-[#124349]`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Workload Status:</span>
            <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1">
              {(['ALL', 'OVERLOADED', 'OPTIMAL', 'LIGHT'] as const).map((w) => (
                <button
                  key={w}
                  onClick={() => setWorkloadFilter(w)}
                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition ${workloadFilter === w
                      ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                      : 'text-[#647376] dark:text-[#8ea5a3]'
                    }`}
                >
                  {w === 'ALL' ? 'All' : w === 'OVERLOADED' ? '>18 hrs' : w === 'OPTIMAL' ? '14-18 hrs' : '<14 hrs'}
                </button>
              ))}
            </div>

            <span className="text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3] ml-2">Academic Cadre:</span>
            <select
              value={cadreFilter}
              onChange={(e) => setCadreFilter(e.target.value as any)}
              className="h-8 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
            >
              <option value="ALL">All Cadres</option>
              <option value="PROFESSOR">Professors</option>
              <option value="ASSOCIATE">Associate Professors</option>
              <option value="ASSISTANT">Assistant Professors</option>
              <option value="TECHNICAL">Technical Assistants</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Sort Roster:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="h-8 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
            >
              <option value="workload_desc">Teaching Load (Highest First)</option>
              <option value="workload_asc">Teaching Load (Lowest First)</option>
              <option value="name_asc">Faculty Name (A → Z)</option>
              <option value="dept_asc">Department (A → Z)</option>
              <option value="pnr_asc">Staff ID (A → Z)</option>
            </select>
          </div>
        </div>

        {/* Live Bell Period Status Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-[#edf2f1] dark:border-[#124349]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
              <Clock size={12} />
              Live Status ({availDay.slice(0, 3)} · P{availPeriod}):
            </span>
            <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-0.5">
              <button
                type="button"
                onClick={() => setAvailFilter('ALL')}
                className={`rounded px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer ${availFilter === 'ALL'
                    ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                    : 'text-[#647376] dark:text-[#8ea5a3]'
                  }`}
              >
                All ({records.length})
              </button>
              <button
                onClick={() => setAvailFilter('FREE')}
                className={`rounded px-2 py-0.5 text-[10px] font-semibold transition ${availFilter === 'FREE'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-emerald-700 dark:text-emerald-400'
                  }`}
              >
                Free ({freeMatchedCount})
              </button>
              <button
                onClick={() => setAvailFilter('BUSY')}
                className={`rounded px-2 py-0.5 text-[10px] font-semibold transition ${availFilter === 'BUSY'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-amber-700 dark:text-amber-400'
                  }`}
              >
                Busy ({busyMatchedCount})
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono text-[#647376] dark:text-[#8ea5a3]">
              Showing {filtered.length} of {records.length} staff · {availDay.slice(0, 3)} P{availPeriod}
            </span>
            {canManageStaff && (
              <button
                type="button"
                onClick={() => {
                  setStaffModalError(null)
                  setStaffModal({
                    mode: 'create',
                    staff_id: '',
                    full_name: '',
                    department_id: defaultDept,
                    category: 'TEACHING',
                    designation: 'Assistant Professor',
                    official_email: '',
                    lab_responsibility: '',
                  })
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#08747c] px-3 text-xs font-semibold text-white shadow-xs hover:bg-[#003135] btn-interactive cursor-pointer"
              >
                <UserPlus size={13} />
                Add Staff
              </button>
            )}
          </div>
        </div>
      </Panel>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-2.5 stagger-grid">
        {filtered.length === 0 ? (
          <Panel className="p-6 text-center text-xs text-[#7a898c]">
            No staff members matched the active filters for {availDay} P{availPeriod}.
          </Panel>
        ) : (
          filtered.map((record) => {
            const meta = record.meta || {}
            const staffId = String(meta.staff_id || record.id)
            const pnr = String(meta.pnr || staffId)
            const isNonTeaching = String(meta.category || '').toUpperCase() === 'NON_TEACHING'
            const dept = String(meta.department_id || 'CSE')
            const designation = String(meta.designation || 'Faculty')
            const email = String(meta.official_email || meta.email || '')
            const totalPeriods = Number(meta.total_periods_per_week ?? 16)
            const isFreeNow = !isNonTeaching && freeSet.has(staffId)

            return (
              <Panel key={`card-${record.id}`} className="p-3.5 space-y-2.5 border border-[#dce4e3] dark:border-[#124349]">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {canDeleteStaff && canGovernDept(dept) && (
                      <input
                        type="checkbox"
                        checked={staffSel.isSelected(staffId)}
                        onChange={() => staffSel.toggle(staffId)}
                        aria-label={`Select ${record.title}`}
                        className="h-3.5 w-3.5 rounded accent-[#08747c] cursor-pointer shrink-0"
                      />
                    )}
                    <FacultyAvatar name={record.title} photo={meta.photo_url ? String(meta.photo_url) : null} size="sm" />
                    <div className="min-w-0">
                      <span className="font-semibold text-[#003135] dark:text-[#e0f2fe] text-xs block truncate">{record.title}</span>
                      <span className="font-mono text-[10px] text-[#08747c] dark:text-[#55d6dc] font-bold">{pnr} · {dept}</span>
                    </div>
                  </div>
                  <span className={`shrink-0 text-[9px] font-bold px-2 py-0.5 rounded-full ${isFreeNow ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300' : 'bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]'
                    }`}>
                    {isNonTeaching ? 'Technical' : isFreeNow ? `Free P${availPeriod}` : `${totalPeriods} hrs/wk`}
                  </span>
                </div>
                <div className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                  <span>{designation}</span>
                  {email && <span className="block font-mono text-[10px] truncate mt-0.5">{email}</span>}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-[#edf2f1] dark:border-[#124349]">
                  {!isNonTeaching && (
                    <button
                      type="button"
                      onClick={() => onInspectFaculty(staffId, record.title)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] px-2.5 py-1 text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc]"
                    >
                      <CalendarDays size={11} /> Timetable
                    </button>
                  )}
                  {canManageStaff && canGovernDept(dept) && (
                    <button
                      type="button"
                      onClick={() => {
                        setStaffModalError(null)
                        setStaffModal({
                          mode: 'edit',
                          staff_id: staffId,
                          full_name: record.title,
                          department_id: dept,
                          category: isNonTeaching ? 'NON_TEACHING' : 'TEACHING',
                          designation,
                          official_email: email,
                          lab_responsibility: String(meta.lab_responsibility || ''),
                        })
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] px-2 py-1 text-[11px] font-semibold text-[#08747c] dark:text-[#55d6dc]"
                    >
                      <Pencil size={11} /> Edit
                    </button>
                  )}
                  {canDeleteStaff && canGovernDept(dept) && (
                    <button
                      type="button"
                      onClick={() => {
                        setStaffModalError(null)
                        setDeletingStaff({ id: staffId, name: record.title })
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/40 px-2 py-1 text-[11px] font-semibold text-red-600"
                    >
                      <Trash2 size={11} /> Delete
                    </button>
                  )}
                </div>
              </Panel>
            )
          })
        )}
      </div>

      {/* High-Density Staff Roster Table (Desktop md+) */}
      <div className="hidden md:block overflow-auto max-h-[calc(100vh-405px)] rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
        <table className="w-full min-w-[960px] border-collapse text-left text-xs stagger-table">
          <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#031d21]">
            <tr className="border-b border-[#dce4e3] dark:border-[#124349]">
              {canDeleteStaff && (
                <th className="w-9 p-3">
                  <input
                    type="checkbox"
                    checked={staffSel.allSelected}
                    onChange={staffSel.toggleAll}
                    aria-label="Select all staff"
                    className="h-3.5 w-3.5 rounded accent-[#08747c] cursor-pointer"
                  />
                </th>
              )}
              <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Staff Member &amp; ID</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Cadre & Designation</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Department</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Academic Workload / Custody</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">
                {availDay.slice(0, 3)} P{availPeriod} Status
              </th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Official Contact</th>
              <th className="p-3 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((record) => {
              const meta = record.meta || {}
              const staffId = String(meta.staff_id || record.id)
              const pnr = String(meta.pnr || staffId)
              const isNonTeaching = String(meta.category || '').toUpperCase() === 'NON_TEACHING'
              const dept = String(meta.department_id || 'CSE')
              const designation = String(meta.designation || 'Faculty')
              const email = String(meta.official_email || meta.email || '')
              const totalPeriods = Number(meta.total_periods_per_week ?? 16)
              const theoryPeriods = Number(meta.theory_periods ?? 10)
              const labPeriods = Number(meta.lab_periods ?? 6)
              const isOverloaded = totalPeriods > 20
              const isOptimal = totalPeriods >= 14 && totalPeriods <= 18

              return (
                <tr
                  key={record.id}
                  className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors"
                >
                  <td className="p-3">
                    <div className="flex items-center gap-2.5">
                      <FacultyAvatar name={record.title} photo={meta.photo_url ? String(meta.photo_url) : null} size="sm" />
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 text-xs block">
                          {record.title}
                        </span>
                        <span className="font-mono text-[10px] text-[#08747c] dark:text-[#55d6dc] block font-bold">
                          {pnr}
                        </span>
                      </div>
                    </div>
                  </td>

                  <td className="p-3">
                    <span className="text-slate-800 dark:text-slate-200 font-medium block">
                      {designation}
                    </span>
                    <span className={`inline-block font-mono text-[9px] font-bold px-1.5 py-0.5 rounded mt-0.5 ${isNonTeaching
                        ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                        : 'bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]'
                      }`}>
                      {isNonTeaching ? 'TECHNICAL' : 'TEACHING'}
                    </span>
                  </td>

                  <td className="p-3">
                    <span className="inline-block font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#f0f4f3] dark:bg-[#072a2f] text-[#003135] dark:text-[#55d6dc]">
                      {dept}
                    </span>
                  </td>

                  <td className="p-3 max-w-xs">
                    {isNonTeaching ? (
                      <div>
                        <span className="inline-flex items-center gap-1 font-semibold text-xs text-[#024950] dark:text-[#55d6dc]">
                          <FlaskConical size={12} />
                          Laboratory Technical Custody
                        </span>
                        <span className="block text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                          Assigned to Department Practical Infrastructure
                        </span>
                      </div>
                    ) : (
                      <div>
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {totalPeriods} / 18 hrs/week
                          </span>
                          <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${isOverloaded
                              ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                              : isOptimal
                                ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                            }`}>
                            {isOverloaded ? 'Overloaded' : isOptimal ? 'Optimal' : 'Normal Load'}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#e8efee] dark:bg-[#07363d] overflow-hidden flex">
                          <div
                            className="bg-[#08747c]"
                            style={{ width: `${Math.min(100, (theoryPeriods / 18) * 100)}%` }}
                            title={`Theory: ${theoryPeriods} hrs`}
                          />
                          <div
                            className="bg-[#0fa4af]"
                            style={{ width: `${Math.min(100, (labPeriods / 18) * 100)}%` }}
                            title={`Labs: ${labPeriods} hrs`}
                          />
                        </div>
                        <span className="block text-[10px] text-[#7a898c] dark:text-[#7ba09d] mt-1 font-mono">
                          Theory: {theoryPeriods}h · Labs: {labPeriods}h
                        </span>
                      </div>
                    )}
                  </td>

                  <td className="p-3">
                    {isNonTeaching ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        On Lab Custody
                      </span>
                    ) : freeSet.has(staffId) ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-900/40 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 size={11} />
                        FREE · P{availPeriod}
                      </span>
                    ) : busyMap[staffId] ? (
                      <div className="max-w-[190px]">
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                          IN SESSION
                        </span>
                        <span className="block truncate text-[10px] text-[#647376] dark:text-[#8ea5a3] mt-0.5" title={busyMap[staffId]}>
                          {busyMap[staffId]}
                        </span>
                      </div>
                    ) : (
                      <span className="text-[11px] text-[#7a898c]">
                        {freeFacResource.loading ? 'Checking…' : '—'}
                      </span>
                    )}
                  </td>

                  <td className="p-3">
                    {email ? (
                      <a
                        href={`mailto:${email}`}
                        className="text-xs font-mono text-[#08747c] dark:text-[#55d6dc] hover:underline"
                      >
                        {email}
                      </a>
                    ) : (
                      <span className="text-[11px] text-[#7a898c]">—</span>
                    )}
                  </td>

                  <td className="p-3 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      {!isNonTeaching ? (
                        <button
                          type="button"
                          onClick={() => onInspectFaculty(staffId, record.title)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#f0f4f3] dark:hover:bg-[#0a353b] btn-interactive cursor-pointer"
                        >
                          <CalendarDays size={12} />
                          View Timetable
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#a0afac] px-1.5">On Duty</span>
                      )}
                      {canManageStaff && canGovernDept(dept) && (
                        <button
                          type="button"
                          onClick={() => {
                            setStaffModalError(null)
                            setStaffModal({
                              mode: 'edit',
                              staff_id: staffId,
                              full_name: record.title,
                              department_id: dept,
                              category: isNonTeaching ? 'NON_TEACHING' : 'TEACHING',
                              designation,
                              official_email: email,
                              lab_responsibility: String(meta.lab_responsibility || ''),
                            })
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2 py-1 text-[11px] font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#ebf7f6] dark:hover:bg-[#0a353b] btn-interactive cursor-pointer"
                        >
                          <Pencil size={11} />
                          Edit
                        </button>
                      )}
                      {canDeleteStaff && canGovernDept(dept) && (
                        <button
                          type="button"
                          onClick={() => {
                            setStaffModalError(null)
                            setDeletingStaff({ id: staffId, name: record.title })
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50/70 dark:bg-[#331114]/70 px-2 py-1 text-[11px] font-semibold text-red-600 dark:text-red-300 hover:bg-red-100 btn-interactive cursor-pointer"
                        >
                          <Trash2 size={11} />
                          Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="p-8 text-center text-xs text-[#7a898c]">
                  No staff members matched the active filters for {availDay} P{availPeriod}.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {staffModal && (
        <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
          <div className={FORM_MODAL_SCRIM_CLASS} onClick={() => setStaffModal(null)} />
          <div className={`${FORM_MODAL_PANEL_CLASS} max-w-lg`}>
            <header className={FORM_MODAL_HEADER_CLASS}>
              <div className="min-w-0 flex-1 pr-3">
                <span className="font-mono text-[10px] font-bold uppercase text-[#08747c] dark:text-[#38e0d2]">
                  Departmental Staff Directory
                </span>
                <h2 className="text-sm font-bold text-[#003135] dark:text-[#f4f9fb] truncate">
                  {staffModal.mode === 'create' ? 'Register Staff Member' : `Edit Staff · ${staffModal.full_name}`}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close staff form"
                onClick={() => setStaffModal(null)}
                className={FORM_MODAL_CLOSE_CLASS}
              >
                <X size={16} />
              </button>
            </header>
            <form onSubmit={handleSaveStaff} className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
              {staffModalError && (
                <div className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 p-2.5 text-xs text-red-700 dark:text-red-300">
                  {staffModalError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={FORM_LABEL_CLASS}>Full Name *</label>
                  <input
                    required
                    value={staffModal.full_name}
                    onChange={(e) => setStaffModal((s) => s ? { ...s, full_name: e.target.value } : s)}
                    placeholder="Faculty or Technical Staff Name"
                    className={FORM_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>Staff ID</label>
                  <input
                    disabled={staffModal.mode === 'edit'}
                    value={staffModal.staff_id}
                    onChange={(e) => setStaffModal((s) => s ? { ...s, staff_id: e.target.value } : s)}
                    placeholder="Optional (auto-generated)"
                    className={`${FORM_INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>Department *</label>
                  <select
                    value={staffModal.department_id}
                    disabled={!['SUPER_ADMIN', 'DEAN'].includes(user.role)}
                    onChange={(e) => setStaffModal((s) => s ? { ...s, department_id: e.target.value } : s)}
                    className={`${FORM_INPUT_CLASS} font-semibold`}
                  >
                    <DepartmentOptions includeValue={staffModal.department_id} allowedDepts={allowedDepts} />
                  </select>
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>Category</label>
                  <select
                    value={staffModal.category}
                    onChange={(e) => setStaffModal((s) => s ? { ...s, category: e.target.value as 'TEACHING' | 'NON_TEACHING' } : s)}
                    className={`${FORM_INPUT_CLASS} font-semibold`}
                  >
                    <option value="TEACHING">Teaching Faculty</option>
                    <option value="NON_TEACHING">Non-Teaching / Lab Technical</option>
                  </select>
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>Designation *</label>
                  <input
                    required
                    value={staffModal.designation}
                    onChange={(e) => setStaffModal((s) => s ? { ...s, designation: e.target.value } : s)}
                    placeholder="e.g. Associate Professor"
                    className={FORM_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>Official Email</label>
                  <input
                    type="email"
                    value={staffModal.official_email}
                    onChange={(e) => setStaffModal((s) => s ? { ...s, official_email: e.target.value } : s)}
                    placeholder="staff@gmrit.edu.in"
                    className={`${FORM_INPUT_CLASS} font-mono`}
                  />
                </div>
              </div>
              <div>
                <label className={FORM_LABEL_CLASS}>Laboratory Responsibility (Optional)</label>
                <input
                  value={staffModal.lab_responsibility}
                  onChange={(e) => setStaffModal((s) => s ? { ...s, lab_responsibility: e.target.value } : s)}
                  placeholder="Lab custody or coordination assignment"
                  className={FORM_INPUT_CLASS}
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#e3e9e8] dark:border-[#2e4656]">
                <button type="button" onClick={() => setStaffModal(null)} className={FORM_CANCEL_BTN_CLASS}>
                  Cancel
                </button>
                <button type="submit" disabled={staffSaving} className={FORM_SUBMIT_BTN_CLASS}>
                  {staffSaving ? <LoaderCircle size={13} className="animate-spin" /> : <Save size={13} />}
                  Save Staff
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletingStaff && (
        <ConfirmActionModal
          title="Remove Staff Member?"
          subject={deletingStaff.name}
          description="Staff members currently assigned to scheduled timetable slots cannot be removed until reassigned."
          confirmLabel="Remove Staff"
          loading={staffSaving}
          error={staffModalError}
          onClose={() => setDeletingStaff(null)}
          onConfirm={handleConfirmDeleteStaff}
        />
      )}
    </div>
  )
}

export function PeerSubstitutionModal({
  user,
  onClose,
  onSuccess,
}: {
  user: BackendUser
  onClose: () => void
  onSuccess: () => void
}) {
  const [facultyList, setFacultyList] = useState<any[]>([])
  const [loadingFaculty, setLoadingFaculty] = useState(true)
  const [substituteFacultyId, setSubstituteFacultyId] = useState('')
  const [dayOfWeek, setDayOfWeek] = useState('MONDAY')
  const [periodIndex, setPeriodIndex] = useState('1')
  const [leaveDate, setLeaveDate] = useState(() => new Date().toISOString().split('T')[0])
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const loadStaff = async () => {
      try {
        setLoadingFaculty(true)
        const raw = await backendFetch(`/api/v1/staff?category=TEACHING`)
        if (raw.ok) {
          const res = (await raw.json()) as any
          if (res.success && Array.isArray(res.data)) {
            const available = res.data.filter(
              (f: any) =>
                f.staff_id !== user.pnr &&
                f.staff_id !== user.userId &&
                (!user.email || String(f.official_email || '').toLowerCase() !== user.email.toLowerCase())
            )
            setFacultyList(available)
            if (available.length > 0) {
              setSubstituteFacultyId(available[0].staff_id)
            }
          }
        }
      } catch (e) {
        console.error(e)
      } finally {
        setLoadingFaculty(false)
      }
    }
    loadStaff()
  }, [user])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!substituteFacultyId) {
      setError('Please select a substitute faculty member.')
      return
    }
    if (!reason.trim()) {
      setError('Please provide a reason for the substitution.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const raw = await backendFetch('/api/v1/substitutions', {
        method: 'POST',
        body: JSON.stringify({
          originalFacultyId: user.pnr || user.userId,
          substituteFacultyId,
          dayOfWeek,
          periodIndex: parseInt(periodIndex, 10),
          leaveDate,
          reason,
        }),
      })
      const res = (await raw.json()) as any
      if (!raw.ok) throw new Error(res.message || 'Substitution request failed')
      window.dispatchEvent(
        new CustomEvent('gmritdu:toast', {
          detail: {
            message: 'Direct substitution requested! Peer faculty can directly accept/decline.',
            type: 'success',
          },
        })
      )
      window.dispatchEvent(new Event('gmritdu:data-change'))
      onSuccess()
      onClose()
    } catch (err: any) {
      setError(err.message || 'Failed to request substitution')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
      <div className={FORM_MODAL_SCRIM_CLASS} onClick={onClose} />
      <div className={`${FORM_MODAL_PANEL_CLASS} max-w-lg`}>
        <header className={FORM_MODAL_HEADER_CLASS}>
          <div className="flex items-center gap-2">
            <UserCheck className="text-[#08747c] dark:text-[#38e0d2]" size={20} />
            <h2 className="text-sm sm:text-base font-bold text-[#003135] dark:text-[#f4f9fb]">
              Request Peer Class Substitution
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close modal" className={FORM_MODAL_CLOSE_CLASS}>
            <X size={16} />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 p-3 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <label className={FORM_LABEL_CLASS}>
              Faculty on Leave
            </label>
            <input
              type="text"
              value={`${user.fullName} (${user.pnr || user.userId || 'Self'})`}
              disabled
              className={`${FORM_INPUT_CLASS} cursor-not-allowed`}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className={FORM_LABEL_CLASS}>
                Day of Week
              </label>
              <select
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(e.target.value)}
                className={`${FORM_INPUT_CLASS} font-semibold`}
              >
                {['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'].map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            <div>
              <label className={FORM_LABEL_CLASS}>
                Period Index
              </label>
              <select
                value={periodIndex}
                onChange={(e) => setPeriodIndex(e.target.value)}
                className={`${FORM_INPUT_CLASS} font-semibold`}
              >
                {[1, 2, 3, 4, 5, 6, 7].map((p) => {
                  const bell = bellSchedule.find((b) => b.period === p && b.type === 'period')
                  return (
                    <option key={p} value={p}>
                      Period {p}{bell ? ` (${bell.startsAt}–${bell.endsAt})` : ''}
                    </option>
                  )
                })}
              </select>
            </div>

            <div>
              <label className={FORM_LABEL_CLASS}>
                Leave Date
              </label>
              <input
                type="date"
                value={leaveDate}
                onChange={(e) => {
                  const v = e.target.value
                  setLeaveDate(v)
                  if (v) {
                    const dt = new Date(`${v}T12:00:00`)
                    if (!Number.isNaN(dt.getTime())) {
                      const days = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY']
                      const derived = days[dt.getDay()]
                      if (derived && derived !== 'SUNDAY') setDayOfWeek(derived)
                    }
                  }
                }}
                className={FORM_INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <label className={FORM_LABEL_CLASS}>
              Proposed Substitute Faculty Member *
            </label>
            {loadingFaculty ? (
              <div className="h-9 flex items-center text-xs text-[#758386] dark:text-[#a6bcc9]">Loading faculty roster...</div>
            ) : (
              <select
                value={substituteFacultyId}
                onChange={(e) => setSubstituteFacultyId(e.target.value)}
                className={`${FORM_INPUT_CLASS} font-semibold`}
              >
                {facultyList.map((f) => (
                  <option key={f.staff_id} value={f.staff_id}>
                    {f.full_name} ({f.department_id || 'Dept'} · {f.designation || 'Faculty'})
                  </option>
                ))}
              </select>
            )}
            <p className="mt-1 text-[11px] text-[#647376] dark:text-[#a6bcc9]">
              The chosen peer faculty will be notified directly and can accept or decline this class coverage without requiring HOD approval.
            </p>
          </div>

          <div>
            <label className={FORM_LABEL_CLASS}>
              Reason for Substitution *
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., University Research Committee Meeting, Urgent Medical Leave..."
              rows={3}
              required
              className={FORM_TEXTAREA_CLASS}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#e3e9e8] dark:border-[#2e4656]">
            <button
              type="button"
              onClick={onClose}
              className={FORM_CANCEL_BTN_CLASS}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || loadingFaculty}
              className={FORM_SUBMIT_BTN_CLASS}
            >
              {submitting ? 'Submitting...' : 'Send Direct Request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function SubstitutionsWorkflowView({
  records,
  user,
  isApprovalQueue = false,
  onRefresh,
}: {
  records: AcademicRecord[]
  user: BackendUser
  isApprovalQueue?: boolean
  onRefresh?: () => void
}) {
  const [showRequestModal, setShowRequestModal] = useState(false)
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [deptFilter, setDeptFilter] = useState<string>('ALL')
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'period_asc' | 'faculty_asc' | 'status'>('date_desc')
  const [searchTerm, setSearchTerm] = useState('')
  const [actioningId, setActioningId] = useState<string | null>(null)
  const { allowedDepts, canGovernDept } = useRoleScopeDepts(user)
  const isHodOrAdmin = ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN'].includes(user.role)

  const handleAction = async (subId: string, action: 'APPROVE' | 'REJECT') => {
    setActioningId(subId)
    try {
      const raw = await backendFetch(`/api/v1/substitutions/${encodeURIComponent(subId)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED' })
      })
      const res = (await raw.json()) as any
      if (!raw.ok) throw new Error(res.message || 'Action failed')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: {
          message: action === 'APPROVE'
            ? 'Substitution accepted! Timetable updated automatically without HOD intervention.'
            : 'Substitution declined.',
          type: action === 'APPROVE' ? 'success' : 'info'
        }
      }))
      window.dispatchEvent(new Event('gmritdu:data-change'))
      if (onRefresh) onRefresh()
    } catch (e) {
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `Action failed: ${e instanceof Error ? e.message : 'Unknown error'}`, type: 'error' }
      }))
    } finally {
      setActioningId(null)
    }
  }

  const handleCancelSubstitution = async (subId: string) => {
    setActioningId(subId)
    try {
      const raw = await backendFetch(`/api/v1/substitutions/${encodeURIComponent(subId)}`, {
        method: 'DELETE',
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.success === false) throw new Error(res?.message || 'Cancellation failed')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: {
          message: res?.message || 'Substitution cancelled and regular faculty reinstated.',
          type: 'info',
        },
      }))
      window.dispatchEvent(new Event('gmritdu:data-change'))
      if (onRefresh) onRefresh()
    } catch (e) {
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `Cancellation failed: ${e instanceof Error ? e.message : 'Unknown error'}`, type: 'error' },
      }))
    } finally {
      setActioningId(null)
    }
  }

  const filtered = useMemo(() => {
    let list = records.filter((r) => {
      const meta = r.meta || {}
      const st = String(meta.status || r.status || 'PENDING').toUpperCase()
      if (statusFilter !== 'ALL' && st !== statusFilter) return false
      const dept = String(meta.department_id || meta.sec_dept || 'CSE').toUpperCase()
      if (deptFilter !== 'ALL' && dept !== deptFilter) return false
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const titleMatch = r.title.toLowerCase().includes(q)
        const facultyMatch = String(meta.original_faculty_name || meta.substitute_faculty_name || '').toLowerCase().includes(q)
        const reasonMatch = String(meta.reason || '').toLowerCase().includes(q)
        if (!titleMatch && !facultyMatch && !reasonMatch) return false
      }
      return true
    })

    list.sort((a, b) => {
      const metaA = a.meta || {}
      const metaB = b.meta || {}
      if (sortBy === 'date_desc') return String(metaB.date || metaB.day_of_week || '').localeCompare(String(metaA.date || metaA.day_of_week || ''))
      if (sortBy === 'date_asc') return String(metaA.date || metaA.day_of_week || '').localeCompare(String(metaB.date || metaB.day_of_week || ''))
      if (sortBy === 'period_asc') return Number(metaA.period_index || 1) - Number(metaB.period_index || 1)
      if (sortBy === 'faculty_asc') return String(metaA.original_faculty_name || '').localeCompare(String(metaB.original_faculty_name || ''))
      if (sortBy === 'status') return String(metaA.status || '').localeCompare(String(metaB.status || ''))
      return 0
    })

    return list
  }, [records, statusFilter, deptFilter, sortBy, searchTerm])

  const pendingCount = records.filter((r) => String(r.meta?.status || r.status || '').toUpperCase() === 'PENDING').length
  const approvedCount = records.filter((r) => String(r.meta?.status || r.status || '').toUpperCase() === 'APPROVED').length

  return (
    <div className="space-y-4">
      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex items-center justify-between">
          <div>
            <span className="block text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Total Requests</span>
            <span className="mt-0.5 text-xl font-bold text-[#003135] dark:text-[#55d6dc]">{records.length}</span>
          </div>
          <UserCheck size={24} className="text-[#08747c]/40" />
        </Panel>

        <Panel className="p-3.5 border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-[#38260a] rounded-xl flex items-center justify-between">
          <div>
            <span className="block text-[11px] font-semibold text-amber-800 dark:text-amber-300">Pending Review</span>
            <span className="mt-0.5 text-xl font-bold text-amber-700 dark:text-amber-400">{pendingCount}</span>
          </div>
          <Clock size={24} className="text-amber-500/40" />
        </Panel>

        <Panel className="p-3.5 border border-emerald-200 dark:border-emerald-900/40 bg-[#f0fdf4] dark:bg-[#062c1e] rounded-xl flex items-center justify-between">
          <div>
            <span className="block text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">Approved & Covered</span>
            <span className="mt-0.5 text-xl font-bold text-emerald-700 dark:text-emerald-400">{approvedCount}</span>
          </div>
          <CheckCircle2 size={24} className="text-emerald-500/50" />
        </Panel>
      </div>

      {/* Filter and Search Bar */}
      <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs">
        <div className="relative w-full sm:w-80">
          <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#758386]" />
          <input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by faculty, subject, or reason..."
            className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-9 pr-3 text-xs outline-none focus:border-[#08747c]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1">
            {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${statusFilter === st
                    ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                    : 'text-[#647376] dark:text-[#8ea5a3]'
                  }`}
              >
                {st === 'ALL' ? 'All' : st === 'APPROVED' ? 'Approved' : st}
              </button>
            ))}
          </div>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
          >
            <DepartmentOptions showAllOption allLabel="All Departments" includeValue={deptFilter} allowedDepts={allowedDepts} />
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
          >
            <option value="date_desc">Latest Date First</option>
            <option value="date_asc">Oldest Date First</option>
            <option value="period_asc">Period (P1 → P7)</option>
            <option value="faculty_asc">Faculty Name (A → Z)</option>
            <option value="status">Status</option>
          </select>

          {['TEACHING_STAFF', 'COORDINATOR', 'DEPT_ADMIN', 'DEAN', 'SUPER_ADMIN'].includes(user.role) && (
            <button
              onClick={() => setShowRequestModal(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#08747c] px-3 text-xs font-semibold text-white shadow-xs hover:bg-[#003135] transition"
            >
              <Plus size={14} />
              Request Peer Substitution
            </button>
          )}
        </div>
      </Panel>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-2.5 stagger-grid">
        {filtered.length === 0 ? (
          <Panel className="p-6 text-center text-xs text-[#7a898c]">
            No substitution requests found matching filters.
          </Panel>
        ) : (
          filtered.map((record) => {
            const meta = record.meta || {}
            const subId = String(meta.substitution_id || record.id)
            const status = String(meta.status || record.status || 'PENDING').toUpperCase()
            const origFaculty = String(meta.original_faculty_name || 'Faculty Member')
            const substFaculty = String(meta.substitute_faculty_name || 'Covering Faculty')
            const leaveDate = String(meta.leave_date || meta.day_of_week || 'Scheduled Day')
            const periodIndex = meta.period_index ? `P${meta.period_index}` : 'Period'
            const subjectName = meta.subject_name ? String(meta.subject_name) : record.title
            const isPending = status === 'PENDING'
            const isApproved = status === 'APPROVED'
            const subDept = String(meta.department_id || meta.sec_dept || '')
            const isRowAuthority = isHodOrAdmin && canGovernDept(subDept)
            const isRecipient = user.pnr && (meta.substitute_faculty_id === user.pnr || String(meta.substitute_faculty_name || '').toLowerCase().includes(user.fullName.toLowerCase()))
            const isRequester = String(meta.assigned_by_user_id || '') === user.userId

            return (
              <Panel key={`card-${record.id}`} className="p-3.5 space-y-2 border border-[#dce4e3] dark:border-[#124349]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                      {leaveDate} · {periodIndex}
                    </span>
                    <h4 className="mt-0.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">{subjectName}</h4>
                    <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3] mt-0.5">
                      {origFaculty} → <strong className="text-[#08747c] dark:text-[#55d6dc]">{substFaculty}</strong>
                    </p>
                  </div>
                  <span className={`shrink-0 font-mono text-[9px] font-bold px-2 py-0.5 rounded ${isApproved ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300' : isPending ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}>
                    {status}
                  </span>
                </div>
                {(isPending || isApproved) && ((isPending && (isRowAuthority || isRecipient)) || isRowAuthority || isRequester) && (
                  <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[#edf2f1] dark:border-[#124349]">
                    {isPending && (isRowAuthority || isRecipient) && (
                      <>
                        <button
                          disabled={actioningId === subId}
                          onClick={() => handleAction(subId, 'APPROVE')}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          {isRecipient ? 'Accept Class' : 'Approve'}
                        </button>
                        <button
                          disabled={actioningId === subId}
                          onClick={() => handleAction(subId, 'REJECT')}
                          className="rounded-lg border border-red-200 dark:border-red-900/40 px-2.5 py-1 text-[11px] font-semibold text-red-600 cursor-pointer"
                        >
                          {isRecipient ? 'Decline' : 'Reject'}
                        </button>
                      </>
                    )}
                    {(isRowAuthority || isRequester) && (
                      <button
                        disabled={actioningId === subId}
                        onClick={() => handleCancelSubstitution(subId)}
                        className="rounded-lg border border-[#d6dfde] dark:border-[#175259] px-2.5 py-1 text-[11px] font-semibold text-[#526164] dark:text-[#8ea5a3] hover:bg-[#f2f6f5] dark:hover:bg-[#07363d] cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                )}
              </Panel>
            )
          })
        )}
      </div>

      {/* High-Density Substitutions Table (Desktop md+) */}
      <div className="hidden md:block overflow-auto max-h-[calc(100vh-295px)] rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
        <table className="w-full min-w-[900px] border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#031d21]">
            <tr className="border-b border-[#dce4e3] dark:border-[#124349]">
              <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Date & Period</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Subject & Class Cohort</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Faculty on Leave</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Proposed Substitute</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Reason</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Status</th>
              <th className="p-3 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Actions / Decisions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-[#7a898c]">
                  No substitution requests found matching filters.
                </td>
              </tr>
            ) : (
              filtered.map((record) => {
                const meta = record.meta || {}
                const subId = String(meta.substitution_id || record.id)
                const status = String(meta.status || record.status || 'PENDING').toUpperCase()
                const origFaculty = String(meta.original_faculty_name || 'Faculty Member')
                const substFaculty = String(meta.substitute_faculty_name || 'Covering Faculty')
                const reason = String(meta.reason || 'Academic / Personal Duty')
                const leaveDate = String(meta.leave_date || meta.day_of_week || 'Scheduled Day')
                const periodIndex = meta.period_index ? `P${meta.period_index}` : 'Scheduled Period'
                const subjectName = meta.subject_name ? String(meta.subject_name) : record.title
                const isPending = status === 'PENDING'
                const isApproved = status === 'APPROVED'
                const isRequester = String(meta.assigned_by_user_id || '') === user.userId

                return (
                  <tr
                    key={record.id}
                    className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors"
                  >
                    <td className="p-3">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 block">
                        {leaveDate}
                      </span>
                      <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc] block mt-0.5">
                        {periodIndex}
                      </span>
                    </td>

                    <td className="p-3">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 block">
                        {subjectName}
                      </span>
                      {meta.cohort_label && (
                        <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3] block mt-0.5">
                          {meta.cohort_label}
                        </span>
                      )}
                    </td>

                    <td className="p-3">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                        {origFaculty}
                      </span>
                      <span className="text-[10px] text-red-600 dark:text-red-400 font-medium">
                        On Leave
                      </span>
                    </td>

                    <td className="p-3">
                      <span className="font-semibold text-emerald-800 dark:text-emerald-300 block">
                        {substFaculty}
                      </span>
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                        Assigned Coverage
                      </span>
                    </td>

                    <td className="p-3 max-w-xs">
                      <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3] line-clamp-2">
                        {reason}
                      </span>
                    </td>

                    <td className="p-3">
                      <span className={`inline-flex items-center gap-1 font-mono text-[10px] font-bold px-2 py-0.5 rounded ${isApproved
                          ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                          : isPending
                            ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 animate-pulse'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}>
                        {isApproved ? '\u25CF APPROVED' : isPending ? '\u25B2 PENDING' : '\u25A0 REJECTED'}
                      </span>
                    </td>

                    <td className="p-3 text-right">
                      {isPending || isApproved ? (
                        (() => {
                          const subDept = String(meta.department_id || meta.sec_dept || '')
                          const isRowAuthority = isHodOrAdmin && canGovernDept(subDept)
                          const isRecipient = user.pnr && (meta.substitute_faculty_id === user.pnr || String(meta.substitute_faculty_name || '').toLowerCase().includes(user.fullName.toLowerCase()))
                          const canDecide = isPending && (isRowAuthority || isRecipient)
                          const canCancel = isRowAuthority || isRequester
                          if (!canDecide && !canCancel) {
                            return isPending ? (
                              <span className="font-mono text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
                                Pending Peer Response
                              </span>
                            ) : (
                              <span className="text-[11px] text-[#a0afac]">Active Coverage</span>
                            )
                          }
                          return (
                            <div className="flex items-center justify-end gap-1.5">
                              {canDecide && (
                                <>
                                  <button
                                    disabled={actioningId === subId}
                                    onClick={() => handleAction(subId, 'APPROVE')}
                                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 transition cursor-pointer"
                                  >
                                    {isRecipient ? 'Accept Class' : 'Approve'}
                                  </button>
                                  <button
                                    disabled={actioningId === subId}
                                    onClick={() => handleAction(subId, 'REJECT')}
                                    className="rounded-lg border border-red-200 dark:border-red-900/40 bg-white dark:bg-[#072a2f] px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition cursor-pointer"
                                  >
                                    {isRecipient ? 'Decline' : 'Reject'}
                                  </button>
                                </>
                              )}
                              {canCancel && (
                                <button
                                  disabled={actioningId === subId}
                                  onClick={() => handleCancelSubstitution(subId)}
                                  className="rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-xs font-semibold text-[#526164] dark:text-[#8ea5a3] hover:bg-[#f2f6f5] dark:hover:bg-[#07363d] transition cursor-pointer"
                                >
                                  Cancel
                                </button>
                              )}
                            </div>
                          )
                        })()
                      ) : (
                        <span className="text-[11px] text-[#a0afac]">Resolved</span>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {showRequestModal && (
        <PeerSubstitutionModal
          user={user}
          onClose={() => setShowRequestModal(false)}
          onSuccess={() => {
            if (onRefresh) onRefresh()
          }}
        />
      )}
    </div>
  )
}

export function HODApprovalsCenterView({
  records,
  user,
  onRefresh,
}: {
  records: AcademicRecord[]
  user: BackendUser
  onRefresh?: () => void
}) {
  const [activeTab, setActiveTab] = useState<'lab_requests' | 'substitutions_overview'>('lab_requests')
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [subStatusFilter, setSubStatusFilter] = useState<string>('ALL')
  const [deptFilter, setDeptFilter] = useState<string>('ALL')
  const [actioningId, setActioningId] = useState<string | null>(null)
  const { allowedDepts } = useRoleScopeDepts(user)

  const subQuery = user.role === 'SUPER_ADMIN'
    ? '?status=ALL'
    : user.role === 'DEAN' && user.schoolId
      ? `?status=ALL&school=${encodeURIComponent(user.schoolId)}`
      : `?status=ALL&department=${encodeURIComponent(user.departmentId || 'CSE')}`
  const subsResource = useLiveResource<unknown>(`/api/v1/substitutions${subQuery}`)
  const normalizedSubs = useMemo(() => (subsResource.data ? normalizeAcademicResponse(subsResource.data) : null), [subsResource.data])

  const allSubsList = useMemo(() => normalizedSubs?.data || [], [normalizedSubs])
  const pendingSubsCount = useMemo(
    () => allSubsList.filter((s) => String(s.meta?.status || s.status || 'PENDING').toUpperCase() === 'PENDING').length,
    [allSubsList],
  )
  const filteredSubs = useMemo(() => {
    if (subStatusFilter === 'ALL') return allSubsList
    return allSubsList.filter((s) => {
      const st = String(s.meta?.status || s.status || 'PENDING').toUpperCase()
      if (subStatusFilter === 'REJECTED') return st === 'REJECTED' || st === 'CANCELLED'
      return st === subStatusFilter
    })
  }, [allSubsList, subStatusFilter])

  const handleSubstitutionDecision = async (subId: string, action: 'APPROVE' | 'REJECT') => {
    setActioningId(subId)
    try {
      const raw = await backendFetch(`/api/v1/substitutions/${encodeURIComponent(subId)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED' })
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok) throw new Error(res.message || 'Action failed')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: {
          message: action === 'APPROVE'
            ? 'Faculty substitution confirmed and applied to live timetable.'
            : 'Faculty substitution request rejected.',
          type: action === 'APPROVE' ? 'success' : 'info'
        }
      }))
      window.dispatchEvent(new Event('gmritdu:data-change'))
      subsResource.retry()
      if (onRefresh) onRefresh()
    } catch (e) {
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `Decision error: ${e instanceof Error ? e.message : 'Unknown error'}`, type: 'error' }
      }))
    } finally {
      setActioningId(null)
    }
  }

  const handleBookingDecision = async (bookingId: string, action: 'APPROVE' | 'REJECT') => {
    setActioningId(bookingId)
    try {
      const raw = await backendFetch(`/api/v1/laboratories/bookings/${encodeURIComponent(bookingId)}/approval`, {
        method: 'PUT',
        body: JSON.stringify({ action })
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok) throw new Error(res.message || 'Action failed')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: {
          message: action === 'APPROVE'
            ? 'Laboratory booking approved and finalized on timetable.'
            : 'Laboratory booking request declined.',
          type: action === 'APPROVE' ? 'success' : 'info'
        }
      }))
      window.dispatchEvent(new Event('gmritdu:data-change'))
      if (onRefresh) onRefresh()
    } catch (e) {
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `Decision error: ${e instanceof Error ? e.message : 'Unknown error'}`, type: 'error' }
      }))
    } finally {
      setActioningId(null)
    }
  }

  const primaryRecords = useMemo(
    () => records.filter((r) => !/-P\d+$/i.test(String(r.meta?.booking_id || r.id || ''))),
    [records],
  )

  const filteredBookings = useMemo(() => {
    let list = primaryRecords.filter((r) => {
      const meta = r.meta || {}
      const st = String(meta.status || r.status || 'PENDING').toUpperCase()
      if (statusFilter !== 'ALL' && st !== statusFilter) return false
      const dept = String(meta.department_id || '').toUpperCase()
      if (deptFilter !== 'ALL' && dept && dept !== deptFilter) return false
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const titleMatch = r.title.toLowerCase().includes(q)
        const requesterMatch = String(meta.requester_name || meta.booked_by_user_id || meta.requester_pnr || '').toLowerCase().includes(q)
        const labMatch = String(meta.lab_name || meta.room_number || meta.room_id || '').toLowerCase().includes(q)
        if (!titleMatch && !requesterMatch && !labMatch) return false
      }
      return true
    })
    return list
  }, [primaryRecords, statusFilter, deptFilter, searchTerm])

  const pendingCount = primaryRecords.filter((r) => {
    const st = String(r.meta?.status || r.status || 'PENDING').toUpperCase()
    return st === 'PENDING' || st === 'PENDING_HOD'
  }).length

  const confirmedCount = primaryRecords.filter((r) => {
    const st = String(r.meta?.status || r.status || '').toUpperCase()
    return st === 'CONFIRMED' || st === 'APPROVED'
  }).length

  return (
    <div className="space-y-4">
      {/* Top Controls & Tab Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-1.5 p-1 rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f]">
          <button
            type="button"
            onClick={() => setActiveTab('lab_requests')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${activeTab === 'lab_requests'
                ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                : 'text-[#647376] dark:text-[#8ea5a3] hover:text-[#172326]'
              }`}
          >
            <FlaskConical size={14} />
            Pending Lab Bookings
            {pendingCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-500 text-white">
                {pendingCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('substitutions_overview')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${activeTab === 'substitutions_overview'
                ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                : 'text-[#647376] dark:text-[#8ea5a3] hover:text-[#172326]'
              }`}
          >
            <UserCheck size={14} />
            Faculty Peer Substitutions
            {pendingSubsCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-500 text-white">
                {pendingSubsCount}
              </span>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            subsResource.retry()
            if (onRefresh) onRefresh()
          }}
          className="self-end sm:self-auto px-3 py-1.5 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#062327] text-xs font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#edf2f1] dark:hover:bg-[#072d32] transition flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw size={13} />
          Refresh Queue
        </button>
      </div>

      {activeTab === 'lab_requests' ? (
        <div className="space-y-3">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <Panel className="p-3 border border-amber-200 dark:border-amber-900/40 bg-amber-50/50 dark:bg-[#2e2007] rounded-xl flex items-center justify-between">
              <div>
                <span className="block text-[11px] font-semibold text-amber-800 dark:text-amber-300">Pending HOD Decision</span>
                <span className="mt-0.5 text-xl font-bold text-amber-700 dark:text-amber-400">{pendingCount}</span>
              </div>
              <Clock size={22} className="text-amber-500/50" />
            </Panel>
            <Panel className="p-3 border border-emerald-200 dark:border-emerald-900/40 bg-[#f0fdf4] dark:bg-[#062c1e] rounded-xl flex items-center justify-between">
              <div>
                <span className="block text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">Confirmed Allocations</span>
                <span className="mt-0.5 text-xl font-bold text-emerald-700 dark:text-emerald-400">{confirmedCount}</span>
              </div>
              <CheckCircle2 size={22} className="text-emerald-500/50" />
            </Panel>
            <Panel className="p-3 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex items-center justify-between col-span-2 sm:col-span-1">
              <div>
                <span className="block text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Total Submissions</span>
                <span className="mt-0.5 text-xl font-bold text-[#003135] dark:text-[#55d6dc]">{primaryRecords.length}</span>
              </div>
              <FlaskConical size={22} className="text-[#08747c]/40" />
            </Panel>
          </div>

          {/* Search & Filters */}
          <Panel className="p-3 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
            <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#7a898c]" />
                <input
                  type="text"
                  placeholder="Search requester name, ID / Student No, lab venue, or event purpose..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f9fbfb] dark:bg-[#042024] text-[#003135] dark:text-[#cbd5e1] outline-none focus:border-[#08747c]"
                />
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-8 px-2 text-xs font-semibold rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] text-[#003135] dark:text-[#55d6dc] outline-none"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PENDING">Pending Approval</option>
                  <option value="CONFIRMED">Confirmed</option>
                  <option value="CANCELLED">Rejected / Cancelled</option>
                </select>
                {(user.role === 'SUPER_ADMIN' || user.role === 'DEAN') && (
                  <select
                    value={deptFilter}
                    onChange={(e) => setDeptFilter(e.target.value)}
                    className="h-8 px-2 text-xs font-semibold rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] text-[#003135] dark:text-[#55d6dc] outline-none"
                  >
                    <DepartmentOptions showAllOption allLabel="All Departments" includeValue={deptFilter} allowedDepts={allowedDepts} />
                  </select>
                )}
              </div>
            </div>
          </Panel>

          {/* Mobile Requests Cards (< md) */}
          <div className="md:hidden space-y-2.5 stagger-grid">
            {filteredBookings.length === 0 ? (
              <Panel className="p-6 text-center text-xs text-[#7a898c]">
                No laboratory booking requests matching current filters.
              </Panel>
            ) : (
              filteredBookings.map((rec) => {
                const meta = rec.meta || {}
                const bookingId = String(meta.booking_id || rec.id)
                const status = String(meta.status || rec.status || 'PENDING').toUpperCase()
                const isPending = status === 'PENDING' || status === 'PENDING_HOD'
                const isConfirmed = status === 'CONFIRMED' || status === 'APPROVED'
                const requesterName = String(meta.requester_name || meta.booked_by_user_id || 'Student / Staff')
                const labName = String(meta.lab_name || rec.title || 'Laboratory')
                const day = String(meta.day_of_week || meta.booking_date || '')
                const period = meta.period_index ? `Period ${meta.period_index}` : String(meta.time_slot || '')
                const purpose = String(meta.purpose || meta.title || rec.title || meta.description || 'Academic Practice')

                return (
                  <Panel key={`card-${rec.id}`} className="p-3.5 space-y-2 border border-[#dce4e3] dark:border-[#124349]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                          {day}{period ? ` · ${period}` : ''}
                        </span>
                        <h4 className="mt-0.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">{labName}</h4>
                        <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3] mt-0.5 truncate">{purpose}</p>
                        <span className="text-[10px] text-[#7a898c] block mt-0.5">By {requesterName}</span>
                      </div>
                      <span className={`shrink-0 font-mono text-[9px] font-bold px-2 py-0.5 rounded ${isConfirmed ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300' : isPending ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300' : 'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300'
                        }`}>
                        {isConfirmed ? 'CONFIRMED' : isPending ? 'PENDING' : status}
                      </span>
                    </div>
                    {isPending && (
                      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[#edf2f1] dark:border-[#124349]">
                        <button
                          type="button"
                          disabled={actioningId === bookingId}
                          onClick={() => handleBookingDecision(bookingId, 'APPROVE')}
                          className="inline-flex items-center gap-1 rounded-md bg-[#024950] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          <CheckCircle2 size={11} /> Confirm
                        </button>
                        <button
                          type="button"
                          disabled={actioningId === bookingId}
                          onClick={() => handleBookingDecision(bookingId, 'REJECT')}
                          className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/40 px-2.5 py-1 text-[11px] font-semibold text-red-600 cursor-pointer"
                        >
                          <XCircle size={11} /> Reject
                        </button>
                      </div>
                    )}
                  </Panel>
                )
              })
            )}
          </div>

          <div className="hidden md:block overflow-auto max-h-[calc(100vh-295px)] rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
            <table className="w-full min-w-[900px] border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#031d21]">
                <tr className="border-b border-[#dce4e3] dark:border-[#124349]">
                  <th className="p-2.5 font-semibold text-[#003135] dark:text-[#55d6dc]">Requester & Role</th>
                  <th className="p-2.5 font-semibold text-[#526164] dark:text-[#8ea5a3]">Laboratory & Venue</th>
                  <th className="p-2.5 font-semibold text-[#526164] dark:text-[#8ea5a3]">Requested Schedule</th>
                  <th className="p-2.5 font-semibold text-[#526164] dark:text-[#8ea5a3]">Event / Booking Purpose</th>
                  <th className="p-2.5 font-semibold text-[#526164] dark:text-[#8ea5a3]">Submitted At</th>
                  <th className="p-2.5 font-semibold text-[#526164] dark:text-[#8ea5a3]">Status</th>
                  <th className="p-2.5 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">HOD Decision</th>
                </tr>
              </thead>
              <tbody>
                {filteredBookings.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-xs text-[#7a898c]">
                      No laboratory booking requests matching current filters.
                    </td>
                  </tr>
                ) : (
                  filteredBookings.map((rec) => {
                    const meta = rec.meta || {}
                    const bookingId = String(meta.booking_id || rec.id)
                    const status = String(meta.status || rec.status || 'PENDING').toUpperCase()
                    const isPending = status === 'PENDING' || status === 'PENDING_HOD'
                    const isConfirmed = status === 'CONFIRMED' || status === 'APPROVED'
                    const requesterName = String(meta.requester_name || meta.booked_by_user_id || 'Student / Staff')
                    const requesterRole = String(meta.requester_role || 'STUDENT')
                    const requesterPnr = String(meta.requester_pnr || '')
                    const labName = String(meta.lab_name || rec.title || 'Laboratory')
                    const roomNumber = String(meta.room_number || meta.room_id || '')
                    const day = String(meta.day_of_week || meta.booking_date || '')
                    const period = meta.period_index ? `Period ${meta.period_index}` : String(meta.time_slot || '')
                    const purpose = String(meta.purpose || meta.title || rec.title || meta.description || 'Academic Practice')
                    const createdAt = meta.created_at ? new Date(String(meta.created_at)).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Recent'

                    return (
                      <tr
                        key={bookingId}
                        className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors"
                      >
                        <td className="p-2.5">
                          <span className="font-semibold text-slate-900 dark:text-slate-100 block">
                            {requesterName}
                          </span>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {requesterRole}
                            </span>
                            {requesterPnr && (
                              <span className="text-[10px] font-mono text-[#7a898c]">
                                {requesterPnr}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-2.5">
                          <span className="font-semibold text-[#08747c] dark:text-[#55d6dc] block">
                            {labName}
                          </span>
                          {roomNumber && (
                            <span className="text-[10px] text-[#7a898c] block mt-0.5">
                              Room: {roomNumber}
                            </span>
                          )}
                        </td>
                        <td className="p-2.5">
                          <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                            {day}
                          </span>
                          <span className="text-[10px] font-mono font-bold text-[#08747c] dark:text-[#55d6dc] block mt-0.5">
                            {period}
                          </span>
                        </td>
                        <td className="p-2.5 max-w-xs">
                          <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3] line-clamp-2" title={purpose}>
                            {purpose}
                          </span>
                        </td>
                        <td className="p-2.5 text-[#7a898c] text-[11px]">
                          {createdAt}
                        </td>
                        <td className="p-2.5">
                          <span className={`inline-flex items-center gap-1 font-mono text-[9px] font-bold px-2 py-0.5 rounded ${isConfirmed
                              ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                              : isPending
                                ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 animate-pulse'
                                : 'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300'
                            }`}>
                            {isConfirmed ? 'CONFIRMED' : isPending ? 'PENDING HOD' : 'CANCELLED'}
                          </span>
                        </td>
                        <td className="p-2.5 text-right">
                          {isPending ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={actioningId === bookingId}
                                onClick={() => handleBookingDecision(bookingId, 'APPROVE')}
                                className="inline-flex items-center gap-1 rounded-md bg-[#024950] px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs hover:bg-[#003135] disabled:opacity-50 transition cursor-pointer"
                              >
                                <CheckCircle2 size={12} />
                                Confirm
                              </button>
                              <button
                                type="button"
                                disabled={actioningId === bookingId}
                                onClick={() => handleBookingDecision(bookingId, 'REJECT')}
                                className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/40 bg-white dark:bg-[#072a2f] px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50 transition cursor-pointer"
                              >
                                <XCircle size={12} />
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#a0afac]">Finalized</span>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Department Peer Faculty Substitutions Oversight & HOD Approval */
        <div className="space-y-3">
          <Panel className="p-3 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-xs text-[#003135] dark:text-[#55d6dc]">
                Department Faculty Substitution Oversight
              </span>
              <span className="text-[11px] text-[#7a898c]">
                ({pendingSubsCount} pending · {allSubsList.length} total requests)
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSubStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                    subStatusFilter === st
                      ? 'bg-[#024950] text-white'
                      : 'border border-[#dce4e3] dark:border-[#2e4656] text-[#526164] dark:text-[#a6bcc9] hover:bg-[#edf2f1] dark:hover:bg-[#1f3240]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </Panel>

          {/* Mobile Substitutions Oversight Cards (< md) */}
          <div className="md:hidden space-y-2.5 stagger-grid">
            {filteredSubs.length === 0 ? (
              <Panel className="p-6 text-center text-xs text-[#7a898c]">
                No faculty substitution requests matching current filter.
              </Panel>
            ) : (
              filteredSubs.map((sub) => {
                const meta = sub.meta || {}
                const subId = String(meta.substitution_id || sub.id)
                const statusStr = String(meta.status || sub.status || 'PENDING').toUpperCase()
                const isApproved = statusStr === 'APPROVED'
                const isRejected = statusStr === 'REJECTED' || statusStr === 'CANCELLED'
                const isPending = !isApproved && !isRejected

                return (
                  <Panel key={`card-${sub.id}`} className="p-3.5 space-y-2 border border-[#dce4e3] dark:border-[#124349]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                          {String(meta.date || meta.day_of_week || 'Scheduled')} · Period {meta.period_index || 1}
                        </span>
                        <h4 className="mt-0.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">{sub.title}</h4>
                        <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3] mt-0.5">
                          {String(meta.original_faculty_name || 'Faculty')} → <strong className="text-[#08747c] dark:text-[#55d6dc]">{String(meta.substitute_faculty_name || 'Peer')}</strong>
                        </p>
                      </div>
                      <span className={`shrink-0 font-mono text-[9px] font-bold px-2 py-0.5 rounded ${isApproved ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300' : isPending ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300' : 'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300'
                        }`}>
                        {statusStr}
                      </span>
                    </div>
                    {isPending && (
                      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[#edf2f1] dark:border-[#124349]">
                        <button
                          type="button"
                          disabled={actioningId === subId}
                          onClick={() => handleSubstitutionDecision(subId, 'APPROVE')}
                          className="inline-flex items-center gap-1 rounded-md bg-[#024950] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          <CheckCircle2 size={11} /> Confirm
                        </button>
                        <button
                          type="button"
                          disabled={actioningId === subId}
                          onClick={() => handleSubstitutionDecision(subId, 'REJECT')}
                          className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/40 px-2.5 py-1 text-[11px] font-semibold text-red-600 cursor-pointer"
                        >
                          <XCircle size={11} /> Reject
                        </button>
                      </div>
                    )}
                  </Panel>
                )
              })
            )}
          </div>

          <div className="hidden md:block overflow-auto max-h-[calc(100vh-295px)] rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
            <table className="w-full min-w-[960px] border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#031d21]">
                <tr className="border-b border-[#dce4e3] dark:border-[#124349]">
                  <th className="p-2.5 font-semibold text-[#003135] dark:text-[#55d6dc]">Date & Period</th>
                  <th className="p-2.5 font-semibold text-[#526164] dark:text-[#8ea5a3]">Subject & Class</th>
                  <th className="p-2.5 font-semibold text-[#526164] dark:text-[#8ea5a3]">Faculty on Leave</th>
                  <th className="p-2.5 font-semibold text-[#526164] dark:text-[#8ea5a3]">Substitute Peer</th>
                  <th className="p-2.5 font-semibold text-[#526164] dark:text-[#8ea5a3]">Reason</th>
                  <th className="p-2.5 font-semibold text-[#526164] dark:text-[#8ea5a3]">Status</th>
                  <th className="p-2.5 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredSubs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-xs text-[#7a898c]">
                      No faculty substitution requests matching current filter.
                    </td>
                  </tr>
                ) : (
                  filteredSubs.map((sub) => {
                    const meta = sub.meta || {}
                    const subId = String(meta.substitution_id || sub.id)
                    const statusStr = String(meta.status || sub.status || 'PENDING').toUpperCase()
                    const isApproved = statusStr === 'APPROVED'
                    const isRejected = statusStr === 'REJECTED' || statusStr === 'CANCELLED'
                    const isPending = !isApproved && !isRejected
                    return (
                      <tr
                        key={sub.id}
                        className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34]"
                      >
                        <td className="p-2.5 font-semibold text-slate-900 dark:text-slate-100">
                          {String(meta.date || meta.day_of_week || 'Scheduled')}
                          <span className="block text-[10px] font-mono font-bold text-[#08747c] dark:text-[#55d6dc]">
                            Period {meta.period_index || 1}
                          </span>
                        </td>
                        <td className="p-2.5 font-semibold text-slate-800 dark:text-slate-200">
                          {sub.title}
                        </td>
                        <td className="p-2.5 text-slate-800 dark:text-slate-200">
                          {String(meta.original_faculty_name || 'Faculty Member')}
                          <span className="block text-[9px] text-red-600 font-medium">On Leave</span>
                        </td>
                        <td className="p-2.5 text-emerald-800 dark:text-emerald-300 font-semibold">
                          {String(meta.substitute_faculty_name || 'Designated Peer')}
                          <span className="block text-[9px] text-emerald-600 font-medium">Assigned Coverage</span>
                        </td>
                        <td className="p-2.5 text-[#647376] dark:text-[#8ea5a3] max-w-xs truncate">
                          {String(meta.reason || 'Official academic substitution')}
                        </td>
                        <td className="p-2.5">
                          <span className={`inline-flex items-center gap-1 font-mono text-[9px] font-bold px-2 py-0.5 rounded ${isApproved
                              ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                              : isPending
                                ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 animate-pulse'
                                : 'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300'
                            }`}>
                            {isApproved ? '\u25CF APPROVED' : isPending ? '\u25B2 PENDING' : `\u25A0 ${statusStr}`}
                          </span>
                        </td>
                        <td className="p-2.5 text-right">
                          {isPending ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={actioningId === subId}
                                onClick={() => handleSubstitutionDecision(subId, 'APPROVE')}
                                className="inline-flex items-center gap-1 rounded-md bg-[#024950] px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs hover:bg-[#003135] disabled:opacity-50 transition cursor-pointer"
                              >
                                <CheckCircle2 size={12} />
                                Confirm
                              </button>
                              <button
                                type="button"
                                disabled={actioningId === subId}
                                onClick={() => handleSubstitutionDecision(subId, 'REJECT')}
                                className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/40 bg-white dark:bg-[#072a2f] px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50 transition cursor-pointer"
                              >
                                <XCircle size={12} />
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#a0afac]">Finalized</span>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

export function SectionTimetableModal({
  initialDept,
  user,
  onClose,
}: {
  initialDept: string
  user?: BackendUser
  onClose: () => void
}) {
  const { isGlobal, allowedDepts, defaultDept, canGovernDept } = useRoleScopeDepts(user)
  const singleDeptMode = !isGlobal && user?.role !== 'DEAN'
  const [department, setDepartment] = useState<string>(() => (singleDeptMode ? defaultDept : initialDept || defaultDept))
  const [semester, setSemester] = useState<string>('SEM_3')
  const [section, setSection] = useState<string>('A')

  const secRes = useLiveResource<{
    success?: boolean
    data?: {
      slots?: Array<any>
      version?: { version_number?: number; version_name?: string } | null
      message?: string
    }
  }>(
    `/api/v1/timetables/section?department=${encodeURIComponent(department)}&semester=${encodeURIComponent(semester)}&section=${encodeURIComponent(section)}`
  )

  const slotRecords: AcademicRecord[] = useMemo(() => {
    const raw = secRes.data?.data?.slots || []
    return raw.map((s: any, idx: number) => ({
      id: String(s.slot_id || idx),
      title: String(s.subject_name || s.subject_code || 'Scheduled Class'),
      subtitle: `${s.faculty_name || 'Faculty'} · ${s.is_laboratory && s.lab_name ? s.lab_name : `Room ${s.room_number || s.room_id || '-'}`}`,
      status: s.is_laboratory ? 'LAB' : 'THEORY',
      meta: {
        ...s,
        department_id: department,
        semester_id: semester,
        section_name: section,
      },
    }))
  }, [secRes.data, department, semester, section])

  const canEditSlots =
    Boolean(user && ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR'].includes(user.role)) &&
    canGovernDept(department)

  return (
    <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
      <div className={FORM_MODAL_SCRIM_CLASS} onClick={onClose} />
      <div className={`${FORM_MODAL_PANEL_CLASS} max-w-5xl`}>
        <header className={FORM_MODAL_HEADER_CLASS}>
          <div>
            <span className="font-mono text-[10px] font-bold uppercase text-[#08747c] dark:text-[#38e0d2]">
              Live Section Schedule Explorer
            </span>
            <h3 className="font-bold text-sm text-[#003135] dark:text-[#f4f9fb]">
              {department} · {semester.replace('SEM_', 'Semester ')} · Section {section}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close section timetable explorer"
            className={FORM_MODAL_CLOSE_CLASS}
          >
            <X size={16} />
          </button>
        </header>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={department}
              disabled={singleDeptMode}
              onChange={(e) => setDepartment(e.target.value)}
              aria-label="Select department"
              className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none disabled:opacity-75"
            >
              <DepartmentOptions includeValue={department} allowedDepts={allowedDepts} />
            </select>

            <select
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              aria-label="Select semester"
              className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
            >
              {['SEM_1', 'SEM_2', 'SEM_3', 'SEM_4', 'SEM_5', 'SEM_6', 'SEM_7', 'SEM_8'].map((sem) => (
                <option key={sem} value={sem}>
                  {sem.replace('SEM_', 'Semester ')}
                </option>
              ))}
            </select>

            <select
              value={section}
              onChange={(e) => setSection(e.target.value)}
              aria-label="Select section"
              className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
            >
              {['A', 'B', 'C', 'D'].map((sec) => (
                <option key={sec} value={sec}>
                  Section {sec}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => secRes.retry()}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#edf2f1] dark:hover:bg-[#072d32] cursor-pointer"
            >
              <RefreshCw size={12} /> Refresh
            </button>
          </div>

          {secRes.loading && !secRes.data ? (
            <LoadingSkeleton />
          ) : secRes.error ? (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-800 dark:text-amber-300">
              No published section record found for {department} {semester.replace('SEM_', 'Sem ')} Section {section}. Try another semester or section above.
            </div>
          ) : (
            <TimetableMasterView
              records={slotRecords}
              canDelete={canEditSlots}
              activePeriod={null}
              department={department}
              semester={semester}
              section={section}
            />
          )}
        </div>
      </div>
    </div>
  )
}

export function DepartmentsDirectoryView({
  records,
  user,
  onSelectDept,
  onNavigate,
}: {
  records: AcademicRecord[]
  user?: BackendUser
  onSelectDept: (deptId: string) => void
  onNavigate: (screen: AcademicScreen) => void
}) {
  const { schools, departments } = useInstitutionalDirectory()
  const { isGlobal, deanSchool, allowedDepts } = useRoleScopeDepts(user)
  const [searchTerm, setSearchTerm] = useState('')
  const [schoolFilter, setSchoolFilter] = useState<string>('ALL')
  const [sortBy, setSortBy] = useState<'code_asc' | 'faculty_desc' | 'lab_desc'>('code_asc')
  const [inspectingTimetableDept, setInspectingTimetableDept] = useState<string | null>(null)

  const role = user?.role || 'STUDENT'
  const singleDeptSchoolId = useMemo(() => {
    if (isGlobal || role === 'DEAN') return null
    const dId = String(user?.departmentId || '').toUpperCase()
    const matchedDept = departments.find((d) => String(d.department_id || '').toUpperCase() === dId)
    return matchedDept?.school_id ? String(matchedDept.school_id).toUpperCase() : null
  }, [isGlobal, role, user?.departmentId, departments])

  const visibleSchools = useMemo(() => {
    if (isGlobal) return schools
    if (deanSchool) return [deanSchool]
    if (singleDeptSchoolId) return schools.filter((sc) => String(sc.school_id || '').toUpperCase() === singleDeptSchoolId)
    return []
  }, [isGlobal, deanSchool, singleDeptSchoolId, schools])
  const canCreateSchool = role === 'SUPER_ADMIN'
  const canEditAnySchool = role === 'SUPER_ADMIN'
  const canEditOwnSchool = role === 'DEAN'
  const canCreateDept = role === 'SUPER_ADMIN' || role === 'DEAN'
  const canDeleteDept = (deptId: string, deptSchool?: string) =>
    role === 'SUPER_ADMIN' ||
    (role === 'DEAN' && (!deanSchool || deanSchool.school_id === deptSchool))
  const canEditDept = (deptId: string, deptSchool?: string) =>
    role === 'SUPER_ADMIN' ||
    (role === 'DEAN' && (!deanSchool || deanSchool.school_id === deptSchool)) ||
    (role === 'DEPT_ADMIN' && String(user?.departmentId || '').toUpperCase() === deptId)

  const [schoolModal, setSchoolModal] = useState<{
    mode: 'create' | 'edit'
    school_id: string
    name: string
    dean_name: string
    dean_email: string
  } | null>(null)
  const [deletingSchool, setDeletingSchool] = useState<SchoolSummary | null>(null)

  const [deptModal, setDeptModal] = useState<{
    mode: 'create' | 'edit'
    department_id: string
    school_id: string
    name: string
    description: string
    hod_name: string
    contact_email: string
    contact_phone: string
  } | null>(null)
  const [deletingDept, setDeletingDept] = useState<{ id: string; name: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const list = records.filter((r) => {
      const meta = r.meta || {}
      const deptId = String(meta.department_id || r.id).toUpperCase()
      const rowSchool = String(meta.school_id || '').toUpperCase()

      if (allowedDepts && allowedDepts.size > 0 && !allowedDepts.has(deptId)) return false
      if (deanSchool && rowSchool !== deanSchool.school_id) return false
      if (schoolFilter !== 'ALL' && rowSchool !== schoolFilter) return false

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const titleMatch = r.title.toLowerCase().includes(q)
        const codeMatch = deptId.toLowerCase().includes(q)
        const hodMatch = String(meta.hod_name || meta.assigned_hod_name || '').toLowerCase().includes(q)
        const coordMatch = String(meta.coordinator_name || meta.coordinator_email || '').toLowerCase().includes(q)
        const schoolMatch = rowSchool.toLowerCase().includes(q)
        if (!titleMatch && !codeMatch && !hodMatch && !coordMatch && !schoolMatch) return false
      }
      return true
    })

    list.sort((a, b) => {
      const metaA = a.meta || {}
      const metaB = b.meta || {}
      if (sortBy === 'code_asc') return String(metaA.department_id || a.id).localeCompare(String(metaB.department_id || b.id))
      if (sortBy === 'faculty_desc') return Number(metaB.faculty_count ?? 0) - Number(metaA.faculty_count ?? 0)
      if (sortBy === 'lab_desc') return Number(metaB.laboratory_count ?? metaB.laboratories_count ?? 0) - Number(metaA.laboratory_count ?? metaA.laboratories_count ?? 0)
      return 0
    })

    return list
  }, [records, deanSchool, schoolFilter, sortBy, searchTerm])

  const handleSaveSchool = async (e: FormEvent) => {
    e.preventDefault()
    if (!schoolModal) return
    setSaving(true)
    setModalError(null)
    try {
      const url = schoolModal.mode === 'create'
        ? '/api/v1/departments/schools'
        : `/api/v1/departments/schools/${encodeURIComponent(schoolModal.school_id)}`
      const raw = await backendFetch(url, {
        method: schoolModal.mode === 'create' ? 'POST' : 'PUT',
        body: JSON.stringify({
          school_id: schoolModal.school_id.trim().toUpperCase(),
          name: schoolModal.name.trim(),
          dean_name: schoolModal.dean_name.trim(),
          dean_email: schoolModal.dean_email.trim(),
        }),
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.status === 'error') throw new Error(res?.message || 'Failed to save school')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `School "${schoolModal.name.trim()}" saved.`, type: 'success' },
      }))
      setSchoolModal(null)
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setModalError(err?.message || 'Failed to save school.')
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmDeleteSchool = async () => {
    if (!deletingSchool) return
    setSaving(true)
    setModalError(null)
    try {
      const raw = await backendFetch(`/api/v1/departments/schools/${encodeURIComponent(deletingSchool.school_id)}`, {
        method: 'DELETE',
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.status === 'error') throw new Error(res?.message || 'Failed to delete school')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `School "${deletingSchool.name}" deleted.`, type: 'success' },
      }))
      if (schoolFilter === deletingSchool.school_id) setSchoolFilter('ALL')
      setDeletingSchool(null)
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setModalError(err?.message || 'Failed to delete school.')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveDept = async (e: FormEvent) => {
    e.preventDefault()
    if (!deptModal) return
    setSaving(true)
    setModalError(null)
    try {
      const url = deptModal.mode === 'create'
        ? '/api/v1/departments'
        : `/api/v1/departments/${encodeURIComponent(deptModal.department_id)}`
      const raw = await backendFetch(url, {
        method: deptModal.mode === 'create' ? 'POST' : 'PUT',
        body: JSON.stringify({
          department_id: deptModal.department_id.trim().toUpperCase(),
          school_id: deptModal.school_id || null,
          name: deptModal.name.trim(),
          description: deptModal.description.trim(),
          hod_name: deptModal.hod_name.trim(),
          contact_email: deptModal.contact_email.trim(),
          contact_phone: deptModal.contact_phone.trim(),
        }),
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.status === 'error') throw new Error(res?.message || 'Failed to save department')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `Department "${deptModal.department_id.toUpperCase()}" saved.`, type: 'success' },
      }))
      setDeptModal(null)
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setModalError(err?.message || 'Failed to save department.')
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmDeleteDept = async () => {
    if (!deletingDept) return
    setSaving(true)
    setModalError(null)
    try {
      const raw = await backendFetch(`/api/v1/departments/${encodeURIComponent(deletingDept.id)}`, {
        method: 'DELETE',
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.status === 'error') throw new Error(res?.message || 'Failed to delete department')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `Department "${deletingDept.id}" deleted.`, type: 'success' },
      }))
      setDeletingDept(null)
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setModalError(err?.message || 'Failed to delete department.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Live Academic Schools Governance Bar */}
      {(schools.length > 0 || canCreateSchool) && (
        <Panel className="p-3.5 sm:p-4 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl space-y-3 view-card-enter">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
                Institutional Schools &amp; Governance
              </h3>
              <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                Configure campus schools, executive Deans, and affiliated academic departments
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canCreateSchool && (
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null)
                    setSchoolModal({ mode: 'create', school_id: '', name: '', dean_name: '', dean_email: '' })
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#08747c] bg-white dark:bg-[#072a2f] px-3 text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#ebf7f6] dark:hover:bg-[#0a353b] btn-interactive cursor-pointer"
                >
                  <Plus size={13} />
                  Add School
                </button>
              )}
              {canCreateDept && (
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null)
                    setDeptModal({
                      mode: 'create',
                      department_id: '',
                      school_id: schoolFilter !== 'ALL' ? schoolFilter : (schools[0]?.school_id || ''),
                      name: '',
                      description: '',
                      hod_name: '',
                      contact_email: '',
                      contact_phone: '',
                    })
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#08747c] px-3 text-xs font-semibold text-white shadow-xs hover:bg-[#003135] btn-interactive cursor-pointer"
                >
                  <Plus size={13} />
                  Add Department
                </button>
              )}
            </div>
          </div>

          {visibleSchools.length > 0 && (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 stagger-grid">
              {visibleSchools.map((sc) => {
                const isThisDeansSchool =
                  canEditOwnSchool &&
                  ((Boolean(user?.schoolId) && sc.school_id === user?.schoolId) ||
                    String(sc.dean_email || '').toLowerCase() === String(user?.email || '').toLowerCase())
                const allowSchoolEdit = canEditAnySchool || isThisDeansSchool
                return (
                  <div
                    key={sc.school_id}
                    className={`rounded-xl border p-3 transition card-interactive ${schoolFilter === sc.school_id
                        ? 'border-[#08747c] bg-[#ebf7f6]/70 dark:bg-[#07363d]'
                        : 'border-[#dce4e3] dark:border-[#124349] bg-[#fafcfb] dark:bg-[#072a2f]'
                      }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSchoolFilter((cur) => (cur === sc.school_id ? 'ALL' : sc.school_id))}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-white dark:bg-[#062327] text-[#08747c] dark:text-[#55d6dc] border border-[#dce4e3] dark:border-[#124349]">
                          {sc.school_id}
                        </span>
                        <h4 className="mt-1.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">{sc.name}</h4>
                        <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3] truncate mt-0.5">
                          Dean: {sc.dean_name || 'Assigned Dean'}
                        </p>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        {allowSchoolEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null)
                              setSchoolModal({
                                mode: 'edit',
                                school_id: sc.school_id,
                                name: sc.name,
                                dean_name: sc.dean_name || '',
                                dean_email: sc.dean_email || '',
                              })
                            }}
                            title={`Edit ${sc.name}`}
                            className="p-1.5 rounded-lg text-[#08747c] dark:text-[#55d6dc] hover:bg-white dark:hover:bg-[#0a353b] transition cursor-pointer"
                          >
                            <Pencil size={12} />
                          </button>
                        )}
                        {canCreateSchool && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null)
                              setDeletingSchool(sc)
                            }}
                            title={`Delete ${sc.name}`}
                            className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-[#331114] transition cursor-pointer"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </Panel>
      )}

      {/* Search, Live School Filter & Sort Bar */}
      <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs">
        <div className="relative w-full sm:w-80">
          <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#758386]" />
          <input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search department name, code, HOD..."
            className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-9 pr-3 text-xs outline-none focus:border-[#08747c]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1 gap-0.5">
            <button
              type="button"
              onClick={() => setSchoolFilter('ALL')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${schoolFilter === 'ALL'
                  ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                  : 'text-[#647376] dark:text-[#8ea5a3]'
                }`}
            >
              All ({records.length})
            </button>
            {visibleSchools.map((sc) => (
              <button
                key={sc.school_id}
                type="button"
                onClick={() => setSchoolFilter(sc.school_id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${schoolFilter === sc.school_id
                    ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                    : 'text-[#647376] dark:text-[#8ea5a3]'
                  }`}
              >
                {sc.school_id}
              </button>
            ))}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
          >
            <option value="code_asc">Department Code (A → Z)</option>
            <option value="faculty_desc">Faculty Strength</option>
            <option value="lab_desc">Specialized Labs Count</option>
          </select>
        </div>
      </Panel>

      {/* Mobile Department Cards (< md) */}
      <div className="md:hidden space-y-2.5 stagger-grid">
        {filtered.length === 0 ? (
          <Panel className="p-6 text-center text-xs text-[#7a898c]">
            No academic departments matched the active filter.
          </Panel>
        ) : (
          filtered.map((r) => {
            const meta = r.meta || {}
            const deptId = String(meta.department_id || r.id).toUpperCase()
            const schoolId = String(meta.school_id || '')
            const rawHod = String(meta.hod_name || '')
            const hodName =
              rawHod && rawHod !== 'Department Head (Editable)'
                ? rawHod
                : meta.assigned_hod_name
                  ? String(meta.assigned_hod_name)
                  : `Department Head (${deptId})`
            const facultyCount = Number(meta.faculty_count ?? 0)
            const labCount = Number(meta.laboratory_count ?? meta.laboratories_count ?? 0)
            return (
              <Panel key={`m-dept-${r.id}`} className="p-3.5 space-y-2 border border-[#dce4e3] dark:border-[#124349]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
                      {deptId}{schoolId ? ` · ${schoolId}` : ''}
                    </span>
                    <h4 className="mt-1 text-xs font-bold text-[#003135] dark:text-[#e0f2fe]">{r.title}</h4>
                    <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3] block">HOD: {hodName}</span>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] font-semibold text-[#08747c] dark:text-[#55d6dc]">
                    {facultyCount} Fac · {labCount} Labs
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-[#edf2f1] dark:border-[#124349]">
                  <button
                    type="button"
                    onClick={() => onSelectDept(deptId)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#024950] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    <Building2 size={11} /> Facilities
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('labs')}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] px-2.5 py-1 text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc] cursor-pointer"
                  >
                    <FlaskConical size={11} /> Labs
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectingTimetableDept(deptId)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] px-2.5 py-1 text-[11px] font-semibold text-[#08747c] dark:text-[#55d6dc] cursor-pointer"
                  >
                    <CalendarDays size={11} /> Timetable
                  </button>
                  {canEditDept(deptId, schoolId) && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalError(null)
                        setDeptModal({
                          mode: 'edit',
                          department_id: deptId,
                          school_id: schoolId,
                          name: r.title,
                          description: String(meta.description || ''),
                          hod_name: String(meta.hod_name || ''),
                          contact_email: String(meta.contact_email || ''),
                          contact_phone: String(meta.contact_phone || ''),
                        })
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] px-2 py-1 text-[11px] font-semibold text-[#08747c] dark:text-[#55d6dc] cursor-pointer"
                    >
                      <Pencil size={11} /> Edit
                    </button>
                  )}
                  {canDeleteDept(deptId, schoolId) && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalError(null)
                        setDeletingDept({ id: deptId, name: r.title })
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/40 px-2 py-1 text-[11px] font-semibold text-red-600 cursor-pointer"
                    >
                      <Trash2 size={11} /> Delete
                    </button>
                  )}
                </div>
              </Panel>
            )
          })
        )}
      </div>

      {/* Desktop Departments Table (md+) */}
      <div className="hidden md:block overflow-x-auto rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
        <table className="w-full min-w-[820px] border-collapse text-left text-xs stagger-table">
          <thead>
            <tr className="border-b border-[#dce4e3] dark:border-[#124349] bg-[#f7f9f9] dark:bg-[#031d21]">
              <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Code &amp; School</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Academic Department Name</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Branch HOD &amp; Coordinator</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Faculty Count</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Laboratories</th>
              <th className="p-3 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-xs text-[#7a898c]">
                  No academic departments matched the active filter.
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const meta = r.meta || {}
                const deptId = String(meta.department_id || r.id).toUpperCase()
                const schoolId = String(meta.school_id || '')
                const rawHod = String(meta.hod_name || '')
                const hodName =
                  rawHod && rawHod !== 'Department Head (Editable)'
                    ? rawHod
                    : meta.assigned_hod_name
                      ? String(meta.assigned_hod_name)
                      : `Department Head (${deptId})`
                const coordName = meta.coordinator_name ? String(meta.coordinator_name) : `Timetable Coordinator (${deptId})`
                const coordEmail = meta.coordinator_email ? String(meta.coordinator_email) : ''
                const facultyCount = Number(meta.faculty_count ?? 0)
                const labCount = Number(meta.laboratory_count ?? meta.laboratories_count ?? 0)

                return (
                  <tr
                    key={r.id}
                    className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors"
                  >
                    <td className="p-3">
                      <span className="font-mono text-xs font-bold text-[#003135] dark:text-[#55d6dc] px-2 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d]">
                        {deptId}
                      </span>
                      {schoolId && (
                        <span className="block mt-1 font-mono text-[10px] text-[#7a898c] dark:text-[#7ba09d]">
                          School: {schoolId}
                        </span>
                      )}
                    </td>

                    <td className="p-3">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 text-xs block">
                        {r.title}
                      </span>
                      {r.subtitle && (
                        <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3] block mt-0.5">
                          {r.subtitle}
                        </span>
                      )}
                    </td>

                    <td className="p-3">
                      <span className="font-semibold text-slate-800 dark:text-slate-100 block">
                        {hodName}
                      </span>
                      <span className="text-[10px] text-[#7a898c] dark:text-[#a6bcc9] block">
                        HOD{meta.contact_email || meta.assigned_hod_email ? ` · ${String(meta.contact_email || meta.assigned_hod_email)}` : ''}
                      </span>
                      <span className="mt-1 inline-flex items-center gap-1 rounded bg-[#ebf7f6] dark:bg-[#1f3240] px-1.5 py-0.5 text-[10px] font-semibold text-[#08747c] dark:text-[#38e0d2]">
                        Timetable Coord: {coordName}
                      </span>
                      {coordEmail && (
                        <span className="block font-mono text-[10px] text-[#7a898c] dark:text-[#a6bcc9]">
                          {coordEmail}
                        </span>
                      )}
                    </td>

                    <td className="p-3 font-semibold text-[#08747c] dark:text-[#55d6dc]">
                      {facultyCount} Faculty
                    </td>

                    <td className="p-3 font-semibold text-slate-800 dark:text-slate-200">
                      {labCount} Labs
                    </td>

                    <td className="p-3 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectDept(deptId)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#024950] px-2.5 py-1 text-xs font-semibold text-white shadow-xs hover:bg-[#003135] btn-interactive cursor-pointer"
                        >
                          <Building2 size={12} />
                          Facilities
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigate('labs')}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#f0f4f3] btn-interactive cursor-pointer"
                        >
                          <FlaskConical size={12} />
                          Labs
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectingTimetableDept(deptId)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#ebf7f6] dark:hover:bg-[#0a353b] btn-interactive cursor-pointer"
                        >
                          <CalendarDays size={12} />
                          Timetable
                        </button>
                        {canEditDept(deptId, schoolId) && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null)
                              setDeptModal({
                                mode: 'edit',
                                department_id: deptId,
                                school_id: schoolId,
                                name: r.title,
                                description: String(meta.description || ''),
                                hod_name: String(meta.hod_name || ''),
                                contact_email: String(meta.contact_email || ''),
                                contact_phone: String(meta.contact_phone || ''),
                              })
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2 py-1 text-[11px] font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#ebf7f6] dark:hover:bg-[#0a353b] btn-interactive cursor-pointer"
                          >
                            <Pencil size={11} />
                            Edit
                          </button>
                        )}
                        {canDeleteDept(deptId, schoolId) && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null)
                              setDeletingDept({ id: deptId, name: r.title })
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50/70 dark:bg-[#331114]/70 px-2 py-1 text-[11px] font-semibold text-red-600 dark:text-red-300 hover:bg-red-100 btn-interactive cursor-pointer"
                          >
                            <Trash2 size={11} />
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Edit School Modal */}
      {schoolModal && (
        <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
          <div className={FORM_MODAL_SCRIM_CLASS} onClick={() => setSchoolModal(null)} />
          <div className={`${FORM_MODAL_PANEL_CLASS} max-w-md`}>
            <header className={FORM_MODAL_HEADER_CLASS}>
              <div className="min-w-0 flex-1 pr-3">
                <span className="font-mono text-[10px] font-bold uppercase text-[#08747c] dark:text-[#38e0d2]">
                  Institutional School Governance
                </span>
                <h2 className="text-sm font-bold text-[#003135] dark:text-[#f4f9fb] truncate">
                  {schoolModal.mode === 'create' ? 'Create Academic School' : `Update School · ${schoolModal.school_id}`}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close school form"
                onClick={() => setSchoolModal(null)}
                className={FORM_MODAL_CLOSE_CLASS}
              >
                <X size={16} />
              </button>
            </header>
            <form onSubmit={handleSaveSchool} className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
              {modalError && (
                <div className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 p-2.5 text-xs text-red-700 dark:text-red-300">
                  {modalError}
                </div>
              )}
              <div>
                <label className={FORM_LABEL_CLASS}>School Code *</label>
                <input
                  required
                  disabled={schoolModal.mode === 'edit'}
                  value={schoolModal.school_id}
                  onChange={(e) => setSchoolModal((s) => s ? { ...s, school_id: e.target.value.toUpperCase() } : s)}
                  placeholder="e.g. SOC"
                  className={`${FORM_INPUT_CLASS} font-mono`}
                />
              </div>
              <div>
                <label className={FORM_LABEL_CLASS}>School Name *</label>
                <input
                  required
                  value={schoolModal.name}
                  onChange={(e) => setSchoolModal((s) => s ? { ...s, name: e.target.value } : s)}
                  placeholder="School Name"
                  className={FORM_INPUT_CLASS}
                />
              </div>
              <div>
                <label className={FORM_LABEL_CLASS}>Dean Name</label>
                <input
                  value={schoolModal.dean_name}
                  onChange={(e) => setSchoolModal((s) => s ? { ...s, dean_name: e.target.value } : s)}
                  placeholder="Assigned School Dean"
                  className={FORM_INPUT_CLASS}
                />
              </div>
              <div>
                <label className={FORM_LABEL_CLASS}>Dean Official Email</label>
                <input
                  type="email"
                  value={schoolModal.dean_email}
                  onChange={(e) => setSchoolModal((s) => s ? { ...s, dean_email: e.target.value } : s)}
                  placeholder="dean@gmrit.edu.in"
                  className={`${FORM_INPUT_CLASS} font-mono`}
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#e3e9e8] dark:border-[#2e4656]">
                <button type="button" onClick={() => setSchoolModal(null)} className={FORM_CANCEL_BTN_CLASS}>
                  Cancel
                </button>
                <button type="submit" disabled={saving} className={FORM_SUBMIT_BTN_CLASS}>
                  {saving ? <LoaderCircle size={13} className="animate-spin" /> : <Save size={13} />}
                  Save School
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Department Modal */}
      {deptModal && (
        <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
          <div className={FORM_MODAL_SCRIM_CLASS} onClick={() => setDeptModal(null)} />
          <div className={`${FORM_MODAL_PANEL_CLASS} max-w-lg`}>
            <header className={FORM_MODAL_HEADER_CLASS}>
              <div className="min-w-0 flex-1 pr-3">
                <span className="font-mono text-[10px] font-bold uppercase text-[#08747c] dark:text-[#38e0d2]">
                  Academic Department Setup
                </span>
                <h2 className="text-sm font-bold text-[#003135] dark:text-[#f4f9fb] truncate">
                  {deptModal.mode === 'create' ? 'Create Academic Department' : `Edit Department · ${deptModal.department_id}`}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close department form"
                onClick={() => setDeptModal(null)}
                className={FORM_MODAL_CLOSE_CLASS}
              >
                <X size={16} />
              </button>
            </header>
            <form onSubmit={handleSaveDept} className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
              {modalError && (
                <div className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 p-2.5 text-xs text-red-700 dark:text-red-300">
                  {modalError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={FORM_LABEL_CLASS}>Department Code *</label>
                  <input
                    required
                    disabled={deptModal.mode === 'edit'}
                    value={deptModal.department_id}
                    onChange={(e) => setDeptModal((d) => d ? { ...d, department_id: e.target.value.toUpperCase() } : d)}
                    placeholder="e.g. CSE"
                    className={`${FORM_INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>Affiliated School</label>
                  <select
                    value={deptModal.school_id}
                    disabled={role !== 'SUPER_ADMIN'}
                    onChange={(e) => setDeptModal((d) => d ? { ...d, school_id: e.target.value } : d)}
                    className={`${FORM_INPUT_CLASS} font-semibold`}
                  >
                    <option value="">Independent / Unassigned</option>
                    {schools.map((sc) => (
                      <option key={sc.school_id} value={sc.school_id}>
                        {sc.school_id} — {sc.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className={FORM_LABEL_CLASS}>Department Name *</label>
                <input
                  required
                  value={deptModal.name}
                  onChange={(e) => setDeptModal((d) => d ? { ...d, name: e.target.value } : d)}
                  placeholder="Full Academic Department Name"
                  className={FORM_INPUT_CLASS}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={FORM_LABEL_CLASS}>Head of Department</label>
                  <input
                    value={deptModal.hod_name}
                    onChange={(e) => setDeptModal((d) => d ? { ...d, hod_name: e.target.value } : d)}
                    placeholder="Department Head Name"
                    className={FORM_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>Department Email</label>
                  <input
                    type="email"
                    value={deptModal.contact_email}
                    onChange={(e) => setDeptModal((d) => d ? { ...d, contact_email: e.target.value } : d)}
                    placeholder="hod@gmrit.edu.in"
                    className={`${FORM_INPUT_CLASS} font-mono`}
                  />
                </div>
              </div>
              <div>
                <label className={FORM_LABEL_CLASS}>Description</label>
                <textarea
                  rows={2}
                  value={deptModal.description}
                  onChange={(e) => setDeptModal((d) => d ? { ...d, description: e.target.value } : d)}
                  placeholder="Program focus and laboratory overview"
                  className={FORM_TEXTAREA_CLASS}
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#e3e9e8] dark:border-[#2e4656]">
                <button type="button" onClick={() => setDeptModal(null)} className={FORM_CANCEL_BTN_CLASS}>
                  Cancel
                </button>
                <button type="submit" disabled={saving} className={FORM_SUBMIT_BTN_CLASS}>
                  {saving ? <LoaderCircle size={13} className="animate-spin" /> : <Save size={13} />}
                  Save Department
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletingSchool && (
        <ConfirmActionModal
          title="Delete Academic School?"
          subject={`${deletingSchool.school_id} — ${deletingSchool.name}`}
          description="Reassign any linked departments before deleting this school."
          confirmLabel="Delete School"
          loading={saving}
          error={modalError}
          onClose={() => setDeletingSchool(null)}
          onConfirm={handleConfirmDeleteSchool}
        />
      )}

      {deletingDept && (
        <ConfirmActionModal
          title="Delete Academic Department?"
          subject={`${deletingDept.id} — ${deletingDept.name}`}
          description="Departments with active users, staff, subjects, or laboratories cannot be removed until reassigned."
          confirmLabel="Delete Department"
          loading={saving}
          error={modalError}
          onClose={() => setDeletingDept(null)}
          onConfirm={handleConfirmDeleteDept}
        />
      )}

      {inspectingTimetableDept && (
        <SectionTimetableModal
          initialDept={inspectingTimetableDept}
          user={user}
          onClose={() => setInspectingTimetableDept(null)}
        />
      )}
    </div>
  )
}

export function LabBookingsTableView({
  records,
  user,
  onRefresh,
}: {
  records: AcademicRecord[]
  user: BackendUser
  onRefresh?: () => void
}) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'COMPLETED' | 'REJECTED'>('ALL')
  const [deptFilter, setDeptFilter] = useState<string>('ALL')
  const [searchTerm, setSearchTerm] = useState('')
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'lab_asc'>('date_desc')
  const [actioningId, setActioningId] = useState<string | null>(null)
  const [selectedDetail, setSelectedDetail] = useState<{
    primaryId: string
    bookingIds: string[]
    periods: number[]
    record: AcademicRecord
  } | null>(null)

  const canApprove = ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN'].includes(user.role)
  const isPersonalRole = ['STUDENT', 'TEACHING_STAFF', 'COORDINATOR'].includes(user.role)
  const isSingleDeptRole = !['SUPER_ADMIN', 'DEAN'].includes(user.role)
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), [])

  const resolveBookingDisplayStatus = (rawStatus: string, bookingDate: string) => {
    const st = String(rawStatus || 'PENDING').toUpperCase()
    if ((st === 'APPROVED' || st === 'CONFIRMED') && bookingDate && bookingDate < todayIso) {
      return 'COMPLETED'
    }
    if (st === 'APPROVED') return 'CONFIRMED'
    return st
  }

  const handleAction = async (bookingIds: string[], action: 'APPROVE' | 'REJECT') => {
    const primaryId = bookingIds[0]
    setActioningId(primaryId)
    try {
      let lastRes: any = null
      for (const bid of bookingIds) {
        const raw = await backendFetch(`/api/v1/laboratories/bookings/${encodeURIComponent(bid)}/approval`, {
          method: 'PUT',
          body: JSON.stringify({ action }),
        })
        const res = (await raw.json().catch(() => ({}))) as any
        if (!raw.ok || res?.success === false) throw new Error(res?.message || 'Approval action failed')
        lastRes = res
      }
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: {
          message: lastRes?.message || (action === 'APPROVE' ? 'Laboratory booking confirmed.' : 'Laboratory booking declined.'),
          type: action === 'APPROVE' ? 'success' : 'info',
        },
      }))
      window.dispatchEvent(new Event('gmritdu:data-change'))
      if (onRefresh) onRefresh()
    } catch (e) {
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: {
          message: `Approval error: ${e instanceof Error ? e.message : 'Failed'}`,
          type: 'error',
        },
      }))
    } finally {
      setActioningId(null)
    }
  }

  const handleCancel = async (bookingIds: string[]) => {
    const primaryId = bookingIds[0]
    setActioningId(primaryId)
    try {
      let lastRes: any = null
      for (const bid of bookingIds) {
        const raw = await backendFetch(`/api/v1/laboratories/bookings/${encodeURIComponent(bid)}`, {
          method: 'DELETE',
        })
        const res = (await raw.json().catch(() => ({}))) as any
        if (!raw.ok || res?.success === false) throw new Error(res?.message || 'Cancellation failed')
        lastRes = res
      }
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: lastRes?.message || 'Laboratory booking cancelled.', type: 'info' },
      }))
      window.dispatchEvent(new Event('gmritdu:data-change'))
      if (onRefresh) onRefresh()
    } catch (e) {
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: {
          message: `Cancellation error: ${e instanceof Error ? e.message : 'Failed'}`,
          type: 'error',
        },
      }))
    } finally {
      setActioningId(null)
    }
  }

  const filtered = useMemo(() => {
    const list = records.filter((r) => {
      const meta = r.meta || {}
      const displaySt = resolveBookingDisplayStatus(String(r.status || meta.status || 'PENDING'), String(meta.booking_date || ''))
      if (statusFilter === 'APPROVED' && displaySt !== 'CONFIRMED') return false
      if (statusFilter === 'COMPLETED' && displaySt !== 'COMPLETED') return false
      if (statusFilter === 'REJECTED' && !['REJECTED', 'CANCELLED'].includes(displaySt)) return false
      if (statusFilter === 'PENDING' && !['PENDING', 'PENDING_HOD'].includes(displaySt)) return false
      const dept = String(meta.department_id || 'CSE').toUpperCase()
      if (!isSingleDeptRole && deptFilter !== 'ALL' && dept !== deptFilter) return false
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const titleMatch = r.title.toLowerCase().includes(q)
        const labMatch = String(meta.lab_name || meta.room_number || '').toLowerCase().includes(q)
        const coordMatch = String(meta.coordinator_name || meta.booked_by_name || meta.incharge_name || '').toLowerCase().includes(q)
        if (!titleMatch && !labMatch && !coordMatch) return false
      }
      return true
    })

    list.sort((a, b) => {
      const metaA = a.meta || {}
      const metaB = b.meta || {}
      if (sortBy === 'date_desc') return String(metaB.booking_date || '').localeCompare(String(metaA.booking_date || ''))
      if (sortBy === 'date_asc') return String(metaA.booking_date || '').localeCompare(String(metaB.booking_date || ''))
      if (sortBy === 'lab_asc') return String(metaA.lab_name || a.title).localeCompare(String(metaB.lab_name || b.title))
      return 0
    })

    return list
  }, [records, statusFilter, deptFilter, isSingleDeptRole, searchTerm, sortBy, todayIso])

  const groupedBookings = useMemo(() => {
    const groups: Array<{
      primaryId: string
      bookingIds: string[]
      periods: number[]
      record: AcademicRecord
    }> = []
    const byKey = new Map<string, (typeof groups)[number]>()
    for (const r of filtered) {
      const meta = r.meta || {}
      const rawId = String(meta.booking_id || r.id)
      const baseRef = rawId.replace(/-P\d+$/i, '')
      const status = String(meta.status || r.status || 'PENDING').toUpperCase()
      const key = `${baseRef}::${String(meta.lab_id || meta.lab_name || '')}::${String(meta.booking_date || '')}::${status}`
      const pNum = Number(meta.period_index || meta.period || 1)
      const existing = byKey.get(key)
      if (existing) {
        existing.bookingIds.push(rawId)
        if (!Number.isNaN(pNum) && !existing.periods.includes(pNum)) existing.periods.push(pNum)
      } else {
        const entry = {
          primaryId: rawId,
          bookingIds: [rawId],
          periods: Number.isNaN(pNum) ? [1] : [pNum],
          record: r,
        }
        byKey.set(key, entry)
        groups.push(entry)
      }
    }
    groups.forEach((g) => g.periods.sort((a, b) => a - b))
    return groups
  }, [filtered])

  const pendingCount = records.filter((r) => String(r.meta?.status || r.status || '').toUpperCase() === 'PENDING').length
  const confirmedCount = records.filter((r) => ['APPROVED', 'CONFIRMED'].includes(String(r.meta?.status || r.status || '').toUpperCase())).length

  const selectableBookingEntries = useMemo(
    () =>
      groupedBookings.filter((grp) => {
        const meta = grp.record.meta || {}
        const date = String(meta.booking_date || '')
        const displayStatus = resolveBookingDisplayStatus(String(meta.status || grp.record.status || 'PENDING'), date)
        const isOwner = String(meta.booked_by_user_id || '') === user.userId
        const isTerminal = ['CANCELLED', 'REJECTED', 'COMPLETED'].includes(displayStatus)
        return (isOwner || canApprove) && !isTerminal
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groupedBookings, user.userId, canApprove]
  )
  const bookingSel = useBulkSelection(selectableBookingEntries.map((g) => g.primaryId))
  const [bulkBookingWorking, setBulkBookingWorking] = useState(false)
  const [confirmBulkCancelBookings, setConfirmBulkCancelBookings] = useState(false)

  const resolveSelectedBookingIds = () => {
    const out: string[] = []
    selectableBookingEntries.forEach((g) => {
      if (bookingSel.isSelected(g.primaryId)) out.push(...g.bookingIds)
    })
    return out
  }

  const handleBulkCancelBookings = async () => {
    const ids = resolveSelectedBookingIds()
    if (!ids.length) return
    setBulkBookingWorking(true)
    try {
      await runBulkRequests(
        ids,
        (id) => `/api/v1/laboratories/bookings/${encodeURIComponent(id)}`,
        { method: 'DELETE', label: 'laboratory bookings' }
      )
      bookingSel.clear()
      setConfirmBulkCancelBookings(false)
      if (onRefresh) onRefresh()
    } finally {
      setBulkBookingWorking(false)
    }
  }

  const handleBulkApproveBookings = async () => {
    const pendingIds: string[] = []
    selectableBookingEntries.forEach((g) => {
      if (bookingSel.isSelected(g.primaryId)) {
        const st = String(g.record.meta?.status || g.record.status || '').toUpperCase()
        if (st === 'PENDING') pendingIds.push(...g.bookingIds)
      }
    })
    if (!pendingIds.length) return
    setBulkBookingWorking(true)
    try {
      await runBulkRequests(
        pendingIds,
        (id) => `/api/v1/laboratories/bookings/${encodeURIComponent(id)}/approval`,
        { method: 'PUT', body: { action: 'APPROVE' }, label: 'pending bookings' }
      )
      bookingSel.clear()
      if (onRefresh) onRefresh()
    } finally {
      setBulkBookingWorking(false)
    }
  }

  const renderStatusPill = (displaySt: string, compact = false) => {
    const cls =
      displaySt === 'CONFIRMED'
        ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
        : displaySt === 'COMPLETED'
          ? 'bg-sky-100 dark:bg-sky-900/40 text-sky-800 dark:text-sky-300'
          : displaySt === 'PENDING'
            ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
            : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
    return (
      <span className={`inline-flex items-center gap-1 font-mono font-bold px-2 py-0.5 rounded ${compact ? 'text-[9px]' : 'text-[10px]'} ${cls}`}>
        {displaySt}
      </span>
    )
  }

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex items-center justify-between">
          <div>
            <span className="block text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">
              {isPersonalRole ? 'My Total Requests' : 'Total Reservations'}
            </span>
            <span className="mt-0.5 text-xl font-bold text-[#003135] dark:text-[#55d6dc]">{records.length}</span>
          </div>
          <FlaskConical size={24} className="text-[#08747c]/40" />
        </Panel>

        <Panel className="p-3.5 border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-[#38260a] rounded-xl flex items-center justify-between">
          <div>
            <span className="block text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              {isPersonalRole ? 'Pending HOD Review' : 'Pending Approval'}
            </span>
            <span className="mt-0.5 text-xl font-bold text-amber-700 dark:text-amber-400">{pendingCount}</span>
          </div>
          <Clock size={24} className="text-amber-500/40" />
        </Panel>

        <Panel className="p-3.5 border border-emerald-200 dark:border-emerald-900/40 bg-[#f0fdf4] dark:bg-[#062c1e] rounded-xl flex items-center justify-between">
          <div>
            <span className="block text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
              {isPersonalRole ? 'Approved / Completed' : 'Confirmed & Allotted'}
            </span>
            <span className="mt-0.5 text-xl font-bold text-emerald-700 dark:text-emerald-400">{confirmedCount}</span>
          </div>
          <CheckCircle2 size={24} className="text-emerald-500/50" />
        </Panel>
      </div>

      {/* Filter / Search Bar */}
      <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs">
        <div className="relative w-full sm:w-80">
          <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#758386]" />
          <input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={isPersonalRole ? 'Search requests by lab, purpose, or date...' : 'Search bookings by lab, title, requester...'}
            className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-9 pr-3 text-xs outline-none focus:border-[#08747c]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1">
            {(['ALL', 'PENDING', 'APPROVED', 'COMPLETED', 'REJECTED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                    : 'text-[#647376] dark:text-[#8ea5a3]'
                }`}
              >
                {st === 'ALL' ? 'All' : st === 'APPROVED' ? 'Confirmed' : st === 'COMPLETED' ? 'Completed' : st === 'PENDING' ? 'Pending' : 'Closed'}
              </button>
            ))}
          </div>

          {!isSingleDeptRole && (
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
            >
              <DepartmentOptions showAllOption allLabel="All Departments" includeValue={deptFilter} />
            </select>
          )}

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
          >
            <option value="date_desc">Latest Date First</option>
            <option value="date_asc">Oldest Date First</option>
            <option value="lab_asc">Lab Name (A-Z)</option>
          </select>
        </div>
      </Panel>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-2.5 stagger-grid">
        {groupedBookings.length === 0 ? (
          <Panel className="p-6 text-center text-xs text-[#7a898c]">
            No laboratory requests found matching current filters.
          </Panel>
        ) : (
          groupedBookings.map((grp) => {
            const r = grp.record
            const meta = r.meta || {}
            const bookingId = grp.primaryId.replace(/-P\d+$/i, '')
            const labName = String(meta.lab_name || r.title || 'Lab Venue')
            const roomNum = String(meta.room_number || meta.room_id || '')
            const date = String(meta.booking_date || '')
            const day = String(meta.day_of_week || meta.day || '')
            const periodLabel =
              grp.periods.length > 1
                ? `Periods P${grp.periods[0]}–P${grp.periods[grp.periods.length - 1]}`
                : `Period ${grp.periods[0] || 1}`
            const scopeCol = isPersonalRole
              ? `${String(meta.coordinator_name || meta.booked_by_name || user.fullName || 'Student')} · ${String(meta.incharge_name || `${String(meta.department_id || user.departmentId || 'Dept')} Lab`)}`
              : String(meta.coordinator_name || meta.booked_by_name || 'Staff / Student')
            const purpose = String(meta.purpose || meta.title || r.title)
            const displayStatus = resolveBookingDisplayStatus(String(meta.status || r.status || 'PENDING'), date)
            const isPending = displayStatus === 'PENDING'
            const isOwner = String(meta.booked_by_user_id || '') === user.userId
            const isTerminal = ['CANCELLED', 'REJECTED', 'COMPLETED'].includes(displayStatus)
            const canCancel = (isOwner || canApprove) && !isTerminal

            return (
              <Panel key={grp.primaryId} className="p-3.5 space-y-2.5 border border-[#dce4e3] dark:border-[#124349]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc] block">
                      {bookingId} · {periodLabel}
                    </span>
                    <h4 className="mt-0.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">{purpose}</h4>
                    <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3] mt-0.5">
                      {labName}{roomNum ? ` · ${roomNum}` : ''}
                    </p>
                  </div>
                  {renderStatusPill(displayStatus, true)}
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#647376] dark:text-[#8ea5a3] pt-2 border-t border-[#edf2f1] dark:border-[#124349]">
                  <span>{date}{day ? ` (${day.slice(0, 3)})` : ''} · {scopeCol}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedDetail(grp)}
                      className="rounded-lg border border-[#d6dfde] dark:border-[#124349] px-2 py-1 text-[11px] font-semibold text-[#08747c] dark:text-[#55d6dc] cursor-pointer"
                    >
                      Details
                    </button>
                    {canApprove && isPending && (
                      <>
                        <button
                          disabled={actioningId === grp.primaryId}
                          onClick={() => handleAction(grp.bookingIds, 'APPROVE')}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          disabled={actioningId === grp.primaryId}
                          onClick={() => handleAction(grp.bookingIds, 'REJECT')}
                          className="rounded-lg border border-red-200 dark:border-red-900/40 px-2.5 py-1 text-[11px] font-semibold text-red-600 cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {canCancel && (
                      <button
                        disabled={actioningId === grp.primaryId}
                        onClick={() => handleCancel(grp.bookingIds)}
                        className="rounded-lg border border-[#d6dfde] dark:border-[#175259] px-2.5 py-1 text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3] cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              </Panel>
            )
          })
        )}
      </div>

      {/* Desktop Table (md+) */}
      {selectableBookingEntries.length > 0 && (
        <BulkActionBar
          totalCount={selectableBookingEntries.length}
          selectedCount={bookingSel.selectedCount}
          allSelected={bookingSel.allSelected}
          onToggleAll={bookingSel.toggleAll}
          onClear={bookingSel.clear}
          onDeleteSelected={() => setConfirmBulkCancelBookings(true)}
          deleting={bulkBookingWorking}
          itemLabel="bookings"
          deleteLabel="Cancel / Remove Selected"
          extraActions={
            canApprove ? (
              <button
                type="button"
                disabled={bulkBookingWorking}
                onClick={handleBulkApproveBookings}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 size={12} />
                Confirm Pending
              </button>
            ) : null
          }
        />
      )}
      {confirmBulkCancelBookings && (
        <ConfirmActionModal
          title="Cancel Selected Laboratory Bookings?"
          subject={`${bookingSel.selectedCount} selected booking group(s)`}
          description="Cancels all selected pending or upcoming laboratory reservations and releases their time slots."
          confirmLabel={`Cancel ${bookingSel.selectedCount} Bookings`}
          loading={bulkBookingWorking}
          onClose={() => setConfirmBulkCancelBookings(false)}
          onConfirm={handleBulkCancelBookings}
        />
      )}
      <div className="hidden md:block overflow-auto max-h-[calc(100vh-350px)] rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
        <table className="w-full min-w-[950px] border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#031d21]">
            <tr className="border-b border-[#dce4e3] dark:border-[#124349]">
              <th className="w-9 p-3">
                <input
                  type="checkbox"
                  checked={bookingSel.allSelected}
                  onChange={bookingSel.toggleAll}
                  aria-label="Select all bookings"
                  className="h-3.5 w-3.5 rounded accent-[#08747c] cursor-pointer"
                />
              </th>
              <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Booking Ref & Date</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Laboratory Venue</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Purpose / Academic Context</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Period Slot</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">
                {isPersonalRole ? 'Requester & Lab In-Charge' : 'Requested By'}
              </th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Status</th>
              <th className="p-3 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Actions</th>
            </tr>
          </thead>
          <tbody>
            {groupedBookings.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-[#7a898c]">
                  No laboratory requests found matching current filters.
                </td>
              </tr>
            ) : (
              groupedBookings.map((grp) => {
                const r = grp.record
                const meta = r.meta || {}
                const bookingId = grp.primaryId.replace(/-P\d+$/i, '')
                const labName = String(meta.lab_name || r.title || 'Lab Venue')
                const roomNum = String(meta.room_number || meta.room_id || '')
                const date = String(meta.booking_date || '')
                const day = String(meta.day_of_week || meta.day || '')
                const periodLabel =
                  grp.periods.length > 1
                    ? `Periods P${grp.periods[0]}–P${grp.periods[grp.periods.length - 1]}`
                    : `Period ${grp.periods[0] || 1}`
                const requesterCol = String(meta.coordinator_name || meta.booked_by_name || 'Staff / Student')
                const inchargeCol = String(meta.incharge_name || `${String(meta.department_id || user.departmentId || 'Dept')} Lab`)
                const purpose = String(meta.purpose || meta.title || r.title)
                const displayStatus = resolveBookingDisplayStatus(String(meta.status || r.status || 'PENDING'), date)
                const isPending = displayStatus === 'PENDING'
                const isOwner = String(meta.booked_by_user_id || '') === user.userId
                const isTerminal = ['CANCELLED', 'REJECTED', 'COMPLETED'].includes(displayStatus)
                const canCancel = (isOwner || canApprove) && !isTerminal

                return (
                  <tr key={grp.primaryId} className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors">
                    <td className="p-3">
                      {canCancel && (
                        <input
                          type="checkbox"
                          checked={bookingSel.isSelected(grp.primaryId)}
                          onChange={() => bookingSel.toggle(grp.primaryId)}
                          aria-label={`Select booking ${bookingId}`}
                          className="h-3.5 w-3.5 rounded accent-[#08747c] cursor-pointer"
                        />
                      )}
                    </td>
                    <td className="p-3">
                      <span className="font-mono text-xs font-bold text-[#003135] dark:text-[#55d6dc] block">
                        {bookingId}
                      </span>
                      <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3] block mt-0.5">
                        {date} {day ? `(${day.slice(0, 3)})` : ''}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 block">
                        {labName}
                      </span>
                      {roomNum && (
                        <span className="font-mono text-[10px] text-[#7a898c] dark:text-[#7ba09d] block">
                          {roomNum}
                        </span>
                      )}
                    </td>
                    <td className="p-3 max-w-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200 block truncate" title={purpose}>
                        {purpose}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
                        {periodLabel}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className="text-slate-800 dark:text-slate-200 font-medium block">
                        {requesterCol}
                      </span>
                      {isPersonalRole && (
                        <span className="text-[10px] text-[#647376] dark:text-[#8ea5a3] block">
                          Custodian: {inchargeCol}
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      {renderStatusPill(displayStatus)}
                    </td>
                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedDetail(grp)}
                          className="rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#ebf7f6] transition cursor-pointer"
                        >
                          View Details
                        </button>
                        {canApprove && isPending && (
                          <>
                            <button
                              disabled={actioningId === grp.primaryId}
                              onClick={() => handleAction(grp.bookingIds, 'APPROVE')}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 transition cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              disabled={actioningId === grp.primaryId}
                              onClick={() => handleAction(grp.bookingIds, 'REJECT')}
                              className="rounded-lg border border-red-200 dark:border-red-900/40 bg-white dark:bg-[#072a2f] px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {canCancel && (
                          <button
                            disabled={actioningId === grp.primaryId}
                            onClick={() => handleCancel(grp.bookingIds)}
                            className="rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-xs font-semibold text-[#647376] dark:text-[#8ea5a3] hover:bg-[#edf2f1] dark:hover:bg-[#0a353b] transition disabled:opacity-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Request Details Modal */}
      {selectedDetail && (() => {
        const meta = selectedDetail.record.meta || {}
        const date = String(meta.booking_date || '')
        const day = String(meta.day_of_week || meta.day || '')
        const displayStatus = resolveBookingDisplayStatus(String(meta.status || selectedDetail.record.status || 'PENDING'), date)
        const periodLabel =
          selectedDetail.periods.length > 1
            ? `Periods P${selectedDetail.periods[0]} – P${selectedDetail.periods[selectedDetail.periods.length - 1]}`
            : `Period P${selectedDetail.periods[0] || 1}`
        const isPending = displayStatus === 'PENDING'
        const isOwner = String(meta.booked_by_user_id || '') === user.userId
        const isTerminal = ['CANCELLED', 'REJECTED', 'COMPLETED'].includes(displayStatus)
        const canCancel = (isOwner || canApprove) && !isTerminal

        return (
          <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
            <div className={FORM_MODAL_SCRIM_CLASS} onClick={() => setSelectedDetail(null)} />
            <div className={`${FORM_MODAL_PANEL_CLASS} max-w-md`}>
              <header className={FORM_MODAL_HEADER_CLASS}>
                <div>
                  <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#38e0d2] uppercase">
                    Laboratory Request Details
                  </span>
                  <h2 className="text-sm font-bold text-[#003135] dark:text-[#f4f9fb]">
                    {selectedDetail.primaryId.replace(/-P\d+$/i, '')}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDetail(null)}
                  aria-label="Close request details"
                  className={FORM_MODAL_CLOSE_CLASS}
                >
                  <X size={16} />
                </button>
              </header>
              <div className="p-5 space-y-3.5 text-xs overflow-y-auto flex-1">
                <div className="flex items-center justify-between rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-[#f7fbfb] dark:bg-[#042024] p-3">
                  <div>
                    <span className="block text-[10px] font-semibold uppercase text-[#647376] dark:text-[#8ea5a3]">Current Status</span>
                    <span className="mt-1 inline-block">{renderStatusPill(displayStatus)}</span>
                  </div>
                  <span className="font-mono text-[11px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                    {periodLabel}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-lg border border-[#edf2f1] dark:border-[#124349] p-2.5">
                    <span className="block text-[10px] text-[#647376] dark:text-[#8ea5a3]">Laboratory</span>
                    <span className="font-bold text-[#003135] dark:text-[#e0f2fe]">{String(meta.lab_name || selectedDetail.record.title)}</span>
                  </div>
                  <div className="rounded-lg border border-[#edf2f1] dark:border-[#124349] p-2.5">
                    <span className="block text-[10px] text-[#647376] dark:text-[#8ea5a3]">Date & Day</span>
                    <span className="font-bold text-[#003135] dark:text-[#e0f2fe]">{date || 'Scheduled'} {day ? `(${day.slice(0, 3)})` : ''}</span>
                  </div>
                  <div className="rounded-lg border border-[#edf2f1] dark:border-[#124349] p-2.5">
                    <span className="block text-[10px] text-[#647376] dark:text-[#8ea5a3]">Requested By</span>
                    <span className="font-bold text-[#003135] dark:text-[#e0f2fe]">{String(meta.booked_by_name || user.fullName || 'Portal User')}</span>
                  </div>
                  <div className="rounded-lg border border-[#edf2f1] dark:border-[#124349] p-2.5">
                    <span className="block text-[10px] text-[#647376] dark:text-[#8ea5a3]">Assigned Lab In-Charge</span>
                    <span className="font-bold text-[#003135] dark:text-[#e0f2fe]">{String(meta.incharge_name || `${String(meta.department_id || 'Dept')} Custodian`)}</span>
                  </div>
                </div>
                <div className="rounded-lg border border-[#edf2f1] dark:border-[#124349] p-3">
                  <span className="block text-[10px] font-bold uppercase text-[#647376] dark:text-[#8ea5a3]">Purpose & Academic Remarks</span>
                  <p className="mt-1 text-[#17282b] dark:text-[#d5e7e6]">{String(meta.purpose || meta.title || selectedDetail.record.title)}</p>
                  {meta.created_at && (
                    <span className="mt-2 block text-[10px] text-[#7a898c]">
                      Submitted: {String(meta.created_at).slice(0, 19).replace('T', ' ')}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  {canApprove && isPending && (
                    <>
                      <button
                        disabled={actioningId === selectedDetail.primaryId}
                        onClick={() => {
                          setSelectedDetail(null)
                          handleAction(selectedDetail.bookingIds, 'APPROVE')
                        }}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        Approve Request
                      </button>
                      <button
                        disabled={actioningId === selectedDetail.primaryId}
                        onClick={() => {
                          setSelectedDetail(null)
                          handleAction(selectedDetail.bookingIds, 'REJECT')
                        }}
                        className="rounded-lg border border-red-200 dark:border-red-900/40 px-3 py-1.5 text-xs font-semibold text-red-600 cursor-pointer"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {canCancel && (
                    <button
                      disabled={actioningId === selectedDetail.primaryId}
                      onClick={() => {
                        setSelectedDetail(null)
                        handleCancel(selectedDetail.bookingIds)
                      }}
                      className="rounded-lg border border-red-200 dark:border-red-900/40 px-3 py-1.5 text-xs font-semibold text-red-600 cursor-pointer"
                    >
                      Withdraw / Cancel Request
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedDetail(null)}
                    className="rounded-lg bg-[#024950] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
