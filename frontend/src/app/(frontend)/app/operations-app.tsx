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
import { backendFetch, clearAuthSession, readAuthSession, resolveApiUrl, saveAuthSession } from '@/lib/backend-client'
import { mutateAcademicEndpoint, useLiveResource } from '@/lib/use-live-resource'

import { InstitutionalDirectoryProvider, useInstitutionalDirectory, FORM_MODAL_BACKDROP_CLASS, FORM_MODAL_SCRIM_CLASS, FORM_MODAL_PANEL_CLASS, FORM_MODAL_HEADER_CLASS, FORM_MODAL_CLOSE_CLASS, FORM_CANCEL_BTN_CLASS, FORM_SUBMIT_BTN_CLASS, roleNames, navCatalog, roleNavigation, getRoleNavItemLabel, getRoleNavGroups, BrandMark } from '../../../components/shared/app-primitives'
import { getAvatarInitials, OperatingBellSimulatorRail } from '../../../screens/timetable-studio-views'
import { RoleAdaptiveOverviewDashboard } from '../../../screens/overview-decks'
import { ResourceScreen, ProfileScreen } from '../../../screens/resource-profile-views'
export { OperatingBellSimulatorRail, RoleAdaptiveOverviewDashboard, getAvatarInitials }
const pathToScreen: Record<string, AcademicScreen | 'profile'> = {
  '/': 'overview',
  '/overview': 'overview',
  '/my-timetable': 'my_timetable',
  '/faculty-navigator': 'faculty_navigator',
  '/timetable': 'timetable',
  '/availability': 'availability',
  '/labs': 'labs',
  '/departments': 'departments',
  '/people': 'people',
  '/substitutions': 'substitutions',
  '/calendar': 'calendar',
  '/bookings': 'bookings',
  '/approvals': 'bookings',
  '/adjustments': 'recommendations',
  '/recommendations': 'recommendations',
  '/users': 'users',
  '/feedback': 'feedback',
  '/notifications': 'notifications',
  '/ingestion': 'ingestion',
  '/telemetry': 'telemetry',
  '/profile': 'profile',
}

const screenToPath: Record<string, string> = {
  overview: '/overview',
  my_timetable: '/my-timetable',
  faculty_navigator: '/faculty-navigator',
  timetable: '/timetable',
  availability: '/availability',
  labs: '/labs',
  departments: '/departments',
  people: '/people',
  substitutions: '/substitutions',
  calendar: '/calendar',
  bookings: '/bookings',
  approvals: '/bookings',
  recommendations: '/recommendations',
  users: '/users',
  feedback: '/feedback',
  notifications: '/notifications',
  ingestion: '/ingestion',
  telemetry: '/telemetry',
  profile: '/profile',
}

const screenMeta: Record<string, { title: string; desc: string }> = {
  overview: {
    title: 'Live Campus Overview | GMRITDU Academic Platform',
    desc: 'Real-time active class sessions and facility utilization across academic cohorts.',
  },
  my_timetable: {
    title: 'My Academic Timetable | GMRITDU Academic Platform',
    desc: 'Cohort-scoped weekly schedule, practical subjects, and assigned instructors.',
  },
  faculty_navigator: {
    title: 'Period-Wise Faculty Navigator | GMRITDU Academic Platform',
    desc: 'Period-wise faculty schedule lookup integrated with classrooms, practical labs, and availability.',
  },
  availability: {
    title: 'Facility & Lab Vacancy Hub | GMRITDU Academic Platform',
    desc: 'Continuous multi-period availability locator, clash elimination, and room allocation across campus facilities.',
  },
  labs: {
    title: 'Laboratories & Practicals Register | GMRITDU',
    desc: 'Departmental laboratories with workstation capacities, hardware specs, and lab custodian scopes.',
  },
  timetable: {
    title: 'Academic Timetable Matrix | GMRITDU',
    desc: 'Master weekly timetable across semesters, active cohort sections, and verified curriculum slots.',
  },
  people: {
    title: 'Faculty & Staff Workload Directory | GMRITDU',
    desc: 'Institutional faculty and technical staff roster with weekly workload hours, designations, and schedule matrices.',
  },
  substitutions: {
    title: 'Leave & Class Substitutions Workflow | GMRITDU',
    desc: 'Daily faculty leave tracking, substitution coverage indicators, and HOD approval workflows.',
  },
  departments: {
    title: 'Autonomous Academic Departments | GMRITDU',
    desc: 'Comprehensive specifications, intake, faculty count, and curricula for all 9 engineering departments.',
  },
  calendar: {
    title: 'Academic Calendar & Exam Windows | GMRITDU',
    desc: 'Semester milestones, mid-term examinations, national holidays, and timetable disruption shields.',
  },
  bookings: {
    title: 'Laboratory Booking Requests | GMRITDU',
    desc: 'Multi-period practical workshops, exam bookings, guest lectures, and maintenance requests.',
  },
  approvals: {
    title: 'Administrative Approvals Center | GMRITDU',
    desc: 'Pending laboratory booking requests and faculty substitutions awaiting HOD decisions.',
  },
  adjustments: {
    title: 'Smart Class Adjustment & Faculty Discovery | GMRITDU',
    desc: 'Real-time discovery of free available faculty, vacant classrooms, and vacant labs for emergency replacement.',
  },
  recommendations: {
    title: 'Schedule Optimization & Free Slots | GMRITDU',
    desc: 'Real-time discovery of free available faculty, vacant classrooms, and vacant laboratories for coverage.',
  },
  users: {
    title: 'Institutional User Directory & Roles | GMRITDU',
    desc: 'Role-based access governance, account authorizations, and departmental identity allocations.',
  },
  feedback: {
    title: 'Campus Feedback & Issue Reports | GMRITDU',
    desc: 'Institutional feedback tracking, classroom issue resolution, and system feature upgrades.',
  },
  notifications: {
    title: 'My Notifications & Alerts | GMRITDU',
    desc: 'Personal laboratory booking approvals, schedule updates, and system notifications.',
  },
  ingestion: {
    title: 'Timetable Upload & Publishing | GMRITDU',
    desc: 'Departmental timetable document review, conflict checking, and live schedule publishing.',
  },
  telemetry: {
    title: 'System Health & Schedule Integrity | GMRITDU',
    desc: 'Operational service readiness, storage connectivity, and verified institutional schedule integrity.',
  },
  profile: {
    title: 'My Profile & Account Security | GMRITDU',
    desc: 'Personal academic identity, role credentials, and session security settings.',
  },
}

function Breadcrumbs({
  screen,
  onNavigate,
}: {
  screen: string
  onNavigate: (s: AcademicScreen | 'profile') => void
}) {
  const currentTitle = screenMeta[screen]?.title.split('|')[0].trim() || 'Academic Operations'
  return (
    <nav aria-label="Breadcrumb navigation" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-[#7a898c]">
      <button
        type="button"
        onClick={() => onNavigate('overview')}
        className="text-[#647376] dark:text-[#8ea5a3] hover:text-[#08747c] dark:hover:text-[#55d6dc] transition cursor-pointer"
      >
        Home
      </button>
      <ChevronRight size={12} className="text-[#a4b5b3] dark:text-[#426467]" />
      <span className="text-[#647376] dark:text-[#8ea5a3]">Academic Operations</span>
      <ChevronRight size={12} className="text-[#a4b5b3] dark:text-[#426467]" />
      <span className="font-semibold text-[#003135] dark:text-[#55d6dc] truncate max-w-[280px]">
        {currentTitle}
      </span>
    </nav>
  )
}

function InstitutionalFooter({
  onNavigate,
  allowedScreens,
}: {
  onNavigate: (s: AcademicScreen | 'profile') => void
  allowedScreens?: AcademicScreen[]
}) {
  const canSee = (s: AcademicScreen) => !allowedScreens || allowedScreens.includes(s)
  return (
    <footer className="mt-16 border-t border-[#dce4e3] dark:border-[#124349] pt-8 pb-12 text-[#647376] dark:text-[#8ea5a3] no-print">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="flex items-center gap-2 text-left cursor-pointer hover:opacity-90 transition"
          >
            <BrandMark />
            <span className="font-bold text-sm text-[#003135] dark:text-[#55d6dc]">GMRITDU Timetable</span>
          </button>
          <p className="text-xs leading-relaxed">
            Autonomous academic schedule coordination and continuous multi-period laboratory management platform.
          </p>
          <div className="text-[11px] font-semibold text-[#08747c] dark:text-[#55d6dc]">
            NAAC 'A' Grade · Autonomous UGC/AICTE
          </div>
        </div>

        <div>
          <h4 className="text-xs font-bold text-[#003135] dark:text-[#e0f2fe] uppercase tracking-wider mb-3">Academic Navigation</h4>
          <ul className="space-y-2 text-xs">
            <li><button type="button" onClick={() => onNavigate('overview')} className="hover:text-[#08747c] dark:hover:text-[#55d6dc] transition cursor-pointer">Overview</button></li>
            {canSee('availability') && <li><button type="button" onClick={() => onNavigate('availability')} className="hover:text-[#08747c] dark:hover:text-[#55d6dc] transition cursor-pointer">Facility Vacancy Hub</button></li>}
            {canSee('labs') && <li><button type="button" onClick={() => onNavigate('labs')} className="hover:text-[#08747c] dark:hover:text-[#55d6dc] transition cursor-pointer">Laboratories Registry</button></li>}
            {canSee('departments') && <li><button type="button" onClick={() => onNavigate('departments')} className="hover:text-[#08747c] dark:hover:text-[#55d6dc] transition cursor-pointer">Autonomous Departments</button></li>}
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-bold text-[#003135] dark:text-[#e0f2fe] uppercase tracking-wider mb-3">Operations & Governance</h4>
          <ul className="space-y-2 text-xs">
            {canSee('calendar') && <li><button type="button" onClick={() => onNavigate('calendar')} className="hover:text-[#08747c] dark:hover:text-[#55d6dc] transition cursor-pointer">Academic Calendar & Exams</button></li>}
            {canSee('bookings') && <li><button type="button" onClick={() => onNavigate('bookings')} className="hover:text-[#08747c] dark:hover:text-[#55d6dc] transition cursor-pointer">Laboratory Reservations</button></li>}
            {canSee('telemetry') && <li><button type="button" onClick={() => onNavigate('telemetry')} className="hover:text-[#08747c] dark:hover:text-[#55d6dc] transition cursor-pointer">System Health &amp; Integrity</button></li>}
            {canSee('feedback') && <li><button type="button" onClick={() => onNavigate('feedback')} className="hover:text-[#08747c] dark:hover:text-[#55d6dc] transition cursor-pointer">Campus Issue Reports</button></li>}
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-bold text-[#003135] dark:text-[#e0f2fe] uppercase tracking-wider mb-3">Campus Contact</h4>
          <div className="space-y-2 text-xs">
            <p>GMR Institute of Technology Deemed to be University, GMR Nagar, Rajam, Andhra Pradesh</p>
            <p className="flex items-center gap-1.5">
              <Mail size={13} className="text-[#08747c] dark:text-[#55d6dc] shrink-0" />
              <a href="mailto:timetable.support@gmrit.edu.in" className="hover:underline text-[#003135] dark:text-[#e0f2fe]">timetable.support@gmrit.edu.in</a>
            </p>
            <p className="text-[11px] text-[#7a898c]">
              Canonical Domain: <a href="https://timetable.gmrit.edu.in" className="text-[#08747c] dark:text-[#55d6dc] hover:underline font-mono">timetable.gmrit.edu.in</a>
            </p>
          </div>
        </div>
      </div>

      <div className="border-t border-[#edf2f1] dark:border-[#124349] pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#7a898c]">
        <p>&copy; {new Date().getFullYear()} GMR Institute of Technology Deemed to be University. All rights reserved.</p>
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#08747c] dark:text-[#55d6dc]">
          <span>Institutional Academic Operations</span>
          <span>·</span>
          <span>Governance Portal</span>
        </div>
      </div>
    </footer>
  )
}

/* =========================================================================
   MAIN OPERATIONS APPLICATION CONTAINER
   ========================================================================= */


export function OperationsApp({ user }: { user: BackendUser }) {
  return (
    <InstitutionalDirectoryProvider user={user}>
      <OperationsAppShell user={user} />
    </InstitutionalDirectoryProvider>
  )
}

function OperationsAppShell({ user }: { user: BackendUser }) {
  const router = useRouter()
  const { schools } = useInstitutionalDirectory()
  const deanSchool = useMemo(
    () =>
      user.role === 'DEAN'
        ? schools.find(
            (sc) =>
              (user.schoolId && sc.school_id === user.schoolId) ||
              (user.email && sc.dean_email?.toLowerCase() === user.email.toLowerCase())
          ) || null
        : null,
    [schools, user.role, user.schoolId, user.email]
  )
  const allowedScreens = roleNavigation[user.role] || ['overview']
  const resolveAllowedScreen = (candidate: AcademicScreen | 'profile'): AcademicScreen | 'profile' => {
    if (candidate === 'profile') return 'profile'
    let normalized = candidate === 'approvals' ? 'bookings' : candidate
    return allowedScreens.includes(normalized) ? normalized : 'overview'
  }

  const [activeScreen, setActiveScreenState] = useState<AcademicScreen | 'profile'>(() => {
    if (typeof window !== 'undefined') {
      const pathname = window.location.pathname.toLowerCase()
      if (pathname === '/app' || pathname === '/login' || pathname === '/') {
        return 'overview'
      }
      if (pathToScreen[pathname]) {
        const resolved = resolveAllowedScreen(pathToScreen[pathname])
        if (resolved === 'overview' && pathToScreen[pathname] !== 'overview') {
          window.history.replaceState(null, '', '/overview')
        }
        return resolved
      }
      const p = new URLSearchParams(window.location.search).get('screen')
      if (p && (Object.keys(navCatalog).includes(p) || p === 'profile')) {
        return resolveAllowedScreen(p as AcademicScreen | 'profile')
      }
    }
    return 'overview'
  })

  useEffect(() => {
    if (activeScreen !== 'profile' && !allowedScreens.includes(activeScreen)) {
      setActiveScreenState('overview')
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', '/overview')
      }
    }
  }, [user.role, activeScreen])

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null)

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type })
  }

  useEffect(() => {
    const onToast = (e: any) => {
      if (e.detail?.message) {
        setToast({ message: e.detail.message, type: e.detail.type || 'success' })
      }
    }
    window.addEventListener('gmritdu:toast', onToast)
    return () => window.removeEventListener('gmritdu:toast', onToast)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(timer)
  }, [toast])

  const setActiveScreen = (screen: AcademicScreen | 'profile') => {
    const s = resolveAllowedScreen(screen)
    setActiveScreenState(s)
    if (typeof window !== 'undefined') {
      const targetPath = screenToPath[s] || '/overview'
      window.history.pushState(null, '', targetPath)
    }
  }

  // Popstate history navigation support
  useEffect(() => {
    const onPop = () => {
      const pathname = window.location.pathname.toLowerCase()
      if (pathToScreen[pathname]) {
        setActiveScreenState(resolveAllowedScreen(pathToScreen[pathname]))
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [user.role])

  // Dynamic Metadata, Canonical URLs & Breadcrumbs Sync
  useEffect(() => {
    if (typeof window === 'undefined') return
    const meta = screenMeta[activeScreen] || screenMeta.overview
    document.title = meta.title

    const descTag = document.querySelector('meta[name="description"]')
    if (descTag) descTag.setAttribute('content', meta.desc)

    const path = screenToPath[activeScreen] || '/overview'
    const canonicalUrl = `https://timetable.gmrit.edu.in${path === '/overview' ? '/' : path}`
    const canTag = document.querySelector('link[rel="canonical"]')
    if (canTag) canTag.setAttribute('href', canonicalUrl)

    const ogTitle = document.querySelector('meta[property="og:title"]')
    if (ogTitle) ogTitle.setAttribute('content', meta.title)
    const ogDesc = document.querySelector('meta[property="og:description"]')
    if (ogDesc) ogDesc.setAttribute('content', meta.desc)
    const ogUrl = document.querySelector('meta[property="og:url"]')
    if (ogUrl) ogUrl.setAttribute('content', canonicalUrl)
  }, [activeScreen])

  const [simulatedPeriod, setSimulatedPeriod] = useState<number | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [globalSearch, setGlobalSearch] = useState('')
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [supportModalOpen, setSupportModalOpen] = useState(false)
  const [isMobileViewport, setIsMobileViewport] = useState(false)
  const notifContainerRef = useRef<HTMLDivElement | null>(null)
  const [now, setNow] = useState<Date | null>(null)
  const [isDark, setIsDark] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)')
    const sync = () => setIsMobileViewport(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotificationsOpen(false)
        setSupportModalOpen(false)
        setDrawerOpen(false)
      }
    }
    const onPointerDown = (e: PointerEvent) => {
      if (notificationsOpen && notifContainerRef.current && !notifContainerRef.current.contains(e.target as Node)) {
        setNotificationsOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', onPointerDown)
    }
  }, [notificationsOpen])

  // Initialize Theme State
  useEffect(() => {
    const saved = localStorage.getItem('gmritdu-theme')
    const dark = saved === 'dark' || document.documentElement.classList.contains('dark')
    setIsDark(dark)
  }, [])

  function toggleTheme() {
    const nextDark = !isDark
    setIsDark(nextDark)
    localStorage.setItem('gmritdu-theme', nextDark ? 'dark' : 'light')
    if (nextDark) {
      document.documentElement.classList.add('dark')
      document.body.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
      document.body.classList.remove('dark')
    }
    window.dispatchEvent(new Event('gmritdu:theme-change'))
    showToast(`Switched to ${nextDark ? 'Dark' : 'Light'} institutional theme`)
  }

  const navItems = roleNavigation[user.role].map((id) => ({
    ...navCatalog[id],
    label: getRoleNavItemLabel(id, user.role, navCatalog[id].label),
  }))
  const navGroups = useMemo(() => getRoleNavGroups(user.role, navItems), [user.role, navItems])
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const toggleNavGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const noticesResource = useLiveResource<{
    success: boolean
    data: Array<{ notification_id: string; title: string; message: string; is_read: number; created_at: string }>
  }>('/api/v1/notifications?unread=true&limit=20')

  const unreadNotices = noticesResource.data?.data || []

  // Continuous Live Telemetry Heartbeat Streaming (polls every 5s across entire session)
  const [telemetryHeartbeat, setTelemetryHeartbeat] = useState<{
    healthy: boolean
    uptimeSeconds?: number
    memoryRssMb?: number
    lastPing: Date
  }>({
    healthy: true,
    lastPing: new Date(),
  })

  useEffect(() => {
    if (user.role === 'STUDENT') return
    let mounted = true
    const checkTelemetry = async () => {
      try {
        const res = await backendFetch('/api/v1/telemetry/health')
        const data = await res.json().catch(() => null)
        if (res.ok && mounted) {
          setTelemetryHeartbeat({
            healthy: data?.status === 'HEALTHY',
            uptimeSeconds: data?.uptimeSeconds,
            memoryRssMb: data?.memoryRssMb,
            lastPing: new Date(),
          })
        }
      } catch {
        if (mounted) {
          setTelemetryHeartbeat((prev) => ({
            ...prev,
            healthy: false,
            lastPing: new Date(),
          }))
        }
      }
    }

    void checkTelemetry()
    const timer = window.setInterval(checkTelemetry, 5000)
    return () => {
      mounted = false
      window.clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    setNow(new Date())
    const interval = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    const session = readAuthSession()
    if (!session?.token) return
    const evt = new EventSource(resolveApiUrl(`/api/v1/notifications/stream?token=${encodeURIComponent(session.token)}`))

    const emitSync = () => {
      window.dispatchEvent(new Event('gmritdu:data-change'))
    }

    evt.onmessage = emitSync
    evt.addEventListener('notification', emitSync)
    evt.addEventListener('booking_change', emitSync)
    evt.addEventListener('data_change', emitSync)

    return () => {
      evt.removeEventListener('notification', emitSync)
      evt.removeEventListener('booking_change', emitSync)
      evt.removeEventListener('data_change', emitSync)
      evt.close()
    }
  }, [])

  async function handleLogout() {
    try {
      await backendFetch('/api/v1/auth/logout', { method: 'POST' })
    } catch {
      // Clear client session even if network request fails
    }
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '/')
      document.title = 'GMRITDU | Autonomous Academic Management System'
    }
    clearAuthSession()
    router.replace('/login')
  }

  async function markNotificationAsRead(id?: string, notice?: { title?: string; message?: string }) {
    try {
      await backendFetch(
        id ? `/api/v1/notifications/${encodeURIComponent(id)}/read` : '/api/v1/notifications/read-all',
        { method: 'PATCH' }
      )
      window.dispatchEvent(new Event('gmritdu:data-change'))
      if (notice) {
        const hay = `${notice.title || ''} ${notice.message || ''}`.toLowerCase()
        let target: AcademicScreen | null = null
        if (hay.includes('approv')) target = 'bookings'
        else if (hay.includes('booking') || hay.includes('lab')) target = 'bookings'
        else if (hay.includes('substitut') || hay.includes('leave')) target = 'substitutions'
        else if (hay.includes('feedback') || hay.includes('ticket')) target = 'feedback'
        else if (hay.includes('exam') || hay.includes('holiday') || hay.includes('calendar')) target = 'calendar'
        else if (hay.includes('timetable') || hay.includes('upload')) target = 'ingestion'
        if (target && allowedScreens.includes(target)) {
          handleNavigate(target)
          return
        }
      }
      showToast('Notification marked as read')
    } catch {
      noticesResource.retry()
    }
  }

  function handleNavigate(id: AcademicScreen | 'profile') {
    setActiveScreen(id)
    setDrawerOpen(false)
    setNotificationsOpen(false)
    setGlobalSearch('')
  }

  useEffect(() => {
    const onNavEvent = (e: any) => {
      if (e.detail?.screen) handleNavigate(e.detail.screen)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false)
        setNotificationsOpen(false)
        setSupportModalOpen(false)
      }
    }
    window.addEventListener('gmritdu:navigate', onNavEvent)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('gmritdu:navigate', onNavEvent)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const clock = now ? getScheduleState(now) : null

  const matchedNav = useMemo(() => {
    if (!globalSearch.trim()) return []
    const q = globalSearch.trim().toLowerCase()
    const aliases: Record<string, string> = {
      my_timetable: 'timetable classes subjects schedule section',
      faculty_navigator: 'faculty navigator teachers instructor period',
      labs: 'labs practicals laboratory free finder',
      availability: 'rooms halls seminar spaces free faculty',
      bookings: 'approvals reservations lab bookings my requests',
      notifications: 'alerts notices notifications',
      telemetry: 'health system telemetry audit',
      people: 'faculty staff workload',
      substitutions: 'subs leave substitution',
      ingestion: 'upload publish timetable csv pdf',
    }
    return navItems.filter((i) => {
      const hay = `${i.label} ${i.mobileLabel || ''} ${i.id} ${aliases[i.id] || ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [navItems, globalSearch])

  return (
    <div className="min-h-screen bg-[#f3f6f5] dark:bg-[#111c24] text-[#172326] dark:text-[#edf5f8] transition-colors duration-200 max-w-full overflow-x-hidden">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:rounded-lg focus:bg-[#003135] focus:px-3 focus:py-2 focus:text-xs focus:font-bold focus:text-white focus:shadow-lg"
      >
        Skip to workspace content
      </a>
      {/* Top Universal Institutional Header */}
      <header className="fixed inset-x-0 top-0 z-40 flex h-16 items-center justify-between border-b border-[#dce4e3] dark:border-[#2e4656] bg-white/95 dark:bg-[#15222c]/95 px-4 backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setDrawerOpen(true)}
            className="grid h-10 w-10 place-items-center rounded-lg text-[#526164] dark:text-[#d0e0ea] hover:bg-[#edf2f1] dark:hover:bg-[#253b4a] lg:hidden cursor-pointer"
            aria-label="Open Navigation Drawer"
          >
            <Menu size={20} />
          </button>

          {/* Clickable Institutional Logo */}
          <button
            type="button"
            onClick={() => handleNavigate('overview')}
            className="flex items-center gap-2.5 text-left cursor-pointer hover:opacity-90 transition focus:outline-none"
            aria-label="Return to Campus Overview"
          >
            <BrandMark />
            <div className="hidden sm:block">
              <strong className="block text-sm font-bold tracking-tight text-[#003135] dark:text-[#f4f9fb]">
                GMRITDU Timetable Hub
              </strong>
              <small className="block text-[10px] text-[#7a898c] dark:text-[#a6bcc9]">Autonomous University Academic Platform</small>
            </div>
          </button>
        </div>

        {/* Global Workspace Search */}
        <div className="relative mx-4 hidden max-w-sm flex-1 md:block">
          <div className="flex h-9 items-center gap-2 rounded-lg border border-[#dce4e3] dark:border-[#395467] bg-[#f8faf9] dark:bg-[#101b23] px-3 focus-within:border-[#08747c] dark:focus-within:border-[#38e0d2] focus-within:bg-white dark:focus-within:bg-[#182732] transition">
            <Search size={15} className="text-[#758386] dark:text-[#a6bcc9]" />
            <input
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && matchedNav.length > 0) {
                  e.preventDefault()
                  handleNavigate(matchedNav[0].id)
                }
              }}
              aria-label="Jump to academic workspace"
              placeholder="Jump to academic workspace..."
              className="w-full bg-transparent text-xs outline-none text-[#172326] dark:text-white"
            />
          </div>

          {globalSearch && (
            <div className="absolute top-11 left-0 right-0 rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] p-2 shadow-xl z-50">
              {matchedNav.length > 0 ? (
                matchedNav.map(({ id, label, icon: NavIcon }) => (
                  <button
                    key={id}
                    onClick={() => handleNavigate(id)}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-[#f3f6f5] dark:hover:bg-[#0a353b]"
                  >
                    <NavIcon size={16} className="text-[#08747c] dark:text-[#55d6dc]" />
                    <span className="flex-1">{label}</span>
                    <ChevronRight size={14} className="text-[#9ba8a9]" />
                  </button>
                ))
              ) : (
                <p className="p-3 text-xs text-[#7a898c]">No matching workspaces found.</p>
              )}
            </div>
          )}
        </div>

        {/* Header Right Actions (Clock, Theme Switcher, Notifications, Avatar) */}
        <div className="flex items-center gap-2">
          {/* Real-time Bell Clock */}
          <div className="mr-2 hidden items-center gap-2.5 rounded-lg border border-[#e0e7e6] dark:border-[#124349] bg-[#f8faf9] dark:bg-[#062327] px-3 py-1.5 xl:flex">
            <Clock size={16} className="text-[#08747c] dark:text-[#55d6dc]" />
            <div>
              <strong className="block font-mono text-xs font-semibold text-[#003135] dark:text-[#55d6dc] tabular-nums">
                {now?.toLocaleTimeString('en-IN', { hour12: false }) ?? '--:--:--'}
              </strong>
              <small className="block text-[9px] text-[#7a898c] dark:text-[#7ba09d]">
                {clock ? `${clock.day} · ${clock.label}` : 'Syncing schedule'}
              </small>
            </div>
          </div>

          {/* Continuous Live Telemetry Heartbeat Pill (governors & institutional staff only) */}
          {user.role !== 'STUDENT' && (
          <button
            type="button"
            onClick={() => allowedScreens.includes('telemetry') && handleNavigate('telemetry')}
            className={`hidden md:inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
              telemetryHeartbeat.healthy
                ? 'border-emerald-200/90 dark:border-emerald-800/60 bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/90 dark:hover:bg-emerald-900/40'
                : 'border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
            }`}
            title={`Live Campus Sync: ${telemetryHeartbeat.healthy ? 'Connected' : 'Reconnecting...'} (Last checked: ${telemetryHeartbeat.lastPing.toLocaleTimeString()})`}
            aria-label="Live Campus Sync"
          >
            <span className="relative flex h-2 w-2">
              <span className={`absolute inline-flex h-full w-full animate-ping rounded-full ${telemetryHeartbeat.healthy ? 'bg-emerald-400 opacity-75' : 'bg-amber-400'}`} />
              <span className={`relative inline-flex h-2 w-2 rounded-full ${telemetryHeartbeat.healthy ? 'bg-emerald-500' : 'bg-amber-500'}`} />
            </span>
            <span className="font-mono text-[10px] tracking-wide uppercase font-bold hidden lg:inline">
              Live Sync
            </span>
          </button>
          )}

          <button
            type="button"
            onClick={() => setSupportModalOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#dce4e3] dark:border-[#124349] text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#edf2f1] dark:hover:bg-[#072d32] btn-interactive cursor-pointer"
            title="Institutional Support Helpdesk"
            aria-label="Open Institutional Support Desk"
          >
            <CircleHelp size={13} className="text-[#08747c] dark:text-[#55d6dc]" />
            <span className="hidden xl:inline">Support Desk</span>
          </button>

          {/* Theme Toggle Button (Light/Dark Mode) */}
          <button
            onClick={toggleTheme}
            className="grid h-10 w-10 place-items-center rounded-lg text-[#526164] dark:text-[#8ea5a3] hover:bg-[#edf2f1] dark:hover:bg-[#072d32] transition cursor-pointer"
            title={isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
            aria-label="Toggle Theme"
          >
            {isDark ? <Sun size={18} className="text-[#f5b842]" /> : <Moon size={18} className="text-[#08747c]" />}
          </button>

          {/* Notifications Dropdown */}
          <div className="relative" ref={notifContainerRef}>
            <button
              onClick={() => setNotificationsOpen((v) => !v)}
              className="relative grid h-10 w-10 place-items-center rounded-lg text-[#526164] dark:text-[#8ea5a3] hover:bg-[#edf2f1] dark:hover:bg-[#072d32] transition cursor-pointer"
              aria-label="Notifications"
              aria-expanded={notificationsOpen}
            >
              <Bell size={18} />
              {unreadNotices.length > 0 && (
                <span className="absolute top-2 right-2 flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#913b2c] opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#913b2c]" />
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div className="fixed left-3 right-3 top-[4.25rem] sm:absolute sm:left-auto sm:right-0 sm:top-12 sm:w-80 rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] p-3 shadow-2xl z-50 dropdown-enter">
                <div className="flex items-center justify-between border-b border-[#edf2f1] dark:border-[#124349] pb-2">
                  <strong className="text-xs font-bold text-[#003135] dark:text-[#55d6dc]">Notifications</strong>
                  {unreadNotices.length > 0 && (
                    <button
                      onClick={() => markNotificationAsRead()}
                      className="text-[10px] font-semibold text-[#08747c] dark:text-[#55d6dc] hover:underline cursor-pointer"
                    >
                      Mark all as read
                    </button>
                  )}
                </div>

                <div className="mt-2 max-h-72 overflow-y-auto divide-y divide-[#edf2f1] dark:divide-[#124349]">
                  {unreadNotices.length > 0 ? (
                    unreadNotices.map((n) => (
                      <button
                        type="button"
                        key={n.notification_id}
                        onClick={() => markNotificationAsRead(n.notification_id, n)}
                        className="w-full p-2.5 text-left hover:bg-[#f7f9f9] dark:hover:bg-[#082a2f] cursor-pointer rounded-lg transition"
                      >
                        <strong className="block text-xs font-semibold text-[#172326] dark:text-[#e2f0ef]">{n.title}</strong>
                        <p className="mt-0.5 text-[11px] text-[#647376] dark:text-[#8ea5a3] line-clamp-2">{n.message}</p>
                      </button>
                    ))
                  ) : (
                    <p className="p-4 text-center text-xs text-[#7a898c]">No unread alerts</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User Profile Pill */}
          <button
            onClick={() => handleNavigate('profile')}
            className="flex items-center gap-2 rounded-lg p-1 hover:bg-[#edf2f1] dark:hover:bg-[#072d32] transition"
          >
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#003135] text-xs font-bold text-white">
              {getAvatarInitials(user.fullName)}
            </span>
            <div className="hidden text-left sm:block">
              <strong className="block max-w-[130px] truncate text-xs font-bold text-[#003135] dark:text-[#55d6dc]">
                {user.fullName}
              </strong>
              <small className="block text-[10px] text-[#7a898c] dark:text-[#7ba09d]">{roleNames[user.role]}</small>
            </div>
            <ChevronDown size={14} className="hidden text-[#7a898c] sm:block" />
          </button>
        </div>
      </header>

      {/* Left Sidebar Navigation */}
      <aside
        aria-label="Primary sidebar navigation"
        inert={isMobileViewport && !drawerOpen}
        className={`fixed top-0 bottom-0 left-0 z-50 flex w-64 flex-col bg-[#002d31] dark:bg-gradient-to-b dark:from-[#0c373d] dark:via-[#102933] dark:to-[#111c24] dark:border-r dark:border-[#264a52] p-4 text-white transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] lg:top-16 lg:z-30 lg:w-60 ${
          drawerOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="mb-3 flex items-center justify-between lg:hidden">
          <div className="flex items-center gap-2">
            <BrandMark />
            <strong className="text-sm font-bold">GMRITDU</strong>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
            className="grid h-9 w-9 place-items-center rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mobile Quick Search inside Drawer */}
        <div className="mb-3 lg:hidden">
          <div className="relative">
            <Search size={13} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-[#87a6a4]" />
            <input
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && matchedNav.length > 0) {
                  e.preventDefault()
                  handleNavigate(matchedNav[0].id)
                }
              }}
              aria-label="Jump to module"
              placeholder="Jump to module..."
              className="h-9 w-full rounded-lg border border-white/15 bg-white/10 pl-8 pr-2.5 text-xs text-white placeholder:text-[#9bbec0] outline-none focus:border-[#55d6dc]"
            />
          </div>
          {matchedNav.length > 0 && (
            <div className="mt-1.5 rounded-lg border border-white/15 bg-[#012226] p-1 space-y-0.5">
              {matchedNav.slice(0, 5).map((item) => (
                <button
                  key={`drawer-match-${item.id}`}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-white hover:bg-white/10"
                >
                  <item.icon size={13} className="text-[#55d6dc]" />
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mb-4 rounded-xl border border-white/10 bg-white/5 p-3">
          <span className="text-[10px] text-[#87a6a4] uppercase font-semibold">Active Institutional Scope</span>
          <strong className="mt-1 block text-xs font-semibold text-white truncate">
            {user.role === 'SUPER_ADMIN'
              ? 'Campus Super Admin · University Governance'
              : user.role === 'DEAN'
              ? (deanSchool ? `${deanSchool.school_id} · ${deanSchool.name}` : 'Executive School Governance')
              : user.role === 'STUDENT'
              ? `Cohort ${user.sectionId || user.departmentId || 'Assigned'} · Enrolled Student`
              : `${user.departmentId || 'GMRIT'} · ${roleNames[user.role]}`}
          </strong>
        </div>

        <nav aria-label="Workspace modules" className="flex-1 space-y-2.5 overflow-y-auto no-scrollbar pr-0.5">
          {navGroups.map((group) => {
            const isCollapsed = Boolean(collapsedGroups[group.key]) && !group.items.some((i) => i.id === activeScreen)
            return (
              <div key={group.key} className="space-y-1">
                <button
                  type="button"
                  onClick={() => toggleNavGroup(group.key)}
                  className="flex w-full items-center justify-between px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase text-[#8ab4b7] hover:text-white transition cursor-pointer"
                >
                  <span>{group.title}</span>
                  <ChevronDown size={12} className={`transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
                </button>
                {!isCollapsed && (
                  <div className="space-y-0.5">
                    {group.items.map(({ id, label, icon: NavIcon }) => (
                      <button
                        key={id}
                        onClick={() => handleNavigate(id)}
                        aria-current={activeScreen === id ? 'page' : undefined}
                        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#55d6dc] cursor-pointer ${
                          activeScreen === id
                            ? 'bg-[#0b5055] dark:bg-[#155059] dark:border dark:border-[#38e0d2]/40 text-white shadow-xs font-semibold'
                            : 'text-[#b7ced0] hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <NavIcon size={16} aria-hidden="true" />
                        <span className="truncate">{label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </nav>

        {/* Live Sync Status Badge (governors & staff only) */}
        {user.role !== 'STUDENT' && (
          <div className="my-2.5 px-3 py-2 rounded-xl bg-black/25 border border-white/10 flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-2 text-[#9bbec0]">
              <span className={`h-2 w-2 rounded-full ${telemetryHeartbeat.healthy ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
              Live Sync
            </span>
            <span className="font-mono text-[10px] font-bold text-[#55d6dc]">
              {telemetryHeartbeat.healthy ? 'CONNECTED' : 'RECONNECTING'}
            </span>
          </div>
        )}

        <div className="border-t border-white/10 pt-3 space-y-1">
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-[#e4a597] hover:bg-white/5 cursor-pointer"
          >
            <LogOut size={16} />
            Sign Out
          </button>
        </div>
      </aside>

      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#002d31]/50 backdrop-blur-xs lg:hidden modal-backdrop"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      {/* Main Workspace Body */}
      <main id="main-content" tabIndex={-1} className="min-h-screen px-3 pt-16 pb-24 sm:px-5 lg:ml-60 lg:px-6 lg:pb-6 outline-none">
        <div key={activeScreen} className="mx-auto max-w-[1520px] view-enter">
          {activeScreen === 'profile' ? (
            <ProfileScreen
              user={user}
              onNavigate={handleNavigate}
              onLogout={handleLogout}
              isDark={isDark}
              onToggleTheme={toggleTheme}
            />
          ) : (
            <ResourceScreen
              screen={activeScreen}
              user={user}
              simulatedPeriod={simulatedPeriod}
              onSetSimulatedPeriod={setSimulatedPeriod}
              onNavigate={handleNavigate}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav aria-label="Mobile quick navigation" className="fixed inset-x-0 bottom-0 z-30 grid min-h-16 grid-cols-4 border-t border-[#dce4e3] dark:border-[#2e4656] bg-white/95 dark:bg-[#15222c]/95 px-1.5 py-1 pb-safe backdrop-blur-md lg:hidden">
        {navItems.slice(0, 3).map(({ id, label, mobileLabel, icon: NavIcon }) => {
          const active = activeScreen === id
          return (
            <button
              key={id}
              onClick={() => handleNavigate(id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl mx-0.5 py-1 text-[10px] transition focus-visible:outline-2 focus-visible:outline-[#08747c] ${
                active
                  ? 'bg-[#ebf7f6] dark:bg-[#0b3d44] text-[#08747c] dark:text-[#55d6dc] font-bold'
                  : 'text-[#647376] dark:text-[#8ea5a3] font-medium hover:bg-[#f3f6f5] dark:hover:bg-[#1f3240]'
              }`}
            >
              <NavIcon size={18} aria-hidden="true" />
              <span className="truncate max-w-[72px]">{mobileLabel || label.split(' ')[0]}</span>
            </button>
          )
        })}
        <button
          onClick={() => setDrawerOpen(true)}
          aria-label="All Tabs — Open full navigation menu"
          aria-expanded={drawerOpen}
          className="flex flex-col items-center justify-center gap-1 rounded-xl mx-0.5 py-1 text-[10px] font-medium text-[#647376] dark:text-[#8ea5a3] hover:bg-[#f3f6f5] dark:hover:bg-[#1f3240] focus-visible:outline-2 focus-visible:outline-[#08747c]"
        >
          <Menu size={18} aria-hidden="true" />
          <span>All Tabs</span>
        </button>
      </nav>

      {supportModalOpen && (
        <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true" aria-label="Institutional Support Desk">
          <div className={FORM_MODAL_SCRIM_CLASS} onClick={() => setSupportModalOpen(false)} />
          <section className={`${FORM_MODAL_PANEL_CLASS} max-w-md p-5 space-y-4`}>
            <header className="flex items-start justify-between border-b border-[#edf2f1] dark:border-[#2e4656] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-[#ebf7f6] dark:bg-[#1f3240] text-[#08747c] dark:text-[#38e0d2]">
                  <CircleHelp size={18} />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#003135] dark:text-[#f4f9fb]">Institutional Support Desk</h2>
                  <p className="text-[11px] text-[#647376] dark:text-[#a6bcc9]">Academic Operations &amp; Scheduling Help</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSupportModalOpen(false)}
                aria-label="Close support dialog"
                className={FORM_MODAL_CLOSE_CLASS}
              >
                <X size={16} />
              </button>
            </header>

            <div className="space-y-2.5 text-xs text-[#526164] dark:text-[#d0e0ea]">
              <div className="rounded-xl border border-[#e3e9e8] dark:border-[#2e4656] bg-[#f8faf9] dark:bg-[#111c24] p-3">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#08747c] dark:text-[#38e0d2]">Support Contact</span>
                <p className="mt-1 font-mono font-semibold text-[#003135] dark:text-[#f4f9fb]">timetable.support@gmrit.edu.in</p>
                <p className="mt-1 text-[11px]">Working Hours: Monday – Saturday, 09:00 AM – 05:00 PM IST</p>
              </div>
              <p className="text-[11px] leading-relaxed">
                For classroom clashes, lab equipment faults, or account access changes, log an issue directly in Campus Feedback for tracked resolution.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[#edf2f1] dark:border-[#2e4656]">
              {allowedScreens.includes('feedback') && (
                <button
                  type="button"
                  onClick={() => {
                    setSupportModalOpen(false)
                    handleNavigate('feedback')
                  }}
                  className={FORM_SUBMIT_BTN_CLASS}
                >
                  <MessageSquareText size={13} />
                  Log Ticket in Portal
                </button>
              )}
              <a
                href="mailto:timetable.support@gmrit.edu.in"
                className={FORM_CANCEL_BTN_CLASS}
              >
                <Mail size={13} className="mr-1.5" />
                Email Helpdesk
              </a>
            </div>
          </section>
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 left-4 right-4 sm:left-auto lg:bottom-6 lg:right-6 z-50 flex items-center gap-3 rounded-xl border px-4 py-3 text-xs font-semibold shadow-xl backdrop-blur-md transition-all sm:max-w-md toast-enter ${
            toast.type === 'error'
              ? 'border-red-300 dark:border-red-800 bg-red-50/95 dark:bg-red-950/90 text-red-700 dark:text-red-300'
              : toast.type === 'info'
              ? 'border-[#b9e1e4] dark:border-[#0e5a63] bg-[#eef9fa]/95 dark:bg-[#042c30]/95 text-[#003135] dark:text-[#55d6dc]'
              : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/95 dark:bg-emerald-950/90 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertTriangle size={16} className="shrink-0" />
          ) : (
            <CheckCircle2 size={16} className="shrink-0" />
          )}
          <span className="flex-1 leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  )
}
