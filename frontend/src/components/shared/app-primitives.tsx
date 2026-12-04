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

export type Icon = ComponentType<{ size?: number; strokeWidth?: number; className?: string }>
export type NavItem = { id: AcademicScreen; label: string; mobileLabel?: string; icon: Icon }

export type SchoolSummary = {
  school_id: string
  name: string
  dean_name?: string
  dean_email?: string
  department_count?: number
  faculty_count?: number
  laboratories_count?: number
}

export type DepartmentSummary = {
  department_id: string
  school_id?: string | null
  name: string
  description?: string
  hod_name?: string
  dean_name?: string
  contact_email?: string
  contact_phone?: string
  faculty_count?: number
  laboratories_count?: number
}

export type InstitutionalDirectoryValue = {
  departments: DepartmentSummary[]
  schools: SchoolSummary[]
  deptIds: string[]
  loading: boolean
  reload: () => void
}

export const InstitutionalDirectoryContext = createContext<InstitutionalDirectoryValue | null>(null)

export function useInstitutionalDirectoryState(user?: BackendUser | null): InstitutionalDirectoryValue {
  const role = user?.role || 'STUDENT'
  const isGlobal = role === 'SUPER_ADMIN'
  const deptEndpoint = isGlobal
    ? '/api/v1/departments'
    : role === 'DEAN'
      ? (user?.schoolId ? `/api/v1/departments?school=${encodeURIComponent(user.schoolId)}` : '/api/v1/departments')
      : `/api/v1/departments?department=${encodeURIComponent(user?.departmentId || 'CSE')}`
  const deptsRes = useLiveResource<{ status?: string; success?: boolean; data: DepartmentSummary[] }>(deptEndpoint)
  const schoolsRes = useLiveResource<{ status?: string; success?: boolean; data: SchoolSummary[] }>('/api/v1/departments/schools')
  const departments = deptsRes.data?.data || []
  const schools = schoolsRes.data?.data || []
  const deptIds = useMemo(
    () => Array.from(new Set(departments.map((d) => String(d.department_id || '').toUpperCase()).filter(Boolean))),
    [departments]
  )
  return {
    departments,
    schools,
    deptIds,
    loading: deptsRes.loading || schoolsRes.loading,
    reload: () => {
      deptsRes.retry()
      schoolsRes.retry()
    },
  }
}

export function InstitutionalDirectoryProvider({ user, children }: { user?: BackendUser | null; children: ReactNode }) {
  const value = useInstitutionalDirectoryState(user)
  return (
    <InstitutionalDirectoryContext.Provider value={value}>
      {children}
    </InstitutionalDirectoryContext.Provider>
  )
}

export function useInstitutionalDirectory() {
  const ctx = useContext(InstitutionalDirectoryContext)
  if (!ctx) {
    throw new Error('useInstitutionalDirectory must be used inside InstitutionalDirectoryProvider')
  }
  return ctx
}

export function useRoleScopeDepts(user?: BackendUser | null) {
  const { schools, departments } = useInstitutionalDirectory()
  return useMemo(() => {
    const role = user?.role || 'STUDENT'
    const isGlobal = role === 'SUPER_ADMIN'
    const deanSchool =
      role === 'DEAN'
        ? schools.find(
            (sc) =>
              (user?.schoolId && sc.school_id === user.schoolId) ||
              (user?.email && sc.dean_email?.toLowerCase() === user.email.toLowerCase())
          ) || null
        : null

    let allowedDepts: Set<string> | null = null
    if (!isGlobal) {
      if (role === 'DEAN') {
        const targetSchoolId = user?.schoolId || deanSchool?.school_id
        if (targetSchoolId) {
          allowedDepts = new Set(
            departments
              .filter((d) => String(d.school_id || '').toUpperCase() === String(targetSchoolId).toUpperCase())
              .map((d) => String(d.department_id || '').toUpperCase())
              .filter(Boolean)
          )
        }
      } else if (user?.departmentId) {
        allowedDepts = new Set([String(user.departmentId).trim().toUpperCase()])
      }
    }

    const defaultDept =
      role === 'DEAN'
        ? (allowedDepts && allowedDepts.size > 0 ? Array.from(allowedDepts)[0] : user?.departmentId || 'CSE')
        : String(user?.departmentId || 'CSE').toUpperCase()

    const canGovernDept = (dept?: string | null) => {
      if (isGlobal) return true
      const d = String(dept || '').trim().toUpperCase()
      if (!d || d === 'ALL') return false
      return Boolean(allowedDepts && allowedDepts.has(d))
    }

    return { isGlobal, deanSchool, allowedDepts, defaultDept, canGovernDept }
  }, [user?.role, user?.schoolId, user?.email, user?.departmentId, schools, departments])
}

export function DepartmentOptions({
  includeValue,
  suffix = '',
  showAllOption = false,
  allLabel = 'All Departments',
  allowedDepts = null,
}: {
  includeValue?: string
  suffix?: string
  showAllOption?: boolean
  allLabel?: string
  allowedDepts?: Set<string> | null
}) {
  const { departments } = useInstitutionalDirectory()
  const list = useMemo(() => {
    const map = new Map<string, string>()
    departments.forEach((d) => {
      const id = String(d.department_id || '').toUpperCase()
      if (!id) return
      if (allowedDepts && allowedDepts.size > 0 && !allowedDepts.has(id)) return
      map.set(id, id)
    })
    if (includeValue && includeValue !== 'ALL') {
      const upper = includeValue.toUpperCase()
      if (!map.has(upper) && (!allowedDepts || allowedDepts.has(upper))) map.set(upper, upper)
    }
    return Array.from(map.keys())
  }, [departments, includeValue, allowedDepts])

  const allowAllOption = showAllOption && (!allowedDepts || allowedDepts.size > 1)
  return (
    <>
      {allowAllOption && <option value="ALL">{allLabel}</option>}
      {list.map((id) => (
        <option key={id} value={id}>
          {id}{suffix}
        </option>
      ))}
    </>
  )
}

/* Unified Form & Modal UI Tokens (Consistent Light + Midnight Marine Dusk Dark Theme) */
export const FORM_MODAL_BACKDROP_CLASS =
  'fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto overscroll-contain modal-backdrop'
export const FORM_MODAL_SCRIM_CLASS = 'fixed inset-0 bg-[#0b1820]/65 dark:bg-[#071016]/80 backdrop-blur-xs transition-opacity'
export const FORM_MODAL_PANEL_CLASS =
  'relative z-10 my-auto w-full max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden rounded-2xl bg-white dark:bg-[#182732] border border-[#dce4e3] dark:border-[#2e4656] shadow-2xl modal-panel'
export const FORM_MODAL_HEADER_CLASS =
  'flex items-center justify-between border-b border-[#e3e9e8] dark:border-[#2e4656] bg-[#f8fbfb] dark:bg-[#1f3240] px-5 py-3.5 shrink-0'
export const FORM_MODAL_CLOSE_CLASS =
  'shrink-0 grid h-8 w-8 place-items-center rounded-lg text-[#647376] dark:text-[#a6bcc9] hover:bg-[#edf2f1] dark:hover:bg-[#294050] cursor-pointer transition'
export const FORM_LABEL_CLASS = 'block text-xs font-semibold text-[#1e3539] dark:text-[#d0e0ea] mb-1.5'
export const FORM_INPUT_CLASS =
  'h-9 w-full rounded-lg border border-[#cfdada] dark:border-[#2e4656] bg-white dark:bg-[#111c24] px-3 text-xs text-[#172326] dark:text-[#f4f9fb] placeholder:text-[#88989b] dark:placeholder:text-[#7e9aa8] outline-none transition focus:border-[#08747c] dark:focus:border-[#38e0d2] focus:ring-2 focus:ring-[#08747c]/15 dark:focus:ring-[#38e0d2]/20 [color-scheme:light] dark:[color-scheme:dark] disabled:opacity-60'
export const FORM_TEXTAREA_CLASS =
  'w-full rounded-lg border border-[#cfdada] dark:border-[#2e4656] bg-white dark:bg-[#111c24] p-3 text-xs text-[#172326] dark:text-[#f4f9fb] placeholder:text-[#88989b] dark:placeholder:text-[#7e9aa8] outline-none transition focus:border-[#08747c] dark:focus:border-[#38e0d2] focus:ring-2 focus:ring-[#08747c]/15 dark:focus:ring-[#38e0d2]/20 disabled:opacity-60'
export const FORM_CANCEL_BTN_CLASS =
  'inline-flex h-9 items-center justify-center rounded-lg border border-[#cfdada] dark:border-[#2e4656] bg-white dark:bg-[#1f3240] px-4 text-xs font-semibold text-[#526164] dark:text-[#d0e0ea] hover:bg-[#f0f4f4] dark:hover:bg-[#294050] transition cursor-pointer'
export const FORM_SUBMIT_BTN_CLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#08747c] dark:bg-[#0d8d96] px-4 text-xs font-semibold text-white shadow-xs hover:bg-[#003135] dark:hover:bg-[#13a4af] transition disabled:opacity-50 btn-interactive cursor-pointer'

export const ACADEMIC_YEAR_META: Record<number, { label: string; semesters: string[] }> = {
  1: { label: '1st Year', semesters: ['SEM_1', 'SEM_2'] },
  2: { label: '2nd Year', semesters: ['SEM_3', 'SEM_4'] },
  3: { label: '3rd Year', semesters: ['SEM_5', 'SEM_6'] },
  4: { label: '4th Year', semesters: ['SEM_7', 'SEM_8'] },
}

export function getYearNumberForSem(semId: string): number {
  const num = Number(String(semId || '').replace(/[^0-9]/g, '')) || 1
  return Math.min(4, Math.max(1, Math.ceil(num / 2)))
}

export function SectionCohortCascadePicker({
  sections,
  value,
  onChange,
  lockedDept,
  allowedDepts,
  loading,
  fieldName = 'section_id',
  required = false,
}: {
  sections: Array<{ section_id: string; department_id: string; semester_id: string; section_name: string; student_count?: number }>
  value: string
  onChange: (sectionId: string) => void
  lockedDept?: string | null
  allowedDepts?: Set<string> | null
  loading?: boolean
  fieldName?: string
  required?: boolean
}) {
  const scopedSections = useMemo(
    () =>
      sections.filter((s) => {
        if (lockedDept && s.department_id !== lockedDept) return false
        if (allowedDepts && !allowedDepts.has(s.department_id)) return false
        return true
      }),
    [sections, lockedDept, allowedDepts],
  )

  const currentMatch = useMemo(
    () => scopedSections.find((s) => s.section_id === value) ?? null,
    [scopedSections, value],
  )

  const departments = useMemo(
    () => Array.from(new Set(scopedSections.map((s) => s.department_id))).sort(),
    [scopedSections],
  )

  const [pickedDept, setPickedDept] = useState<string>(lockedDept || '')
  const [pickedYear, setPickedYear] = useState<number>(3)
  const [pickedSem, setPickedSem] = useState<string>('SEM_5')
  const [pickedSec, setPickedSec] = useState<string>('A')

  useEffect(() => {
    if (currentMatch) {
      setPickedDept(currentMatch.department_id)
      setPickedYear(getYearNumberForSem(currentMatch.semester_id))
      setPickedSem(currentMatch.semester_id)
      setPickedSec(currentMatch.section_name)
    } else if (lockedDept) {
      setPickedDept(lockedDept)
    } else if (!pickedDept && departments.length > 0) {
      setPickedDept(departments[0])
    }
  }, [currentMatch, lockedDept, departments, pickedDept])

  const activeDept = lockedDept || pickedDept || departments[0] || ''

  const deptRows = useMemo(
    () => scopedSections.filter((s) => !activeDept || s.department_id === activeDept),
    [scopedSections, activeDept],
  )

  const availableYears = useMemo(() => {
    const yrs = new Set<number>()
    deptRows.forEach((r) => yrs.add(getYearNumberForSem(r.semester_id)))
    const list = Array.from(yrs).sort((a, b) => a - b)
    return list.length > 0 ? list : [1, 2, 3, 4]
  }, [deptRows])

  const activeYear = availableYears.includes(pickedYear) ? pickedYear : availableYears[0]

  const availableSemesters = useMemo(() => {
    const sems = new Set<string>()
    deptRows
      .filter((r) => getYearNumberForSem(r.semester_id) === activeYear)
      .forEach((r) => sems.add(r.semester_id))
    const list = Array.from(sems).sort()
    return list.length > 0 ? list : ACADEMIC_YEAR_META[activeYear]?.semesters || ['SEM_1', 'SEM_2']
  }, [deptRows, activeYear])

  const activeSem = availableSemesters.includes(pickedSem) ? pickedSem : availableSemesters[0]

  const activeSemRows = useMemo(() => {
    return deptRows
      .filter((r) => r.semester_id === activeSem)
      .sort((a, b) => a.section_name.localeCompare(b.section_name))
  }, [deptRows, activeSem])

  const emitResolution = (d: string, sem: string, sec: string) => {
    const exact = scopedSections.find(
      (r) => r.department_id === d && r.semester_id === sem && r.section_name === sec,
    )
    if (exact) {
      onChange(exact.section_id)
      return
    }
    const fallback = scopedSections.find((r) => r.department_id === d && r.semester_id === sem)
      || scopedSections.find((r) => r.department_id === d)
    if (fallback) {
      onChange(fallback.section_id)
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-[#dce4e3] dark:border-[#2e4656] bg-[#f8fbfb] dark:bg-[#1f3240]/60 p-3">
      <div className={`grid grid-cols-2 ${lockedDept ? 'sm:grid-cols-3' : 'sm:grid-cols-4'} gap-2.5`}>
        {!lockedDept && (
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#526164] dark:text-[#a6bcc9] mb-1">
              Department
            </span>
            <select
              data-cascade-field="department"
              value={activeDept}
              disabled={loading || departments.length === 0}
              onChange={(e) => {
                const nextDept = e.target.value
                setPickedDept(nextDept)
                emitResolution(nextDept, activeSem, pickedSec)
              }}
              className={FORM_INPUT_CLASS}
            >
              {departments.length === 0 ? (
                <option value="">{loading ? 'Loading...' : 'No depts'}</option>
              ) : (
                departments.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))
              )}
            </select>
          </div>
        )}

        <div>
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#526164] dark:text-[#a6bcc9] mb-1">
            Year
          </span>
          <select
            data-cascade-field="year"
            value={String(activeYear)}
            disabled={loading || scopedSections.length === 0}
            onChange={(e) => {
              const nextYr = Number(e.target.value)
              const yrSems = Array.from(
                new Set(
                  deptRows
                    .filter((r) => getYearNumberForSem(r.semester_id) === nextYr)
                    .map((r) => r.semester_id),
                ),
              ).sort()
              const nextSem = yrSems[0] || ACADEMIC_YEAR_META[nextYr]?.semesters[0] || 'SEM_1'
              const semSecs = deptRows.filter((r) => r.semester_id === nextSem).map((r) => r.section_name).sort()
              const nextSec = semSecs.includes(pickedSec) ? pickedSec : (semSecs[0] || 'A')
              setPickedYear(nextYr)
              setPickedSem(nextSem)
              setPickedSec(nextSec)
              emitResolution(activeDept, nextSem, nextSec)
            }}
            className={FORM_INPUT_CLASS}
          >
            {availableYears.map((yr) => (
              <option key={yr} value={String(yr)}>
                {ACADEMIC_YEAR_META[yr]?.label || `Year ${yr}`}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#526164] dark:text-[#a6bcc9] mb-1">
            Semester
          </span>
          <select
            data-cascade-field="semester"
            value={activeSem}
            disabled={loading || scopedSections.length === 0}
            onChange={(e) => {
              const nextSem = e.target.value
              const semSecs = deptRows.filter((r) => r.semester_id === nextSem).map((r) => r.section_name).sort()
              const nextSec = semSecs.includes(pickedSec) ? pickedSec : (semSecs[0] || 'A')
              setPickedSem(nextSem)
              setPickedSec(nextSec)
              emitResolution(activeDept, nextSem, nextSec)
            }}
            className={FORM_INPUT_CLASS}
          >
            {availableSemesters.map((sem) => (
              <option key={sem} value={sem}>
                {sem.replace('SEM_', 'Semester ')}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#526164] dark:text-[#a6bcc9] mb-1">
            Section
          </span>
          <select
            name={fieldName}
            required={required}
            value={currentMatch ? currentMatch.section_id : ''}
            disabled={loading || activeSemRows.length === 0}
            onChange={(e) => {
              const nextId = e.target.value
              const matched = scopedSections.find((r) => r.section_id === nextId)
              if (matched) {
                setPickedSec(matched.section_name)
                onChange(matched.section_id)
              } else {
                onChange('')
              }
            }}
            className={FORM_INPUT_CLASS}
          >
            <option value="">
              {loading ? 'Loading...' : activeSemRows.length === 0 ? 'No sections available' : 'Select Section...'}
            </option>
            {activeSemRows.map((row) => (
              <option key={row.section_id} value={row.section_id}>
                Sec {row.section_name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {currentMatch && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#08747c] dark:text-[#38e0d2] font-semibold pt-1">
          <span>
            Active Batch: {currentMatch.department_id} · {ACADEMIC_YEAR_META[getYearNumberForSem(currentMatch.semester_id)]?.label} · {currentMatch.semester_id.replace('SEM_', 'Sem ')} · Section {currentMatch.section_name}
          </span>
          {typeof currentMatch.student_count === 'number' && (
            <span className="text-[#526164] dark:text-[#a6bcc9] font-normal">
              {currentMatch.student_count} Enrolled
            </span>
          )}
        </div>
      )}
    </div>
  )
}

export const roleNames: Record<BackendRole, string> = {
  SUPER_ADMIN: 'System Administrator (Root Command)',
  DEAN: 'Executive School Dean',
  DEPT_ADMIN: 'Head of Department (HOD)',
  COORDINATOR: 'Department Academic Coordinator',
  TEACHING_STAFF: 'Faculty Member / Instructor',
  NON_TEACHING_STAFF: 'Laboratory Custodian & Technical Assistant',
  STUDENT: 'Enrolled Student',
}

export const navCatalog: Record<AcademicScreen, NavItem> = {
  overview: { id: 'overview', label: 'Campus Overview', mobileLabel: 'Overview', icon: Grid2X2 },
  my_timetable: { id: 'my_timetable', label: 'My Timetable & Info', mobileLabel: 'Timetable', icon: CalendarDays },
  faculty_navigator: { id: 'faculty_navigator', label: 'Faculty Navigator', mobileLabel: 'Faculty', icon: UserCheck },
  departments: { id: 'departments', label: 'Academic Departments', mobileLabel: 'Depts', icon: Building2 },
  timetable: { id: 'timetable', label: 'Timetable Manager', mobileLabel: 'Timetable', icon: CalendarDays },
  ingestion: { id: 'ingestion', label: 'Timetable Upload & Publishing', mobileLabel: 'Upload', icon: FileUp },
  calendar: { id: 'calendar', label: 'Calendar & Exams', mobileLabel: 'Calendar', icon: BookOpen },
  labs: { id: 'labs', label: 'Laboratories & Practicals', mobileLabel: 'Labs', icon: FlaskConical },
  availability: { id: 'availability', label: 'Facility Availability', mobileLabel: 'Spaces', icon: Building2 },
  bookings: { id: 'bookings', label: 'Laboratory Bookings', mobileLabel: 'Bookings', icon: FileClock },
  approvals: { id: 'bookings', label: 'Laboratory Bookings', mobileLabel: 'Bookings', icon: FileClock },
  people: { id: 'people', label: 'Faculty Directory & Workload', mobileLabel: 'Directory', icon: Users },
  substitutions: { id: 'substitutions', label: 'Leave & Substitutions', mobileLabel: 'Subs', icon: UserCheck },
  recommendations: { id: 'availability', label: 'Facility Availability', mobileLabel: 'Spaces', icon: Sliders },
  users: { id: 'users', label: 'Users & Roles', mobileLabel: 'Users', icon: UserRoundCog },
  feedback: { id: 'feedback', label: 'Issue & Feedback', mobileLabel: 'Feedback', icon: MessageSquareText },
  notifications: { id: 'notifications', label: 'My Notifications', mobileLabel: 'Alerts', icon: Bell },
  profile: { id: 'profile', label: 'My Profile & Settings', mobileLabel: 'Profile', icon: Settings },
  telemetry: { id: 'telemetry', label: 'Activity & Status', mobileLabel: 'Status', icon: HeartPulse },
}

export const roleNavigation: Record<BackendRole, AcademicScreen[]> = {
  SUPER_ADMIN: [
    'overview',
    'departments',
    'timetable',
    'ingestion',
    'faculty_navigator',
    'calendar',
    'labs',
    'availability',
    'bookings',
    'people',
    'substitutions',
    'users',
    'feedback',
    'telemetry',
    'notifications',
    'profile',
  ],
  DEAN: [
    'overview',
    'departments',
    'timetable',
    'faculty_navigator',
    'calendar',
    'labs',
    'availability',
    'bookings',
    'people',
    'substitutions',
    'users',
    'feedback',
    'telemetry',
    'notifications',
    'profile',
  ],
  DEPT_ADMIN: [
    'overview',
    'departments',
    'timetable',
    'ingestion',
    'faculty_navigator',
    'calendar',
    'labs',
    'availability',
    'bookings',
    'people',
    'substitutions',
    'users',
    'feedback',
    'telemetry',
    'notifications',
    'profile',
  ],
  COORDINATOR: [
    'overview',
    'timetable',
    'ingestion',
    'faculty_navigator',
    'substitutions',
    'calendar',
    'availability',
    'labs',
    'bookings',
    'people',
    'departments',
    'users',
    'notifications',
    'profile',
  ],
  TEACHING_STAFF: [
    'overview',
    'my_timetable',
    'faculty_navigator',
    'calendar',
    'labs',
    'bookings',
    'substitutions',
    'feedback',
    'notifications',
    'profile',
  ],
  NON_TEACHING_STAFF: [
    'overview',
    'labs',
    'my_timetable',
    'bookings',
    'notifications',
    'profile',
  ],
  STUDENT: [
    'overview',
    'my_timetable',
    'faculty_navigator',
    'labs',
    'bookings',
    'profile',
    'notifications',
  ],
}

export function getRoleNavItemLabel(id: AcademicScreen, role: BackendRole, fallback: string): string {
  if (role === 'STUDENT') {
    if (id === 'overview') return 'Student Dashboard'
    if (id === 'my_timetable') return 'Year & Section Timetable'
    if (id === 'faculty_navigator') return 'Faculty Navigator'
    if (id === 'labs') return 'Laboratory & Practicals'
    if (id === 'bookings') return 'Lab Booking Requests'
    if (id === 'profile') return 'Cohort & Profile'
    if (id === 'notifications') return 'Department Alerts'
  }
  if (role === 'TEACHING_STAFF') {
    if (id === 'overview') return 'Faculty Dashboard'
    if (id === 'my_timetable') return 'My Timetable & Subjects'
    if (id === 'calendar') return 'Academic Calendar'
    if (id === 'bookings') return 'My Lab Requests'
    if (id === 'feedback') return 'My Issue Reports'
    if (id === 'profile') return 'My Profile & Settings'
  }
  if (role === 'NON_TEACHING_STAFF') {
    if (id === 'overview') return 'Lab In-Charge Dashboard'
    if (id === 'labs') return 'Assigned Labs & Maintenance'
    if (id === 'my_timetable') return 'Lab Timetable'
    if (id === 'bookings') return 'Upcoming Lab Reservations'
    if (id === 'profile') return 'My Profile & Settings'
  }
  if (role === 'COORDINATOR') {
    if (id === 'overview') return 'Coordinator Dashboard'
    if (id === 'timetable') return 'Timetable Editor'
    if (id === 'bookings') return 'Department Lab Schedule'
    if (id === 'users') return 'Student & Staff Onboarding'
    if (id === 'people') return 'Faculty Roster & Workload'
    if (id === 'profile') return 'My Profile & Settings'
  }
  if (role === 'DEPT_ADMIN') {
    if (id === 'overview') return 'Department Dashboard'
    if (id === 'timetable') return 'Timetable Editor'
    if (id === 'bookings') return 'Lab Requests & Approvals'
    if (id === 'feedback') return 'Issue & Feedback Triage'
    if (id === 'users') return 'Department Users'
    if (id === 'departments') return 'Department Profile'
    if (id === 'telemetry') return 'Activity & Audit Logs'
    if (id === 'profile') return 'My Profile & Settings'
  }
  if (role === 'DEAN') {
    if (id === 'overview') return 'School Dashboard'
    if (id === 'departments') return 'School Departments'
    if (id === 'timetable') return 'School Timetable Manager'
    if (id === 'availability') return 'School Vacancy Matrix'
    if (id === 'bookings') return 'School Approvals'
    if (id === 'feedback') return 'School Feedback Queue'
    if (id === 'telemetry') return 'School Activity Logs'
    if (id === 'profile') return 'My Profile & Settings'
  }
  if (role === 'SUPER_ADMIN') {
    if (id === 'timetable') return 'Master Timetable Editor'
    if (id === 'profile') return 'My Profile & Settings'
  }
  return fallback
}

export function getRoleNavGroups(role: BackendRole, items: NavItem[]): Array<{ key: string; title: string; items: NavItem[] }> {
  const byId = new Map(items.map((item) => [item.id, { ...item, label: getRoleNavItemLabel(item.id, role, item.label) }]))
  const pick = (ids: AcademicScreen[]) => ids.map((id) => byId.get(id)).filter((x): x is NavItem => Boolean(x))

  if (role === 'STUDENT') {
    return [
      { key: 'dashboard', title: 'DASHBOARD', items: pick(['overview']) },
      { key: 'academics', title: 'ACADEMICS', items: pick(['my_timetable', 'faculty_navigator']) },
      { key: 'labs', title: 'LABORATORY & PRACTICALS', items: pick(['labs', 'bookings']) },
      { key: 'personal', title: 'PERSONAL', items: pick(['profile', 'notifications']) },
    ].filter((g) => g.items.length > 0)
  }

  if (role === 'TEACHING_STAFF') {
    return [
      { key: 'dashboard', title: 'DASHBOARD', items: pick(['overview']) },
      { key: 'academics', title: 'ACADEMICS', items: pick(['my_timetable', 'faculty_navigator', 'calendar']) },
      { key: 'labs', title: 'LABORATORY & COVERAGE', items: pick(['labs', 'bookings', 'substitutions']) },
      { key: 'personal', title: 'PERSONAL', items: pick(['feedback', 'notifications', 'profile']) },
    ].filter((g) => g.items.length > 0)
  }

  if (role === 'NON_TEACHING_STAFF') {
    return [
      { key: 'dashboard', title: 'DASHBOARD', items: pick(['overview']) },
      { key: 'labops', title: 'LABORATORY OPERATIONS', items: pick(['labs', 'my_timetable', 'bookings']) },
      { key: 'personal', title: 'PERSONAL', items: pick(['notifications', 'profile']) },
    ].filter((g) => g.items.length > 0)
  }

  if (role === 'COORDINATOR') {
    return [
      { key: 'dashboard', title: 'DASHBOARD', items: pick(['overview']) },
      { key: 'scheduling', title: 'SCHEDULING', items: pick(['timetable', 'ingestion', 'faculty_navigator', 'substitutions', 'calendar']) },
      { key: 'resources', title: 'RESOURCES & DIRECTORY', items: pick(['availability', 'labs', 'bookings', 'people', 'users', 'departments']) },
      { key: 'personal', title: 'PERSONAL', items: pick(['notifications', 'profile']) },
    ].filter((g) => g.items.length > 0)
  }

  if (role === 'DEPT_ADMIN') {
    return [
      { key: 'dashboard', title: 'DASHBOARD', items: pick(['overview']) },
      { key: 'approvals', title: 'APPROVALS & OPERATIONS', items: pick(['bookings', 'substitutions', 'feedback']) },
      { key: 'academics', title: 'ACADEMICS & TIMETABLES', items: pick(['timetable', 'ingestion', 'faculty_navigator', 'people', 'calendar']) },
      { key: 'infra', title: 'INFRASTRUCTURE & GOVERNANCE', items: pick(['availability', 'labs', 'users', 'departments', 'telemetry']) },
      { key: 'personal', title: 'PERSONAL', items: pick(['notifications', 'profile']) },
    ].filter((g) => g.items.length > 0)
  }

  return [
    { key: 'dashboard', title: 'DASHBOARD', items: pick(['overview']) },
    { key: 'labs', title: 'LABORATORY & SPACES', items: pick(['labs', 'availability', 'bookings']) },
    { key: 'academics', title: 'ACADEMICS & SCHEDULING', items: pick(['departments', 'timetable', 'ingestion', 'faculty_navigator', 'people', 'substitutions', 'calendar']) },
    { key: 'governance', title: 'ADMINISTRATION & SECURITY', items: pick(['users', 'feedback', 'telemetry']) },
    { key: 'personal', title: 'PERSONAL', items: pick(['notifications', 'profile']) },
  ].filter((g) => g.items.length > 0)
}

export const screenCopy: Record<
  AcademicScreen,
  {
    title: string
    subtitle: string
    action: string
    empty: string
  }
> = {
  overview: {
    title: 'Live Operational Campus',
    subtitle: 'Real-time active class sessions and facility utilization across all cohorts',
    action: 'Refresh Overview',
    empty: 'No live class sessions are currently running for this time slot.',
  },
  my_timetable: {
    title: 'My Academic Timetable & Subjects',
    subtitle: 'Cohort-scoped weekly timetable, practical sessions, and registered subjects',
    action: 'Refresh Timetable',
    empty: 'No academic timetable slots scheduled yet.',
  },
  faculty_navigator: {
    title: 'Period-Wise Faculty Navigator',
    subtitle: 'Real-time directory of period-wise assigned instructors, practical rooms, and free faculty',
    action: 'Refresh Navigator',
    empty: 'No scheduled faculty sessions matched the selected filters.',
  },
  departments: {
    title: 'Autonomous Academic Departments',
    subtitle: 'Curricular administration, student intake, faculty rosters, and specialized laboratories',
    action: 'Refresh Departments',
    empty: 'No academic departments registered.',
  },
  timetable: {
    title: 'Live Operational Campus',
    subtitle: 'Real-time active class sessions and facility utilization across all cohorts',
    action: 'Assign Timetable Slot',
    empty: 'No live class sessions are currently running for this time slot.',
  },
  ingestion: {
    title: 'Institutional Timetable Upload & Review',
    subtitle: 'Upload, validate, and review PDF or Excel timetables before publishing to the live schedule',
    action: 'Upload Timetable File',
    empty: 'No draft documents pending review. Upload an Excel, spreadsheet, or PDF institutional timetable file.',
  },
  calendar: {
    title: 'Institutional Calendar & Exam Windows',
    subtitle: 'Holidays, mid-term examinations, semester schedules, and timetable disruption shields',
    action: 'Schedule Academic Event',
    empty: 'No calendar events or examination disruptions scheduled.',
  },
  labs: {
    title: 'Department Laboratories & Equipment',
    subtitle: 'Practical computing labs, hardware testing centers, capacity, and continuous reservations',
    action: 'Reserve Laboratory',
    empty: 'No laboratory facilities found.',
  },
  availability: {
    title: 'Real-Time Facility Availability',
    subtitle: 'Live campus space locator with current occupancy, free rooms, and equipment specifications',
    action: 'Book Facility',
    empty: 'No facility records match your search criteria.',
  },
  bookings: {
    title: 'Laboratory Bookings & HOD Approvals',
    subtitle: 'Multi-period practical workshops, exams, guest sessions, and real-time authorization queue',
    action: 'New Lab Booking',
    empty: 'No active or historical laboratory bookings found for your profile.',
  },
  approvals: {
    title: 'Laboratory Bookings & HOD Approvals',
    subtitle: 'Multi-period practical workshops, exams, guest sessions, and real-time authorization queue',
    action: 'New Lab Booking',
    empty: 'No active or historical laboratory bookings found for your profile.',
  },
  people: {
    title: 'Faculty Workload & Assignments',
    subtitle: 'Teaching assignments, weekly period allocations, lab hours, and AICTE compliance metrics',
    action: 'Refresh Workload',
    empty: 'No faculty workload data available for this department.',
  },
  substitutions: {
    title: 'Faculty Leave & Slot Substitutions',
    subtitle: 'Peer faculty coverage, emergency leave reallocations, and adjustment workflows',
    action: 'Request Substitution',
    empty: 'No substitution requests have been logged.',
  },
  recommendations: {
    title: 'Smart Class Adjustment & Faculty Discovery',
    subtitle: 'Real-time discovery of free available faculty, vacant classrooms, and vacant labs for emergency replacement',
    action: 'Run Discovery',
    empty: 'No adjustment recommendations returned.',
  },
  users: {
    title: 'Institutional User Directory & Roles',
    subtitle: 'Role-based access governance, account activations, and department affiliations',
    action: 'Add New User',
    empty: 'No user accounts match the current filter.',
  },
  feedback: {
    title: 'Institutional Feedback & Issue Reports',
    subtitle: 'Quality monitoring, scheduling collisions, facility issues, and feature upgrades',
    action: 'Submit Feedback',
    empty: 'No feedback reports have been submitted.',
  },
  notifications: {
    title: 'My Notifications & Status Alerts',
    subtitle: 'Personal updates on laboratory requests, approvals, schedule modifications, and substitutions',
    action: 'Mark All Read',
    empty: 'No notifications available right now.',
  },
  profile: {
    title: 'My Profile & Account Settings',
    subtitle: 'Institutional identity, cohort enrollment, personal contact, alert preferences, and account security',
    action: 'Save Changes',
    empty: '',
  },
  telemetry: {
    title: 'Institutional Status & Activity Logs',
    subtitle: 'Service availability, capacity readiness, and schedule change verification',
    action: 'Refresh Status',
    empty: 'Institutional status check pending.',
  },
}

export const mutateRoles: Partial<Record<AcademicScreen, BackendRole[]>> = {
  timetable: ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR'],
  calendar: ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR'],
  availability: [
    'SUPER_ADMIN',
    'DEAN',
    'DEPT_ADMIN',
    'COORDINATOR',
    'TEACHING_STAFF',
    'NON_TEACHING_STAFF',
    'STUDENT',
  ],
  labs: [
    'SUPER_ADMIN',
    'DEAN',
    'DEPT_ADMIN',
    'COORDINATOR',
    'TEACHING_STAFF',
    'NON_TEACHING_STAFF',
    'STUDENT',
  ],
  bookings: [
    'SUPER_ADMIN',
    'DEAN',
    'DEPT_ADMIN',
    'COORDINATOR',
    'TEACHING_STAFF',
    'NON_TEACHING_STAFF',
    'STUDENT',
  ],
  approvals: ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN'],
  substitutions: ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR', 'TEACHING_STAFF'],
  users: ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR'],
  ingestion: ['SUPER_ADMIN', 'DEPT_ADMIN', 'COORDINATOR'],
  feedback: [
    'SUPER_ADMIN',
    'DEAN',
    'DEPT_ADMIN',
    'COORDINATOR',
    'TEACHING_STAFF',
    'NON_TEACHING_STAFF',
    'STUDENT',
  ],
}

export const ACADEMIC_DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'] as const

export function nextDateForDay(dayName?: string): string {
  const today = new Date()
  if (!dayName) return today.toLocaleDateString('en-CA')
  const map: Record<string, number> = {
    SUNDAY: 0,
    MONDAY: 1,
    TUESDAY: 2,
    WEDNESDAY: 3,
    THURSDAY: 4,
    FRIDAY: 5,
    SATURDAY: 6,
  }
  const target = map[dayName.toUpperCase()]
  if (target === undefined) return today.toLocaleDateString('en-CA')
  const delta = (target - today.getDay() + 7) % 7
  const d = new Date(today)
  d.setDate(today.getDate() + delta)
  return d.toLocaleDateString('en-CA')
}

export function BrandMark() {
  return (
    <div
      className="flex h-9 w-9 items-end justify-center gap-0.5 rounded-lg bg-[#003135] px-1.5 py-1.5 shadow-sm"
      aria-hidden="true"
    >
      <span className="h-3 w-1 rounded-t-sm bg-white" />
      <span className="h-5 w-1 rounded-t-sm bg-white" />
      <span className="h-3.5 w-1 rounded-t-sm bg-[#68cbd1]" />
    </div>
  )
}

export function StatusBadge({
  children,
  tone = 'neutral',
}: {
  children: React.ReactNode
  tone?: 'neutral' | 'teal' | 'green' | 'amber' | 'red'
}) {
  const tones = {
    neutral: 'border-[#dce4e3] bg-[#f5f7f6] text-[#59686b] dark:border-[#124349] dark:bg-[#072428] dark:text-[#8ea5a3]',
    teal: 'border-[#cbe4e2] bg-[#e8f4f3] text-[#076970] dark:border-[#0e5057] dark:bg-[#063137] dark:text-[#55d6dc]',
    green: 'border-[#c9e3d9] bg-[#eaf5f0] text-[#1b6d53] dark:border-[#13493b] dark:bg-[#072b22] dark:text-[#45c39c]',
    amber: 'border-[#ead9b9] bg-[#fdf6e7] text-[#8a6122] dark:border-[#52411e] dark:bg-[#2b200b] dark:text-[#f3bf67]',
    red: 'border-[#e6c8c0] bg-[#faefec] text-[#913b2c] dark:border-[#54251e] dark:bg-[#2b100d] dark:text-[#f08575]',
  }
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-tight ${tones[tone]}`}
    >
      {children}
    </span>
  )
}

export function getTone(status?: string): 'neutral' | 'teal' | 'green' | 'amber' | 'red' {
  if (!status) return 'neutral'
  const val = status.toLowerCase()
  if (/available|active|approved|confirmed|healthy|published|complete|free|normal|up/.test(val))
    return 'green'
  if (/pending|review|warning|reserved|stale|degraded|overloaded/.test(val)) return 'amber'
  if (/error|failed|rejected|maintenance|offline|blocked|suspended/.test(val)) return 'red'
  return 'teal'
}

export function Panel({
  children,
  className = '',
  tone = 'default',
}: {
  children: React.ReactNode
  className?: string
  tone?: 'default' | 'inverse'
}) {
  const isInverse = tone === 'inverse'
  return (
    <section
      data-tone={tone}
      style={isInverse ? { backgroundColor: '#003135', color: '#ffffff', borderColor: '#084147' } : undefined}
      className={`rounded-xl border shadow-xs transition-all duration-200 ${isInverse
          ? 'panel-inverse border-[#084147] bg-[#003135] text-white dark:border-[#084147] dark:bg-[#002226]'
          : 'border-[#dce4e3] bg-white dark:border-[#124349] dark:bg-[#062327]'
        } ${className}`}
    >
      {children}
    </section>
  )
}

export function MetricCardsGrid({ metrics }: { metrics: Metric[] }) {
  if (!metrics || metrics.length === 0) return null
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4 stagger-grid">
      {metrics.map((m, idx) => (
        <Panel
          key={m.id}
          className="p-4 sm:p-5 card-interactive metric-pop"
        >
          <div style={{ animationDelay: `${idx * 45}ms` }}>
            <span className="text-[11px] font-medium text-[#647376] dark:text-[#8ea5a3]">{m.label}</span>
            <strong className="mt-2 block font-mono text-[clamp(1.4rem,2.2vw,2rem)] font-semibold tracking-tight text-[#003135] dark:text-[#55d6dc]">
              {m.value}
            </strong>
            {m.comparison && (
              <span className="mt-1 block text-[10px] text-[#7a898c] dark:text-[#6e8886]">{m.comparison}</span>
            )}
          </div>
        </Panel>
      ))}
    </div>
  )
}

export function ConfirmActionModal({
  title,
  subject,
  description = 'This action cannot be undone.',
  confirmLabel = 'Confirm Delete',
  loading = false,
  error = null,
  onClose,
  onConfirm,
}: {
  title: string
  subject: string
  description?: string
  confirmLabel?: string
  loading?: boolean
  error?: string | null
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
      <div className={FORM_MODAL_SCRIM_CLASS} onClick={onClose} />
      <div className={`${FORM_MODAL_PANEL_CLASS} max-w-sm`}>
        <div className="px-5 py-5 text-center">
          <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-950/50 flex items-center justify-center mx-auto mb-3">
            <AlertTriangle size={22} className="text-red-500 dark:text-red-400" />
          </div>
          <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 mb-1">{title}</h3>
          <p className="text-xs font-semibold text-[#003135] dark:text-[#38e0d2] break-words">{subject}</p>
          <p className="text-[11px] text-red-500 dark:text-red-300 font-semibold mt-2 mb-4">{description}</p>
          {error && (
            <div className="mb-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-600 dark:text-red-300">
              {error}
            </div>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`${FORM_CANCEL_BTN_CLASS} flex-1`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={loading}
              className="flex-1 h-9 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold btn-interactive disabled:opacity-60 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {loading ? (
                <>
                  <LoaderCircle size={12} className="animate-spin" /> Processing...
                </>
              ) : (
                <>
                  <Trash2 size={12} /> {confirmLabel}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function ConnectionStatusBanner({
  error,
  offline,
  stale,
  updatedAt,
  retry,
}: {
  endpoint: string
  error: string | null
  offline: boolean
  stale: boolean
  updatedAt: Date | null
  retry: () => void
}) {
  if (!error && !offline && !stale) {
    return (
      <div className="mb-4 flex items-center gap-2 text-[11px] text-[#647376] dark:text-[#8ea5a3]">
        <span className="h-2 w-2 rounded-full bg-[#168565] live-pulse-dot" />
        <span>Live Institutional Sync Active{updatedAt ? ` · Last synced ${updatedAt.toLocaleTimeString()}` : ''}</span>
      </div>
    )
  }

  return (
    <div
      className={`mb-5 flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center view-enter ${offline ? 'border-[#e6c8c0] bg-[#faefec] dark:border-[#54251e] dark:bg-[#2b100d]' : 'border-[#ead9b9] bg-[#fdf6e7] dark:border-[#52411e] dark:bg-[#2b200b]'
        }`}
    >
      {offline ? (
        <WifiOff size={20} className="shrink-0 text-[#913b2c] dark:text-[#f08575]" />
      ) : (
        <AlertTriangle size={20} className="shrink-0 text-[#8a6122] dark:text-[#f3bf67]" />
      )}
      <div className="min-w-0 flex-1">
        <strong className="block text-xs font-semibold text-[#172326] dark:text-[#e2f0ef]">
          {offline
            ? 'Network Connectivity Offline'
            : stale
              ? 'Displaying Recently Saved Schedule'
              : 'Schedule Refresh Unavailable'}
        </strong>
        <span className="mt-0.5 block text-[11px] text-[#647376] dark:text-[#8ea5a3]">
          {error ?? 'Unable to refresh institutional records right now. Please try again.'}
        </span>
      </div>
      <button
        onClick={retry}
        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-white/80 dark:bg-white/10 px-3 text-xs font-semibold hover:bg-white dark:hover:bg-white/20 btn-interactive"
      >
        <RefreshCw size={13} />
        Retry Now
      </button>
    </div>
  )
}

export function LoadingSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="h-40 rounded-xl border border-[#e1e7e6] dark:border-[#124349] bg-white dark:bg-[#062327] p-5 view-card-enter"
          style={{ ['--stagger' as any]: i }}
        >
          <div className="h-3 w-24 rounded skeleton-shimmer" />
          <div className="mt-4 h-5 w-3/4 rounded skeleton-shimmer" />
          <div className="mt-2 h-3 w-1/2 rounded skeleton-shimmer" />
          <div className="mt-6 h-px w-full bg-[#f0f4f3] dark:bg-[#124349]" />
        </div>
      ))}
    </div>
  )
}

/* =========================================================================
   TIMETABLE VIEWS (Weekly Matrix Grid + Day List + Continuous Lab Highlighting)
   ========================================================================= */

export function useBulkSelection(validIds: string[]) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const validKey = validIds.join('|')

  useEffect(() => {
    const allowed = new Set(validIds)
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev
      const next = new Set<string>()
      prev.forEach((id) => {
        if (allowed.has(id)) next.add(id)
      })
      return next.size === prev.size ? prev : next
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validKey])

  const allSelected = validIds.length > 0 && validIds.every((id) => selectedIds.has(id))
  const someSelected = selectedIds.size > 0 && !allSelected

  const toggle = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAll = () => {
    if (allSelected) setSelectedIds(new Set())
    else setSelectedIds(new Set(validIds))
  }

  const clear = () => setSelectedIds(new Set())

  return {
    selectedIds,
    selectedList: Array.from(selectedIds),
    selectedCount: selectedIds.size,
    allSelected,
    someSelected,
    isSelected: (id: string) => selectedIds.has(id),
    toggle,
    toggleAll,
    clear,
  }
}

export async function runBulkRequests(
  ids: string[],
  buildUrl: (id: string) => string,
  options: { method?: 'DELETE' | 'PUT' | 'PATCH' | 'POST'; body?: unknown; label?: string } = {}
): Promise<{ succeeded: number; failed: number; firstError: string | null }> {
  const method = options.method || 'DELETE'
  let succeeded = 0
  let failed = 0
  let firstError: string | null = null

  const chunkSize = 5
  for (let i = 0; i < ids.length; i += chunkSize) {
    const batch = ids.slice(i, i + chunkSize)
    await Promise.all(
      batch.map(async (id) => {
        try {
          const raw = await backendFetch(buildUrl(id), {
            method,
            ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
          })
          const res = (await raw.json().catch(() => ({}))) as { success?: boolean; status?: string; message?: string }
          if (!raw.ok || res?.success === false || res?.status === 'error') {
            failed++
            if (!firstError) firstError = res?.message || 'Operation could not be completed.'
          } else {
            succeeded++
          }
        } catch (err: any) {
          failed++
          if (!firstError) firstError = err?.message || 'Network or permission error.'
        }
      })
    )
  }

  const itemText = options.label || 'items'
  if (succeeded > 0) {
    window.dispatchEvent(
      new CustomEvent('gmritdu:toast', {
        detail: {
          message:
            failed > 0
              ? `Updated ${succeeded} ${itemText}; ${failed} could not be processed (${firstError}).`
              : `Completed action on ${succeeded} selected ${itemText}.`,
          type: failed > 0 ? 'info' : 'success',
        },
      })
    )
    window.dispatchEvent(new Event('gmritdu:data-change'))
  } else if (failed > 0) {
    window.dispatchEvent(
      new CustomEvent('gmritdu:toast', {
        detail: { message: firstError || `Failed to process selected ${itemText}.`, type: 'error' },
      })
    )
  }

  return { succeeded, failed, firstError }
}

export function BulkActionBar({
  totalCount,
  selectedCount,
  allSelected,
  onToggleAll,
  onClear,
  onDeleteSelected,
  deleting,
  itemLabel = 'records',
  deleteLabel = 'Delete Selected',
  extraActions,
}: {
  totalCount: number
  selectedCount: number
  allSelected: boolean
  onToggleAll: () => void
  onClear: () => void
  onDeleteSelected?: () => void
  deleting?: boolean
  itemLabel?: string
  deleteLabel?: string
  extraActions?: React.ReactNode
}) {
  if (totalCount === 0) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-[#f8fbfa] dark:bg-[#042024] px-3.5 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-[#003135] dark:text-[#55d6dc]">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={onToggleAll}
            className="h-3.5 w-3.5 rounded border-[#9cb4b2] text-[#08747c] accent-[#08747c] cursor-pointer"
          />
          <span>
            {allSelected ? `All ${totalCount} ${itemLabel} selected` : `Select All (${totalCount})`}
          </span>
        </label>
        {selectedCount > 0 && (
          <span className="rounded-full bg-[#08747c]/15 dark:bg-[#08747c]/35 px-2 py-0.5 text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc]">
            {selectedCount} selected
          </span>
        )}
      </div>

      {selectedCount > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {extraActions}
          {onDeleteSelected && (
            <button
              type="button"
              disabled={deleting}
              onClick={onDeleteSelected}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-[#331114] px-3 py-1.5 text-[11px] font-bold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-[#41171b] disabled:opacity-50 cursor-pointer"
            >
              <Trash2 size={12} />
              {deleting ? 'Removing...' : `${deleteLabel} (${selectedCount})`}
            </button>
          )}
          <button
            type="button"
            onClick={onClear}
            className="rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1.5 text-[11px] font-semibold text-[#526164] dark:text-[#8ea5a3] hover:text-[#003135] cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}
    </div>
  )
}

export function mapBookingsToTimetableRecords(
  bookings: Array<any>,
  context?: { roomLabel?: string; labId?: string; labName?: string; isLab?: boolean }
): AcademicRecord[] {
  return (bookings || [])
    .filter(
      (b) =>
        ['CONFIRMED', 'APPROVED'].includes(String(b.status || '').toUpperCase()) &&
        b.day_of_week &&
        b.period_index != null
    )
    .map((b, idx) => {
      const bType = String(b.booking_type || b.club_name || 'EVENT').toUpperCase()
      const roomLabel = String(context?.roomLabel || b.room_number || b.room_id || b.facility_id || '')
      return {
        id: String(b.booking_id || `BK-${idx}`),
        title: String(b.title || 'Confirmed Reservation'),
        subtitle: `${b.booking_date ? `${b.booking_date} · ` : ''}${b.coordinator_name || 'Reserved Session'}${bType ? ` · ${bType}` : ''}`,
        status: 'BOOKED',
        meta: {
          day_of_week: String(b.day_of_week).toUpperCase(),
          period_index: Number(b.period_index),
          subject_code: `BOOKED · ${bType}`,
          faculty_name: b.coordinator_name || b.club_name || 'Reserved Session',
          room_id: roomLabel,
          room_number: roomLabel,
          lab_id: context?.labId || b.lab_id || undefined,
          lab_name: context?.labName || b.lab_name || undefined,
          is_laboratory: context?.isLab ? 1 : 0,
          is_extra_booking: true,
          booking_id: b.booking_id,
          booking_date: b.booking_date,
          booking_type: bType,
          booking_status: b.status,
        },
      }
    })
}
