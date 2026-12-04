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

import { useRoleScopeDepts, DepartmentOptions, FORM_MODAL_BACKDROP_CLASS, FORM_MODAL_SCRIM_CLASS, FORM_MODAL_PANEL_CLASS, FORM_MODAL_HEADER_CLASS, FORM_MODAL_CLOSE_CLASS, FORM_LABEL_CLASS, FORM_INPUT_CLASS, FORM_TEXTAREA_CLASS, FORM_CANCEL_BTN_CLASS, FORM_SUBMIT_BTN_CLASS, roleNames, ACADEMIC_DAYS, Panel, ConfirmActionModal, useBulkSelection, runBulkRequests, BulkActionBar } from '../components/shared/app-primitives'
import { FacultyAvatar, FacilityScheduleModal } from '../components/cards/domain-cards'
export function AcademicCalendarTableView({
  records,
  user,
}: {
  records: AcademicRecord[]
  user: BackendUser
}) {
  const [eventTypeFilter, setEventTypeFilter] = useState<string>('ALL')
  const [searchTerm, setSearchTerm] = useState('')
  const [sortBy, setSortBy] = useState<'date_asc' | 'date_desc' | 'type'>('date_asc')
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list')
  const [deletingEvent, setDeletingEvent] = useState<{ id: string; title: string } | null>(null)
  const [deletingLoading, setDeletingLoading] = useState(false)
  const [deletingError, setDeletingError] = useState<string | null>(null)
  const [editingEvent, setEditingEvent] = useState<{
    id: string
    title: string
    event_type: string
    event_date: string
    end_date: string
    venue: string
    department_id: string
    description: string
    affects_schedule: boolean
    status: string
  } | null>(null)
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)
  const { allowedDepts, canGovernDept } = useRoleScopeDepts(user)
  const canManageEvents = ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR'].includes(user.role)
  const canEditCalendarEvent = useCallback(
    (deptVal?: unknown) => canManageEvents && (!deptVal || canGovernDept(String(deptVal))),
    [canManageEvents, canGovernDept]
  )

  const handleSaveEditEvent = async (e: FormEvent) => {
    e.preventDefault()
    if (!editingEvent) return
    setEditSaving(true)
    setEditError(null)
    try {
      const raw = await backendFetch(`/api/v1/events/${encodeURIComponent(editingEvent.id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: editingEvent.title.trim(),
          event_type: editingEvent.event_type,
          event_date: editingEvent.event_date,
          end_date: editingEvent.end_date || null,
          venue: editingEvent.venue.trim() || null,
          department_id: editingEvent.department_id === 'ALL' ? null : editingEvent.department_id,
          description: editingEvent.description.trim(),
          affects_schedule: editingEvent.affects_schedule ? 1 : 0,
          status: editingEvent.status,
        }),
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.status === 'error' || res?.success === false) {
        throw new Error(res?.message || 'Failed to update academic event')
      }
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `Event "${editingEvent.title.trim()}" updated.`, type: 'success' },
      }))
      setEditingEvent(null)
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setEditError(err?.message || 'Failed to update event.')
    } finally {
      setEditSaving(false)
    }
  }

  const handleConfirmDeleteEvent = async () => {
    if (!deletingEvent) return
    setDeletingLoading(true)
    setDeletingError(null)
    try {
      const raw = await backendFetch(`/api/v1/events/${encodeURIComponent(deletingEvent.id)}`, {
        method: 'DELETE',
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.success === false) throw new Error(res?.message || 'Failed to delete academic event')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: res?.message || `Event "${deletingEvent.title}" removed.`, type: 'success' },
      }))
      setDeletingEvent(null)
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setDeletingError(err?.message || 'Failed to delete event.')
    } finally {
      setDeletingLoading(false)
    }
  }

  const filtered = useMemo(() => {
    let list = records.filter((r) => {
      const meta = r.meta || {}
      const et = String(meta.event_type || meta.type || r.subtitle || '').toUpperCase()
      if (eventTypeFilter !== 'ALL' && !et.includes(eventTypeFilter)) return false
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const titleMatch = r.title.toLowerCase().includes(q)
        const descMatch = String(meta.description || r.subtitle || '').toLowerCase().includes(q)
        const venueMatch = String(meta.venue || '').toLowerCase().includes(q)
        if (!titleMatch && !descMatch && !venueMatch) return false
      }
      return true
    })

    list.sort((a, b) => {
      const metaA = a.meta || {}
      const metaB = b.meta || {}
      const dateA = String(metaA.event_date || metaA.start_date || a.id)
      const dateB = String(metaB.event_date || metaB.start_date || b.id)
      if (sortBy === 'date_asc') return dateA.localeCompare(dateB)
      if (sortBy === 'date_desc') return dateB.localeCompare(dateA)
      return a.title.localeCompare(b.title)
    })

    return list
  }, [records, eventTypeFilter, searchTerm, sortBy])

  const deletableEventIds = useMemo(
    () =>
      canManageEvents
        ? filtered
            .filter((r) => canEditCalendarEvent(r.meta?.department_id))
            .map((r) => String(r.meta?.event_id || r.id))
        : [],
    [canManageEvents, filtered, canEditCalendarEvent]
  )
  const eventSel = useBulkSelection(deletableEventIds)
  const [bulkDeletingEvents, setBulkDeletingEvents] = useState(false)
  const [confirmBulkDeleteEvents, setConfirmBulkDeleteEvents] = useState(false)

  const handleBulkDeleteEvents = async () => {
    setBulkDeletingEvents(true)
    try {
      await runBulkRequests(
        eventSel.selectedList,
        (id) => `/api/v1/events/${encodeURIComponent(id)}`,
        { method: 'DELETE', label: 'academic calendar events' }
      )
      eventSel.clear()
      setConfirmBulkDeleteEvents(false)
    } finally {
      setBulkDeletingEvents(false)
    }
  }

  return (
    <div className="space-y-4">
      {canManageEvents && deletableEventIds.length > 0 && (
        <BulkActionBar
          totalCount={deletableEventIds.length}
          selectedCount={eventSel.selectedCount}
          allSelected={eventSel.allSelected}
          onToggleAll={eventSel.toggleAll}
          onClear={eventSel.clear}
          onDeleteSelected={() => setConfirmBulkDeleteEvents(true)}
          deleting={bulkDeletingEvents}
          itemLabel="calendar events"
          deleteLabel="Delete Selected"
        />
      )}
      {confirmBulkDeleteEvents && (
        <ConfirmActionModal
          title="Delete Selected Calendar Events?"
          subject={`${eventSel.selectedCount} selected event(s)`}
          description="Removes all selected holidays, exam notices, and academic events from the calendar."
          confirmLabel={`Delete ${eventSel.selectedCount} Events`}
          loading={bulkDeletingEvents}
          onClose={() => setConfirmBulkDeleteEvents(false)}
          onConfirm={handleBulkDeleteEvents}
        />
      )}
      {/* Control Suite */}
      <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs">
        <div className="relative w-full sm:w-80">
          <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#758386]" />
          <input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search academic dates, examinations, holidays..."
            className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-9 pr-3 text-xs outline-none focus:border-[#08747c]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1">
            {(['ALL', 'EXAMINATION', 'HOLIDAY', 'COMMENCEMENT', 'SYMPOSIUM'] as const).map((type) => (
              <button
                key={type}
                onClick={() => setEventTypeFilter(type)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${eventTypeFilter === type
                    ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                    : 'text-[#647376] dark:text-[#8ea5a3]'
                  }`}
              >
                {type === 'ALL' ? 'All Events' : type === 'EXAMINATION' ? 'Exams' : type.charAt(0) + type.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
          >
            <option value="date_asc">Chronological (Earliest)</option>
            <option value="date_desc">Latest First</option>
            <option value="type">Event Type</option>
          </select>

          <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`rounded-md p-1.5 transition cursor-pointer ${viewMode === 'list' ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs' : 'text-[#647376] dark:text-[#8ea5a3]'
                }`}
            >
              <List size={14} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Card grid view"
              className={`rounded-md p-1.5 transition cursor-pointer ${viewMode === 'grid' ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs' : 'text-[#647376] dark:text-[#8ea5a3]'
                }`}
            >
              <Grid2X2 size={14} />
            </button>
          </div>
        </div>
      </Panel>

      {/* Responsive Event Cards Grid (always shown in grid mode OR on mobile < md) */}
      <div className={`${viewMode === 'grid' ? 'grid sm:grid-cols-2 lg:grid-cols-3 gap-3' : 'md:hidden space-y-2.5'} stagger-grid`}>
        {filtered.length === 0 ? (
          <Panel className="p-6 text-center text-xs text-[#7a898c] sm:col-span-2 lg:col-span-3">
            No academic calendar events matched.
          </Panel>
        ) : (
          filtered.map((r) => {
            const meta = r.meta || {}
            const eventDate = String(meta.event_date || meta.start_date || '')
            const endDate = meta.end_date ? String(meta.end_date) : null
            const eventType = String(meta.event_type || meta.type || r.subtitle || 'ACADEMIC').toUpperCase()
            const affectsTimetable = Boolean(meta.affects_timetable ?? meta.affects_schedule ?? (eventType === 'HOLIDAY'))
            const venue = String(meta.venue || 'GMRIT Campus')
            const dept = String(meta.department_id || 'All Autonomous Depts')
            const description = String(meta.description || r.subtitle || '')
            const formattedType = eventType.charAt(0) + eventType.slice(1).toLowerCase()

            return (
              <Panel key={`card-${r.id}`} className="p-3.5 border border-[#dce4e3] dark:border-[#124349] flex flex-col justify-between gap-2.5 card-interactive">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-[#003135] dark:text-[#55d6dc]">
                      {eventDate}{endDate && endDate !== eventDate ? ` → ${endDate}` : ''}
                    </span>
                    <span className={`font-mono text-[9px] font-bold px-2 py-0.5 rounded-full ${eventType === 'HOLIDAY'
                        ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300'
                        : eventType === 'EXAMINATION'
                          ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                          : 'bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]'
                      }`}>
                      {formattedType}
                    </span>
                  </div>
                  <h4 className="mt-1.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe]">{r.title}</h4>
                  {description && (
                    <p className="mt-0.5 text-[11px] text-[#647376] dark:text-[#8ea5a3] line-clamp-2">{description}</p>
                  )}
                </div>
                <div className="pt-2 border-t border-[#edf2f1] dark:border-[#124349] flex items-center justify-between gap-2 text-[10px]">
                  <span className={affectsTimetable ? 'font-semibold text-amber-600 dark:text-amber-400' : 'font-semibold text-emerald-600 dark:text-emerald-400'}>
                    {affectsTimetable ? 'Suspends Classes' : 'Regular Schedule'} · {dept}
                  </span>
                  {canEditCalendarEvent(meta.department_id) && (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditError(null)
                          setEditingEvent({
                            id: String(meta.event_id || r.id),
                            title: r.title,
                            event_type: eventType,
                            event_date: eventDate,
                            end_date: endDate || '',
                            venue: String(meta.venue || ''),
                            department_id: meta.department_id ? String(meta.department_id) : 'ALL',
                            description,
                            affects_schedule: affectsTimetable,
                            status: String(meta.status || 'UPCOMING'),
                          })
                        }}
                        className="rounded border border-[#d6dfde] dark:border-[#124349] px-2 py-0.5 text-[10px] font-semibold text-[#08747c] dark:text-[#55d6dc]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeletingError(null)
                          setDeletingEvent({ id: String(meta.event_id || r.id), title: r.title })
                        }}
                        className="rounded border border-red-200 dark:border-red-900/40 px-2 py-0.5 text-[10px] font-semibold text-red-600"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </Panel>
            )
          })
        )}
      </div>

      {/* Calendar Ledger Table (Desktop list mode) */}
      {viewMode === 'list' && (
        <div className="hidden md:block overflow-auto max-h-[calc(100vh-295px)] rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
          <table className="w-full min-w-[900px] border-collapse text-left text-xs stagger-table">
            <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#031d21]">
              <tr className="border-b border-[#dce4e3] dark:border-[#124349]">
                {canManageEvents && (
                  <th className="w-9 p-3">
                    <input
                      type="checkbox"
                      checked={eventSel.allSelected}
                      onChange={eventSel.toggleAll}
                      aria-label="Select all calendar events"
                      className="h-3.5 w-3.5 rounded accent-[#08747c] cursor-pointer"
                    />
                  </th>
                )}
                <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Event Date & Duration</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Event Designation & Subject</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Classification</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Timetable Impact</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Target Scope / Dept</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Campus Venue</th>
                {canManageEvents && (
                  <th className="p-3 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Actions</th>
                )}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={canManageEvents ? 7 : 6} className="p-8 text-center text-[#7a898c]">
                    No academic calendar events matched.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => {
                  const meta = r.meta || {}
                  const eventDate = String(meta.event_date || meta.start_date || '')
                  const endDate = meta.end_date ? String(meta.end_date) : null
                  const eventType = String(meta.event_type || meta.type || r.subtitle || 'ACADEMIC').toUpperCase()
                  const affectsTimetable = Boolean(meta.affects_timetable ?? meta.affects_schedule ?? (eventType === 'HOLIDAY'))
                  const venue = String(meta.venue || 'GMRIT Campus')
                  const dept = String(meta.department_id || 'All Autonomous Depts')
                  const description = String(meta.description || r.subtitle || '')

                  const evtId = String(meta.event_id || r.id)
                  const canGovRow = canEditCalendarEvent(meta.department_id)
                  return (
                    <tr key={r.id} className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors">
                      {canManageEvents && (
                        <td className="p-3">
                          {canGovRow && (
                            <input
                              type="checkbox"
                              checked={eventSel.isSelected(evtId)}
                              onChange={() => eventSel.toggle(evtId)}
                              aria-label={`Select ${r.title}`}
                              className="h-3.5 w-3.5 rounded accent-[#08747c] cursor-pointer"
                            />
                          )}
                        </td>
                      )}
                      <td className="p-3">
                        <span className="font-mono text-xs font-bold text-[#003135] dark:text-[#55d6dc] block">
                          {eventDate}
                        </span>
                        {endDate && endDate !== eventDate && (
                          <span className="font-mono text-[10px] text-[#7a898c] dark:text-[#7ba09d] block">
                            thru {endDate}
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        <span className="font-semibold text-slate-900 dark:text-slate-100 text-xs block">
                          {r.title}
                        </span>
                        {description && (
                          <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3] mt-0.5 line-clamp-2">
                            {description}
                          </p>
                        )}
                      </td>
                      <td className="p-3">
                        <span className={`inline-block font-mono text-[9px] font-bold px-2 py-0.5 rounded-full ${eventType === 'HOLIDAY'
                            ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300'
                            : eventType === 'EXAMINATION'
                              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                              : 'bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]'
                          }`}>
                          {eventType}
                        </span>
                      </td>
                      <td className="p-3">
                        {affectsTimetable ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-xs text-amber-600 dark:text-amber-400">
                            <ShieldAlert size={13} />
                            Suspends Classes
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-xs text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 size={13} />
                            Regular Schedule
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        <span className="font-mono text-[11px] font-medium text-slate-700 dark:text-slate-300">
                          {dept}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                          {venue}
                        </span>
                      </td>
                      {canManageEvents && (
                        <td className="p-3 text-right">
                          {canGovRow ? (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditError(null)
                                  setEditingEvent({
                                    id: String(meta.event_id || r.id),
                                    title: r.title,
                                    event_type: eventType,
                                    event_date: eventDate,
                                    end_date: endDate || '',
                                    venue: String(meta.venue || ''),
                                    department_id: meta.department_id ? String(meta.department_id) : 'ALL',
                                    description,
                                    affects_schedule: affectsTimetable,
                                    status: String(meta.status || 'UPCOMING'),
                                  })
                                }}
                                title="Edit academic event"
                                className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-[11px] font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#ebf7f6] dark:hover:bg-[#0a353b] btn-interactive cursor-pointer"
                              >
                                <Pencil size={12} />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeletingError(null)
                                  setDeletingEvent({ id: String(meta.event_id || r.id), title: r.title })
                                }}
                                title="Delete academic event"
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50/70 dark:bg-[#331114]/70 px-2.5 py-1 text-[11px] font-semibold text-red-600 dark:text-red-300 hover:bg-red-100 dark:hover:bg-[#41171b] btn-interactive cursor-pointer"
                              >
                                <Trash2 size={12} />
                                Delete
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-[#7a898c]">View only</span>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {editingEvent && (
        <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
          <div className={FORM_MODAL_SCRIM_CLASS} onClick={() => setEditingEvent(null)} />
          <div className={`${FORM_MODAL_PANEL_CLASS} max-w-lg`}>
            <header className={FORM_MODAL_HEADER_CLASS}>
              <div className="min-w-0 flex-1 pr-3">
                <span className="font-mono text-[10px] font-bold uppercase text-[#08747c] dark:text-[#38e0d2]">
                  Academic Calendar Modification
                </span>
                <h2 className="text-sm font-bold text-[#003135] dark:text-[#f4f9fb] truncate">
                  Edit Event · {editingEvent.title}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close event editor"
                onClick={() => setEditingEvent(null)}
                className={FORM_MODAL_CLOSE_CLASS}
              >
                <X size={16} />
              </button>
            </header>
            <form onSubmit={handleSaveEditEvent} className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
              {editError && (
                <div className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 p-2.5 text-xs text-red-700 dark:text-red-300">
                  {editError}
                </div>
              )}
              <div>
                <label className={FORM_LABEL_CLASS}>Event Title *</label>
                <input
                  required
                  value={editingEvent.title}
                  onChange={(e) => setEditingEvent((ev) => ev ? { ...ev, title: e.target.value } : ev)}
                  className={FORM_INPUT_CLASS}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={FORM_LABEL_CLASS}>Event Type</label>
                  <select
                    value={editingEvent.event_type}
                    onChange={(e) => setEditingEvent((ev) => ev ? { ...ev, event_type: e.target.value } : ev)}
                    className={`${FORM_INPUT_CLASS} font-semibold`}
                  >
                    {['HOLIDAY', 'EXAM', 'EXAMINATION', 'COMMENCEMENT', 'SYMPOSIUM', 'SEMINAR', 'FEST', 'WORKSHOP', 'GENERAL'].map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>Target Department</label>
                  <select
                    value={editingEvent.department_id}
                    disabled={!canManageEvents}
                    onChange={(e) => setEditingEvent((ev) => ev ? { ...ev, department_id: e.target.value } : ev)}
                    className={`${FORM_INPUT_CLASS} font-semibold`}
                  >
                    <DepartmentOptions
                      showAllOption={canManageEvents}
                      allLabel="University-Wide"
                      includeValue={editingEvent.department_id}
                      allowedDepts={allowedDepts}
                    />
                  </select>
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>Start Date *</label>
                  <input
                    required
                    type="date"
                    value={editingEvent.event_date}
                    onChange={(e) => setEditingEvent((ev) => ev ? { ...ev, event_date: e.target.value } : ev)}
                    className={FORM_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>End Date</label>
                  <input
                    type="date"
                    value={editingEvent.end_date}
                    onChange={(e) => setEditingEvent((ev) => ev ? { ...ev, end_date: e.target.value } : ev)}
                    className={FORM_INPUT_CLASS}
                  />
                </div>
              </div>
              <div>
                <label className={FORM_LABEL_CLASS}>Campus Venue</label>
                <input
                  value={editingEvent.venue}
                  onChange={(e) => setEditingEvent((ev) => ev ? { ...ev, venue: e.target.value } : ev)}
                  className={FORM_INPUT_CLASS}
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-[#003135] dark:text-[#f4f9fb] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingEvent.affects_schedule}
                  onChange={(e) => setEditingEvent((ev) => ev ? { ...ev, affects_schedule: e.target.checked } : ev)}
                />
                Suspends regular class timetable
              </label>
              <div>
                <label className={FORM_LABEL_CLASS}>Description</label>
                <textarea
                  rows={2}
                  value={editingEvent.description}
                  onChange={(e) => setEditingEvent((ev) => ev ? { ...ev, description: e.target.value } : ev)}
                  className={FORM_TEXTAREA_CLASS}
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#e3e9e8] dark:border-[#2e4656]">
                <button type="button" onClick={() => setEditingEvent(null)} className={FORM_CANCEL_BTN_CLASS}>
                  Cancel
                </button>
                <button type="submit" disabled={editSaving} className={FORM_SUBMIT_BTN_CLASS}>
                  {editSaving ? <LoaderCircle size={13} className="animate-spin" /> : <Save size={13} />}
                  Save Event
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletingEvent && (
        <ConfirmActionModal
          title="Delete Academic Event?"
          subject={deletingEvent.title}
          description="This calendar notice or exam window will be permanently removed."
          confirmLabel="Delete Event"
          loading={deletingLoading}
          error={deletingError}
          onClose={() => setDeletingEvent(null)}
          onConfirm={handleConfirmDeleteEvent}
        />
      )}
    </div>
  )
}

export const USER_DIR_ROLES = [
  'SUPER_ADMIN',
  'DEAN',
  'DEPT_ADMIN',
  'COORDINATOR',
  'TEACHING_STAFF',
  'NON_TEACHING_STAFF',
  'STUDENT',
] as const
export const USER_DIR_STATUSES = ['ACTIVE', 'PENDING_APPROVAL', 'SUSPENDED'] as const

export type UserFormState = {
  full_name: string
  email: string
  pnrno: string
  mobile_number: string
  role: string
  department_id: string
  password: string
  status: string
}

export const EMPTY_USER_FORM: UserFormState = {
  full_name: '',
  email: '',
  pnrno: '',
  mobile_number: '',
  role: 'TEACHING_STAFF',
  department_id: 'CSE',
  password: '',
  status: 'ACTIVE',
}

export function UserAccountFormModal({
  mode,
  subjectTitle,
  form,
  onChange,
  allowedRoles,
  lockedDepartment,
  allowedDepts = null,
  actionLoading,
  actionError,
  onClose,
  onSubmit,
}: {
  mode: 'create' | 'edit'
  subjectTitle?: string
  form: UserFormState
  onChange: React.Dispatch<React.SetStateAction<UserFormState>>
  allowedRoles: string[]
  lockedDepartment?: string | null
  allowedDepts?: Set<string> | null
  actionLoading: boolean
  actionError: string
  onClose: () => void
  onSubmit: () => void
}) {
  const isEdit = mode === 'edit'
  const roleOptions = allowedRoles.includes(form.role) ? allowedRoles : [form.role, ...allowedRoles]

  return (
    <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
      <div className={FORM_MODAL_SCRIM_CLASS} onClick={onClose} />
      <div className={`${FORM_MODAL_PANEL_CLASS} max-w-lg`}>
        <header className={FORM_MODAL_HEADER_CLASS}>
          <div>
            <span className="font-mono text-[10px] font-bold uppercase text-[#08747c] dark:text-[#38e0d2]">
              User Access Governance
            </span>
            <h3 className="font-bold text-sm text-[#003135] dark:text-[#f4f9fb]">
              {isEdit ? 'Edit User Account' : 'Add New User Account'}
            </h3>
            <p className="text-[11px] text-[#647376] dark:text-[#a6bcc9]">
              {isEdit ? `Modifying: ${subjectTitle || form.full_name}` : 'Register Faculty, Technical Staff, Coordinator, or Student credentials'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close user account modal"
            className={FORM_MODAL_CLOSE_CLASS}
          >
            <X size={16} />
          </button>
        </header>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            onSubmit()
          }}
          className="overflow-y-auto flex-1"
        >
          <div className="px-5 py-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className={FORM_LABEL_CLASS}>
                Full Name *
              </label>
              <input
                value={form.full_name}
                onChange={(e) => onChange((f) => ({ ...f, full_name: e.target.value }))}
                className={FORM_INPUT_CLASS}
                placeholder="Dr. / Mr. / Ms. Full Name"
                required
              />
            </div>
            <div>
              <label className={FORM_LABEL_CLASS}>
                Staff ID / Student No *
              </label>
              <input
                value={form.pnrno}
                onChange={(e) => onChange((f) => ({ ...f, pnrno: e.target.value }))}
                className={`${FORM_INPUT_CLASS} font-mono`}
                placeholder="Faculty Staff ID or Student No"
                required
              />
            </div>
            <div>
              <label className={FORM_LABEL_CLASS}>
                Mobile Number
              </label>
              <input
                value={form.mobile_number}
                onChange={(e) => onChange((f) => ({ ...f, mobile_number: e.target.value }))}
                className={`${FORM_INPUT_CLASS} font-mono`}
                placeholder="9876543210"
              />
            </div>
            <div className="sm:col-span-2">
              <label className={FORM_LABEL_CLASS}>
                Official Email *
              </label>
              <input
                value={form.email}
                onChange={(e) => onChange((f) => ({ ...f, email: e.target.value }))}
                type="email"
                className={`${FORM_INPUT_CLASS} font-mono`}
                placeholder="name@gmrit.edu.in"
                required
              />
            </div>
            <div>
              <label className={FORM_LABEL_CLASS}>
                Role *
              </label>
              <select
                value={form.role}
                onChange={(e) => onChange((f) => ({ ...f, role: e.target.value }))}
                className={`${FORM_INPUT_CLASS} font-semibold`}
              >
                {roleOptions.map((r) => (
                  <option key={r} value={r}>
                    {roleNames[r as BackendRole] || r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={FORM_LABEL_CLASS}>
                Department
              </label>
              <select
                value={lockedDepartment || form.department_id}
                disabled={Boolean(lockedDepartment)}
                onChange={(e) => onChange((f) => ({ ...f, department_id: e.target.value }))}
                className={`${FORM_INPUT_CLASS} font-semibold`}
              >
                <DepartmentOptions includeValue={lockedDepartment || form.department_id} allowedDepts={allowedDepts} />
              </select>
            </div>
            <div>
              <label className={FORM_LABEL_CLASS}>
                Status
              </label>
              <select
                value={form.status}
                onChange={(e) => onChange((f) => ({ ...f, status: e.target.value }))}
                className={`${FORM_INPUT_CLASS} font-semibold`}
              >
                {USER_DIR_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={FORM_LABEL_CLASS}>
                {isEdit ? 'New Password (blank = keep)' : 'Password *'}
              </label>
              <input
                value={form.password}
                onChange={(e) => onChange((f) => ({ ...f, password: e.target.value }))}
                type="password"
                className={FORM_INPUT_CLASS}
                placeholder={isEdit ? '(leave blank to keep)' : 'Min 6 characters'}
                required={!isEdit}
              />
            </div>
            {actionError && (
              <div className="sm:col-span-2 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-600 dark:text-red-300">
                {actionError}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[#e3e9e8] dark:border-[#2e4656] bg-[#fafcfc] dark:bg-[#1f3240]/60">
            <button
              type="button"
              onClick={onClose}
              className={FORM_CANCEL_BTN_CLASS}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={actionLoading}
              className={FORM_SUBMIT_BTN_CLASS}
            >
              {actionLoading ? (
                <>
                  <LoaderCircle size={12} className="animate-spin" />
                  {isEdit ? 'Saving...' : 'Creating...'}
                </>
              ) : isEdit ? (
                <>
                  <Save size={12} /> Save Changes
                </>
              ) : (
                <>
                  <UserPlus size={12} /> Create Account
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function UserDeleteConfirmModal({
  targetUser,
  actionLoading,
  actionError,
  onClose,
  onConfirm,
}: {
  targetUser: AcademicRecord
  actionLoading: boolean
  actionError: string
  onClose: () => void
  onConfirm: () => void
}) {
  const meta = targetUser.meta || {}
  return (
    <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
      <div className={FORM_MODAL_SCRIM_CLASS} onClick={onClose} />
      <div className={`${FORM_MODAL_PANEL_CLASS} max-w-sm`}>
        <div className="px-5 py-5 text-center">
          <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-950/50 flex items-center justify-center mx-auto mb-3">
            <AlertTriangle size={22} className="text-red-500 dark:text-red-400" />
          </div>
          <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 mb-1">Delete User Account?</h3>
          <p className="text-xs text-[#647376] dark:text-[#a6bcc9] mb-1">You are about to permanently delete:</p>
          <p className="text-xs font-semibold text-[#003135] dark:text-[#38e0d2]">
            {targetUser.title} ({String(meta.pnrno || meta.pnr || targetUser.id)})
          </p>
          <p className="text-[11px] font-mono text-[#7a898c] dark:text-[#a6bcc9] mt-0.5 mb-3">{String(meta.email || '')}</p>
          <p className="text-[11px] text-red-500 dark:text-red-300 font-semibold mb-4">This action cannot be undone.</p>
          {actionError && (
            <div className="mb-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-600 dark:text-red-300">
              {actionError}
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
              disabled={actionLoading}
              className="flex-1 h-9 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition disabled:opacity-60 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {actionLoading ? (
                <>
                  <LoaderCircle size={12} className="animate-spin" /> Deleting...
                </>
              ) : (
                <>
                  <Trash2 size={12} /> Delete Permanently
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function UsersDirectoryTableView({
  records,
  user,
}: {
  records: AcademicRecord[]
  user: BackendUser
}) {
  const [roleFilter, setRoleFilter] = useState<string>('ALL')
  const [deptFilter, setDeptFilter] = useState<string>('ALL')
  const [searchTerm, setSearchTerm] = useState('')
  const [sortBy, setSortBy] = useState<'name_asc' | 'role' | 'dept'>('name_asc')
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingUser, setEditingUser] = useState<AcademicRecord | null>(null)
  const [deletingUser, setDeletingUser] = useState<AcademicRecord | null>(null)
  const [actionLoading, setActionLoading] = useState(false)
  const [actionError, setActionError] = useState('')

  const creatableRoles = useMemo<string[]>(() => {
    if (user.role === 'SUPER_ADMIN') return [...USER_DIR_ROLES]
    if (user.role === 'DEAN') return ['DEPT_ADMIN', 'COORDINATOR', 'TEACHING_STAFF', 'NON_TEACHING_STAFF', 'STUDENT']
    if (user.role === 'DEPT_ADMIN') return ['COORDINATOR', 'TEACHING_STAFF', 'NON_TEACHING_STAFF', 'STUDENT']
    if (user.role === 'COORDINATOR') return ['TEACHING_STAFF', 'NON_TEACHING_STAFF', 'STUDENT']
    return []
  }, [user.role])

  const { allowedDepts, defaultDept, canGovernDept } = useRoleScopeDepts(user)
  const canManageUsers = creatableRoles.length > 0
  const lockedDept = ['DEPT_ADMIN', 'COORDINATOR'].includes(user.role)
    ? String(user.departmentId || 'CSE').toUpperCase()
    : null
  const visibleFilterRoles = useMemo(
    () =>
      user.role === 'SUPER_ADMIN'
        ? USER_DIR_ROLES
        : USER_DIR_ROLES.filter((r) => r === user.role || creatableRoles.includes(r)),
    [user.role, creatableRoles]
  )

  const canManageRow = (rowRole: string, rowDept: string) => {
    if (!canManageUsers) return false
    if (!creatableRoles.includes(rowRole)) return false
    return canGovernDept(rowDept)
  }

  const [form, setForm] = useState<UserFormState>(() => ({
    ...EMPTY_USER_FORM,
    department_id: lockedDept || defaultDept,
    role: creatableRoles.includes('TEACHING_STAFF') ? 'TEACHING_STAFF' : (creatableRoles[0] || 'STUDENT'),
  }))

  const openAddModal = () => {
    setForm({
      ...EMPTY_USER_FORM,
      department_id: lockedDept || defaultDept,
      role: creatableRoles.includes('TEACHING_STAFF') ? 'TEACHING_STAFF' : (creatableRoles[0] || 'STUDENT'),
    })
    setActionError('')
    setShowAddModal(true)
  }

  useEffect(() => {
    const handler = () => openAddModal()
    window.addEventListener('gmritdu:open-add-user', handler)
    return () => window.removeEventListener('gmritdu:open-add-user', handler)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedDept, user.role])

  const filtered = useMemo(() => {
    let list = records.filter((r) => {
      const meta = r.meta || {}
      const role = String(meta.role || '').toUpperCase()
      if (roleFilter !== 'ALL' && role !== roleFilter) return false
      const dept = String(meta.department_id || 'CSE').toUpperCase()
      if (deptFilter !== 'ALL' && dept !== deptFilter) return false
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const nameMatch = r.title.toLowerCase().includes(q)
        const emailMatch = String(meta.email || '').toLowerCase().includes(q)
        const pnrMatch = String(meta.pnrno || meta.pnr || r.id).toLowerCase().includes(q)
        if (!nameMatch && !emailMatch && !pnrMatch) return false
      }
      return true
    })
    list.sort((a, b) => {
      const metaA = a.meta || {}
      const metaB = b.meta || {}
      if (sortBy === 'name_asc') return a.title.localeCompare(b.title)
      if (sortBy === 'role') return String(metaA.role || '').localeCompare(String(metaB.role || ''))
      if (sortBy === 'dept') return String(metaA.department_id || '').localeCompare(String(metaB.department_id || ''))
      return 0
    })
    return list
  }, [records, roleFilter, deptFilter, searchTerm, sortBy])

  function openEditModal(r: AcademicRecord) {
    const meta = r.meta || {}
    setForm({
      full_name: r.title,
      email: String(meta.email || ''),
      pnrno: String(meta.pnrno || meta.pnr || r.id),
      mobile_number: String(meta.mobile_number || ''),
      role: String(meta.role || 'TEACHING_STAFF'),
      department_id: lockedDept || String(meta.department_id || 'CSE'),
      password: '',
      status: String(r.status || meta.status || 'ACTIVE'),
    })
    setActionError('')
    setEditingUser(r)
  }

  async function handleCreate() {
    if (!form.full_name.trim() || !form.email.trim() || !form.pnrno.trim() || !form.password) {
      setActionError('Full name, email, Staff ID / Student No, and password are required.')
      return
    }
    setActionLoading(true)
    setActionError('')
    try {
      const payload = {
        ...form,
        department_id: lockedDept || form.department_id,
      }
      const res = await backendFetch('/api/v1/admin/users', { method: 'POST', body: JSON.stringify(payload) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.success) throw new Error(data.message || 'Failed to create user')
      setShowAddModal(false)
      window.dispatchEvent(new CustomEvent('gmritdu:toast', { detail: { message: data.message || 'User created', type: 'success' } }))
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setActionError(err.message || 'Unable to complete request.')
    } finally {
      setActionLoading(false)
    }
  }

  async function handleUpdate() {
    if (!editingUser) return
    if (!form.full_name.trim() || !form.email.trim() || !form.pnrno.trim()) {
      setActionError('Full name, email, and Staff ID / Student No are required.')
      return
    }
    setActionLoading(true)
    setActionError('')
    try {
      const payload: Record<string, string> = {
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        pnrno: form.pnrno.trim(),
        mobile_number: form.mobile_number.trim(),
        role: form.role,
        department_id: lockedDept || form.department_id,
        status: form.status,
      }
      if (form.password.trim()) payload.password = form.password.trim()
      const targetUserId = String(editingUser.meta?.user_id || editingUser.id)
      const res = await backendFetch(`/api/v1/admin/users/${encodeURIComponent(targetUserId)}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.success) throw new Error(data.message || 'Failed to update user')
      setEditingUser(null)
      window.dispatchEvent(new CustomEvent('gmritdu:toast', { detail: { message: data.message || 'User updated', type: 'success' } }))
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setActionError(err.message || 'Unable to complete request.')
    } finally {
      setActionLoading(false)
    }
  }

  async function handleDelete() {
    if (!deletingUser) return
    setActionLoading(true)
    setActionError('')
    try {
      const targetUserId = String(deletingUser.meta?.user_id || deletingUser.id)
      const res = await backendFetch(`/api/v1/admin/users/${encodeURIComponent(targetUserId)}`, { method: 'DELETE' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.success) throw new Error(data.message || 'Failed to delete user')
      setDeletingUser(null)
      window.dispatchEvent(new CustomEvent('gmritdu:toast', { detail: { message: data.message || 'User deleted', type: 'success' } }))
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setActionError(err.message || 'Unable to complete request.')
    } finally {
      setActionLoading(false)
    }
  }

  const statusColor = (s: string) =>
    s === 'ACTIVE'
      ? 'text-emerald-600 dark:text-emerald-400'
      : s === 'SUSPENDED'
        ? 'text-red-500 dark:text-red-400'
        : 'text-amber-500 dark:text-amber-400'
  const statusIcon = (s: string) =>
    s === 'ACTIVE' ? <CheckCircle2 size={12} /> : s === 'SUSPENDED' ? <XCircle size={12} /> : <Clock size={12} />

  const deletableUserIds = useMemo(
    () =>
      filtered
        .filter((r) => {
          const meta = r.meta || {}
          const role = String(meta.role || 'STUDENT').toUpperCase()
          const dept = String(meta.department_id || 'CSE')
          return user.userId !== r.id && canManageRow(role, dept)
        })
        .map((r) => String(r.meta?.user_id || r.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filtered, user.userId, canManageUsers, creatableRoles]
  )
  const userSel = useBulkSelection(deletableUserIds)
  const [bulkDeletingUsers, setBulkDeletingUsers] = useState(false)
  const [confirmBulkDeleteUsers, setConfirmBulkDeleteUsers] = useState(false)

  async function handleBulkDeleteUsers() {
    setBulkDeletingUsers(true)
    try {
      await runBulkRequests(
        userSel.selectedList,
        (id) => `/api/v1/admin/users/${encodeURIComponent(id)}`,
        { method: 'DELETE', label: 'user accounts' }
      )
      userSel.clear()
      setConfirmBulkDeleteUsers(false)
    } finally {
      setBulkDeletingUsers(false)
    }
  }

  return (
    <div className="space-y-4">
      {canManageUsers && deletableUserIds.length > 0 && (
        <BulkActionBar
          totalCount={deletableUserIds.length}
          selectedCount={userSel.selectedCount}
          allSelected={userSel.allSelected}
          onToggleAll={userSel.toggleAll}
          onClear={userSel.clear}
          onDeleteSelected={() => setConfirmBulkDeleteUsers(true)}
          deleting={bulkDeletingUsers}
          itemLabel="user accounts"
          deleteLabel="Delete Selected"
        />
      )}
      {confirmBulkDeleteUsers && (
        <ConfirmActionModal
          title="Delete Selected User Accounts?"
          subject={`${userSel.selectedCount} selected user account(s)`}
          description="Permanently removes all selected accounts from portal access and directory listings."
          confirmLabel={`Delete ${userSel.selectedCount} Users`}
          loading={bulkDeletingUsers}
          onClose={() => setConfirmBulkDeleteUsers(false)}
          onConfirm={handleBulkDeleteUsers}
        />
      )}
      {user.role !== 'SUPER_ADMIN' && (
        <div className="rounded-xl border border-[#c3e2df] dark:border-[#2e4656] bg-[#eef8f7] dark:bg-[#182732] px-4 py-2.5 text-xs text-[#003135] dark:text-[#d0e0ea] flex flex-wrap items-center justify-between gap-2">
          <span>
            {user.role === 'COORDINATOR'
              ? `Department Coordinator Governance (${lockedDept}): Register & manage Faculty, Technical Staff, and Students for your branch.`
              : user.role === 'DEPT_ADMIN'
                ? `Head of Department Governance (${lockedDept}): Register Branch Coordinators, Faculty, Technical Staff, and Students.`
                : 'Executive School Dean Governance: Register & manage HODs, Branch Coordinators, Faculty, Staff, and Students within your School.'}
          </span>
          <span className="text-[11px] font-semibold text-[#08747c] dark:text-[#38e0d2]">
            Self-registration restricted to Students only
          </span>
        </div>
      )}

      <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#2e4656] bg-white dark:bg-[#182732] rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs">
        <div className="relative w-full sm:w-80">
          <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#758386] dark:text-[#a6bcc9]" />
          <input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by name, official email, or ID / Student No..."
            className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#2e4656] bg-white dark:bg-[#111c24] pl-9 pr-3 text-xs text-[#172326] dark:text-[#f4f9fb] outline-none focus:border-[#08747c] dark:focus:border-[#38e0d2]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#2e4656] bg-white dark:bg-[#111c24] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#38e0d2] outline-none"
          >
            <option value="ALL">All Scoped Roles ({records.length})</option>
            {visibleFilterRoles.map((r) => (
              <option key={r} value={r}>
                {roleNames[r]}
              </option>
            ))}
          </select>
          {!lockedDept && (
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#2e4656] bg-white dark:bg-[#111c24] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#38e0d2] outline-none"
            >
              <DepartmentOptions showAllOption allLabel="All Departments" includeValue={deptFilter} allowedDepts={allowedDepts} />
            </select>
          )}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#2e4656] bg-white dark:bg-[#111c24] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#38e0d2] outline-none"
          >
            <option value="name_asc">Name (A-Z)</option>
            <option value="role">Role Hierarchy</option>
            <option value="dept">Department (A-Z)</option>
          </select>
        </div>
      </Panel>

      {/* Mobile User Cards (< md) */}
      <div className="md:hidden space-y-2.5 stagger-grid">
        {filtered.length === 0 ? (
          <Panel className="p-6 text-center text-xs text-[#7a898c]">
            No user identities found matching current filters.
          </Panel>
        ) : (
          filtered.map((r) => {
            const meta = r.meta || {}
            const role = String(meta.role || 'STUDENT').toUpperCase()
            const dept = String(meta.department_id || 'CSE')
            const email = String(meta.email || '')
            const pnr = String(meta.pnrno || meta.pnr || r.id)
            const accStatus = String(r.status || meta.status || 'ACTIVE')
            const isSelf = user.userId === r.id
            const canEditThisRow = canManageRow(role, dept)

            return (
              <Panel key={`card-${r.id}`} className="p-3.5 space-y-2 border border-[#dce4e3] dark:border-[#2e4656]">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FacultyAvatar name={r.title} size="sm" />
                    <div className="min-w-0">
                      <span className="font-semibold text-[#003135] dark:text-[#f4f9fb] text-xs block truncate">{r.title}</span>
                      <span className="font-mono text-[10px] text-[#08747c] dark:text-[#38e0d2] font-bold">{pnr} · {dept}</span>
                    </div>
                  </div>
                  <span className={`shrink-0 inline-flex items-center gap-1 text-[10px] font-bold ${statusColor(accStatus)}`}>
                    {statusIcon(accStatus)}
                    {accStatus.replace('_', ' ')}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#edf2f1] dark:border-[#2e4656]">
                  <div className="min-w-0">
                    <span className="inline-block font-mono text-[9px] font-bold px-2 py-0.5 rounded-full bg-[#ebf7f6] dark:bg-[#1f3240] text-[#08747c] dark:text-[#38e0d2]">
                      {roleNames[role as BackendRole] || role}
                    </span>
                    <span className="block font-mono text-[10px] text-[#647376] dark:text-[#a6bcc9] truncate mt-0.5">{email}</span>
                  </div>
                  {canEditThisRow && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(r)}
                        aria-label="Edit user"
                        className="h-7 w-7 flex items-center justify-center rounded-lg border border-[#d6dfde] dark:border-[#2e4656] text-[#526164] dark:text-[#d0e0ea]"
                      >
                        <Pencil size={12} />
                      </button>
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeletingUser(r)
                            setActionError('')
                          }}
                          aria-label="Delete user"
                          className="h-7 w-7 flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/40 text-red-500"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </Panel>
            )
          })
        )}
      </div>

      <div className="hidden md:block overflow-auto max-h-[calc(100vh-295px)] rounded-xl border border-[#dce4e3] dark:border-[#2e4656] bg-white dark:bg-[#182732] shadow-xs">
        <table className="w-full min-w-[1000px] border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#1f3240]">
            <tr className="border-b border-[#dce4e3] dark:border-[#2e4656]">
              {canManageUsers && (
                <th className="w-9 p-3">
                  <input
                    type="checkbox"
                    checked={userSel.allSelected}
                    onChange={userSel.toggleAll}
                    aria-label="Select all users"
                    className="h-3.5 w-3.5 rounded accent-[#08747c] cursor-pointer"
                  />
                </th>
              )}
              <th className="p-3 font-semibold text-[#003135] dark:text-[#38e0d2]">User &amp; Staff ID / Student No</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#a6bcc9]">Assigned Role</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#a6bcc9]">Department Scope</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#a6bcc9]">Official Email</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#a6bcc9]">Account Status</th>
              {canManageUsers && (
                <th className="p-3 font-semibold text-[#526164] dark:text-[#a6bcc9] text-right">Actions</th>
              )}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={canManageUsers ? 6 : 5} className="p-8 text-center text-[#7a898c]">
                  No user identities found matching current filters.
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const meta = r.meta || {}
                const role = String(meta.role || 'STUDENT').toUpperCase()
                const dept = String(meta.department_id || 'CSE')
                const email = String(meta.email || '')
                const pnr = String(meta.pnrno || meta.pnr || r.id)
                const accStatus = String(r.status || meta.status || 'ACTIVE')
                const isSelf = user.userId === r.id
                const canEditThisRow = canManageRow(role, dept)
                const targetUid = String(meta.user_id || r.id)
                return (
                  <tr
                    key={r.id}
                    className="border-b border-[#e8efee] dark:border-[#2e4656] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#1f3240]/60 transition-colors"
                  >
                    {canManageUsers && (
                      <td className="p-3">
                        {canEditThisRow && !isSelf && (
                          <input
                            type="checkbox"
                            checked={userSel.isSelected(targetUid)}
                            onChange={() => userSel.toggle(targetUid)}
                            aria-label={`Select user ${r.title}`}
                            className="h-3.5 w-3.5 rounded accent-[#08747c] cursor-pointer"
                          />
                        )}
                      </td>
                    )}
                    <td className="p-3">
                      <div className="flex items-center gap-2.5">
                        <FacultyAvatar name={r.title} size="sm" />
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 text-xs block">{r.title}</span>
                          <span className="font-mono text-[10px] text-[#08747c] dark:text-[#38e0d2] block font-bold">{pnr}</span>
                        </div>
                      </div>
                    </td>
                    <td className="p-3">
                      <span
                        className={`inline-block font-mono text-[9px] font-bold px-2 py-0.5 rounded-full ${role === 'SUPER_ADMIN'
                            ? 'bg-[#003135] dark:bg-[#1f3240] text-white dark:text-[#38e0d2]'
                            : role === 'DEAN'
                              ? 'bg-[#024950] text-white dark:bg-[#1f3240] dark:text-[#a0f0f4]'
                              : role === 'DEPT_ADMIN'
                                ? 'bg-[#08747c]/15 dark:bg-[#08747c]/30 text-[#003135] dark:text-[#38e0d2]'
                                : role === 'COORDINATOR'
                                  ? 'bg-[#0fa4af]/15 dark:bg-[#0fa4af]/25 text-[#003135] dark:text-[#38e0d2]'
                                  : role === 'TEACHING_STAFF'
                                    ? 'bg-teal-100 dark:bg-teal-900/40 text-teal-800 dark:text-teal-300'
                                    : role === 'NON_TEACHING_STAFF'
                                      ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                      >
                        {roleNames[role as BackendRole] || role}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#1f3240] text-[#08747c] dark:text-[#38e0d2]">
                        {dept}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className="font-mono text-[11px] text-[#647376] dark:text-[#a6bcc9]">{email}</span>
                    </td>
                    <td className="p-3">
                      <span className={`inline-flex items-center gap-1 text-[10px] font-bold ${statusColor(accStatus)}`}>
                        {statusIcon(accStatus)}
                        {accStatus.replace('_', ' ')}
                      </span>
                    </td>
                    {canManageUsers && (
                      <td className="p-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {canEditThisRow ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(r)}
                                title="Edit user"
                                className="h-7 w-7 flex items-center justify-center rounded-lg border border-[#d6dfde] dark:border-[#2e4656] bg-white dark:bg-[#111c24] text-[#526164] dark:text-[#d0e0ea] hover:border-[#08747c] hover:text-[#08747c] dark:hover:text-[#38e0d2] transition cursor-pointer"
                              >
                                <Pencil size={12} />
                              </button>
                              {!isSelf && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeletingUser(r)
                                    setActionError('')
                                  }}
                                  title="Delete user"
                                  className="h-7 w-7 flex items-center justify-center rounded-lg border border-[#d6dfde] dark:border-[#2e4656] bg-white dark:bg-[#111c24] text-[#526164] dark:text-[#d0e0ea] hover:border-red-400 hover:text-red-500 dark:hover:text-red-400 transition cursor-pointer"
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </>
                          ) : (
                            <span className="text-[10px] text-[#7a898c] dark:text-[#7e9aa8]">View only</span>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {showAddModal && (
        <UserAccountFormModal
          mode="create"
          form={form}
          onChange={setForm}
          allowedRoles={creatableRoles}
          lockedDepartment={lockedDept}
          allowedDepts={allowedDepts}
          actionLoading={actionLoading}
          actionError={actionError}
          onClose={() => setShowAddModal(false)}
          onSubmit={handleCreate}
        />
      )}

      {editingUser && (
        <UserAccountFormModal
          mode="edit"
          subjectTitle={editingUser.title}
          form={form}
          onChange={setForm}
          allowedRoles={creatableRoles}
          lockedDepartment={lockedDept}
          allowedDepts={allowedDepts}
          actionLoading={actionLoading}
          actionError={actionError}
          onClose={() => setEditingUser(null)}
          onSubmit={handleUpdate}
        />
      )}

      {deletingUser && (
        <UserDeleteConfirmModal
          targetUser={deletingUser}
          actionLoading={actionLoading}
          actionError={actionError}
          onClose={() => setDeletingUser(null)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  )
}

export function SubmitOnlyFeedbackView({
  user,
}: {
  user: BackendUser
}) {
  const [category, setCategory] = useState('TIMETABLE')
  const [rating, setRating] = useState(5)
  const [title, setTitle] = useState('')
  const [comments, setComments] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submittedTicket, setSubmittedTicket] = useState<string | null>(null)
  const [withdrawingTicket, setWithdrawingTicket] = useState<{ id: string; title: string } | null>(null)
  const [withdrawingLoading, setWithdrawingLoading] = useState(false)
  const [withdrawingError, setWithdrawingError] = useState<string | null>(null)
  const myTicketsRes = useLiveResource<{
    success?: boolean
    data?: Array<{
      feedback_id?: string
      id?: string
      title?: string
      category?: string
      rating?: number
      comments?: string
      status?: string
      created_at?: string
    }>
  }>('/api/v1/feedback')
  const myTickets = myTicketsRes.data?.data || []

  const handleConfirmWithdrawTicket = async () => {
    if (!withdrawingTicket) return
    setWithdrawingLoading(true)
    setWithdrawingError(null)
    try {
      const raw = await backendFetch(`/api/v1/feedback/${encodeURIComponent(withdrawingTicket.id)}`, {
        method: 'DELETE',
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.success === false) {
        throw new Error(res?.message || 'Failed to withdraw feedback ticket')
      }
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: res?.message || `Ticket ${withdrawingTicket.id} withdrawn.`, type: 'success' },
      }))
      setWithdrawingTicket(null)
      myTicketsRes.retry()
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setWithdrawingError(err?.message || 'Failed to withdraw feedback ticket.')
    } finally {
      setWithdrawingLoading(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !comments.trim()) {
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: 'Please provide a title and detailed comments for your feedback.', type: 'error' }
      }))
      return
    }
    setSubmitting(true)
    try {
      const payload: Record<string, unknown> = {
        category,
        rating,
        title: title.trim(),
        comments: comments.trim(),
      }
      // Only attach an explicit department when the session actually carries one;
      // otherwise the backend resolves the authoritative department from the user record.
      if (user.departmentId) payload.department_id = user.departmentId
      const raw = await backendFetch('/api/v1/feedback', {
        method: 'POST',
        body: JSON.stringify(payload)
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.success === false) {
        throw new Error(res?.message || 'Unable to register feedback ticket.')
      }
      const ticketId = res?.data?.feedbackId
      if (!ticketId) {
        throw new Error('Could not confirm your feedback reference. Please retry your submission.')
      }
      setSubmittedTicket(ticketId)
      setTitle('')
      setComments('')
      myTicketsRes.retry()
      window.dispatchEvent(new Event('gmritdu:data-change'))
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `Feedback ticket #${ticketId} submitted successfully to Academic Administration.`, type: 'success' }
      }))
    } catch (err) {
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: err instanceof Error ? err.message : 'Submission failed', type: 'error' }
      }))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <span className="text-xs font-semibold text-[#08747c] dark:text-[#55d6dc] uppercase">Campus Stakeholder Voice</span>
        <h2 className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[#003135] dark:text-[#55d6dc]">
          Submit Campus &amp; System Feedback
        </h2>
        <p className="text-xs text-[#647376] dark:text-[#8ea5a3] mt-1">
          Your feedback is submitted directly to the Head of Department and System Administration. Individual submissions are kept strictly confidential.
        </p>
      </div>

      {submittedTicket && (
        <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-[#eef7f3] dark:bg-[#072b22] text-[#1b6d53] dark:text-[#45c39c] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <CheckCircle2 size={20} className="shrink-0" />
            <div>
              <strong className="text-xs font-bold block">Feedback Registered Successfully</strong>
              <span className="text-[11px]">Reference Ticket ID: <code className="font-mono font-bold">{submittedTicket}</code>. Routed to Department Head.</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubmittedTicket(null)}
            className="text-xs font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <Panel className="p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#526164] dark:text-[#8ea5a3] mb-1.5">
                Feedback Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] px-3 text-xs outline-none focus:border-[#08747c]"
              >
                <option value="TIMETABLE">Academic Timetable & Scheduling</option>
                <option value="LAB_FACILITY">Laboratory Facility & Equipment</option>
                <option value="BUG_REPORT">System Bug / Application Issue</option>
                <option value="FEATURE_REQUEST">Feature Request / Enhancement</option>
                <option value="GENERAL">General Campus Operations</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526164] dark:text-[#8ea5a3] mb-1.5">
                Satisfaction Rating (1 - 5)
              </label>
              <div className="flex items-center gap-2 h-10">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-label={`Rate ${star} out of 5`}
                    onClick={() => setRating(star)}
                    className="text-xl transition hover:scale-110 cursor-pointer focus:outline-none"
                  >
                    <span className={star <= rating ? 'text-[#eab308]' : 'text-slate-300 dark:text-slate-700'}>
                      {'\u2605'}
                    </span>
                  </button>
                ))}
                <span className="text-xs font-semibold text-[#647376] dark:text-[#8ea5a3] ml-2">
                  {rating === 5 ? 'Excellent' : rating === 4 ? 'Good' : rating === 3 ? 'Average' : rating === 2 ? 'Needs Improvement' : 'Poor'}
                </span>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#526164] dark:text-[#8ea5a3] mb-1.5">
              Subject / Topic *
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              placeholder="e.g. Workstation network connectivity in AI Lab or Period 3 clash"
              className="h-10 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] px-3 text-xs outline-none focus:border-[#08747c]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#526164] dark:text-[#8ea5a3] mb-1.5">
              Detailed Observation / Feedback *
            </label>
            <textarea
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              required
              rows={4}
              placeholder="Please provide specific details, including lab/room number, date, period, or steps to reproduce..."
              className="w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] p-3 text-xs outline-none focus:border-[#08747c]"
            />
          </div>

          <div className="pt-2 flex items-center justify-between border-t border-[#edf2f1] dark:border-[#124349]">
            <p className="text-[11px] text-[#7a898c]">
              Submitted as: <strong className="text-[#003135] dark:text-[#55d6dc]">{user.fullName}</strong> ({roleNames[user.role]})
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#003135] px-5 text-xs font-semibold text-white shadow-xs hover:bg-[#024950] transition disabled:opacity-50 cursor-pointer"
            >
              {submitting && <LoaderCircle size={14} className="animate-spin" />}
              Submit Feedback Ticket
            </button>
          </div>
        </form>
      </Panel>

      {/* Personal Feedback Ticket History Tracker */}
      <Panel className="p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-[#edf2f1] dark:border-[#124349] pb-2.5">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#08747c] dark:text-[#55d6dc]">
              My Submitted Feedback Tickets ({myTickets.length})
            </h3>
            <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">
              Live status updates from Department Head &amp; Institutional Administration
            </p>
          </div>
          <button
            type="button"
            onClick={() => myTicketsRes.retry()}
            className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] px-2.5 py-1 text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#f5f7f6] dark:hover:bg-[#072a2f] cursor-pointer"
          >
            <RefreshCw size={11} />
            Refresh
          </button>
        </div>

        {myTickets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#d6dfde] dark:border-[#124349] p-6 text-center text-xs text-[#7a898c]">
            You have not submitted any feedback tickets yet. Use the form above to report schedule clashes, laboratory issues, or enhancement ideas.
          </div>
        ) : (
          <div className="space-y-2.5">
            {myTickets.map((t, idx) => {
              const tid = String(t.feedback_id || t.id || idx)
              const st = String(t.status || 'PENDING').toUpperCase()
              return (
                <div
                  key={tid}
                  className="rounded-xl border border-[#e3e9e8] dark:border-[#124349] bg-[#f9fbfb] dark:bg-[#042125] p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc]">{tid}</span>
                      <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
                        {String(t.category || 'GENERAL').replaceAll('_', ' ')}
                      </span>
                    </div>
                    <h4 className="mt-1 text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">
                      {t.title}
                    </h4>
                    {t.comments && (
                      <p className="mt-0.5 text-[11px] text-[#647376] dark:text-[#8ea5a3] line-clamp-2">{t.comments}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded ${
                        st === 'IMPLEMENTED'
                          ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                          : st === 'DISMISSED'
                          ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                          : st === 'REVIEWED'
                          ? 'bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300'
                          : 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {st}
                    </span>
                    {st === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() => {
                          setWithdrawingError(null)
                          setWithdrawingTicket({ id: tid, title: `${tid} — ${t.title || 'Feedback'}` })
                        }}
                        title="Withdraw pending feedback ticket"
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/40 bg-red-50/70 dark:bg-[#331114]/70 px-2 py-0.5 text-[10px] font-semibold text-red-600 dark:text-red-300 hover:bg-red-100 cursor-pointer"
                      >
                        <Trash2 size={11} />
                        Withdraw
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Panel>

      {withdrawingTicket && (
        <ConfirmActionModal
          title="Withdraw Feedback Ticket?"
          subject={withdrawingTicket.title}
          description="Removes your pending feedback submission permanently before administrative triage."
          confirmLabel="Withdraw Ticket"
          loading={withdrawingLoading}
          error={withdrawingError}
          onClose={() => setWithdrawingTicket(null)}
          onConfirm={handleConfirmWithdrawTicket}
        />
      )}
    </div>
  )
}

export function FeedbackLogsTableView({
  records,
  user,
}: {
  records: AcademicRecord[]
  user: BackendUser
}) {
  const { isGlobal, allowedDepts } = useRoleScopeDepts(user)
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL')
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [deptFilter, setDeptFilter] = useState<string>('ALL')
  const [searchTerm, setSearchTerm] = useState('')
  const [actioningId, setActioningId] = useState<string | null>(null)
  const [deletingFeedback, setDeletingFeedback] = useState<{ id: string; title: string } | null>(null)
  const [deletingFeedbackLoading, setDeletingFeedbackLoading] = useState(false)
  const [deletingFeedbackError, setDeletingFeedbackError] = useState<string | null>(null)
  const canUpdateStatus = ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN'].includes(user.role)

  const handleConfirmDeleteFeedback = async () => {
    if (!deletingFeedback) return
    setDeletingFeedbackLoading(true)
    setDeletingFeedbackError(null)
    try {
      const raw = await backendFetch(`/api/v1/feedback/${encodeURIComponent(deletingFeedback.id)}`, {
        method: 'DELETE',
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.success === false) throw new Error(res?.message || 'Delete failed')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: res?.message || `Ticket ${deletingFeedback.id} removed.`, type: 'success' },
      }))
      setDeletingFeedback(null)
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (e: any) {
      setDeletingFeedbackError(e?.message || 'Failed to delete feedback ticket.')
    } finally {
      setDeletingFeedbackLoading(false)
    }
  }

  const handleStatusChange = async (feedbackId: string, nextStatus: 'REVIEWED' | 'IMPLEMENTED' | 'DISMISSED') => {
    setActioningId(feedbackId)
    try {
      const raw = await backendFetch(`/api/v1/feedback/${encodeURIComponent(feedbackId)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.success === false) throw new Error(res?.message || 'Status update failed')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: res?.message || `Ticket marked as ${nextStatus}.`, type: 'success' },
      }))
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (e) {
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `Feedback update error: ${e instanceof Error ? e.message : 'Failed'}`, type: 'error' },
      }))
    } finally {
      setActioningId(null)
    }
  }

  const filtered = useMemo(() => {
    return records.filter((r) => {
      const meta = r.meta || {}
      const cat = String(meta.category || '').toUpperCase()
      const st = String(meta.status || r.status || 'PENDING').toUpperCase()
      const deptId = String(meta.department_id || 'CSE').toUpperCase()
      if (categoryFilter !== 'ALL' && !cat.includes(categoryFilter)) return false
      if (statusFilter !== 'ALL' && st !== statusFilter) return false
      if (deptFilter !== 'ALL' && deptId !== deptFilter) return false
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const titleMatch = r.title.toLowerCase().includes(q)
        const commentMatch = String(meta.comments || '').toLowerCase().includes(q)
        const userMatch = String(meta.user_name || '').toLowerCase().includes(q)
        if (!titleMatch && !commentMatch && !userMatch) return false
      }
      return true
    })
  }, [records, categoryFilter, statusFilter, deptFilter, searchTerm])

  const deletableFeedbackIds = useMemo(
    () => (canUpdateStatus ? filtered.map((r) => String(r.meta?.feedback_id || r.id)) : []),
    [canUpdateStatus, filtered]
  )
  const feedbackSel = useBulkSelection(deletableFeedbackIds)
  const [bulkDeletingFeedback, setBulkDeletingFeedback] = useState(false)
  const [confirmBulkDeleteFeedback, setConfirmBulkDeleteFeedback] = useState(false)

  const handleBulkDeleteFeedback = async () => {
    setBulkDeletingFeedback(true)
    try {
      await runBulkRequests(
        feedbackSel.selectedList,
        (id) => `/api/v1/feedback/${encodeURIComponent(id)}`,
        { method: 'DELETE', label: 'feedback reports' }
      )
      feedbackSel.clear()
      setConfirmBulkDeleteFeedback(false)
    } finally {
      setBulkDeletingFeedback(false)
    }
  }

  return (
    <div className="space-y-4">
      {canUpdateStatus && deletableFeedbackIds.length > 0 && (
        <BulkActionBar
          totalCount={deletableFeedbackIds.length}
          selectedCount={feedbackSel.selectedCount}
          allSelected={feedbackSel.allSelected}
          onToggleAll={feedbackSel.toggleAll}
          onClear={feedbackSel.clear}
          onDeleteSelected={() => setConfirmBulkDeleteFeedback(true)}
          deleting={bulkDeletingFeedback}
          itemLabel="reports"
          deleteLabel="Delete Selected"
        />
      )}
      {confirmBulkDeleteFeedback && (
        <ConfirmActionModal
          title="Delete Selected Feedback Reports?"
          subject={`${feedbackSel.selectedCount} selected report(s)`}
          description="Removes all selected issue and feedback entries permanently."
          confirmLabel={`Delete ${feedbackSel.selectedCount} Reports`}
          loading={bulkDeletingFeedback}
          onClose={() => setConfirmBulkDeleteFeedback(false)}
          onConfirm={handleBulkDeleteFeedback}
        />
      )}
      {/* Control Suite */}
      <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex flex-col gap-3 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative w-full sm:w-72">
              <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#758386]" />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search feedback tickets by subject or feedback comment..."
                className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-9 pr-3 text-xs outline-none focus:border-[#08747c]"
              />
            </div>
            {(isGlobal || user.role === 'DEAN') && (
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                aria-label="Filter feedback by department"
                className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
              >
                <DepartmentOptions showAllOption allLabel="All Departments" includeValue={deptFilter} allowedDepts={allowedDepts} />
              </select>
            )}
          </div>

          <div className="flex flex-wrap rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1">
            {(['ALL', 'PENDING', 'REVIEWED', 'IMPLEMENTED', 'DISMISSED'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  statusFilter === st
                    ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                    : 'text-[#647376] dark:text-[#8ea5a3]'
                }`}
              >
                {st === 'ALL' ? 'All Status' : st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1 w-fit">
          {(['ALL', 'TIMETABLE', 'LAB_FACILITY', 'BUG_REPORT', 'FEATURE_REQUEST', 'GENERAL'] as const).map((cat) => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                categoryFilter === cat
                  ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                  : 'text-[#647376] dark:text-[#8ea5a3]'
              }`}
            >
              {cat === 'ALL' ? 'All Tickets' : cat.replace('_', ' ')}
            </button>
          ))}
        </div>
      </Panel>

      {/* Mobile Feedback Cards (< md) */}
      <div className="md:hidden space-y-2.5 stagger-grid">
        {filtered.length === 0 ? (
          <Panel className="p-6 text-center text-xs text-[#7a898c]">
            No feedback tickets found.
          </Panel>
        ) : (
          filtered.map((r) => {
            const meta = r.meta || {}
            const feedbackId = String(meta.feedback_id || r.id)
            const rating = Number(meta.rating || 5)
            const category = String(meta.category || 'FEEDBACK').replaceAll('_', ' ')
            const author = String(meta.user_name || 'Campus Member')
            const dept = String(meta.department_id || 'CSE')
            const comments = meta.comments ? String(meta.comments) : null
            const ticketStatus = String(meta.status || r.status || 'PENDING').toUpperCase()
            const isFinal = ticketStatus === 'IMPLEMENTED' || ticketStatus === 'DISMISSED'
            return (
              <Panel key={`m-fb-${r.id}`} className="p-3.5 space-y-2 border border-[#dce4e3] dark:border-[#124349]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                      {feedbackId} · {dept} · {category}
                    </span>
                    <h4 className="mt-0.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe]">{r.title}</h4>
                  </div>
                  <span className={`shrink-0 font-mono text-[9px] font-bold px-2 py-0.5 rounded ${
                    ticketStatus === 'IMPLEMENTED'
                      ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                      : ticketStatus === 'REVIEWED'
                      ? 'bg-sky-100 dark:bg-sky-900/40 text-sky-800 dark:text-sky-300'
                      : 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                  }`}>
                    {ticketStatus}
                  </span>
                </div>
                {comments && <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3] line-clamp-2">{comments}</p>}
                <div className="flex items-center justify-between pt-2 border-t border-[#edf2f1] dark:border-[#124349] text-[11px]">
                  <span className="text-[#647376] dark:text-[#8ea5a3]">{author} · {'★'.repeat(rating)}</span>
                  {canUpdateStatus && (
                    <div className="flex items-center gap-1.5">
                      {!isFinal && ticketStatus === 'PENDING' && (
                        <button
                          type="button"
                          disabled={actioningId === feedbackId}
                          onClick={() => handleStatusChange(feedbackId, 'REVIEWED')}
                          className="rounded-md border border-[#d6dfde] dark:border-[#124349] px-2 py-1 text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc] cursor-pointer"
                        >
                          Review
                        </button>
                      )}
                      {!isFinal && (
                        <button
                          type="button"
                          disabled={actioningId === feedbackId}
                          onClick={() => handleStatusChange(feedbackId, 'IMPLEMENTED')}
                          className="rounded-md bg-[#024950] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          Resolve
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={actioningId === feedbackId}
                        onClick={() => {
                          setDeletingFeedbackError(null)
                          setDeletingFeedback({ id: feedbackId, title: `${feedbackId} — ${r.title}` })
                        }}
                        aria-label="Delete feedback ticket"
                        className="rounded-md border border-red-200 dark:border-red-900/40 p-1 text-red-600 cursor-pointer"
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

      {/* Desktop Table (md+) */}
      <div className="hidden md:block overflow-auto max-h-[calc(100vh-350px)] rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
        <table className="w-full min-w-[980px] border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#031d21]">
            <tr className="border-b border-[#dce4e3] dark:border-[#124349]">
              {canUpdateStatus && (
                <th className="w-9 p-3">
                  <input
                    type="checkbox"
                    checked={feedbackSel.allSelected}
                    onChange={feedbackSel.toggleAll}
                    aria-label="Select all feedback reports"
                    className="h-3.5 w-3.5 rounded accent-[#08747c] cursor-pointer"
                  />
                </th>
              )}
              <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Ticket ID</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Category & Department</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Subject & Observation</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Rating</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Submitted By</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Status</th>
              {canUpdateStatus && (
                <th className="p-3 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Actions</th>
              )}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={canUpdateStatus ? 7 : 6} className="p-8 text-center text-[#7a898c]">
                  No feedback tickets found.
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const meta = r.meta || {}
                const feedbackId = String(meta.feedback_id || r.id)
                const rating = Number(meta.rating || 5)
                const category = String(meta.category || 'FEEDBACK').replaceAll('_', ' ')
                const author = String(meta.user_name || 'Campus Member')
                const dept = String(meta.department_id || 'CSE')
                const comments = meta.comments ? String(meta.comments) : null
                const ticketStatus = String(meta.status || r.status || 'PENDING').toUpperCase()
                const isFinal = ticketStatus === 'IMPLEMENTED' || ticketStatus === 'DISMISSED'

                return (
                  <tr key={r.id} className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors">
                    {canUpdateStatus && (
                      <td className="p-3">
                        <input
                          type="checkbox"
                          checked={feedbackSel.isSelected(feedbackId)}
                          onChange={() => feedbackSel.toggle(feedbackId)}
                          aria-label={`Select report ${feedbackId}`}
                          className="h-3.5 w-3.5 rounded accent-[#08747c] cursor-pointer"
                        />
                      </td>
                    )}
                    <td className="p-3 font-mono text-xs font-bold text-[#003135] dark:text-[#55d6dc]">
                      {feedbackId}
                    </td>
                    <td className="p-3">
                      <span className="font-mono text-[9px] font-bold px-2 py-0.5 rounded-full bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc] uppercase">
                        {dept} · {category}
                      </span>
                    </td>
                    <td className="p-3 max-w-md">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 text-xs block">
                        {r.title}
                      </span>
                      {comments && (
                        <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3] mt-0.5 line-clamp-2">
                          {comments}
                        </p>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center text-[#eab308]">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <span key={i} className={i < rating ? 'text-[#eab308]' : 'text-slate-300 dark:text-slate-700'}>
                            {'\u2605'}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="p-3">
                      <span className="text-slate-800 dark:text-slate-200 font-medium">
                        {author}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className={`inline-flex items-center gap-1 font-mono text-[10px] font-bold px-2 py-0.5 rounded ${
                        ticketStatus === 'IMPLEMENTED'
                          ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                          : ticketStatus === 'REVIEWED'
                          ? 'bg-sky-100 dark:bg-sky-900/40 text-sky-800 dark:text-sky-300'
                          : ticketStatus === 'DISMISSED'
                          ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          : 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                      }`}>
                        {ticketStatus}
                      </span>
                    </td>
                    {canUpdateStatus && (
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {!isFinal ? (
                            <>
                              {ticketStatus === 'PENDING' && (
                                <button
                                  type="button"
                                  disabled={actioningId === feedbackId}
                                  onClick={() => handleStatusChange(feedbackId, 'REVIEWED')}
                                  className="rounded-md border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2 py-1 text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#f0f4f3] disabled:opacity-50 btn-interactive cursor-pointer"
                                >
                                  Mark Reviewed
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={actioningId === feedbackId}
                                onClick={() => handleStatusChange(feedbackId, 'IMPLEMENTED')}
                                className="rounded-md bg-[#024950] px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs hover:bg-[#003135] disabled:opacity-50 btn-interactive cursor-pointer"
                              >
                                Resolve
                              </button>
                            </>
                          ) : (
                            <span className="text-[11px] text-[#a0afac] mr-1">Closed</span>
                          )}
                          <button
                            type="button"
                            disabled={actioningId === feedbackId}
                            onClick={() => {
                              setDeletingFeedbackError(null)
                              setDeletingFeedback({ id: feedbackId, title: `${feedbackId} — ${r.title}` })
                            }}
                            title="Delete feedback ticket"
                            className="inline-flex items-center justify-center rounded-md border border-red-200 dark:border-red-900/40 bg-red-50/70 dark:bg-[#331114]/70 p-1 text-red-600 dark:text-red-300 hover:bg-red-100 dark:hover:bg-[#41171b] btn-interactive"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {deletingFeedback && (
        <ConfirmActionModal
          title="Delete Feedback Ticket?"
          subject={deletingFeedback.title}
          description="Removes this feedback entry permanently from institutional logs."
          confirmLabel="Delete Ticket"
          loading={deletingFeedbackLoading}
          error={deletingFeedbackError}
          onClose={() => setDeletingFeedback(null)}
          onConfirm={handleConfirmDeleteFeedback}
        />
      )}
    </div>
  )
}

export function RecommendationsTableView({
  user,
  clockState,
  onInspectFaculty,
  onBookVacantSlot,
  onAssignSubstitute,
}: {
  user: BackendUser
  clockState: ScheduleState
  onInspectFaculty?: (staffId: string, name: string) => void
  onBookVacantSlot?: (roomId: string, day: string, period: number, labId?: string | null) => void
  onAssignSubstitute?: (staffId: string, day: string, period: number) => void
}) {
  const { isGlobal, deanSchool, allowedDepts, defaultDept } = useRoleScopeDepts(user)
  const singleDeptMode = !isGlobal && user.role !== 'DEAN'
  const [day, setDay] = useState<string>(
    clockState.day && clockState.day !== 'SUNDAY' ? clockState.day : 'MONDAY'
  )
  const [period, setPeriod] = useState<number>(clockState.period || 1)
  const [dept, setDept] = useState<string>(() => (singleDeptMode ? defaultDept : 'ALL'))
  const [activeTab, setActiveTab] = useState<'FACULTY' | 'LABS' | 'ROOMS'>('FACULTY')
  const [searchTerm, setSearchTerm] = useState('')
  const [scheduleFacility, setScheduleFacility] = useState<{ id: string; name: string } | null>(null)

  useEffect(() => {
    if (singleDeptMode && defaultDept && dept !== defaultDept) {
      setDept(defaultDept)
    }
  }, [singleDeptMode, defaultDept, dept])

  useEffect(() => {
    if (clockState.day && clockState.day !== 'SUNDAY') setDay(clockState.day)
    if (clockState.period) setPeriod(clockState.period)
  }, [clockState.day, clockState.period])

  const effectiveRecDept = singleDeptMode ? defaultDept : dept
  const recSchoolQuery =
    user.role === 'DEAN' && effectiveRecDept === 'ALL' && (user.schoolId || deanSchool?.school_id)
      ? `&school=${encodeURIComponent(user.schoolId || deanSchool?.school_id || '')}`
      : ''

  const recResource = useLiveResource<{
    success: boolean
    data: {
      dayOfWeek: string
      periodIndex: number
      departmentId: string
      availableFacultyCount: number
      availableFaculty: Array<{
        staff_id: string
        full_name: string
        designation: string
        official_email: string
        department_id: string
        photo_url?: string | null
      }>
      vacantClassroomsCount: number
      vacantClassrooms: Array<{
        room_id: string
        room_number: string
        department_id: string
        capacity: number
        facilities_description?: string
      }>
      vacantLaboratoriesCount: number
      vacantLaboratories: Array<{
        lab_id: string
        room_id: string
        name: string
        room_number?: string
        department_id: string
        capacity: number
        incharge_name?: string
        equipment_details?: string
      }>
    }
  }>(`/api/v1/availability/recommendations?day=${encodeURIComponent(day)}&period=${period}&department=${encodeURIComponent(effectiveRecDept)}${recSchoolQuery}`)

  const recData = recResource.data?.data
  const q = searchTerm.trim().toLowerCase()

  const facultyList = useMemo(() => {
    const raw = recData?.availableFaculty || []
    if (!q) return raw
    return raw.filter(
      (f) =>
        f.full_name.toLowerCase().includes(q) ||
        f.staff_id.toLowerCase().includes(q) ||
        (f.designation || '').toLowerCase().includes(q) ||
        (f.department_id || '').toLowerCase().includes(q)
    )
  }, [recData?.availableFaculty, q])

  const labList = useMemo(() => {
    const raw = recData?.vacantLaboratories || []
    if (!q) return raw
    return raw.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.room_id.toLowerCase().includes(q) ||
        (l.department_id || '').toLowerCase().includes(q) ||
        (l.equipment_details || '').toLowerCase().includes(q)
    )
  }, [recData?.vacantLaboratories, q])

  const roomList = useMemo(() => {
    const raw = recData?.vacantClassrooms || []
    if (!q) return raw
    return raw.filter(
      (r) =>
        r.room_number.toLowerCase().includes(q) ||
        r.room_id.toLowerCase().includes(q) ||
        (r.department_id || '').toLowerCase().includes(q) ||
        (r.facilities_description || '').toLowerCase().includes(q)
    )
  }, [recData?.vacantClassrooms, q])

  return (
    <div className="space-y-4">
      <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={day}
              onChange={(e) => setDay(e.target.value)}
              className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
            >
              {ACADEMIC_DAYS.map((d) => (
                <option key={d} value={d}>
                  {d.charAt(0) + d.slice(1).toLowerCase()}
                </option>
              ))}
            </select>
            <select
              value={period}
              onChange={(e) => setPeriod(Number(e.target.value))}
              className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
            >
              {[1, 2, 3, 4, 5, 6, 7].map((p) => (
                <option key={p} value={p}>
                  Period {p}
                </option>
              ))}
            </select>
            <select
              value={dept}
              disabled={singleDeptMode}
              onChange={(e) => setDept(e.target.value)}
              className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none disabled:opacity-75"
            >
              <DepartmentOptions showAllOption={!singleDeptMode} allLabel="All Departments (Faculty)" suffix=" Faculty" includeValue={dept} allowedDepts={allowedDepts} />
            </select>
          </div>

          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#758386]" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter recommendations..."
              className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-9 pr-3 text-xs outline-none focus:border-[#08747c]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#edf2f1] dark:border-[#124349]">
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setActiveTab('FACULTY')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'FACULTY'
                  ? 'bg-[#003135] text-white'
                  : 'bg-[#f5f7f6] dark:bg-[#031c1f] text-[#526164] dark:text-[#8ea5a3] hover:bg-[#e8efee]'
              }`}
            >
              Available Substitute Faculty ({facultyList.length})
            </button>
            <button
              onClick={() => setActiveTab('LABS')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'LABS'
                  ? 'bg-[#003135] text-white'
                  : 'bg-[#f5f7f6] dark:bg-[#031c1f] text-[#526164] dark:text-[#8ea5a3] hover:bg-[#e8efee]'
              }`}
            >
              Vacant Laboratories ({labList.length})
            </button>
            <button
              onClick={() => setActiveTab('ROOMS')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'ROOMS'
                  ? 'bg-[#003135] text-white'
                  : 'bg-[#f5f7f6] dark:bg-[#031c1f] text-[#526164] dark:text-[#8ea5a3] hover:bg-[#e8efee]'
              }`}
            >
              Vacant Classrooms ({roomList.length})
            </button>
          </div>
          <span className="font-mono text-[11px] text-[#08747c] dark:text-[#55d6dc]">
            Zero-Collision Snapshot · {day} Period {period}
          </span>
        </div>
      </Panel>

      {/* Mobile Recommendations Cards (< md) */}
      <div className="md:hidden space-y-2.5 stagger-grid">
        {recResource.loading && !recData ? (
          <Panel className="p-6 text-center text-xs text-[#647376] dark:text-[#8ea5a3] flex items-center justify-center gap-2">
            <LoaderCircle size={14} className="animate-spin text-[#08747c]" />
            Computing zero-collision faculty and facility recommendations...
          </Panel>
        ) : activeTab === 'FACULTY' ? (
          facultyList.length === 0 ? (
            <Panel className="p-6 text-center text-xs text-[#7a898c]">
              No free faculty available for {day} Period {period} under current filter.
            </Panel>
          ) : (
            facultyList.map((f) => (
              <Panel key={`m-rec-fac-${f.staff_id}`} className="p-3.5 space-y-2.5 border border-[#dce4e3] dark:border-[#124349]">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FacultyAvatar name={f.full_name} photo={f.photo_url || null} size="sm" />
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-[#003135] dark:text-slate-100 truncate">{f.full_name}</h4>
                      <span className="font-mono text-[10px] text-[#08747c] dark:text-[#55d6dc] block truncate">{f.staff_id} · {f.department_id}</span>
                      <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3] block truncate">{f.designation}</span>
                    </div>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-900/40 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 size={10} /> FREE
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-[#edf2f1] dark:border-[#124349]">
                  {onInspectFaculty && (
                    <button
                      type="button"
                      onClick={() => onInspectFaculty(f.staff_id, f.full_name)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc] cursor-pointer"
                    >
                      <CalendarDays size={11} /> Timetable
                    </button>
                  )}
                  {onAssignSubstitute && (
                    <button
                      type="button"
                      onClick={() => onAssignSubstitute(f.staff_id, day, period)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#08747c] hover:bg-[#003135] text-white px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                    >
                      <UserCheck size={11} /> Assign Sub
                    </button>
                  )}
                </div>
              </Panel>
            ))
          )
        ) : activeTab === 'LABS' ? (
          labList.length === 0 ? (
            <Panel className="p-6 text-center text-xs text-[#7a898c]">
              All practical laboratories are occupied during {day} Period {period}.
            </Panel>
          ) : (
            labList.map((l) => (
              <Panel key={`m-rec-lab-${l.lab_id}`} className="p-3.5 space-y-2 border border-[#dce4e3] dark:border-[#124349]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
                        {l.department_id}
                      </span>
                      <span className="font-mono text-[10px] text-[#647376] dark:text-[#8ea5a3]">{l.room_number || l.room_id}</span>
                    </div>
                    <h4 className="mt-1 text-xs font-bold text-[#003135] dark:text-slate-100">{l.name}</h4>
                    <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3] block">
                      {l.capacity} seats {l.incharge_name ? `· Custodian: ${l.incharge_name}` : ''}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-full bg-emerald-100 dark:bg-emerald-900/40 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    VACANT
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-[#edf2f1] dark:border-[#124349]">
                  <button
                    type="button"
                    onClick={() => setScheduleFacility({ id: l.room_id, name: l.name })}
                    className="rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc]"
                  >
                    Timetable
                  </button>
                  {onBookVacantSlot && (
                    <button
                      type="button"
                      onClick={() => onBookVacantSlot(l.room_id, day, period, l.lab_id)}
                      className="rounded-lg bg-[#08747c] hover:bg-[#003135] text-white px-2.5 py-1 text-[11px] font-semibold"
                    >
                      Book Lab
                    </button>
                  )}
                </div>
              </Panel>
            ))
          )
        ) : roomList.length === 0 ? (
          <Panel className="p-6 text-center text-xs text-[#7a898c]">
            All lecture classrooms are occupied during {day} Period {period}.
          </Panel>
        ) : (
          roomList.map((r) => (
            <Panel key={`m-rec-room-${r.room_id}`} className="p-3.5 space-y-2 border border-[#dce4e3] dark:border-[#124349]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
                      {r.department_id}
                    </span>
                    <span className="font-mono text-[10px] text-[#647376] dark:text-[#8ea5a3]">{r.room_id}</span>
                  </div>
                  <h4 className="mt-1 text-xs font-bold text-[#003135] dark:text-slate-100">{r.room_number}</h4>
                  <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3] block">
                    {r.capacity} seats · {r.facilities_description || 'Smart Board & Audio Visual'}
                  </span>
                </div>
                <span className="shrink-0 rounded-full bg-emerald-100 dark:bg-emerald-900/40 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                  VACANT
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-[#edf2f1] dark:border-[#124349]">
                <button
                  type="button"
                  onClick={() => setScheduleFacility({ id: r.room_id, name: r.room_number })}
                  className="rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc]"
                >
                  Timetable
                </button>
                {onBookVacantSlot && (
                  <button
                    type="button"
                    onClick={() => onBookVacantSlot(r.room_id, day, period, null)}
                    className="rounded-lg bg-[#08747c] hover:bg-[#003135] text-white px-2.5 py-1 text-[11px] font-semibold"
                  >
                    Book Room
                  </button>
                )}
              </div>
            </Panel>
          ))
        )}
      </div>

      {/* Desktop Recommendations Table (md+) */}
      <div className="hidden md:block overflow-auto max-h-[calc(100vh-345px)] rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
        {recResource.loading && !recData ? (
          <div className="p-8 text-center text-xs text-[#647376] dark:text-[#8ea5a3] flex items-center justify-center gap-2">
            <LoaderCircle size={14} className="animate-spin text-[#08747c]" />
            Computing zero-collision faculty and facility recommendations...
          </div>
        ) : activeTab === 'FACULTY' ? (
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#031d21]">
              <tr className="border-b border-[#dce4e3] dark:border-[#124349]">
                <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Free Faculty Member</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Designation</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Department</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Status ({day.slice(0, 3)} P{period})</th>
                <th className="p-3 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Schedule</th>
              </tr>
            </thead>
            <tbody>
              {facultyList.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-[#7a898c]">
                    No free faculty available for {day} Period {period} under current filter.
                  </td>
                </tr>
              ) : (
                facultyList.map((f) => (
                  <tr key={f.staff_id} className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors">
                    <td className="p-3">
                      <div className="flex items-center gap-2.5">
                        <FacultyAvatar name={f.full_name} photo={f.photo_url || null} size="sm" />
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 block">{f.full_name}</span>
                          <span className="font-mono text-[10px] text-[#08747c] dark:text-[#55d6dc]">{f.staff_id} · {f.official_email}</span>
                        </div>
                      </div>
                    </td>
                    <td className="p-3 text-slate-700 dark:text-slate-300">{f.designation}</td>
                    <td className="p-3">
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
                        {f.department_id}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-900/40 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 size={11} /> FREE FOR SUBSTITUTION
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {onAssignSubstitute && (
                          <button
                            type="button"
                            onClick={() => onAssignSubstitute(f.staff_id, day, period)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#08747c] hover:bg-[#003135] text-white px-2.5 py-1 text-xs font-semibold transition cursor-pointer"
                          >
                            <UserCheck size={12} /> Assign Sub
                          </button>
                        )}
                        {onInspectFaculty && (
                          <button
                            type="button"
                            onClick={() => onInspectFaculty(f.staff_id, f.full_name)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#f0f4f3] transition cursor-pointer"
                          >
                            <CalendarDays size={12} /> View Timetable
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : activeTab === 'LABS' ? (
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#031d21]">
              <tr className="border-b border-[#dce4e3] dark:border-[#124349]">
                <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Vacant Practical Laboratory</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Department & Room</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Capacity & Equipment</th>
                <th className="p-3 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Actions</th>
              </tr>
            </thead>
            <tbody>
              {labList.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-[#7a898c]">
                    All practical laboratories are occupied during {day} Period {period}.
                  </td>
                </tr>
              ) : (
                labList.map((l) => (
                  <tr key={l.lab_id} className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors">
                    <td className="p-3">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 block">{l.name}</span>
                      <span className="font-mono text-[10px] text-[#08747c] dark:text-[#55d6dc]">
                        {l.lab_id} {l.incharge_name ? `· Custodian: ${l.incharge_name}` : ''}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
                        {l.department_id}
                      </span>
                      <span className="block font-mono text-[10px] text-[#647376] mt-0.5">{l.room_number || l.room_id}</span>
                    </td>
                    <td className="p-3">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 block">{l.capacity} seats</span>
                      <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3] line-clamp-1">{l.equipment_details || 'Standard lab workstation setup'}</span>
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => setScheduleFacility({ id: l.room_id, name: l.name })}
                          className="rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#f0f4f3] transition"
                        >
                          Timetable
                        </button>
                        {onBookVacantSlot && (
                          <button
                            onClick={() => onBookVacantSlot(l.room_id, day, period, l.lab_id)}
                            className="rounded-lg bg-[#08747c] hover:bg-[#003135] text-white px-2.5 py-1 text-[11px] font-semibold transition"
                          >
                            Book Lab
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#031d21]">
              <tr className="border-b border-[#dce4e3] dark:border-[#124349]">
                <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Vacant Classroom</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Department</th>
                <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Capacity & Facilities</th>
                <th className="p-3 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Actions</th>
              </tr>
            </thead>
            <tbody>
              {roomList.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-[#7a898c]">
                    All lecture classrooms are occupied during {day} Period {period}.
                  </td>
                </tr>
              ) : (
                roomList.map((r) => (
                  <tr key={r.room_id} className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors">
                    <td className="p-3">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 block">{r.room_number}</span>
                      <span className="font-mono text-[10px] text-[#08747c] dark:text-[#55d6dc]">{r.room_id}</span>
                    </td>
                    <td className="p-3">
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
                        {r.department_id}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 block">{r.capacity} seats</span>
                      <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3] line-clamp-1">{r.facilities_description || 'Smart Board & Audio Visual'}</span>
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => setScheduleFacility({ id: r.room_id, name: r.room_number })}
                          className="rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 py-1 text-[11px] font-semibold text-[#003135] dark:text-[#55d6dc] hover:bg-[#f0f4f3] transition"
                        >
                          Timetable
                        </button>
                        {onBookVacantSlot && (
                          <button
                            onClick={() => onBookVacantSlot(r.room_id, day, period, null)}
                            className="rounded-lg bg-[#08747c] hover:bg-[#003135] text-white px-2.5 py-1 text-[11px] font-semibold transition"
                          >
                            Book Room
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {scheduleFacility && (
        <FacilityScheduleModal
          facilityId={scheduleFacility.id}
          facilityName={scheduleFacility.name}
          onClose={() => setScheduleFacility(null)}
          onBookSlot={(fid, bookDay, p, lid) => {
            setScheduleFacility(null)
            onBookVacantSlot?.(fid, bookDay, p, lid)
          }}
        />
      )}
    </div>
  )
}
