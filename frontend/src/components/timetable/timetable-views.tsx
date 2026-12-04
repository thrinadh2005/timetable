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

import { FORM_MODAL_BACKDROP_CLASS, FORM_MODAL_SCRIM_CLASS, FORM_MODAL_PANEL_CLASS, FORM_MODAL_HEADER_CLASS, FORM_MODAL_CLOSE_CLASS, FORM_LABEL_CLASS, FORM_INPUT_CLASS, FORM_CANCEL_BTN_CLASS, FORM_SUBMIT_BTN_CLASS, ACADEMIC_DAYS, Panel, ConfirmActionModal, useBulkSelection, runBulkRequests, BulkActionBar } from '../shared/app-primitives'
export function TimetableMasterView({
  records,
  canDelete,
  activePeriod,
  department,
  semester,
  section,
  onAddSlot,
}: {
  records: AcademicRecord[]
  canDelete: boolean
  activePeriod: number | null
  department?: string
  semester?: string
  section?: string
  onAddSlot?: (prefill: { day_of_week: string; period_index: string }) => void
}) {
  const [viewMode, setViewMode] = useState<'matrix' | 'list'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'list' : 'matrix'
  )
  const [searchFilter, setSearchFilter] = useState('')
  const [bulkDeletingSlots, setBulkDeletingSlots] = useState(false)
  const [confirmBulkDeleteOpen, setConfirmBulkDeleteOpen] = useState(false)

  const filteredRecords = useMemo(() => {
    if (!searchFilter.trim()) return records
    const q = searchFilter.toLowerCase()
    return records.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        (r.subtitle && r.subtitle.toLowerCase().includes(q)) ||
        String(r.meta?.room_id || '').toLowerCase().includes(q) ||
        String(r.meta?.subject_code || '').toLowerCase().includes(q) ||
        String(r.meta?.faculty_name || '').toLowerCase().includes(q) ||
        String(r.meta?.section_name || '').toLowerCase().includes(q)
    )
  }, [records, searchFilter])

  const selectableSlotIds = useMemo(
    () =>
      canDelete
        ? filteredRecords.filter((r) => !r.meta?.is_extra_booking).map((r) => r.id)
        : [],
    [canDelete, filteredRecords]
  )
  const slotSelection = useBulkSelection(selectableSlotIds)

  const handleBulkDeleteSlots = async () => {
    setBulkDeletingSlots(true)
    try {
      await runBulkRequests(
        slotSelection.selectedList,
        (id) => `/api/v1/admin/slots/${encodeURIComponent(id)}`,
        { method: 'DELETE', label: 'timetable slots' }
      )
      slotSelection.clear()
      setConfirmBulkDeleteOpen(false)
    } finally {
      setBulkDeletingSlots(false)
    }
  }

  const slotsByDay = useMemo(() => {
    const map: Record<string, AcademicRecord[]> = {
      MONDAY: [],
      TUESDAY: [],
      WEDNESDAY: [],
      THURSDAY: [],
      FRIDAY: [],
      SATURDAY: [],
    }

    filteredRecords.forEach((record) => {
      const rawDay = String(record.meta?.day_of_week || record.meta?.day || '').toUpperCase()
      const dayKey = ACADEMIC_DAYS.includes(rawDay as any) ? rawDay : 'MONDAY'
      map[dayKey].push(record)
    })

    Object.keys(map).forEach((day) => {
      map[day].sort((a, b) => {
        const pA = Number(a.meta?.period_index ?? 0)
        const pB = Number(b.meta?.period_index ?? 0)
        if (pA !== pB) return pA - pB
        const bkA = a.meta?.is_extra_booking ? 1 : 0
        const bkB = b.meta?.is_extra_booking ? 1 : 0
        return bkA - bkB
      })
    })

    return map
  }, [filteredRecords])

  const extraBookingsCount = records.filter((r) => Boolean(r.meta?.is_extra_booking)).length
  const totalSlotsCount = records.length - extraBookingsCount
  const labSlotsCount = records.filter((r) => !r.meta?.is_extra_booking && Boolean(r.meta?.is_laboratory || r.meta?.lab_name)).length

  return (
    <div className="space-y-3">
      {/* Dynamic Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] px-3.5 py-2 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          {department && (
            <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
              Dept: {department}
            </span>
          )}
          {semester && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              {semester.replace('SEM_', 'Sem ')}
            </span>
          )}
          {section && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              {section === 'ALL' ? 'All Sections' : `Sec ${section}`}
            </span>
          )}
          <span className="text-xs text-[#7a898c] dark:text-[#7ba09d] font-medium">
            {totalSlotsCount} weekly periods ({labSlotsCount} lab sessions)
            {extraBookingsCount > 0 ? ` · ${extraBookingsCount} confirmed booking${extraBookingsCount === 1 ? '' : 's'}` : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search size={13} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-[#758386]" />
            <input
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Search subject, faculty, section, room..."
              className="h-8 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-[#fafcfb] dark:bg-[#072a2f] pl-7 pr-2.5 text-xs outline-none focus:border-[#08747c]"
            />
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#062327] px-2.5 py-1 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] shadow-xs hover:bg-[#edf2f1] dark:hover:bg-[#072d32] transition cursor-pointer"
          >
            <Printer size={13} />
            <span className="hidden sm:inline">Print</span>
          </button>

          <div className="flex items-center gap-0.5 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-0.5">
            <button
              onClick={() => setViewMode('matrix')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition ${viewMode === 'matrix'
                  ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                  : 'text-[#647376] dark:text-[#8ea5a3] hover:text-[#172326]'
                }`}
            >
              <LayoutGrid size={13} />
              Grid
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition ${viewMode === 'list'
                  ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                  : 'text-[#647376] dark:text-[#8ea5a3] hover:text-[#172326]'
                }`}
            >
              <List size={13} />
              List
            </button>
          </div>
        </div>
      </div>

      {canDelete && selectableSlotIds.length > 0 && (
        <BulkActionBar
          totalCount={selectableSlotIds.length}
          selectedCount={slotSelection.selectedCount}
          allSelected={slotSelection.allSelected}
          onToggleAll={slotSelection.toggleAll}
          onClear={slotSelection.clear}
          onDeleteSelected={() => setConfirmBulkDeleteOpen(true)}
          deleting={bulkDeletingSlots}
          itemLabel="timetable slots"
          deleteLabel="Delete Selected Slots"
        />
      )}

      {viewMode === 'matrix' ? (
        <WeeklyMatrixGrid
          slotsByDay={slotsByDay}
          activePeriod={activePeriod}
          canDelete={canDelete}
          onAddSlot={onAddSlot}
          isSelected={canDelete ? slotSelection.isSelected : undefined}
          onToggleSelect={canDelete ? slotSelection.toggle : undefined}
        />
      ) : (
        <DayByDayListView
          records={filteredRecords}
          canDelete={canDelete}
          onAddSlot={onAddSlot}
          isSelected={canDelete ? slotSelection.isSelected : undefined}
          onToggleSelect={canDelete ? slotSelection.toggle : undefined}
        />
      )}

      {confirmBulkDeleteOpen && (
        <ConfirmActionModal
          title="Delete Selected Timetable Slots?"
          subject={`${slotSelection.selectedCount} scheduled class period(s)`}
          description="Removes all selected classes from the active published timetable across student, faculty, classroom, and laboratory views."
          confirmLabel={`Delete ${slotSelection.selectedCount} Slots`}
          loading={bulkDeletingSlots}
          onClose={() => setConfirmBulkDeleteOpen(false)}
          onConfirm={handleBulkDeleteSlots}
        />
      )}
    </div>
  )
}

export function WeeklyMatrixGrid({
  slotsByDay,
  activePeriod,
  canDelete,
  onAddSlot,
  isSelected,
  onToggleSelect,
}: {
  slotsByDay: Record<string, AcademicRecord[]>
  activePeriod: number | null
  canDelete: boolean
  onAddSlot?: (prefill: { day_of_week: string; period_index: string }) => void
  isSelected?: (id: string) => boolean
  onToggleSelect?: (id: string) => void
}) {
  return (
    <Panel className="overflow-hidden">
      <div className="overflow-auto max-h-[calc(100vh-330px)]">
        <table className="w-full min-w-[1080px] border-collapse text-left">
          <thead className="sticky top-0 z-20 shadow-xs">
            <tr className="border-b border-[#dce4e3] dark:border-[#124349] bg-[#f7f9f9] dark:bg-[#031d21]">
              <th className="sticky left-0 z-20 w-24 bg-[#f7f9f9] dark:bg-[#031d21] px-3 py-2 text-[10px] font-semibold text-[#003135] dark:text-[#55d6dc]">
                Day / Period
              </th>
              <th
                className={`w-[13%] border-l border-[#e8efee] dark:border-[#124349] px-2 py-1.5 text-center ${activePeriod === 1 ? 'bg-[#e2f1f0] dark:bg-[#063b41] text-[#076970] dark:text-[#55d6dc]' : ''
                  }`}
              >
                <span className="block text-[11px] font-semibold">Period 1</span>
                <span className="text-[9px] text-[#7a898c] dark:text-[#7ba09d]">09:00 - 10:00</span>
              </th>
              <th
                className={`w-[13%] border-l border-[#e8efee] dark:border-[#124349] px-2 py-1.5 text-center ${activePeriod === 2 ? 'bg-[#e2f1f0] dark:bg-[#063b41] text-[#076970] dark:text-[#55d6dc]' : ''
                  }`}
              >
                <span className="block text-[11px] font-semibold">Period 2</span>
                <span className="text-[9px] text-[#7a898c] dark:text-[#7ba09d]">10:00 - 11:00</span>
              </th>
              <th className="w-10 border-l border-r border-[#dce4e3] dark:border-[#124349] bg-[#f0f4f3] dark:bg-[#02181b] px-1 py-1.5 text-center text-[9px] font-semibold tracking-wide text-[#647376] dark:text-[#7ba09d]">
                TEA
              </th>
              <th
                className={`w-[13%] px-2 py-1.5 text-center ${activePeriod === 3 ? 'bg-[#e2f1f0] dark:bg-[#063b41] text-[#076970] dark:text-[#55d6dc]' : ''
                  }`}
              >
                <span className="block text-[11px] font-semibold">Period 3</span>
                <span className="text-[9px] text-[#7a898c] dark:text-[#7ba09d]">11:10 - 12:10</span>
              </th>
              <th
                className={`w-[13%] border-l border-[#e8efee] dark:border-[#124349] px-2 py-1.5 text-center ${activePeriod === 4 ? 'bg-[#e2f1f0] dark:bg-[#063b41] text-[#076970] dark:text-[#55d6dc]' : ''
                  }`}
              >
                <span className="block text-[11px] font-semibold">Period 4</span>
                <span className="text-[9px] text-[#7a898c] dark:text-[#7ba09d]">12:10 - 13:10</span>
              </th>
              <th className="w-12 border-l border-r border-[#dce4e3] dark:border-[#124349] bg-[#e8efee] dark:bg-[#02181b] px-1 py-1.5 text-center text-[9px] font-semibold tracking-wide text-[#076970] dark:text-[#55d6dc]">
                LUNCH
              </th>
              <th
                className={`w-[13%] px-2 py-1.5 text-center ${activePeriod === 5 ? 'bg-[#e2f1f0] dark:bg-[#063b41] text-[#076970] dark:text-[#55d6dc]' : ''
                  }`}
              >
                <span className="block text-[11px] font-semibold">Period 5</span>
                <span className="text-[9px] text-[#7a898c] dark:text-[#7ba09d]">14:00 - 15:00</span>
              </th>
              <th
                className={`w-[13%] border-l border-[#e8efee] dark:border-[#124349] px-2 py-1.5 text-center ${activePeriod === 6 ? 'bg-[#e2f1f0] dark:bg-[#063b41] text-[#076970] dark:text-[#55d6dc]' : ''
                  }`}
              >
                <span className="block text-[11px] font-semibold">Period 6</span>
                <span className="text-[9px] text-[#7a898c] dark:text-[#7ba09d]">15:00 - 16:00</span>
              </th>
              <th
                className={`w-[13%] border-l border-[#e8efee] dark:border-[#124349] px-2 py-1.5 text-center ${activePeriod === 7 ? 'bg-[#e2f1f0] dark:bg-[#063b41] text-[#076970] dark:text-[#55d6dc]' : ''
                  }`}
              >
                <span className="block text-[11px] font-semibold">Period 7</span>
                <span className="text-[9px] text-[#7a898c] dark:text-[#7ba09d]">16:00 - 17:00</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {ACADEMIC_DAYS.map((day) => {
              const daySlots = slotsByDay[day] || []
              const slotsByPeriod: Record<number, AcademicRecord[]> = {}
              daySlots.forEach((s) => {
                const idx = Number(s.meta?.period_index)
                if (idx) {
                  if (!slotsByPeriod[idx]) slotsByPeriod[idx] = []
                  if (s.meta?.is_extra_booking && slotsByPeriod[idx].some((x) => !x.meta?.is_extra_booking)) {
                    return
                  }
                  if (!s.meta?.is_extra_booking) {
                    slotsByPeriod[idx] = slotsByPeriod[idx].filter((x) => !x.meta?.is_extra_booking)
                  }
                  slotsByPeriod[idx].push(s)
                }
              })

              return (
                <tr key={day} className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#072c31]">
                  <td className="sticky left-0 z-10 border-r border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] px-3 py-1.5 font-semibold text-[#003135] dark:text-[#55d6dc] text-[11px]">
                    {day.slice(0, 3)}
                    <span className="hidden sm:inline">{day.slice(3)}</span>
                  </td>

                  <GridCell slots={slotsByPeriod[1]} day={day} period={1} canDelete={canDelete} isLive={activePeriod === 1} onAddSlot={onAddSlot} isSelected={isSelected} onToggleSelect={onToggleSelect} />
                  <GridCell slots={slotsByPeriod[2]} day={day} period={2} canDelete={canDelete} isLive={activePeriod === 2} onAddSlot={onAddSlot} isSelected={isSelected} onToggleSelect={onToggleSelect} />

                  <td className="border-l border-r border-[#dce4e3] dark:border-[#124349] bg-[#f0f4f3]/60 dark:bg-[#02181b] text-center text-[10px] font-semibold text-[#92a1a0]">
                    ·
                  </td>

                  <GridCell slots={slotsByPeriod[3]} day={day} period={3} canDelete={canDelete} isLive={activePeriod === 3} onAddSlot={onAddSlot} isSelected={isSelected} onToggleSelect={onToggleSelect} />
                  <GridCell slots={slotsByPeriod[4]} day={day} period={4} canDelete={canDelete} isLive={activePeriod === 4} onAddSlot={onAddSlot} isSelected={isSelected} onToggleSelect={onToggleSelect} />

                  <td className="border-l border-r border-[#dce4e3] dark:border-[#124349] bg-[#e8efee]/60 dark:bg-[#02181b] text-center text-[10px] font-semibold text-[#076970]/60 dark:text-[#55d6dc]/60">
                    ·
                  </td>

                  <GridCell slots={slotsByPeriod[5]} day={day} period={5} canDelete={canDelete} isLive={activePeriod === 5} onAddSlot={onAddSlot} isSelected={isSelected} onToggleSelect={onToggleSelect} />
                  <GridCell slots={slotsByPeriod[6]} day={day} period={6} canDelete={canDelete} isLive={activePeriod === 6} onAddSlot={onAddSlot} isSelected={isSelected} onToggleSelect={onToggleSelect} />
                  <GridCell slots={slotsByPeriod[7]} day={day} period={7} canDelete={canDelete} isLive={activePeriod === 7} onAddSlot={onAddSlot} isSelected={isSelected} onToggleSelect={onToggleSelect} />
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

export function GridCell({
  slots,
  day,
  period,
  canDelete,
  isLive,
  onAddSlot,
  isSelected,
  onToggleSelect,
}: {
  slots?: AcademicRecord[]
  day: string
  period: number
  canDelete: boolean
  isLive: boolean
  onAddSlot?: (prefill: { day_of_week: string; period_index: string }) => void
  isSelected?: (id: string) => boolean
  onToggleSelect?: (id: string) => void
}) {
  if (!slots || slots.length === 0) {
    return (
      <td
        className={`border-l border-[#e8efee] dark:border-[#124349] p-1 text-center text-[10px] text-[#9ba8a9] ${isLive ? 'bg-[#f4faf9] dark:bg-[#063137]' : ''
          }`}
      >
        {canDelete && onAddSlot ? (
          <button
            type="button"
            onClick={() => onAddSlot({ day_of_week: day, period_index: String(period) })}
            title={`Add timetable slot for ${day} Period ${period}`}
            className="mx-auto inline-flex items-center gap-0.5 rounded-md border border-dashed border-[#c7d9d7] dark:border-[#19535a] bg-[#f8fbfa] dark:bg-[#042125] px-2 py-1 text-[9px] font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#e8f5f4] dark:hover:bg-[#08383f] hover:border-[#08747c] transition cursor-pointer"
          >
            <Plus size={10} />
            Add
          </button>
        ) : (
          <span className="inline-block py-1 text-[#b9cac7] dark:text-[#426466]">—</span>
        )}
      </td>
    )
  }

  return (
    <td
      className={`border-l border-[#e8efee] dark:border-[#124349] p-1 align-top transition-colors ${isLive ? 'bg-[#f0faf9] dark:bg-[#08383e]' : ''
        }`}
    >
      <div className="space-y-1">
        {slots.map((slot) => {
          const isExtraBooking = Boolean(slot.meta?.is_extra_booking)
          const isContinuous = Boolean(slot.meta?.is_continuous)
          const isLab = !isExtraBooking && Boolean(slot.meta?.is_laboratory || slot.meta?.lab_name)
          const continuousLabel = slot.meta?.continuous_label ? String(slot.meta.continuous_label) : null
          const checked = isSelected ? isSelected(slot.id) : false

          return (
            <div
              key={slot.id}
              className={`flex flex-col justify-between rounded-md border p-1.5 text-left ${slots.length === 1 ? 'h-full min-h-[58px]' : ''} ${
                checked
                  ? 'border-[#08747c] ring-1 ring-[#08747c] bg-[#e6f6f5] dark:bg-[#083b41]'
                  : isExtraBooking
                    ? 'border-amber-300 dark:border-amber-700/60 bg-amber-50/90 dark:bg-[#2a1f0b]'
                    : isContinuous
                      ? 'border-[#08747c]/30 dark:border-[#0fa4af]/40 bg-[#ebf7f6] dark:bg-[#06343a]'
                      : isLab
                        ? 'border-[#c9e3d9] dark:border-[#13493b] bg-[#f2f9f6] dark:bg-[#052924]'
                        : 'border-[#e0e7e6] dark:border-[#124349] bg-white dark:bg-[#082a2f]'
                }`}
            >
              <div>
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1 min-w-0">
                    {canDelete && !isExtraBooking && onToggleSelect && (
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleSelect(slot.id)}
                        aria-label={`Select slot ${slot.title}`}
                        className="h-3 w-3 shrink-0 rounded accent-[#08747c] cursor-pointer"
                      />
                    )}
                    <span className={`font-mono text-[9px] font-bold truncate ${isExtraBooking ? 'text-amber-800 dark:text-amber-300' : 'text-[#08747c] dark:text-[#55d6dc]'}`}>
                      {String(slot.meta?.subject_code || slot.id.split('-').slice(-2).join('-'))}
                    </span>
                  </div>
                  {isExtraBooking ? (
                    <span className="rounded bg-amber-200/80 dark:bg-amber-900/60 px-1 py-0.2 text-[8px] font-bold text-amber-900 dark:text-amber-200 shrink-0">
                      BOOKED
                    </span>
                  ) : isLab ? (
                    <span className="rounded bg-[#08747c]/10 dark:bg-[#08747c]/30 px-1 py-0.2 text-[8px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                      LAB
                    </span>
                  ) : slot.meta?.section_name ? (
                    <span className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.2 text-[8px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                      Sec {String(slot.meta.section_name)}
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 line-clamp-1 text-[10px] font-semibold text-[#172326] dark:text-[#e2f0ef] leading-tight" title={slot.title}>
                  {slot.title}
                </p>
              </div>

              <div className="mt-1 border-t border-black/5 dark:border-white/5 pt-0.5 text-[9px] text-[#647376] dark:text-[#8ea5a3]">
                <p className="truncate font-medium" title={slot.subtitle || String(slot.meta?.faculty_name || '')}>
                  {slot.subtitle || String(slot.meta?.faculty_name || '')}
                </p>
                <div className="flex items-center justify-between mt-0.5">
                  <span className="truncate font-mono text-[8px] text-[#7a898c] dark:text-[#7ba09d]">
                    {isExtraBooking
                      ? String(slot.meta?.booking_date || slot.meta?.room_id || 'CONFIRMED')
                      : String(slot.meta?.room_id || slot.meta?.room_number || '')}
                  </span>
                  {continuousLabel && (
                    <span className="text-[8px] font-semibold text-[#08747c] dark:text-[#55d6dc]" title={continuousLabel}>
                      Continuous
                    </span>
                  )}
                </div>
              </div>

              {canDelete && !isExtraBooking && (
                <div className="mt-0.5 flex items-center justify-end gap-2">
                  <EditSlotButton slot={slot} />
                  <DeleteSlotButton slotId={slot.id} />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </td>
  )
}

export function DayByDayListView({
  records,
  canDelete,
  onAddSlot,
  isSelected,
  onToggleSelect,
}: {
  records: AcademicRecord[]
  canDelete: boolean
  onAddSlot?: (prefill: { day_of_week: string; period_index: string }) => void
  isSelected?: (id: string) => boolean
  onToggleSelect?: (id: string) => void
}) {
  const groups = useMemo(() => {
    return records.reduce<Record<string, AcademicRecord[]>>((res, r) => {
      const d = String(r.meta?.day_of_week || r.meta?.day || 'MONDAY').toUpperCase()
      if (!res[d]) res[d] = []
      res[d].push(r)
      return res
    }, {})
  }, [records])

  return (
    <div className="space-y-4">
      {ACADEMIC_DAYS.map((day) => {
        const daySlots = groups[day] || []
        if (daySlots.length === 0 && !(canDelete && onAddSlot)) return null
        const occupiedPeriods = new Set(daySlots.map((s) => Number(s.meta?.period_index)).filter(Boolean))
        const freePeriods = [1, 2, 3, 4, 5, 6, 7].filter((p) => !occupiedPeriods.has(p))

        return (
          <Panel key={day} className="overflow-hidden p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#003135] dark:text-[#55d6dc] flex items-center gap-2">
                <CalendarDays size={16} className="text-[#08747c]" />
                {day}
                <span className="rounded-full bg-[#f0f4f3] dark:bg-[#0b3339] px-2 py-0.5 text-[10px] font-medium text-[#647376] dark:text-[#8ea5a3]">
                  {daySlots.length} sessions
                </span>
              </h3>
              {canDelete && onAddSlot && freePeriods.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {freePeriods.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => onAddSlot({ day_of_week: day, period_index: String(p) })}
                      className="inline-flex items-center gap-0.5 rounded border border-dashed border-[#b6cfcd] dark:border-[#19535a] bg-[#f6fbfa] dark:bg-[#042125] px-1.5 py-0.5 text-[10px] font-semibold text-[#08747c] dark:text-[#55d6dc] hover:bg-[#e8f5f4] cursor-pointer"
                    >
                      <Plus size={10} /> P{p}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {daySlots.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 stagger-grid">
                {daySlots.map((slot) => {
                  const isExtraBooking = Boolean(slot.meta?.is_extra_booking)
                  const isContinuous = Boolean(slot.meta?.is_continuous)
                  const isLab = !isExtraBooking && Boolean(slot.meta?.is_laboratory || slot.meta?.lab_name)
                  const checked = isSelected ? isSelected(slot.id) : false
                  return (
                    <div
                      key={slot.id}
                      className={`rounded-lg border p-3.5 transition ${
                        checked
                          ? 'border-[#08747c] ring-1 ring-[#08747c] bg-[#e6f6f5] dark:bg-[#083b41]'
                          : isExtraBooking
                            ? 'border-amber-300 dark:border-amber-700/60 bg-amber-50/90 dark:bg-[#2a1f0b]'
                            : isContinuous
                              ? 'border-[#08747c]/30 dark:border-[#0fa4af]/40 bg-[#ebf7f6] dark:bg-[#06343a]'
                              : isLab
                                ? 'border-[#c9e3d9] dark:border-[#13493b] bg-[#f2f9f6] dark:bg-[#052924]'
                                : 'border-[#e0e7e6] dark:border-[#124349] bg-white dark:bg-[#082a2f]'
                        }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {canDelete && !isExtraBooking && onToggleSelect && (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => onToggleSelect(slot.id)}
                              aria-label={`Select slot ${slot.title}`}
                              className="h-3.5 w-3.5 rounded accent-[#08747c] cursor-pointer"
                            />
                          )}
                          <span className={`font-mono text-[10px] font-semibold ${isExtraBooking ? 'text-amber-800 dark:text-amber-300' : 'text-[#08747c] dark:text-[#55d6dc]'}`}>
                            {String(slot.meta?.period || `Period ${slot.meta?.period_index}`)}
                          </span>
                        </div>
                        {isExtraBooking ? (
                          <span className="rounded bg-amber-200/80 dark:bg-amber-900/60 px-1.5 py-0.5 text-[9px] font-bold text-amber-900 dark:text-amber-200">
                            BOOKED ({String(slot.meta?.booking_type || 'EVENT')})
                          </span>
                        ) : isLab ? (
                          <span className="rounded bg-[#08747c]/10 dark:bg-[#08747c]/30 px-1.5 py-0.5 text-[9px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                            PRACTICAL LAB
                          </span>
                        ) : null}
                      </div>
                      <h4 className="mt-1 text-xs font-semibold text-[#172326] dark:text-[#e2f0ef] leading-tight">
                        {slot.title}
                      </h4>
                      <p className="mt-2 text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                        {String(slot.subtitle || slot.meta?.faculty_name || '')}
                      </p>
                      <div className="mt-3 flex items-center justify-between border-t border-black/5 dark:border-white/5 pt-2 text-[10px] text-[#7a898c] dark:text-[#7ba09d]">
                        <span className="font-mono">
                          {isExtraBooking
                            ? String(slot.meta?.booking_date || slot.meta?.room_id || '')
                            : String(slot.meta?.room_id || slot.meta?.room_number || '')}
                        </span>
                        {slot.meta?.continuous_label && (
                          <span className="font-semibold text-[#08747c] dark:text-[#55d6dc]">
                            {String(slot.meta.continuous_label)}
                          </span>
                        )}
                      </div>
                      {canDelete && !isExtraBooking && (
                        <div className="mt-2 pt-1 flex items-center gap-3">
                          <EditSlotButton slot={slot} />
                          <DeleteSlotButton slotId={slot.id} />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </Panel>
        )
      })}
    </div>
  )
}

export function EditSlotButton({ slot }: { slot: AcademicRecord }) {
  const [open, setOpen] = useState(false)
  const meta = slot.meta || {}
  const slotDept = String(meta.department_id || meta.section_dept || '').toUpperCase()
  const [sectionId, setSectionId] = useState(String(meta.section_id || ''))
  const [dayOfWeek, setDayOfWeek] = useState(String(meta.day_of_week || meta.day || 'MONDAY').toUpperCase())
  const [periodIndex, setPeriodIndex] = useState(String(meta.period_index || '1'))
  const [facultyId, setFacultyId] = useState(String(meta.faculty_id || meta.staff_id || ''))
  const [roomId, setRoomId] = useState(String(meta.room_id || ''))
  const [subjectId, setSubjectId] = useState(String(meta.subject_id || ''))
  const [isLaboratory, setIsLaboratory] = useState(Boolean(meta.is_laboratory || meta.lab_id))
  const [labId, setLabId] = useState(String(meta.lab_id || ''))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const staffRes = useLiveResource<{ data?: Array<{ staff_id: string; full_name: string; department_id?: string }> }>(
    open ? `/api/v1/staff?category=TEACHING${slotDept ? `&department=${encodeURIComponent(slotDept)}` : ''}` : null
  )
  const roomsRes = useLiveResource<{ data?: { facilities?: Array<{ room_id?: string; id?: string; room_number?: string; name?: string; department_id?: string }> } }>(
    open ? `/api/v1/availability${slotDept ? `?department=${encodeURIComponent(slotDept)}` : ''}` : null
  )
  const subjectsRes = useLiveResource<{ data?: Array<{ subject_id: string; subject_code: string; subject_name: string; department_id?: string }> }>(
    open ? `/api/v1/timetables/subjects${slotDept ? `?department=${encodeURIComponent(slotDept)}` : ''}` : null
  )
  const sectionsRes = useLiveResource<{ data?: Array<{ section_id: string; department_id: string; semester_id: string; section_name: string }> }>(
    open ? `/api/v1/timetables/sections${slotDept ? `?department=${encodeURIComponent(slotDept)}` : ''}` : null
  )
  const labsRes = useLiveResource<{ data?: Array<{ lab_id: string; name: string; room_id: string; department_id?: string }> }>(
    open ? `/api/v1/laboratories?scope=ALL${slotDept ? `&department=${encodeURIComponent(slotDept)}` : ''}` : null
  )

  const staffList = Array.isArray(staffRes.data?.data) ? staffRes.data!.data : []
  const roomList = Array.isArray(roomsRes.data?.data?.facilities) ? roomsRes.data!.data!.facilities : []
  const subjectList = Array.isArray(subjectsRes.data?.data) ? subjectsRes.data!.data : []
  const sectionList = Array.isArray(sectionsRes.data?.data) ? sectionsRes.data!.data : []
  const labsList = Array.isArray(labsRes.data?.data) ? labsRes.data!.data : []

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const selectedLab = isLaboratory && labId ? labsList.find((l) => l.lab_id === labId) : null
      const effectiveRoomId = selectedLab?.room_id || roomId || undefined
      const raw = await backendFetch(`/api/v1/admin/slots/${encodeURIComponent(slot.id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          section_id: sectionId || undefined,
          day_of_week: dayOfWeek,
          period_index: Number(periodIndex),
          faculty_id: facultyId || undefined,
          room_id: effectiveRoomId,
          subject_id: subjectId || undefined,
          is_laboratory: isLaboratory,
          lab_id: isLaboratory ? (labId || null) : null,
        }),
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.success === false) throw new Error(res?.message || 'Failed to update timetable slot')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: 'Timetable slot updated cleanly.', type: 'success' },
      }))
      setOpen(false)
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setError(err?.message || 'Conflict or validation error updating slot.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null)
          setSectionId(String(meta.section_id || ''))
          setDayOfWeek(String(meta.day_of_week || meta.day || 'MONDAY').toUpperCase())
          setPeriodIndex(String(meta.period_index || '1'))
          setFacultyId(String(meta.faculty_id || meta.staff_id || ''))
          setRoomId(String(meta.room_id || ''))
          setSubjectId(String(meta.subject_id || ''))
          setIsLaboratory(Boolean(meta.is_laboratory || meta.lab_id))
          setLabId(String(meta.lab_id || ''))
          setOpen(true)
        }}
        className="text-[10px] font-semibold text-[#08747c] dark:text-[#55d6dc] hover:underline cursor-pointer"
      >
        Edit
      </button>

      {open && (
        <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
          <div className={FORM_MODAL_SCRIM_CLASS} onClick={() => setOpen(false)} />
          <div className={`${FORM_MODAL_PANEL_CLASS} max-w-md`}>
            <header className={FORM_MODAL_HEADER_CLASS}>
              <div className="min-w-0 flex-1 pr-3">
                <span className="font-mono text-[10px] font-bold uppercase text-[#08747c] dark:text-[#38e0d2]">
                  Timetable Slot Modification
                </span>
                <h2 className="text-sm font-bold text-[#003135] dark:text-[#f4f9fb] truncate">{slot.title}</h2>
              </div>
              <button
                type="button"
                aria-label="Close slot editor"
                onClick={() => setOpen(false)}
                className={FORM_MODAL_CLOSE_CLASS}
              >
                <X size={16} />
              </button>
            </header>
            <form onSubmit={handleSave} className="p-5 space-y-3 overflow-y-auto flex-1">
              {error && (
                <div className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 p-2.5 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}
              {sectionList.length > 0 && (
                <div>
                  <label className={FORM_LABEL_CLASS}>Class Cohort (Year · Sem · Section)</label>
                  <select
                    value={sectionId}
                    onChange={(e) => setSectionId(e.target.value)}
                    className={FORM_INPUT_CLASS}
                  >
                    {sectionList.map((sec) => (
                      <option key={sec.section_id} value={sec.section_id}>
                        {sec.department_id} · {sec.semester_id.replace('SEM_', 'Sem ')} · Section {sec.section_name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={FORM_LABEL_CLASS}>Day</label>
                  <select
                    value={dayOfWeek}
                    onChange={(e) => setDayOfWeek(e.target.value)}
                    className={FORM_INPUT_CLASS}
                  >
                    {ACADEMIC_DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className={FORM_LABEL_CLASS}>Period</label>
                  <select
                    value={periodIndex}
                    onChange={(e) => setPeriodIndex(e.target.value)}
                    className={FORM_INPUT_CLASS}
                  >
                    {['1', '2', '3', '4', '5', '6', '7'].map((p) => <option key={p} value={p}>Period {p}</option>)}
                  </select>
                </div>
              </div>
              {subjectList.length > 0 && (
                <div>
                  <label className={FORM_LABEL_CLASS}>Subject</label>
                  <select
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    className={FORM_INPUT_CLASS}
                  >
                    {subjectList.map((sub) => (
                      <option key={sub.subject_id} value={sub.subject_id}>{sub.subject_code} — {sub.subject_name}</option>
                    ))}
                  </select>
                </div>
              )}
              {staffList.length > 0 && (
                <div>
                  <label className={FORM_LABEL_CLASS}>Assigned Faculty</label>
                  <select
                    value={facultyId}
                    onChange={(e) => setFacultyId(e.target.value)}
                    className={FORM_INPUT_CLASS}
                  >
                    {staffList.map((st) => (
                      <option key={st.staff_id} value={st.staff_id}>{st.full_name} ({st.department_id || ''})</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={FORM_LABEL_CLASS}>Session Type</label>
                  <select
                    value={isLaboratory ? 'true' : 'false'}
                    onChange={(e) => {
                      const nextIsLab = e.target.value === 'true'
                      setIsLaboratory(nextIsLab)
                      if (!nextIsLab) setLabId('')
                    }}
                    className={FORM_INPUT_CLASS}
                  >
                    <option value="false">Theory / Classroom</option>
                    <option value="true">Practical / Laboratory</option>
                  </select>
                </div>
                {isLaboratory && labsList.length > 0 && (
                  <div>
                    <label className={FORM_LABEL_CLASS}>Particular Lab</label>
                    <select
                      value={labId}
                      onChange={(e) => {
                        const nextLabId = e.target.value
                        setLabId(nextLabId)
                        const matched = labsList.find((l) => l.lab_id === nextLabId)
                        if (matched?.room_id) setRoomId(matched.room_id)
                      }}
                      className={FORM_INPUT_CLASS}
                    >
                      <option value="">Select Lab…</option>
                      {labsList.map((l) => (
                        <option key={l.lab_id} value={l.lab_id}>{l.name}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              {roomList.length > 0 && (
                <div>
                  <label className={FORM_LABEL_CLASS}>Room / Facility</label>
                  <select
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                    className={FORM_INPUT_CLASS}
                  >
                    {roomList.map((rm) => {
                      const rid = rm.room_id || rm.id || ''
                      return <option key={rid} value={rid}>{rm.room_number || rid}{rm.name ? ` — ${rm.name}` : ''}</option>
                    })}
                  </select>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-[#e3e9e8] dark:border-[#2e4656]">
                <button type="button" onClick={() => setOpen(false)} className={FORM_CANCEL_BTN_CLASS}>
                  Cancel
                </button>
                <button type="submit" disabled={saving} className={FORM_SUBMIT_BTN_CLASS}>
                  {saving ? <LoaderCircle size={13} className="animate-spin" /> : <Save size={13} />}
                  Save Slot
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}

export function DeleteSlotButton({ slotId }: { slotId: string }) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [working, setWorking] = useState(false)
  const [errMsg, setErrMsg] = useState<string | null>(null)
  async function remove() {
    setWorking(true)
    setErrMsg(null)
    try {
      await mutateAcademicEndpoint(`/api/v1/admin/slots/${encodeURIComponent(slotId)}`, 'DELETE')
      setConfirmOpen(false)
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (e: any) {
      setErrMsg(e?.message || 'Failed to delete timetable slot.')
    } finally {
      setWorking(false)
    }
  }
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setErrMsg(null)
          setConfirmOpen(true)
        }}
        className="text-[10px] font-semibold text-[#913b2c] dark:text-[#f08575] hover:underline cursor-pointer"
      >
        Delete
      </button>
      {confirmOpen && (
        <ConfirmActionModal
          title="Delete Timetable Slot?"
          subject={`Slot ${slotId}`}
          description="Removes this scheduled period from the published cohort timetable."
          confirmLabel="Delete Slot"
          loading={working}
          error={errMsg}
          onClose={() => setConfirmOpen(false)}
          onConfirm={remove}
        />
      )}
    </>
  )
}

/* =========================================================================
   GENERIC RECORD COLLECTIONS (Labs, Availability, Workload, etc.)
   ========================================================================= */
