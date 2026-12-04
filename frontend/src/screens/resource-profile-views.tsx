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

import { DepartmentOptions, FORM_MODAL_BACKDROP_CLASS, FORM_MODAL_SCRIM_CLASS, FORM_MODAL_PANEL_CLASS, FORM_MODAL_HEADER_CLASS, FORM_MODAL_CLOSE_CLASS, FORM_LABEL_CLASS, FORM_INPUT_CLASS, FORM_TEXTAREA_CLASS, FORM_CANCEL_BTN_CLASS, FORM_SUBMIT_BTN_CLASS, ACADEMIC_YEAR_META, getYearNumberForSem, SectionCohortCascadePicker, roleNames, screenCopy, mutateRoles, nextDateForDay, Panel, MetricCardsGrid, ConnectionStatusBanner, LoadingSkeleton } from '../components/shared/app-primitives'
import { GenericRecordGrid, FacultyScheduleModal } from '../components/cards/domain-cards'
import { FacilityAvailabilityHub, LaboratoriesRegisterView } from './infrastructure-views'
import { FacultyDirectoryTableView, SubstitutionsWorkflowView, DepartmentsDirectoryView, LabBookingsTableView } from './academic-governance-views'
import { AcademicCalendarTableView, UsersDirectoryTableView, SubmitOnlyFeedbackView, FeedbackLogsTableView, RecommendationsTableView } from './campus-community-views'
import { IngestionAuditStagingTableView, SystemHealthAuditTableView, TimetableIngestionHeader } from './ingestion-audit-views'
import { getAvatarInitials, OperatingBellSimulatorRail, StudentAcademicView, FacultyScheduleView, LabTimetableView, LiveTimetableStudioView, FacultyNavigatorView, NotificationsScreenView } from './timetable-studio-views'
import { RoleAdaptiveOverviewDashboard } from './overview-decks'
export function ResourceScreen({
  screen,
  user,
  simulatedPeriod,
  onSetSimulatedPeriod,
  onNavigate,
}: {
  screen: AcademicScreen
  user: BackendUser
  simulatedPeriod: number | null
  onSetSimulatedPeriod: (p: number | null) => void
  onNavigate: (s: AcademicScreen) => void
}) {
  const [selectedDept, setSelectedDept] = useState(user.departmentId || 'CSE')
  const [selectedSem, setSelectedSem] = useState('SEM_5')
  const [selectedSec, setSelectedSec] = useState('A')
  const [inspectedFaculty, setInspectedFaculty] = useState<{ id: string; name: string } | null>(null)
  const [bookingPrefill, setBookingPrefill] = useState<{
    screenOverride?: AcademicScreen
    values: Record<string, string>
  } | null>(null)

  useEffect(() => {
    const handleDeptSelect = (e: any) => {
      if (e.detail?.department) {
        setSelectedDept(e.detail.department)
      }
    }
    window.addEventListener('gmritdu:select-dept', handleDeptSelect)
    return () => window.removeEventListener('gmritdu:select-dept', handleDeptSelect)
  }, [])

  const baseClockState = useMemo(() => getScheduleState(new Date()), [])
  const clockState = useMemo<ScheduleState>(() => {
    if (simulatedPeriod === null) return baseClockState
    const bell = bellSchedule.find((b) => b.period === simulatedPeriod && b.type === 'period')
    const activeDay = baseClockState.day === 'SUNDAY' ? 'MONDAY' : baseClockState.day
    return {
      ...baseClockState,
      day: activeDay,
      period: simulatedPeriod,
      label: bell?.label || `Period ${simulatedPeriod}`,
      startsAt: bell?.startsAt || baseClockState.startsAt,
      endsAt: bell?.endsAt || baseClockState.endsAt,
      type: 'period',
    }
  }, [baseClockState, simulatedPeriod])

  const activeEndpoint = getAcademicEndpoint(screen, user, clockState)

  const resource = useLiveResource<unknown>(activeEndpoint)
  const normalized = useMemo(() => (resource.data ? normalizeAcademicResponse(resource.data) : null), [resource.data])

  const disruptionEndpoint = `/api/v1/events/check-date?date=${new Date().toLocaleDateString('en-CA')}&department=${encodeURIComponent(
    selectedDept
  )}&semester=${encodeURIComponent(selectedSem)}`

  const disruptionResource = useLiveResource<{
    success: boolean
    data: {
      isRegularDay: boolean
      eventType: string
      title: string
      affectsTimetable: boolean
      bannerMessage: string
    }
  }>(disruptionEndpoint)

  const disruption = disruptionResource.data?.data

  const [modalOpen, setModalOpen] = useState(false)
  const canMutate =
    Boolean((mutationContracts[screen] || screen === 'users') && mutateRoles[screen]?.includes(user.role)) &&
    !(screen === 'feedback' && !['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN'].includes(user.role))

  const openPrefilledBooking = (
    targetId: string,
    day?: string,
    period?: number,
    duration: number = 1,
    labId?: string | null,
    screenOverride?: AcademicScreen,
    bookingDateOverride?: string
  ) => {
    const targetScreen = screenOverride || (screen === 'labs' ? 'labs' : 'availability')
    const activeDay = day || (clockState.day === 'SUNDAY' ? 'MONDAY' : clockState.day)
    const activePeriod = period || clockState.period || 1
    const bookingDate = bookingDateOverride || nextDateForDay(activeDay)
    if (targetScreen === 'labs') {
      let studentCohortTag = user.sectionId || `${user.departmentId || 'CSE'}-SEM_3-A`
      if (user.role === 'STUDENT' && typeof window !== 'undefined') {
        try {
          const saved = window.sessionStorage.getItem(`gmritdu:student_cohort:${user.userId}`)
          if (saved) {
            const c = JSON.parse(saved)
            if (c?.dept && c?.semester && c?.section) {
              studentCohortTag = `${c.dept}-${c.semester}-${c.section}`
            }
          }
        } catch {
          // Ignore
        }
      }
      const defaultRequester =
        user.role === 'STUDENT'
          ? user.rollNumber && user.rollNumber !== user.pnr
            ? `${user.fullName} (${user.rollNumber} · ${studentCohortTag})`
            : `${studentCohortTag} Student`
          : user.fullName || ''
      setBookingPrefill({
        screenOverride: 'labs',
        values: {
          laboratoryId: labId || targetId,
          booking_date: bookingDate,
          day_of_week: activeDay,
          period_index: String(activePeriod),
          duration_periods: String(duration || 1),
          booking_type: 'WORKSHOP',
          coordinator_name: defaultRequester,
        },
      })
    } else {
      setBookingPrefill({
        screenOverride: 'availability',
        values: {
          facilityId: targetId,
          bookingDate,
          dayOfWeek: activeDay,
          periodIndex: String(activePeriod),
          duration: String(duration || 1),
          coordinatorName: user.fullName || '',
        },
      })
    }
    setModalOpen(true)
  }

  const isStudentView = user.role === 'STUDENT'
  const stuDept = user.departmentId || 'CSE'
  const headerInfo =
    screen === 'bookings' && isStudentView
      ? {
          kicker: `${stuDept} Student Portal · Lab Requests`,
          title: 'Department Student Lab Requests',
          subtitle: 'Submit laboratory requests with your Name/Roll No & Section, and track HOD approvals across sessions',
          action: 'Book a Laboratory',
        }
      : screen === 'bookings' && ['TEACHING_STAFF', 'COORDINATOR', 'NON_TEACHING_STAFF'].includes(user.role)
        ? {
            kicker: 'Laboratory Reservations',
            title: user.role === 'NON_TEACHING_STAFF' ? 'Upcoming Lab Reservations & History' : 'My Laboratory Booking Requests',
            subtitle: 'View and manage your laboratory reservations and status updates',
            action: 'Book a Laboratory',
          }
        : screen === 'labs' && isStudentView
          ? {
              kicker: `${stuDept} Student Portal · Laboratory Hub`,
              title: 'Department Laboratory & Practicals Hub',
              subtitle: 'Real-time department laboratory availability, schedule finder, and period-wise booking requests',
              action: 'Book a Laboratory',
            }
          : screen === 'overview' && isStudentView
            ? {
                kicker: `${stuDept} Student Portal`,
                title: 'Department & Year Student Dashboard',
                subtitle: 'Common Year & Section timetable, live section status, available laboratories, and booking requests',
                action: screenCopy[screen].action,
              }
            : screen === 'my_timetable' && isStudentView
              ? {
                  kicker: `${stuDept} Student Portal · Timetables`,
                  title: 'Year & Section Timetable',
                  subtitle: 'View weekly theory & lab classes across all years and sections in your department',
                  action: screenCopy[screen].action,
                }
              : screen === 'faculty_navigator' && isStudentView
                ? {
                    kicker: `${stuDept} Student Portal · Faculty Lookup`,
                    title: 'Department Faculty Navigator',
                    subtitle: 'Check period-wise faculty teaching assignments, rooms, and free instructors across years',
                    action: screenCopy[screen].action,
                  }
                : screen === 'my_timetable' && user.role === 'NON_TEACHING_STAFF'
                  ? {
                      kicker: `${user.departmentId || 'Department'} Lab In-Charge`,
                      title: 'Assigned Laboratory Timetable',
                      subtitle: 'Weekly practical classes, assigned faculty & sections, and booked lab sessions per laboratory',
                      action: 'Refresh',
                    }
                  : screen === 'timetable'
                    ? {
                        kicker: 'Academic Timetable Governance',
                        title: 'Timetable Editor (Section · Faculty · Lab)',
                        subtitle: 'Add, alter, or remove timetable slots cleanly by Class Section, Faculty Member, or Particular Laboratory',
                        action: 'Assign Timetable Slot',
                      }
                    : {
                        kicker: 'Institutional Operations',
                        title: screenCopy[screen].title,
                        subtitle: screenCopy[screen].subtitle,
                        action: screenCopy[screen].action,
                      }

  return (
    <div key={screen} className="space-y-3.5 sm:space-y-4 view-enter">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="text-[11px] font-semibold text-[#08747c] dark:text-[#55d6dc] tracking-wide uppercase">
            {headerInfo.kicker}
          </span>
          <h1 className="mt-0.5 text-xl sm:text-2xl font-bold tracking-tight text-[#003135] dark:text-[#55d6dc]">
            {headerInfo.title}
          </h1>
          <p className="mt-0.5 text-xs text-[#647376] dark:text-[#8ea5a3] max-w-2xl">{headerInfo.subtitle}</p>
        </div>

        {canMutate && (
          <button
            onClick={() => {
              if (screen === 'users') {
                window.dispatchEvent(new Event('gmritdu:open-add-user'))
              } else if (screen === 'labs' || screen === 'bookings') {
                openPrefilledBooking('', undefined, undefined, 1, undefined, 'labs')
              } else {
                setBookingPrefill(null)
                setModalOpen(true)
              }
            }}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#024950] px-3.5 text-xs font-semibold text-white shadow-xs hover:bg-[#003135] active:scale-98 transition shrink-0 cursor-pointer"
          >
            <Plus size={15} />
            {headerInfo.action}
          </button>
        )}
      </div>

      {disruption?.affectsTimetable && (
        <div className="flex items-start gap-3 rounded-xl border border-[#e4c78d] bg-[#fff8e8] dark:border-[#52411e] dark:bg-[#2b200b] p-4 text-[#654819] dark:text-[#f3bf67]">
          <ShieldAlert size={22} className="shrink-0 text-[#b57a1e] mt-0.5" />
          <div>
            <strong className="block text-xs font-bold text-[#654819] dark:text-[#f3bf67]">
              Academic Calendar Alert: {disruption.title || 'Schedule Disruption'}
            </strong>
            <p className="mt-1 text-xs text-[#7e5d26] dark:text-[#e0af53] leading-relaxed">
              {disruption.bannerMessage || 'Regular timetable classes are suspended for institutional examination schedules.'}
            </p>
          </div>
        </div>
      )}

      <ConnectionStatusBanner
        endpoint={activeEndpoint}
        error={resource.error}
        offline={resource.offline}
        stale={resource.stale}
        updatedAt={resource.updatedAt}
        retry={resource.retry}
      />

      {['availability'].includes(screen) && (
        <OperatingBellSimulatorRail
          currentPeriod={baseClockState.period}
          simulatedPeriod={simulatedPeriod}
          onSelectPeriod={onSetSimulatedPeriod}
        />
      )}

      {screen === 'overview' ? (
        <RoleAdaptiveOverviewDashboard
          user={user}
          clockState={clockState}
          simulatedPeriod={simulatedPeriod}
          onSetSimulatedPeriod={onSetSimulatedPeriod}
          onNavigate={onNavigate}
          onInspectFaculty={(id, name) => setInspectedFaculty({ id, name })}
          onBookLabSlot={(roomId, day, p, lid) => openPrefilledBooking(roomId, day, p, 1, lid, 'availability')}
        />
      ) : resource.loading && !resource.data ? (
        <LoadingSkeleton />
      ) : screen === 'my_timetable' ? (
        user.role === 'STUDENT' ? (
          <StudentAcademicView user={user} clockState={clockState} onNavigate={onNavigate} />
        ) : user.role === 'NON_TEACHING_STAFF' ? (
          <LabTimetableView user={user} clockState={clockState} onNavigate={onNavigate} />
        ) : (
          <FacultyScheduleView user={user} clockState={clockState} />
        )
      ) : screen === 'timetable' ? (
        <LiveTimetableStudioView
          user={user}
          clockState={clockState}
          onNavigate={onNavigate}
          onAddSlot={(prefill) => {
            setBookingPrefill({ screenOverride: 'timetable', values: prefill })
            setModalOpen(true)
          }}
        />
      ) : screen === 'faculty_navigator' ? (
        <FacultyNavigatorView user={user} clockState={clockState} />
      ) : screen === 'notifications' ? (
        <NotificationsScreenView user={user} onNavigate={onNavigate} />
      ) : screen === 'availability' ? (
        <FacilityAvailabilityHub
          user={user}
          clockState={clockState}
          onNavigate={onNavigate}
          onOpenBooking={(fid, day, p, dur, lid) => openPrefilledBooking(fid, day, p, dur, lid, 'availability')}
        />
      ) : screen === 'labs' ? (
        <LaboratoriesRegisterView
          user={user}
          clockState={clockState}
          records={normalized?.data ?? []}
          onNavigate={onNavigate}
          onOpenBooking={(labId, day, p, dur, bDate) => openPrefilledBooking(labId, day, p, dur ?? 1, labId, 'labs', bDate)}
        />
      ) : screen === 'people' ? (
        <FacultyDirectoryTableView
          records={normalized?.data ?? []}
          user={user}
          clockState={clockState}
          onInspectFaculty={(id, name) => setInspectedFaculty({ id, name })}
        />
      ) : screen === 'bookings' || screen === 'approvals' ? (
        <LabBookingsTableView
          records={normalized?.data ?? []}
          user={user}
          onRefresh={() => resource.retry()}
        />
      ) : screen === 'substitutions' ? (
        <SubstitutionsWorkflowView
          records={normalized?.data ?? []}
          user={user}
          onRefresh={() => resource.retry()}
        />
      ) : screen === 'departments' ? (
        <DepartmentsDirectoryView
          records={normalized?.data ?? []}
          user={user}
          onSelectDept={(deptId) => {
            setSelectedDept(deptId)
            onNavigate('availability')
          }}
          onNavigate={onNavigate}
        />
      ) : screen === 'calendar' ? (
        <AcademicCalendarTableView
          records={normalized?.data ?? []}
          user={user}
        />
      ) : screen === 'users' ? (
        <UsersDirectoryTableView
          records={normalized?.data ?? []}
          user={user}
        />
      ) : screen === 'feedback' ? (
        ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN'].includes(user.role) ? (
          <FeedbackLogsTableView
            records={normalized?.data ?? []}
            user={user}
          />
        ) : (
          <SubmitOnlyFeedbackView user={user} />
        )
      ) : screen === 'recommendations' ? (
        <RecommendationsTableView
          user={user}
          clockState={clockState}
          onInspectFaculty={(id, name) => setInspectedFaculty({ id, name })}
          onBookVacantSlot={(fid, day, p, lid) => openPrefilledBooking(fid, day, p, 1, lid, 'availability')}
          onAssignSubstitute={(staffId, day, p) => {
            setBookingPrefill({
              screenOverride: 'substitutions',
              values: {
                substitute_faculty_id: staffId,
                day_of_week: day,
                period_index: String(p),
                leave_date: nextDateForDay(day),
              },
            })
            setModalOpen(true)
          }}
        />
      ) : screen === 'ingestion' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-4">
            <TimetableIngestionHeader
              user={user}
              onRefresh={() => resource.retry()}
              onOpenSlotModal={() => {
                setBookingPrefill({ screenOverride: 'timetable', values: {} })
                setModalOpen(true)
              }}
            />
          </div>
          <div className="lg:col-span-8">
            <IngestionAuditStagingTableView
              records={normalized?.data ?? []}
              user={user}
              onRefresh={() => resource.retry()}
            />
          </div>
        </div>
      ) : screen === 'telemetry' ? (
        <SystemHealthAuditTableView
          records={normalized?.data ?? []}
          user={user}
        />
      ) : (
        <>
          {normalized?.metrics && <MetricCardsGrid metrics={normalized.metrics} />}
          <GenericRecordGrid
            records={normalized?.data ?? []}
            screen={screen}
            user={user}
            onInspectFaculty={(id, name) => setInspectedFaculty({ id, name })}
            onSelectDept={(deptId) => {
              setSelectedDept(deptId)
              onNavigate('availability')
            }}
          />
        </>
      )}

      {modalOpen && (
        <ContinuousLabBookingDialog
          screen={bookingPrefill?.screenOverride || screen}
          user={user}
          initialValues={bookingPrefill?.values || null}
          onClose={() => {
            setModalOpen(false)
            setBookingPrefill(null)
          }}
        />
      )}

      {inspectedFaculty && (
        <FacultyScheduleModal
          staffId={inspectedFaculty.id}
          facultyName={inspectedFaculty.name}
          onClose={() => setInspectedFaculty(null)}
        />
      )}
    </div>
  )
}

/* =========================================================================
   MUTATION & CONTINUOUS LAB BOOKING DIALOG
   ========================================================================= */

export type SourceOption = { value: string; label: string }

export type SectionRow = {
  section_id: string
  department_id: string
  semester_id: string
  section_name: string
  student_count?: number
}

export const BOOLEAN_FIELDS = new Set(['is_laboratory', 'is_continuous', 'affects_schedule'])
export const NUMERIC_FIELDS = new Set(['rating', 'period_index', 'duration_periods', 'periodIndex', 'duration', 'expectedAttendees', 'capacity'])

export function ContinuousLabBookingDialog({
  screen,
  user,
  initialValues,
  onClose,
}: {
  screen: AcademicScreen
  user: BackendUser
  initialValues?: Record<string, string> | null
  onClose: () => void
}) {
  const [submitting, setSubmitting] = useState(false)
  const [resultMsg, setResultMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [values, setValues] = useState<Record<string, string>>(() => ({ ...(initialValues || {}) }))

  const contract = mutationContracts[screen]
  const fields = contract?.fields ?? []
  const needs = (source: MutationFieldSource) => fields.some((f) => f.source === source)

  // Role-scoped governance: an executive Dean spans a whole school, an HOD /
  // coordinator / faculty member is bound to a single department, Super Admin is
  // unrestricted. Every identifier dropdown respects this scope.
  const school = user.role === 'DEAN' ? user.schoolId || null : null
  const scopedDept = ['DEPT_ADMIN', 'COORDINATOR', 'TEACHING_STAFF'].includes(user.role)
    ? user.departmentId
    : null
  const staffQuery = school
    ? `?school=${encodeURIComponent(school)}`
    : scopedDept
      ? `?department=${encodeURIComponent(scopedDept)}`
      : ''

  const departmentsRes = useLiveResource<{ data: Array<{ department_id: string; name: string }> }>(
    needs('departments') || user.role === 'DEAN'
      ? `/api/v1/departments${school ? `?school=${encodeURIComponent(school)}` : ''}`
      : null,
  )
  const sectionsRes = useLiveResource<{ data: SectionRow[] }>(
    needs('sections') ? '/api/v1/timetables/sections' : null,
  )
  const facultyRes = useLiveResource<{
    data: Array<{ staff_id: string; full_name: string; designation?: string; department_id?: string }>
  }>(needs('faculty') ? `/api/v1/staff${staffQuery}` : null)
  const roomsRes = useLiveResource<{
    data: {
      rooms: Array<{
        room_id: string
        department_id: string
        room_number?: string
        room_type?: string
        capacity?: number
      }>
    }
  }>(needs('rooms') ? `/api/v1/timetables/hierarchy${school ? `?school=${encodeURIComponent(school)}` : ''}` : null)
  const labsRes = useLiveResource<{
    data: Array<{ lab_id: string; name: string; department_id: string; capacity: number; room_id: string; incharge_name?: string }>
  }>(
    needs('laboratories')
      ? `/api/v1/laboratories?scope=ALL${school ? `&school=${encodeURIComponent(school)}` : ''}`
      : null,
  )
  const bookingsRes = useLiveResource<{ data: Array<{ booking_id: string; title: string; status?: string }> }>(
    needs('bookings') ? '/api/v1/laboratories/pending-requests' : null,
  )
  const usersRes = useLiveResource<{
    data: Array<{ user_id: string; full_name: string; email: string; role: string; department_id?: string }>
  }>(needs('users') ? '/api/v1/admin/users' : null)

  const sections = sectionsRes.data?.data ?? []
  const selectedSection = sections.find((s) => s.section_id === values.section_id) ?? null
  const sectionDept = selectedSection?.department_id
  const sectionSem = selectedSection?.semester_id

  const versionsRes = useLiveResource<{
    data: Array<{ version_id: string; department_id: string; academic_session?: string; status?: string }>
  }>(
    needs('versions') && sectionDept
      ? `/api/v1/timetables/versions?department=${encodeURIComponent(sectionDept)}`
      : null,
  )
  const subjectsRes = useLiveResource<{
    data: Array<{ subject_id: string; subject_code: string; subject_name: string }>
  }>(
    needs('subjects') && sectionDept && sectionSem
      ? `/api/v1/timetables/subjects?department=${encodeURIComponent(sectionDept)}&semester=${encodeURIComponent(
          sectionSem,
        )}`
      : null,
  )
  const slotsRes = useLiveResource<{
    data: {
      slots?: Array<{
        slot_id: string
        day_of_week: string
        period_index: number
        subject_name: string
        faculty_id?: string
        faculty_name: string
      }>
    }
  }>(
    needs('slots') && selectedSection
      ? `/api/v1/timetables/section?department=${encodeURIComponent(sectionDept!)}&semester=${encodeURIComponent(
          sectionSem!,
        )}&section=${encodeURIComponent(selectedSection.section_name)}`
      : null,
  )

  const isLabBookingFlow = screen === 'labs' || screen === 'bookings'
  const selectedLabId = values.laboratoryId || values.lab_id || ''
  const selectedBookingDate = values.booking_date || new Date().toLocaleDateString('en-CA')
  const selectedBookingDay = values.day_of_week || 'MONDAY'
  const selectedBookingPeriod = values.period_index || '1'

  const selectedBookingDuration = values.duration_periods || '1'

  const selectedLabMeta = useMemo(
    () => (labsRes.data?.data ?? []).find((l) => l.lab_id === selectedLabId) ?? null,
    [labsRes.data, selectedLabId]
  )

  const bookingSlotAvailRes = useLiveResource<{
    data: { facilities?: any[] }
  }>(
    isLabBookingFlow && selectedLabId
      ? `/api/v1/availability?type=LABORATORY&date=${encodeURIComponent(selectedBookingDate)}&day=${encodeURIComponent(selectedBookingDay)}&period=${encodeURIComponent(selectedBookingPeriod)}&duration=${encodeURIComponent(selectedBookingDuration)}`
      : null,
  )

  const bookingFacNavRes = useLiveResource<{
    data: {
      dayOfWeek?: string
      periodIndex?: number | null
      scheduleEntries?: Array<{ faculty_name: string; subject_code: string; subject_name: string; section_name?: string; is_substituted?: boolean; assigned_laboratory?: string | null }>
      availableFaculty?: Array<{ full_name: string; designation?: string; department_id?: string }>
    }
  }>(
    isLabBookingFlow && selectedLabId
      ? `/api/v1/timetables/faculty-navigator?day=${encodeURIComponent(selectedBookingDay)}&period=${encodeURIComponent(selectedBookingPeriod)}&department=${encodeURIComponent(selectedLabMeta?.department_id || user.departmentId || 'CSE')}`
      : null,
  )

  const allowedDepts = useMemo(() => {
    if (scopedDept) return new Set([scopedDept])
    if (user.role === 'DEAN') {
      const ids = departmentsRes.data?.data?.map((d) => d.department_id) ?? []
      return ids.length ? new Set(ids) : null
    }
    return null
  }, [scopedDept, user.role, departmentsRes.data])

  const inScope = (dept?: string | null) => !allowedDepts || (dept ? allowedDepts.has(dept) : true)

  const selectedLabLiveStatus = useMemo(() => {
    if (!selectedLabId) return null
    const list = bookingSlotAvailRes.data?.data?.facilities || []
    return list.find((f) => String(f.lab_id || f.facility_id || '') === selectedLabId) || null
  }, [bookingSlotAvailRes.data, selectedLabId])

  const isSlotBlocked =
    isLabBookingFlow &&
    Boolean(selectedLabLiveStatus) &&
    ['OCCUPIED', 'UNAVAILABLE', 'UNDER_MAINTENANCE', 'EVENT'].includes(String(selectedLabLiveStatus?.status || '').toUpperCase())

  // Date fields need a concrete value on mount so the payload is never empty;
  // prefilled values (e.g. from Master Weekly Schedule click) always take precedence.
  useEffect(() => {
    const seeded: Record<string, string> = {}
    for (const f of fields) {
      if (f.type === 'date') seeded[f.name] = new Date().toLocaleDateString('en-CA')
    }
    if (screen === 'calendar' && scopedDept) {
      seeded.department_id = scopedDept
    }
    if (screen === 'timetable') {
      seeded.is_laboratory = 'false'
    } else if (screen === 'labs' || screen === 'bookings') {
      const todayIso = new Date().toLocaleDateString('en-CA')
      const dayIdx = new Date(`${todayIso}T12:00:00`).getDay()
      const days = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY']
      seeded.booking_date = todayIso
      seeded.day_of_week = dayIdx === 0 ? 'MONDAY' : (days[dayIdx] || 'MONDAY')
      seeded.period_index = '1'
      seeded.duration_periods = '1'
      seeded.booking_type = 'WORKSHOP'
    }
    setValues((prev) => ({ ...seeded, ...prev, ...(initialValues || {}) }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, initialValues, scopedDept])

  if (!contract) return null

  const sourceLoading = (source: MutationFieldSource) => {
    switch (source) {
      case 'departments':
        return departmentsRes.loading
      case 'sections':
        return sectionsRes.loading
      case 'versions':
        return versionsRes.loading
      case 'subjects':
        return subjectsRes.loading
      case 'faculty':
        return facultyRes.loading
      case 'rooms':
        return roomsRes.loading
      case 'laboratories':
        return labsRes.loading
      case 'bookings':
        return bookingsRes.loading
      case 'slots':
        return slotsRes.loading
      case 'users':
        return usersRes.loading
    }
  }

  const buildOptions = (source: MutationFieldSource): SourceOption[] => {
    switch (source) {
      case 'departments':
        return (departmentsRes.data?.data ?? [])
          .filter((d) => inScope(d.department_id))
          .map((d) => ({
            value: d.department_id,
            label: `${d.department_id} — ${d.name}`,
          }))
      case 'sections':
        return sections
          .filter((s) => inScope(s.department_id))
          .map((s) => ({
            value: s.section_id,
            label: `${s.department_id} · ${s.semester_id.replace('SEM_', 'Sem ')} · Section ${s.section_name}`,
          }))
      case 'versions':
        return (versionsRes.data?.data ?? []).map((v) => ({
          value: v.version_id,
          label: `${v.version_id}${v.status ? ` — ${v.status}` : ''}${
            v.academic_session ? ` (${v.academic_session})` : ''
          }`,
        }))
      case 'subjects':
        return (subjectsRes.data?.data ?? []).map((s) => ({
          value: s.subject_id,
          label: `${s.subject_code} — ${s.subject_name}`,
        }))
      case 'faculty':
        return (facultyRes.data?.data ?? [])
          .filter((f) => {
            if (!inScope(f.department_id)) return false
            if (screen === 'substitutions') {
              const selfId = user.pnr && f.staff_id === user.pnr
              const selfEmail = user.email && String((f as any).official_email || '').toLowerCase() === user.email.toLowerCase()
              if (selfId || selfEmail) return false
            }
            return true
          })
          .map((f) => ({
            value: f.staff_id,
            label: `${f.full_name}${f.designation ? ` · ${f.designation}` : ''}${
              f.department_id ? ` (${f.department_id})` : ''
            }`,
          }))
      case 'rooms':
        return (roomsRes.data?.data?.rooms ?? [])
          .filter(
            (r) =>
              screen === 'availability' ||
              r.room_id === values.facilityId ||
              r.room_id === values.room_id ||
              (inScope(r.department_id) && (!sectionDept || r.department_id === sectionDept))
          )
          .map((r) => ({
            value: r.room_id,
            label: `${r.room_number || r.room_id}${r.room_type ? ` · ${r.room_type}` : ''}${
              r.department_id ? ` (${r.department_id})` : ''
            }${r.capacity ? ` · ${r.capacity} seats` : ''}`,
          }))
      case 'laboratories':
        return (labsRes.data?.data ?? [])
          .filter(
            (l) =>
              screen === 'labs' ||
              l.lab_id === values.laboratoryId ||
              l.lab_id === values.lab_id ||
              (inScope(l.department_id) && (!sectionDept || l.department_id === sectionDept))
          )
          .map((l) => ({
            value: l.lab_id,
            label: `${l.name} (${l.department_id} · ${l.room_id} · ${l.capacity} seats)`,
          }))
      case 'bookings':
        return (bookingsRes.data?.data ?? []).map((b) => ({
          value: b.booking_id,
          label: `${b.title}${b.status ? ` — ${b.status}` : ''}`,
        }))
      case 'slots': {
        const rawSlots = slotsRes.data?.data?.slots ?? []
        const filteredSlots =
          user.role === 'TEACHING_STAFF'
            ? rawSlots.filter(
                (s) =>
                  (user.pnr && s.faculty_id && s.faculty_id === user.pnr) ||
                  (user.fullName && s.faculty_name?.toLowerCase() === user.fullName.toLowerCase())
              )
            : rawSlots
        return filteredSlots.map((s) => ({
          value: s.slot_id,
          label: `${s.day_of_week} Period ${s.period_index} — ${s.subject_name} (${s.faculty_name})`,
        }))
      }
      case 'users':
        return (usersRes.data?.data ?? []).map((u) => ({
          value: u.user_id,
          label: `${u.full_name} · ${u.role}${u.department_id ? ` (${u.department_id})` : ''}`,
        }))
    }
  }

  const setFieldValue = (name: string, value: string) => {
    setValues((prev) => {
      const next = { ...prev, [name]: value }
      if ((name === 'booking_date' || name === 'bookingDate' || name === 'leaveDate') && value) {
        const dt = new Date(`${value}T12:00:00`)
        if (!Number.isNaN(dt.getTime())) {
          const days = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY']
          const derived = days[dt.getDay()]
          const safeDay = !derived || derived === 'SUNDAY' ? 'MONDAY' : derived
          if (fields.some((f) => f.name === 'day_of_week')) next.day_of_week = safeDay
          if (fields.some((f) => f.name === 'dayOfWeek')) next.dayOfWeek = safeDay
        }
      }
      // Auto-sync laboratory selection with room_id & is_laboratory on Timetable Slot Authoring
      if (screen === 'timetable' && name === 'lab_id' && value) {
        next.is_laboratory = 'true'
        const matchedLab = (labsRes.data?.data ?? []).find((l) => l.lab_id === value)
        if (matchedLab?.room_id) {
          next.room_id = matchedLab.room_id
        }
      }
      if (screen === 'timetable' && name === 'is_laboratory' && value === 'false') {
        delete next.lab_id
      }
      // Any dependent field must be re-selected when its parent changes,
      // while preserving prefilled laboratory/room selections in the same department.
      const newSec = name === 'section_id' ? sections.find((s) => s.section_id === value) : null
      for (const f of fields) {
        if (f.dependsOn === name) {
          if (f.name === 'lab_id' && next.lab_id) {
            const matchedLab = (labsRes.data?.data ?? []).find((l) => l.lab_id === next.lab_id)
            if (matchedLab && (!newSec || matchedLab.department_id === newSec.department_id)) continue
          }
          delete next[f.name]
        }
      }
      return next
    })
  }

  async function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!contract) return
    setSubmitting(true)
    setResultMsg(null)

    const payload: Record<string, any> = {}
    fields.forEach((f) => {
      const raw = values[f.name]
      if (raw === undefined || raw === null || raw === '') return
      if (BOOLEAN_FIELDS.has(f.name)) payload[f.name] = raw === 'true'
      else if (f.type === 'number' || NUMERIC_FIELDS.has(f.name)) payload[f.name] = Number(raw)
      else payload[f.name] = String(raw).trim()
    })

    // Timetable slots persist an explicit clock window; derive it from the bell
    // schedule so the operator only needs to pick the period.
    if (payload.period_index && (!payload.start_time || !payload.end_time)) {
      const bell = bellSchedule.find((b) => b.period === Number(payload.period_index) && b.type === 'period')
      if (bell) {
        payload.start_time = bell.startsAt
        payload.end_time = bell.endsAt
      }
    }
    if (payload.is_laboratory === false) payload.lab_id = null

    let requestPath = contract.path
    Object.keys(payload).forEach((k) => {
      const marker = `:${k}`
      if (requestPath.includes(marker)) {
        requestPath = requestPath.replace(marker, encodeURIComponent(payload[k]))
        delete payload[k]
      }
    })

    try {
      const res = await mutateAcademicEndpoint(requestPath, contract.method, payload)
      const msg = res?.message || 'Institutional request submitted and registered successfully.'
      setResultMsg({
        type: 'success',
        text: msg,
      })
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: msg, type: 'success' },
      }))
      window.dispatchEvent(new Event('gmritdu:data-change'))
      onClose()
    } catch (err) {
      setResultMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to submit request.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
      <div className={FORM_MODAL_SCRIM_CLASS} onClick={onClose} />

      <section className={`${FORM_MODAL_PANEL_CLASS} max-w-2xl`}>
        <header className={FORM_MODAL_HEADER_CLASS}>
          <div>
            <span className="font-mono text-[10px] font-semibold text-[#08747c] dark:text-[#38e0d2] uppercase">
              {screenCopy[screen].title}
            </span>
            <h2 className="text-base sm:text-lg font-bold text-[#003135] dark:text-[#f4f9fb]">{screenCopy[screen].action}</h2>
          </div>
          <button type="button" autoFocus onClick={onClose} aria-label="Close modal" className={FORM_MODAL_CLOSE_CLASS}>
            <X size={18} />
          </button>
        </header>

        <form onSubmit={handleFormSubmit} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {isLabBookingFlow && (
            <div className="space-y-3">
              {/* Guided Step Indicator */}
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-[#f7fbfb] dark:bg-[#042024] px-3 py-2 text-[10px] font-bold">
                {[
                  { label: '1. Select Lab', done: Boolean(selectedLabId) },
                  { label: '2. Date & Period', done: Boolean(values.booking_date && values.period_index) },
                  { label: '3. Faculty Check', done: Boolean(selectedLabId && bookingFacNavRes.data?.data) },
                  { label: '4. Purpose', done: Boolean((values.title || '').trim()) },
                  { label: '5. Submit', done: false },
                ].map((step, idx) => (
                  <span
                    key={step.label}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                      step.done
                        ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                        : 'bg-white dark:bg-[#062327] text-[#526164] dark:text-[#8ea5a3] border border-[#dce4e3] dark:border-[#124349]'
                    }`}
                  >
                    {idx > 0 && <span className="sr-only">Step</span>}
                    {step.label}
                  </span>
                ))}
              </div>

              {/* Live Availability & Faculty Navigator Panel */}
              {selectedLabId && (
                <div className="rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] p-3 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-[#003135] dark:text-[#e0f2fe]">
                        {selectedLabMeta ? `${selectedLabMeta.name} (${selectedLabMeta.capacity} seats)` : selectedLabId}
                      </span>
                      <span className="block text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                        {selectedBookingDate} · {selectedBookingDay} · Period P{selectedBookingPeriod}
                      </span>
                    </div>
                    {selectedLabLiveStatus && (
                      <span
                        className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded ${
                          String(selectedLabLiveStatus.status).toUpperCase() === 'AVAILABLE'
                            ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                            : String(selectedLabLiveStatus.status).toUpperCase() === 'PENDING_APPROVAL'
                              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                              : 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                        }`}
                      >
                        {String(selectedLabLiveStatus.status || 'AVAILABLE').replaceAll('_', ' ')}
                      </span>
                    )}
                  </div>

                  {isSlotBlocked && (
                    <div className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 px-2.5 py-1.5 text-[11px] font-medium text-red-700 dark:text-red-300">
                      {selectedLabLiveStatus?.session ? (
                        <>
                          Regular timetable hour active ({selectedLabLiveStatus.session.subject_code} — {selectedLabLiveStatus.session.subject_name} · {selectedLabLiveStatus.session.cohort_label || selectedLabLiveStatus.session.section_name} · {selectedLabLiveStatus.session.faculty_name}). Regular timetable hours cannot be booked.
                        </>
                      ) : selectedLabLiveStatus?.event ? (
                        <>
                          Laboratory already booked ({selectedLabLiveStatus.event.title}) at {selectedBookingDay} Period P{selectedBookingPeriod} on {selectedBookingDate}. Choose another period, date, or lab.
                        </>
                      ) : (
                        <>
                          This laboratory is unavailable at {selectedBookingDay} Period P{selectedBookingPeriod} on {selectedBookingDate} ({String(selectedLabLiveStatus?.status || '').replaceAll('_', ' ')}). Choose another period, date, or lab.
                        </>
                      )}
                    </div>
                  )}

                  {bookingFacNavRes.data?.data && (
                    <div className="pt-1.5 border-t border-[#edf2f1] dark:border-[#124349] text-[11px] text-[#526164] dark:text-[#9cb8b5] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <strong>In-Charge:</strong> {selectedLabMeta?.incharge_name || `${selectedLabMeta?.department_id || 'Department'} Lab Custodian`}
                      </span>
                      <span>
                        <strong>Faculty Available P{selectedBookingPeriod}:</strong>{' '}
                        {bookingFacNavRes.data.data.availableFaculty?.length ?? 0} free ·{' '}
                        {bookingFacNavRes.data.data.scheduleEntries?.length ?? 0} teaching
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {initialValues && Object.keys(initialValues).length > 0 && (
            <div className="rounded-xl border border-[#c3e2df] dark:border-[#2e4656] bg-[#eef8f7] dark:bg-[#1f3240] px-3.5 py-2.5 text-xs text-[#003135] dark:text-[#38e0d2] flex items-center gap-2">
              <CheckCircle2 size={15} className="shrink-0 text-[#08747c] dark:text-[#38e0d2]" />
              <span>
                <strong>Slot Prefilled:</strong> Facility, Day, Period &amp; Date have been automatically populated from your selected slot. Add a purpose/title and submit.
              </span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((field) => {
              const isLiveSelect = Boolean(field.source)
              const isSectionCascade = field.source === 'sections'
              const isSelect = isLiveSelect || field.type === 'select'
              const isPeriodField = field.name === 'period_index' || field.name === 'periodIndex'
              const options: SourceOption[] = isLiveSelect && !isSectionCascade
                ? buildOptions(field.source as MutationFieldSource)
                : (field.options ?? []).map((opt) => {
                    if (isPeriodField) {
                      const pNum = Number(opt)
                      const bell = bellSchedule.find((b) => b.period === pNum && b.type === 'period')
                      return {
                        value: opt,
                        label: `Period ${opt}${bell ? ` (${bell.startsAt}–${bell.endsAt})` : ''}`,
                      }
                    }
                    return {
                      value: opt,
                      label: opt === 'true' ? 'Yes' : opt === 'false' ? 'No' : opt.replaceAll('_', ' '),
                    }
                  })
              const loading = isLiveSelect ? sourceLoading(field.source as MutationFieldSource) : false
              const wide = field.type === 'textarea' || isLiveSelect
              const isCalendarDeptField = screen === 'calendar' && field.name === 'department_id'
              const isRequired = Boolean(field.required || (isCalendarDeptField && user.role === 'DEAN'))
              const isDeptLocked = isCalendarDeptField && Boolean(scopedDept)
              const resolvedLabel = isCalendarDeptField
                ? (user.role === 'SUPER_ADMIN'
                    ? 'Department Scope (optional — leave blank for Campus Wide)'
                    : 'Target Department Scope')
                : field.label

              return (
                <div key={field.name} className={wide ? 'sm:col-span-2' : ''}>
                  <label className={FORM_LABEL_CLASS}>
                    {resolvedLabel} {isRequired && '*'}
                  </label>

                  {isSectionCascade ? (
                    <SectionCohortCascadePicker
                      sections={sections}
                      value={values[field.name] ?? ''}
                      onChange={(secId) => setFieldValue(field.name, secId)}
                      lockedDept={scopedDept}
                      allowedDepts={allowedDepts}
                      loading={loading}
                      fieldName={field.name}
                      required={isRequired}
                    />
                  ) : field.type === 'textarea' ? (
                    <textarea
                      name={field.name}
                      required={isRequired}
                      rows={3}
                      value={values[field.name] ?? ''}
                      onChange={(e) => setFieldValue(field.name, e.target.value)}
                      className={FORM_TEXTAREA_CLASS}
                    />
                  ) : field.type === 'date' ? (
                    <input
                      name={field.name}
                      type="date"
                      required={isRequired}
                      value={values[field.name] ?? new Date().toLocaleDateString('en-CA')}
                      onChange={(e) => setFieldValue(field.name, e.target.value)}
                      className={FORM_INPUT_CLASS}
                    />
                  ) : isSelect ? (
                    <select
                      name={field.name}
                      required={isRequired}
                      disabled={loading || isDeptLocked || (isLiveSelect && options.length === 0)}
                      value={values[field.name] ?? ''}
                      onChange={(e) => setFieldValue(field.name, e.target.value)}
                      className={FORM_INPUT_CLASS}
                    >
                      <option value="">
                        {loading
                          ? 'Loading options…'
                          : isCalendarDeptField && user.role === 'SUPER_ADMIN'
                            ? 'Campus Wide (All Autonomous Departments)'
                            : isLiveSelect && options.length === 0
                              ? 'No records available for your scope'
                              : 'Select an option'}
                      </option>
                      {options.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      name={field.name}
                      type={field.type || 'text'}
                      required={field.required}
                      min={field.name === 'rating' ? 1 : undefined}
                      max={field.name === 'rating' ? 5 : undefined}
                      value={values[field.name] ?? ''}
                      onChange={(e) => setFieldValue(field.name, e.target.value)}
                      className={FORM_INPUT_CLASS}
                    />
                  )}

                  {field.help && (
                    <p className="mt-1 text-[11px] text-[#7a898c] dark:text-[#a6bcc9]">{field.help}</p>
                  )}
                </div>
              )
            })}
          </div>

          {resultMsg && (
            <div
              className={`flex items-start gap-3 rounded-lg border p-4 ${
                resultMsg.type === 'success'
                  ? 'border-[#c9e3d9] bg-[#eef7f3] text-[#1b6d53] dark:border-[#13493b] dark:bg-[#072b22] dark:text-[#45c39c]'
                  : 'border-[#e6c8c0] bg-[#faefec] text-[#913b2c] dark:border-[#54251e] dark:bg-[#2b100d] dark:text-[#f08575]'
              }`}
            >
              {resultMsg.type === 'success' ? (
                <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
              ) : (
                <XCircle size={18} className="shrink-0 mt-0.5" />
              )}
              <span className="text-xs font-medium">{resultMsg.text}</span>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-4 border-t border-[#e3e9e8] dark:border-[#2e4656]">
            <button
              type="button"
              onClick={onClose}
              className={FORM_CANCEL_BTN_CLASS}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || isSlotBlocked}
              className={FORM_SUBMIT_BTN_CLASS}
            >
              {submitting && <LoaderCircle size={14} className="animate-spin" />}
              Submit Request
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

/* =========================================================================
   USER PROFILE SCREEN
   ========================================================================= */

export function ProfileScreen({
  user,
}: {
  user: BackendUser
  onNavigate?: (s: AcademicScreen | 'profile') => void
  onLogout?: () => void
  isDark?: boolean
  onToggleTheme?: () => void
}) {
  const profileRes = useLiveResource<{
    success: boolean
    data: {
      userId: string
      pnr: string
      rollNumber?: string
      email: string
      fullName: string
      mobileNumber: string
      bio?: string
      role: BackendRole
      status: string
      createdAt?: string
      lastLogin?: string | null
      departmentId?: string | null
      departmentName?: string | null
      hodName?: string | null
      schoolId?: string | null
      schoolName?: string | null
      deanName?: string | null
      sectionId?: string | null
      sectionName?: string | null
      studentCount?: number | null
      academicSession?: string | null
      semesterId?: string | null
      semesterNumber?: number | null
      yearLabel?: string | null
      staffId?: string | null
      designation?: string | null
      staffCategory?: string | null
      labResponsibility?: string | null
      preferences?: {
        scheduleAlerts: boolean
        labBookingAlerts: boolean
      }
    }
  }>('/api/v1/auth/profile')

  const p = profileRes.data?.data
  const isStudent = user.role === 'STUDENT'
  const isSharedPortalAccount = isStudent && /^STUDENT-[A-Z0-9]+$/i.test(String(p?.pnr || user.pnr || ''))
  const initParts = String(user.sectionId || `${user.departmentId || 'CSE'}-SEM_3-A`).split('-')

  const [fullName, setFullName] = useState(user.fullName || '')
  const [rollNumber, setRollNumber] = useState(user.rollNumber || user.pnr || '')
  const [departmentId, setDepartmentId] = useState(user.departmentId || initParts[0] || 'CSE')
  const [semesterId, setSemesterId] = useState(initParts[1] || 'SEM_3')
  const [sectionName, setSectionName] = useState(initParts[2] || 'A')
  const [mobileNumber, setMobileNumber] = useState('')
  const [bio, setBio] = useState('')
  const [scheduleAlerts, setScheduleAlerts] = useState(true)
  const [labBookingAlerts, setLabBookingAlerts] = useState(true)
  const [prefsSeeded, setPrefsSeeded] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)
  const [profileSaveMsg, setProfileSaveMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showCurrentPw, setShowCurrentPw] = useState(false)
  const [showNewPw, setShowNewPw] = useState(false)
  const [showConfirmPw, setShowConfirmPw] = useState(false)
  const [changingPw, setChangingPw] = useState(false)
  const [pwMsg, setPwMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    if (p && !prefsSeeded) {
      const pParts = String(p.sectionId || user.sectionId || `${p.departmentId || user.departmentId || 'CSE'}-SEM_3-A`).split('-')
      setFullName(p.fullName || user.fullName || '')
      setRollNumber(p.rollNumber || user.rollNumber || p.pnr || user.pnr || '')
      setDepartmentId(p.departmentId || user.departmentId || pParts[0] || 'CSE')
      setSemesterId(p.semesterId || pParts[1] || 'SEM_3')
      setSectionName(p.sectionName || pParts[2] || 'A')
      setMobileNumber(p.mobileNumber || '')
      setBio(p.bio || '')
      setScheduleAlerts(p.preferences?.scheduleAlerts ?? true)
      setLabBookingAlerts(p.preferences?.labBookingAlerts ?? true)
      setPrefsSeeded(true)
    }
  }, [p, prefsSeeded, user.fullName, user.rollNumber, user.pnr, user.departmentId, user.sectionId])

  const formatDate = (val?: string | null) => {
    if (!val) return 'Active Session'
    const dt = new Date(val)
    if (Number.isNaN(dt.getTime())) return String(val)
    return dt.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const handleResetEdits = () => {
    const pParts = String(p?.sectionId || user.sectionId || `${p?.departmentId || user.departmentId || 'CSE'}-SEM_3-A`).split('-')
    setFullName(p?.fullName || user.fullName || '')
    setRollNumber(p?.rollNumber || user.rollNumber || p?.pnr || user.pnr || '')
    setDepartmentId(p?.departmentId || user.departmentId || pParts[0] || 'CSE')
    setSemesterId(p?.semesterId || pParts[1] || 'SEM_3')
    setSectionName(p?.sectionName || pParts[2] || 'A')
    setMobileNumber(p?.mobileNumber || '')
    setBio(p?.bio || '')
    setScheduleAlerts(p?.preferences?.scheduleAlerts ?? true)
    setLabBookingAlerts(p?.preferences?.labBookingAlerts ?? true)
    setProfileSaveMsg(null)
  }

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault()
    const trimmedName = fullName.replace(/\s+/g, ' ').trim()
    if (!isStudent && trimmedName.length < 2) {
      setProfileSaveMsg({ type: 'error', text: 'Full name must be at least 2 characters.' })
      return
    }
    setSavingProfile(true)
    setProfileSaveMsg(null)
    try {
      const bodyPayload: Record<string, unknown> = {
        scheduleAlerts,
        labBookingAlerts,
      }
      if (isStudent) {
        bodyPayload.rollNumber = rollNumber.trim().toUpperCase()
        bodyPayload.departmentId = departmentId
        bodyPayload.semesterId = semesterId
        bodyPayload.sectionName = sectionName
      } else {
        bodyPayload.fullName = trimmedName
        bodyPayload.mobileNumber = mobileNumber.trim()
        bodyPayload.bio = bio.trim()
      }
      const raw = await backendFetch('/api/v1/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(bodyPayload),
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.success === false) {
        throw new Error(res?.message || 'Unable to save personal profile.')
      }
      if (res?.token && res?.user) {
        saveAuthSession({ token: res.token, user: res.user })
      } else {
        const current = readAuthSession()
        if (current) {
          saveAuthSession({
            ...current,
            user: {
              ...current.user,
              fullName: trimmedName,
              ...(isStudent ? { rollNumber: rollNumber.trim().toUpperCase(), departmentId, sectionId: `${departmentId}-${semesterId}-${sectionName}` } : {}),
            },
          })
        }
      }
      if (isStudent && typeof window !== 'undefined') {
        try {
          const cohortSync = { dept: departmentId, semester: semesterId, section: sectionName }
          window.sessionStorage.setItem(`gmritdu:student_cohort:${user.userId}`, JSON.stringify(cohortSync))
          window.dispatchEvent(new CustomEvent('gmritdu:student-cohort-change', { detail: cohortSync }))
        } catch {
          // Ignore storage sync error
        }
      }
      const msg = res?.message || 'Personal profile & academic cohort updated successfully.'
      setProfileSaveMsg({ type: 'success', text: msg })
      window.dispatchEvent(new CustomEvent('gmritdu:toast', { detail: { message: msg, type: 'success' } }))
      window.dispatchEvent(new Event('gmritdu:data-change'))
      setPrefsSeeded(false)
      profileRes.retry()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save profile changes.'
      setProfileSaveMsg({ type: 'error', text: msg })
      window.dispatchEvent(new CustomEvent('gmritdu:toast', { detail: { message: msg, type: 'error' } }))
    } finally {
      setSavingProfile(false)
    }
  }

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault()
    setPwMsg(null)
    if (newPassword.length < 8) {
      setPwMsg({ type: 'error', text: 'New password must be at least 8 characters long.' })
      return
    }
    if (newPassword !== confirmPassword) {
      setPwMsg({ type: 'error', text: 'New password and confirmation do not match.' })
      return
    }
    setChangingPw(true)
    try {
      const raw = await backendFetch('/api/v1/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.success === false) {
        throw new Error(res?.message || 'Failed to update password.')
      }
      const msg = res?.message || 'Password updated successfully.'
      setPwMsg({ type: 'success', text: msg })
      window.dispatchEvent(new CustomEvent('gmritdu:toast', { detail: { message: msg, type: 'success' } }))
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update password.'
      setPwMsg({ type: 'error', text: msg })
      window.dispatchEvent(new CustomEvent('gmritdu:toast', { detail: { message: msg, type: 'error' } }))
    } finally {
      setChangingPw(false)
    }
  }

  const displayFullName = p?.fullName || user.fullName
  const deptDisplay = p?.departmentName || user.departmentId || 'University Administration'
  const schoolDisplay = p?.schoolName || (p?.schoolId ? `School (${p.schoolId})` : 'GMRIT Deemed to be University')
  const activeCohortId = isStudent ? `${departmentId}-${semesterId}-${sectionName}` : (p?.sectionId || user.sectionId || '')
  const semesterDisplay = semesterId
    ? String(semesterId).replace('SEM_', 'Semester ')
    : (p?.semesterId ? String(p.semesterId).replace('SEM_', 'Semester ') : 'Active Semester')
  const yearDisplay = semesterId
    ? ACADEMIC_YEAR_META[getYearNumberForSem(semesterId)]?.label
    : (p?.yearLabel || 'Current Academic Year')
  const hasUnsavedChanges =
    (!isStudent && (
      fullName.replace(/\s+/g, ' ').trim() !== (p?.fullName || user.fullName || '').trim() ||
      mobileNumber.trim() !== (p?.mobileNumber || '').trim() ||
      bio.trim() !== (p?.bio || '').trim()
    )) ||
    scheduleAlerts !== (p?.preferences?.scheduleAlerts ?? true) ||
    labBookingAlerts !== (p?.preferences?.labBookingAlerts ?? true) ||
    (isStudent && (
      rollNumber.trim().toUpperCase() !== String(p?.rollNumber || user.rollNumber || p?.pnr || user.pnr || '').trim().toUpperCase() ||
      departmentId !== (p?.departmentId || user.departmentId || 'CSE') ||
      semesterId !== (p?.semesterId || initParts[1] || 'SEM_3') ||
      sectionName !== (p?.sectionName || initParts[2] || 'A')
    ))

  return (
    <div className="space-y-5">
      {/* Executive Identity Header */}
      <Panel tone="inverse" className="p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start sm:items-center gap-4">
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-white/12 text-xl font-bold text-white border border-white/20 shadow-md">
              {getAvatarInitials(displayFullName)}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#55d6dc] text-[#003135] uppercase tracking-wide">
                  {roleNames[user.role]}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-400/20 text-emerald-200 border border-emerald-400/30 uppercase">
                  {p?.status || user.status || 'ACTIVE'}
                </span>
                <span className="font-mono text-[11px] font-semibold text-[#55d6dc]">
                  {isStudent ? 'Reg No' : 'Staff ID'}: {isStudent ? (p?.rollNumber || rollNumber || p?.pnr || user.pnr) : (p?.pnr || user.pnr || user.userId)}
                </span>
              </div>
              <h1 className="mt-1.5 text-xl sm:text-2xl font-bold text-white tracking-tight">{displayFullName}</h1>
              <p className="text-xs text-white/80 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5">
                <span className="inline-flex items-center gap-1"><Mail size={12} /> {p?.email || user.email}</span>
                <span>·</span>
                <span>{deptDisplay}</span>
                {p?.lastLogin && (
                  <>
                    <span>·</span>
                    <span>Last Sign-In: {formatDate(p.lastLogin)}</span>
                  </>
                )}
              </p>
              {p?.bio && (
                <p className="mt-2 text-xs text-white/85 max-w-2xl leading-relaxed border-l-2 border-[#55d6dc]/60 pl-2.5">
                  {p.bio}
                </p>
              )}
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-2 text-[11px] text-white/80">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 font-medium">
              <ShieldCheck size={14} className="text-[#55d6dc]" />
              Verified Institutional Account
            </span>
          </div>
        </div>
      </Panel>

      {/* Main 2-Column Layout: Authoritative Enrollment Record + Editable Profile */}
      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* Left: Read-Only Institutional & Enrollment Dossier */}
        <Panel className="lg:col-span-5 p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#edf2f1] dark:border-[#124349]">
            <h3 className="text-sm font-bold text-[#003135] dark:text-[#55d6dc] flex items-center gap-2">
              <GraduationCap size={17} />
              {isStudent ? 'Academic Enrollment Record' : 'Institutional Scope Record'}
            </h3>
            {profileRes.loading && <LoaderCircle size={15} className="animate-spin text-[#08747c]" />}
          </div>

          <dl className="grid gap-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg bg-[#f9fbfa] dark:bg-[#072428] p-3 border border-[#e8efee] dark:border-[#124349]">
                <dt className="text-[10px] uppercase font-bold text-[#647376] dark:text-[#8ea5a3]">
                  {isStudent ? 'Registration / Roll No' : 'Staff ID'}
                </dt>
                <dd className="mt-1 font-mono font-bold text-[#003135] dark:text-[#55d6dc]">
                  {isStudent ? (rollNumber || p?.pnr || user.pnr || 'N/A') : (p?.pnr || user.pnr || 'N/A')}
                </dd>
              </div>
              <div className="rounded-lg bg-[#f9fbfa] dark:bg-[#072428] p-3 border border-[#e8efee] dark:border-[#124349]">
                <dt className="text-[10px] uppercase font-bold text-[#647376] dark:text-[#8ea5a3]">
                  {isStudent ? 'Portal Login ID' : 'Account ID'}
                </dt>
                <dd className="mt-1 font-mono font-bold text-[#003135] dark:text-[#55d6dc] truncate">
                  {isStudent ? (p?.pnr || user.pnr || user.userId) : user.userId}
                </dd>
              </div>
            </div>

            <div className="rounded-lg bg-[#f9fbfa] dark:bg-[#072428] p-3 border border-[#e8efee] dark:border-[#124349]">
              <dt className="text-[10px] uppercase font-bold text-[#647376] dark:text-[#8ea5a3]">Department &amp; Leadership</dt>
              <dd className="mt-1 font-semibold text-[#003135] dark:text-[#e0f2fe]">
                {deptDisplay}
                {p?.hodName ? <span className="block text-[11px] font-normal text-[#647376] dark:text-[#8ea5a3]">Head of Dept: {p.hodName}</span> : null}
              </dd>
            </div>

            <div className="rounded-lg bg-[#f9fbfa] dark:bg-[#072428] p-3 border border-[#e8efee] dark:border-[#124349]">
              <dt className="text-[10px] uppercase font-bold text-[#647376] dark:text-[#8ea5a3]">Academic School</dt>
              <dd className="mt-1 font-semibold text-[#003135] dark:text-[#e0f2fe]">
                {schoolDisplay}
                {p?.deanName ? <span className="block text-[11px] font-normal text-[#647376] dark:text-[#8ea5a3]">Dean: {p.deanName}</span> : null}
              </dd>
            </div>

            {isStudent ? (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg bg-[#f9fbfa] dark:bg-[#072428] p-3 border border-[#e8efee] dark:border-[#124349]">
                  <dt className="text-[10px] uppercase font-bold text-[#647376] dark:text-[#8ea5a3]">Year &amp; Semester</dt>
                  <dd className="mt-1 font-semibold text-[#003135] dark:text-[#55d6dc]">
                    {yearDisplay} · {semesterDisplay}
                  </dd>
                </div>
                <div className="rounded-lg bg-[#f9fbfa] dark:bg-[#072428] p-3 border border-[#e8efee] dark:border-[#124349]">
                  <dt className="text-[10px] uppercase font-bold text-[#647376] dark:text-[#8ea5a3]">Selected Cohort</dt>
                  <dd className="mt-1 font-mono font-bold text-[#08747c] dark:text-[#55d6dc]">
                    {activeCohortId || 'Assigned'}
                    <span className="block font-sans text-[10px] font-normal text-[#647376] dark:text-[#8ea5a3]">
                      {p?.academicSession || '2026-27'}{p?.studentCount ? ` · ${p.studentCount} Peers` : ''}
                    </span>
                  </dd>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg bg-[#f9fbfa] dark:bg-[#072428] p-3 border border-[#e8efee] dark:border-[#124349]">
                  <dt className="text-[10px] uppercase font-bold text-[#647376] dark:text-[#8ea5a3]">Designation</dt>
                  <dd className="mt-1 font-semibold text-[#003135] dark:text-[#e0f2fe]">
                    {p?.designation || roleNames[user.role]}
                  </dd>
                </div>
                <div className="rounded-lg bg-[#f9fbfa] dark:bg-[#072428] p-3 border border-[#e8efee] dark:border-[#124349]">
                  <dt className="text-[10px] uppercase font-bold text-[#647376] dark:text-[#8ea5a3]">Scope / Custody</dt>
                  <dd className="mt-1 font-semibold text-[#003135] dark:text-[#e0f2fe]">
                    {p?.labResponsibility || (p?.createdAt ? formatDate(p.createdAt) : 'Verified')}
                  </dd>
                </div>
              </div>
            )}
          </dl>

          <div className="rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-[#f7f9f9] dark:bg-[#031d21] p-3.5 flex items-start gap-2.5">
            <ShieldCheck size={16} className="text-[#08747c] dark:text-[#55d6dc] shrink-0 mt-0.5" />
            <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3] leading-relaxed">
              {isSharedPortalAccount
                ? 'Common Department Student Login: Portal ID and Role are locked for all classmates. Choose your Year, Semester, Section & Roll No below for your browser session without affecting others.'
                : isStudent
                  ? 'Department Student login ID and Role are centrally locked. Update your personal Roll No, Department, Year, Semester & Section anytime using the editor.'
                  : 'Institutional identifiers (Role, ID, Official Email, and Department) are governed centrally and cannot be self-altered.'}
            </p>
          </div>
        </Panel>

        {/* Right: Editable Profile Form & Password Rotation */}
        <div className="lg:col-span-7 space-y-5">
          <Panel className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#edf2f1] dark:border-[#124349]">
              <div>
                <h3 className="text-sm font-bold text-[#003135] dark:text-[#55d6dc] flex items-center gap-2">
                  <Pencil size={15} />
                  {isStudent ? 'Academic Cohort & Alert Preferences' : 'Edit Personal Profile & Alert Preferences'}
                </h3>
                <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3] mt-0.5">
                  {isStudent
                    ? 'Select your Department, Year, Semester, Section, Roll No, and notification alert preferences.'
                    : 'Update your display name, contact number, academic summary, and in-app notification preferences.'}
                </p>
              </div>
              {hasUnsavedChanges && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                  Unsaved changes
                </span>
              )}
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
              {isStudent && (
                <div className="rounded-xl border border-[#c3e2df] dark:border-[#175259] bg-[#f4fbfb] dark:bg-[#052a30] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
                      Academic Enrollment Selection (Student Editable)
                    </span>
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-white dark:bg-[#072a2f] text-[#003135] dark:text-[#55d6dc] border border-[#dce4e3] dark:border-[#124349]">
                      Cohort: {departmentId}-{semesterId}-{sectionName}
                    </span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className="block text-[10px] font-semibold text-[#526164] dark:text-[#8ea5a3] mb-1">
                        Roll / Registration No
                      </label>
                      <input
                        name="rollNumber"
                        type="text"
                        maxLength={30}
                        value={rollNumber}
                        onChange={(e) => setRollNumber(e.target.value.toUpperCase())}
                        placeholder="e.g. 23341A0501"
                        className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] px-2.5 font-mono text-xs outline-none focus:border-[#08747c]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-[#526164] dark:text-[#8ea5a3] mb-1">
                        Department
                      </label>
                      <select
                        aria-label="Student department"
                        value={departmentId}
                        onChange={(e) => setDepartmentId(e.target.value)}
                        className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] px-2 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
                      >
                        <DepartmentOptions includeValue={departmentId} />
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-[#526164] dark:text-[#8ea5a3] mb-1">
                        Year &amp; Semester
                      </label>
                      <select
                        aria-label="Student year and semester"
                        value={semesterId}
                        onChange={(e) => setSemesterId(e.target.value)}
                        className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] px-2 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
                      >
                        <option value="SEM_1">1st Year · Sem 1</option>
                        <option value="SEM_2">1st Year · Sem 2</option>
                        <option value="SEM_3">2nd Year · Sem 3</option>
                        <option value="SEM_4">2nd Year · Sem 4</option>
                        <option value="SEM_5">3rd Year · Sem 5</option>
                        <option value="SEM_6">3rd Year · Sem 6</option>
                        <option value="SEM_7">4th Year · Sem 7</option>
                        <option value="SEM_8">4th Year · Sem 8</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-[#526164] dark:text-[#8ea5a3] mb-1">
                        Section
                      </label>
                      <select
                        aria-label="Student section"
                        value={sectionName}
                        onChange={(e) => setSectionName(e.target.value)}
                        className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] px-2 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
                      >
                        <option value="A">Section A</option>
                        <option value="B">Section B</option>
                        <option value="C">Section C</option>
                        <option value="D">Section D</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}
              {!isStudent && (
                <>
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#526164] dark:text-[#8ea5a3] mb-1">
                        Full Name *
                      </label>
                      <div className="relative">
                        <User size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#758386]" />
                        <input
                          name="fullName"
                          type="text"
                          required
                          minLength={2}
                          maxLength={100}
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Enter your full name"
                          className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-9 pr-3 text-xs outline-none focus:border-[#08747c]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#526164] dark:text-[#8ea5a3] mb-1">
                        Contact Mobile Number
                      </label>
                      <div className="relative">
                        <Phone size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#758386]" />
                        <input
                          name="mobileNumber"
                          type="tel"
                          value={mobileNumber}
                          onChange={(e) => setMobileNumber(e.target.value)}
                          placeholder="+91 9876543210"
                          className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-9 pr-3 text-xs outline-none focus:border-[#08747c]"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-[#526164] dark:text-[#8ea5a3]">
                        Academic Bio / Specialization
                      </label>
                      <span className="font-mono text-[10px] text-[#7a898c]">{bio.length}/300</span>
                    </div>
                    <textarea
                      name="bio"
                      rows={2}
                      maxLength={300}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="e.g. Specialization, lab focus, or office hours note"
                      className="w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] p-2.5 text-xs outline-none focus:border-[#08747c]"
                    />
                  </div>
                </>
              )}

              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="flex items-center justify-between p-3 rounded-lg border border-[#e8efee] dark:border-[#124349] bg-[#f9fbfa] dark:bg-[#072428] cursor-pointer">
                  <div className="pr-2">
                    <span className="font-semibold text-[#003135] dark:text-[#55d6dc] block">Schedule Updates</span>
                    <span className="text-[#647376] dark:text-[#8ea5a3] text-[10px]">
                      Timetable changes &amp; substitutions
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={scheduleAlerts}
                    onChange={(e) => setScheduleAlerts(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#08747c]"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-lg border border-[#e8efee] dark:border-[#124349] bg-[#f9fbfa] dark:bg-[#072428] cursor-pointer">
                  <div className="pr-2">
                    <span className="font-semibold text-[#003135] dark:text-[#55d6dc] block">Lab Booking Alerts</span>
                    <span className="text-[#647376] dark:text-[#8ea5a3] text-[10px]">
                      Approval &amp; reservation status
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={labBookingAlerts}
                    onChange={(e) => setLabBookingAlerts(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#08747c]"
                  />
                </label>
              </div>

              {profileSaveMsg && (
                <div
                  className={`rounded-lg border px-3 py-2 text-[11px] font-medium ${
                    profileSaveMsg.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300'
                      : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300'
                  }`}
                >
                  {profileSaveMsg.text}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {hasUnsavedChanges && (
                  <button
                    type="button"
                    onClick={handleResetEdits}
                    className="rounded-lg border border-[#d6dfde] dark:border-[#175259] px-3.5 py-2 text-xs font-semibold text-[#526164] dark:text-[#8ea5a3] hover:bg-[#f5f7f6] dark:hover:bg-[#0a353b] cursor-pointer"
                  >
                    Discard Changes
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#08747c] px-4 py-2 text-xs font-bold text-white hover:bg-[#003135] transition disabled:opacity-50 cursor-pointer"
                >
                  {savingProfile ? <LoaderCircle size={14} className="animate-spin" /> : <Save size={14} />}
                  Save Profile Changes
                </button>
              </div>
            </form>
          </Panel>

          {/* Security & Password Rotation */}
          <Panel className="p-5 sm:p-6">
            <div className="pb-2.5 border-b border-[#edf2f1] dark:border-[#124349]">
              <h3 className="text-sm font-bold text-[#003135] dark:text-[#55d6dc] flex items-center gap-2">
                <KeyRound size={16} />
                Account Security &amp; Password Rotation
              </h3>
              <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3] mt-0.5">
                {isSharedPortalAccount
                  ? 'Shared department portal passwords are locked to prevent accidental lockout of classmates.'
                  : 'Passwords require at least 8 characters. Updating invalidates older credentials immediately.'}
              </p>
            </div>

            {isSharedPortalAccount ? (
              <div className="mt-4 rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-[#f7f9f9] dark:bg-[#031d21] p-3.5 text-xs text-[#526164] dark:text-[#9cb8b5]">
                This credential (<span className="font-mono font-bold text-[#003135] dark:text-[#55d6dc]">{p?.pnr || user.pnr}</span>) is shared by students in the department. Password rotation is managed exclusively by Department Administration / HOD.
              </div>
            ) : (
            <form onSubmit={handlePasswordChange} className="mt-4 space-y-4">
              <div className="grid gap-3.5 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#526164] dark:text-[#8ea5a3] mb-1">
                    Current Password
                  </label>
                  <div className="relative">
                    <input
                      name="currentPassword"
                      type={showCurrentPw ? 'text' : 'password'}
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="••••••••"
                      className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-3 pr-9 text-xs outline-none focus:border-[#08747c]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPw((v) => !v)}
                      aria-label="Toggle current password visibility"
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#647376] hover:text-[#003135] cursor-pointer"
                    >
                      {showCurrentPw ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#526164] dark:text-[#8ea5a3] mb-1">
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      name="newPassword"
                      type={showNewPw ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                      className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-3 pr-9 text-xs outline-none focus:border-[#08747c]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw((v) => !v)}
                      aria-label="Toggle new password visibility"
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#647376] hover:text-[#003135] cursor-pointer"
                    >
                      {showNewPw ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#526164] dark:text-[#8ea5a3] mb-1">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <input
                      name="confirmPassword"
                      type={showConfirmPw ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-3 pr-9 text-xs outline-none focus:border-[#08747c]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPw((v) => !v)}
                      aria-label="Toggle confirm password visibility"
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#647376] hover:text-[#003135] cursor-pointer"
                    >
                      {showConfirmPw ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  <span className={newPassword.length >= 8 ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-[#7a898c]'}>
                    {newPassword.length >= 8 ? '✓' : '•'} Minimum 8 characters
                  </span>
                  <span className={confirmPassword.length > 0 && newPassword === confirmPassword ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-[#7a898c]'}>
                    {confirmPassword.length > 0 && newPassword === confirmPassword ? '✓' : '•'} Confirmation matches
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={changingPw}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#003135] text-white text-xs font-semibold hover:bg-[#024950] transition disabled:opacity-50 cursor-pointer"
                >
                  {changingPw && <LoaderCircle size={14} className="animate-spin" />}
                  Update Account Password
                </button>
              </div>

              {pwMsg && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                    pwMsg.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300'
                      : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300'
                  }`}
                >
                  {pwMsg.text}
                </div>
              )}
            </form>
            )}
          </Panel>
        </div>
      </div>
    </div>
  )
}

/* =========================================================================
   URL SLUGS, CANONICAL METADATA & INSTITUTIONAL BREADCRUMBS
   ========================================================================= */
