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

import { useInstitutionalDirectory, StatusBadge, Panel } from '../components/shared/app-primitives'
import { FacilityScheduleModal } from '../components/cards/domain-cards'
import { getAvatarInitials, OperatingBellSimulatorRail, extractLiveClasses, StudentOverviewDeck } from './timetable-studio-views'
export function FacultyOverviewDeck({
  user,
  clockState,
  onNavigate,
}: {
  user: BackendUser
  clockState: ScheduleState
  onNavigate: (s: AcademicScreen) => void
}) {
  const dept = user.departmentId || 'CSE'
  const workloadRes = useLiveResource<{
    success: boolean
    data: Array<{
      staff_id: string
      full_name: string
      designation: string
      department_id: string
      total_periods_per_week?: number
      max_recommended_periods?: number
      weekly_workload?: number
      max_workload?: number
      is_overloaded: boolean
    }>
  }>(`/api/v1/timetables/faculty-workload?department=${encodeURIComponent(dept)}`)

  const subsRes = useLiveResource<{
    success: boolean
    data: Array<any>
  }>(`/api/v1/substitutions?department=${encodeURIComponent(dept)}`)

  const liveClassesRes = useLiveResource<{
    success: boolean
    data: Array<any>
  }>(`/api/v1/availability/live-classes?department=${encodeURIComponent(dept)}&day=${clockState.day === 'SUNDAY' ? 'MONDAY' : clockState.day}&period=${clockState.period || 1}`)

  const myWorkload = useMemo(() => {
    const list = workloadRes.data?.data || []
    return list.find(
      (w) =>
        (user.pnr && w.staff_id === user.pnr) ||
        (user.fullName && w.full_name?.toLowerCase() === user.fullName.toLowerCase())
    )
  }, [workloadRes.data, user])

  const assignedHrs = myWorkload?.total_periods_per_week ?? myWorkload?.weekly_workload ?? 0
  const maxHrs = myWorkload?.max_recommended_periods ?? myWorkload?.max_workload ?? 18
  const pct = Math.min(100, Math.round((assignedHrs / maxHrs) * 100))

  return (
    <div className="space-y-4">
      {/* Faculty Cockpit Banner */}
      <Panel tone="inverse" className="p-3.5 sm:p-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 text-base font-bold backdrop-blur-xs border border-white/20">
              {getAvatarInitials(user.fullName)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#55d6dc] text-[#003135] uppercase">
                  Faculty Instructor
                </span>
                <span className="text-xs text-white/80">{dept} Department</span>
              </div>
              <h2 className="mt-0.5 text-base font-bold text-white tracking-tight">{user.fullName}</h2>
              <p className="text-[11px] text-white/70">
                Staff ID: <span className="font-mono font-semibold text-[#55d6dc]">{user.pnr || user.userId}</span> · Autonomous Faculty Registry
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('my_timetable')}
              className="px-3 py-1.5 rounded-lg bg-white text-[#003135] text-xs font-bold hover:bg-[#eaf5f4] transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <CalendarDays size={13} />
              My Timetable
            </button>
            <button
              type="button"
              onClick={() => onNavigate('substitutions')}
              className="px-3 py-1.5 rounded-lg bg-white/15 text-white text-xs font-semibold hover:bg-white/25 transition backdrop-blur-xs flex items-center gap-1.5 cursor-pointer"
            >
              <UserCheck size={13} />
              Request Leave &amp; Substitute
            </button>
            <button
              type="button"
              onClick={() => onNavigate('labs')}
              className="px-3 py-1.5 rounded-lg bg-white/15 text-white text-xs font-semibold hover:bg-white/25 transition backdrop-blur-xs flex items-center gap-1.5 cursor-pointer"
            >
              <FlaskConical size={13} />
              Reserve Lab for Practical
            </button>
          </div>
        </div>

        {/* Weekly Workload Bar */}
        <div className="mt-3 pt-2.5 border-t border-white/15">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-medium text-white/80 text-[11px]">Weekly Lecture & Lab Workload Hours</span>
            <span className="font-mono font-bold text-[#55d6dc] text-[11px]">
              {assignedHrs} / {maxHrs} Hours ({pct}%)
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                pct > 90 ? 'bg-[#f08575]' : 'bg-[#55d6dc]'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </Panel>

      {/* Grid: Active Department Classes & Substitutions */}
      <div className="grid gap-4 md:grid-cols-2">
        <Panel className="p-4">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc] flex items-center gap-1.5">
              <Clock size={14} />
              Live Classes in Period {clockState.period || 1}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('faculty_navigator')}
              className="text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:underline cursor-pointer"
            >
              Faculty Navigator →
            </button>
          </div>
          <div className="space-y-2">
            {extractLiveClasses(liveClassesRes.data).length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#d6dfde] dark:border-[#124349] p-5 text-center text-xs text-[#7a898c]">
                No live classes active during Period {clockState.period || 1}.
              </div>
            ) : (
              extractLiveClasses(liveClassesRes.data).slice(0, 3).map((cls: any, i: number) => (
                <div
                  key={cls.slot_id || i}
                  className="p-2.5 rounded-xl border border-[#e2eae9] dark:border-[#124349] bg-[#f9fbfa] dark:bg-[#042428] flex items-center justify-between"
                >
                  <div className="min-w-0 pr-2">
                    <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#e2f1f0] dark:bg-[#07363d] text-[#076970] dark:text-[#55d6dc]">
                      {cls.section_id || 'Assigned'}
                    </span>
                    <h4 className="mt-0.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">
                      {cls.subject_name || cls.title}
                    </h4>
                    <span className="text-[10px] text-[#647376] dark:text-[#8ea5a3]">
                      {cls.faculty_name} · {cls.room_id || cls.room_number || 'Classroom'}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#1b6d53] dark:text-[#45c39c] uppercase shrink-0">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#1b6d53] dark:bg-[#45c39c] animate-pulse" />
                    Active
                  </span>
                </div>
              ))
            )}
          </div>
        </Panel>

        <Panel className="p-4">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc] flex items-center gap-1.5">
              <UserCheck size={14} />
              Recent Substitution Coverage
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('substitutions')}
              className="text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:underline cursor-pointer"
            >
              All Substitutions
            </button>
          </div>
          <div className="space-y-2">
            {(subsRes.data?.data || []).length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#d6dfde] dark:border-[#124349] p-5 text-center text-xs text-[#7a898c]">
                No peer substitution requests recorded yet.
              </div>
            ) : (
              (subsRes.data?.data || []).slice(0, 3).map((sub: any, i: number) => (
                <div
                  key={sub.substitution_id || i}
                  className="p-2.5 rounded-xl border border-[#e2eae9] dark:border-[#124349] bg-[#f9fbfa] dark:bg-[#042428]"
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-bold text-[#08747c] dark:text-[#55d6dc]">
                      {sub.day_of_week} · Period {sub.period_index}
                    </span>
                    <StatusBadge tone={sub.status === 'APPROVED' ? 'green' : 'amber'}>
                      {sub.status}
                    </StatusBadge>
                  </div>
                  <h4 className="mt-0.5 text-xs font-semibold text-[#003135] dark:text-[#e0f2fe]">
                    {sub.subject_name}
                  </h4>
                  <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3] mt-0.5">
                    {sub.original_faculty_name} → <strong className="text-[#08747c] dark:text-[#55d6dc]">{sub.substitute_faculty_name}</strong>
                  </p>
                </div>
              ))
            )}
          </div>
        </Panel>
      </div>
    </div>
  )
}

export function DeptAdminOverviewDeck({
  user,
  clockState,
  simulatedPeriod,
  onSetSimulatedPeriod,
  onNavigate,
  onInspectFaculty,
  onBookLabSlot,
}: {
  user: BackendUser
  clockState: ScheduleState
  simulatedPeriod?: number | null
  onSetSimulatedPeriod?: (p: number | null) => void
  onNavigate: (s: AcademicScreen) => void
  onInspectFaculty?: (staffId: string, name: string) => void
  onBookLabSlot?: (roomId: string, day: string, period: number, labId?: string | null) => void
}) {
  const dept = user.departmentId || 'CSE'

  // Interactive controls synchronized with top Bell Rail state when wired
  const [localPeriod, setLocalPeriod] = useState<number>(clockState.period || 1)
  const selectedPeriod =
    simulatedPeriod !== undefined && simulatedPeriod !== null
      ? simulatedPeriod
      : onSetSimulatedPeriod
      ? clockState.period || 1
      : localPeriod
  const handleSelectPeriod = (p: number | null) => {
    if (onSetSimulatedPeriod) {
      onSetSimulatedPeriod(p)
    } else if (p !== null) {
      setLocalPeriod(p)
    }
  }

  const [selectedYear, setSelectedYear] = useState<'ALL' | 2 | 3 | 4>('ALL')
  const [facultySearch, setFacultySearch] = useState('')
  const [selectedFacultyId, setSelectedFacultyId] = useState<string>('')
  const [facultyRosterTab, setFacultyRosterTab] = useState<'BUSY' | 'FREE'>('BUSY')
  const [actioningId, setActioningId] = useState<string | null>(null)
  const [inspectedFacility, setInspectedFacility] = useState<{ id: string; name: string } | null>(null)

  const activeDay = clockState.day === 'SUNDAY' ? 'MONDAY' : clockState.day

  const periodSchedule = [
    { p: 1, time: '09:00 - 10:00' },
    { p: 2, time: '10:00 - 11:00' },
    { p: 3, time: '11:10 - 12:10' },
    { p: 4, time: '12:10 - 13:10' },
    { p: 5, time: '14:00 - 15:00' },
    { p: 6, time: '15:00 - 16:00' },
    { p: 7, time: '16:00 - 17:00' },
  ]

  const activePeriodMeta = periodSchedule.find((p) => p.p === selectedPeriod) || periodSchedule[0]

  // Live classes for department at active period
  const liveClassesRes = useLiveResource<{
    success: boolean
    data: {
      dayOfWeek: string
      periodIndex: number
      count: number
      classes: Array<{
        section_id: string
        cohort_label: string
        department_id: string
        semester_number: number
        section_name: string
        period_index: number
        time_range: string
        subject_code: string
        subject_name: string
        course_type: string
        location: string
        room_number: string
        is_laboratory: number
        faculty_name: string
        original_faculty_name: string
        is_substituted: boolean
        substitution_reason?: string | null
      }>
    }
  }>(`/api/v1/availability/live-classes?department=${encodeURIComponent(dept)}&day=${activeDay}&period=${selectedPeriod}`)

  // Real department sections count
  const sectionsRes = useLiveResource<{
    success: boolean
    data: Array<{ section_id: string; semester_id: string; section_name: string }>
  }>(`/api/v1/timetables/sections?department=${encodeURIComponent(dept)}`)

  // Real department faculty roster
  const facultyRes = useLiveResource<{
    success: boolean
    data: Array<{
      staff_id: string
      full_name: string
      designation: string
      official_email: string
      department_id: string
      total_periods_per_week: number
      is_overloaded: boolean
    }>
  }>(`/api/v1/timetables/faculty-workload?department=${encodeURIComponent(dept)}`)

  // Free vs Busy department faculty at selected period
  const freeFacultyRes = useLiveResource<{
    success: boolean
    data: {
      availableFacultyCount: number
      busyFacultyCount: number
      availableFaculty: Array<{ staff_id: string; full_name: string; designation: string }>
      busyFaculty: Array<{ staff_id: string; full_name: string; designation: string; conflict_details?: string | null }>
    }
  }>(`/api/v1/availability/free-faculty?day=${activeDay}&period=${selectedPeriod}&department=${encodeURIComponent(dept)}`)

  // Real department laboratory availability at selected period
  const deptLabsAvailRes = useLiveResource<{
    success: boolean
    data: {
      facilities: Array<{
        facility_id: string
        room_id: string
        lab_id: string | null
        name: string
        room_number?: string
        capacity: number
        status: string
        occupied_by?: { subject?: string; faculty?: string; section?: string } | null
      }>
    }
  }>(`/api/v1/availability?type=LABORATORY&department=${encodeURIComponent(dept)}&day=${activeDay}&period=${selectedPeriod}`)

  // Pending lab requests & pending faculty substitution requests
  const pendingBookingsRes = useLiveResource<{
    success: boolean
    data: Array<any>
  }>(`/api/v1/laboratories/pending-requests?department=${encodeURIComponent(dept)}`)
  const pendingSubsRes = useLiveResource<{
    success: boolean
    data: Array<any>
  }>(`/api/v1/substitutions/pending?department=${encodeURIComponent(dept)}`)

  const liveClasses = useMemo(() => extractLiveClasses(liveClassesRes.data), [liveClassesRes.data])

  const facultyList = useMemo(() => {
    const list = facultyRes.data?.data || []
    return [...list].sort((a, b) => a.full_name.localeCompare(b.full_name))
  }, [facultyRes.data])

  const pendingBookings = useMemo(() => pendingBookingsRes.data?.data || [], [pendingBookingsRes.data])
  const pendingSubs = useMemo(() => pendingSubsRes.data?.data || [], [pendingSubsRes.data])
  const totalPendingRequests = pendingBookings.length + pendingSubs.length

  const deptSections = useMemo(() => sectionsRes.data?.data || [], [sectionsRes.data])

  const deptLabs = useMemo(() => deptLabsAvailRes.data?.data?.facilities || [], [deptLabsAvailRes.data])
  const freeLabsCount = useMemo(
    () => deptLabs.filter((l) => l.status === 'AVAILABLE' || l.status === 'FREE').length,
    [deptLabs]
  )

  const freeFacultyList = useMemo(
    () => freeFacultyRes.data?.data?.availableFaculty || [],
    [freeFacultyRes.data]
  )
  const busyFacultyList = useMemo(
    () => freeFacultyRes.data?.data?.busyFaculty || [],
    [freeFacultyRes.data]
  )

  // Cohort groups for Years 2, 3, 4 (Semesters 3, 5, 7) derived dynamically from dept sections
  const cohortGroups = useMemo(() => {
    const years = [
      { year: 2 as const, sem: 3, semId: 'SEM_3', label: '2nd Year Engineering (Semester 3)' },
      { year: 3 as const, sem: 5, semId: 'SEM_5', label: '3rd Year Engineering (Semester 5)' },
      { year: 4 as const, sem: 7, semId: 'SEM_7', label: '4th Year Engineering (Semester 7)' },
    ]

    return years.map((y) => {
      const configuredSecs = deptSections
        .filter((s) => s.semester_id === y.semId || s.semester_id === `SEM_${y.sem}`)
        .map((s) => s.section_name)
      const secNames = configuredSecs.length > 0 ? configuredSecs : ['A', 'B', 'C', 'D']
      const classesForYear = liveClasses.filter((c: any) => c.semester_number === y.sem)
      const sections = secNames.map((sec) => {
        const cls = classesForYear.find((c: any) => c.section_name === sec)
        return { section: sec, classInfo: cls || null }
      })
      return { ...y, sections }
    })
  }, [liveClasses, deptSections])

  const displayedCohorts = useMemo(() => {
    if (selectedYear === 'ALL') return cohortGroups
    return cohortGroups.filter((g) => g.year === selectedYear)
  }, [cohortGroups, selectedYear])

  // Faculty live class finder calculation
  const searchedFacultyData = useMemo(() => {
    if (!facultySearch.trim() && !selectedFacultyId) return null
    const query = facultySearch.trim().toLowerCase()
    const targetFac = selectedFacultyId
      ? facultyList.find((f) => f.staff_id === selectedFacultyId)
      : facultyList.find((f) => f.full_name.toLowerCase().includes(query))

    if (!targetFac) return null

    const activeClass = liveClasses.find(
      (c: any) =>
        c.faculty_name?.toLowerCase().includes(targetFac.full_name.toLowerCase()) ||
        targetFac.full_name.toLowerCase().includes(c.faculty_name?.toLowerCase())
    )

    return {
      faculty: targetFac,
      activeClass: activeClass || null,
    }
  }, [facultySearch, selectedFacultyId, facultyList, liveClasses])

  const facultyCounts = useMemo(() => {
    if (freeFacultyRes.data?.data) {
      const inSession = busyFacultyList.length
      const free = freeFacultyList.length
      return { inSession, free, total: facultyList.length || inSession + free }
    }
    const teachingNames = new Set(liveClasses.map((c: any) => c.faculty_name?.toLowerCase()))
    let inSession = 0
    let free = 0
    facultyList.forEach((f) => {
      if (teachingNames.has(f.full_name.toLowerCase())) inSession++
      else free++
    })
    return { inSession, free, total: facultyList.length }
  }, [freeFacultyRes.data, busyFacultyList.length, freeFacultyList.length, liveClasses, facultyList])

  const handleBookingAction = async (bookingId: string, action: 'APPROVE' | 'REJECT') => {
    setActioningId(bookingId)
    try {
      const raw = await backendFetch(`/api/v1/laboratories/bookings/${encodeURIComponent(bookingId)}/approval`, {
        method: 'PUT',
        body: JSON.stringify({ action }),
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok) throw new Error(res.message || 'Action failed')
      window.dispatchEvent(
        new CustomEvent('gmritdu:toast', {
          detail: {
            message: action === 'APPROVE' ? 'Lab booking confirmed.' : 'Lab booking rejected.',
            type: action === 'APPROVE' ? 'success' : 'info',
          },
        })
      )
      window.dispatchEvent(new Event('gmritdu:data-change'))
      pendingBookingsRes.retry()
    } catch (e) {
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `Decision error: ${e instanceof Error ? e.message : 'Unknown error'}`, type: 'error' }
      }))
    } finally {
      setActioningId(null)
    }
  }

  const handleSubAction = async (subId: string, action: 'APPROVE' | 'REJECT') => {
    setActioningId(subId)
    try {
      const raw = await backendFetch(`/api/v1/substitutions/${encodeURIComponent(subId)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED' }),
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok) throw new Error(res.message || 'Action failed')
      window.dispatchEvent(
        new CustomEvent('gmritdu:toast', {
          detail: {
            message: action === 'APPROVE'
              ? 'Faculty substitution confirmed.'
              : 'Faculty substitution rejected.',
            type: action === 'APPROVE' ? 'success' : 'info',
          },
        })
      )
      window.dispatchEvent(new Event('gmritdu:data-change'))
      pendingSubsRes.retry()
    } catch (e) {
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `Decision error: ${e instanceof Error ? e.message : 'Unknown error'}`, type: 'error' }
      }))
    } finally {
      setActioningId(null)
    }
  }

  return (
    <div className="space-y-2.5">
      {/* 1. HOD Executive Command Banner */}
      <Panel tone="inverse" className="p-2.5 sm:p-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/10 text-base font-bold border border-white/20">
              <Building2 size={18} className="text-[#55d6dc]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-[#55d6dc] text-[#003135] uppercase">
                  {dept} Department Head
                </span>
                <span className="text-[11px] text-white/80">
                  {simulatedPeriod !== null && simulatedPeriod !== undefined
                    ? `Simulating ${activeDay} · Period ${selectedPeriod}`
                    : `Live Academic Operations · ${activeDay}`}
                </span>
              </div>
              <h2 className="mt-0.5 text-sm sm:text-base font-bold text-white tracking-tight">{user.fullName}</h2>
            </div>
          </div>

          {/* Unified Period Switcher (LIVE synced + P1 to P7) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-semibold text-white/70 uppercase mr-1">Period:</span>
            {onSetSimulatedPeriod && (
              <button
                type="button"
                onClick={() => handleSelectPeriod(null)}
                className={`px-2 py-0.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  simulatedPeriod === null
                    ? 'bg-emerald-400 text-[#003135] shadow-xs'
                    : 'bg-white/10 text-white/90 hover:bg-white/20'
                }`}
              >
                LIVE
              </button>
            )}
            {periodSchedule.map((p) => {
              const isSelected = selectedPeriod === p.p && (simulatedPeriod === null ? true : simulatedPeriod === p.p)
              const isCurrentClock = clockState.period === p.p
              return (
                <button
                  key={p.p}
                  type="button"
                  onClick={() => handleSelectPeriod(p.p)}
                  className={`px-2 py-0.5 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                    isSelected
                      ? 'bg-[#55d6dc] text-[#003135] shadow-xs'
                      : 'bg-white/10 text-white/90 hover:bg-white/20'
                  }`}
                  title={`${p.time} ${isCurrentClock ? '(Active Clock)' : ''}`}
                >
                  {isCurrentClock && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />}
                  P{p.p}
                </button>
              )
            })}
          </div>
        </div>

        {/* 4 Real Department Metrics */}
        <div className="mt-2 pt-1.5 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-white/90 text-[11px]">
            <span>
              <strong>{dept} Cohorts:</strong> {deptSections.length} Sections (Years 2, 3, 4)
            </span>
            <span>·</span>
            <span>
              <strong>{facultyCounts.total}</strong> Faculty Roster
            </span>
            <span>·</span>
            <span className="text-[#55d6dc]">
              <strong>{facultyCounts.inSession}</strong> Teaching · <strong>{facultyCounts.free}</strong> Free
            </span>
            <span>·</span>
            <span>
              <strong>{deptLabs.length}</strong> Dept Labs ({freeLabsCount} Free)
            </span>
          </div>

          <div className="flex items-center gap-3">
            {totalPendingRequests > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('bookings')}
                className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400 text-[#003135] hover:bg-amber-300 transition cursor-pointer"
              >
                {totalPendingRequests} Pending {totalPendingRequests === 1 ? 'Request' : 'Requests'} →
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('availability')}
              className="text-[11px] text-[#55d6dc] font-bold hover:underline flex items-center gap-0.5 cursor-pointer"
            >
              Inspect Facilities <ChevronRight size={12} />
            </button>
          </div>
        </div>
      </Panel>

      {/* 2. Balanced 2-Column Cockpit Grid (Zero Page Scroll) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
        {/* Left Column (7 cols): Live Classes for 2nd, 3rd, 4th Year Sections */}
        <Panel className="p-2.5 sm:p-3 lg:col-span-7 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex flex-col justify-between shadow-xs">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 mb-2 border-b border-[#edf2f1] dark:border-[#124349]">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc] flex items-center gap-1.5">
                  <Clock size={13} />
                  Live {dept} Classes · Period {selectedPeriod} ({activePeriodMeta.time})
                </h3>
                <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                  Active lecture and laboratory assignments across 2nd, 3rd, and 4th Years
                </p>
              </div>

              {/* Year Filter Tabs */}
              <div className="flex items-center gap-1 p-0.5 rounded-lg border border-[#dce4e3] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f]">
                {(['ALL', 2, 3, 4] as const).map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setSelectedYear(yr)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition cursor-pointer ${
                      selectedYear === yr
                        ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                        : 'text-[#647376] dark:text-[#8ea5a3] hover:text-[#003135]'
                    }`}
                  >
                    {yr === 'ALL' ? 'All (2,3,4)' : yr === 2 ? '2nd Yr' : yr === 3 ? '3rd Yr' : '4th Yr'}
                  </button>
                ))}
              </div>
            </div>

            {/* Bounded Scroll Container */}
            <div className="overflow-y-auto max-h-[calc(100vh-385px)] pr-1 space-y-2.5">
              {displayedCohorts.map((group) => (
                <div key={group.year} className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-[#003135] dark:text-[#e0f2fe] flex items-center gap-1.5">
                      <GraduationCap size={13} className="text-[#08747c] dark:text-[#55d6dc]" />
                      {group.label}
                    </span>
                    <span className="text-[10px] text-[#7a898c]">
                      {group.sections.length} Sections ({group.sections.map((s) => s.section).join(', ')})
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {group.sections.map(({ section, classInfo }) => {
                      const isLab = classInfo?.is_laboratory === 1 || Boolean(classInfo?.location?.toLowerCase().includes('lab'))
                      return (
                        <div
                          key={section}
                          className={`p-2 rounded-lg border flex flex-col justify-between transition-all ${
                            classInfo
                              ? isLab
                                ? 'border-[#08747c]/30 bg-[#f4faf9] dark:bg-[#062a2f]'
                                : 'border-[#dce4e3] dark:border-[#124349] bg-[#fafcfb] dark:bg-[#072529]'
                              : 'border-dashed border-[#dce4e3] dark:border-[#124349] bg-slate-50/50 dark:bg-[#031c1f]'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono text-[9px] font-bold px-1.5 py-0.2 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
                                Sec {section}
                              </span>
                              <span
                                className={`text-[8px] font-bold px-1 py-0.2 rounded uppercase ${
                                  classInfo
                                    ? isLab
                                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                      : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                    : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {classInfo ? (isLab ? 'LAB' : 'THEORY') : 'FREE'}
                              </span>
                            </div>

                            <h4
                              className="mt-1 text-[11px] font-bold text-[#003135] dark:text-[#e0f2fe] line-clamp-2 leading-tight"
                              title={classInfo?.subject_name || 'Free Slot / Library'}
                            >
                              {classInfo?.subject_name || 'Self Study / Available'}
                            </h4>
                          </div>

                          <div className="mt-1.5 pt-1 border-t border-[#edf2f1] dark:border-[#124349] space-y-0.5 text-[10px]">
                            <div className="flex items-center gap-1 text-[#526164] dark:text-[#a0c2bf] truncate">
                              <UserCheck size={10} className="shrink-0 text-[#08747c] dark:text-[#55d6dc]" />
                              <span className="truncate" title={classInfo?.faculty_name || 'Unassigned'}>
                                {classInfo?.faculty_name || 'Faculty Cabin'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 text-[#7a898c] truncate">
                              <MapPin size={10} className="shrink-0" />
                              <span className="truncate" title={classInfo?.room_number || classInfo?.location || 'Classroom'}>
                                {classInfo?.room_number ? classInfo.room_number.replace(/^Room\s+Room/i, 'Room') : 'Dept Hall'}
                              </span>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 mt-2 border-t border-[#edf2f1] dark:border-[#124349] flex items-center justify-between text-[11px]">
            <span className="text-[#7a898c]">Showing active cohort assignments for {activeDay} Period {selectedPeriod}</span>
            <button
              type="button"
              onClick={() => onNavigate('availability')}
              className="text-[#08747c] dark:text-[#55d6dc] font-semibold hover:underline flex items-center gap-0.5"
            >
              Campus Facility Hub <ChevronRight size={12} />
            </button>
          </div>
        </Panel>

        {/* Right Column (5 cols): Streamlined HOD Decision Queue & Quick Overview Cards */}
        <div className="lg:col-span-5 flex flex-col gap-3 justify-between">
          {/* Card 1: Department Staffing & Lab Snapshot (Deep lookup lives in Faculty Navigator & Laboratories tabs) */}
          <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl shadow-xs space-y-2.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-[#edf2f1] dark:border-[#124349]">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
                {dept} Snapshot (Period P{selectedPeriod})
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('faculty_navigator')}
                className="text-[11px] font-semibold text-[#08747c] dark:text-[#55d6dc] hover:underline cursor-pointer"
              >
                Faculty Navigator →
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => onNavigate('people')}
                className="text-left p-2.5 rounded-xl border border-[#e8efee] dark:border-[#124349] bg-[#f9fbfa] dark:bg-[#042024] hover:border-[#08747c] transition cursor-pointer"
              >
                <span className="block text-[10px] font-bold uppercase text-[#647376] dark:text-[#8ea5a3]">Faculty Status</span>
                <span className="mt-0.5 block text-sm font-bold text-[#003135] dark:text-[#55d6dc]">
                  {facultyCounts.free} Free · {facultyCounts.inSession} Busy
                </span>
                <span className="block text-[10px] text-[#7a898c]">{facultyList.length} Total Dept Roster</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('labs')}
                className="text-left p-2.5 rounded-xl border border-[#e8efee] dark:border-[#124349] bg-[#f9fbfa] dark:bg-[#042024] hover:border-[#08747c] transition cursor-pointer"
              >
                <span className="block text-[10px] font-bold uppercase text-[#647376] dark:text-[#8ea5a3]">Department Labs</span>
                <span className="mt-0.5 block text-sm font-bold text-emerald-700 dark:text-emerald-400">
                  {freeLabsCount} Free / {deptLabs.length} Labs
                </span>
                <span className="block text-[10px] text-[#7a898c]">Open Labs &amp; Faults →</span>
              </button>
            </div>
          </Panel>

          {/* Card 2: Unified HOD Decision Queue (Pending Lab Approvals + Faculty Substitutions) */}
          <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl shadow-xs flex-1 flex flex-col justify-between space-y-2.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-[#edf2f1] dark:border-[#124349]">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc] flex items-center gap-1.5">
                <ClipboardCheck size={14} />
                HOD Approval Queue ({totalPendingRequests})
              </h3>
              <div className="flex items-center gap-2 text-[11px] font-semibold">
                <button type="button" onClick={() => onNavigate('bookings')} className="text-[#08747c] dark:text-[#55d6dc] hover:underline cursor-pointer">
                  Bookings ({pendingBookings.length})
                </button>
                <span className="text-[#c8d4d3]">·</span>
                <button type="button" onClick={() => onNavigate('substitutions')} className="text-[#08747c] dark:text-[#55d6dc] hover:underline cursor-pointer">
                  Subs ({pendingSubs.length})
                </button>
              </div>
            </div>

            {totalPendingRequests === 0 ? (
              <div className="p-4 rounded-xl border border-[#e8efee] dark:border-[#124349] bg-[#fbfdfc] dark:bg-[#042024] text-xs text-[#526164] dark:text-[#8ea5a3] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={15} className="text-emerald-500 shrink-0" />
                  <span>All {dept} lab bookings and substitution requests are reviewed.</span>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[250px] overflow-y-auto pr-1">
                {pendingBookings.slice(0, 4).map((b: any) => (
                  <div
                    key={b.booking_id}
                    className="p-2.5 rounded-lg border border-amber-200 dark:border-amber-900/40 bg-amber-50/40 dark:bg-[#2b1f09] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <h4 className="font-bold text-[#003135] dark:text-[#e0f2fe] text-[11px] truncate">
                        Lab Request: {b.title || 'Reservation'}
                      </h4>
                      <span className="text-[10px] text-[#647376] dark:text-[#8ea5a3] block truncate">
                        {b.lab_name} · {b.booking_date || b.day_of_week} P{b.period_index || 1} ({b.requester_name})
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={actioningId === b.booking_id}
                        onClick={() => handleBookingAction(b.booking_id, 'APPROVE')}
                        className="rounded bg-[#024950] px-2 py-1 text-[10px] font-bold text-white hover:bg-[#003135] disabled:opacity-50 cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        disabled={actioningId === b.booking_id}
                        onClick={() => handleBookingAction(b.booking_id, 'REJECT')}
                        className="rounded border border-red-200 dark:border-red-900/40 bg-white dark:bg-[#072a2f] px-1.5 py-1 text-[10px] font-bold text-red-600 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
                {pendingSubs.slice(0, 4).map((s: any) => (
                  <div
                    key={s.substitution_id}
                    className="p-2.5 rounded-lg border border-amber-200 dark:border-amber-900/40 bg-amber-50/40 dark:bg-[#2b1f09] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <h4 className="font-bold text-[#003135] dark:text-[#e0f2fe] text-[11px] truncate">
                        Substitution: {s.subject_code || s.subject_name} (Sec {s.section_name})
                      </h4>
                      <span className="text-[10px] text-[#647376] dark:text-[#8ea5a3] block truncate">
                        {s.original_faculty_name} → {s.substitute_faculty_name} · {s.day_of_week} P{s.period_index}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={actioningId === s.substitution_id}
                        onClick={() => handleSubAction(s.substitution_id, 'APPROVE')}
                        className="rounded bg-[#024950] px-2 py-1 text-[10px] font-bold text-white hover:bg-[#003135] disabled:opacity-50 cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        disabled={actioningId === s.substitution_id}
                        onClick={() => handleSubAction(s.substitution_id, 'REJECT')}
                        className="rounded border border-red-200 dark:border-red-900/40 bg-white dark:bg-[#072a2f] px-1.5 py-1 text-[10px] font-bold text-red-600 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      </div>

      {inspectedFacility && (
        <FacilityScheduleModal
          facilityId={inspectedFacility.id}
          facilityName={inspectedFacility.name}
          onClose={() => setInspectedFacility(null)}
          onBookSlot={(fid, day, p, lid) => {
            setInspectedFacility(null)
            onBookLabSlot?.(fid, day, p, lid)
          }}
        />
      )}
    </div>
  )
}

export function CoordinatorOverviewDeck({
  user,
  clockState,
  onNavigate,
}: {
  user: BackendUser
  clockState: ScheduleState
  onNavigate: (s: AcademicScreen) => void
}) {
  const dept = user.departmentId || 'CSE'
  const stagedRes = useLiveResource<{
    success: boolean
    data: Array<{ document_id?: string; doc_id?: string; status?: string; original_filename?: string; created_at?: string }>
  }>(`/api/v1/timetables/ingest/staged?department=${encodeURIComponent(dept)}`)

  const workloadRes = useLiveResource<{
    success: boolean
    data: Array<{ staff_id: string; is_overloaded?: boolean }>
  }>(`/api/v1/timetables/faculty-workload?department=${encodeURIComponent(dept)}`)

  const subsRes = useLiveResource<{
    success: boolean
    data: Array<{ substitution_id: string; status: string }>
  }>(`/api/v1/substitutions?department=${encodeURIComponent(dept)}`)

  const stagedDocs = stagedRes.data?.data || []
  const stagedPendingCount = stagedDocs.filter((d) => String(d.status || '').toUpperCase() === 'STAGED').length
  const publishedDocsCount = stagedDocs.filter((d) => String(d.status || '').toUpperCase() === 'COMMITTED').length
  const overloadedCount = (workloadRes.data?.data || []).filter((f) => f.is_overloaded).length
  const pendingSubsCount = (subsRes.data?.data || []).filter((s) => String(s.status || '').toUpperCase() === 'PENDING').length

  return (
    <div className="space-y-5">
      {/* Coordinator Command Banner */}
      <Panel tone="inverse" className="p-4 sm:p-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/10 text-xl font-bold backdrop-blur-xs border border-white/20">
              <CalendarDays size={24} className="text-[#55d6dc]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#55d6dc] text-[#003135] uppercase whitespace-nowrap shrink-0">
                  Academic Coordinator · {dept}
                </span>
                <span className="text-xs text-white/80">Timetable Authoring &amp; Clash Control</span>
              </div>
              <h2 className="mt-1 text-lg font-bold text-white tracking-tight">{user.fullName}</h2>
              <p className="text-xs text-white/70">
                Active Period: {clockState.day === 'SUNDAY' ? 'MONDAY' : clockState.day} P{clockState.period || 1} · Ingestion, Slot Review &amp; Substitution Proposals
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('timetable')}
              className="px-3.5 py-2 rounded-lg bg-white text-[#003135] text-xs font-bold hover:bg-[#eaf5f4] transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <CalendarDays size={14} />
              Timetable Editor
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ingestion')}
              className="px-3.5 py-2 rounded-lg bg-white/15 text-white text-xs font-semibold hover:bg-white/25 transition backdrop-blur-xs flex items-center gap-1.5 cursor-pointer"
            >
              <FileUp size={14} />
              Upload Timetable
            </button>
            <button
              type="button"
              onClick={() => onNavigate('faculty_navigator')}
              className="px-3.5 py-2 rounded-lg bg-white/15 text-white text-xs font-semibold hover:bg-white/25 transition backdrop-blur-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Users size={14} />
              Faculty Navigator
            </button>
            <button
              type="button"
              onClick={() => onNavigate('substitutions')}
              className="px-3.5 py-2 rounded-lg bg-white/15 text-white text-xs font-semibold hover:bg-white/25 transition backdrop-blur-xs flex items-center gap-1.5 cursor-pointer"
            >
              <UserCheck size={14} />
              Propose Substitution
            </button>
          </div>
        </div>
      </Panel>

      {/* Department Scheduling KPI Strip (No overlap with Facility Availability hub) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('ingestion')}
          className="text-left rounded-2xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] p-3.5 shadow-xs hover:border-[#08747c] transition flex items-center justify-between cursor-pointer"
        >
          <div>
            <span className="block text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Staged Drafts</span>
            <span className="mt-0.5 text-xl font-bold text-[#003135] dark:text-[#55d6dc] block">{stagedPendingCount}</span>
            <span className="text-[10px] text-[#7a898c] dark:text-[#8ea5a3]">{publishedDocsCount} Committed uploads</span>
          </div>
          <FileUp size={22} className="text-[#08747c]/50" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('people')}
          className="text-left rounded-2xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] p-3.5 shadow-xs hover:border-[#08747c] transition flex items-center justify-between cursor-pointer"
        >
          <div>
            <span className="block text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Faculty Overload (&gt;18h)</span>
            <span className="mt-0.5 text-xl font-bold text-amber-700 dark:text-amber-400 block">{overloadedCount}</span>
            <span className="text-[10px] text-[#7a898c] dark:text-[#8ea5a3]">Out of {(workloadRes.data?.data || []).length} roster</span>
          </div>
          <Users size={22} className="text-amber-500/50" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('substitutions')}
          className="text-left rounded-2xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] p-3.5 shadow-xs hover:border-[#08747c] transition flex items-center justify-between cursor-pointer"
        >
          <div>
            <span className="block text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Open Sub Proposals</span>
            <span className="mt-0.5 text-xl font-bold text-[#08747c] dark:text-[#55d6dc] block">{pendingSubsCount}</span>
            <span className="text-[10px] text-[#7a898c] dark:text-[#8ea5a3]">Awaiting HOD decision</span>
          </div>
          <UserCheck size={22} className="text-[#08747c]/50" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('availability')}
          className="text-left rounded-2xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] p-3.5 shadow-xs hover:border-[#08747c] transition flex items-center justify-between cursor-pointer"
        >
          <div>
            <span className="block text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Campus Space Matrix</span>
            <span className="mt-0.5 text-sm font-bold text-[#003135] dark:text-[#55d6dc] block">Inspect Rooms →</span>
            <span className="text-[10px] text-[#7a898c] dark:text-[#8ea5a3]">Classrooms &amp; seminar halls</span>
          </div>
          <Building2 size={22} className="text-[#08747c]/50" />
        </button>
      </div>
    </div>
  )
}


export function LabTechOverviewDeck({
  user,
  clockState,
  onNavigate,
}: {
  user: BackendUser
  clockState: ScheduleState
  onNavigate: (s: AcademicScreen) => void
}) {
  const labsRes = useLiveResource<{
    success: boolean
    data: Array<{ lab_id: string; name: string; room_number?: string; capacity?: number; has_active_maintenance?: boolean }>
  }>('/api/v1/laboratories?scope=MY_LABS')

  const bookingsRes = useLiveResource<{
    success: boolean
    data: Array<{ booking_id: string; lab_id?: string; lab_name?: string; title?: string; booking_date?: string; period_index?: number; status?: string }>
  }>('/api/v1/laboratories/all-bookings')

  const incidentsRes = useLiveResource<{
    success: boolean
    data: Array<{ incident_id: string; status?: string }>
  }>('/api/v1/laboratories/incidents')

  const myLabs = labsRes.data?.data || []
  const confirmedBookings = useMemo(
    () => (bookingsRes.data?.data || []).filter((b) => ['CONFIRMED', 'APPROVED'].includes(String(b.status || '').toUpperCase())).slice(0, 6),
    [bookingsRes.data]
  )
  const openIncidentsCount = useMemo(
    () => (incidentsRes.data?.data || []).filter((i) => !['RESOLVED', 'CLOSED'].includes(String(i.status || '').toUpperCase())).length,
    [incidentsRes.data]
  )

  return (
    <div className="space-y-5">
      {/* Lab Tech Banner */}
      <Panel tone="inverse" className="p-4 sm:p-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/10 text-xl font-bold backdrop-blur-xs border border-white/20">
              <FlaskConical size={24} className="text-[#55d6dc]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#55d6dc] text-[#003135] uppercase whitespace-nowrap shrink-0">
                  Lab In-Charge Operations
                </span>
                <span className="text-xs text-white/80">{user.departmentId || 'Department'} Custody</span>
              </div>
              <h2 className="mt-1 text-lg font-bold text-white tracking-tight">{user.fullName}</h2>
              <p className="text-xs text-white/70">
                Active Slot: {clockState.day === 'SUNDAY' ? 'MONDAY' : clockState.day} P{clockState.period || 1} · Equipment Maintenance &amp; Confirmed Practical Prep
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('my_timetable')}
              className="px-3.5 py-2 rounded-lg bg-white text-[#003135] text-xs font-bold hover:bg-[#eaf5f4] transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <CalendarDays size={14} />
              Lab Timetable
            </button>
            <button
              type="button"
              onClick={() => onNavigate('labs')}
              className="px-3.5 py-2 rounded-lg bg-white/15 text-white text-xs font-semibold hover:bg-white/25 transition backdrop-blur-xs flex items-center gap-1.5 cursor-pointer"
            >
              <FlaskConical size={14} />
              Custody Labs &amp; Faults
            </button>
            <button
              type="button"
              onClick={() => onNavigate('bookings')}
              className="px-3.5 py-2 rounded-lg bg-white/15 text-white text-xs font-semibold hover:bg-white/25 transition backdrop-blur-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Clock size={14} />
              Confirmed Schedule
            </button>
          </div>
        </div>
      </Panel>

      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-3">
        <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] flex items-center justify-between">
          <div>
            <span className="block text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Assigned Custody Labs</span>
            <span className="mt-0.5 text-xl font-bold text-[#003135] dark:text-[#55d6dc]">{myLabs.length}</span>
          </div>
          <FlaskConical size={22} className="text-[#08747c]/50" />
        </Panel>
        <Panel className="p-3.5 border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/60 dark:bg-[#062c1e]/60 flex items-center justify-between">
          <div>
            <span className="block text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">Upcoming Confirmed</span>
            <span className="mt-0.5 text-xl font-bold text-emerald-700 dark:text-emerald-400">{confirmedBookings.length}</span>
          </div>
          <CheckCircle2 size={22} className="text-emerald-500/60" />
        </Panel>
        <Panel className="p-3.5 border border-amber-200 dark:border-amber-900/40 bg-amber-50/60 dark:bg-[#38260a]/60 flex items-center justify-between">
          <div>
            <span className="block text-[11px] font-semibold text-amber-800 dark:text-amber-300">Open Equipment Incidents</span>
            <span className="mt-0.5 text-xl font-bold text-amber-700 dark:text-amber-400">{openIncidentsCount}</span>
          </div>
          <AlertTriangle size={22} className="text-amber-500/60" />
        </Panel>
      </div>

      {/* Custody Labs Status + Today's Confirmed Prep List */}
      <div className="grid gap-4 md:grid-cols-2">
        <Panel className="p-4 border border-[#dce4e3] dark:border-[#124349]">
          <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-[#edf2f1] dark:border-[#124349]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
              My Custody Labs Status
            </h3>
            <button type="button" onClick={() => onNavigate('labs')} className="text-[11px] font-semibold text-[#08747c] hover:underline cursor-pointer">
              Manage Incidents →
            </button>
          </div>
          {myLabs.length === 0 ? (
            <p className="p-4 text-center text-xs text-[#7a898c]">Open Assigned Labs workspace to view department laboratories.</p>
          ) : (
            <div className="space-y-2">
              {myLabs.slice(0, 6).map((lab) => (
                <div key={lab.lab_id} className="p-2.5 rounded-lg border border-[#e8efee] dark:border-[#124349] bg-[#f9fbfa] dark:bg-[#042024] flex items-center justify-between">
                  <div>
                    <strong className="text-xs font-bold text-[#003135] dark:text-[#e0f2fe] block">{lab.name}</strong>
                    <span className="text-[10px] text-[#647376] dark:text-[#8ea5a3]">Room {lab.room_number || '-'} · {lab.capacity || 60} Seats</span>
                  </div>
                  <span className={`font-mono text-[9px] font-bold px-2 py-0.5 rounded ${
                    lab.has_active_maintenance
                      ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                      : 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                  }`}>
                    {lab.has_active_maintenance ? 'MAINTENANCE' : 'OPERATIONAL'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel className="p-4 border border-[#dce4e3] dark:border-[#124349]">
          <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-[#edf2f1] dark:border-[#124349]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
              Confirmed Practical Prep Queue
            </h3>
            <button type="button" onClick={() => onNavigate('bookings')} className="text-[11px] font-semibold text-[#08747c] hover:underline cursor-pointer">
              Full Schedule →
            </button>
          </div>
          {confirmedBookings.length === 0 ? (
            <p className="p-4 text-center text-xs text-[#7a898c]">No confirmed extra lab bookings queued right now.</p>
          ) : (
            <div className="space-y-2">
              {confirmedBookings.map((b) => (
                <div key={b.booking_id} className="p-2.5 rounded-lg border border-[#e8efee] dark:border-[#124349] bg-[#f9fbfa] dark:bg-[#042024] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <strong className="text-xs font-bold text-[#003135] dark:text-[#e0f2fe] block truncate">{b.title}</strong>
                    <span className="text-[10px] text-[#647376] dark:text-[#8ea5a3] block truncate">
                      {b.lab_name || b.lab_id} · {b.booking_date} (P{b.period_index || 1})
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[9px] font-bold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300">
                    CONFIRMED
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}


export function DeanOverviewDeck({
  user,
  clockState,
  onNavigate,
}: {
  user: BackendUser
  clockState: ScheduleState
  onNavigate: (s: AcademicScreen) => void
}) {
  const { schools, departments, loading: dirLoading } = useInstitutionalDirectory()
  const mySchool = useMemo(
    () =>
      schools.find(
        (s) =>
          (user.schoolId && s.school_id === user.schoolId) ||
          (user.email && s.dean_email?.toLowerCase() === user.email.toLowerCase())
      ) || null,
    [schools, user.schoolId, user.email]
  )
  const scopedSchools = useMemo(() => (mySchool ? [mySchool] : schools), [mySchool, schools])
  const [selectedSchool, setSelectedSchool] = useState<string>('ALL')
  useEffect(() => {
    if (mySchool) setSelectedSchool(mySchool.school_id)
  }, [mySchool?.school_id])

  const activeDeanSchool = mySchool?.school_id || user.schoolId || (selectedSchool !== 'ALL' ? selectedSchool : '')
  const liveClassesRes = useLiveResource<{
    success: boolean
    data: Array<any>
  }>(`/api/v1/availability/live-classes?day=${clockState.day === 'SUNDAY' ? 'MONDAY' : clockState.day}&period=${clockState.period || 1}${activeDeanSchool ? `&school=${encodeURIComponent(activeDeanSchool)}` : ''}`)

  const pendingLabsRes = useLiveResource<{
    success: boolean
    data: Array<any>
  }>('/api/v1/laboratories/pending-requests')

  const filteredDepts = useMemo(() => {
    if (mySchool) {
      return departments.filter((d: any) => d.school_id === mySchool.school_id)
    }
    if (selectedSchool === 'ALL') return departments
    return departments.filter((d: any) => d.school_id === selectedSchool)
  }, [departments, mySchool, selectedSchool])

  const totalDeanFaculty = filteredDepts.reduce((sum: number, d: any) => sum + Number(d.faculty_count ?? 0), 0)
  const totalDeanLabs = filteredDepts.reduce((sum: number, d: any) => sum + Number(d.laboratories_count ?? 0), 0)
  const pendingRequests = (pendingLabsRes.data?.data || []).length

  return (
    <div className="space-y-4">
      {/* Dean Executive Governance Banner */}
      <Panel tone="inverse" className="p-3.5 sm:p-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 text-xl font-bold backdrop-blur-xs border border-white/20">
              <GraduationCap size={24} className="text-[#55d6dc]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#55d6dc] text-[#003135] uppercase whitespace-nowrap shrink-0">
                  Executive Dean
                </span>
                <span className="text-xs text-white/80">
                  {mySchool ? `${mySchool.school_id} · ${mySchool.name}` : 'School Governance Scope'}
                </span>
              </div>
              <h2 className="mt-0.5 text-base font-bold text-white tracking-tight">{user.fullName}</h2>
              <p className="text-[11px] text-white/70">
                School Governance Tree · Multi-Department Curricular Oversight · Verified Governance
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('availability')}
              className="px-3 py-1.5 rounded-lg bg-white text-[#003135] text-xs font-bold hover:bg-[#eaf5f4] transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Building2 size={13} />
              School Vacancy Matrix
            </button>
            <button
              type="button"
              onClick={() => onNavigate('feedback')}
              className="px-3 py-1.5 rounded-lg bg-white/15 text-white text-xs font-semibold hover:bg-white/25 transition backdrop-blur-xs flex items-center gap-1.5 cursor-pointer"
            >
              <MessageSquareText size={13} />
              School Feedback Queue
            </button>
          </div>
        </div>

        {/* Dean KPI Summary Strip */}
        <div className="mt-3.5 pt-3 border-t border-white/15 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-white/10 dark:bg-black/25 p-2.5 border border-white/10">
            <span className="block font-mono text-base font-bold text-[#55d6dc]">
              {dirLoading ? '…' : filteredDepts.length}
            </span>
            <span className="text-[10px] uppercase font-bold tracking-wider text-white/80">Governed Depts</span>
          </div>
          <div className="rounded-xl bg-white/10 dark:bg-black/25 p-2.5 border border-white/10">
            <span className="block font-mono text-base font-bold text-[#55d6dc]">
              {dirLoading ? '…' : totalDeanFaculty}
            </span>
            <span className="text-[10px] uppercase font-bold tracking-wider text-white/80">Teaching Faculty</span>
          </div>
          <div className="rounded-xl bg-white/10 dark:bg-black/25 p-2.5 border border-white/10">
            <span className="block font-mono text-base font-bold text-[#55d6dc]">
              {dirLoading ? '…' : totalDeanLabs}
            </span>
            <span className="text-[10px] uppercase font-bold tracking-wider text-white/80">Laboratories</span>
          </div>
          <div className="rounded-xl bg-white/10 dark:bg-black/25 p-2.5 border border-white/10">
            <span className="block font-mono text-base font-bold text-amber-300">
              {pendingRequests}
            </span>
            <span className="text-[10px] uppercase font-bold tracking-wider text-white/80">Pending Approvals</span>
          </div>
        </div>

        {/* School Filter Bar (only rendered when multi-school view applies) */}
        {!mySchool && (
          <div className="mt-3 pt-2.5 border-t border-white/15">
            <div className="text-[11px] font-semibold text-white/70 mb-2 uppercase tracking-wider">
              Filter Departments By School:
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedSchool('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  selectedSchool === 'ALL'
                    ? 'bg-white text-[#003135] shadow-xs'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                All Schools ({schools.length}) · {departments.length} Depts
              </button>
              {scopedSchools.map((s) => (
                <button
                  key={s.school_id}
                  type="button"
                  onClick={() => setSelectedSchool(s.school_id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    selectedSchool === s.school_id
                      ? 'bg-[#55d6dc] text-[#003135] shadow-xs'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {s.name} ({filteredDepts.length} Depts · {totalDeanFaculty} Faculty)
                </button>
              ))}
            </div>
          </div>
        )}
      </Panel>

      {/* Structured School Tree and Departments View */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc] flex items-center gap-1.5">
              <Building2 size={14} />
              {selectedSchool === 'ALL' ? 'All Academic Engineering Departments' : `Departments under ${schools.find(s => s.school_id === selectedSchool)?.name}`}
            </h3>
            <p className="text-xs text-[#647376] dark:text-[#8ea5a3]">
              School → Department → Faculty / Labs / Master Schedules
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('departments')}
            className="text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:underline cursor-pointer"
          >
            Full Directory
          </button>
        </div>

        <div className="overflow-y-auto lg:max-h-[calc(100vh-520px)] max-h-[65vh] min-h-[220px] pr-1.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 stagger-grid">
          {filteredDepts.map((dept: any) => (
            <Panel
              key={dept.department_id}
              className="p-3 sm:p-3.5 flex flex-col justify-between card-interactive border border-[#dce4e3] dark:border-[#124349]"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e8efee] dark:bg-[#07363d] text-[#076970] dark:text-[#55d6dc]">
                      {dept.department_id}{dept.school_id ? ` · ${dept.school_id}` : ''}
                    </span>
                    <h4 className="mt-1 text-xs font-bold text-[#003135] dark:text-[#e0f2fe]">
                      {dept.name}
                    </h4>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#eaf5f0] text-[#1b6d53] dark:bg-[#072b22] dark:text-[#45c39c] uppercase">
                    Autonomous
                  </span>
                </div>
                <div className="mt-2 space-y-0.5 text-[11px] text-[#526164] dark:text-[#a0c2bf]">
                  <p><strong>HOD:</strong> {dept.hod_name || 'Department Head'}</p>
                  <p><strong>Dean:</strong> {dept.dean_name || 'School Dean'}</p>
                </div>
              </div>

              <div className="mt-3 pt-2 border-t border-[#edf2f1] dark:border-[#124349] flex items-center justify-between">
                <div className="flex items-center gap-2 text-[10px] text-[#7a898c]">
                  <span>{dept.faculty_count ?? 0} Faculty</span>
                  <span>·</span>
                  <span>{dept.laboratories_count ?? 0} Labs</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('gmritdu:select-dept', { detail: { department: dept.department_id } }))
                    onNavigate('availability')
                  }}
                  className="text-xs font-bold text-[#08747c] dark:text-[#55d6dc] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  Facilities <ChevronRight size={13} />
                </button>
              </div>
            </Panel>
          ))}
        </div>
      </div>
    </div>
  )
}


export function SuperAdminOverviewDeck({
  user,
  clockState,
  onNavigate,
}: {
  user: BackendUser
  clockState: ScheduleState
  onNavigate: (s: AcademicScreen) => void
}) {
  const deptsRes = useLiveResource<{
    success: boolean
    data: Array<any>
  }>('/api/v1/departments')

  const liveClassesRes = useLiveResource<{
    success: boolean
    data: Array<any>
  }>(`/api/v1/availability/live-classes?day=${clockState.day === 'SUNDAY' ? 'MONDAY' : clockState.day}&period=${clockState.period || 1}`)

  const telemetryRes = useLiveResource<{
    success: boolean
    data: {
      dbStats?: {
        departmentsCount?: number
        usersCount?: number
        staffCount?: number
        sectionsCount?: number
        timetableSlotsCount?: number
        eventsCount?: number
        totalAuditLogs?: number
        ledgerEntriesCount?: number
      }
    }
  }>('/api/v1/telemetry')

  const feedbackRes = useLiveResource<{
    success: boolean
    data: Array<{ status?: string; department_id?: string }>
  }>('/api/v1/feedback')

  const pendingLabsRes = useLiveResource<{
    success: boolean
    data: Array<any>
  }>('/api/v1/laboratories/pending-requests')

  const departments = deptsRes.data?.data || []
  const dbStats = telemetryRes.data?.data?.dbStats
  const feedbackList = feedbackRes.data?.data || []
  const pendingFeedback = feedbackList.filter((f) => {
    const s = String(f.status || 'PENDING').toUpperCase()
    return !['IMPLEMENTED', 'DISMISSED', 'RESOLVED', 'CLOSED'].includes(s)
  })
  const isOverviewLoading = (deptsRes.loading && !deptsRes.data) || (telemetryRes.loading && !telemetryRes.data)
  const resolvedFeedbackCount = feedbackList.length - pendingFeedback.length
  const resolutionPct = feedbackList.length > 0 ? Math.round((resolvedFeedbackCount / feedbackList.length) * 100) : 100
  const pendingDepts = Array.from(new Set(pendingFeedback.map((f) => f.department_id).filter(Boolean))).slice(0, 3)
  const pendingBookingsCount = (pendingLabsRes.data?.data || []).length

  return (
    <div className="space-y-4">
      {/* Executive Root Command Banner */}
      <Panel tone="inverse" className="p-3.5 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className="grid h-10 w-10 sm:h-12 sm:w-12 shrink-0 place-items-center rounded-xl sm:rounded-2xl bg-white/10 font-bold backdrop-blur-xs border border-white/20">
              <ShieldCheck size={22} className="text-[#55d6dc]" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#55d6dc] text-[#003135] uppercase tracking-wider whitespace-nowrap shrink-0">
                  System Administrator
                </span>
                <span className="text-[11px] sm:text-xs text-white/80 font-medium">Root Academic Command</span>
              </div>
              <h2 className="mt-1 text-base sm:text-lg font-bold text-white tracking-tight">Executive Institutional Command Center</h2>
              <p className="text-[11px] sm:text-xs text-white/75">
                GMR Institute of Technology · {dbStats?.departmentsCount ?? departments.length} Autonomous Departments · Real-Time Campus Operations
              </p>
            </div>
          </div>
        </div>

        {/* Real Telemetry Metric Grid */}
        <div className="mt-3.5 pt-3 border-t border-white/15 grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          <div className="rounded-xl bg-white/10 dark:bg-black/25 p-3 border border-white/10 flex items-center gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#55d6dc]/20 text-[#55d6dc]">
              <Building2 size={18} />
            </div>
            <div className="min-w-0">
              <span className="block font-mono text-base font-bold text-[#55d6dc] leading-tight">
                {isOverviewLoading ? <span className="inline-block h-4 w-10 rounded skeleton-shimmer align-middle" /> : (dbStats?.departmentsCount ?? departments.length)}
              </span>
              <span className="block text-[10px] uppercase font-bold tracking-wider text-white/80 truncate">Departments</span>
            </div>
          </div>

          <div className="rounded-xl bg-white/10 dark:bg-black/25 p-3 border border-white/10 flex items-center gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#55d6dc]/20 text-[#55d6dc]">
              <CalendarDays size={18} />
            </div>
            <div className="min-w-0">
              <span className="block font-mono text-base font-bold text-[#55d6dc] leading-tight">
                {isOverviewLoading ? <span className="inline-block h-4 w-10 rounded skeleton-shimmer align-middle" /> : (dbStats?.timetableSlotsCount ?? '—')}
              </span>
              <span className="block text-[10px] uppercase font-bold tracking-wider text-white/80 truncate">Master Slots</span>
            </div>
          </div>

          <div className="rounded-xl bg-white/10 dark:bg-black/25 p-3 border border-white/10 flex items-center gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-500/20 text-emerald-400">
              <Clock size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-base font-bold text-emerald-400 leading-tight">
                  {liveClassesRes.loading && !liveClassesRes.data ? <span className="inline-block h-4 w-8 rounded skeleton-shimmer align-middle" /> : extractLiveClasses(liveClassesRes.data).length}
                </span>
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              </div>
              <span className="block text-[10px] uppercase font-bold tracking-wider text-white/80 truncate">Active Classes (P{clockState.period || 1})</span>
            </div>
          </div>

          <div className="rounded-xl bg-white/10 dark:bg-black/25 p-3 border border-white/10 flex items-center gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#55d6dc]/20 text-[#55d6dc]">
              <ShieldCheck size={18} />
            </div>
            <div className="min-w-0">
              <span className="block font-mono text-base font-bold text-[#55d6dc] leading-tight">
                {isOverviewLoading ? <span className="inline-block h-4 w-10 rounded skeleton-shimmer align-middle" /> : (dbStats?.ledgerEntriesCount ?? dbStats?.totalAuditLogs ?? 'Verified')}
              </span>
              <span className="block text-[10px] uppercase font-bold tracking-wider text-white/80 truncate">Ledger Entries</span>
            </div>
          </div>
        </div>
      </Panel>

      {/* Main 2-Column Cockpit Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Column: Campus Department Utilization Rollup (Deep live slots live in Availability & Faculty Navigator) */}
        <Panel className="p-4 lg:col-span-7 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-[#edf2f1] dark:border-[#124349]">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc] flex items-center gap-1.5">
                <Building2 size={14} />
                Campus Department Utilization (Period {clockState.period || 1})
              </h3>
              <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                Live class counts, faculty staffing, and laboratory distribution across all {departments.length} departments
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('faculty_navigator')}
                className="text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:underline cursor-pointer"
              >
                Faculty Navigator
              </button>
              <span className="text-[#c8d4d3]">·</span>
              <button
                type="button"
                onClick={() => onNavigate('availability')}
                className="text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:underline cursor-pointer"
              >
                Space Matrix
              </button>
            </div>
          </div>

          {(() => {
            const running = extractLiveClasses(liveClassesRes.data)
            const activeByDept = new Map<string, number>()
            running.forEach((cls: any) => {
              const d = String(cls.department_id || 'CSE').toUpperCase()
              activeByDept.set(d, (activeByDept.get(d) || 0) + 1)
            })
            return (
              <div className="overflow-x-auto max-h-[340px] rounded-xl border border-[#e8efee] dark:border-[#124349]">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-[#f7f9f9] dark:bg-[#031d21] border-b border-[#dce4e3] dark:border-[#124349]">
                    <tr>
                      <th className="p-2.5 font-semibold text-[#003135] dark:text-[#55d6dc]">Department</th>
                      <th className="p-2.5 font-semibold text-[#526164] dark:text-[#8ea5a3]">Active (P{clockState.period || 1})</th>
                      <th className="p-2.5 font-semibold text-[#526164] dark:text-[#8ea5a3]">Faculty</th>
                      <th className="p-2.5 font-semibold text-[#526164] dark:text-[#8ea5a3]">Labs</th>
                      <th className="p-2.5 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Inspect</th>
                    </tr>
                  </thead>
                  <tbody>
                    {departments.map((d) => {
                      const activeCount = activeByDept.get(String(d.department_id).toUpperCase()) || 0
                      return (
                        <tr key={d.department_id} className="border-b border-[#edf2f1] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34]">
                          <td className="p-2.5">
                            <span className="font-mono font-bold text-[#08747c] dark:text-[#55d6dc]">{d.department_id}</span>
                            <span className="block text-[10px] text-[#647376] dark:text-[#8ea5a3] truncate max-w-[180px]">{d.name}</span>
                          </td>
                          <td className="p-2.5 font-mono font-bold text-[#003135] dark:text-[#e0f2fe]">
                            {activeCount} classes
                          </td>
                          <td className="p-2.5 font-mono text-[#526164] dark:text-[#9cb8b5]">
                            {d.faculty_count ?? 0}
                          </td>
                          <td className="p-2.5 font-mono text-[#526164] dark:text-[#9cb8b5]">
                            {d.lab_count ?? 0}
                          </td>
                          <td className="p-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => onNavigate('departments')}
                              className="rounded border border-[#d6dfde] dark:border-[#124349] px-2 py-0.5 text-[10px] font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#ebf7f6] cursor-pointer"
                            >
                              Details
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )
          })()}
        </Panel>

        {/* Right Column: Live Institutional Governance & Operations Console */}
        <Panel className="p-4 lg:col-span-5 border-l-4 border-l-[#08747c] bg-white dark:bg-[#062327]">
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-[#edf2f1] dark:border-[#124349]">
            <div className="flex items-center gap-2">
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-[#003135] text-white shrink-0">
                <CircleHelp size={16} className="text-[#55d6dc]" />
              </div>
              <div>
                <span className="font-mono text-[8px] font-bold px-1.5 py-0.2 rounded-full bg-[#e8efee] dark:bg-[#07363d] text-[#076970] dark:text-[#55d6dc] uppercase block w-fit">
                  Root Admin Governance
                </span>
                <h3 className="text-xs font-bold text-[#003135] dark:text-[#55d6dc] mt-0.5">
                  Campus Operations &amp; Support Desk
                </h3>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[9px] font-bold text-[#1b6d53] dark:text-[#45c39c] uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-[#1b6d53] animate-pulse" />
              Live Sync
            </span>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="p-2.5 rounded-xl border border-[#e2eae9] dark:border-[#124349] bg-[#f9fbfa] dark:bg-[#042428] flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold text-[#7a898c] uppercase block">Open Feedback Tickets</span>
                <span className="text-base font-bold text-[#003135] dark:text-[#55d6dc] mt-0.5 block">
                  {pendingFeedback.length} Pending
                </span>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block">
                  {pendingDepts.length > 0 ? `Departments: ${pendingDepts.join(', ')}` : 'All reported tickets resolved'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('feedback')}
                className="px-2.5 py-1 rounded-lg bg-[#08747c] hover:bg-[#065b61] text-white text-[11px] font-bold transition shadow-xs cursor-pointer"
              >
                Review
              </button>
            </div>

            <div className="p-2.5 rounded-xl border border-[#e2eae9] dark:border-[#124349] bg-[#f9fbfa] dark:bg-[#042428] flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold text-[#7a898c] uppercase block">Identity &amp; Lab Queue</span>
                <span className="text-base font-bold text-[#08747c] dark:text-[#55d6dc] mt-0.5 block">
                  {dbStats?.usersCount ?? '—'} Accounts · {dbStats?.staffCount ?? '—'} Staff
                </span>
                <span className="text-[10px] text-[#647376] dark:text-[#8ea5a3] block">
                  {pendingBookingsCount} pending lab reservation requests
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(pendingBookingsCount > 0 ? 'bookings' : 'users')}
                className="px-2.5 py-1 rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] text-[11px] font-bold text-[#003135] dark:text-[#55d6dc] hover:bg-[#edf2f1] cursor-pointer"
              >
                {pendingBookingsCount > 0 ? 'Bookings' : 'Users'}
              </button>
            </div>

            <div className="p-2.5 rounded-xl border border-[#e2eae9] dark:border-[#124349] bg-[#f9fbfa] dark:bg-[#042428]">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-[#7a898c] uppercase">Feedback Resolution Rate</span>
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  {resolvedFeedbackCount} / {feedbackList.length} Resolved ({resolutionPct}%)
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden mt-1.5">
                <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${resolutionPct}%` }} />
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('feedback')}
              className="w-full py-2 rounded-xl border border-[#d6dfde] dark:border-[#175259] bg-[#fafcfb] dark:bg-[#072a2f] text-xs font-bold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#edf2f1] dark:hover:bg-[#0a383e] transition text-center flex items-center justify-center gap-1 cursor-pointer"
            >
              Review All Inquiries <ChevronRight size={13} />
            </button>
          </div>
        </Panel>
      </div>
    </div>
  )
}

export function RoleAdaptiveOverviewDashboard({
  user,
  clockState,
  simulatedPeriod,
  onSetSimulatedPeriod,
  onNavigate,
  onInspectFaculty,
  onBookLabSlot,
}: {
  user: BackendUser
  clockState: ScheduleState
  simulatedPeriod: number | null
  onSetSimulatedPeriod: (p: number | null) => void
  onNavigate: (s: AcademicScreen) => void
  onInspectFaculty?: (staffId: string, name: string) => void
  onBookLabSlot?: (roomId: string, day: string, period: number, labId?: string | null) => void
}) {
  return (
    <div className="space-y-3.5">
      {/* Operating Bell Simulator Bar (hidden on DEPT_ADMIN since HOD banner embeds Period LIVE | P1..P7 switcher) */}
      {user.role !== 'DEPT_ADMIN' && (
        <OperatingBellSimulatorRail
          currentPeriod={clockState.period}
          simulatedPeriod={simulatedPeriod}
          onSelectPeriod={onSetSimulatedPeriod}
        />
      )}

      {/* Role-Specific Deck */}
      {user.role === 'STUDENT' && (
        <StudentOverviewDeck user={user} clockState={clockState} onNavigate={onNavigate} />
      )}
      {user.role === 'TEACHING_STAFF' && (
        <FacultyOverviewDeck user={user} clockState={clockState} onNavigate={onNavigate} />
      )}
      {user.role === 'DEPT_ADMIN' && (
        <DeptAdminOverviewDeck
          user={user}
          clockState={clockState}
          simulatedPeriod={simulatedPeriod}
          onSetSimulatedPeriod={onSetSimulatedPeriod}
          onNavigate={onNavigate}
          onInspectFaculty={onInspectFaculty}
          onBookLabSlot={onBookLabSlot}
        />
      )}
      {user.role === 'COORDINATOR' && (
        <CoordinatorOverviewDeck user={user} clockState={clockState} onNavigate={onNavigate} />
      )}
      {user.role === 'NON_TEACHING_STAFF' && (
        <LabTechOverviewDeck user={user} clockState={clockState} onNavigate={onNavigate} />
      )}
      {user.role === 'DEAN' && (
        <DeanOverviewDeck user={user} clockState={clockState} onNavigate={onNavigate} />
      )}
      {user.role === 'SUPER_ADMIN' && (
        <SuperAdminOverviewDeck user={user} clockState={clockState} onNavigate={onNavigate} />
      )}
    </div>
  )
}
