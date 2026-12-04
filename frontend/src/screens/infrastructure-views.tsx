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

import { useRoleScopeDepts, DepartmentOptions, FORM_MODAL_BACKDROP_CLASS, FORM_MODAL_SCRIM_CLASS, FORM_MODAL_PANEL_CLASS, FORM_MODAL_HEADER_CLASS, FORM_MODAL_CLOSE_CLASS, FORM_LABEL_CLASS, FORM_INPUT_CLASS, FORM_TEXTAREA_CLASS, FORM_CANCEL_BTN_CLASS, FORM_SUBMIT_BTN_CLASS, ACADEMIC_DAYS, Panel, ConfirmActionModal } from '../components/shared/app-primitives'
import { FacultyScheduleModal, FacilityScheduleModal } from '../components/cards/domain-cards'
export function FacilityAvailabilityHub({
  user,
  clockState,
  onNavigate,
  onOpenBooking,
}: {
  user: BackendUser
  clockState: ScheduleState
  onNavigate: (screen: AcademicScreen) => void
  onOpenBooking?: (facilityId: string, day: string, period: number, duration: number, labId?: string | null) => void
}) {
  const currentDay = clockState.day === 'SUNDAY' ? 'MONDAY' : clockState.day
  const currentPeriod = clockState.period || 1

  const [hubMode, setHubMode] = useState<'facilities' | 'faculty'>('facilities')
  const [selectedDay, setSelectedDay] = useState<string>(currentDay)
  const [selectedPeriod, setSelectedPeriod] = useState<number>(currentPeriod)
  const { isGlobal, deanSchool, allowedDepts, defaultDept, canGovernDept } = useRoleScopeDepts(user)
  const singleDeptMode = !isGlobal && user.role !== 'DEAN'
  const [selectedDuration, setSelectedDuration] = useState<number>(1)
  const [facilityType, setFacilityType] = useState<'ALL' | 'LABORATORY' | 'CLASSROOM'>('ALL')
  const [department, setDepartment] = useState<string>(() => (singleDeptMode ? defaultDept : 'ALL'))
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AVAILABLE' | 'OCCUPIED'>('ALL')
  const [facultyFilter, setFacultyFilter] = useState<'ALL' | 'FREE' | 'BUSY'>('FREE')
  const [searchQuery, setSearchQuery] = useState('')
  const [blockFilter, setBlockFilter] = useState<string>('ALL')
  const [capacityFilter, setCapacityFilter] = useState<'ALL' | '<50' | '50-70' | '>70'>('ALL')
  const [sortBy, setSortBy] = useState<'status' | 'room_asc' | 'capacity_desc' | 'capacity_asc' | 'dept_asc'>('status')
  const [inspectedFacility, setInspectedFacility] = useState<{ id: string; name: string } | null>(null)
  const [inspectedFaculty, setInspectedFaculty] = useState<{ id: string; name: string } | null>(null)
  const [showAddClassroom, setShowAddClassroom] = useState(false)
  const [editingFacility, setEditingFacility] = useState<{
    facility_id: string
    department_id: string
    room_number: string
    name: string
    facility_type: string
    capacity: number
    equipment_details: string | null
  } | null>(null)
  const [deletingFacility, setDeletingFacility] = useState<{ id: string; label: string } | null>(null)
  const [deletingFacilityLoading, setDeletingFacilityLoading] = useState(false)
  const [deletingFacilityError, setDeletingFacilityError] = useState<string | null>(null)
  const [cancellingEventId, setCancellingEventId] = useState<string | null>(null)
  const canCreateFacility = ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR'].includes(user.role)
  const canManageEvents = ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN'].includes(user.role)

  useEffect(() => {
    if (singleDeptMode && defaultDept && department !== defaultDept) {
      setDepartment(defaultDept)
    }
  }, [singleDeptMode, defaultDept, department])

  const handleConfirmDeleteFacility = async () => {
    if (!deletingFacility) return
    setDeletingFacilityLoading(true)
    setDeletingFacilityError(null)
    try {
      const raw = await backendFetch(`/api/v1/availability/facilities/${encodeURIComponent(deletingFacility.id)}`, {
        method: 'DELETE',
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.success === false) throw new Error(res?.message || 'Failed to delete facility')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: res?.message || 'Facility removed from registry.', type: 'success' },
      }))
      setDeletingFacility(null)
      window.dispatchEvent(new Event('gmritdu:data-change'))
      resource.retry()
    } catch (err: any) {
      setDeletingFacilityError(err?.message || 'Failed to delete facility.')
    } finally {
      setDeletingFacilityLoading(false)
    }
  }

  useEffect(() => {
    if (clockState.period !== null) setSelectedPeriod(clockState.period)
  }, [clockState.period])

  const deanSchoolParam = user.role === 'DEAN' && department === 'ALL' && (user.schoolId || deanSchool?.school_id)
    ? `&school=${encodeURIComponent(user.schoolId || deanSchool?.school_id || '')}`
    : ''
  const effectiveDeptParam = singleDeptMode ? defaultDept : department
  const endpoint = `/api/v1/availability?day=${encodeURIComponent(selectedDay)}&period=${selectedPeriod}&duration=${selectedDuration}&type=${facilityType}&department=${encodeURIComponent(effectiveDeptParam)}${deanSchoolParam}&status=${statusFilter}&q=${encodeURIComponent(searchQuery)}`
  const freeFacultyEndpoint =
    hubMode === 'faculty'
      ? `/api/v1/availability/free-faculty?day=${encodeURIComponent(selectedDay)}&period=${selectedPeriod}${effectiveDeptParam !== 'ALL' ? `&department=${encodeURIComponent(effectiveDeptParam)}` : deanSchoolParam}`
      : null

  const freeFacultyRes = useLiveResource<{
    success: boolean
    data: {
      dayOfWeek: string
      periodIndex: number
      availableFacultyCount: number
      busyFacultyCount: number
      availableFaculty: Array<any>
      busyFaculty: Array<any>
    }
  }>(freeFacultyEndpoint)

  const resource = useLiveResource<{
    success: boolean
    data: {
      dayOfWeek: string
      periodIndex: number
      duration: number
      targetPeriods: number[]
      spanLabel: string
      counts: {
        total: number
        available: number
        occupied: number
        events: number
      }
      facilities: Array<{
        facility_id: string
        room_id: string
        lab_id: string | null
        facility_type: string
        name: string
        room_number: string
        department_id: string
        capacity: number
        equipment_details: string | null
        incharge: { staff_id: string; name: string; designation: string; email: string; photo_url?: string } | null
        co_incharge: { staff_id: string; name: string; designation: string; email: string } | null
        status: 'AVAILABLE' | 'OCCUPIED' | 'EVENT' | 'RESERVED'
        day_of_week: string
        period_index: number
        duration: number
        target_periods: number[]
        continuous_span: string
        conflicts_count: number
        all_conflicting_slots: Array<{
          period_index: number
          subject_code: string
          subject_name: string
          faculty_name: string
          cohort_label: string
        }>
        session?: {
          subject_code: string
          subject_name: string
          course_type: string
          cohort_label: string
          faculty_name: string
          start_time: string
          end_time: string
          is_substituted?: boolean
          substitute_faculty_name?: string
          is_continuous?: boolean
          continuous_label?: string
        } | null
        event?: {
          booking_id: string
          title: string
          club_name: string
          description?: string
          coordinator_name: string
          booked_by_user_id?: string | null
          start_time: string
          end_time: string
          status: string
        } | null
      }>
    }
  }>(endpoint)

  const data = resource.data?.data
  const facilities = data?.facilities || []
  const counts = data?.counts || { total: 0, available: 0, occupied: 0, events: 0 }
  const spanLabel = data?.spanLabel || `Period P${selectedPeriod}`

  const labFacilitiesCount = useMemo(() => facilities.filter((f) => f.facility_type === 'LABORATORY').length, [facilities])
  const classFacilitiesCount = useMemo(() => facilities.filter((f) => f.facility_type !== 'LABORATORY').length, [facilities])

  const isLiveBell = selectedDay === currentDay && selectedPeriod === currentPeriod

  const handleCancelEvent = async (bookingId: string) => {
    setCancellingEventId(bookingId)
    try {
      const raw = await backendFetch(`/api/v1/availability/bookings/${encodeURIComponent(bookingId)}`, {
        method: 'DELETE',
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.success === false) throw new Error(res?.message || 'Cancellation failed')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: res?.message || 'Facility reservation cancelled.', type: 'info' },
      }))
      window.dispatchEvent(new Event('gmritdu:data-change'))
      resource.retry()
    } catch (e) {
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `Cancellation error: ${e instanceof Error ? e.message : 'Failed'}`, type: 'error' },
      }))
    } finally {
      setCancellingEventId(null)
    }
  }

  const displayedFacilities = useMemo(() => {
    let list = [...facilities]
    if (blockFilter !== 'ALL') {
      list = list.filter((f) => {
        const roomNum = (f.room_number || '').toUpperCase()
        const name = (f.name || '').toUpperCase()
        if (blockFilter === 'DATA_CENTER') {
          return roomNum.includes('DC') || name.includes('DATA CENTER')
        }
        const bNum = blockFilter.replace('BLOCK_', '')
        return roomNum.startsWith(bNum) || roomNum.includes(`BLOCK ${bNum}`) || name.includes(`BLOCK ${bNum}`)
      })
    }
    if (capacityFilter === '<50') {
      list = list.filter((f) => f.capacity < 50)
    } else if (capacityFilter === '50-70') {
      list = list.filter((f) => f.capacity >= 50 && f.capacity <= 70)
    } else if (capacityFilter === '>70') {
      list = list.filter((f) => f.capacity > 70)
    }

    list.sort((a, b) => {
      if (sortBy === 'status') {
        const score = (s: string) => (s === 'AVAILABLE' ? 0 : s === 'RESERVED' || s === 'EVENT' ? 1 : 2)
        const diff = score(a.status) - score(b.status)
        if (diff !== 0) return diff
        return a.room_number.localeCompare(b.room_number)
      }
      if (sortBy === 'room_asc') return a.room_number.localeCompare(b.room_number)
      if (sortBy === 'capacity_desc') return b.capacity - a.capacity
      if (sortBy === 'capacity_asc') return a.capacity - b.capacity
      if (sortBy === 'dept_asc') return a.department_id.localeCompare(b.department_id)
      return 0
    })
    return list
  }, [facilities, blockFilter, capacityFilter, sortBy])

  return (
    <div className="space-y-2.5">
      {/* 1. Master Temporal & Spatial Control Suite */}
      <Panel className="p-3 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl space-y-2 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 border-b border-[#e8efee] dark:border-[#124349] pb-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[9px] font-bold px-1.5 py-0.2 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc] uppercase tracking-wider">
                CAMPUS SPACE MATRIX
              </span>
              <button
                type="button"
                onClick={() => onNavigate('faculty_navigator')}
                className="rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] px-2.5 py-0.5 text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#ebf7f6] transition cursor-pointer"
              >
                Need Free Faculty? Open Faculty Navigator →
              </button>
              {isLiveBell ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Synced with Live Campus Bell
                </span>
              ) : (
                <button
                  onClick={() => {
                    setSelectedDay(currentDay)
                    setSelectedPeriod(currentPeriod)
                  }}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#08747c] dark:text-[#55d6dc] hover:underline"
                >
                  <Clock size={11} />
                  Reset to Live Bell Now
                </button>
              )}
            </div>
            <h2 className="mt-0.5 text-sm font-bold text-[#003135] dark:text-[#55d6dc]">
              Evaluate Facility Vacancy at Any Academic Time
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Duration:</span>
            {[
              { val: 1, label: '1 Period (1 hr)' },
              { val: 2, label: '2 Periods (2 hrs - Lab Block)' },
              { val: 3, label: '3 Periods (3 hrs - Workshop)' },
            ].map((d) => (
              <button
                key={d.val}
                onClick={() => setSelectedDuration(d.val)}
                className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold transition ${selectedDuration === d.val
                    ? 'bg-[#024950] text-white shadow-xs'
                    : 'bg-[#f0f4f3] dark:bg-[#072a2f] text-[#526164] dark:text-[#8ea5a3] hover:text-[#003135]'
                  }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        {/* Days and Periods Selectors */}
        <div className="space-y-1.5">
          {/* Day Selector */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5 sm:pb-0">
            <span className="shrink-0 text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3] w-10 sm:w-12">Day:</span>
            {['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'].map((d) => {
              const isToday = d === currentDay
              const isSelected = selectedDay === d
              return (
                <button
                  key={d}
                  onClick={() => setSelectedDay(d)}
                  className={`relative shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition flex items-center gap-1.5 ${isSelected
                      ? 'bg-[#003135] dark:bg-[#55d6dc] text-white dark:text-[#003135] shadow-xs'
                      : 'bg-[#f4f7f6] dark:bg-[#072a2f] text-[#526164] dark:text-[#8ea5a3] hover:bg-[#e8efee] dark:hover:bg-[#0a353b]'
                    }`}
                >
                  {isToday && (
                    <span className={`h-1.5 w-1.5 rounded-full ${isSelected ? 'bg-amber-300 dark:bg-amber-600' : 'bg-[#08747c]'}`} />
                  )}
                  <span className="sm:hidden">{d.slice(0, 3)}</span>
                  <span className="hidden sm:inline">{d}</span>
                </button>
              )
            })}
          </div>

          {/* Period Selector */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5 sm:pb-0">
            <span className="shrink-0 text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3] w-10 sm:w-12">Period:</span>
            {[1, 2, 3, 4, 5, 6, 7].map((p) => {
              const isNow = p === currentPeriod && selectedDay === currentDay
              const isSelected = selectedPeriod === p
              const bell = bellSchedule.find((b) => b.period === p)
              const timeRange = bell ? `${bell.startsAt}–${bell.endsAt}` : `P${p}`
              return (
                <button
                  key={p}
                  onClick={() => setSelectedPeriod(p)}
                  className={`shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-semibold transition flex flex-col items-center leading-tight ${isSelected
                      ? 'bg-[#08747c] text-white shadow-xs'
                      : 'bg-[#f4f7f6] dark:bg-[#072a2f] text-[#526164] dark:text-[#8ea5a3] hover:bg-[#e8efee] dark:hover:bg-[#0a353b]'
                    }`}
                >
                  <span className="flex items-center gap-1">
                    {isNow && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />}
                    P{p}
                  </span>
                  <span className={`text-[8px] font-normal ${isSelected ? 'text-white/80' : 'text-[#8fa09d]'}`}>
                    {timeRange}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Facility Type, Department, Status, Search Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1.5 border-t border-[#e8efee] dark:border-[#124349]">
          <div>
            <label className="block text-[9px] font-semibold text-[#647376] dark:text-[#8ea5a3] uppercase mb-0.5">
              Facility Type
            </label>
            <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-0.5">
              {(['ALL', 'LABORATORY', 'CLASSROOM'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setFacilityType(t)}
                  className={`flex-1 rounded-md py-0.5 text-[10px] font-semibold transition ${facilityType === t
                      ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                      : 'text-[#647376] dark:text-[#8ea5a3]'
                    }`}
                >
                  {t === 'ALL'
                    ? `All (${facilities.length})`
                    : t === 'LABORATORY'
                      ? `Labs (${labFacilitiesCount})`
                      : `Classes (${classFacilitiesCount})`}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[9px] font-semibold text-[#647376] dark:text-[#8ea5a3] uppercase mb-0.5">
              Department
            </label>
            <select
              value={department}
              disabled={singleDeptMode}
              onChange={(e) => setDepartment(e.target.value)}
              className="h-8 w-full rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none disabled:opacity-75"
            >
              <DepartmentOptions showAllOption={!singleDeptMode} allLabel="All Departments" suffix=" Department" includeValue={department} allowedDepts={allowedDepts} />
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-[#647376] dark:text-[#8ea5a3] uppercase mb-1">
              Vacancy Status
            </label>
            <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1">
              {(['ALL', 'AVAILABLE', 'OCCUPIED'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`flex-1 rounded-md py-1 text-[11px] font-semibold transition ${statusFilter === st
                      ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                      : 'text-[#647376] dark:text-[#8ea5a3]'
                    }`}
                >
                  {st === 'ALL' ? 'All' : st === 'AVAILABLE' ? 'Vacant Only' : 'Occupied'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[9px] font-semibold text-[#647376] dark:text-[#8ea5a3] uppercase mb-0.5">
              Search Venue / Equipment
            </label>
            <div className="relative">
              <Search size={13} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-[#758386]" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Room no, lab name, equipment..."
                className="h-8 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-8 pr-3 text-xs outline-none focus:border-[#08747c]"
              />
            </div>
          </div>
        </div>

        {/* Secondary Interactive Sortings & Campus Block / Seating Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#edf2f1] dark:border-[#124349]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Campus Block:</span>
            <select
              value={blockFilter}
              onChange={(e) => setBlockFilter(e.target.value)}
              className="h-8 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
            >
              <option value="ALL">All Campus Blocks</option>
              <option value="BLOCK_1">Block 1 (Ground & First Floor)</option>
              <option value="BLOCK_2">Block 2 (Core Engineering Complex)</option>
              <option value="BLOCK_3">Block 3 (Basic Sciences & Humanities)</option>
              <option value="BLOCK_4">Block 4 (Mechanical / Civil Workshops)</option>
              <option value="BLOCK_5">Block 5 (Computing & Information Block)</option>
              <option value="DATA_CENTER">Data &amp; Computing Halls</option>
            </select>

            <span className="text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3] ml-2">Capacity Scale:</span>
            <select
              value={capacityFilter}
              onChange={(e) => setCapacityFilter(e.target.value as any)}
              className="h-8 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
            >
              <option value="ALL">All Capacities</option>
              <option value="<50">&lt; 50 Seats (Small Group / Tutorial)</option>
              <option value="50-70">50 – 70 Seats (Standard Batch Class)</option>
              <option value=">70">&gt; 70 Seats (High-Density Multi-Batch / Center)</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Sort Venues:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="h-8 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
            >
              <option value="status">Status (Vacant Venues First)</option>
              <option value="room_asc">Room Identifier (A → Z)</option>
              <option value="capacity_desc">Capacity (Highest First)</option>
              <option value="capacity_asc">Capacity (Lowest First)</option>
              <option value="dept_asc">Department (A → Z)</option>
            </select>
            {canCreateFacility && (
              <button
                type="button"
                onClick={() => setShowAddClassroom(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#08747c] hover:bg-[#003135] px-3 text-xs font-semibold text-white shadow-xs transition cursor-pointer"
              >
                <Plus size={13} />
                Add Classroom / Hall
              </button>
            )}
          </div>
        </div>
      </Panel>

      {/* 2. Integrated Analytics & Spatial Query Status */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-[#062327] border border-[#dce4e3] dark:border-[#124349] text-xs shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[#003135] dark:text-[#55d6dc]">
            {selectedDay} · {spanLabel}
          </span>
          <span className="text-[#7a898c]">|</span>
          <span className="px-2 py-0.5 rounded-md bg-[#eaf5f0] text-[#1b6d53] dark:bg-[#072b22] dark:text-[#45c39c] font-bold">
            {counts.available} Vacant ({counts.total > 0 ? Math.round((counts.available / counts.total) * 100) : 0}%)
          </span>
          <span className="px-2 py-0.5 rounded-md bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400 font-semibold">
            {counts.occupied} Occupied
          </span>
          <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 font-semibold">
            {counts.events} Reserved
          </span>
        </div>
        <span className="font-mono text-[11px] font-bold text-[#08747c] dark:text-[#55d6dc]">
          {displayedFacilities.length} / {counts.total} Venues
        </span>
      </div>

      {/* 3. High-Density Spatial / Free Faculty Matrix */}
      {hubMode === 'faculty' ? (
        (() => {
          const ff = freeFacultyRes.data?.data
          const freeList = (ff?.availableFaculty || []).map((f: any) => ({ ...f, isFree: true }))
          const busyList = (ff?.busyFaculty || []).map((f: any) => ({ ...f, isFree: false }))
          const combined =
            facultyFilter === 'FREE'
              ? freeList
              : facultyFilter === 'BUSY'
                ? busyList
                : [...freeList, ...busyList]
          const q = searchQuery.trim().toLowerCase()
          const rows = q
            ? combined.filter(
              (f: any) =>
                String(f.full_name || '').toLowerCase().includes(q) ||
                String(f.staff_id || '').toLowerCase().includes(q) ||
                String(f.designation || '').toLowerCase().includes(q) ||
                String(f.department_id || '').toLowerCase().includes(q)
            )
            : combined

          return (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-[#062327] border border-[#dce4e3] dark:border-[#124349] text-xs">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-[#003135] dark:text-[#55d6dc]">
                    {selectedDay} · Period P{selectedPeriod}
                  </span>
                  <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-0.5">
                    {(['FREE', 'BUSY', 'ALL'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setFacultyFilter(mode)}
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition cursor-pointer ${facultyFilter === mode
                            ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                            : 'text-[#647376] dark:text-[#8ea5a3]'
                          }`}
                      >
                        {mode === 'FREE'
                          ? `Free Now (${ff?.availableFacultyCount ?? freeList.length})`
                          : mode === 'BUSY'
                            ? `In Session (${ff?.busyFacultyCount ?? busyList.length})`
                            : `All (${freeList.length + busyList.length})`}
                      </button>
                    ))}
                  </div>
                </div>
                <span className="font-mono text-[11px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                  {rows.length} Faculty Displayed
                </span>
              </div>

              {freeFacultyRes.loading ? (
                <Panel className="p-10 text-center">
                  <span className="mx-auto block h-8 w-8 animate-spin rounded-full border-2 border-[#b9cac7] border-t-[#08747c]" />
                  <p className="mt-3 text-xs text-[#647376]">Checking free faculty schedules…</p>
                </Panel>
              ) : (
                <>
                  {/* Mobile Cards (< md) */}
                  <div className="md:hidden space-y-2.5 stagger-grid">
                    {rows.length === 0 ? (
                      <Panel className="p-6 text-center text-xs text-[#7a898c]">
                        No faculty matched your filter for {selectedDay} Period P{selectedPeriod}.
                      </Panel>
                    ) : (
                      rows.map((f: any) => (
                        <Panel key={`m-fac-${f.staff_id}`} className="p-3.5 space-y-2 border border-[#dce4e3] dark:border-[#124349]">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                                {f.staff_id} · {f.department_id}
                              </span>
                              <h4 className="mt-0.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">{f.full_name}</h4>
                              <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3] block truncate">{f.designation}</span>
                            </div>
                            {f.isFree ? (
                              <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-[#062c1e] border border-emerald-200 dark:border-emerald-800/40 text-emerald-700 dark:text-emerald-400 font-bold text-[10px]">
                                <CheckCircle2 size={11} /> FREE
                              </span>
                            ) : (
                              <span className="shrink-0 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold text-[10px]">
                                IN SESSION
                              </span>
                            )}
                          </div>
                          {!f.isFree && (
                            <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                              {f.busy_details?.subject_name || f.conflict_details || 'Scheduled Class'}
                            </p>
                          )}
                          <div className="flex items-center justify-between pt-2 border-t border-[#edf2f1] dark:border-[#124349] text-[11px]">
                            <span className="font-mono font-semibold text-[#003135] dark:text-[#e0f2fe]">
                              {f.total_periods_per_week ?? '—'} hrs/wk
                            </span>
                            <button
                              type="button"
                              onClick={() => setInspectedFaculty({ id: f.staff_id, name: f.full_name })}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] cursor-pointer"
                            >
                              <CalendarDays size={12} />
                              View Timetable
                            </button>
                          </div>
                        </Panel>
                      ))
                    )}
                  </div>

                  {/* Desktop Table (md+) */}
                  <div className="hidden md:block overflow-auto lg:max-h-[calc(100vh-520px)] max-h-[65vh] min-h-[240px] rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
                  <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#031d21]">
                      <tr className="border-b border-[#dce4e3] dark:border-[#124349]">
                        <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Faculty & ID</th>
                        <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Department & Cadre</th>
                        <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Weekly Load</th>
                        <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Status at {selectedDay} P{selectedPeriod}</th>
                        <th className="p-3 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Timetable</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-8 text-center text-[#7a898c]">
                            No faculty matched your filter for {selectedDay} Period P{selectedPeriod}.
                          </td>
                        </tr>
                      ) : (
                        rows.map((f: any) => (
                          <tr key={f.staff_id} className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors">
                            <td className="p-3">
                              <span className="font-semibold text-slate-900 dark:text-slate-100 block">{f.full_name}</span>
                              <span className="font-mono text-[10px] text-[#08747c] dark:text-[#55d6dc] font-bold">{f.staff_id}</span>
                            </td>
                            <td className="p-3">
                              <span className="inline-block font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc] mr-1.5">
                                {f.department_id}
                              </span>
                              <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">{f.designation}</span>
                            </td>
                            <td className="p-3 font-mono font-semibold text-[#003135] dark:text-[#e0f2fe]">
                              {f.total_periods_per_week ?? '—'} hrs/wk
                            </td>
                            <td className="p-3">
                              {f.isFree ? (
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-[#062c1e] border border-emerald-200 dark:border-emerald-800/40 text-emerald-700 dark:text-emerald-400 font-bold text-[11px]">
                                  <CheckCircle2 size={12} /> FREE & AVAILABLE
                                </span>
                              ) : (
                                <div className="text-[11px]">
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold text-[10px] mr-1.5">
                                    IN SESSION
                                  </span>
                                  <span className="text-slate-800 dark:text-slate-200 font-medium">
                                    {f.busy_details?.subject_name || f.conflict_details || 'Scheduled Class'}
                                  </span>
                                </div>
                              )}
                            </td>
                            <td className="p-3 text-right">
                              <button
                                type="button"
                                onClick={() => setInspectedFaculty({ id: f.staff_id, name: f.full_name })}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#f0f4f3] dark:hover:bg-[#0a353b] transition cursor-pointer"
                              >
                                <CalendarDays size={12} />
                                View Timetable
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </div>
          )
        })()
      ) : resource.loading ? (
        <Panel className="p-12 text-center">
          <span className="mx-auto block h-8 w-8 animate-spin rounded-full border-2 border-[#b9cac7] border-t-[#08747c]" />
          <p className="mt-3 text-xs text-[#647376]">Evaluating institutional venue availability…</p>
        </Panel>
      ) : displayedFacilities.length === 0 ? (
        <Panel className="p-12 text-center">
          <Inbox size={32} className="mx-auto text-[#8a9799]" />
          <h3 className="mt-3 text-sm font-semibold text-[#172326] dark:text-[#e2f0ef]">No venues matched</h3>
          <p className="mt-1 text-xs text-[#647376] dark:text-[#8ea5a3]">
            Try adjusting your search criteria, day, period, block, capacity, or department filter.
          </p>
        </Panel>
      ) : (
        <>
          {/* Mobile Facility Cards (< md) */}
          <div className="md:hidden space-y-2.5 stagger-grid">
            {displayedFacilities.map((fac) => {
              const isVacant = fac.status === 'AVAILABLE'
              const isOccupied = fac.status === 'OCCUPIED'
              const isEvent = fac.status === 'EVENT' || fac.status === 'RESERVED'

              return (
                <Panel key={`m-fac-${fac.facility_id}`} className="p-3.5 space-y-2.5 border border-[#dce4e3] dark:border-[#124349]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-xs font-bold text-[#003135] dark:text-[#55d6dc]">{fac.room_number}</span>
                        <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
                          {fac.facility_type === 'LABORATORY' ? 'LAB' : fac.facility_type}
                        </span>
                        <span className="font-mono text-[10px] font-semibold text-[#647376] dark:text-[#8ea5a3]">
                          {fac.department_id} · {fac.capacity} seats
                        </span>
                      </div>
                      <h4 className="mt-0.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">{fac.name}</h4>
                    </div>
                    {isVacant ? (
                      <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-[#062c1e] border border-emerald-200 dark:border-emerald-800/40 text-emerald-700 dark:text-emerald-400 font-bold text-[10px]">
                        VACANT
                      </span>
                    ) : isOccupied ? (
                      <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 dark:bg-[#331114] border border-red-200 dark:border-red-900/40 text-red-700 dark:text-red-400 font-bold text-[10px]">
                        OCCUPIED
                      </span>
                    ) : (
                      <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-[#38260a] border border-amber-200 dark:border-amber-900/40 text-amber-700 dark:text-amber-400 font-bold text-[10px]">
                        RESERVED
                      </span>
                    )}
                  </div>

                  {isOccupied && fac.session && (
                    <div className="rounded-lg bg-red-50/70 dark:bg-[#331114]/60 px-2.5 py-1.5 text-[11px] text-red-800 dark:text-red-300">
                      <strong>{fac.session.subject_code}</strong> · {fac.session.cohort_label} · {fac.session.faculty_name}
                    </div>
                  )}
                  {isEvent && fac.event && (
                    <div className="rounded-lg bg-amber-50/80 dark:bg-[#38260a]/70 px-2.5 py-1.5 text-[11px] text-amber-900 dark:text-amber-200">
                      <strong>{fac.event.title}</strong> · {fac.event.coordinator_name}
                    </div>
                  )}
                  {fac.equipment_details && (
                    <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3] line-clamp-1">{fac.equipment_details}</p>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-[#edf2f1] dark:border-[#124349]">
                    <button
                      type="button"
                      onClick={() => setInspectedFacility({ id: fac.facility_id, name: fac.name })}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] px-2.5 py-1 text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc] cursor-pointer"
                    >
                      <Eye size={11} /> Matrix
                    </button>
                    {isVacant && onOpenBooking && (
                      <button
                        type="button"
                        onClick={() => onOpenBooking(fac.facility_id, selectedDay, selectedPeriod, selectedDuration)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#024950] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        <Plus size={11} /> Book
                      </button>
                    )}
                    {isEvent && fac.event && ((canManageEvents && canGovernDept(fac.department_id)) || String(fac.event.booked_by_user_id || '') === user.userId) && (
                      <button
                        type="button"
                        disabled={cancellingEventId === fac.event.booking_id}
                        onClick={() => handleCancelEvent(fac.event!.booking_id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/40 px-2.5 py-1 text-[11px] font-semibold text-red-700 dark:text-red-300 cursor-pointer"
                      >
                        <XCircle size={11} /> Cancel
                      </button>
                    )}
                    {canCreateFacility && canGovernDept(fac.department_id) && (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditingFacility({
                            facility_id: fac.facility_id,
                            department_id: fac.department_id,
                            room_number: fac.room_number,
                            name: fac.name,
                            facility_type: fac.facility_type,
                            capacity: fac.capacity,
                            equipment_details: fac.equipment_details,
                          })}
                          aria-label="Edit facility"
                          className="inline-flex items-center justify-center rounded-lg border border-[#d6dfde] dark:border-[#124349] p-1.5 text-[#003135] dark:text-[#55d6dc]"
                        >
                          <Pencil size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeletingFacilityError(null)
                            setDeletingFacility({ id: fac.facility_id, label: `${fac.room_number} · ${fac.name}` })
                          }}
                          aria-label="Delete facility"
                          className="inline-flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/40 p-1.5 text-red-600"
                        >
                          <Trash2 size={11} />
                        </button>
                      </>
                    )}
                  </div>
                </Panel>
              )
            })}
          </div>

          {/* Desktop Facility Table (md+) */}
          <div className="hidden md:block overflow-auto lg:max-h-[calc(100vh-520px)] max-h-[65vh] min-h-[240px] rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#031d21]">
              <tr className="border-b border-[#dce4e3] dark:border-[#124349]">
                <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Venue & Identifier</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Department & Block</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Capacity & Specs</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">In-Charge / Custodian</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Status for {spanLabel}</th>
                <th className="p-3 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Actions</th>
              </tr>
            </thead>
            <tbody>
              {displayedFacilities.map((fac) => {
                const isVacant = fac.status === 'AVAILABLE'
                const isOccupied = fac.status === 'OCCUPIED'
                const isEvent = fac.status === 'EVENT' || fac.status === 'RESERVED'

                return (
                  <tr
                    key={fac.facility_id}
                    className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors"
                  >
                    <td className="p-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#003135] dark:text-[#55d6dc]">
                          {fac.room_number}
                        </span>
                        <span className={`font-mono text-[9px] font-bold px-1.5 py-0.5 rounded ${fac.facility_type === 'LABORATORY'
                            ? 'bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}>
                          {fac.facility_type === 'LABORATORY' ? 'LAB' : 'CLASS'}
                        </span>
                      </div>
                      <span className="mt-0.5 block font-semibold text-slate-900 dark:text-slate-100 text-xs">
                        {fac.name}
                      </span>
                    </td>

                    <td className="p-3">
                      <span className="inline-block font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#f0f4f3] dark:bg-[#072a2f] text-[#003135] dark:text-[#55d6dc]">
                        {fac.department_id}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                        Block {fac.room_number.split('-')[0] || '1'}
                      </span>
                    </td>

                    <td className="p-3 max-w-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {fac.capacity} seats / stations
                      </span>
                      {fac.equipment_details && (
                        <p className="mt-0.5 text-[11px] text-[#7a898c] dark:text-[#7ba09d] truncate" title={fac.equipment_details}>
                          {fac.equipment_details}
                        </p>
                      )}
                    </td>

                    <td className="p-3">
                      {fac.incharge ? (
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 block">
                            {fac.incharge.name}
                          </span>
                          <span className="text-[10px] text-[#7a898c] dark:text-[#7ba09d] block truncate">
                            {fac.incharge.designation}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[#a0afac] text-xs">—</span>
                      )}
                    </td>

                    <td className="p-3">
                      {isVacant ? (
                        <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-emerald-50 dark:bg-[#062c1e] border border-emerald-200 dark:border-emerald-800/40 text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 size={13} />
                          <span className="font-bold text-[11px]">VACANT & READY</span>
                        </div>
                      ) : isOccupied && fac.session ? (
                        <div className="rounded bg-red-50 dark:bg-[#331114] p-1.5 border border-red-200 dark:border-red-900/40">
                          <div className="flex items-center gap-1 text-red-700 dark:text-red-400 font-bold text-[10px]">
                            <Flame size={12} />
                            <span>IN SESSION</span>
                            <span className="font-mono">({fac.session.subject_code})</span>
                          </div>
                          <span className="block truncate text-[11px] font-medium text-slate-800 dark:text-slate-200 mt-0.5" title={fac.session.subject_name}>
                            {fac.session.subject_name}
                          </span>
                          <span className="block text-[10px] text-red-600 dark:text-red-300 font-semibold mt-0.5">
                            {fac.session.cohort_label} · {fac.session.faculty_name}
                          </span>
                          {fac.session.continuous_label && (
                            <span className="block font-mono text-[9px] text-[#7a898c] dark:text-[#7ba09d]">
                              {fac.session.continuous_label}
                            </span>
                          )}
                        </div>
                      ) : isEvent && fac.event ? (
                        <div className="rounded bg-amber-50 dark:bg-[#38260a] p-1.5 border border-amber-200 dark:border-amber-900/40">
                          <div className="flex items-center gap-1 text-amber-700 dark:text-amber-400 font-bold text-[10px]">
                            <Star size={12} />
                            <span>RESERVED</span>
                          </div>
                          <span className="block truncate text-[11px] font-medium text-amber-900 dark:text-amber-200 mt-0.5">
                            {fac.event.title}
                          </span>
                          <span className="block text-[10px] text-amber-700 dark:text-amber-300">
                            {fac.event.club_name || fac.event.coordinator_name}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[#a0afac] text-xs">Occupied</span>
                      )}
                    </td>

                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setInspectedFacility({ id: fac.facility_id, name: fac.name })}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#f0f4f3] dark:hover:bg-[#0a353b] transition"
                        >
                          <Eye size={12} />
                          Weekly Matrix
                        </button>
                        {isVacant && onOpenBooking && (
                          <button
                            onClick={() => onOpenBooking(fac.facility_id, selectedDay, selectedPeriod, selectedDuration)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#024950] px-2.5 py-1 text-xs font-semibold text-white shadow-xs hover:bg-[#003135] transition"
                          >
                            <Plus size={12} />
                            Book
                          </button>
                        )}
                        {isEvent && fac.event && ((canManageEvents && canGovernDept(fac.department_id)) || String(fac.event.booked_by_user_id || '') === user.userId) && (
                          <button
                            disabled={cancellingEventId === fac.event.booking_id}
                            onClick={() => handleCancelEvent(fac.event!.booking_id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50 dark:bg-[#331114] px-2.5 py-1 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-[#41171b] btn-interactive disabled:opacity-60"
                          >
                            <XCircle size={12} />
                            {cancellingEventId === fac.event.booking_id ? 'Cancelling…' : 'Cancel'}
                          </button>
                        )}
                        {canCreateFacility && canGovernDept(fac.department_id) && (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditingFacility({
                                facility_id: fac.facility_id,
                                department_id: fac.department_id,
                                room_number: fac.room_number,
                                name: fac.name,
                                facility_type: fac.facility_type,
                                capacity: fac.capacity,
                                equipment_details: fac.equipment_details,
                              })}
                              title="Edit facility details"
                              className="inline-flex items-center justify-center rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] p-1.5 text-[#003135] dark:text-[#55d6dc] hover:bg-[#f0f4f3] dark:hover:bg-[#0a353b] btn-interactive"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDeletingFacilityError(null)
                                setDeletingFacility({ id: fac.facility_id, label: `${fac.room_number} · ${fac.name}` })
                              }}
                              title="Delete facility"
                              className="inline-flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50/70 dark:bg-[#331114]/70 p-1.5 text-red-600 dark:text-red-300 hover:bg-red-100 dark:hover:bg-[#41171b] btn-interactive"
                            >
                              <Trash2 size={12} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        </>
      )}

      {/* Facility Weekly Schedule Modal */}
      {inspectedFacility && (
        <FacilityScheduleModal
          facilityId={inspectedFacility.id}
          facilityName={inspectedFacility.name}
          onClose={() => setInspectedFacility(null)}
          onBookSlot={
            onOpenBooking
              ? (fid, day, p, lid) => {
                setInspectedFacility(null)
                onOpenBooking(fid, day, p, 1, lid)
              }
              : undefined
          }
        />
      )}

      {inspectedFaculty && (
        <FacultyScheduleModal
          staffId={inspectedFaculty.id}
          facultyName={inspectedFaculty.name}
          onClose={() => setInspectedFaculty(null)}
        />
      )}

      {(showAddClassroom || editingFacility) && (
        <AddClassroomModal
          defaultDept={defaultDept}
          restrictDept={user.role === 'DEPT_ADMIN'}
          allowedDepts={allowedDepts}
          initialFacility={editingFacility}
          onClose={() => {
            setShowAddClassroom(false)
            setEditingFacility(null)
          }}
          onSuccess={() => {
            resource.retry()
            window.dispatchEvent(new Event('gmritdu:data-change'))
          }}
        />
      )}

      {deletingFacility && (
        <ConfirmActionModal
          title="Remove Campus Facility?"
          subject={deletingFacility.label}
          description="Facilities with active scheduled timetable slots cannot be removed until reassigned."
          confirmLabel="Delete Facility"
          loading={deletingFacilityLoading}
          error={deletingFacilityError}
          onClose={() => setDeletingFacility(null)}
          onConfirm={handleConfirmDeleteFacility}
        />
      )}
    </div>
  )
}

export function AddClassroomModal({
  defaultDept,
  restrictDept,
  allowedDepts = null,
  initialFacility,
  onClose,
  onSuccess,
}: {
  defaultDept: string
  restrictDept: boolean
  allowedDepts?: Set<string> | null
  initialFacility?: {
    facility_id: string
    department_id: string
    room_number: string
    name: string
    facility_type: string
    capacity: number
    equipment_details: string | null
  } | null
  onClose: () => void
  onSuccess: () => void
}) {
  const isEdit = Boolean(initialFacility)
  const [departmentId, setDepartmentId] = useState(initialFacility?.department_id || defaultDept || 'CSE')
  const [roomNumber, setRoomNumber] = useState(initialFacility?.room_number || '')
  const [capacity, setCapacity] = useState(String(initialFacility?.capacity || 70))
  const [facilitiesDesc, setFacilitiesDesc] = useState(
    initialFacility?.equipment_details ?? 'Smart Board, High-Lumen Projector, Audio System'
  )
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!roomNumber.trim()) {
      setError('Room number / identifier is required.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const targetUrl = isEdit
        ? `/api/v1/availability/facilities/${encodeURIComponent(initialFacility!.facility_id)}`
        : '/api/v1/availability/facilities'
      const raw = await backendFetch(targetUrl, {
        method: isEdit ? 'PUT' : 'POST',
        body: JSON.stringify({
          room_type: initialFacility?.facility_type || 'CLASSROOM',
          department_id: departmentId,
          room_number: roomNumber.trim(),
          name: initialFacility?.name || roomNumber.trim(),
          capacity: Number(capacity) || 70,
          facilities_description: facilitiesDesc.trim(),
          equipment_details: facilitiesDesc.trim(),
        }),
      })
      const res = (await raw.json()) as any
      if (!raw.ok || !res.success) throw new Error(res.message || `Failed to ${isEdit ? 'update' : 'create'} classroom.`)
      window.dispatchEvent(
        new CustomEvent('gmritdu:toast', {
          detail: { message: res.message || `Classroom ${roomNumber.trim()} saved.`, type: 'success' },
        })
      )
      window.dispatchEvent(new Event('gmritdu:data-change'))
      onSuccess()
      onClose()
    } catch (err: any) {
      setError(err.message || `Failed to ${isEdit ? 'update' : 'create'} classroom.`)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
      <div className={FORM_MODAL_SCRIM_CLASS} onClick={onClose} />
      <div className={`${FORM_MODAL_PANEL_CLASS} max-w-md`}>
        <header className={FORM_MODAL_HEADER_CLASS}>
          <div>
            <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#38e0d2] uppercase">
              Infrastructure Registry
            </span>
            <h2 className="text-sm font-bold text-[#003135] dark:text-[#f4f9fb]">
              {isEdit ? `Edit Facility · ${initialFacility!.room_number}` : 'Add Classroom / Lecture Hall'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close classroom modal"
            className={FORM_MODAL_CLOSE_CLASS}
          >
            <X size={16} />
          </button>
        </header>
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 p-3 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={FORM_LABEL_CLASS}>
                Department *
              </label>
              <select
                value={departmentId}
                disabled={restrictDept}
                onChange={(e) => setDepartmentId(e.target.value)}
                className={`${FORM_INPUT_CLASS} font-semibold`}
              >
                <DepartmentOptions includeValue={departmentId} allowedDepts={allowedDepts} />
              </select>
            </div>
            <div>
              <label className={FORM_LABEL_CLASS}>
                Seating Capacity *
              </label>
              <input
                type="number"
                min={1}
                required
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className={FORM_INPUT_CLASS}
              />
            </div>
          </div>
          <div>
            <label className={FORM_LABEL_CLASS}>
              Room Number / Name *
            </label>
            <input
              required
              value={roomNumber}
              onChange={(e) => setRoomNumber(e.target.value)}
              placeholder="e.g. 5-S-01 or Block 5 Hall A"
              className={FORM_INPUT_CLASS}
            />
          </div>
          <div>
            <label className={FORM_LABEL_CLASS}>
              Facilities & Equipment
            </label>
            <textarea
              rows={2}
              value={facilitiesDesc}
              onChange={(e) => setFacilitiesDesc(e.target.value)}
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
              disabled={submitting}
              className={FORM_SUBMIT_BTN_CLASS}
            >
              {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Classroom'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function LabIncidentReportModal({
  labs,
  user,
  onClose,
  onSuccess,
}: {
  labs: AcademicRecord[]
  user: BackendUser
  onClose: () => void
  onSuccess: () => void
}) {
  const [labId, setLabId] = useState<string>(String(labs[0]?.meta?.lab_id || labs[0]?.id || ''))
  const [severity, setSeverity] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>('MEDIUM')
  const [equipmentAffected, setEquipmentAffected] = useState('')
  const [description, setDescription] = useState('')
  const [photoUrl, setPhotoUrl] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!description.trim()) {
      setError('Incident description is required.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const raw = await backendFetch('/api/v1/laboratories/incidents', {
        method: 'POST',
        body: JSON.stringify({
          lab_id: labId,
          severity,
          equipment_affected: equipmentAffected,
          description,
          photo_url: photoUrl,
        }),
      })
      const res = (await raw.json()) as any
      if (!raw.ok) throw new Error(res.message || 'Failed to submit incident')
      window.dispatchEvent(
        new CustomEvent('gmritdu:toast', {
          detail: {
            message: 'Lab incident registered in institutional log.',
            type: 'success',
          },
        })
      )
      window.dispatchEvent(new Event('gmritdu:data-change'))
      onSuccess()
      onClose()
    } catch (err: any) {
      setError(err.message || 'Submission error')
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
            <AlertTriangle className="text-amber-500 shrink-0" size={20} />
            <h2 className="text-sm sm:text-base font-bold text-[#003135] dark:text-[#f4f9fb]">
              Report Laboratory Incident / Equipment Fault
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
              Laboratory Facility
            </label>
            <select
              value={labId}
              onChange={(e) => setLabId(e.target.value)}
              className={`${FORM_INPUT_CLASS} font-semibold`}
            >
              {labs.map((l) => {
                const targetId = String(l.meta?.lab_id || l.id)
                return (
                  <option key={l.id} value={targetId}>
                    {l.title} ({String(l.meta?.department_id || 'CSE')} - Room {String(l.meta?.room_number || targetId)})
                  </option>
                )
              })}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={FORM_LABEL_CLASS}>
                Severity Level
              </label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as any)}
                className={`${FORM_INPUT_CLASS} font-semibold`}
              >
                <option value="LOW">Low (Cosmetic / Non-critical)</option>
                <option value="MEDIUM">Medium (Single Workstation / Peripheral)</option>
                <option value="HIGH">High (Multi-seat / Equipment Breakdown)</option>
                <option value="CRITICAL">Critical (Power / Whole Lab Outage)</option>
              </select>
            </div>
            <div>
              <label className={FORM_LABEL_CLASS}>
                Equipment Affected
              </label>
              <input
                type="text"
                value={equipmentAffected}
                onChange={(e) => setEquipmentAffected(e.target.value)}
                placeholder="e.g. Workstation #14, Switch Port 12"
                className={FORM_INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <label className={FORM_LABEL_CLASS}>
              Incident Description *
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Provide technical diagnosis, error codes, and symptoms..."
              rows={3}
              required
              className={FORM_TEXTAREA_CLASS}
            />
          </div>

          <div>
            <label className={FORM_LABEL_CLASS}>
              Photo / Asset Tag URL (Optional)
            </label>
            <input
              type="text"
              value={photoUrl}
              onChange={(e) => setPhotoUrl(e.target.value)}
              placeholder="https://... or equipment serial identifier"
              className={FORM_INPUT_CLASS}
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
              disabled={submitting}
              className={FORM_SUBMIT_BTN_CLASS}
            >
              {submitting ? 'Registering...' : 'Log Incident Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function LabIncidentResolutionModal({
  incident,
  onClose,
  onSuccess,
}: {
  incident: any
  onClose: () => void
  onSuccess: () => void
}) {
  const [status, setStatus] = useState<string>(incident.status || 'RESOLVED')
  const [resolutionNotes, setResolutionNotes] = useState<string>(incident.resolution_notes || '')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const raw = await backendFetch(`/api/v1/laboratories/incidents/${encodeURIComponent(incident.incident_id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, resolution_notes: resolutionNotes }),
      })
      const res = (await raw.json()) as any
      if (!raw.ok) throw new Error(res.message || 'Failed to update status')
      window.dispatchEvent(
        new CustomEvent('gmritdu:toast', {
          detail: {
            message: `Incident ${incident.incident_id} updated to ${status}.`,
            type: 'success',
          },
        })
      )
      window.dispatchEvent(new Event('gmritdu:data-change'))
      onSuccess()
      onClose()
    } catch (err: any) {
      setError(err.message || 'Update error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
      <div className={FORM_MODAL_SCRIM_CLASS} onClick={onClose} />
      <div className={`${FORM_MODAL_PANEL_CLASS} max-w-md`}>
        <header className={FORM_MODAL_HEADER_CLASS}>
          <div>
            <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#38e0d2]">
              {incident.incident_id} · {incident.lab_name || incident.lab_id}
            </span>
            <h2 className="text-sm font-bold text-[#003135] dark:text-[#f4f9fb]">
              Update Incident Status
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
              Workflow Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className={`${FORM_INPUT_CLASS} font-semibold`}
            >
              <option value="UNDER_INVESTIGATION">Under Investigation</option>
              <option value="RESOLVED">Resolved (Restored to Service)</option>
              <option value="CLOSED">Closed (Archived)</option>
            </select>
          </div>

          <div>
            <label className={FORM_LABEL_CLASS}>
              Resolution Notes & Technician Actions
            </label>
            <textarea
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
              placeholder="Detail hardware replacement, technician intervention, or vendor ticket..."
              rows={3}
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
              disabled={submitting}
              className={FORM_SUBMIT_BTN_CLASS}
            >
              {submitting ? 'Saving...' : 'Update Status'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function LaboratoriesRegisterView({
  user,
  records,
  clockState,
  onNavigate,
  onOpenBooking,
}: {
  user: BackendUser
  records: AcademicRecord[]
  clockState?: ScheduleState
  onNavigate: (screen: AcademicScreen) => void
  onOpenBooking?: (labId: string, day?: string, period?: number, duration?: number, bookingDate?: string) => void
}) {
  const { isGlobal, deanSchool, allowedDepts, defaultDept, canGovernDept } = useRoleScopeDepts(user)
  const singleDeptMode = !isGlobal && user.role !== 'DEAN'
  const isStudent = user.role === 'STUDENT'
  const isTechnician = user.role === 'NON_TEACHING_STAFF'
  const defaultDay = clockState?.day && clockState.day !== 'SUNDAY' ? clockState.day : 'MONDAY'

  const [activeTab, setActiveTab] = useState<'labs' | 'calendar' | 'incidents'>('labs')
  const [deptFilter, setDeptFilter] = useState(() => (singleDeptMode ? defaultDept : 'ALL'))
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'COMPUTING' | 'CORE_ENG' | 'AI_DATA'>('ALL')
  const [capacityFilter, setCapacityFilter] = useState<'ALL' | '<50' | '50-70' | '>70'>('ALL')
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL')
  const [availabilityFilter, setAvailabilityFilter] = useState<'ALL' | 'AVAILABLE' | 'OCCUPIED' | 'PENDING_APPROVAL' | 'UNDER_MAINTENANCE' | 'UNAVAILABLE'>('ALL')
  const [sortBy, setSortBy] = useState<'avail_first' | 'name_asc' | 'capacity_desc' | 'capacity_asc' | 'dept_asc'>('avail_first')
  const [scopeFilter, setScopeFilter] = useState<'ALL' | 'MY_LABS'>('ALL')
  const [selectedDate, setSelectedDate] = useState<string>(() => new Date().toLocaleDateString('en-CA'))
  const [checkDay, setCheckDay] = useState<string>(defaultDay)
  const [checkPeriod, setCheckPeriod] = useState<number>(clockState?.period || 1)
  const [searchTerm, setSearchTerm] = useState('')
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const [inspectedLab, setInspectedLab] = useState<{ id: string; name: string } | null>(null)
  const [profileLab, setProfileLab] = useState<AcademicRecord | null>(null)
  const [recentLabIds, setRecentLabIds] = useState<string[]>(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem('gmritdu-recent-labs') : null
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })

  const trackRecentLab = (labId: string) => {
    setRecentLabIds((prev) => {
      const next = [labId, ...prev.filter((id) => id !== labId)].slice(0, 4)
      try {
        window.localStorage.setItem('gmritdu-recent-labs', JSON.stringify(next))
      } catch {}
      return next
    })
  }

  useEffect(() => {
    if (singleDeptMode && defaultDept && deptFilter !== defaultDept) {
      setDeptFilter(defaultDept)
    }
  }, [singleDeptMode, defaultDept, deptFilter])

  const handleDateChange = (nextDate: string) => {
    setSelectedDate(nextDate)
    if (nextDate) {
      const dt = new Date(`${nextDate}T12:00:00`)
      if (!Number.isNaN(dt.getTime())) {
        const days = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY']
        const d = days[dt.getDay()]
        setCheckDay(!d || d === 'SUNDAY' ? 'MONDAY' : d)
      }
    }
  }

  const effectiveLabDept = singleDeptMode ? defaultDept : deptFilter
  const labDeanSchoolQuery =
    user.role === 'DEAN' && effectiveLabDept === 'ALL' && (user.schoolId || deanSchool?.school_id)
      ? `&school=${encodeURIComponent(user.schoolId || deanSchool?.school_id || '')}`
      : ''
  const labSlotAvailabilityRes = useLiveResource<{
    success: boolean
    data: {
      counts?: { available?: number; occupied?: number; pendingApproval?: number; underMaintenance?: number; unavailable?: number }
      facilities: Array<any>
    }
  }>(
    `/api/v1/availability?type=LABORATORY&day=${encodeURIComponent(checkDay)}&date=${encodeURIComponent(selectedDate)}&period=${checkPeriod}&department=${encodeURIComponent(effectiveLabDept)}${labDeanSchoolQuery}`
  )

  const labSlotMap = useMemo(() => {
    const m = new Map<string, any>()
    for (const f of labSlotAvailabilityRes.data?.data?.facilities || []) {
      ;[f.lab_id, f.room_id, f.facility_id, f.room_number, f.name].forEach((k) => {
        if (k) {
          m.set(String(k), f)
          m.set(String(k).toUpperCase(), f)
        }
      })
    }
    return m
  }, [labSlotAvailabilityRes.data])

  const getLiveLabStatus = useCallback((r: AcademicRecord) => {
    const meta = r.meta || {}
    const labId = String(meta.lab_id || r.id)
    const roomId = String(meta.room_id || '')
    const roomNumber = String(meta.room_number || '')
    return (
      labSlotMap.get(labId) ||
      labSlotMap.get(labId.toUpperCase()) ||
      labSlotMap.get(roomId) ||
      labSlotMap.get(roomId.toUpperCase()) ||
      labSlotMap.get(roomNumber) ||
      labSlotMap.get(roomNumber.toUpperCase()) ||
      labSlotMap.get(r.title) ||
      labSlotMap.get(r.title.toUpperCase()) ||
      null
    )
  }, [labSlotMap])

  const getResolvedStatus = useCallback((r: AcademicRecord): 'AVAILABLE' | 'OCCUPIED' | 'PENDING_APPROVAL' | 'UNDER_MAINTENANCE' | 'UNAVAILABLE' => {
    const meta = r.meta || {}
    if (meta.has_active_maintenance) return 'UNDER_MAINTENANCE'
    const live = getLiveLabStatus(r)
    const st = String(live?.status || 'AVAILABLE').toUpperCase()
    if (st === 'UNDER_MAINTENANCE' || st === 'OCCUPIED' || st === 'PENDING_APPROVAL' || st === 'UNAVAILABLE') return st as any
    if (st === 'EVENT') return 'UNAVAILABLE'
    if (st === 'RESERVED') return 'PENDING_APPROVAL'
    return 'AVAILABLE'
  }, [getLiveLabStatus])

  const allSubjectOptions = useMemo(() => {
    const set = new Set<string>()
    records.forEach((r) => {
      const subs = (r.meta as any)?.supported_subjects
      if (Array.isArray(subs)) subs.forEach((s: string) => set.add(s))
    })
    return Array.from(set).sort()
  }, [records])

  const countsSummary = useMemo(() => {
    let available = 0
    let occupied = 0
    let unavailable = 0
    records.forEach((r) => {
      const st = getResolvedStatus(r)
      if (st === 'AVAILABLE' || st === 'PENDING_APPROVAL') available++
      else if (st === 'OCCUPIED') occupied++
      else unavailable++
    })
    return { total: records.length, available, occupied, unavailable }
  }, [records, getResolvedStatus])

  // Incident state (only fetched & shown for non-student roles)
  const [incidents, setIncidents] = useState<any[]>([])
  const [loadingIncidents, setLoadingIncidents] = useState(false)
  const [incidentSearch, setIncidentSearch] = useState('')
  const [incidentSeverityFilter, setIncidentSeverityFilter] = useState('ALL')
  const [incidentStatusFilter, setIncidentStatusFilter] = useState('ALL')
  const [showIncidentModal, setShowIncidentModal] = useState(false)
  const [showAddLabModal, setShowAddLabModal] = useState(false)
  const [editingLab, setEditingLab] = useState<{
    lab_id: string
    name: string
    department_id: string
    room_number: string
    capacity: number
    equipment_details: string
  } | null>(null)
  const [deletingLab, setDeletingLab] = useState<{ id: string; name: string } | null>(null)
  const [deletingLabLoading, setDeletingLabLoading] = useState(false)
  const [deletingLabError, setDeletingLabError] = useState<string | null>(null)
  const [resolvingIncident, setResolvingIncident] = useState<any | null>(null)
  const [deletingIncident, setDeletingIncident] = useState<{ id: string; label: string } | null>(null)
  const [deletingIncidentLoading, setDeletingIncidentLoading] = useState(false)
  const [deletingIncidentError, setDeletingIncidentError] = useState<string | null>(null)

  const canCreateLab = ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR'].includes(user.role)
  const canReportIncident = ['NON_TEACHING_STAFF', 'TEACHING_STAFF', 'COORDINATOR', 'DEAN', 'DEPT_ADMIN', 'SUPER_ADMIN'].includes(user.role)
  const canManageIncidents = ['NON_TEACHING_STAFF', 'DEAN', 'DEPT_ADMIN', 'SUPER_ADMIN'].includes(user.role)

  const handleConfirmDeleteIncident = async () => {
    if (!deletingIncident) return
    setDeletingIncidentLoading(true)
    setDeletingIncidentError(null)
    try {
      const raw = await backendFetch(`/api/v1/laboratories/incidents/${encodeURIComponent(deletingIncident.id)}`, {
        method: 'DELETE',
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.success === false) throw new Error(res?.message || 'Failed to delete incident')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: res?.message || `Incident ${deletingIncident.id} removed.`, type: 'success' },
      }))
      setDeletingIncident(null)
      await fetchIncidents()
    } catch (err: any) {
      setDeletingIncidentError(err?.message || 'Failed to delete incident.')
    } finally {
      setDeletingIncidentLoading(false)
    }
  }

  const handleConfirmDeleteLab = async () => {
    if (!deletingLab) return
    setDeletingLabLoading(true)
    setDeletingLabError(null)
    try {
      const raw = await backendFetch(`/api/v1/laboratories/${encodeURIComponent(deletingLab.id)}`, {
        method: 'DELETE',
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.success === false) throw new Error(res?.message || 'Failed to delete laboratory')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: res?.message || `Laboratory "${deletingLab.name}" removed.`, type: 'success' },
      }))
      setDeletingLab(null)
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setDeletingLabError(err?.message || 'Failed to delete laboratory.')
    } finally {
      setDeletingLabLoading(false)
    }
  }

  const fetchIncidents = async () => {
    if (isStudent) return
    try {
      setLoadingIncidents(true)
      const raw = await backendFetch('/api/v1/laboratories/incidents')
      if (raw.ok) {
        const res = (await raw.json()) as any
        if (res.success && Array.isArray(res.data)) {
          setIncidents(res.data)
        }
      }
    } catch (e) {
      console.error('Failed to load incidents', e)
    } finally {
      setLoadingIncidents(false)
    }
  }

  useEffect(() => {
    if (!isStudent) fetchIncidents()
  }, [isStudent])

  const filtered = useMemo(() => {
    let list = records.filter((r) => {
      const meta = r.meta || {}
      const dept = String(meta.department_id || '').toUpperCase()
      if (deptFilter !== 'ALL' && dept !== deptFilter) return false

      const resolvedStatus = getResolvedStatus(r)
      if (availabilityFilter !== 'ALL') {
        if (availabilityFilter === 'AVAILABLE' && resolvedStatus !== 'AVAILABLE') return false
        if (availabilityFilter === 'OCCUPIED' && resolvedStatus !== 'OCCUPIED') return false
        if (availabilityFilter === 'PENDING_APPROVAL' && resolvedStatus !== 'PENDING_APPROVAL') return false
        if (availabilityFilter === 'UNDER_MAINTENANCE' && resolvedStatus !== 'UNDER_MAINTENANCE') return false
        if (availabilityFilter === 'UNAVAILABLE' && resolvedStatus !== 'UNAVAILABLE' && resolvedStatus !== 'UNDER_MAINTENANCE') return false
      }

      const titleLower = r.title.toLowerCase()
      const equipLower = String(meta.equipment_details || '').toLowerCase()
      if (categoryFilter === 'COMPUTING') {
        const isComputing =
          dept.includes('CS') || dept.includes('IT') || dept.includes('CYBER') ||
          titleLower.includes('computing') || titleLower.includes('programming') ||
          titleLower.includes('software') || equipLower.includes('workstation')
        if (!isComputing) return false
      } else if (categoryFilter === 'CORE_ENG') {
        const isCore =
          !dept.includes('CS') && !dept.includes('AI') && !dept.includes('IT') &&
          (titleLower.includes('lab') || titleLower.includes('workshop') || titleLower.includes('circuit') ||
            titleLower.includes('power') || titleLower.includes('machine') || titleLower.includes('thermal'))
        if (!isCore) return false
      } else if (categoryFilter === 'AI_DATA') {
        const isAI =
          dept.includes('AI') || titleLower.includes('ai') || titleLower.includes('data') ||
          titleLower.includes('ml') || equipLower.includes('gpu')
        if (!isAI) return false
      }

      if (subjectFilter !== 'ALL') {
        const subs = (meta as any)?.supported_subjects
        if (!Array.isArray(subs) || !subs.includes(subjectFilter)) return false
      }

      const cap = Number(meta.capacity || 70)
      if (capacityFilter === '<50' && cap >= 50) return false
      if (capacityFilter === '50-70' && (cap < 50 || cap > 70)) return false
      if (capacityFilter === '>70' && cap <= 70) return false

      if (scopeFilter === 'MY_LABS' && isTechnician) {
        const inchargeStaffId = String(meta.staff_incharge_id || meta.assistant_incharge_id || '')
        const inchargeName = String(meta.incharge_name || meta.co_incharge_name || '').toLowerCase()
        const userStaffId = String(user.pnr || user.userId || '')
        const userFullName = String(user.fullName || '').toLowerCase()
        if (inchargeStaffId !== userStaffId && !inchargeName.includes(userFullName)) {
          return false
        }
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const subs = Array.isArray((meta as any)?.supported_subjects) ? (meta as any).supported_subjects.join(' ').toLowerCase() : ''
        const hit =
          r.title.toLowerCase().includes(q) ||
          String(meta.lab_id || '').toLowerCase().includes(q) ||
          String(meta.room_number || meta.room_id || '').toLowerCase().includes(q) ||
          String(meta.equipment_details || '').toLowerCase().includes(q) ||
          String(meta.incharge_name || '').toLowerCase().includes(q) ||
          subs.includes(q)
        if (!hit) return false
      }
      return true
    })

    list.sort((a, b) => {
      const metaA = a.meta || {}
      const metaB = b.meta || {}
      if (sortBy === 'avail_first') {
        const score = (rec: AcademicRecord) => {
          const st = getResolvedStatus(rec)
          return st === 'AVAILABLE' ? 0 : st === 'PENDING_APPROVAL' ? 1 : st === 'OCCUPIED' ? 2 : 3
        }
        const diff = score(a) - score(b)
        if (diff !== 0) return diff
        return a.title.localeCompare(b.title)
      }
      if (sortBy === 'name_asc') return a.title.localeCompare(b.title)
      if (sortBy === 'capacity_desc') return Number(metaB.capacity || 70) - Number(metaA.capacity || 70)
      if (sortBy === 'capacity_asc') return Number(metaA.capacity || 70) - Number(metaB.capacity || 70)
      if (sortBy === 'dept_asc') return String(metaA.department_id || '').localeCompare(String(metaB.department_id || ''))
      return 0
    })

    return list
  }, [records, deptFilter, availabilityFilter, categoryFilter, subjectFilter, capacityFilter, sortBy, scopeFilter, searchTerm, isTechnician, user, getResolvedStatus])

  const activeFilterCount = useMemo(() => {
    let n = 0
    if (searchTerm.trim()) n++
    if (!singleDeptMode && deptFilter !== 'ALL') n++
    if (availabilityFilter !== 'ALL') n++
    if (categoryFilter !== 'ALL') n++
    if (capacityFilter !== 'ALL') n++
    if (subjectFilter !== 'ALL') n++
    return n
  }, [searchTerm, singleDeptMode, deptFilter, availabilityFilter, categoryFilter, capacityFilter, subjectFilter])

  const clearAllFilters = () => {
    setSearchTerm('')
    if (!singleDeptMode) setDeptFilter('ALL')
    setAvailabilityFilter('ALL')
    setCategoryFilter('ALL')
    setCapacityFilter('ALL')
    setSubjectFilter('ALL')
  }

  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      if (incidentSeverityFilter !== 'ALL' && inc.severity !== incidentSeverityFilter) return false
      if (incidentStatusFilter !== 'ALL' && inc.status !== incidentStatusFilter) return false
      if (incidentSearch.trim()) {
        const q = incidentSearch.toLowerCase()
        if (
          !String(inc.incident_id || '').toLowerCase().includes(q) &&
          !String(inc.lab_name || inc.lab_id || '').toLowerCase().includes(q) &&
          !String(inc.equipment_affected || '').toLowerCase().includes(q) &&
          !String(inc.description || '').toLowerCase().includes(q) &&
          !String(inc.reporter_name || '').toLowerCase().includes(q)
        ) return false
      }
      return true
    })
  }, [incidents, incidentSeverityFilter, incidentStatusFilter, incidentSearch])

  const openIncidentsCount = incidents.filter((i) => i.status !== 'RESOLVED' && i.status !== 'CLOSED').length
  const recentLabs = useMemo(
    () => recentLabIds.map((id) => records.find((r) => String(r.meta?.lab_id || r.id) === id)).filter((x): x is AcademicRecord => Boolean(x)),
    [recentLabIds, records]
  )

  return (
    <div className="space-y-3.5">
      {/* Top Sub-Navigation Tabs + Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex flex-wrap rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1 w-fit">
          <button
            type="button"
            onClick={() => setActiveTab('labs')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${activeTab === 'labs'
                ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                : 'text-[#647376] dark:text-[#8ea5a3]'
              }`}
          >
            Dashboard &amp; Lab Finder ({records.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('calendar')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${activeTab === 'calendar'
                ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                : 'text-[#647376] dark:text-[#8ea5a3]'
              }`}
          >
            Availability Calendar (Day View)
          </button>
          {!isStudent && (
            <button
              type="button"
              onClick={() => setActiveTab('incidents')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${activeTab === 'incidents'
                  ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                  : 'text-[#647376] dark:text-[#8ea5a3]'
                }`}
            >
              <span>Hardware Faults &amp; Incidents</span>
              {openIncidentsCount > 0 && (
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                  {openIncidentsCount} Active
                </span>
              )}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAvailabilityFilter((cur) => (cur === 'AVAILABLE' ? 'ALL' : 'AVAILABLE'))}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition cursor-pointer ${
              availabilityFilter === 'AVAILABLE'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'border border-emerald-600/40 bg-emerald-50/70 dark:bg-[#062c1e] text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
            }`}
          >
            <CheckCircle2 size={13} />
            {availabilityFilter === 'AVAILABLE' ? `Showing Free Only (${countsSummary.available})` : `Find a Free Lab (${countsSummary.available})`}
          </button>
          {isStudent && (
            <button
              type="button"
              onClick={() => onNavigate('faculty_navigator')}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-3 text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#f5f7f6] cursor-pointer"
            >
              <UserCheck size={13} />
              Faculty Navigator
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('bookings')}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-3 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#f5f7f6] cursor-pointer"
          >
            <FileClock size={13} />
            {isStudent ? 'My Requests' : 'View Requests'}
          </button>
          {canCreateLab && (
            <button
              type="button"
              onClick={() => setShowAddLabModal(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#024950] px-3 text-xs font-semibold text-white shadow-xs hover:bg-[#003135] transition cursor-pointer"
            >
              <Plus size={13} />
              Add Laboratory
            </button>
          )}
          {canReportIncident && (
            <button
              type="button"
              onClick={() => setShowIncidentModal(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#08747c] px-3 text-xs font-semibold text-white shadow-xs hover:bg-[#003135] transition cursor-pointer"
            >
              <AlertTriangle size={13} />
              Report Fault
            </button>
          )}
        </div>
      </div>

      {/* Real Database-Driven Laboratory Dashboard KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Panel className="p-2.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex items-center justify-between">
          <div>
            <span className="block text-[10px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Accessible Labs</span>
            <span className="mt-0.5 text-base font-bold text-[#003135] dark:text-[#55d6dc]">{countsSummary.total}</span>
          </div>
          <FlaskConical size={18} className="text-[#08747c]/50" />
        </Panel>
        <Panel className="p-2.5 border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-[#062c1e]/50 rounded-xl flex items-center justify-between">
          <div>
            <span className="block text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">Available (P{checkPeriod})</span>
            <span className="mt-0.5 text-base font-bold text-emerald-700 dark:text-emerald-400">{countsSummary.available}</span>
          </div>
          <CheckCircle2 size={18} className="text-emerald-500/60" />
        </Panel>
        <Panel className="p-2.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex items-center justify-between">
          <div>
            <span className="block text-[10px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Occupied Classes</span>
            <span className="mt-0.5 text-base font-bold text-[#08747c] dark:text-[#55d6dc]">{countsSummary.occupied}</span>
          </div>
          <Clock size={18} className="text-[#08747c]/50" />
        </Panel>
        <Panel className="p-2.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex items-center justify-between">
          <div>
            <span className="block text-[10px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Booked / Maint.</span>
            <span className="mt-0.5 text-base font-bold text-red-600 dark:text-red-400">{countsSummary.unavailable}</span>
          </div>
          <AlertTriangle size={18} className="text-red-500/50" />
        </Panel>
      </div>

      {activeTab !== 'incidents' ? (
        <>
          {/* Recently Viewed Labs Strip */}
          {recentLabs.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 px-1 text-[11px]">
              <span className="font-bold uppercase tracking-wider text-[#647376] dark:text-[#8ea5a3] text-[10px]">
                Recently Viewed:
              </span>
              {recentLabs.map((rl) => {
                const lid = String(rl.meta?.lab_id || rl.id)
                return (
                  <button
                    key={lid}
                    type="button"
                    onClick={() => setProfileLab(rl)}
                    className="rounded-full border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#062327] px-2.5 py-0.5 text-[11px] font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#ebf7f6] cursor-pointer"
                  >
                    {rl.title}
                  </button>
                )
              })}
            </div>
          )}

          {/* SINGLE Centralized Intelligent Filter Toolbar (Zero Duplicate Filters) */}
          <Panel className="p-3 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl space-y-2.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
                  <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#758386]" />
                  <input
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search lab name, code, room, equipment, subject..."
                    className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-9 pr-3 text-xs outline-none focus:border-[#08747c]"
                  />
                </div>

                <div>
                  <input
                    type="date"
                    aria-label="Filter laboratory availability by date"
                    value={selectedDate}
                    onChange={(e) => handleDateChange(e.target.value)}
                    className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
                  />
                </div>

                <select
                  aria-label="Select academic day"
                  value={checkDay}
                  onChange={(e) => setCheckDay(e.target.value)}
                  className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
                >
                  {ACADEMIC_DAYS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>

                <select
                  aria-label="Select academic period"
                  value={String(checkPeriod)}
                  onChange={(e) => setCheckPeriod(Number(e.target.value))}
                  className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
                >
                  {[1, 2, 3, 4, 5, 6, 7].map((p) => {
                    const bell = bellSchedule.find((b) => b.period === p && b.type === 'period')
                    return (
                      <option key={p} value={String(p)}>
                        Period P{p}{bell ? ` (${bell.startsAt}–${bell.endsAt})` : ''}
                      </option>
                    )
                  })}
                </select>

                <select
                  aria-label="Filter by availability status"
                  value={availabilityFilter}
                  onChange={(e) => setAvailabilityFilter(e.target.value as any)}
                  className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="AVAILABLE">Available / Free Only</option>
                  <option value="OCCUPIED">Occupied (Class)</option>
                  <option value="PENDING_APPROVAL">Pending Approval</option>
                  <option value="UNDER_MAINTENANCE">Under Maintenance</option>
                  <option value="UNAVAILABLE">Unavailable / Booked</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] px-2.5 text-xs font-semibold text-[#913b2c] dark:text-[#f08575] hover:bg-red-50 dark:hover:bg-[#331114] cursor-pointer"
                  >
                    Clear All ({activeFilterCount})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen((v) => !v)}
                  className="md:hidden inline-flex h-9 items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] cursor-pointer"
                >
                  <Filter size={13} />
                  <span>{mobileFiltersOpen ? 'Less' : 'More'}</span>
                </button>
              </div>
            </div>

            {/* Secondary Attribute Filters (Dept, Specialization, Capacity, Subject, Sort) */}
            <div className={`${mobileFiltersOpen ? 'flex' : 'hidden md:flex'} flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#edf2f1] dark:border-[#124349]`}>
              <div className="flex flex-wrap items-center gap-2">
                {isTechnician && (
                  <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-0.5">
                    {(['ALL', 'MY_LABS'] as const).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => setScopeFilter(sc)}
                        className={`rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                          scopeFilter === sc ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs' : 'text-[#647376] dark:text-[#8ea5a3]'
                        }`}
                      >
                        {sc === 'ALL' ? 'All Dept Labs' : 'My Custody Labs'}
                      </button>
                    ))}
                  </div>
                )}

                <select
                  aria-label="Filter by department"
                  value={deptFilter}
                  disabled={singleDeptMode}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="h-8 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none disabled:opacity-75"
                >
                  <DepartmentOptions showAllOption={!singleDeptMode} allLabel="All Departments" suffix=" Labs" includeValue={deptFilter} allowedDepts={allowedDepts} />
                </select>

                <select
                  aria-label="Filter by specialization"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as any)}
                  className="h-8 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
                >
                  <option value="ALL">All Types</option>
                  <option value="COMPUTING">Computing &amp; Software</option>
                  <option value="CORE_ENG">Core Engineering</option>
                  <option value="AI_DATA">AI &amp; Data Science</option>
                </select>

                <select
                  aria-label="Filter by seating capacity"
                  value={capacityFilter}
                  onChange={(e) => setCapacityFilter(e.target.value as any)}
                  className="h-8 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
                >
                  <option value="ALL">Any Capacity</option>
                  <option value="<50">&lt; 50 Seats</option>
                  <option value="50-70">50 – 70 Seats</option>
                  <option value=">70">&gt; 70 Seats</option>
                </select>

                {allSubjectOptions.length > 0 && (
                  <select
                    aria-label="Filter by practical subject"
                    value={subjectFilter}
                    onChange={(e) => setSubjectFilter(e.target.value)}
                    className="h-8 max-w-[210px] rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
                  >
                    <option value="ALL">All Practical Subjects</option>
                    {allSubjectOptions.map((sub) => (
                      <option key={sub} value={sub}>{sub}</option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-[#647376] dark:text-[#8ea5a3]">
                  Showing {filtered.length} of {records.length}
                </span>
                <select
                  aria-label="Sort laboratories"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="h-8 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
                >
                  <option value="avail_first">Available First</option>
                  <option value="name_asc">Name (A → Z)</option>
                  <option value="capacity_desc">Capacity (High → Low)</option>
                  <option value="capacity_asc">Capacity (Low → High)</option>
                  <option value="dept_asc">Department</option>
                </select>
              </div>
            </div>
          </Panel>

          {activeTab === 'calendar' ? (
            <Panel className="p-4 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#edf2f1] dark:border-[#124349]">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
                    Day Availability Matrix — {selectedDate} ({checkDay} · Period P{checkPeriod})
                  </h3>
                  <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                    Click any period cell or &ldquo;Week View&rdquo; on a laboratory to view full weekly availability and reserve slots.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1">
                  {[1, 2, 3, 4, 5, 6, 7].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setCheckPeriod(p)}
                      className={`h-7 px-2.5 rounded-md text-xs font-bold cursor-pointer transition ${
                        checkPeriod === p ? 'bg-[#08747c] text-white' : 'bg-[#f5f7f6] dark:bg-[#072a2f] text-[#526164] dark:text-[#8ea5a3]'
                      }`}
                    >
                      P{p}
                    </button>
                  ))}
                </div>
              </div>

              {filtered.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#7a898c]">No laboratories matched the active filter criteria.</div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {filtered.map((record) => {
                    const meta = record.meta || {}
                    const labId = String(meta.lab_id || record.id)
                    const resolved = getResolvedStatus(record)
                    const live = getLiveLabStatus(record)
                    const canBookSlot = resolved === 'AVAILABLE' || resolved === 'PENDING_APPROVAL'
                    return (
                      <div key={`cal-${labId}`} className="p-3 rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-[#fafcfb] dark:bg-[#042024] space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">{record.title}</h4>
                            <span className="text-[10px] text-[#647376] dark:text-[#8ea5a3] block">
                              {String(meta.building || 'Block')} · Room {String(meta.room_number || '-')} · {Number(meta.capacity || 70)} seats
                            </span>
                          </div>
                          <span className={`shrink-0 font-mono text-[9px] font-bold px-2 py-0.5 rounded ${
                            resolved === 'AVAILABLE'
                              ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                              : resolved === 'PENDING_APPROVAL'
                                ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                                : resolved === 'UNDER_MAINTENANCE'
                                  ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}>
                            {resolved.replace('_', ' ')}
                          </span>
                        </div>
                        {live?.session && (
                          <p className="text-[10px] text-[#526164] dark:text-[#8ea5a3] truncate">
                            Class: {live.session.subject_code} · {live.session.faculty_name}
                          </p>
                        )}
                        <div className="flex items-center justify-end gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              trackRecentLab(labId)
                              setInspectedLab({ id: labId, name: record.title })
                            }}
                            className="rounded-lg border border-[#d6dfde] dark:border-[#124349] px-2 py-1 text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc] cursor-pointer"
                          >
                            Week View
                          </button>
                          {onOpenBooking && (
                            <button
                              type="button"
                              disabled={!canBookSlot}
                              onClick={() => onOpenBooking(labId, checkDay, checkPeriod, 1, selectedDate)}
                              className="rounded-lg bg-[#024950] px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-45 cursor-pointer"
                            >
                              {canBookSlot ? `Book P${checkPeriod}` : 'Unavailable'}
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </Panel>
          ) : (
            <>
          {/* Mobile Cards (< md) */}
          <div className="md:hidden space-y-2.5 stagger-grid">
            {filtered.length === 0 ? (
              <Panel className="p-6 text-center text-xs text-[#7a898c] space-y-2">
                <p>No laboratories matched your selected filters.</p>
                {activeFilterCount > 0 && (
                  <button type="button" onClick={clearAllFilters} className="text-xs font-bold text-[#08747c] underline cursor-pointer">
                    Clear All Filters
                  </button>
                )}
              </Panel>
            ) : (
              filtered.map((record) => {
                const meta = record.meta || {}
                const labId = String(meta.lab_id || record.id)
                const roomNumber = String(meta.room_number || meta.room_id || 'Room')
                const dept = String(meta.department_id || 'CSE')
                const capacity = Number(meta.capacity || 70)
                const equipment = meta.equipment_details ? String(meta.equipment_details) : 'Standard Configuration'
                const resolvedStatus = getResolvedStatus(record)
                const canBookSlot = resolvedStatus === 'AVAILABLE' || resolvedStatus === 'PENDING_APPROVAL'

                return (
                  <Panel key={`card-${record.id}`} className="p-3.5 space-y-2.5 border border-[#dce4e3] dark:border-[#124349]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                          {labId} · {dept} · {capacity} seats
                        </span>
                        <h4 className="mt-0.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">{record.title}</h4>
                        <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                          {String(meta.building || 'Block')} · Room {roomNumber}
                        </span>
                      </div>
                      <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                        resolvedStatus === 'AVAILABLE'
                          ? 'bg-emerald-50 dark:bg-[#062c1e] border-emerald-200 dark:border-emerald-800/40 text-emerald-700 dark:text-emerald-400'
                          : resolvedStatus === 'PENDING_APPROVAL'
                            ? 'bg-amber-50 dark:bg-[#38260a] border-amber-200 dark:border-amber-800/40 text-amber-700 dark:text-amber-300'
                            : 'bg-red-50 dark:bg-[#331114] border-red-200 dark:border-red-900/40 text-red-700 dark:text-red-400'
                      }`}>
                        {resolvedStatus === 'AVAILABLE' ? `AVAILABLE P${checkPeriod}` : resolvedStatus.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3] line-clamp-2">{equipment}</p>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-[#edf2f1] dark:border-[#124349]">
                      <button
                        type="button"
                        onClick={() => {
                          trackRecentLab(labId)
                          setProfileLab(record)
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] px-2.5 py-1 text-[11px] font-semibold text-[#08747c] dark:text-[#55d6dc] cursor-pointer"
                      >
                        Details
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          trackRecentLab(labId)
                          setInspectedLab({ id: labId, name: record.title })
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] px-2.5 py-1 text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc] cursor-pointer"
                      >
                        <Eye size={11} /> Week View
                      </button>
                      {onOpenBooking && (
                        <button
                          type="button"
                          disabled={!canBookSlot}
                          onClick={() => onOpenBooking(labId, checkDay, checkPeriod, 1, selectedDate)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#024950] px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-45 cursor-pointer"
                        >
                          <Plus size={11} /> Book
                        </button>
                      )}
                      {canCreateLab && canGovernDept(dept) && (
                        <>
                          <button
                            type="button"
                            onClick={() => setEditingLab({
                              lab_id: labId,
                              name: record.title,
                              department_id: dept,
                              room_number: roomNumber,
                              capacity,
                              equipment_details: equipment,
                            })}
                            className="inline-flex items-center justify-center rounded-lg border border-[#d6dfde] dark:border-[#124349] p-1.5 text-[#003135] dark:text-[#55d6dc]"
                            aria-label="Edit lab"
                          >
                            <Pencil size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeletingLabError(null)
                              setDeletingLab({ id: labId, name: record.title })
                            }}
                            className="inline-flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/40 p-1.5 text-red-600"
                            aria-label="Delete lab"
                          >
                            <Trash2 size={11} />
                          </button>
                        </>
                      )}
                    </div>
                  </Panel>
                )
              })
            )}
          </div>

          {/* High-Density Laboratory Directory Table (Desktop md+) */}
          <div className="hidden md:block overflow-auto max-h-[calc(100vh-440px)] rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
            <table className="w-full min-w-[960px] border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#031d21]">
                <tr className="border-b border-[#dce4e3] dark:border-[#124349]">
                  <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Lab &amp; Location</th>
                  <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Laboratory &amp; Supported Subjects</th>
                  <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">In-Charge &amp; Dept</th>
                  <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Capacity &amp; Specs</th>
                  <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Status ({selectedDate} · P{checkPeriod})</th>
                  <th className="p-3 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-[#7a898c]">
                      No laboratories matched your selected filters.{' '}
                      {activeFilterCount > 0 && (
                        <button type="button" onClick={clearAllFilters} className="text-[#08747c] font-bold underline cursor-pointer">
                          Reset Filters
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  filtered.map((record) => {
                    const meta = record.meta || {}
                    const labId = String(meta.lab_id || record.id)
                    const roomNumber = String(meta.room_number || meta.room_id || 'Room')
                    const dept = String(meta.department_id || 'CSE')
                    const capacity = Number(meta.capacity || 70)
                    const equipment = meta.equipment_details ? String(meta.equipment_details) : 'Standard Academic Configuration'
                    const inchargeName = meta.incharge_name ? String(meta.incharge_name) : null
                    const liveStatus = getLiveLabStatus(record)
                    const resolvedStatus = getResolvedStatus(record)
                    const canBookSlot = resolvedStatus === 'AVAILABLE' || resolvedStatus === 'PENDING_APPROVAL'
                    const supportedSubs = Array.isArray((meta as any).supported_subjects) ? ((meta as any).supported_subjects as string[]) : []

                    return (
                      <tr
                        key={record.id}
                        className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors"
                      >
                        <td className="p-3">
                          <span className="font-mono text-xs font-bold text-[#003135] dark:text-[#55d6dc] block">
                            {labId}
                          </span>
                          <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3] block mt-0.5">
                            {String(meta.building || 'Academic Block')} · {String(meta.floor || 'Wing')} · {roomNumber}
                          </span>
                        </td>

                        <td className="p-3 max-w-xs">
                          <span className="font-semibold text-slate-900 dark:text-slate-100 text-xs block">
                            {record.title}
                          </span>
                          {supportedSubs.length > 0 && (
                            <span className="text-[10px] text-[#08747c] dark:text-[#55d6dc] block mt-0.5 truncate" title={supportedSubs.join(', ')}>
                              Subjects: {supportedSubs.slice(0, 2).join(', ')}{supportedSubs.length > 2 ? ` +${supportedSubs.length - 2}` : ''}
                            </span>
                          )}
                        </td>

                        <td className="p-3">
                          <span className="inline-block font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
                            {dept}
                          </span>
                          {inchargeName && (
                            <span className="text-[11px] text-slate-700 dark:text-slate-300 block mt-0.5 truncate max-w-[170px]">
                              {inchargeName}
                            </span>
                          )}
                        </td>

                        <td className="p-3 max-w-xs">
                          <span className="font-semibold text-slate-800 dark:text-slate-200 block">{capacity} Workstations</span>
                          <span className="text-[10px] text-[#647376] dark:text-[#8ea5a3] line-clamp-1" title={equipment}>
                            {equipment}
                          </span>
                        </td>

                        <td className="p-3">
                          {resolvedStatus === 'AVAILABLE' ? (
                            <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-emerald-50 dark:bg-[#062c1e] border border-emerald-200 dark:border-emerald-800/40 text-emerald-700 dark:text-emerald-400 font-bold text-[10px]">
                              <CheckCircle2 size={12} />
                              AVAILABLE (P{checkPeriod})
                            </span>
                          ) : resolvedStatus === 'UNDER_MAINTENANCE' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-50 dark:bg-[#331114] border border-red-200 dark:border-red-900/40 text-red-700 dark:text-red-400 font-bold text-[10px]">
                              UNDER MAINTENANCE
                            </span>
                          ) : resolvedStatus === 'OCCUPIED' && liveStatus?.session ? (
                            <div className="rounded bg-red-50 dark:bg-[#331114] p-1.5 border border-red-200 dark:border-red-900/40 text-[10px]">
                              <span className="font-bold text-red-700 dark:text-red-400 block">
                                OCCUPIED ({liveStatus.session.subject_code})
                              </span>
                              <span className="text-slate-700 dark:text-slate-300 truncate block">
                                {liveStatus.session.faculty_name}
                              </span>
                            </div>
                          ) : resolvedStatus === 'PENDING_APPROVAL' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-50 dark:bg-[#38260a] border border-amber-200 dark:border-amber-800/40 text-amber-700 dark:text-amber-300 font-bold text-[10px]">
                              PENDING APPROVAL
                            </span>
                          ) : (
                            <div className="rounded bg-slate-100 dark:bg-slate-800 p-1.5 border border-slate-200 dark:border-slate-700 text-[10px]">
                              <span className="font-bold text-slate-700 dark:text-slate-300 block">UNAVAILABLE</span>
                              {liveStatus?.event?.title && <span className="truncate block">{liveStatus.event.title}</span>}
                            </div>
                          )}
                        </td>

                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                trackRecentLab(labId)
                                setProfileLab(record)
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#ebf7f6] cursor-pointer"
                            >
                              Details
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                trackRecentLab(labId)
                                setInspectedLab({ id: labId, name: record.title })
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#f0f4f3] cursor-pointer"
                            >
                              <Eye size={12} />
                              Week View
                            </button>
                            {onOpenBooking && (
                              <button
                                type="button"
                                disabled={!canBookSlot}
                                onClick={() => onOpenBooking(labId, checkDay, checkPeriod, 1, selectedDate)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#024950] px-2.5 py-1 text-xs font-semibold text-white shadow-xs hover:bg-[#003135] transition disabled:opacity-45 cursor-pointer"
                              >
                                <Plus size={12} />
                                Book
                              </button>
                            )}
                            {canCreateLab && canGovernDept(dept) && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditingLab({
                                    lab_id: labId,
                                    name: record.title,
                                    department_id: dept,
                                    room_number: roomNumber,
                                    capacity,
                                    equipment_details: equipment,
                                  })}
                                  title="Edit laboratory details"
                                  className="inline-flex items-center justify-center rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] p-1.5 text-[#003135] dark:text-[#55d6dc] hover:bg-[#f0f4f3] dark:hover:bg-[#0a353b]"
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeletingLabError(null)
                                    setDeletingLab({ id: labId, name: record.title })
                                  }}
                                  title="Delete laboratory"
                                  className="inline-flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50/70 dark:bg-[#331114]/70 p-1.5 text-red-600 dark:text-red-300 hover:bg-red-100 dark:hover:bg-[#41171b]"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </>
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
            </>
          )}
        </>
      ) : (
        <>
          {/* Incident Filters Bar */}
          <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs">
            <div className="relative w-full sm:w-80">
              <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#758386]" />
              <input
                value={incidentSearch}
                onChange={(e) => setIncidentSearch(e.target.value)}
                placeholder="Search incident ID, lab, equipment, fault..."
                className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-9 pr-3 text-xs outline-none focus:border-[#08747c]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={incidentSeverityFilter}
                onChange={(e) => setIncidentSeverityFilter(e.target.value)}
                className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
              >
                <option value="ALL">All Severities</option>
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>

              <select
                value={incidentStatusFilter}
                onChange={(e) => setIncidentStatusFilter(e.target.value)}
                className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="REPORTED">Reported</option>
                <option value="UNDER_INVESTIGATION">Under Investigation</option>
                <option value="RESOLVED">Resolved</option>
                <option value="CLOSED">Closed</option>
              </select>

              <button
                onClick={fetchIncidents}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-3 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#f5f7f6] dark:hover:bg-[#0a353b] transition"
              >
                <RefreshCw size={13} className={loadingIncidents ? 'animate-spin' : ''} />
                Refresh
              </button>
            </div>
          </Panel>

          {/* Mobile Incident Cards (< md) */}
          <div className="md:hidden space-y-2.5 stagger-grid">
            {filteredIncidents.length === 0 ? (
              <Panel className="p-6 text-center text-xs text-[#7a898c]">
                No laboratory incidents matching active criteria.
              </Panel>
            ) : (
              filteredIncidents.map((inc) => {
                const isClosed = inc.status === 'RESOLVED' || inc.status === 'CLOSED'
                return (
                  <Panel key={`m-inc-${inc.incident_id}`} className="p-3.5 space-y-2 border border-[#dce4e3] dark:border-[#124349]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                          {inc.incident_id} · {inc.department_id}
                        </span>
                        <h4 className="mt-0.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">
                          {inc.lab_name || inc.lab_id}
                        </h4>
                        <span className="text-[11px] font-medium text-[#526164] dark:text-[#8ea5a3]">
                          {inc.equipment_affected || 'General Infrastructure'}
                        </span>
                      </div>
                      <span className={`shrink-0 font-mono text-[9px] font-bold px-2 py-0.5 rounded ${isClosed
                          ? 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                          : 'bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                        }`}>
                        {inc.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">{inc.description}</p>
                    <div className="flex items-center justify-between pt-2 border-t border-[#edf2f1] dark:border-[#124349] text-[10px] text-[#647376]">
                      <span>{inc.severity} · {inc.reporter_name}</span>
                      {canManageIncidents && canGovernDept(inc.department_id) && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setResolvingIncident(inc)}
                            className="rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc] cursor-pointer"
                          >
                            Update Status
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeletingIncidentError(null)
                              setDeletingIncident({
                                id: inc.incident_id,
                                label: `${inc.incident_id} — ${inc.equipment_affected || 'Lab Incident'}`,
                              })
                            }}
                            title="Delete incident"
                            className="inline-flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50/70 dark:bg-[#331114]/70 p-1.5 text-red-600 dark:text-red-300 hover:bg-red-100 cursor-pointer"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      )}
                    </div>
                  </Panel>
                )
              })
            )}
          </div>

          {/* Active Incident Registry Table (Desktop md+) */}
          <div className="hidden md:block overflow-auto max-h-[calc(100vh-360px)] rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
            <table className="w-full min-w-[900px] border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#031d21]">
                <tr className="border-b border-[#dce4e3] dark:border-[#124349]">
                  <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Incident ID & Date</th>
                  <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Lab & Department</th>
                  <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Equipment Affected</th>
                  <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Fault Description & Notes</th>
                  <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Severity</th>
                  <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Reporter</th>
                  <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Status</th>
                  {canManageIncidents && (
                    <th className="p-3 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filteredIncidents.length === 0 ? (
                  <tr>
                    <td colSpan={canManageIncidents ? 8 : 7} className="p-8 text-center text-[#7a898c]">
                      No laboratory incidents matching active criteria.
                    </td>
                  </tr>
                ) : (
                  filteredIncidents.map((inc) => {
                    const isClosed = inc.status === 'RESOLVED' || inc.status === 'CLOSED'
                    return (
                      <tr
                        key={inc.incident_id}
                        className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors"
                      >
                        <td className="p-3">
                          <span className="font-mono text-xs font-bold text-[#003135] dark:text-[#55d6dc] block">
                            {inc.incident_id}
                          </span>
                          <span className="font-mono text-[10px] text-[#647376] dark:text-[#8ea5a3] block mt-0.5">
                            {inc.incident_date} · {inc.incident_time}
                          </span>
                        </td>

                        <td className="p-3">
                          <span className="font-semibold text-slate-900 dark:text-slate-100 block">
                            {inc.lab_name || inc.lab_id}
                          </span>
                          <span className="inline-block font-mono text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc] mt-0.5">
                            {inc.department_id}
                          </span>
                        </td>

                        <td className="p-3 font-semibold text-slate-800 dark:text-slate-200">
                          {inc.equipment_affected || 'General Infrastructure'}
                        </td>

                        <td className="p-3 max-w-xs">
                          <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                            {inc.description}
                          </p>
                          {inc.resolution_notes && (
                            <p className="mt-1 text-[10px] text-emerald-700 dark:text-emerald-400 font-medium">
                              Resolution: {inc.resolution_notes}
                            </p>
                          )}
                        </td>

                        <td className="p-3">
                          <span
                            className={`inline-block font-mono text-[10px] font-bold px-2 py-0.5 rounded ${inc.severity === 'CRITICAL'
                                ? 'bg-red-100 dark:bg-red-950/40 text-red-800 dark:text-red-300'
                                : inc.severity === 'HIGH'
                                  ? 'bg-orange-100 dark:bg-orange-950/40 text-orange-800 dark:text-orange-300'
                                  : inc.severity === 'MEDIUM'
                                    ? 'bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                              }`}
                          >
                            {inc.severity}
                          </span>
                        </td>

                        <td className="p-3">
                          <span className="font-semibold text-slate-800 dark:text-slate-200 block text-[11px]">
                            {inc.reporter_name}
                          </span>
                        </td>

                        <td className="p-3">
                          <span
                            className={`inline-block font-mono text-[10px] font-bold px-2 py-0.5 rounded ${isClosed
                                ? 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                                : 'bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 animate-pulse'
                              }`}
                          >
                            {inc.status}
                          </span>
                        </td>

                        {canManageIncidents && canGovernDept(inc.department_id) && (
                          <td className="p-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setResolvingIncident(inc)}
                                className="rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#f0f4f3] dark:hover:bg-[#0a353b] transition cursor-pointer"
                              >
                                Update Status
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeletingIncidentError(null)
                                  setDeletingIncident({
                                    id: inc.incident_id,
                                    label: `${inc.incident_id} — ${inc.equipment_affected || 'Lab Incident'}`,
                                  })
                                }}
                                title="Delete incident"
                                className="inline-flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50/70 dark:bg-[#331114]/70 p-1.5 text-red-600 dark:text-red-300 hover:bg-red-100 dark:hover:bg-[#41171b] btn-interactive cursor-pointer"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </td>
                        )}
                        {canManageIncidents && !canGovernDept(inc.department_id) && (
                          <td className="p-3 text-right">
                            <span className="text-[10px] text-[#7a898c]">View only</span>
                          </td>
                        )}
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Facility Weekly Schedule Modal */}
      {inspectedLab && (
        <FacilityScheduleModal
          facilityId={inspectedLab.id}
          facilityName={inspectedLab.name}
          onClose={() => setInspectedLab(null)}
          onBookSlot={
            onOpenBooking
              ? (_fid, day, p, lid) => {
                const targetId = lid || inspectedLab.id
                setInspectedLab(null)
                onOpenBooking(targetId, day, p, 1)
              }
              : undefined
          }
        />
      )}

      {/* Incident Reporting Modal */}
      {showIncidentModal && (
        <LabIncidentReportModal
          labs={records}
          user={user}
          onClose={() => setShowIncidentModal(false)}
          onSuccess={fetchIncidents}
        />
      )}

      {/* Incident Resolution Modal */}
      {resolvingIncident && (
        <LabIncidentResolutionModal
          incident={resolvingIncident}
          onClose={() => setResolvingIncident(null)}
          onSuccess={fetchIncidents}
        />
      )}

      {/* Add / Edit Laboratory Modal */}
      {(showAddLabModal || editingLab) && (
        <AddLaboratoryModal
          defaultDept={defaultDept}
          restrictDept={user.role === 'DEPT_ADMIN'}
          allowedDepts={allowedDepts}
          initialLab={editingLab}
          onClose={() => {
            setShowAddLabModal(false)
            setEditingLab(null)
          }}
          onSuccess={() => {
            window.dispatchEvent(new Event('gmritdu:data-change'))
          }}
        />
      )}

      {/* Laboratory Details / Profile Modal */}
      {profileLab && (() => {
        const meta = profileLab.meta || {}
        const labId = String(meta.lab_id || profileLab.id)
        const dept = String(meta.department_id || 'CSE')
        const roomNumber = String(meta.room_number || meta.room_id || '-')
        const building = String(meta.building || 'Academic Block')
        const floor = String(meta.floor || 'Campus Floor')
        const capacity = Number(meta.capacity || 70)
        const equipment = meta.equipment_details ? String(meta.equipment_details) : 'Standard Workstations & Projection System'
        const inchargeName = String(meta.incharge_name || 'Department Lab Custodian')
        const operatingHours = String(meta.operating_hours || '08:40 AM – 04:20 PM (Mon – Sat)')
        const bookingRules = String(
          meta.booking_rules ||
            'Submit request with academic/workshop purpose. Student & Faculty requests require HOD approval unless auto-authorized.'
        )
        const subjects: string[] = Array.isArray((meta as any)?.supported_subjects) ? (meta as any).supported_subjects : []
        const resolvedStatus = getResolvedStatus(profileLab)
        const liveSlot = getLiveLabStatus(profileLab)
        const canBookSlot = resolvedStatus === 'AVAILABLE' || resolvedStatus === 'PENDING_APPROVAL'

        return (
          <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
            <div className={FORM_MODAL_SCRIM_CLASS} onClick={() => setProfileLab(null)} />
            <div className={`${FORM_MODAL_PANEL_CLASS} max-w-lg`}>
              <header className={FORM_MODAL_HEADER_CLASS}>
                <div>
                  <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#38e0d2] uppercase">
                    Laboratory Profile · {dept} · {labId}
                  </span>
                  <h2 className="text-sm font-bold text-[#003135] dark:text-[#f4f9fb]">{profileLab.title}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileLab(null)}
                  aria-label="Close laboratory profile"
                  className={FORM_MODAL_CLOSE_CLASS}
                >
                  <X size={16} />
                </button>
              </header>
              <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-[#f7fbfb] dark:bg-[#042024] p-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#647376] dark:text-[#8ea5a3]">
                      Live Availability ({selectedDate} · {checkDay} · P{checkPeriod})
                    </span>
                    <div className="mt-1 flex items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                          resolvedStatus === 'AVAILABLE'
                            ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                            : resolvedStatus === 'PENDING_APPROVAL'
                              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                              : resolvedStatus === 'UNDER_MAINTENANCE'
                                ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {resolvedStatus.replace('_', ' ')}
                      </span>
                      {liveSlot?.session && (
                        <span className="text-[11px] text-[#526164] dark:text-[#8ea5a3]">
                          {liveSlot.session.subject_code} · {liveSlot.session.faculty_name}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileLab(null)
                        setInspectedLab({ id: labId, name: profileLab.title })
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] cursor-pointer"
                    >
                      <Eye size={12} />
                      Week Schedule
                    </button>
                    {onOpenBooking && (
                      <button
                        type="button"
                        disabled={!canBookSlot}
                        onClick={() => {
                          setProfileLab(null)
                          onOpenBooking(labId, checkDay, checkPeriod, 1, selectedDate)
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#024950] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#003135] disabled:opacity-45 cursor-pointer"
                      >
                        <Plus size={12} />
                        Book This Lab
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div className="rounded-lg border border-[#edf2f1] dark:border-[#124349] p-2.5">
                    <span className="block text-[10px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Building & Floor</span>
                    <span className="mt-0.5 block font-bold text-[#003135] dark:text-[#e0f2fe]">{building} · {floor}</span>
                  </div>
                  <div className="rounded-lg border border-[#edf2f1] dark:border-[#124349] p-2.5">
                    <span className="block text-[10px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Room & Capacity</span>
                    <span className="mt-0.5 block font-bold text-[#003135] dark:text-[#e0f2fe]">{roomNumber} · {capacity} Seats</span>
                  </div>
                  <div className="col-span-2 sm:col-span-1 rounded-lg border border-[#edf2f1] dark:border-[#124349] p-2.5">
                    <span className="block text-[10px] font-semibold text-[#647376] dark:text-[#8ea5a3]">Assigned In-Charge</span>
                    <span className="mt-0.5 block font-bold text-[#003135] dark:text-[#e0f2fe] truncate">{inchargeName}</span>
                  </div>
                </div>

                <div className="rounded-xl border border-[#edf2f1] dark:border-[#124349] p-3 space-y-2">
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-[#647376] dark:text-[#8ea5a3]">
                      Equipment & Facilities
                    </span>
                    <p className="mt-0.5 text-[#17282b] dark:text-[#d5e7e6]">{equipment}</p>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-[#647376] dark:text-[#8ea5a3]">
                      Operating Hours
                    </span>
                    <p className="mt-0.5 text-[#17282b] dark:text-[#d5e7e6]">{operatingHours}</p>
                  </div>
                  {subjects.length > 0 && (
                    <div>
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[#647376] dark:text-[#8ea5a3]">
                        Supported Practical Subjects
                      </span>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {subjects.map((sub) => (
                          <span
                            key={sub}
                            className="rounded-md bg-[#ebf7f6] dark:bg-[#0a353b] px-2 py-0.5 text-[11px] font-semibold text-[#08747c] dark:text-[#55d6dc]"
                          >
                            {sub}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-[#647376] dark:text-[#8ea5a3]">
                      Booking Rules & Policies
                    </span>
                    <p className="mt-0.5 text-[#526164] dark:text-[#9cb8b5]">{bookingRules}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {deletingLab && (
        <ConfirmActionModal
          title="Delete Institutional Laboratory?"
          subject={deletingLab.name}
          description="Removes this laboratory and clears its pending booking queue."
          confirmLabel="Delete Laboratory"
          loading={deletingLabLoading}
          error={deletingLabError}
          onClose={() => setDeletingLab(null)}
          onConfirm={handleConfirmDeleteLab}
        />
      )}

      {deletingIncident && (
        <ConfirmActionModal
          title="Delete Laboratory Incident?"
          subject={deletingIncident.label}
          description="Removes this hardware/facility fault record permanently from the laboratory incident log."
          confirmLabel="Delete Incident"
          loading={deletingIncidentLoading}
          error={deletingIncidentError}
          onClose={() => setDeletingIncident(null)}
          onConfirm={handleConfirmDeleteIncident}
        />
      )}
    </div>
  )
}

export function AddLaboratoryModal({
  defaultDept,
  restrictDept,
  allowedDepts = null,
  initialLab,
  onClose,
  onSuccess,
}: {
  defaultDept: string
  restrictDept: boolean
  allowedDepts?: Set<string> | null
  initialLab?: {
    lab_id: string
    name: string
    department_id: string
    room_number: string
    capacity: number
    equipment_details: string
  } | null
  onClose: () => void
  onSuccess: () => void
}) {
  const isEdit = Boolean(initialLab)
  const [departmentId, setDepartmentId] = useState(initialLab?.department_id || defaultDept || 'CSE')
  const [name, setName] = useState(initialLab?.name || '')
  const [roomNumber, setRoomNumber] = useState(initialLab?.room_number || '')
  const [capacity, setCapacity] = useState(String(initialLab?.capacity || 60))
  const [equipmentDetails, setEquipmentDetails] = useState(
    initialLab?.equipment_details || 'Workstations, High-Speed Fiber LAN, Projection System'
  )
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setError('Laboratory name is required.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const targetUrl = isEdit
        ? `/api/v1/laboratories/${encodeURIComponent(initialLab!.lab_id)}`
        : '/api/v1/laboratories'
      const raw = await backendFetch(targetUrl, {
        method: isEdit ? 'PUT' : 'POST',
        body: JSON.stringify({
          department_id: departmentId,
          name: name.trim(),
          room_number: roomNumber.trim() || `${name.trim()} (${departmentId})`,
          capacity: Number(capacity) || 60,
          equipment_details: equipmentDetails.trim(),
        }),
      })
      const res = (await raw.json()) as any
      if (!raw.ok || !res.success) throw new Error(res.message || `Failed to ${isEdit ? 'update' : 'register'} laboratory.`)
      window.dispatchEvent(
        new CustomEvent('gmritdu:toast', {
          detail: { message: res.message || `Laboratory "${name.trim()}" saved.`, type: 'success' },
        })
      )
      window.dispatchEvent(new Event('gmritdu:data-change'))
      onSuccess()
      onClose()
    } catch (err: any) {
      setError(err.message || `Failed to ${isEdit ? 'update' : 'register'} laboratory.`)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
      <div className={FORM_MODAL_SCRIM_CLASS} onClick={onClose} />
      <div className={`${FORM_MODAL_PANEL_CLASS} max-w-md`}>
        <header className={FORM_MODAL_HEADER_CLASS}>
          <div>
            <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#38e0d2] uppercase">
              Laboratory Infrastructure
            </span>
            <h2 className="text-sm font-bold text-[#003135] dark:text-[#f4f9fb]">
              {isEdit ? `Edit Laboratory · ${initialLab!.lab_id}` : 'Add Institutional Laboratory'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close laboratory modal"
            className={FORM_MODAL_CLOSE_CLASS}
          >
            <X size={16} />
          </button>
        </header>
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 p-3 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={FORM_LABEL_CLASS}>
                Department *
              </label>
              <select
                name="department_id"
                value={departmentId}
                disabled={restrictDept}
                onChange={(e) => setDepartmentId(e.target.value)}
                className={`${FORM_INPUT_CLASS} font-semibold`}
              >
                <DepartmentOptions includeValue={departmentId} allowedDepts={allowedDepts} />
              </select>
            </div>
            <div>
              <label className={FORM_LABEL_CLASS}>
                Workstation Capacity *
              </label>
              <input
                name="capacity"
                type="number"
                min={1}
                required
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className={FORM_INPUT_CLASS}
              />
            </div>
          </div>
          <div>
            <label className={FORM_LABEL_CLASS}>
              Laboratory Name *
            </label>
            <input
              name="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Laboratory Title (e.g. Networks & Systems Lab)"
              className={FORM_INPUT_CLASS}
            />
          </div>
          <div>
            <label className={FORM_LABEL_CLASS}>
              Room Number / Venue
            </label>
            <input
              name="room_number"
              value={roomNumber}
              onChange={(e) => setRoomNumber(e.target.value)}
              placeholder="e.g. 5-L-02"
              className={FORM_INPUT_CLASS}
            />
          </div>
          <div>
            <label className={FORM_LABEL_CLASS}>
              Hardware & Equipment Details
            </label>
            <textarea
              rows={2}
              value={equipmentDetails}
              onChange={(e) => setEquipmentDetails(e.target.value)}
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
              disabled={submitting}
              className={FORM_SUBMIT_BTN_CLASS}
            >
              {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Laboratory'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
