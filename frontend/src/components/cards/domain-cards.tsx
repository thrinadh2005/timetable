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

import { DepartmentOptions, FORM_MODAL_BACKDROP_CLASS, FORM_MODAL_SCRIM_CLASS, FORM_MODAL_PANEL_CLASS, FORM_MODAL_HEADER_CLASS, FORM_MODAL_CLOSE_CLASS, screenCopy, ACADEMIC_DAYS, StatusBadge, getTone, Panel } from '../shared/app-primitives'
export function GenericRecordGrid({
  records,
  screen,
  user,
  onInspectFaculty,
  onSelectDept,
}: {
  records: AcademicRecord[]
  screen: AcademicScreen
  user: BackendUser
  onInspectFaculty?: (staffId: string, name: string) => void
  onSelectDept?: (deptId: string) => void
}) {
  const [searchTerm, setSearchFilter] = useState('')
  const [facilityTypeFilter, setFacilityTypeFilter] = useState<'ALL' | 'CLASSROOM' | 'LABORATORY'>('ALL')
  const [availableOnly, setAvailableOnly] = useState(false)
  const [staffCategoryFilter, setStaffCategoryFilter] = useState<'ALL' | 'TEACHING' | 'NON_TEACHING'>('ALL')
  const [staffDeptFilter, setStaffDeptFilter] = useState<string>('ALL')
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [labDeptFilter, setLabDeptFilter] = useState<string>('ALL')

  const filtered = useMemo(() => {
    return records.filter((r) => {
      if (screen === 'availability') {
        if (facilityTypeFilter !== 'ALL') {
          const type = String(r.meta?.facility_type || r.meta?.type || '').toUpperCase()
          if (type !== facilityTypeFilter) return false
        }
        if (availableOnly) {
          const st = String(r.status || '').toUpperCase()
          if (st !== 'AVAILABLE' && st !== 'FREE') return false
        }
      }
      if (screen === 'people') {
        if (staffCategoryFilter !== 'ALL') {
          const cat = String(r.meta?.category || '').toUpperCase()
          if (cat !== staffCategoryFilter) return false
        }
        if (staffDeptFilter !== 'ALL') {
          const dept = String(r.meta?.department_id || '').toUpperCase()
          if (dept !== staffDeptFilter) return false
        }
      }
      if (screen === 'labs') {
        if (labDeptFilter !== 'ALL') {
          const dept = String(r.meta?.department_id || '').toUpperCase()
          if (dept !== labDeptFilter) return false
        }
      }
      if (screen === 'substitutions' || screen === 'bookings') {
        if (statusFilter !== 'ALL') {
          const st = String(r.status || r.meta?.status || '').toUpperCase()
          if (st !== statusFilter) return false
        }
      }
      if (!searchTerm.trim()) return true
      const q = searchTerm.toLowerCase()
      return (
        r.title.toLowerCase().includes(q) ||
        (r.subtitle && r.subtitle.toLowerCase().includes(q)) ||
        (r.id && r.id.toLowerCase().includes(q)) ||
        (r.meta && Object.values(r.meta).some((v) => typeof v === 'string' && v.toLowerCase().includes(q)))
      )
    })
  }, [records, searchTerm, screen, facilityTypeFilter, availableOnly, staffCategoryFilter, staffDeptFilter, statusFilter, labDeptFilter])

  return (
    <div className="space-y-4">
      {['availability', 'labs', 'people', 'users', 'calendar', 'substitutions', 'bookings'].includes(screen) && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between flex-wrap">
          <div className="relative w-full sm:w-80">
            <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#758386]" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder={`Search ${screenCopy[screen].title.toLowerCase()}...`}
              className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-9 pr-3 text-xs outline-none focus:border-[#08747c]"
            />
          </div>

          {screen === 'people' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1">
                {(['ALL', 'TEACHING', 'NON_TEACHING'] as const).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setStaffCategoryFilter(cat)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${staffCategoryFilter === cat
                        ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                        : 'text-[#647376] dark:text-[#8ea5a3] hover:text-[#172326]'
                      }`}
                  >
                    {cat === 'ALL'
                      ? `All Staff (${records.length})`
                      : cat === 'TEACHING'
                        ? `Faculty (${records.filter((r) => String(r.meta?.category || '').toUpperCase() === 'TEACHING').length})`
                        : `Technical Staff (${records.filter((r) => String(r.meta?.category || '').toUpperCase() === 'NON_TEACHING').length})`}
                  </button>
                ))}
              </div>
              <select
                value={staffDeptFilter}
                onChange={(e) => setStaffDeptFilter(e.target.value)}
                className="h-8 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
              >
                <DepartmentOptions showAllOption allLabel="All Departments" includeValue={staffDeptFilter} />
              </select>
            </div>
          )}

          {screen === 'labs' && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#647376] dark:text-[#8ea5a3]">Department:</span>
              <select
                value={labDeptFilter}
                onChange={(e) => setLabDeptFilter(e.target.value)}
                className="h-8 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
              >
                <DepartmentOptions showAllOption allLabel="All Laboratories" suffix=" Labs" includeValue={labDeptFilter} />
              </select>
            </div>
          )}

          {(screen === 'substitutions' || screen === 'bookings') && (
            <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1">
              {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${statusFilter === st
                      ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                      : 'text-[#647376] dark:text-[#8ea5a3] hover:text-[#172326]'
                    }`}
                >
                  {st === 'ALL' ? 'All' : st === 'APPROVED' ? (screen === 'bookings' ? 'Confirmed' : 'Approved') : st}
                </button>
              ))}
            </div>
          )}

          {screen === 'availability' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1">
                {(['ALL', 'CLASSROOM', 'LABORATORY'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setFacilityTypeFilter(t)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${facilityTypeFilter === t
                        ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                        : 'text-[#647376] dark:text-[#8ea5a3] hover:text-[#172326]'
                      }`}
                  >
                    {t === 'ALL' ? 'All Types' : t === 'CLASSROOM' ? 'Classrooms' : 'Labs'}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-1.5 text-xs text-[#526164] dark:text-[#8ea5a3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={availableOnly}
                  onChange={(e) => setAvailableOnly(e.target.checked)}
                  className="rounded text-[#08747c]"
                />
                Available Only
              </label>
            </div>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <Panel className="grid min-h-60 place-items-center p-8 text-center">
          <div>
            <Inbox size={32} className="mx-auto text-[#8a9799]" />
            <h3 className="mt-3 text-sm font-semibold text-[#172326] dark:text-[#e2f0ef]">No records matched</h3>
            <p className="mt-1 text-xs text-[#647376] dark:text-[#8ea5a3] max-w-sm">
              Try adjusting your search keywords or filter options.
            </p>
          </div>
        </Panel>
      ) : (
        <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((record) => {
            if (screen === 'departments') {
              return (
                <DepartmentItemCard
                  key={record.id}
                  record={record}
                  onSelectDept={onSelectDept}
                />
              )
            }
            if (screen === 'substitutions') {
              return <SubstitutionItemCard key={record.id} record={record} user={user} />
            }
            if (screen === 'people') {
              return <FacultyWorkloadCard key={record.id} record={record} onInspect={onInspectFaculty} />
            }
            if (screen === 'availability') {
              return <FacilityAvailabilityCard key={record.id} record={record} />
            }
            if (screen === 'labs') {
              return <LaboratoryItemCard key={record.id} record={record} />
            }
            if (screen === 'bookings' || screen === 'approvals') {
              return (
                <LabBookingItemCard
                  key={record.id}
                  record={record}
                  user={user}
                  isApprovalQueue={screen === 'approvals'}
                />
              )
            }
            if (screen === 'recommendations') {
              return <RecommendationStaffCard key={record.id} record={record} onInspect={onInspectFaculty} />
            }
            if (screen === 'calendar') {
              return <CalendarEventItemCard key={record.id} record={record} />
            }
            if (screen === 'users') {
              return <UserDirectoryItemCard key={record.id} record={record} currentUser={user} />
            }
            if (screen === 'feedback') {
              return <FeedbackItemCard key={record.id} record={record} />
            }
            if (screen === 'ingestion') {
              return <IngestionStagedCard key={record.id} record={record} user={user} />
            }
            return <GenericCuratedCard key={record.id} record={record} />
          })}
        </div>
      )}
    </div>
  )
}

export function FacultyAvatar({
  name,
  photo,
  size = 'md',
  isSubstitute = false,
}: {
  name: string
  photo?: string | null
  size?: 'sm' | 'md' | 'lg'
  isSubstitute?: boolean
}) {
  const [imgError, setImgError] = useState(false)
  const initials = useMemo(() => {
    const clean = (name || '').replace(/^(Dr\.|Prof\.|Mr\.|Mrs\.|Ms\.)\s*/i, '').trim().split(/\s+/)
    if (clean.length >= 2) return `${clean[0][0]}${clean[1][0]}`.toUpperCase()
    return (clean[0] || 'FA').slice(0, 2).toUpperCase()
  }, [name])

  const sizeClasses = {
    sm: 'h-7 w-7 text-[10px]',
    md: 'h-9 w-9 text-xs',
    lg: 'h-11 w-11 text-sm',
  }[size]

  if (photo && !imgError) {
    return (
      <img
        src={photo}
        alt={name}
        onError={() => setImgError(true)}
        className={`${sizeClasses} shrink-0 rounded-full object-cover border ${isSubstitute
            ? 'border-[#08747c] dark:border-[#55d6dc]'
            : 'border-[#dce4e3] dark:border-[#124349]'
          }`}
      />
    )
  }

  return (
    <div
      className={`${sizeClasses} shrink-0 rounded-full flex items-center justify-center font-bold select-none ${isSubstitute
          ? 'bg-[#e2f1f0] dark:bg-[#063b41] text-[#076970] dark:text-[#55d6dc] border border-[#08747c]/30'
          : 'bg-[#edf2f1] dark:bg-[#052b30] text-[#003135] dark:text-[#cbd5e1] border border-[#dce4e3] dark:border-[#124349]'
        }`}
    >
      {initials}
    </div>
  )
}

export function SubstitutionItemCard({
  record,
  user,
}: {
  record: AcademicRecord
  user: BackendUser
}) {
  const meta = record.meta || {}
  const status = String(record.status || meta.status || 'PENDING').toUpperCase()
  const origName = String(meta.original_faculty_name || 'Original Faculty')
  const origDesig = String(meta.original_faculty_designation || 'Faculty')
  const origPhoto = meta.original_faculty_photo ? String(meta.original_faculty_photo) : null
  const subName = String(meta.substitute_faculty_name || 'Substitute Faculty')
  const subDesig = String(meta.substitute_faculty_designation || 'Faculty Member')
  const subPhoto = meta.substitute_faculty_photo ? String(meta.substitute_faculty_photo) : null
  const subjectCode = String(meta.subject_code || '')
  const reason = String(meta.reason || 'Faculty Leave Coverage')
  const leaveDate = String(meta.leave_date || '')
  const day = String(meta.day_of_week || meta.day || 'MONDAY')
  const period = String(meta.period_index || meta.period || 'P1')
  const assignedBy = meta.assigned_by_name ? String(meta.assigned_by_name) : null
  const semSec = [
    meta.semester_number ? `Sem ${meta.semester_number}` : null,
    meta.section_name ? `Sec ${meta.section_name}` : null,
    meta.sec_dept ? `(${meta.sec_dept})` : null,
  ].filter(Boolean).join(' ')
  const roomClean = String(meta.room_number || record.subtitle || 'Classroom')

  return (
    <Panel className="p-4 sm:p-5 flex flex-col justify-between hover:shadow-md transition-shadow border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
      <div>
        {/* Header: Subject & Status */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {subjectCode && (
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#e8efee] dark:bg-[#07363d] text-[#076970] dark:text-[#55d6dc]">
                  {subjectCode}
                </span>
              )}
              {semSec && (
                <span className="text-[11px] font-medium text-[#7a898c] dark:text-[#7ba09d]">
                  {semSec}
                </span>
              )}
            </div>
            <h3 className="mt-1.5 text-sm font-bold text-[#003135] dark:text-[#e0f2fe] leading-snug">
              {record.title}
            </h3>
          </div>
          <StatusBadge tone={getTone(status)}>{status}</StatusBadge>
        </div>

        {/* Schedule & Location Pills */}
        <div className="mt-2.5 flex items-center gap-2 flex-wrap text-[11px] text-[#526164] dark:text-[#94a3b8]">
          <span className="inline-flex items-center gap-1 font-medium bg-[#f5f8f7] dark:bg-[#031d21] px-2 py-0.5 rounded-md border border-[#e2eae9] dark:border-[#124349]">
            <CalendarDays size={12} className="text-[#08747c] dark:text-[#55d6dc]" />
            {day} · Period {period.replace(/^P/, '')}
          </span>
          <span className="inline-flex items-center gap-1 font-medium bg-[#f5f8f7] dark:bg-[#031d21] px-2 py-0.5 rounded-md border border-[#e2eae9] dark:border-[#124349]">
            <MapPin size={12} className="text-[#08747c] dark:text-[#55d6dc]" />
            {roomClean}
          </span>
        </div>

        {/* Visual Substitution Delegation Flow */}
        <div className="mt-3.5 rounded-lg border border-[#e2eae9] dark:border-[#124349] bg-[#f8faf9] dark:bg-[#031d21] p-3">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            {/* Original Faculty */}
            <div className="flex items-center gap-2 min-w-0">
              <FacultyAvatar name={origName} photo={origPhoto} size="md" />
              <div className="min-w-0">
                <span className="block text-[9px] uppercase font-bold tracking-wider text-[#8a9799] dark:text-[#7ba09d]">
                  Original
                </span>
                <span className="block truncate text-xs font-semibold text-[#003135] dark:text-[#e0f2fe]">
                  {origName}
                </span>
                <span className="block truncate text-[10px] text-[#647376] dark:text-[#8ea5a3]">
                  {origDesig}
                </span>
              </div>
            </div>

            {/* Transfer Arrow */}
            <div className="flex flex-col items-center justify-center px-1 text-[#08747c] dark:text-[#55d6dc]">
              <span className="text-[9px] font-bold uppercase tracking-tight text-[#8a9799] dark:text-[#7ba09d]">
                Replaced by
              </span>
              <ArrowRight size={14} className="mt-0.5" />
            </div>

            {/* Substitute Faculty */}
            <div className="flex items-center gap-2 min-w-0 justify-end text-right">
              <div className="min-w-0">
                <span className="block text-[9px] uppercase font-bold tracking-wider text-[#08747c] dark:text-[#55d6dc]">
                  Substitute
                </span>
                <span className="block truncate text-xs font-semibold text-[#003135] dark:text-[#e0f2fe]">
                  {subName}
                </span>
                <span className="block truncate text-[10px] text-[#647376] dark:text-[#8ea5a3]">
                  {subDesig}
                </span>
              </div>
              <FacultyAvatar name={subName} photo={subPhoto} size="md" isSubstitute />
            </div>
          </div>

          {/* Reason & Leave Date Info */}
          <div className="mt-2.5 pt-2 border-t border-[#e8efee] dark:border-[#0e3b40] flex items-center justify-between text-[11px] text-[#647376] dark:text-[#8ea5a3]">
            <span className="truncate pr-2">
              <strong className="text-[#526164] dark:text-[#cbd5e1]">Reason:</strong> {reason}
            </span>
            {leaveDate && (
              <span className="shrink-0 font-medium text-[10px] text-[#7a898c] dark:text-[#7ba09d]">
                Date: {leaveDate}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Decision / Status Footer */}
      <div className="mt-3.5 pt-3 border-t border-[#edf2f1] dark:border-[#124349]">
        {status === 'APPROVED' ? (
          <div className="flex items-center justify-between text-[11px] text-[#1b6d53] dark:text-[#45c39c] font-medium">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 size={14} />
              Coverage Approved & In Effect
            </span>
            {assignedBy && <span className="text-[10px] text-[#8a9799]">By {assignedBy}</span>}
          </div>
        ) : status === 'REJECTED' ? (
          <div className="flex items-center gap-1.5 text-[11px] text-[#913b2c] dark:text-[#f87171] font-medium">
            <XCircle size={14} />
            Substitution Request Rejected
          </div>
        ) : ['SUPER_ADMIN', 'DEPT_ADMIN'].includes(user.role) ? (
          <SubstitutionApprovalButtons record={record} />
        ) : (
          <span className="text-[11px] text-[#8a9799] italic">Pending administrative approval</span>
        )}
      </div>
    </Panel>
  )
}

export function FacultyWorkloadCard({
  record,
  onInspect,
}: {
  record: AcademicRecord
  onInspect?: (staffId: string, name: string) => void
}) {
  const meta = record.meta || {}
  const dept = String(meta.department_id || 'CSE')
  const email = meta.official_email ? String(meta.official_email) : null
  const photo = meta.photo_url ? String(meta.photo_url) : null
  const isNonTeaching = String(meta.category || '').toUpperCase() === 'NON_TEACHING'
  const weeklyHours = Number(meta.total_periods_per_week || 0)
  const isOverloaded = Boolean(meta.is_overloaded)
  const labResp = meta.lab_responsibility ? String(meta.lab_responsibility) : null

  return (
    <Panel className="p-4 sm:p-5 flex flex-col justify-between hover:shadow-md transition-shadow border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
      <div>
        <div className="flex items-start gap-3">
          <FacultyAvatar name={record.title} photo={photo} size="lg" isSubstitute={isNonTeaching} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1.5">
              <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                Staff ID #{record.id}
              </span>
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${isNonTeaching
                  ? 'bg-[#eaf5f0] dark:bg-[#072b22] text-[#1b6d53] dark:text-[#45c39c]'
                  : 'bg-[#e8efee] dark:bg-[#07363d] text-[#076970] dark:text-[#55d6dc]'
                }`}>
                {dept} · {isNonTeaching ? 'Tech Staff' : 'Faculty'}
              </span>
            </div>
            <h3 className="mt-1 truncate text-sm font-bold text-[#003135] dark:text-[#e0f2fe]">
              {record.title}
            </h3>
            <p className="truncate text-xs text-[#647376] dark:text-[#8ea5a3]">
              {record.subtitle}
            </p>
          </div>
        </div>

        {/* Metrics Grid */}
        {isNonTeaching ? (
          <div className="mt-4 rounded-lg border border-[#e2eae9] dark:border-[#124349] bg-[#f8faf9] dark:bg-[#031d21] p-3 text-left">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-[#8a9799] dark:text-[#7ba09d]">
              Assigned Lab Facility / Responsibility
            </span>
            <span className="mt-1 block text-xs font-semibold text-[#003135] dark:text-[#55d6dc]">
              {labResp || 'Departmental Computer & Hardware Labs'}
            </span>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-lg border border-[#e2eae9] dark:border-[#124349] bg-[#f8faf9] dark:bg-[#031d21] p-2">
              <span className="block text-[9px] font-bold uppercase tracking-wider text-[#8a9799] dark:text-[#7ba09d]">
                Weekly Load
              </span>
              <span className="mt-0.5 block text-sm font-bold text-[#003135] dark:text-[#e0f2fe]">
                {weeklyHours} <span className="text-[10px] font-normal text-[#647376]">hrs/wk</span>
              </span>
            </div>
            <div className="rounded-lg border border-[#e2eae9] dark:border-[#124349] bg-[#f8faf9] dark:bg-[#031d21] p-2">
              <span className="block text-[9px] font-bold uppercase tracking-wider text-[#8a9799] dark:text-[#7ba09d]">
                Status
              </span>
              <span
                className={`mt-0.5 inline-block text-[11px] font-bold ${isOverloaded
                    ? 'text-[#b45309] dark:text-[#fbbf24]'
                    : 'text-[#15803d] dark:text-[#4ade80]'
                  }`}
              >
                {isOverloaded ? 'OVERLOADED' : 'NORMAL LOAD'}
              </span>
            </div>
          </div>
        )}

        {email && (
          <div className="mt-3 flex items-center gap-1.5 text-xs text-[#647376] dark:text-[#8ea5a3] truncate">
            <span className="text-[#08747c] dark:text-[#55d6dc]">{'\u2709'}</span>
            <a href={`mailto:${email}`} className="truncate hover:underline">
              {email}
            </a>
          </div>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-[#edf2f1] dark:border-[#124349]">
        {!isNonTeaching ? (
          <button
            onClick={() => onInspect?.(record.id, record.title)}
            className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-[#08747c]/30 bg-[#f0faf9] dark:bg-[#052b30] py-2 text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#08747c] hover:text-white dark:hover:bg-[#08747c] dark:hover:text-white transition"
          >
            <CalendarDays size={14} />
            View Personal Schedule
          </button>
        ) : (
          <div className="flex items-center justify-center gap-1 text-[11px] text-[#1b6d53] dark:text-[#45c39c] font-medium py-1">
            <CheckCircle2 size={13} />
            <span>Verified Technical Operations Staff</span>
          </div>
        )}
      </div>
    </Panel>
  )
}

export function FacilityAvailabilityCard({ record }: { record: AcademicRecord }) {
  const meta = record.meta || {}
  const statusStr = String(record.status || '').toUpperCase()
  const isVacant = statusStr === 'AVAILABLE' || statusStr === 'VACANT' || statusStr === 'FREE'
  const facilityType = String(meta.facility_type || meta.type || 'CLASSROOM').toUpperCase()
  const dept = String(meta.department_id || 'CSE')
  const capacity = Number(meta.capacity || 70)
  const equipment = meta.equipment_details ? String(meta.equipment_details) : null
  const session = (meta.session as unknown) as Record<string, any> | undefined

  return (
    <Panel className="p-4 sm:p-5 flex flex-col justify-between hover:shadow-md transition-shadow border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
      <div>
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#e8efee] dark:bg-[#07363d] text-[#076970] dark:text-[#55d6dc]">
                {dept} · {facilityType}
              </span>
              <span className="text-[11px] text-[#7a898c] dark:text-[#7ba09d]">
                Capacity: {capacity} seats
              </span>
            </div>
            <h3 className="mt-1.5 text-sm font-bold text-[#003135] dark:text-[#e0f2fe] leading-snug">
              {record.title}
            </h3>
          </div>
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold ${isVacant
                ? 'bg-[#dcfce7] dark:bg-[#052e16] text-[#166534] dark:text-[#4ade80] border border-[#86efac]/40'
                : 'bg-[#fee2e2] dark:bg-[#450a0a] text-[#991b1b] dark:text-[#f87171] border border-[#fca5a5]/40'
              }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${isVacant ? 'bg-[#22c55e] animate-pulse' : 'bg-[#ef4444]'
                }`}
            />
            {isVacant ? 'VACANT NOW' : 'OCCUPIED'}
          </span>
        </div>

        {equipment && (
          <p className="mt-2 text-xs text-[#647376] dark:text-[#8ea5a3] line-clamp-1">
            {equipment}
          </p>
        )}

        <div className="mt-3.5 rounded-lg border border-[#e2eae9] dark:border-[#124349] bg-[#f8faf9] dark:bg-[#031d21] p-3">
          {isVacant ? (
            <div className="flex items-center gap-2 text-xs text-[#166534] dark:text-[#4ade80]">
              <CheckCircle2 size={16} className="shrink-0" />
              <span>Available for immediate study, revision, or class reallocation.</span>
            </div>
          ) : session ? (
            <div>
              <span className="block text-[9px] font-bold uppercase tracking-wider text-[#8a9799] dark:text-[#7ba09d]">
                Current Session ({session.start_time || '09:00'} - {session.end_time || '10:00'})
              </span>
              <span className="mt-0.5 block text-xs font-semibold text-[#003135] dark:text-[#e0f2fe]">
                {session.subject_code ? `${session.subject_code} - ` : ''}{session.subject_name || 'Class Session'}
              </span>
              <div className="mt-1 flex items-center justify-between text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                <span>{session.faculty_name}</span>
                <span className="font-medium text-[#08747c] dark:text-[#55d6dc]">
                  {session.cohort_label || session.section_id}
                </span>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-[#647376] dark:text-[#8ea5a3]">
              <Clock size={14} className="shrink-0 text-[#b45309]" />
              <span>Class currently running in this venue.</span>
            </div>
          )}
        </div>
      </div>
    </Panel>
  )
}

export function LaboratoryItemCard({ record }: { record: AcademicRecord }) {
  const meta = record.meta || {}
  const dept = String(meta.department_id || 'CSE')
  const capacity = Number(meta.capacity || 70)
  const room = String(meta.room_number || meta.room_id || record.subtitle || 'Campus Facility')
  const incharge = String(meta.incharge_name || meta.in_charge_name || 'Technical Officer')
  const inchargeEmail = meta.incharge_email ? String(meta.incharge_email) : null

  return (
    <Panel className="p-4 sm:p-5 flex flex-col justify-between hover:shadow-md transition-shadow border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
      <div>
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#e8efee] dark:bg-[#07363d] text-[#076970] dark:text-[#55d6dc]">
                {dept} Lab
              </span>
              <span className="text-[11px] text-[#7a898c] dark:text-[#7ba09d]">
                {capacity} Workstations
              </span>
            </div>
            <h3 className="mt-1.5 text-sm font-bold text-[#003135] dark:text-[#e0f2fe] leading-snug">
              {record.title}
            </h3>
          </div>
          <FlaskConical size={18} className="text-[#08747c] dark:text-[#55d6dc] shrink-0" />
        </div>

        <div className="mt-2.5 flex items-center gap-2 text-xs text-[#526164] dark:text-[#94a3b8]">
          <MapPin size={13} className="text-[#08747c] dark:text-[#55d6dc] shrink-0" />
          <span>{room}</span>
        </div>

        <div className="mt-3.5 rounded-lg border border-[#e2eae9] dark:border-[#124349] bg-[#f8faf9] dark:bg-[#031d21] p-3">
          <span className="block text-[9px] font-bold uppercase tracking-wider text-[#8a9799] dark:text-[#7ba09d]">
            Facility In-Charge
          </span>
          <span className="mt-0.5 block text-xs font-semibold text-[#003135] dark:text-[#e0f2fe]">
            {incharge}
          </span>
          {inchargeEmail && (
            <span className="block text-[11px] text-[#647376] dark:text-[#8ea5a3]">
              {inchargeEmail}
            </span>
          )}
        </div>
      </div>

      <div className="mt-3.5 pt-3 border-t border-[#edf2f1] dark:border-[#124349] flex items-center justify-between text-[11px] text-[#647376] dark:text-[#8ea5a3]">
        <span>Continuous Practical Sessions</span>
        <span className="font-medium text-[#08747c] dark:text-[#55d6dc]">Periods 5 – 7</span>
      </div>
    </Panel>
  )
}

export function LabBookingItemCard({
  record,
  user,
  isApprovalQueue,
}: {
  record: AcademicRecord
  user: BackendUser
  isApprovalQueue: boolean
}) {
  const meta = record.meta || {}
  const status = String(record.status || meta.status || 'PENDING').toUpperCase()
  const labName = String(meta.lab_name || 'Laboratory')
  const room = String(meta.room_number || meta.room_id || '')
  const date = String(meta.booking_date || '')
  const day = String(meta.day_of_week || meta.day || '')
  const period = String(meta.period_index || meta.period || '1')
  const bookedBy = String(meta.coordinator_name || meta.booked_by_name || 'Student / Staff')
  const description = meta.description ? String(meta.description) : null

  return (
    <Panel className="p-4 sm:p-5 flex flex-col justify-between hover:shadow-md transition-shadow border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
      <div>
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#e8efee] dark:bg-[#07363d] text-[#076970] dark:text-[#55d6dc]">
                {labName}
              </span>
              {room && (
                <span className="text-[11px] text-[#7a898c] dark:text-[#7ba09d]">
                  {room}
                </span>
              )}
            </div>
            <h3 className="mt-1.5 text-sm font-bold text-[#003135] dark:text-[#e0f2fe] leading-snug">
              {record.title}
            </h3>
          </div>
          <StatusBadge tone={getTone(status)}>{status}</StatusBadge>
        </div>

        {description && (
          <p className="mt-2 text-xs text-[#647376] dark:text-[#8ea5a3] line-clamp-2">
            {description}
          </p>
        )}

        <div className="mt-3.5 rounded-lg border border-[#e2eae9] dark:border-[#124349] bg-[#f8faf9] dark:bg-[#031d21] p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[#08747c] dark:text-[#55d6dc] font-semibold">
              <CalendarDays size={13} />
              {date} {day ? `(${day})` : ''}
            </span>
            <span className="font-mono text-[11px] font-bold text-[#526164] dark:text-[#cbd5e1]">
              Period {period}
            </span>
          </div>
          <div className="mt-2 pt-2 border-t border-[#e8efee] dark:border-[#0e3b40] flex items-center justify-between text-[11px] text-[#647376] dark:text-[#8ea5a3]">
            <span>Booked by: <strong className="text-[#003135] dark:text-[#e0f2fe]">{bookedBy}</strong></span>
            <span className="font-mono text-[10px]">{record.id}</span>
          </div>
        </div>
      </div>

      <div className="mt-3.5 pt-3 border-t border-[#edf2f1] dark:border-[#124349]">
        {status === 'CONFIRMED' || status === 'APPROVED' ? (
          <div className="flex items-center gap-1.5 text-[11px] text-[#1b6d53] dark:text-[#45c39c] font-medium">
            <CheckCircle2 size={14} />
            Reservation Confirmed by Facility Admin
          </div>
        ) : status === 'REJECTED' ? (
          <div className="flex items-center gap-1.5 text-[11px] text-[#913b2c] dark:text-[#f87171] font-medium">
            <XCircle size={14} />
            Reservation Request Rejected
          </div>
        ) : isApprovalQueue || ['SUPER_ADMIN', 'DEPT_ADMIN'].includes(user.role) ? (
          <LabBookingApprovalButtons record={record} />
        ) : (
          <span className="text-[11px] text-[#8a9799] italic">Pending administrative approval</span>
        )}
      </div>
    </Panel>
  )
}

export function RecommendationStaffCard({
  record,
  onInspect,
}: {
  record: AcademicRecord
  onInspect?: (staffId: string, name: string) => void
}) {
  const meta = record.meta || {}
  const dept = String(meta.department_id || 'CSE')
  const email = meta.official_email ? String(meta.official_email) : null
  const photo = meta.photo_url ? String(meta.photo_url) : null

  return (
    <Panel className="p-4 sm:p-5 flex flex-col justify-between hover:shadow-md transition-shadow border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
      <div>
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-3 min-w-0">
            <FacultyAvatar name={record.title} photo={photo} size="md" />
            <div className="min-w-0">
              <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                ID #{record.id} · {dept}
              </span>
              <h3 className="mt-0.5 truncate text-sm font-bold text-[#003135] dark:text-[#e0f2fe]">
                {record.title}
              </h3>
              <p className="truncate text-xs text-[#647376] dark:text-[#8ea5a3]">
                {record.subtitle}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#dcfce7] dark:bg-[#052e16] text-[#166534] dark:text-[#4ade80] border border-[#86efac]/40">
            <span className="h-1.5 w-1.5 rounded-full bg-[#22c55e]" />
            FREE NOW
          </span>
        </div>

        <div className="mt-3.5 rounded-lg border border-[#e2eae9] dark:border-[#124349] bg-[#f8faf9] dark:bg-[#031d21] p-3 text-xs text-[#526164] dark:text-[#94a3b8]">
          <div className="flex items-center gap-1.5 text-xs text-[#166534] dark:text-[#4ade80] font-medium">
            <CheckCircle2 size={14} className="shrink-0" />
            <span>Candidate faculty verified free with zero timetable collision.</span>
          </div>
          {email && (
            <div className="mt-2 text-[11px] text-[#647376] dark:text-[#8ea5a3] truncate">
              Email: <a href={`mailto:${email}`} className="hover:underline">{email}</a>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-[#edf2f1] dark:border-[#124349] flex items-center gap-2">
        <button
          onClick={() => onInspect?.(record.id, record.title)}
          className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border border-[#08747c]/30 bg-[#f0faf9] dark:bg-[#052b30] py-2 text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#08747c] hover:text-white dark:hover:bg-[#08747c] dark:hover:text-white transition"
        >
          <CalendarDays size={13} />
          View Schedule
        </button>
      </div>
    </Panel>
  )
}

export function CalendarEventItemCard({ record }: { record: AcademicRecord }) {
  const meta = record.meta || {}
  const eventType = String(meta.event_type || 'EVENT').toUpperCase()
  const startDate = String(meta.event_date || '')
  const endDate = meta.end_date ? String(meta.end_date) : null
  const affectsSchedule = Boolean(meta.affects_schedule)
  const coordinator = meta.coordinator ? String(meta.coordinator) : null
  const description = meta.description ? String(meta.description) : null

  return (
    <Panel className="p-4 sm:p-5 flex flex-col justify-between hover:shadow-md transition-shadow border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
      <div>
        <div className="flex items-start justify-between gap-2">
          <span
            className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${eventType === 'HOLIDAY'
                ? 'bg-[#fae8ff] dark:bg-[#3b0764] text-[#86198f] dark:text-[#f0abfc]'
                : eventType === 'EXAMINATION'
                  ? 'bg-[#fef3c7] dark:bg-[#451a03] text-[#b45309] dark:text-[#fcd34d]'
                  : 'bg-[#e0f2fe] dark:bg-[#082f49] text-[#0369a1] dark:text-[#38bdf8]'
              }`}
          >
            {eventType}
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#08747c] dark:text-[#55d6dc]">
            <CalendarDays size={12} />
            {startDate} {endDate && `– ${endDate}`}
          </span>
        </div>

        <h3 className="mt-2 text-sm font-bold text-[#003135] dark:text-[#e0f2fe] leading-snug">
          {record.title}
        </h3>

        {description && (
          <p className="mt-1.5 text-xs text-[#647376] dark:text-[#8ea5a3] leading-relaxed line-clamp-2">
            {description}
          </p>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-[#edf2f1] dark:border-[#124349] flex items-center justify-between text-[11px]">
        <span
          className={`font-semibold ${affectsSchedule
              ? 'text-[#b45309] dark:text-[#fbbf24]'
              : 'text-[#166534] dark:text-[#4ade80]'
            }`}
        >
          {affectsSchedule ? '\u26A0 Timetable Suspended' : '\u2713 Normal Operations'}
        </span>
        {coordinator && (
          <span className="text-[#8a9799] text-[10px]">
            {coordinator}
          </span>
        )}
      </div>
    </Panel>
  )
}

export function UserDirectoryItemCard({
  record,
  currentUser,
}: {
  record: AcademicRecord
  currentUser: BackendUser
}) {
  const meta = record.meta || {}
  const role = String(meta.role || 'STUDENT').toUpperCase()
  const dept = String(meta.department_id || 'CSE')
  const email = String(meta.email || '')
  const phone = meta.mobile_number ? String(meta.mobile_number) : null
  const pnr = String(meta.pnrno || record.id)

  return (
    <Panel className="p-4 sm:p-5 flex flex-col justify-between hover:shadow-md transition-shadow border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
      <div>
        <div className="flex items-start gap-3">
          <FacultyAvatar name={record.title} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1.5">
              <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                {pnr}
              </span>
              <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold bg-[#e8efee] dark:bg-[#07363d] text-[#076970] dark:text-[#55d6dc]">
                {dept}
              </span>
            </div>
            <h3 className="mt-0.5 truncate text-sm font-bold text-[#003135] dark:text-[#e0f2fe]">
              {record.title}
            </h3>
            <span className="inline-block mt-0.5 text-[10px] font-semibold text-[#08747c] dark:text-[#55d6dc]">
              {role.replaceAll('_', ' ')}
            </span>
          </div>
        </div>

        <div className="mt-3 space-y-1 text-xs text-[#647376] dark:text-[#8ea5a3]">
          {email && (
            <div className="flex items-center gap-1.5 truncate">
              <span>{'\u2709'}</span>
              <span className="truncate">{email}</span>
            </div>
          )}
          {phone && (
            <div className="flex items-center gap-1.5 truncate">
              <span>{'\u260E'}</span>
              <span className="truncate">{phone}</span>
            </div>
          )}
        </div>
      </div>

      {currentUser.role === 'SUPER_ADMIN' && (
        <UserStatusManagementButtons record={record} />
      )}
    </Panel>
  )
}

export function FeedbackItemCard({ record }: { record: AcademicRecord }) {
  const meta = record.meta || {}
  const rating = Number(meta.rating || 5)
  const category = String(meta.category || 'FEEDBACK').replaceAll('_', ' ')
  const author = String(meta.user_name || 'Anonymous User')
  const dept = String(meta.department_id || 'CSE')
  const comments = meta.comments ? String(meta.comments) : null

  return (
    <Panel className="p-4 sm:p-5 flex flex-col justify-between hover:shadow-md transition-shadow border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e8efee] dark:bg-[#07363d] text-[#076970] dark:text-[#55d6dc] uppercase">
            {dept} · {category}
          </span>
          <div className="flex items-center text-[#eab308]">
            {Array.from({ length: 5 }).map((_, i) => (
              <span key={i} className={i < rating ? 'text-[#eab308]' : 'text-[#d1d5db] dark:text-[#374151]'}>
                {'\u2605'}
              </span>
            ))}
          </div>
        </div>

        <h3 className="mt-2 text-sm font-bold text-[#003135] dark:text-[#e0f2fe] leading-snug">
          {record.title}
        </h3>

        {comments && (
          <p className="mt-2 text-xs text-[#526164] dark:text-[#94a3b8] leading-relaxed line-clamp-3">
            "{comments}"
          </p>
        )}
      </div>

      <div className="mt-3.5 pt-3 border-t border-[#edf2f1] dark:border-[#124349] flex items-center justify-between text-[11px] text-[#647376] dark:text-[#8ea5a3]">
        <span>By: <strong className="text-[#003135] dark:text-[#e0f2fe]">{author}</strong></span>
        <span className="font-semibold text-[#166534] dark:text-[#4ade80]">Recorded</span>
      </div>
    </Panel>
  )
}

export function DepartmentItemCard({
  record,
  onSelectDept,
}: {
  record: AcademicRecord
  onSelectDept?: (deptId: string) => void
}) {
  const meta = record.meta || {}
  const deptId = String(meta.department_id || record.id || 'CSE')
  const name = record.title || String(meta.name || 'Engineering Department')
  const hod = String(meta.hod_name || 'Department Head')
  const email = meta.contact_email ? String(meta.contact_email) : null
  const phone = meta.contact_phone ? String(meta.contact_phone) : null
  const desc = meta.description ? String(meta.description) : null
  const facultyCount = Number(meta.faculty_count || 0)
  const labCount = Number(meta.laboratories_count || 0)
  const studentCount = Number(meta.student_count || 0)
  const sectionCount = Number(meta.sections_count || 32)

  return (
    <Panel className="p-4 sm:p-5 flex flex-col justify-between hover:shadow-md transition-shadow border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#e8efee] dark:bg-[#07363d] text-[#076970] dark:text-[#55d6dc] uppercase tracking-wider">
              {deptId} · Autonomous
            </span>
            <h3 className="mt-1.5 text-base font-bold text-[#003135] dark:text-[#e0f2fe] leading-snug">
              {name}
            </h3>
          </div>
          <Building2 size={20} className="text-[#08747c] dark:text-[#55d6dc] shrink-0 mt-0.5" />
        </div>

        {desc && (
          <p className="mt-2 text-xs text-[#526164] dark:text-[#94a3b8] leading-relaxed line-clamp-2">
            {desc}
          </p>
        )}

        {/* HOD Info Box */}
        <div className="mt-3.5 rounded-lg border border-[#e2eae9] dark:border-[#124349] bg-[#f8faf9] dark:bg-[#031d21] p-3">
          <div className="flex items-center gap-2.5">
            <FacultyAvatar name={hod} size="md" />
            <div className="min-w-0 flex-1">
              <span className="block text-[9px] uppercase font-bold tracking-wider text-[#8a9799] dark:text-[#7ba09d]">
                Head of Department (HOD)
              </span>
              <span className="block truncate text-xs font-semibold text-[#003135] dark:text-[#e0f2fe]">
                {hod}
              </span>
              <div className="flex items-center gap-2 mt-0.5 text-[10px] text-[#647376] dark:text-[#8ea5a3] flex-wrap">
                {email && (
                  <a href={`mailto:${email}`} className="text-[#08747c] dark:text-[#55d6dc] hover:underline truncate">
                    {email}
                  </a>
                )}
                {phone && <span>· {phone}</span>}
              </div>
            </div>
          </div>
        </div>

        {/* Curricular Statistics Matrix */}
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="p-2 rounded-lg bg-[#f0f6f5] dark:bg-[#052d32] border border-[#dce9e8] dark:border-[#0e3b40]">
            <span className="block text-[10px] text-[#647376] dark:text-[#8ea5a3]">Teaching Faculty</span>
            <strong className="text-sm font-mono font-bold text-[#003135] dark:text-[#e0f2fe]">{facultyCount} Staff</strong>
          </div>
          <div className="p-2 rounded-lg bg-[#f0f6f5] dark:bg-[#052d32] border border-[#dce9e8] dark:border-[#0e3b40]">
            <span className="block text-[10px] text-[#647376] dark:text-[#8ea5a3]">Practical Labs</span>
            <strong className="text-sm font-mono font-bold text-[#08747c] dark:text-[#55d6dc]">{labCount} Facilities</strong>
          </div>
          <div className="p-2 rounded-lg bg-[#f0f6f5] dark:bg-[#052d32] border border-[#dce9e8] dark:border-[#0e3b40]">
            <span className="block text-[10px] text-[#647376] dark:text-[#8ea5a3]">Enrolled Students</span>
            <strong className="text-sm font-mono font-bold text-[#003135] dark:text-[#e0f2fe]">{studentCount.toLocaleString()}</strong>
          </div>
          <div className="p-2 rounded-lg bg-[#f0f6f5] dark:bg-[#052d32] border border-[#dce9e8] dark:border-[#0e3b40]">
            <span className="block text-[10px] text-[#647376] dark:text-[#8ea5a3]">Section Cohorts</span>
            <strong className="text-sm font-mono font-bold text-[#003135] dark:text-[#e0f2fe]">{sectionCount} (Sem 1-8)</strong>
          </div>
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-[#edf2f1] dark:border-[#124349] flex items-center justify-between">
        <span className="text-[11px] text-[#7a898c] dark:text-[#7ba09d]">Session 2026–27</span>
        <button
          type="button"
          onClick={() => {
            if (onSelectDept) {
              onSelectDept(deptId)
            } else {
              window.dispatchEvent(new CustomEvent('gmritdu:select-department', { detail: { departmentId: deptId } }))
            }
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#08747c] hover:bg-[#065b61] text-white shadow-xs transition-colors cursor-pointer"
        >
          <CalendarDays size={13} /> View Timetable
        </button>
      </div>
    </Panel>
  )
}

export function IngestionStagedCard({
  record,
  user,
}: {
  record: AcademicRecord
  user: BackendUser
}) {
  const meta = record.meta || {}
  const docId = String(meta.doc_id || record.id)
  const filename = record.title || String(meta.original_filename || 'timetable.xlsx')
  const status = String(record.status || meta.status || 'STAGED').toUpperCase()
  const deptId = String(meta.department_id || 'CSE')
  const academicYear = String(meta.academic_year || '2026-27')
  const semesterLabel = String(meta.semester_label || 'Semester Schedule')
  const totalSlots = Number(meta.total_slots_parsed || 0)
  const uploadedBy = String(meta.uploaded_by || 'Administrator')
  const createdAt = String(meta.created_at || '')

  const [isCommitting, setIsCommitting] = useState(false)
  const [committed, setCommitted] = useState(status === 'COMMITTED')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [showSlotsModal, setShowSlotsModal] = useState(false)
  const [slotsData, setSlotsData] = useState<any[] | null>(null)
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [editingSlots, setEditingSlots] = useState<any[] | null>(null)
  const [isSavingSlots, setIsSavingSlots] = useState(false)
  const [slotsError, setSlotsError] = useState<string | null>(null)
  const [slotsDirty, setSlotsDirty] = useState(false)

  // Only the roles that may ingest/publish timetables may edit staged slots.
  const canEditSlots = ['SUPER_ADMIN', 'DEPT_ADMIN', 'COORDINATOR'].includes(user.role)

  const slotStaffRes = useLiveResource<{ data?: Array<{ staff_id: string; full_name: string }> }>(
    showSlotsModal && canEditSlots ? '/api/v1/staff' : null,
  )
  const slotRoomsRes = useLiveResource<{
    data?: { facilities?: Array<{ room_id?: string; id?: string; room_number?: string }> }
  }>(showSlotsModal && canEditSlots ? '/api/v1/availability' : null)
  const slotStaff = Array.isArray(slotStaffRes.data?.data) ? slotStaffRes.data!.data : []
  const slotRooms = Array.isArray(slotRoomsRes.data?.data?.facilities) ? slotRoomsRes.data!.data!.facilities : []

  const handleCommit = async () => {
    if (
      !window.confirm(
        `Commit document "${filename}" (${totalSlots} slots) into the live institutional timetable for ${deptId}? This will update the active published schedule.`
      )
    ) {
      return
    }
    setIsCommitting(true)
    setErrorMessage(null)
    try {
      const res = await backendFetch(`/api/v1/timetables/ingest/commit/${encodeURIComponent(docId)}`, {
        method: 'POST',
        body: JSON.stringify({ activateImmediately: true }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to commit staged timetable.')
      }
      setCommitted(true)
      window.dispatchEvent(
        new CustomEvent('gmritdu:toast', {
          detail: { message: data.message || `Timetable "${filename}" committed to live schedule.`, type: 'success' },
        })
      )
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setErrorMessage(err.message || 'Error committing timetable')
    } finally {
      setIsCommitting(false)
    }
  }

  const handleInspectSlots = async () => {
    setShowSlotsModal(true)
    if (slotsData) return
    setLoadingSlots(true)
    try {
      const res = await backendFetch(`/api/v1/timetables/ingest/staged/${encodeURIComponent(docId)}`)
      const data = await res.json()
      if (data.success && data.data) {
        const parsed =
          typeof data.data.parsed_data_json === 'string'
            ? JSON.parse(data.data.parsed_data_json)
            : data.data.parsed_data_json
        const list = parsed?.allSlots || []
        setSlotsData(list)
        setEditingSlots(list.map((s: any) => ({ ...s })))
        setSlotsDirty(false)
        setSlotsError(null)
      }
    } catch (e) {
      console.error(e)
    } finally {
      setLoadingSlots(false)
    }
  }

  const updateSlotRow = (index: number, patch: Record<string, any>) => {
    setEditingSlots((prev) => (prev ? prev.map((s, i) => (i === index ? { ...s, ...patch } : s)) : prev))
    setSlotsDirty(true)
  }

  const handleSaveSlots = async () => {
    if (!editingSlots) return
    setIsSavingSlots(true)
    setSlotsError(null)
    try {
      const res = await backendFetch(`/api/v1/timetables/ingest/staged/${encodeURIComponent(docId)}/slots`, {
        method: 'PUT',
        body: JSON.stringify({ slots: editingSlots }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.success) throw new Error(data.message || 'Failed to save staged slots.')
      setSlotsData(editingSlots.map((s) => ({ ...s })))
      setSlotsDirty(false)
      window.dispatchEvent(
        new CustomEvent('gmritdu:toast', {
          detail: { message: data.message || 'Staged timetable updated successfully.', type: 'success' },
        })
      )
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setSlotsError(err?.message || 'Error saving staged slots')
    } finally {
      setIsSavingSlots(false)
    }
  }

  const canCommit = ['SUPER_ADMIN', 'DEPT_ADMIN', 'COORDINATOR'].includes(user.role)

  return (
    <Panel className="p-4 sm:p-5 flex flex-col justify-between hover:shadow-md transition-shadow border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#e8efee] dark:bg-[#07363d] text-[#076970] dark:text-[#55d6dc]">
                {docId}
              </span>
              <span className="text-[11px] font-medium text-[#7a898c] dark:text-[#7ba09d]">
                {deptId} · {academicYear}
              </span>
            </div>
            <h3 className="mt-1.5 text-sm font-bold text-[#003135] dark:text-[#e0f2fe] leading-snug flex items-center gap-1.5 truncate">
              <FileUp size={14} className="text-[#08747c] dark:text-[#55d6dc] shrink-0" />
              <span className="truncate">{filename}</span>
            </h3>
          </div>
          <StatusBadge tone={committed ? 'green' : 'amber'}>
            {committed ? 'PUBLISHED' : 'DRAFT'}
          </StatusBadge>
        </div>

        <div className="mt-3 flex items-center gap-2 flex-wrap text-[11px]">
          <span className="inline-flex items-center gap-1 font-semibold bg-[#e8f5f4] dark:bg-[#08363d] text-[#076970] dark:text-[#55d6dc] px-2 py-0.5 rounded-md border border-[#cbe4e2] dark:border-[#104b54]">
            {totalSlots} Extracted Slots
          </span>
          <span className="inline-flex items-center gap-1 font-medium bg-[#f5f8f7] dark:bg-[#031d21] text-[#526164] dark:text-[#94a3b8] px-2 py-0.5 rounded-md border border-[#e2eae9] dark:border-[#124349]">
            {semesterLabel}
          </span>
        </div>

        <div className="mt-3 rounded-lg border border-[#e2eae9] dark:border-[#124349] bg-[#f8faf9] dark:bg-[#031d21] p-3 text-[11px] text-[#647376] dark:text-[#8ea5a3] space-y-1">
          <div className="flex justify-between">
            <span>Uploaded by:</span>
            <strong className="text-[#003135] dark:text-[#e0f2fe]">{uploadedBy}</strong>
          </div>
          {createdAt && (
            <div className="flex justify-between">
              <span>Timestamp:</span>
              <span>{createdAt}</span>
            </div>
          )}
        </div>

        {errorMessage && (
          <div className="mt-2 text-[11px] text-[#b91c1c] dark:text-[#f87171] bg-[#fef2f2] dark:bg-[#450a0a] p-2 rounded-lg border border-[#fecaca] dark:border-[#7f1d1d]">
            {errorMessage}
          </div>
        )}
      </div>

      <div className="mt-3.5 pt-3 border-t border-[#edf2f1] dark:border-[#124349] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleInspectSlots}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:underline cursor-pointer"
        >
          <Eye size={13} /> Inspect Slots
        </button>

        {committed ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1b6d53] dark:text-[#45c39c]">
            <CheckCircle2 size={13} /> Active in Live Schedule
          </span>
        ) : canCommit ? (
          <button
            type="button"
            onClick={handleCommit}
            disabled={isCommitting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#08747c] hover:bg-[#065b61] text-white shadow-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            {isCommitting ? (
              <>
                <LoaderCircle size={13} className="animate-spin" /> Publishing...
              </>
            ) : (
              <>
                <HardDriveDownload size={13} /> Publish to Live Timetable
              </>
            )}
          </button>
        ) : (
          <span className="text-[11px] text-[#7a898c] dark:text-[#7ba09d] italic">
            Awaiting Coordinator or Admin Approval
          </span>
        )}
      </div>

      {showSlotsModal && (
        <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
          <div className={FORM_MODAL_SCRIM_CLASS} onClick={() => setShowSlotsModal(false)} />
          <div className={`${FORM_MODAL_PANEL_CLASS} max-w-2xl`}>
            <header className={FORM_MODAL_HEADER_CLASS}>
              <div>
                <h3 className="text-sm font-bold text-[#003135] dark:text-[#f4f9fb]">
                  Extracted Schedule Slots ({filename})
                </h3>
                <p className="text-xs text-[#647376] dark:text-[#a6bcc9]">
                  {docId} · {deptId} · {totalSlots} Total Slots Ready
                </p>
              </div>
              <button
                type="button"
                aria-label="Close extracted schedule slots"
                onClick={() => setShowSlotsModal(false)}
                className={FORM_MODAL_CLOSE_CLASS}
              >
                <X size={16} />
              </button>
            </header>
            <div className="p-5 overflow-y-auto flex-1 text-xs">
              {loadingSlots ? (
                <div className="flex items-center justify-center py-8 gap-2 text-[#08747c] dark:text-[#55d6dc]">
                  <LoaderCircle size={18} className="animate-spin" /> Loading schedule slot matrix...
                </div>
              ) : editingSlots && editingSlots.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                    {canEditSlots
                      ? 'Review and correct any extracted slot before publishing. All slots are saved together.'
                      : 'Read-only preview of the extracted schedule slots.'}
                  </p>
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#dce4e3] dark:border-[#0a4a50] text-[#7a898c]">
                        <th className="py-1.5 px-2">Day</th>
                        <th className="py-1.5 px-2">Period</th>
                        <th className="py-1.5 px-2">Subject</th>
                        <th className="py-1.5 px-2">Faculty</th>
                        <th className="py-1.5 px-2">Room</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e8efee] dark:divide-[#0e3b40]">
                      {editingSlots.map((s: any, idx: number) => (
                        <tr key={idx} className="hover:bg-[#f8faf9] dark:hover:bg-[#062c31]">
                          <td className="py-1 px-2 font-medium">
                            {canEditSlots ? (
                              <select
                                aria-label={`Day for slot ${idx + 1}`}
                                value={String(s.day_of_week || 'MONDAY')}
                                onChange={(e) => updateSlotRow(idx, { day_of_week: e.target.value })}
                                className="rounded border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] px-1 py-0.5 text-[11px] cursor-pointer"
                              >
                                {['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'].map((d) => (
                                  <option key={d} value={d}>{d.slice(0, 3)}</option>
                                ))}
                              </select>
                            ) : (
                              s.day_of_week
                            )}
                          </td>
                          <td className="py-1 px-2 font-mono">
                            {canEditSlots ? (
                              <select
                                aria-label={`Period for slot ${idx + 1}`}
                                value={String(s.period_index || 1)}
                                onChange={(e) => {
                                  const p = Number(e.target.value)
                                  const bell = bellSchedule.find((b) => b.period === p && b.type === 'period')
                                  updateSlotRow(idx, { period_index: p, start_time: bell?.startsAt, end_time: bell?.endsAt })
                                }}
                                className="rounded border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] px-1 py-0.5 text-[11px] cursor-pointer"
                              >
                                {[1, 2, 3, 4, 5, 6, 7].map((p) => (
                                  <option key={p} value={p}>P{p}</option>
                                ))}
                              </select>
                            ) : (
                              `P${s.period_index}`
                            )}
                          </td>
                          <td className="py-1 px-2 font-bold text-[#08747c] dark:text-[#55d6dc]">
                            {s.subject_code || s.subject_id}
                          </td>
                          <td className="py-1 px-2">
                            {canEditSlots ? (
                              <select
                                aria-label={`Faculty for slot ${idx + 1}`}
                                value={String(s.faculty_id || '')}
                                onChange={(e) => {
                                  const id = e.target.value
                                  const member = slotStaff.find((x) => x.staff_id === id)
                                  updateSlotRow(idx, { faculty_id: id, faculty_name: member?.full_name || id })
                                }}
                                className="max-w-[9rem] rounded border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] px-1 py-0.5 text-[11px] cursor-pointer"
                              >
                                <option value="">-- Unassigned --</option>
                                {!!s.faculty_id && !slotStaff.some((x) => x.staff_id === s.faculty_id) && (
                                  <option value={s.faculty_id}>{s.faculty_name || s.faculty_id}</option>
                                )}
                                {slotStaff.map((member) => (
                                  <option key={member.staff_id} value={member.staff_id}>{member.full_name}</option>
                                ))}
                              </select>
                            ) : (
                              s.faculty_name || s.faculty_id
                            )}
                          </td>
                          <td className="py-1 px-2">
                            {canEditSlots ? (
                              <select
                                aria-label={`Room for slot ${idx + 1}`}
                                value={String(s.room_id || '')}
                                onChange={(e) => updateSlotRow(idx, { room_id: e.target.value })}
                                className="max-w-[8rem] rounded border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] px-1 py-0.5 text-[11px] cursor-pointer"
                              >
                                <option value="">-- Unassigned --</option>
                                {!!s.room_id && !slotRooms.some((r) => String(r.room_id || r.id || '') === s.room_id) && (
                                  <option value={s.room_id}>{s.room_id}</option>
                                )}
                                {slotRooms.map((room) => {
                                  const rid = String(room.room_id || room.id || '')
                                  if (!rid) return null
                                  return <option key={rid} value={rid}>{room.room_number || rid}</option>
                                })}
                              </select>
                            ) : (
                              s.room_id
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-center py-6 text-[#7a898c]">No individual slot details available.</p>
              )}
              {slotsError && (
                <p className="mt-3 text-[11px] text-[#b91c1c] dark:text-[#f87171] bg-[#fef2f2] dark:bg-[#450a0a] p-2 rounded-lg border border-[#fecaca] dark:border-[#7f1d1d]">
                  {slotsError}
                </p>
              )}
            </div>
            <div className="px-5 py-3 border-t border-[#dce4e3] dark:border-[#0a4a50] flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#7a898c]">
                {canEditSlots && slotsDirty ? 'Unsaved changes' : `${editingSlots?.length ?? totalSlots} slots`}
              </span>
              <div className="flex items-center gap-2">
                {canEditSlots && (
                  <button
                    type="button"
                    disabled={isSavingSlots || !slotsDirty}
                    onClick={handleSaveSlots}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#08747c] text-white disabled:opacity-50 cursor-pointer"
                  >
                    {isSavingSlots ? (
                      <>
                        <LoaderCircle size={13} className="animate-spin" /> Saving...
                      </>
                    ) : (
                      <>
                        <Save size={13} /> Save Changes
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowSlotsModal(false)}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#edf2f1] dark:bg-[#07363d] text-[#003135] dark:text-[#e0f2fe] cursor-pointer"
                >
                  Close Preview
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </Panel>
  )
}

export function GenericCuratedCard({ record }: { record: AcademicRecord }) {
  const meta = record.meta || {}
  const status = record.status || meta.status ? String(record.status || meta.status).toUpperCase() : null
  const excludedKeys = new Set([
    'id',
    'slot_id',
    'booking_id',
    'event_id',
    'user_id',
    'facility_id',
    'staff_id',
    'photo_url',
    'created_at',
    'original_faculty_photo',
    'substitute_faculty_photo',
    'avatar_url',
    'day_of_week',
    'period_index',
    'shared_section_ids',
    'shared_faculty_names',
    'tags',
    'session',
    'counts',
    'original_faculty_id',
    'substitute_faculty_id',
    'assigned_by_user_id',
    'booked_by_user_id',
    'token',
    'password_hash',
    'password',
    'pnrno',
  ])

  const displayPills = Object.entries(meta).filter(
    ([k, v]) =>
      !excludedKeys.has(k) &&
      !k.endsWith('_photo') &&
      !k.endsWith('_url') &&
      !k.endsWith('_id') &&
      k !== 'status' &&
      k !== 'live_status' &&
      k !== 'approval_status' &&
      k !== 'user_status' &&
      String(v) !== record.title &&
      v !== null &&
      v !== undefined &&
      v !== '',
  ).slice(0, 6)

  return (
    <Panel className="p-4 sm:p-5 flex flex-col justify-between hover:shadow-md transition-shadow border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#003135] dark:text-[#e0f2fe] leading-snug">
              {record.title}
            </h3>
            {record.subtitle && (
              <p className="mt-1 text-xs text-[#647376] dark:text-[#8ea5a3]">{record.subtitle}</p>
            )}
          </div>
          {status && <StatusBadge tone={getTone(status)}>{status}</StatusBadge>}
        </div>

        {displayPills.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5 pt-3 border-t border-[#edf2f1] dark:border-[#124349]">
            {displayPills.map(([k, v]) => (
              <span
                key={k}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-[#f5f8f7] dark:bg-[#031d21] border border-[#e2eae9] dark:border-[#124349] text-[#526164] dark:text-[#a0c2bf]"
              >
                <strong className="text-[#08747c] dark:text-[#55d6dc] uppercase">{k.replaceAll('_', ' ')}:</strong>
                <span className="truncate max-w-[150px]">{String(v)}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </Panel>
  )
}

export function SubstitutionApprovalButtons({ record }: { record: AcademicRecord }) {
  const [state, setState] = useState<'idle' | 'working' | 'done'>('idle')

  async function updateStatus(status: 'APPROVED' | 'REJECTED') {
    setState('working')
    try {
      await mutateAcademicEndpoint(
        `/api/v1/substitutions/${encodeURIComponent(record.id)}/status`,
        'PATCH',
        { status }
      )
      window.dispatchEvent(new Event('gmritdu:data-change'))
      setState('done')
    } catch {
      setState('idle')
    }
  }

  return (
    <div className="flex items-center gap-2">
      <button
        disabled={state === 'working'}
        onClick={() => updateStatus('APPROVED')}
        className="rounded-lg bg-[#eaf5f0] dark:bg-[#072b22] px-3 py-1.5 text-xs font-semibold text-[#1b6d53] dark:text-[#45c39c] hover:bg-[#d9ece4] transition disabled:opacity-50"
      >
        Approve Leave
      </button>
      <button
        disabled={state === 'working'}
        onClick={() => updateStatus('REJECTED')}
        className="rounded-lg bg-[#faefec] dark:bg-[#2b100d] px-3 py-1.5 text-xs font-semibold text-[#913b2c] dark:text-[#f08575] hover:bg-[#f5e0da] transition disabled:opacity-50"
      >
        Reject
      </button>
    </div>
  )
}

export function LabBookingApprovalButtons({ record }: { record: AcademicRecord }) {
  const [state, setState] = useState<'idle' | 'working' | 'done'>('idle')

  async function handleDecision(action: 'APPROVE' | 'REJECT') {
    setState('working')
    try {
      await mutateAcademicEndpoint(
        `/api/v1/laboratories/bookings/${encodeURIComponent(record.id)}/approval`,
        'PUT',
        { action }
      )
      window.dispatchEvent(new Event('gmritdu:data-change'))
      setState('done')
    } catch {
      setState('idle')
    }
  }

  return (
    <div className="flex items-center gap-2">
      <button
        disabled={state === 'working'}
        onClick={() => handleDecision('APPROVE')}
        className="rounded-lg bg-[#eaf5f0] dark:bg-[#072b22] px-3 py-1.5 text-xs font-semibold text-[#1b6d53] dark:text-[#45c39c] hover:bg-[#d9ece4] transition disabled:opacity-50"
      >
        Confirm Booking
      </button>
      <button
        disabled={state === 'working'}
        onClick={() => handleDecision('REJECT')}
        className="rounded-lg bg-[#faefec] dark:bg-[#2b100d] px-3 py-1.5 text-xs font-semibold text-[#913b2c] dark:text-[#f08575] hover:bg-[#f5e0da] transition disabled:opacity-50"
      >
        Reject Request
      </button>
    </div>
  )
}

export function UserStatusManagementButtons({ record }: { record: AcademicRecord }) {
  const [state, setState] = useState<'idle' | 'working'>('idle')
  const currentStatus = String(record.status || record.meta?.status || 'ACTIVE').toUpperCase()

  async function setStatus(next: 'ACTIVE' | 'SUSPENDED') {
    setState('working')
    try {
      await mutateAcademicEndpoint(
        `/api/v1/admin/users/${encodeURIComponent(record.id)}/status`,
        'PATCH',
        { status: next }
      )
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } finally {
      setState('idle')
    }
  }

  return (
    <div className="mt-4 flex items-center justify-between border-t border-[#edf2f1] dark:border-[#124349] pt-3">
      <span className="text-[10px] text-[#7a898c] dark:text-[#6e8886]">Account Governance:</span>
      {currentStatus === 'ACTIVE' ? (
        <button
          disabled={state === 'working'}
          onClick={() => setStatus('SUSPENDED')}
          className="text-xs font-semibold text-[#913b2c] dark:text-[#f08575] hover:underline disabled:opacity-50"
        >
          Suspend Access
        </button>
      ) : (
        <button
          disabled={state === 'working'}
          onClick={() => setStatus('ACTIVE')}
          className="text-xs font-semibold text-[#1b6d53] dark:text-[#45c39c] hover:underline disabled:opacity-50"
        >
          Reactivate Account
        </button>
      )}
    </div>
  )
}

/* =========================================================================
   FACULTY PERSONAL SCHEDULE MODAL
   ========================================================================= */

export function FacultyScheduleModal({
  staffId,
  facultyName,
  onClose,
}: {
  staffId: string
  facultyName: string
  onClose: () => void
}) {
  const resource = useLiveResource<{
    success: boolean
    data: {
      faculty: { staff_id: string; full_name: string; designation: string; department_id: string }
      slots: Array<{
        slot_id: string
        day_of_week: string
        period_index: number
        start_time: string
        end_time: string
        subject_name: string
        subject_code: string
        room_id: string
        section_id: string
        is_continuous: boolean
      }>
    }
  }>(`/api/v1/staff/faculty/${encodeURIComponent(staffId)}/timetable`)

  const data = resource.data?.data
  const slots = data?.slots || []

  const slotMap: Record<string, Record<number, any>> = {}
  ACADEMIC_DAYS.forEach((d) => {
    slotMap[d] = {}
  })

  slots.forEach((s) => {
    const d = s.day_of_week?.toUpperCase()
    if (slotMap[d]) {
      slotMap[d][s.period_index] = s
    }
  })

  return (
    <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
      <div className={FORM_MODAL_SCRIM_CLASS} onClick={onClose} />

      <section className={`${FORM_MODAL_PANEL_CLASS} max-w-4xl`}>
        <header className={FORM_MODAL_HEADER_CLASS}>
          <div>
            <span className="font-mono text-[10px] font-semibold text-[#08747c] dark:text-[#38e0d2] uppercase">
              Staff ID: {staffId} · Weekly Teaching Roster
            </span>
            <h2 className="text-lg font-bold text-[#003135] dark:text-[#f4f9fb]">{facultyName}</h2>
          </div>
          <button onClick={onClose} aria-label="Close schedule" className={FORM_MODAL_CLOSE_CLASS}>
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {resource.loading ? (
            <div className="py-12 text-center">
              <span className="mx-auto block h-8 w-8 animate-spin rounded-full border-2 border-[#b9cac7] border-t-[#08747c]" />
              <p className="mt-3 text-xs text-[#647376]">Loading faculty timetable slots…</p>
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[680px] table-fixed border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#dce4e3] dark:border-[#124349] bg-[#f7f9f9] dark:bg-[#031d21]">
                    <th className="w-16 p-2 text-center font-semibold text-[#003135] dark:text-[#55d6dc]">Day</th>
                    {[1, 2, 3, 4, 5, 6, 7].map((p) => {
                      const bell = bellSchedule.find((b) => b.period === p)
                      return (
                        <th key={p} className="p-2 text-center font-semibold text-[#526164] dark:text-[#8ea5a3]">
                          P{p}
                          <span className="block text-[8px] font-normal text-[#8fa09d]">
                            {bell ? `${bell.startsAt}–${bell.endsAt}` : ''}
                          </span>
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {ACADEMIC_DAYS.map((day) => (
                    <tr key={day} className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34]">
                      <td className="p-2 font-semibold text-center text-[#003135] dark:text-[#55d6dc]">{day.slice(0, 3)}</td>
                      {[1, 2, 3, 4, 5, 6, 7].map((p) => {
                        const slot = slotMap[day]?.[p]
                        return (
                          <td key={p} className="p-1 text-center align-top border-l border-[#e8efee] dark:border-[#124349]">
                            {slot ? (
                              <div className="rounded bg-[#ebf7f6] dark:bg-[#073238] p-1.5 text-left border border-[#08747c]/20">
                                <span className="block font-mono text-[9px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                                  {slot.subject_code}
                                </span>
                                <span className="mt-0.5 block truncate text-[10px] font-medium" title={slot.subject_name}>
                                  {slot.subject_name}
                                </span>
                                <span className="mt-0.5 block font-mono text-[9px] text-[#7a898c] dark:text-[#7ba09d] truncate">
                                  {slot.room_id}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[#b9cac7] dark:text-[#426466] text-xs">—</span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

export function FacilityScheduleModal({
  facilityId,
  facilityName,
  onClose,
  onBookSlot,
}: {
  facilityId: string
  facilityName: string
  onClose: () => void
  onBookSlot?: (facilityId: string, day: string, period: number, labId?: string | null) => void
}) {
  const resource = useLiveResource<{
    success: boolean
    data: {
      facility: {
        room_id: string
        lab_id: string | null
        name: string
        room_number: string
        facility_type: string
        capacity: number
        equipment_details: string | null
        incharge?: { name: string; designation: string; email: string } | null
      }
      grid: Record<
        string,
        Record<
          number,
          {
            period_index: number
            status: 'AVAILABLE' | 'OCCUPIED' | 'EVENT' | 'RESERVED'
            slot?: {
              subject_code: string
              subject_name: string
              course_type: string
              sec_dept: string
              semester_number: number
              section_name: string
              faculty_name: string
              is_substituted?: boolean
              substitute_faculty_name?: string
            } | null
            booking?: {
              title: string
              club_name?: string
              coordinator_name?: string
            } | null
          }
        >
      >
    }
  }>(`/api/v1/availability/facility/${encodeURIComponent(facilityId)}/weekly`)

  const data = resource.data?.data
  const facility = data?.facility
  const grid = data?.grid || {}

  return (
    <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
      <div className={FORM_MODAL_SCRIM_CLASS} onClick={onClose} />

      <section className={`${FORM_MODAL_PANEL_CLASS} max-w-6xl`}>
        <header className={`${FORM_MODAL_HEADER_CLASS} gap-2`}>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#e8efee] dark:bg-[#111c24] text-[#076970] dark:text-[#38e0d2] uppercase">
                {facility?.facility_type || 'FACILITY'} · {facility?.room_number || facilityId}
              </span>
              <span className="text-xs text-[#647376] dark:text-[#a6bcc9]">
                Capacity: {facility?.capacity || 70} seats
              </span>
              {facility?.incharge?.name && (
                <span className="text-xs text-[#08747c] dark:text-[#38e0d2]">
                  Custodian: {facility.incharge.name}{facility.incharge.designation ? ` (${facility.incharge.designation})` : ''}
                </span>
              )}
            </div>
            <h2 className="mt-1 text-base sm:text-lg font-bold text-[#003135] dark:text-[#f4f9fb] truncate">
              {facility?.name || facilityName} — Master Weekly Schedule
            </h2>
            {facility?.equipment_details && (
              <p className="mt-0.5 text-xs text-[#647376] dark:text-[#a6bcc9] truncate max-w-3xl">
                Equipment & Setup: {facility.equipment_details}
              </p>
            )}
          </div>
          <button onClick={onClose} aria-label="Close schedule" className={FORM_MODAL_CLOSE_CLASS}>
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-4">
          {resource.loading ? (
            <div className="py-12 text-center">
              <span className="mx-auto block h-8 w-8 animate-spin rounded-full border-2 border-[#b9cac7] border-t-[#08747c]" />
              <p className="mt-3 text-xs text-[#647376]">Loading facility weekly occupancy schedule…</p>
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[680px] table-fixed border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#dce4e3] dark:border-[#124349] bg-[#f7f9f9] dark:bg-[#031d21]">
                    <th className="w-16 p-2 text-center font-semibold text-[#003135] dark:text-[#55d6dc]">Day</th>
                    {[1, 2, 3, 4, 5, 6, 7].map((p) => {
                      const bell = bellSchedule.find((b) => b.period === p)
                      return (
                        <th key={p} className="p-2 text-center font-semibold text-[#526164] dark:text-[#8ea5a3]">
                          P{p}
                          <span className="block text-[8px] font-normal text-[#8fa09d]">
                            {bell ? `${bell.startsAt}–${bell.endsAt}` : ''}
                          </span>
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'].map((day) => (
                    <tr key={day} className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34]">
                      <td className="p-2 font-semibold text-center text-[#003135] dark:text-[#55d6dc]">
                        {day.slice(0, 3)}
                      </td>
                      {[1, 2, 3, 4, 5, 6, 7].map((p) => {
                        const cell = grid[day]?.[p]
                        const isVacant = !cell || cell.status === 'AVAILABLE'
                        const isOccupied = cell?.status === 'OCCUPIED'
                        const isEvent = cell?.status === 'EVENT' || cell?.status === 'RESERVED'

                        return (
                          <td key={p} className="p-1 text-center align-top border-l border-[#e8efee] dark:border-[#124349]">
                            {isOccupied && cell?.slot ? (
                              <div className="rounded bg-[#fef2f2] dark:bg-[#331114] p-1 text-left border border-red-200 dark:border-red-900/50">
                                <div className="flex items-center justify-between">
                                  <span className="font-mono text-[8px] font-bold text-red-700 dark:text-red-400">
                                    {cell.slot.subject_code}
                                  </span>
                                  <span className="text-[8px] text-red-600 dark:text-red-300 font-semibold truncate max-w-[45px]">
                                    {cell.slot.section_name}
                                  </span>
                                </div>
                                <span className="mt-0.5 block truncate text-[9px] font-medium text-slate-800 dark:text-slate-200" title={cell.slot.subject_name}>
                                  {cell.slot.subject_name}
                                </span>
                                <span className="mt-0.5 block truncate text-[8px] text-[#7a898c] dark:text-[#7ba09d]" title={cell.slot.faculty_name}>
                                  {cell.slot.is_substituted && cell.slot.substitute_faculty_name
                                    ? `Sub: ${cell.slot.substitute_faculty_name}`
                                    : cell.slot.faculty_name}
                                </span>
                              </div>
                            ) : isEvent && cell?.booking ? (
                              <div className="rounded bg-amber-50 dark:bg-[#38260a] p-1 text-left border border-amber-200 dark:border-amber-900/50">
                                <span className="block font-mono text-[8px] font-bold text-amber-700 dark:text-amber-400 truncate">
                                  RESERVED
                                </span>
                                <span className="mt-0.5 block truncate text-[9px] font-medium text-amber-900 dark:text-amber-200" title={cell.booking.title}>
                                  {cell.booking.title}
                                </span>
                                <span className="mt-0.5 block text-[8px] text-amber-700 dark:text-amber-300 truncate" title={cell.booking.club_name || cell.booking.coordinator_name}>
                                  {cell.booking.club_name || cell.booking.coordinator_name || 'Event'}
                                </span>
                              </div>
                            ) : onBookSlot ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onBookSlot(facility?.room_id || facilityId, day, p, facility?.lab_id || null)
                                }
                                title={`Book ${facility?.name || facilityName} on ${day} Period ${p}`}
                                className="group w-full rounded bg-[#f0fdf4] dark:bg-[#062c1e] p-1.5 text-center border border-emerald-200 dark:border-emerald-900/40 hover:border-[#024950] hover:bg-[#e1faeb] dark:hover:bg-[#093d2a] transition-colors cursor-pointer"
                              >
                                <span className="block text-[9px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  Vacant
                                </span>
                                <span className="mt-0.5 inline-flex items-center gap-0.5 rounded bg-[#024950] px-1.5 py-0.5 text-[8px] font-semibold text-white opacity-85 group-hover:opacity-100">
                                  Book P{p}
                                </span>
                              </button>
                            ) : (
                              <div className="rounded bg-[#f0fdf4] dark:bg-[#062c1e] p-1.5 text-center border border-emerald-200 dark:border-emerald-900/40">
                                <span className="block text-[9px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  Vacant
                                </span>
                              </div>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
