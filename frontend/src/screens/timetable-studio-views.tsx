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

import { useRoleScopeDepts, DepartmentOptions, ACADEMIC_YEAR_META, getYearNumberForSem, roleNavigation, ACADEMIC_DAYS, Panel, LoadingSkeleton, useBulkSelection, runBulkRequests, BulkActionBar, mapBookingsToTimetableRecords } from '../components/shared/app-primitives'
import { TimetableMasterView } from '../components/timetable/timetable-views'
export function getAvatarInitials(fullName?: string): string {
  const clean = String(fullName || '')
    .replace(/\([^)]*\)/g, '')
    .trim()
  const chars = clean
    .split(/\s+/)
    .filter(Boolean)
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
  return chars || 'GM'
}

export function OperatingBellSimulatorRail({
  currentPeriod,
  simulatedPeriod,
  onSelectPeriod,
}: {
  currentPeriod: number | null
  simulatedPeriod: number | null
  onSelectPeriod: (p: number | null) => void
}) {
  const periods = [1, 2, 3, 4, 5, 6, 7]

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
      <div className="flex items-center justify-between gap-2 sm:contents">
        <div className="flex shrink-0 items-center gap-1.5 px-1 sm:px-2 text-[10px] font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
          <Clock size={13} aria-hidden="true" />
          <span>Bell Rail</span>
        </div>
        <div className="sm:order-last sm:ml-auto shrink-0 flex items-center">
          {simulatedPeriod !== null ? (
            <span className="text-[10px] sm:text-[11px] font-semibold text-[#b57a1e] dark:text-[#f3bf67] bg-[#fef9ee] dark:bg-[#2e210a] px-2 py-0.5 rounded-md border border-[#f4ddaa] dark:border-[#5a4214] whitespace-nowrap">
              Simulating P{simulatedPeriod}
            </span>
          ) : (
            <span className="text-[10px] sm:text-[11px] font-semibold text-[#1b6d53] dark:text-[#45c39c] flex items-center gap-1.5 bg-[#f0f9f5] dark:bg-[#062c23] px-2 py-0.5 rounded-md border border-[#c3e8d8] dark:border-[#0e5c49] whitespace-nowrap">
              <span className="h-1.5 w-1.5 rounded-full bg-[#1b6d53] dark:bg-[#45c39c] animate-pulse" />
              Live Schedule{currentPeriod ? ` · P${currentPeriod}` : ''}
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-8 sm:flex sm:items-center gap-1 sm:gap-1.5 w-full sm:w-auto">
        <button
          type="button"
          onClick={() => onSelectPeriod(null)}
          className={`py-1.5 sm:px-2.5 sm:py-1 rounded-lg text-[11px] sm:text-xs font-semibold transition cursor-pointer text-center ${
            simulatedPeriod === null
              ? 'bg-[#003135] text-white dark:bg-[#0fa4af] dark:text-white shadow-xs'
              : 'bg-[#f4f7f6] sm:bg-transparent dark:bg-[#072d32] sm:dark:bg-transparent text-[#647376] dark:text-[#8ea5a3] hover:bg-[#edf2f1] dark:hover:bg-[#072d32]'
          }`}
        >
          LIVE
        </button>
        {periods.map((p) => {
          const isSelected = simulatedPeriod === p
          return (
            <button
              key={p}
              type="button"
              onClick={() => onSelectPeriod(p)}
              className={`py-1.5 sm:px-2.5 sm:py-1 rounded-lg text-[11px] sm:text-xs font-semibold transition cursor-pointer text-center ${
                isSelected
                  ? 'bg-[#08747c] text-white dark:bg-[#55d6dc] dark:text-[#003135] shadow-xs font-bold'
                  : 'bg-[#f4f7f6] sm:bg-transparent dark:bg-[#072d32] sm:dark:bg-transparent text-[#647376] dark:text-[#8ea5a3] hover:bg-[#edf2f1] dark:hover:bg-[#072d32]'
              }`}
            >
              P{p}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* =========================================================================
   ROLE-ADAPTIVE OVERVIEW DASHBOARDS
   ========================================================================= */

export function extractLiveClasses(res: any): any[] {
  if (!res) return []
  if (Array.isArray(res)) return res
  if (Array.isArray(res.data)) return res.data
  if (Array.isArray(res.data?.classes)) return res.data.classes
  if (Array.isArray(res.classes)) return res.classes
  return []
}

export function extractFacilities(res: any): any[] {
  if (!res) return []
  if (Array.isArray(res)) return res
  if (Array.isArray(res.data)) return res.data
  if (Array.isArray(res.data?.facilities)) return res.data.facilities
  if (Array.isArray(res.facilities)) return res.facilities
  return []
}

export function useStudentCohortContext(user: BackendUser) {
  const storageKey = `gmritdu:student_cohort:${user.userId}`
  const isSharedDeptLogin = /^STUDENT-[A-Z0-9]+$/i.test(String(user.pnr || ''))

  const resolveInitialCohort = () => {
    const fallbackDept = user.departmentId || 'CSE'
    const fallbackSem = fallbackDept === 'BSH' ? 'SEM_1' : 'SEM_3'
    const rawParts = String(user.sectionId || `${fallbackDept}-${fallbackSem}-A`).split('-')
    const defaultCohort = {
      dept: rawParts[0] || fallbackDept,
      semester: /^SEM_[1-8]$/.test(rawParts[1] || '') ? rawParts[1] : fallbackSem,
      section: (rawParts.slice(2).join('-') || 'A').toUpperCase(),
    }
    if (typeof window !== 'undefined') {
      try {
        const stored = window.sessionStorage.getItem(storageKey)
        if (stored) {
          const parsed = JSON.parse(stored)
          if (parsed && parsed.semester && parsed.section) {
            return {
              dept: String(parsed.dept || defaultCohort.dept).toUpperCase(),
              semester: String(parsed.semester).toUpperCase(),
              section: String(parsed.section).toUpperCase(),
            }
          }
        }
      } catch {
        // Ignore storage read issues
      }
    }
    return defaultCohort
  }

  const [cohort, setCohortState] = useState(resolveInitialCohort)

  useEffect(() => {
    const syncFromEvent = () => {
      setCohortState(resolveInitialCohort())
    }
    window.addEventListener('gmritdu:student-cohort-change', syncFromEvent)
    return () => window.removeEventListener('gmritdu:student-cohort-change', syncFromEvent)
  }, [storageKey, user.departmentId, user.sectionId])

  useEffect(() => {
    if (user.sectionId && user.sectionId.includes('-')) {
      const parts = user.sectionId.split('-')
      if (parts.length >= 3) {
        const nextFromUser = {
          dept: parts[0],
          semester: parts[1],
          section: parts.slice(2).join('-').toUpperCase(),
        }
        try {
          if (typeof window !== 'undefined' && !window.sessionStorage.getItem(storageKey)) {
            setCohortState(nextFromUser)
          }
        } catch {
          setCohortState(nextFromUser)
        }
      }
    }
  }, [user.sectionId, storageKey])

  const sectionsRes = useLiveResource<{
    success: boolean
    data: Array<{ section_id: string; department_id: string; semester_id: string; section_name: string; student_count?: number }>
  }>(`/api/v1/timetables/sections?department=${encodeURIComponent(cohort.dept)}`)

  const sectionsList = useMemo(() => sectionsRes.data?.data || [], [sectionsRes.data])

  const availableYears = useMemo(() => {
    const yrs = new Set<number>()
    sectionsList.forEach((r) => yrs.add(getYearNumberForSem(r.semester_id)))
    const sorted = Array.from(yrs).sort((a, b) => a - b)
    return sorted.length > 0 ? sorted : [1, 2, 3, 4]
  }, [sectionsList])

  const yearNum = getYearNumberForSem(cohort.semester)
  const yearLabel = ACADEMIC_YEAR_META[yearNum]?.label || `Year ${yearNum}`

  const semestersForYear = useMemo(() => {
    const found = Array.from(
      new Set(sectionsList.filter((r) => getYearNumberForSem(r.semester_id) === yearNum).map((r) => r.semester_id))
    ).sort()
    const defaults = ACADEMIC_YEAR_META[yearNum]?.semesters || ['SEM_3', 'SEM_4']
    return found.length > 0 ? found : defaults
  }, [sectionsList, yearNum])

  const sectionsForSemester = useMemo(() => {
    const found = Array.from(
      new Set(sectionsList.filter((r) => r.semester_id === cohort.semester).map((r) => r.section_name.toUpperCase()))
    ).sort()
    return found.length > 0 ? found : ['A', 'B', 'C', 'D']
  }, [sectionsList, cohort.semester])

  const updateCohort = (partial: Partial<{ dept: string; semester: string; section: string }>) => {
    setCohortState((prev) => {
      const next = {
        dept: (partial.dept ?? prev.dept).toUpperCase(),
        semester: (partial.semester ?? prev.semester).toUpperCase(),
        section: (partial.section ?? prev.section).toUpperCase(),
      }
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.setItem(storageKey, JSON.stringify(next))
          window.dispatchEvent(new CustomEvent('gmritdu:student-cohort-change', { detail: next }))
        } catch {
          // Ignore storage write errors
        }
      }
      return next
    })
  }

  const selectYear = (yr: number) => {
    const yrSems = Array.from(
      new Set(sectionsList.filter((r) => getYearNumberForSem(r.semester_id) === yr).map((r) => r.semester_id))
    ).sort()
    const targetSem = yrSems[0] || ACADEMIC_YEAR_META[yr]?.semesters?.[0] || 'SEM_3'
    const validSecs = Array.from(
      new Set(sectionsList.filter((r) => r.semester_id === targetSem).map((r) => r.section_name.toUpperCase()))
    ).sort()
    const targetSec = validSecs.includes(cohort.section) ? cohort.section : validSecs[0] || 'A'
    updateCohort({ semester: targetSem, section: targetSec })
  }

  return {
    isSharedDeptLogin,
    dept: cohort.dept,
    semester: cohort.semester,
    section: cohort.section,
    yearNum,
    yearLabel,
    availableYears,
    semestersForYear,
    sectionsForSemester,
    updateCohort,
    selectYear,
  }
}

export function StudentYearSectionSwitcher({
  ctx,
  variant = 'surface',
}: {
  ctx: ReturnType<typeof useStudentCohortContext>
  variant?: 'inverse' | 'surface'
}) {
  const isInverse = variant === 'inverse'
  return (
    <div
      className={`flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 border ${
        isInverse
          ? 'bg-white/10 border-white/15'
          : 'bg-[#f6faf9] dark:bg-[#042024] border-[#dce4e3] dark:border-[#124349]'
      }`}
    >
      <div className="flex flex-wrap items-center gap-1">
        <span className={`text-[10px] font-bold uppercase mr-1 ${isInverse ? 'text-white/75' : 'text-[#647376] dark:text-[#8ea5a3]'}`}>
          Year:
        </span>
        {ctx.availableYears.map((yr) => (
          <button
            key={yr}
            type="button"
            onClick={() => ctx.selectYear(yr)}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
              ctx.yearNum === yr
                ? isInverse
                  ? 'bg-[#55d6dc] text-[#003135] shadow-xs'
                  : 'bg-[#08747c] text-white shadow-xs'
                : isInverse
                  ? 'bg-white/10 text-white hover:bg-white/20'
                  : 'bg-white dark:bg-[#072a2f] text-[#526164] dark:text-[#8ea5a3] border border-[#dce4e3] dark:border-[#124349] hover:text-[#003135]'
            }`}
          >
            {ACADEMIC_YEAR_META[yr]?.label || `Year ${yr}`}
          </button>
        ))}
      </div>

      {ctx.semestersForYear.length > 1 && (
        <div className="flex items-center gap-1 pl-1 border-l border-white/20 dark:border-[#124349]">
          {ctx.semestersForYear.map((sem) => (
            <button
              key={sem}
              type="button"
              onClick={() => ctx.updateCohort({ semester: sem })}
              className={`px-2 py-1 rounded-md text-[10px] font-bold transition cursor-pointer ${
                ctx.semester === sem
                  ? isInverse
                    ? 'bg-white text-[#003135]'
                    : 'bg-[#003135] dark:bg-[#55d6dc] text-white dark:text-[#003135]'
                  : isInverse
                    ? 'text-white/80 hover:bg-white/15'
                    : 'text-[#647376] dark:text-[#8ea5a3] hover:bg-white dark:hover:bg-[#072a2f]'
              }`}
            >
              {sem.replace('SEM_', 'Sem ')}
            </button>
          ))}
        </div>
      )}

      <div className={`flex flex-wrap items-center gap-1 pl-2 border-l ${isInverse ? 'border-white/20' : 'border-[#dce4e3] dark:border-[#124349]'}`}>
        <span className={`text-[10px] font-bold uppercase mr-1 ${isInverse ? 'text-white/75' : 'text-[#647376] dark:text-[#8ea5a3]'}`}>
          Section:
        </span>
        {ctx.sectionsForSemester.map((sec) => (
          <button
            key={sec}
            type="button"
            onClick={() => ctx.updateCohort({ section: sec })}
            className={`px-2.5 py-1 rounded-md font-mono text-[11px] font-bold transition cursor-pointer ${
              ctx.section === sec
                ? isInverse
                  ? 'bg-white text-[#003135] shadow-xs'
                  : 'bg-[#08747c] text-white shadow-xs'
                : isInverse
                  ? 'bg-white/10 text-white hover:bg-white/20'
                  : 'bg-white dark:bg-[#072a2f] text-[#526164] dark:text-[#8ea5a3] border border-[#dce4e3] dark:border-[#124349] hover:text-[#003135]'
            }`}
          >
            {sec}
          </button>
        ))}
      </div>
    </div>
  )
}

export function StudentOverviewDeck({
  user,
  clockState,
  onNavigate,
}: {
  user: BackendUser
  clockState: ScheduleState
  onNavigate: (s: AcademicScreen) => void
}) {
  const ctx = useStudentCohortContext(user)
  const { dept, semester, section, yearNum, yearLabel, sectionsForSemester, isSharedDeptLogin } = ctx
  const activeDay = clockState.day === 'SUNDAY' ? 'MONDAY' : clockState.day
  const currentPeriod = clockState.period || 1

  const timetableRes = useLiveResource<{
    success: boolean
    data: {
      section?: { section_id?: string; department_id?: string; semester_id?: string; section_name?: string }
      slots?: Array<{
        slot_id: string
        day_of_week: string
        period_index: number
        start_time: string
        end_time: string
        subject_name: string
        subject_code: string
        faculty_name: string
        faculty_designation: string
        room_number: string
        is_laboratory?: boolean
        is_continuous: boolean
      }>
    } | null
  }>(`/api/v1/timetables/section?department=${encodeURIComponent(dept)}&semester=${encodeURIComponent(semester)}&section=${encodeURIComponent(section)}`)

  const yearLiveNavRes = useLiveResource<{
    success: boolean
    data?: {
      scheduleEntries?: Array<{
        slot_id: string
        period_index: number
        semester_number: number
        section_name: string
        cohort_label: string
        subject_code: string
        subject_name: string
        faculty_name: string
        assigned_laboratory?: string | null
        room_number: string
      }>
    }
  }>(`/api/v1/timetables/faculty-navigator?day=${encodeURIComponent(activeDay)}&period=${currentPeriod}&department=${encodeURIComponent(dept)}`)

  const labsRes = useLiveResource<{
    success: boolean
    data: Array<{ lab_id: string }>
  }>(`/api/v1/laboratories?department=${encodeURIComponent(dept)}&scope=ALL`)

  const labAvailabilityRes = useLiveResource<{
    success: boolean
    data: { facilities?: Array<{ lab_id: string; status: string }> }
  }>(`/api/v1/availability?type=LABORATORY&day=${encodeURIComponent(activeDay)}&period=${currentPeriod}&department=${encodeURIComponent(dept)}`)

  const myRequestsRes = useLiveResource<{
    success: boolean
    data: Array<{ booking_id: string; status: string }>
  }>('/api/v1/laboratories/my-requests')

  const noticesRes = useLiveResource<{
    success: boolean
    data: Array<{ notification_id: string }>
  }>('/api/v1/notifications?unread=true&limit=10')

  const departmentLabsCount = (labsRes.data?.data || []).length
  const freeLabsNowCount = useMemo(() => {
    const facs = labAvailabilityRes.data?.data?.facilities || []
    return facs.filter((f) => {
      const st = String(f.status || '').toUpperCase()
      return st === 'AVAILABLE' || st === 'PENDING_APPROVAL'
    }).length
  }, [labAvailabilityRes.data])

  const myRequests = useMemo(() => myRequestsRes.data?.data || [], [myRequestsRes.data])
  const unreadCount = (noticesRes.data?.data || []).length
  const pendingRequestsCount = useMemo(
    () => myRequests.filter((b) => String(b.status || '').toUpperCase() === 'PENDING').length,
    [myRequests]
  )
  const approvedBookingsCount = useMemo(
    () => myRequests.filter((b) => ['CONFIRMED', 'APPROVED'].includes(String(b.status || '').toUpperCase())).length,
    [myRequests]
  )

  const activeSemNum = Number(String(semester).replace('SEM_', '')) || (yearNum * 2 - 1)
  const yearSectionLiveEntries = useMemo(() => {
    const entries = yearLiveNavRes.data?.data?.scheduleEntries || []
    return entries.filter((e) => Number(e.semester_number) === activeSemNum || getYearNumberForSem(`SEM_${e.semester_number}`) === yearNum)
  }, [yearLiveNavRes.data, activeSemNum, yearNum])

  const allSlots = useMemo(() => timetableRes.data?.data?.slots || [], [timetableRes.data])
  const todaySlots = useMemo(
    () => allSlots.filter((s) => s.day_of_week === activeDay).sort((a, b) => a.period_index - b.period_index),
    [allSlots, activeDay]
  )
  const activeSlot = useMemo(() => todaySlots.find((s) => s.period_index === currentPeriod) || null, [todaySlots, currentPeriod])
  const nextSlot = useMemo(() => todaySlots.find((s) => s.period_index > currentPeriod) || null, [todaySlots, currentPeriod])
  const todayPracticalCount = useMemo(
    () => todaySlots.filter((s) => s.is_laboratory || s.is_continuous || String(s.subject_name || '').toLowerCase().includes('lab')).length,
    [todaySlots]
  )

  return (
    <div className="space-y-4">
      {/* Common Department & Year Student Portal Banner + Direct Year/Section Selector */}
      <Panel tone="inverse" className="p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/12 text-base font-bold border border-white/20">
              {dept}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-[#55d6dc] text-[#003135] uppercase tracking-wide">
                  {isSharedDeptLogin ? `${dept} Common Student Portal` : 'Student Dashboard'}
                </span>
                <span className="font-mono text-[11px] font-semibold text-[#55d6dc]">
                  {dept}-{semester}-{section}
                </span>
                {user.rollNumber && user.rollNumber !== user.pnr && (
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white/15 text-white">
                    Roll: {user.rollNumber}
                  </span>
                )}
              </div>
              <h2 className="mt-1 text-lg sm:text-xl font-bold text-white tracking-tight">
                {dept} · {yearLabel} Student Hub ({String(semester).replace('SEM_', 'Semester ')} · Sec {section})
              </h2>
              <p className="text-[11px] text-white/80">
                Common academic schedule, live faculty lookup &amp; lab access for all {yearLabel} students in {dept}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('labs')}
              className="px-3.5 py-2 rounded-lg bg-white text-[#003135] text-xs font-bold hover:bg-[#eaf5f4] transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <FlaskConical size={14} />
              Find &amp; Book Lab
            </button>
            <button
              type="button"
              onClick={() => onNavigate('my_timetable')}
              className="px-3.5 py-2 rounded-lg bg-white/15 text-white text-xs font-semibold hover:bg-white/25 transition flex items-center gap-1.5 cursor-pointer"
            >
              <CalendarDays size={14} />
              Full Week Timetable
            </button>
          </div>
        </div>

        <StudentYearSectionSwitcher ctx={ctx} variant="inverse" />
      </Panel>

      {/* 4 Actionable Live KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('my_timetable')}
          className="text-left rounded-2xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] p-3.5 shadow-xs hover:border-[#08747c] transition flex items-center justify-between cursor-pointer"
        >
          <div>
            <span className="block text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Sec {section} Today&apos;s Classes</span>
            <span className="mt-0.5 text-xl font-bold text-[#003135] dark:text-[#55d6dc] block">{todaySlots.length}</span>
            <span className="text-[10px] text-[#7a898c] dark:text-[#8ea5a3]">
              {todaySlots.length - todayPracticalCount} Theory · {todayPracticalCount} Practical
            </span>
          </div>
          <BookOpen size={22} className="text-[#08747c]/50" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('labs')}
          className="text-left rounded-2xl border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/70 dark:bg-[#062c1e]/70 p-3.5 shadow-xs hover:border-emerald-400 transition flex items-center justify-between cursor-pointer"
        >
          <div>
            <span className="block text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">Free {dept} Labs (P{currentPeriod})</span>
            <span className="mt-0.5 text-xl font-bold text-emerald-700 dark:text-emerald-400 block">
              {freeLabsNowCount} <span className="text-xs font-semibold opacity-75">/ {departmentLabsCount}</span>
            </span>
            <span className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80">Open laboratory directory</span>
          </div>
          <FlaskConical size={22} className="text-emerald-500/60" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('bookings')}
          className="text-left rounded-2xl border border-amber-200 dark:border-amber-900/40 bg-amber-50/70 dark:bg-[#38260a]/70 p-3.5 shadow-xs hover:border-amber-400 transition flex items-center justify-between cursor-pointer"
        >
          <div>
            <span className="block text-[11px] font-semibold text-amber-800 dark:text-amber-300">Dept Lab Requests</span>
            <span className="mt-0.5 text-xl font-bold text-amber-700 dark:text-amber-400 block">{pendingRequestsCount} Pending</span>
            <span className="text-[10px] text-amber-800/80 dark:text-amber-300/80">{approvedBookingsCount} Approved / Confirmed</span>
          </div>
          <Clock size={22} className="text-amber-500/60" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('notifications')}
          className="text-left rounded-2xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] p-3.5 shadow-xs hover:border-[#08747c] transition flex items-center justify-between cursor-pointer"
        >
          <div>
            <span className="block text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Department Alerts</span>
            <span className="mt-0.5 text-xl font-bold text-[#003135] dark:text-[#55d6dc] block">{unreadCount}</span>
            <span className="text-[10px] text-[#7a898c] dark:text-[#8ea5a3]">Unread student notices</span>
          </div>
          <Bell size={22} className="text-[#08747c]/50" />
        </button>
      </div>

      {/* Live Now & Next Class Spotlight */}
      <div className="grid gap-3 md:grid-cols-2">
        <Panel className="p-3.5 border-l-4 border-l-[#08747c] border border-[#dce4e3] dark:border-[#124349] bg-[#f4fbfb] dark:bg-[#052a30] rounded-xl flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Sec {section} Running Now (Period P{currentPeriod})
            </span>
            {activeSlot ? (
              <>
                <h4 className="mt-0.5 text-sm font-bold text-[#003135] dark:text-[#e0f2fe] truncate">
                  {activeSlot.subject_code ? `${activeSlot.subject_code} · ` : ''}{activeSlot.subject_name}
                </h4>
                <p className="text-[11px] text-[#526164] dark:text-[#9cb8b5] truncate">
                  {activeSlot.faculty_name} · Room {activeSlot.room_number?.replace(/\s*\(.*\)/, '') || 'Classroom'} ({activeSlot.start_time}–{activeSlot.end_time})
                </p>
              </>
            ) : (
              <p className="mt-0.5 text-xs text-[#647376] dark:text-[#8ea5a3]">
                Free / No scheduled class for Section {section} during Period P{currentPeriod} today.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('faculty_navigator')}
            className="shrink-0 rounded-lg border border-[#c3e2df] dark:border-[#175259] bg-white dark:bg-[#072a2f] px-2.5 py-1.5 text-[11px] font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#ebf7f6] cursor-pointer"
          >
            Faculty Finder
          </button>
        </Panel>

        <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#647376] dark:text-[#8ea5a3]">
              {nextSlot ? `Sec ${section} Up Next (Period P${nextSlot.period_index})` : `Remaining Sec ${section} Schedule Today`}
            </span>
            {nextSlot ? (
              <>
                <h4 className="mt-0.5 text-sm font-bold text-[#003135] dark:text-[#e0f2fe] truncate">
                  {nextSlot.subject_code ? `${nextSlot.subject_code} · ` : ''}{nextSlot.subject_name}
                </h4>
                <p className="text-[11px] text-[#526164] dark:text-[#9cb8b5] truncate">
                  {nextSlot.faculty_name} · Room {nextSlot.room_number?.replace(/\s*\(.*\)/, '') || 'Classroom'} ({nextSlot.start_time}–{nextSlot.end_time})
                </p>
              </>
            ) : (
              <p className="mt-0.5 text-xs text-[#647376] dark:text-[#8ea5a3]">
                No further periods remaining after P{currentPeriod} for Section {section}.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('labs')}
            className="shrink-0 rounded-lg bg-[#024950] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#003135] cursor-pointer"
          >
            Explore Labs
          </button>
        </Panel>
      </div>

      {/* All Sections of Selected Year in Department (Live Snapshot) */}
      <Panel className="p-4 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-3 border-b border-[#e8efee] dark:border-[#124349]">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
            All {dept} {yearLabel} Sections · Period P{currentPeriod} Live ({activeDay})
          </h3>
          <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
            Click any section to view its full schedule
          </span>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {sectionsForSemester.map((secName) => {
            const match = yearSectionLiveEntries.find((e) => String(e.section_name || '').toUpperCase() === secName)
            const isSelected = secName === section
            return (
              <button
                key={secName}
                type="button"
                onClick={() => ctx.updateCohort({ section: secName })}
                className={`text-left p-3 rounded-xl border transition cursor-pointer ${
                  isSelected
                    ? 'border-[#08747c] dark:border-[#55d6dc] bg-[#eef7f6] dark:bg-[#063b41] ring-1 ring-[#08747c]/30'
                    : 'border-[#e3e9e8] dark:border-[#124349] bg-[#fafcfb] dark:bg-[#042024] hover:border-[#08747c]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#08747c] text-white">
                    Section {secName}
                  </span>
                  <span className="text-[10px] font-semibold text-[#647376] dark:text-[#8ea5a3]">
                    {match ? `Room ${String(match.room_number || '').replace(/\s*\(.*\)/, '')}` : 'Free / Library'}
                  </span>
                </div>
                {match ? (
                  <>
                    <p className="mt-1.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">{match.subject_name}</p>
                    <span className="text-[10px] text-[#647376] dark:text-[#8ea5a3] block truncate">{match.faculty_name}</span>
                  </>
                ) : (
                  <p className="mt-1.5 text-[11px] text-[#7a898c] dark:text-[#8ea5a3]">No live class scheduled at P{currentPeriod}</p>
                )}
              </button>
            )
          })}
        </div>
      </Panel>

      {/* Today's Focused Period Timeline for Active Section */}
      <Panel className="p-4 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
        <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-[#e8efee] dark:border-[#124349]">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc] flex items-center gap-1.5">
            <Clock size={14} />
            {dept} {yearLabel} · Section {section} Class Timeline ({activeDay})
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('my_timetable')}
            className="text-[11px] font-semibold text-[#08747c] dark:text-[#55d6dc] hover:underline cursor-pointer"
          >
            Full Week &amp; Subjects →
          </button>
        </div>

        {todaySlots.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#7a898c]">
            No published classes scheduled for {dept} {yearLabel} Section {section} on {activeDay}. Switch section above or check another day.
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {todaySlots.map((slot) => {
              const isLive = slot.period_index === currentPeriod
              const isPast = slot.period_index < currentPeriod
              return (
                <div
                  key={slot.slot_id}
                  className={`p-3 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                    isLive
                      ? 'border-[#08747c] dark:border-[#55d6dc] bg-[#eef7f6] dark:bg-[#063b41] ring-1 ring-[#08747c]/30 shadow-xs'
                      : isPast
                        ? 'border-[#e8efee] dark:border-[#124349] bg-white/60 dark:bg-[#042024]/60 opacity-75'
                        : 'border-[#e8efee] dark:border-[#124349] bg-[#fbfdfc] dark:bg-[#042024]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                      isLive ? 'bg-[#08747c] text-white' : 'bg-[#edf2f1] dark:bg-[#072d32] text-[#076970] dark:text-[#55d6dc]'
                    }`}>
                      P{slot.period_index}
                    </span>
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">
                        {slot.subject_name}
                      </h4>
                      <span className="text-[10px] text-[#647376] dark:text-[#8ea5a3] truncate block">
                        {slot.faculty_name} · {slot.room_number?.replace(/\s*\(.*\)/, '') || 'Room'}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {isLive ? (
                      <span className="inline-flex items-center gap-1 text-[9px] font-bold text-[#1b6d53] dark:text-[#45c39c] uppercase">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#1b6d53] animate-pulse" />
                        Active
                      </span>
                    ) : (
                      <span className="text-[10px] font-mono text-[#7a898c]">{slot.start_time}</span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Panel>
    </div>
  )
}

export function StudentAcademicView({
  user,
  clockState,
  onNavigate,
}: {
  user: BackendUser
  clockState: ScheduleState
  onNavigate?: (s: AcademicScreen) => void
}) {
  const ctx = useStudentCohortContext(user)
  const { dept, semester, section, yearLabel } = ctx
  const [selectedDay, setSelectedDay] = useState<string>('ALL_WEEK')
  const [courseFilter, setCourseFilter] = useState<'ALL' | 'THEORY' | 'PRACTICAL'>('ALL')
  const [subjectSearch, setSubjectSearch] = useState('')

  const timetableRes = useLiveResource<{
    success: boolean
    data: {
      section?: { section_id?: string; department_id?: string; semester_id?: string; section_name?: string }
      slots?: Array<any>
    } | null
  }>(`/api/v1/timetables/section?department=${encodeURIComponent(dept)}&semester=${encodeURIComponent(semester)}&section=${encodeURIComponent(section)}`)

  const rawSlots = timetableRes.data?.data?.slots || []

  const subjectsMap = useMemo(() => {
    const map = new Map<string, { code: string; name: string; type: string; faculty: string; periodsCount: number }>()
    rawSlots.forEach((s: any) => {
      if (!s.subject_code) return
      const isPractical = Boolean(s.is_laboratory || s.is_continuous || String(s.course_type || '').toUpperCase() === 'LAB')
      const existing = map.get(s.subject_code)
      if (!existing) {
        map.set(s.subject_code, {
          code: s.subject_code,
          name: s.subject_name || s.subject_code,
          type: isPractical ? 'PRACTICAL' : 'THEORY',
          faculty: s.faculty_name || 'Assigned Faculty',
          periodsCount: 1,
        })
      } else {
        existing.periodsCount += 1
      }
    })
    return Array.from(map.values())
  }, [rawSlots])

  const filteredSubjects = useMemo(() => {
    const q = subjectSearch.trim().toLowerCase()
    return subjectsMap.filter((sub) => {
      if (courseFilter !== 'ALL' && sub.type !== courseFilter) return false
      if (q && !`${sub.code} ${sub.name} ${sub.faculty}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [subjectsMap, courseFilter, subjectSearch])

  const theoryPeriods = useMemo(
    () => rawSlots.filter((s: any) => !(s.is_laboratory || s.is_continuous)).length,
    [rawSlots]
  )
  const practicalPeriods = rawSlots.length - theoryPeriods

  const filteredDaySlots = useMemo(() => {
    const q = subjectSearch.trim().toLowerCase()
    return rawSlots
      .filter((s: any) => {
        if (selectedDay !== 'ALL_WEEK' && s.day_of_week !== selectedDay) return false
        const isLab = Boolean(s.is_laboratory || s.is_continuous)
        if (courseFilter === 'PRACTICAL' && !isLab) return false
        if (courseFilter === 'THEORY' && isLab) return false
        if (q && !`${s.subject_code || ''} ${s.subject_name || ''} ${s.faculty_name || ''}`.toLowerCase().includes(q)) return false
        return true
      })
      .sort((a: any, b: any) => Number(a.period_index || 1) - Number(b.period_index || 1))
  }, [rawSlots, selectedDay, courseFilter, subjectSearch])

  const slotRecords: AcademicRecord[] = useMemo(
    () =>
      filteredDaySlots.map((s: any, idx: number) => ({
        id: String(s.slot_id || idx),
        title: String(s.subject_name || s.subject_code || 'Class Session'),
        subtitle: `${s.faculty_name || 'Faculty'} · Room ${s.room_number || s.room_id || '-'}`,
        status: s.is_laboratory ? 'LAB' : 'THEORY',
        meta: { ...s, department_id: dept, semester_id: semester, section_name: section },
      })),
    [filteredDaySlots, dept, semester, section]
  )

  return (
    <div className="space-y-4">
      {/* Common Department, Year & Section Schedule Switcher Header */}
      <Panel className="p-3.5 sm:p-4 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
              Common Department &amp; Year Timetable
            </span>
            <h3 className="text-sm font-bold text-[#003135] dark:text-[#e0f2fe]">
              {dept} · {yearLabel} · {String(semester).replace('SEM_', 'Semester ')} · Section {section}
            </h3>
            <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
              {rawSlots.length} Weekly Hours ({theoryPeriods} Theory + {practicalPeriods} Practical) · {subjectsMap.length} Courses
            </p>
          </div>
          {onNavigate && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('faculty_navigator')}
                className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1.5 text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#ebf7f6] cursor-pointer"
              >
                <UserCheck size={13} />
                Faculty Navigator
              </button>
              <button
                type="button"
                onClick={() => onNavigate('labs')}
                className="inline-flex items-center gap-1 rounded-lg bg-[#024950] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#003135] cursor-pointer"
              >
                <FlaskConical size={13} />
                Book Practical Lab
              </button>
            </div>
          )}
        </div>

        <StudentYearSectionSwitcher ctx={ctx} variant="surface" />
      </Panel>

      {/* Single Interactive Schedule & Subject Filter Toolbar */}
      <Panel className="p-3 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['ALL_WEEK', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setSelectedDay(d)}
              className={`h-8 rounded-lg px-2.5 text-[11px] font-bold transition cursor-pointer ${
                selectedDay === d
                  ? 'bg-[#08747c] text-white shadow-xs'
                  : 'bg-[#f4f7f6] dark:bg-[#072a2f] text-[#526164] dark:text-[#8ea5a3] hover:text-[#003135]'
              }`}
            >
              {d === 'ALL_WEEK' ? 'Full Week' : d.slice(0, 3)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-48 sm:w-56">
            <Search size={13} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-[#758386]" />
            <input
              value={subjectSearch}
              onChange={(e) => setSubjectSearch(e.target.value)}
              placeholder="Filter subject or faculty..."
              className="h-8 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-8 pr-2.5 text-xs outline-none focus:border-[#08747c]"
            />
          </div>
          <select
            aria-label="Filter course type"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value as any)}
            className="h-8 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
          >
            <option value="ALL">Theory &amp; Practical</option>
            <option value="THEORY">Theory Only</option>
            <option value="PRACTICAL">Practical / Labs Only</option>
          </select>
        </div>
      </Panel>

      {/* Registered Subjects & Faculty */}
      {filteredSubjects.length > 0 && (
        <Panel className="p-4 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
            {yearLabel} Section {section} Courses &amp; Faculty ({filteredSubjects.length})
          </h3>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {filteredSubjects.map((sub) => (
              <div key={sub.code} className="p-2.5 rounded-lg border border-[#e3e9e8] dark:border-[#124349] bg-[#f9fbfb] dark:bg-[#042024] flex flex-col justify-between gap-1.5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc]">{sub.code}</span>
                    <div className="flex items-center gap-1">
                      <span className="font-mono text-[9px] text-[#647376] dark:text-[#8ea5a3]">{sub.periodsCount}p/wk</span>
                      <span className={`font-mono text-[9px] font-bold px-1.5 py-0.5 rounded ${
                        sub.type === 'PRACTICAL'
                          ? 'bg-purple-100 dark:bg-purple-900/40 text-purple-800 dark:text-purple-300'
                          : 'bg-[#ebf7f6] dark:bg-[#07363d] text-[#003135] dark:text-[#55d6dc]'
                      }`}>
                        {sub.type}
                      </span>
                    </div>
                  </div>
                  <p className="mt-0.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">{sub.name}</p>
                  <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3] block truncate">Faculty: {sub.faculty}</span>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {selectedDay !== 'ALL_WEEK' ? (
        <Panel className="p-4 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl space-y-2.5">
          <div className="flex items-center justify-between pb-2 border-b border-[#edf2f1] dark:border-[#124349]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
              {selectedDay} Schedule ({filteredDaySlots.length} Sessions)
            </h3>
            <button
              type="button"
              onClick={() => setSelectedDay('ALL_WEEK')}
              className="text-[11px] font-semibold text-[#08747c] hover:underline cursor-pointer"
            >
              Show Full Week Matrix
            </button>
          </div>
          {filteredDaySlots.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#7a898c]">
              No matching sessions scheduled on {selectedDay}.
            </div>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredDaySlots.map((s: any, i: number) => (
                <div
                  key={s.slot_id || i}
                  className={`p-3 rounded-xl border ${
                    s.period_index === clockState.period && s.day_of_week === (clockState.day === 'SUNDAY' ? 'MONDAY' : clockState.day)
                      ? 'border-[#08747c] bg-[#eef7f6] dark:bg-[#063b41]'
                      : 'border-[#e3e9e8] dark:border-[#124349] bg-[#fafcfb] dark:bg-[#042024]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#08747c] text-white">
                      Period P{s.period_index}
                    </span>
                    <span className="font-mono text-[10px] text-[#647376] dark:text-[#8ea5a3]">
                      {s.start_time} – {s.end_time}
                    </span>
                  </div>
                  <h4 className="mt-1.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe]">
                    {s.subject_code ? `${s.subject_code} · ` : ''}{s.subject_name}
                  </h4>
                  <p className="mt-0.5 text-[11px] text-[#526164] dark:text-[#9cb8b5]">
                    {s.faculty_name} · Room {s.room_number || s.room_id || '-'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Panel>
      ) : (
        <TimetableMasterView
          records={slotRecords}
          canDelete={false}
          activePeriod={clockState.period}
          department={dept}
          semester={semester}
          section={section}
        />
      )}
    </div>
  )
}

export function FacultyScheduleView({
  user,
  clockState,
}: {
  user: BackendUser
  clockState: ScheduleState
}) {
  const dept = user.departmentId || 'CSE'
  const workloadRes = useLiveResource<{ success?: boolean; data?: Array<any> }>(
    `/api/v1/timetables/faculty-workload?department=${encodeURIComponent(dept)}`
  )
  const matchedProfile = useMemo(() => {
    const list = workloadRes.data?.data || []
    return list.find(
      (w: any) =>
        (user.pnr && String(w.staff_id) === String(user.pnr)) ||
        (user.fullName && String(w.full_name || '').toLowerCase() === user.fullName.toLowerCase())
    )
  }, [workloadRes.data, user])

  const resolvedStaffId = matchedProfile?.staff_id || user.pnr || user.userId
  const staffTimetableRes = useLiveResource<{ success?: boolean; data?: { slots?: Array<any> } }>(
    resolvedStaffId ? `/api/v1/staff/faculty/${encodeURIComponent(resolvedStaffId)}/timetable` : null
  )
  const rawSlots = staffTimetableRes.data?.data?.slots || []

  const slotRecords: AcademicRecord[] = useMemo(
    () =>
      rawSlots.map((s: any, idx: number) => ({
        id: String(s.slot_id || idx),
        title: String(s.subject_name || s.subject_code || 'Assigned Class'),
        subtitle: `${s.department_id || dept} · Sem ${s.semester_number || ''} Sec ${s.section_name || ''} · Room ${s.room_number || s.room_id || '-'}`,
        status: s.is_laboratory ? 'LAB' : 'THEORY',
        meta: { ...s, department_id: s.department_id || dept },
      })),
    [rawSlots, dept]
  )

  return (
    <div className="space-y-4">
      <Panel className="p-4 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-bold uppercase text-[#08747c] dark:text-[#55d6dc]">Assigned Faculty Schedule</span>
          <h3 className="text-sm font-bold text-[#003135] dark:text-[#e0f2fe]">{user.fullName} ({resolvedStaffId})</h3>
          <p className="text-xs text-[#647376] dark:text-[#8ea5a3]">
            {dept} Department · {matchedProfile?.total_periods_per_week ?? rawSlots.length} Assigned Periods / Week
          </p>
        </div>
        <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
          {rawSlots.length} Weekly Sessions
        </span>
      </Panel>

      <TimetableMasterView
        records={slotRecords}
        canDelete={false}
        activePeriod={clockState.period}
        department={dept}
      />
    </div>
  )
}

export function LabTimetableView({
  user,
  clockState,
  allowEdit = false,
  forcedDept,
  onAddSlot,
  onNavigate,
}: {
  user: BackendUser
  clockState: ScheduleState
  allowEdit?: boolean
  forcedDept?: string
  onAddSlot?: (prefill: Record<string, string>) => void
  onNavigate?: (s: AcademicScreen) => void
}) {
  const dept = (forcedDept || user.departmentId || 'CSE').toUpperCase()
  const isCustodian = user.role === 'NON_TEACHING_STAFF'
  const [labScope, setLabScope] = useState<'MY_LABS' | 'ALL'>(() => (isCustodian ? 'MY_LABS' : 'ALL'))
  const [selectedLabId, setSelectedLabId] = useState<string>('')

  const myLabsRes = useLiveResource<{
    success?: boolean
    data?: Array<{ lab_id: string; name: string; room_id?: string; room_number?: string; department_id?: string; incharge_name?: string; capacity?: number }>
  }>(isCustodian ? '/api/v1/laboratories?scope=MY_LABS' : null)

  const allLabsRes = useLiveResource<{
    success?: boolean
    data?: Array<{ lab_id: string; name: string; room_id?: string; room_number?: string; department_id?: string; incharge_name?: string; capacity?: number }>
  }>(`/api/v1/laboratories?scope=ALL&department=${encodeURIComponent(dept)}`)

  const myLabs = myLabsRes.data?.data || []
  const deptLabs = allLabsRes.data?.data || []
  const activeLabList = useMemo(() => {
    if (isCustodian && labScope === 'MY_LABS' && myLabs.length > 0) return myLabs
    return deptLabs.length > 0 ? deptLabs : myLabs
  }, [isCustodian, labScope, myLabs, deptLabs])

  useEffect(() => {
    if (activeLabList.length === 0) {
      setSelectedLabId('')
      return
    }
    if (!selectedLabId || !activeLabList.some((l) => l.lab_id === selectedLabId)) {
      setSelectedLabId(activeLabList[0].lab_id)
    }
  }, [activeLabList, selectedLabId])

  const scheduleRes = useLiveResource<{
    success?: boolean
    data?: {
      laboratory?: {
        lab_id: string
        name: string
        room_id?: string
        room_number?: string
        department_id?: string
        capacity?: number
        incharge_name?: string
        equipment_details?: string
      }
      slots?: Array<any>
      bookings?: Array<{
        booking_id: string
        title: string
        booking_type?: string
        booking_date: string
        day_of_week: string
        period_index: number
        start_time?: string
        end_time?: string
        coordinator_name?: string
        status: string
      }>
    }
  }>(selectedLabId ? `/api/v1/laboratories/${encodeURIComponent(selectedLabId)}/schedule` : null)

  const activeLab = scheduleRes.data?.data?.laboratory || activeLabList.find((l) => l.lab_id === selectedLabId) || null
  const rawSlots = scheduleRes.data?.data?.slots || []
  const labBookings = scheduleRes.data?.data?.bookings || []

  const slotRecords: AcademicRecord[] = useMemo(() => {
    const regularRecords: AcademicRecord[] = rawSlots.map((s: any, idx: number) => ({
      id: String(s.slot_id || idx),
      title: String(s.subject_name || s.subject_code || 'Assigned Lab Class'),
      subtitle: `${s.department_id || s.section_dept || dept} · Sem ${s.semester_number || ''} Sec ${s.section_name || ''} · ${s.faculty_name || s.faculty_incharge_name || 'Faculty'}`,
      status: 'LAB',
      meta: {
        ...s,
        is_laboratory: 1,
        lab_id: s.lab_id || selectedLabId,
        lab_name: activeLab?.name || s.lab_name,
        room_id: s.room_id || activeLab?.room_id || '',
        department_id: s.department_id || s.section_dept || dept,
      },
    }))

    const bookingRecords = mapBookingsToTimetableRecords(labBookings, {
      roomLabel: activeLab?.room_number || activeLab?.room_id || selectedLabId,
      labId: selectedLabId,
      labName: activeLab?.name,
      isLab: true,
    })

    return [...regularRecords, ...bookingRecords]
  }, [rawSlots, labBookings, dept, selectedLabId, activeLab])

  const confirmedBookingsCount = labBookings.filter((b: any) =>
    ['CONFIRMED', 'APPROVED'].includes(String(b.status || '').toUpperCase())
  ).length

  return (
    <div className="space-y-4">
      <Panel className="p-4 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl space-y-3 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
                {activeLab?.department_id || dept} · {activeLab?.room_number || activeLab?.room_id || 'Laboratory'}
              </span>
              <span className="text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">
                Custodian: {activeLab?.incharge_name || 'Department Lab In-Charge'} · {activeLab?.capacity || 60} Seats
              </span>
            </div>
            <h3 className="mt-1 text-base font-bold text-[#003135] dark:text-[#e0f2fe]">
              {activeLab?.name || 'Select a Laboratory'} — Assigned Classes &amp; Bookings Timetable
            </h3>
            <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
              {rawSlots.length} Regular Weekly Lab Periods · {confirmedBookingsCount} Confirmed Extra Bookings Reflected in Grid
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isCustodian && (
              <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-0.5">
                <button
                  type="button"
                  onClick={() => setLabScope('MY_LABS')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    labScope === 'MY_LABS' ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs' : 'text-[#647376] dark:text-[#8ea5a3]'
                  }`}
                >
                  My Custody Labs ({myLabs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLabScope('ALL')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    labScope === 'ALL' ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs' : 'text-[#647376] dark:text-[#8ea5a3]'
                  }`}
                >
                  All {dept} Labs ({deptLabs.length})
                </button>
              </div>
            )}

            <select
              aria-label="Select particular laboratory"
              value={selectedLabId}
              onChange={(e) => setSelectedLabId(e.target.value)}
              className="h-9 min-w-[220px] rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
            >
              {activeLabList.length === 0 ? (
                <option value="">No laboratories available</option>
              ) : (
                activeLabList.map((l) => (
                  <option key={l.lab_id} value={l.lab_id}>
                    {l.name} ({l.room_number || l.room_id || l.department_id})
                  </option>
                ))
              )}
            </select>

            {allowEdit && onAddSlot && selectedLabId && (
              <button
                type="button"
                onClick={() =>
                  onAddSlot({
                    is_laboratory: 'true',
                    lab_id: selectedLabId,
                    room_id: activeLab?.room_id || '',
                  })
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#024950] px-3 text-xs font-semibold text-white hover:bg-[#003135] cursor-pointer"
              >
                <Plus size={14} />
                Add Lab Class Slot
              </button>
            )}

            {isCustodian && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('labs')}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] px-2.5 text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#f5f7f6] cursor-pointer"
              >
                <AlertTriangle size={13} />
                Maintenance &amp; Faults
              </button>
            )}
          </div>
        </div>
      </Panel>

      {scheduleRes.loading && !scheduleRes.data ? (
        <LoadingSkeleton />
      ) : (
        <TimetableMasterView
          records={slotRecords}
          canDelete={allowEdit}
          activePeriod={clockState.period}
          department={activeLab?.department_id || dept}
          onAddSlot={
            allowEdit && onAddSlot && selectedLabId
              ? (cell) =>
                  onAddSlot({
                    ...cell,
                    is_laboratory: 'true',
                    lab_id: selectedLabId,
                    room_id: activeLab?.room_id || '',
                  })
              : undefined
          }
        />
      )}

      {/* Booked / Extra Practical Reservations in this Lab */}
      <Panel className="p-4 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl space-y-2.5">
        <div className="flex items-center justify-between border-b border-[#edf2f1] dark:border-[#124349] pb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
            Scheduled Extra Bookings &amp; Workshops for {activeLab?.name || 'Selected Lab'} ({labBookings.length})
          </h4>
        </div>
        {labBookings.length === 0 ? (
          <p className="text-xs text-[#7a898c] py-2">
            No extra workshops, seminars, or special practical bookings currently scheduled in this laboratory.
          </p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {labBookings.map((b) => (
              <div
                key={b.booking_id}
                className="p-3 rounded-xl border border-[#e3e9e8] dark:border-[#124349] bg-[#fafcfb] dark:bg-[#042024] flex flex-col justify-between gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                    {b.booking_date} ({String(b.day_of_week || '').slice(0, 3)}) · P{b.period_index}
                  </span>
                  <span
                    className={`font-mono text-[9px] font-bold px-1.5 py-0.5 rounded ${
                      String(b.status).toUpperCase() === 'PENDING'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                    }`}
                  >
                    {b.status}
                  </span>
                </div>
                <p className="text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">{b.title}</p>
                <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3] truncate">
                  {b.coordinator_name || 'Department Coordinator'} · {b.booking_type || 'PRACTICAL'}
                </span>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  )
}

export function LiveTimetableStudioView({
  user,
  clockState,
  onAddSlot,
  onNavigate,
}: {
  user: BackendUser
  clockState: ScheduleState
  onAddSlot: (prefill: Record<string, string>) => void
  onNavigate: (s: AcademicScreen) => void
}) {
  const { isGlobal, allowedDepts, defaultDept, canGovernDept } = useRoleScopeDepts(user)
  const singleDeptMode = !isGlobal && user.role !== 'DEAN'
  const [studioMode, setStudioMode] = useState<'section' | 'faculty' | 'classroom' | 'lab'>('section')
  const [department, setDepartment] = useState<string>(() => defaultDept || 'CSE')
  const [semester, setSemester] = useState<string>('SEM_3')
  const [section, setSection] = useState<string>('A')
  const [selectedStaffId, setSelectedStaffId] = useState<string>('')
  const [selectedRoomId, setSelectedRoomId] = useState<string>('')

  useEffect(() => {
    if (singleDeptMode && defaultDept && department !== defaultDept) {
      setDepartment(defaultDept)
    } else if (!isGlobal && allowedDepts && !allowedDepts.has(department) && defaultDept) {
      setDepartment(defaultDept)
    }
  }, [singleDeptMode, isGlobal, allowedDepts, defaultDept, department])

  const canEdit =
    ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR'].includes(user.role) && canGovernDept(department)

  // Section schedule
  const sectionRes = useLiveResource<{
    success?: boolean
    data?: {
      section?: { section_id?: string; default_room_id?: string | null; default_room_number?: string | null }
      version?: { version_id?: string; version_number?: number; academic_session?: string } | null
      slots?: Array<any>
    } | null
  }>(
    studioMode === 'section'
      ? `/api/v1/timetables/section?department=${encodeURIComponent(department)}&semester=${encodeURIComponent(semester)}&section=${encodeURIComponent(section)}`
      : null
  )

  // Department faculty directory for Faculty Timetable mode
  const facultyRes = useLiveResource<{
    success?: boolean
    data?: Array<{ staff_id: string; full_name: string; designation?: string; department_id?: string }>
  }>(
    studioMode === 'faculty'
      ? `/api/v1/staff?category=TEACHING&department=${encodeURIComponent(department)}`
      : null
  )

  const facultyList = useMemo(() => facultyRes.data?.data || [], [facultyRes.data])
  useEffect(() => {
    if (studioMode !== 'faculty') return
    if (facultyList.length === 0) {
      setSelectedStaffId('')
      return
    }
    if (!selectedStaffId || !facultyList.some((f) => f.staff_id === selectedStaffId)) {
      setSelectedStaffId(facultyList[0].staff_id)
    }
  }, [studioMode, facultyList, selectedStaffId])

  const facultyTimetableRes = useLiveResource<{
    success?: boolean
    data?: {
      faculty?: { staff_id: string; full_name: string; designation?: string; department_id?: string }
      slots?: Array<any>
    }
  }>(
    studioMode === 'faculty' && selectedStaffId
      ? `/api/v1/staff/faculty/${encodeURIComponent(selectedStaffId)}/timetable`
      : null
  )

  const sectionRecords: AcademicRecord[] = useMemo(() => {
    const raw = sectionRes.data?.data?.slots || []
    return raw.map((s: any, idx: number) => ({
      id: String(s.slot_id || idx),
      title: String(s.subject_name || s.subject_code || 'Scheduled Class'),
      subtitle: `${s.faculty_name || 'Faculty'} · ${s.is_laboratory && s.lab_name ? s.lab_name : `Room ${s.room_number || s.room_id || '-'}`}`,
      status: s.is_laboratory ? 'LAB' : 'THEORY',
      meta: {
        ...s,
        faculty_id: s.faculty_id || s.staff_id,
        department_id: s.department_id || department,
        semester_id: s.semester_id || semester,
        section_name: s.section_name || section,
      },
    }))
  }, [sectionRes.data, department, semester, section])

  const facultyRecords: AcademicRecord[] = useMemo(() => {
    const raw = facultyTimetableRes.data?.data?.slots || []
    return raw.map((s: any, idx: number) => ({
      id: String(s.slot_id || idx),
      title: String(s.subject_name || s.subject_code || 'Assigned Class'),
      subtitle: `${s.department_id || s.section_dept || department} · Sem ${s.semester_number || ''} Sec ${s.section_name || ''} · Room ${s.room_number || s.room_id || '-'}`,
      status: s.is_laboratory ? 'LAB' : 'THEORY',
      meta: {
        ...s,
        faculty_id: s.faculty_id || selectedStaffId,
        department_id: s.department_id || s.section_dept || department,
      },
    }))
  }, [facultyTimetableRes.data, selectedStaffId, department])

  // Campus classrooms, seminar halls & rooms directory (supports cross-branch & multi-semester room allocation)
  const roomsListRes = useLiveResource<{
    data?: {
      facilities?: Array<{
        room_id: string
        room_number?: string
        name?: string
        facility_type?: string
        capacity?: number
        department_id?: string
        equipment_details?: string
        assigned_sections?: Array<{
          section_id: string
          department_id: string
          semester_id: string
          semester_number?: number
          section_name: string
        }>
      }>
    }
  }>(
    studioMode === 'classroom' || (studioMode === 'section' && canEdit)
      ? '/api/v1/availability?facilityType=ALL'
      : null
  )

  const { classroomList, deptPrimaryRooms, otherCampusRooms } = useMemo(() => {
    const all = roomsListRes.data?.data?.facilities || []
    const nonLab = all.filter((f) => String(f.facility_type || '').toUpperCase() !== 'LABORATORY')
    const pool = nonLab.length > 0 ? nonLab : all
    const isPriorityRoom = (f: typeof pool[number]) => {
      const owner = String(f.department_id || '').toUpperCase()
      const notes = String(f.equipment_details || '').toUpperCase()
      if (owner === department) return true
      if (notes.includes(department)) return true
      if (department === 'AIDS' && owner === 'AIML') return true
      if (department === 'CYBER' && (owner === 'CSE' || owner === 'IT')) return true
      if (department === 'IT' && String(f.room_number || '').toUpperCase() === '6-S-10') return true
      return false
    }
    const primary = pool
      .filter(isPriorityRoom)
      .sort((a, b) => String(a.room_number || a.room_id).localeCompare(String(b.room_number || b.room_id)))
    const others = pool
      .filter((f) => !isPriorityRoom(f))
      .sort((a, b) =>
        `${a.department_id || ''}-${a.room_number || a.room_id}`.localeCompare(
          `${b.department_id || ''}-${b.room_number || b.room_id}`
        )
      )
    return {
      classroomList: [...primary, ...others],
      deptPrimaryRooms: primary,
      otherCampusRooms: others,
    }
  }, [roomsListRes.data, department])

  const renderRoomOptions = (includeType: boolean) => {
    const fmt = (r: typeof classroomList[number], prefix = '') => {
      const allocs = (r.assigned_sections || [])
        .map((s) => `${s.department_id} S${s.semester_number || s.semester_id.replace('SEM_', '')}-${s.section_name}`)
        .join(', ')
      const base = includeType
        ? `${r.room_number || r.name || r.room_id} · ${String(r.facility_type || 'CLASSROOM').replaceAll('_', ' ')} (${r.capacity || 66} seats)`
        : `${r.room_number || r.room_id} (${r.capacity || 66})`
      return `${prefix}${base}${allocs ? ` · ${includeType ? `[${allocs}]` : allocs}` : ''}`
    }
    return (
      <>
        {deptPrimaryRooms.length > 0 && (
          <optgroup label={`${department} & Shared Rooms`}>
            {deptPrimaryRooms.map((r) => (
              <option key={r.room_id} value={r.room_id}>{fmt(r)}</option>
            ))}
          </optgroup>
        )}
        {otherCampusRooms.length > 0 && (
          <optgroup label="Other Campus Blocks (Shared / Cross-Semester)">
            {otherCampusRooms.map((r) => (
              <option key={r.room_id} value={r.room_id}>{fmt(r, `[${r.department_id || 'CAMPUS'}] `)}</option>
            ))}
          </optgroup>
        )}
      </>
    )
  }

  useEffect(() => {
    if (studioMode !== 'classroom') return
    if (classroomList.length === 0) {
      setSelectedRoomId('')
      return
    }
    if (!selectedRoomId || !classroomList.some((r) => r.room_id === selectedRoomId)) {
      setSelectedRoomId(classroomList[0].room_id)
    }
  }, [studioMode, classroomList, selectedRoomId])

  const activeClassroom = useMemo(
    () => classroomList.find((r) => r.room_id === selectedRoomId) || null,
    [classroomList, selectedRoomId]
  )

  const classroomWeeklyRes = useLiveResource<{
    data?: {
      facility?: { room_id: string; lab_id?: string | null; name?: string; room_number?: string; facility_type?: string; capacity?: number }
      grid?: Record<string, Record<number, { period_index: number; status: string; slot?: any; booking?: any }>>
    }
  }>(
    studioMode === 'classroom' && selectedRoomId
      ? `/api/v1/availability/facility/${encodeURIComponent(selectedRoomId)}/weekly`
      : null
  )

  const classroomRecords: AcademicRecord[] = useMemo(() => {
    const grid = classroomWeeklyRes.data?.data?.grid || {}
    const fac = classroomWeeklyRes.data?.data?.facility
    const roomLabel = fac?.room_number || activeClassroom?.room_number || selectedRoomId
    const regularList: AcademicRecord[] = []
    const bookingRows: any[] = []

    ACADEMIC_DAYS.forEach((day) => {
      const dayRow = grid[day] || {}
      ;[1, 2, 3, 4, 5, 6, 7].forEach((p) => {
        const cell = dayRow[p]
        if (!cell) return
        if (cell.status === 'OCCUPIED' && cell.slot) {
          const s = cell.slot
          regularList.push({
            id: String(s.slot_id || `${day}-${p}`),
            title: String(s.subject_name || s.subject_code || 'Assigned Class'),
            subtitle: `${s.sec_dept || s.department_id || department} · Sem ${s.semester_number || ''} Sec ${s.section_name || ''} · ${s.faculty_name || 'Faculty'}`,
            status: s.is_laboratory ? 'LAB' : 'THEORY',
            meta: {
              ...s,
              day_of_week: day,
              period_index: p,
              room_id: s.room_id || selectedRoomId,
              room_number: roomLabel,
              department_id: s.department_id || s.sec_dept || department,
            },
          })
        } else if ((cell.status === 'EVENT' || cell.status === 'RESERVED') && cell.booking) {
          bookingRows.push({
            ...cell.booking,
            day_of_week: cell.booking.day_of_week || day,
            period_index: cell.booking.period_index || p,
            status: cell.booking.status || 'CONFIRMED',
          })
        }
      })
    })

    const extraBookingRecords = mapBookingsToTimetableRecords(bookingRows, {
      roomLabel,
      isLab: false,
    })

    return [...regularList, ...extraBookingRecords]
  }, [classroomWeeklyRes.data, activeClassroom, selectedRoomId, department])

  return (
    <div className="space-y-4">
      <Panel className="p-4 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl space-y-3.5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap rounded-xl border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1 w-fit">
            {[
              { id: 'section' as const, label: 'Class / Section Timetable' },
              { id: 'faculty' as const, label: 'Faculty Timetable' },
              { id: 'classroom' as const, label: 'Assigned Classrooms & Halls' },
              { id: 'lab' as const, label: 'Particular Lab Timetable' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStudioMode(t.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  studioMode === t.id
                    ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                    : 'text-[#647376] dark:text-[#8ea5a3] hover:text-[#003135]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Timetable target department"
              value={department}
              disabled={singleDeptMode}
              onChange={(e) => setDepartment(e.target.value)}
              className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none disabled:opacity-75"
            >
              <DepartmentOptions includeValue={department} allowedDepts={allowedDepts} />
            </select>

            <button
              type="button"
              onClick={() => onNavigate('ingestion')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-3 text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#ebf7f6] cursor-pointer"
            >
              <FileUp size={13} />
              Upload Spreadsheet / PDF
            </button>
          </div>
        </div>

        {studioMode === 'section' && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-[#edf2f1] dark:border-[#124349]">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Select year and semester"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
              >
                {['SEM_1', 'SEM_2', 'SEM_3', 'SEM_4', 'SEM_5', 'SEM_6', 'SEM_7', 'SEM_8'].map((sem) => (
                  <option key={sem} value={sem}>
                    {ACADEMIC_YEAR_META[getYearNumberForSem(sem)]?.label || ''} · {sem.replace('SEM_', 'Sem ')}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-0.5">
                {['ALL', 'A', 'B', 'C', 'D'].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setSection(sec)}
                    className={`rounded-md px-2.5 py-1 font-mono text-xs font-bold transition cursor-pointer ${
                      section === sec
                        ? 'bg-[#08747c] text-white shadow-xs'
                        : 'text-[#526164] dark:text-[#8ea5a3] hover:text-[#003135]'
                    }`}
                  >
                    {sec === 'ALL' ? 'All Sections' : `Sec ${sec}`}
                  </button>
                ))}
              </div>
            </div>

            {canEdit && (
              <div className="flex flex-wrap items-center gap-2">
                {section !== 'ALL' && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#526164] dark:text-[#8ea5a3]">
                    <span>Home Room:</span>
                    <select
                      aria-label="Assign default classroom to section"
                      value={sectionRes.data?.data?.section?.default_room_id || ''}
                      onChange={async (e) => {
                        const secId = `${department}-${semester}-${section}`
                        const roomId = e.target.value
                        try {
                          const resp = await backendFetch(`/api/v1/departments/sections/${encodeURIComponent(secId)}/room`, {
                            method: 'PATCH',
                            body: JSON.stringify({ roomId }),
                          })
                          const json = (await resp.json().catch(() => ({}))) as any
                          if (!resp.ok || !json?.success) throw new Error(json?.message || 'Failed to assign room')
                          window.dispatchEvent(new CustomEvent('gmritdu:toast', { detail: { message: json.message || 'Section room updated.', type: 'success' } }))
                          window.dispatchEvent(new Event('gmritdu:data-change'))
                          sectionRes.retry()
                        } catch (err: any) {
                          window.dispatchEvent(new CustomEvent('gmritdu:toast', { detail: { message: err?.message || 'Unable to assign room', type: 'error' } }))
                        }
                      }}
                      className="h-9 max-w-[230px] rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
                    >
                      <option value="">Unassigned Room</option>
                      {renderRoomOptions(false)}
                    </select>
                  </label>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onAddSlot({
                      section_id: `${department}-${semester}-${section === 'ALL' ? 'A' : section}`,
                      version_id: sectionRes.data?.data?.version?.version_id || '',
                      ...(sectionRes.data?.data?.section?.default_room_id ? { room_id: sectionRes.data.data.section.default_room_id } : {}),
                    })
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#024950] px-3.5 text-xs font-semibold text-white hover:bg-[#003135] cursor-pointer"
                >
                  <Plus size={14} />
                  Add Class Slot
                </button>
              </div>
            )}
          </div>
        )}

        {studioMode === 'faculty' && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-[#edf2f1] dark:border-[#124349]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-[#526164] dark:text-[#8ea5a3]">Faculty Member:</span>
              <select
                aria-label="Select faculty member timetable"
                value={selectedStaffId}
                onChange={(e) => setSelectedStaffId(e.target.value)}
                className="h-9 min-w-[260px] rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
              >
                {facultyList.length === 0 ? (
                  <option value="">No faculty found in {department}</option>
                ) : (
                  facultyList.map((f) => (
                    <option key={f.staff_id} value={f.staff_id}>
                      {f.full_name} ({f.staff_id}) {f.designation ? `· ${f.designation}` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            {canEdit && selectedStaffId && (
              <button
                type="button"
                onClick={() => onAddSlot({ faculty_id: selectedStaffId })}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#024950] px-3.5 text-xs font-semibold text-white hover:bg-[#003135] cursor-pointer"
              >
                <Plus size={14} />
                Add Slot for Faculty
              </button>
            )}
          </div>
        )}

        {studioMode === 'classroom' && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-[#edf2f1] dark:border-[#124349]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-[#526164] dark:text-[#8ea5a3]">Classroom / Hall:</span>
              <select
                aria-label="Select assigned classroom or hall timetable"
                value={selectedRoomId}
                onChange={(e) => setSelectedRoomId(e.target.value)}
                className="h-9 min-w-[280px] rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
              >
                {classroomList.length === 0 ? (
                  <option value="">No classrooms found</option>
                ) : (
                  renderRoomOptions(true)
                )}
              </select>
              {activeClassroom && (
                <span className="text-[11px] text-[#526164] dark:text-[#8ea5a3]">
                  {(activeClassroom.assigned_sections || []).length > 0
                    ? `Assigned sections: ${(activeClassroom.assigned_sections || []).map((s) => `${s.department_id} Sem ${s.semester_number || s.semester_id.replace('SEM_', '')} Sec ${s.section_name}`).join(' · ')}`
                    : 'Not yet locked as a Home Room for any section'}
                </span>
              )}
            </div>

            {canEdit && selectedRoomId && (
              <button
                type="button"
                onClick={() => onAddSlot({ is_laboratory: 'false', room_id: selectedRoomId })}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#024950] px-3.5 text-xs font-semibold text-white hover:bg-[#003135] cursor-pointer"
              >
                <Plus size={14} />
                Add Class in Room
              </button>
            )}
          </div>
        )}
      </Panel>

      {studioMode === 'section' && (
        sectionRes.loading && !sectionRes.data ? (
          <LoadingSkeleton />
        ) : (
          <TimetableMasterView
            records={sectionRecords}
            canDelete={canEdit}
            activePeriod={clockState.period}
            department={department}
            semester={semester}
            section={section}
            onAddSlot={
              canEdit
                ? (cell) =>
                    onAddSlot({
                      ...cell,
                      section_id: `${department}-${semester}-${section === 'ALL' ? 'A' : section}`,
                      version_id: sectionRes.data?.data?.version?.version_id || '',
                      is_laboratory: 'false',
                    })
                : undefined
            }
          />
        )
      )}

      {studioMode === 'faculty' && (
        facultyTimetableRes.loading && !facultyTimetableRes.data ? (
          <LoadingSkeleton />
        ) : (
          <TimetableMasterView
            records={facultyRecords}
            canDelete={canEdit}
            activePeriod={clockState.period}
            department={department}
            onAddSlot={
              canEdit && selectedStaffId
                ? (cell) =>
                    onAddSlot({
                      ...cell,
                      faculty_id: selectedStaffId,
                      is_laboratory: 'false',
                    })
                : undefined
            }
          />
        )
      )}

      {studioMode === 'classroom' && (
        classroomWeeklyRes.loading && !classroomWeeklyRes.data ? (
          <LoadingSkeleton />
        ) : (
          <TimetableMasterView
            records={classroomRecords}
            canDelete={canEdit}
            activePeriod={clockState.period}
            department={department}
            onAddSlot={
              canEdit && selectedRoomId
                ? (cell) =>
                    onAddSlot({
                      ...cell,
                      is_laboratory: 'false',
                      room_id: selectedRoomId,
                    })
                : undefined
            }
          />
        )
      )}

      {studioMode === 'lab' && (
        <LabTimetableView
          user={user}
          clockState={clockState}
          allowEdit={canEdit}
          forcedDept={department}
          onAddSlot={onAddSlot}
          onNavigate={onNavigate}
        />
      )}
    </div>
  )
}

export function FacultyNavigatorView({
  user,
  clockState,
}: {
  user: BackendUser
  clockState: ScheduleState
}) {
  const { isGlobal, allowedDepts, defaultDept } = useRoleScopeDepts(user)
  const singleDeptMode = !isGlobal && user.role !== 'DEAN'
  const [selectedDate, setSelectedDate] = useState<string>(() => new Date().toLocaleDateString('en-CA'))
  const [day, setDay] = useState<string>(clockState.day && clockState.day !== 'SUNDAY' ? clockState.day : 'MONDAY')
  const [period, setPeriod] = useState<string>(clockState.period ? String(clockState.period) : 'ALL')
  const [department, setDepartment] = useState<string>(() => (singleDeptMode ? defaultDept : 'ALL'))
  const [yearFilter, setYearFilter] = useState<string>('ALL')
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    if (singleDeptMode && defaultDept && department !== defaultDept) {
      setDepartment(defaultDept)
    }
  }, [singleDeptMode, defaultDept, department])

  const handleDateChange = (nextDate: string) => {
    setSelectedDate(nextDate)
    if (nextDate) {
      const dt = new Date(`${nextDate}T12:00:00`)
      if (!Number.isNaN(dt.getTime())) {
        const days = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY']
        const d = days[dt.getDay()]
        setDay(!d || d === 'SUNDAY' ? 'MONDAY' : d)
      }
    }
  }

  const endpoint = `/api/v1/timetables/faculty-navigator?day=${encodeURIComponent(day)}&period=${encodeURIComponent(period)}&department=${encodeURIComponent(singleDeptMode ? defaultDept : department)}`
  const navRes = useLiveResource<{
    success: boolean
    data: {
      dayOfWeek: string
      periodIndex: number | null
      scheduleEntries: Array<{
        slot_id: string
        day_of_week: string
        period_index: number
        time_slot: string
        department_id: string
        semester_number: number
        section_name: string
        cohort_label: string
        subject_code: string
        subject_name: string
        course_type: string
        faculty_id: string | null
        faculty_name: string
        faculty_designation: string
        is_substituted: boolean
        assigned_laboratory: string | null
        room_number: string
      }>
      availableFaculty: Array<{
        staff_id: string | null
        full_name: string
        designation: string
        department_id: string
        availability: string
      }>
    }
  }>(endpoint)

  const entries = navRes.data?.data?.scheduleEntries || []
  const freeFaculty = navRes.data?.data?.availableFaculty || []
  const q = searchQuery.trim().toLowerCase()
  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      if (yearFilter !== 'ALL' && getYearNumberForSem(`SEM_${e.semester_number || 3}`) !== Number(yearFilter)) return false
      if (
        q &&
        !`${e.faculty_name} ${e.subject_code} ${e.subject_name} ${e.assigned_laboratory || ''} ${e.room_number} ${e.cohort_label}`
          .toLowerCase()
          .includes(q)
      ) {
        return false
      }
      return true
    })
  }, [entries, q, yearFilter])

  return (
    <div className="space-y-4">
      <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl space-y-3 shadow-xs">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label className="block text-[9px] font-bold uppercase text-[#647376] dark:text-[#8ea5a3] mb-1">Academic Date</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => handleDateChange(e.target.value)}
              className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
            />
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-[#647376] dark:text-[#8ea5a3] mb-1">Academic Day</label>
            <select
              value={day}
              onChange={(e) => setDay(e.target.value)}
              className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
            >
              {ACADEMIC_DAYS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-[#647376] dark:text-[#8ea5a3] mb-1">Period Window</label>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
            >
              <option value="ALL">All Periods (P1–P7)</option>
              {[1, 2, 3, 4, 5, 6, 7].map((p) => {
                const bell = bellSchedule.find((b) => b.period === p && b.type === 'period')
                return <option key={p} value={String(p)}>Period {p}{bell ? ` (${bell.startsAt}–${bell.endsAt})` : ''}</option>
              })}
            </select>
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-[#647376] dark:text-[#8ea5a3] mb-1">Academic Year</label>
            <select
              aria-label="Filter faculty schedule by academic year"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
            >
              <option value="ALL">All Years (1st–4th)</option>
              <option value="1">1st Year</option>
              <option value="2">2nd Year</option>
              <option value="3">3rd Year</option>
              <option value="4">4th Year</option>
            </select>
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-[#647376] dark:text-[#8ea5a3] mb-1">Department</label>
            <select
              value={department}
              disabled={singleDeptMode}
              onChange={(e) => setDepartment(e.target.value)}
              className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none disabled:opacity-75"
            >
              <DepartmentOptions showAllOption={!singleDeptMode} allLabel="All Departments" includeValue={department} allowedDepts={allowedDepts} />
            </select>
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase text-[#647376] dark:text-[#8ea5a3] mb-1">Search Instructor / Subject / Lab</label>
            <div className="relative">
              <Search size={13} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-[#758386]" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Name, course, lab..."
                className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-8 pr-2.5 text-xs outline-none focus:border-[#08747c]"
              />
            </div>
          </div>
        </div>
      </Panel>

      {/* Period-Wise Faculty Schedule Table */}
      <Panel className="overflow-hidden border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl">
        <div className="px-4 py-3 border-b border-[#edf2f1] dark:border-[#124349] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
            Period-Wise Faculty Schedule ({filteredEntries.length} Sessions)
          </h3>
          <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
            {day} {period === 'ALL' ? '· Full Day' : `· Period ${period}`}
          </span>
        </div>

        <div className="overflow-x-auto max-h-[460px]">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-[#f7f9f9] dark:bg-[#031d21] border-b border-[#dce4e3] dark:border-[#124349]">
              <tr>
                <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Period &amp; Time</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Assigned Faculty</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Subject</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Laboratory / Room</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Cohort</th>
              </tr>
            </thead>
            <tbody>
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-[#7a898c]">
                    No faculty assignments matched the selected date, period, and search criteria.
                  </td>
                </tr>
              ) : (
                filteredEntries.map((row) => (
                  <tr key={row.slot_id} className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34]">
                    <td className="p-3">
                      <span className="font-mono text-xs font-bold text-[#08747c] dark:text-[#55d6dc]">P{row.period_index}</span>
                      <span className="block text-[10px] font-mono text-[#7a898c]">{row.time_slot}</span>
                    </td>
                    <td className="p-3">
                      <span className="font-bold text-[#003135] dark:text-[#e0f2fe] block">
                        {row.faculty_name}
                        {row.is_substituted && (
                          <span className="ml-1.5 font-mono text-[9px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">
                            SUBSTITUTE
                          </span>
                        )}
                      </span>
                      <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                        {row.faculty_designation} · {row.department_id}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc] block">{row.subject_code}</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">{row.subject_name}</span>
                    </td>
                    <td className="p-3">
                      <span className="font-semibold text-[#003135] dark:text-[#e0f2fe] block">
                        {row.assigned_laboratory || `Classroom ${row.room_number}`}
                      </span>
                      {row.assigned_laboratory && (
                        <span className="text-[10px] font-mono text-[#7a898c]">Room {row.room_number}</span>
                      )}
                    </td>
                    <td className="p-3">
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
                        {row.cohort_label}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Available Faculty Roster at Selected Period */}
      {period !== 'ALL' && freeFaculty.length > 0 && (
        <Panel className="p-4 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Faculty Available at Period {period} ({freeFaculty.length})
            </h3>
            <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">Free for practical guidance / consultation</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {freeFaculty.slice(0, 12).map((fac, idx) => (
              <div key={`${fac.full_name}-${idx}`} className="p-2.5 rounded-lg border border-emerald-200/70 dark:border-emerald-900/40 bg-emerald-50/40 dark:bg-[#062c1e]/50">
                <p className="text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">{fac.full_name}</p>
                <span className="text-[10px] text-[#647376] dark:text-[#8ea5a3] block truncate">
                  {fac.designation} · {fac.department_id}
                </span>
                <span className="mt-1 inline-block font-mono text-[9px] font-bold text-emerald-700 dark:text-emerald-400">
                  ● AVAILABLE P{period}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  )
}

export function NotificationsScreenView({
  user,
  onNavigate,
}: {
  user: BackendUser
  onNavigate: (s: AcademicScreen) => void
}) {
  const [filterMode, setFilterMode] = useState<'ALL' | 'UNREAD'>('ALL')
  const noticesRes = useLiveResource<{
    success: boolean
    data: Array<{
      notification_id: string
      type?: string
      title: string
      message: string
      is_read: number
      action_url?: string
      created_at: string
    }>
  }>('/api/v1/notifications?limit=40')

  const list = noticesRes.data?.data || []
  const visible = useMemo(
    () => (filterMode === 'UNREAD' ? list.filter((n) => !n.is_read) : list),
    [list, filterMode]
  )

  const noticeSel = useBulkSelection(visible.map((n) => n.notification_id))
  const [bulkDeletingNotices, setBulkDeletingNotices] = useState(false)

  const handleBulkDeleteNotices = async () => {
    if (!noticeSel.selectedCount) return
    setBulkDeletingNotices(true)
    try {
      await runBulkRequests(
        noticeSel.selectedList,
        (id) => `/api/v1/notifications/${encodeURIComponent(id)}`,
        { method: 'DELETE', label: 'notifications' }
      )
      noticeSel.clear()
      noticesRes.retry()
    } finally {
      setBulkDeletingNotices(false)
    }
  }

  const markRead = async (id?: string) => {
    await backendFetch(
      id ? `/api/v1/notifications/${encodeURIComponent(id)}/read` : '/api/v1/notifications/read-all',
      { method: 'PATCH' }
    )
    noticesRes.retry()
    window.dispatchEvent(new Event('gmritdu:data-change'))
  }

  const allowedScreens = roleNavigation[user.role] || ['overview']

  return (
    <div className="space-y-4">
      <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1">
          {(['ALL', 'UNREAD'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setFilterMode(m)}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                filterMode === m ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs' : 'text-[#647376] dark:text-[#8ea5a3]'
              }`}
            >
              {m === 'ALL' ? `All Notifications (${list.length})` : `Unread (${list.filter((n) => !n.is_read).length})`}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => markRead()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6dfde] dark:border-[#124349] px-3 py-1.5 text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#ebf7f6] dark:hover:bg-[#0a353b] cursor-pointer"
        >
          <CheckCircle2 size={13} />
          Mark All as Read
        </button>
      </Panel>

      {visible.length > 0 && (
        <BulkActionBar
          totalCount={visible.length}
          selectedCount={noticeSel.selectedCount}
          allSelected={noticeSel.allSelected}
          onToggleAll={noticeSel.toggleAll}
          onClear={noticeSel.clear}
          onDeleteSelected={handleBulkDeleteNotices}
          deleting={bulkDeletingNotices}
          itemLabel="notifications"
          deleteLabel="Delete Selected"
        />
      )}

      {visible.length === 0 ? (
        <Panel className="p-8 text-center text-xs text-[#7a898c]">
          No notifications found in this view.
        </Panel>
      ) : (
        <div className="space-y-2.5">
          {visible.map((n) => (
            <Panel
              key={n.notification_id}
              className={`p-3.5 border rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                n.is_read
                  ? 'border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] opacity-80'
                  : 'border-[#08747c]/50 bg-[#f4fbfb] dark:bg-[#062e34]'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <input
                  type="checkbox"
                  checked={noticeSel.isSelected(n.notification_id)}
                  onChange={() => noticeSel.toggle(n.notification_id)}
                  aria-label={`Select notification ${n.title}`}
                  className="mt-1 h-3.5 w-3.5 rounded accent-[#08747c] cursor-pointer shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {!n.is_read && <span className="h-2 w-2 rounded-full bg-[#08747c]" />}
                    <strong className="text-xs font-bold text-[#003135] dark:text-[#e0f2fe]">{n.title}</strong>
                    <span className="font-mono text-[9px] text-[#7a898c]">{String(n.created_at || '').slice(0, 16).replace('T', ' ')}</span>
                  </div>
                  <p className="mt-1 text-xs text-[#526164] dark:text-[#a6bcc9]">{n.message}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {allowedScreens.includes('bookings') && (String(n.type || '').includes('LAB') || String(n.message || '').toLowerCase().includes('booking')) && (
                  <button
                    type="button"
                    onClick={() => onNavigate('bookings')}
                    className="rounded-lg bg-[#08747c] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    Open Requests
                  </button>
                )}
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => markRead(n.notification_id)}
                    className="rounded-lg border border-[#d6dfde] dark:border-[#124349] px-2.5 py-1 text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc] cursor-pointer"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  )
}
