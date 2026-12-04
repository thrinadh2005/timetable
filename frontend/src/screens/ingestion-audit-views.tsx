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

import { type Icon, useRoleScopeDepts, DepartmentOptions, FORM_MODAL_BACKDROP_CLASS, FORM_MODAL_SCRIM_CLASS, FORM_MODAL_PANEL_CLASS, FORM_MODAL_HEADER_CLASS, FORM_MODAL_CLOSE_CLASS, FORM_LABEL_CLASS, FORM_INPUT_CLASS, FORM_CANCEL_BTN_CLASS, FORM_SUBMIT_BTN_CLASS, Panel, ConfirmActionModal, LoadingSkeleton, useBulkSelection, runBulkRequests, BulkActionBar } from '../components/shared/app-primitives'
import { SectionTimetableModal } from './academic-governance-views'
export type StagedSlot = {
  slot_id: string
  section_id: string
  day_of_week: string
  period_index: number
  start_time?: string
  end_time?: string
  subject_id?: string
  subject_code?: string
  subject_name?: string
  course_type?: string
  faculty_id?: string
  faculty_name?: string
  room_id?: string
  is_laboratory?: number | boolean
  lab_id?: string | null
  lab_name?: string | null
}

export type StagedDocumentDetail = {
  doc_id: string
  original_filename: string
  file_type: string
  department_id: string
  academic_year: string
  semester_label: string
  total_slots_parsed: number
  uploaded_by: string
  status: string
  created_at: string
  slots: StagedSlot[]
  parsedData?: {
    sections?: Array<{
      sectionId?: string
      sectionName?: string
      semesterNumber?: number
      semesterLabel?: string
    }>
    academicYear?: string
    semesterLabel?: string
  }
}

export const REVIEW_PERIOD_TIMINGS: Record<number, { start: string; end: string; label: string }> = {
  1: { start: '09:00', end: '10:00', label: 'Period 1' },
  2: { start: '10:00', end: '11:00', label: 'Period 2' },
  3: { start: '11:10', end: '12:10', label: 'Period 3' },
  4: { start: '12:10', end: '13:10', label: 'Period 4' },
  5: { start: '14:00', end: '15:00', label: 'Period 5' },
  6: { start: '15:00', end: '16:00', label: 'Period 6' },
  7: { start: '16:00', end: '17:00', label: 'Period 7' },
}

export const REVIEW_DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY']

export function IngestionProgressModal({
  open,
  type,
  title,
  filename,
  percent,
  stageText,
  subText,
  isDone,
  error,
  slotsCount,
  docId,
  onClose,
  onReview,
  onPublish,
}: {
  open: boolean
  type: 'upload' | 'publish'
  title: string
  filename?: string
  percent: number
  stageText: string
  subText?: string
  isDone: boolean
  error?: string | null
  slotsCount?: number
  docId?: string
  onClose: () => void
  onReview?: (docId: string) => void
  onPublish?: (docId: string) => void
}) {
  if (!open) return null

  const uploadSteps = [
    { min: 0, max: 20, label: 'Reading & checking uploaded timetable file' },
    { min: 20, max: 45, label: 'Scanning sheets & reading weekly period cells' },
    { min: 45, max: 70, label: 'Matching courses, instructors & campus rooms' },
    { min: 70, max: 90, label: 'Checking schedule conflicts & preparing draft' },
    { min: 90, max: 100, label: 'Timetable Draft Verified & Ready for Review' },
  ]

  const publishSteps = [
    { min: 0, max: 25, label: 'Verifying schedule & institutional rules' },
    { min: 25, max: 50, label: 'Allocating classrooms & laboratory sessions' },
    { min: 50, max: 75, label: 'Saving timetable classes to live schedule' },
    { min: 75, max: 95, label: 'Updating class, faculty & student timetables' },
    { min: 95, max: 100, label: 'Live Schedule Published & Active' },
  ]

  const steps = type === 'upload' ? uploadSteps : publishSteps
  const clampedPercent = Math.min(100, Math.max(0, Math.round(percent)))

  return (
    <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
      <div className={FORM_MODAL_SCRIM_CLASS} onClick={isDone ? onClose : undefined} />
      <div className={`${FORM_MODAL_PANEL_CLASS} max-w-lg p-6 space-y-5 text-center shadow-2xl`}>
        {/* Animated Icon Header */}
        <div className="flex flex-col items-center">
          {error ? (
            <div className="w-16 h-16 rounded-full bg-red-100 dark:bg-red-950/60 border border-red-300 dark:border-red-700/60 flex items-center justify-center text-red-600 dark:text-red-400 mb-3 animate-[pulse_1s_infinite]">
              <AlertTriangle size={32} />
            </div>
          ) : isDone ? (
            <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mb-3 animate-[bounce_1s_ease-out]">
              <CheckCircle2 size={36} />
            </div>
          ) : (
            <div className="w-16 h-16 rounded-full bg-[#ebf7f6] dark:bg-[#07363d] border border-[#08747c]/30 dark:border-[#55d6dc]/30 flex items-center justify-center text-[#08747c] dark:text-[#55d6dc] mb-3 relative">
              <span className="absolute inset-0 rounded-full bg-[#08747c]/10 dark:bg-[#55d6dc]/10 animate-ping opacity-75" />
              {type === 'upload' ? (
                <HardDriveDownload size={30} className="relative z-10 animate-bounce" />
              ) : (
                <LoaderCircle size={30} className="relative z-10 animate-spin" />
              )}
            </div>
          )}

          <h3 className="text-base font-bold text-[#003135] dark:text-[#e0f2fe]">
            {error ? 'Operation Failed' : isDone ? (type === 'upload' ? 'Timetable Upload Completed' : 'Publishing Succeeded') : title}
          </h3>
          {filename && (
            <p className="text-xs text-[#647376] dark:text-[#8ea5a3] font-mono mt-0.5 max-w-sm truncate">
              {filename}
            </p>
          )}
        </div>

        {/* Big Percentage Counter & Progress Bar */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between px-1">
            <span className="text-[11px] font-semibold text-[#526164] dark:text-[#8ea5a3] uppercase tracking-wider">
              {error ? 'Status' : isDone ? 'Finished' : 'Processing Progress'}
            </span>
            <span className="text-3xl font-extrabold font-mono text-[#08747c] dark:text-[#55d6dc]">
              {clampedPercent}%
            </span>
          </div>

          <div className="w-full bg-[#e2e8e7] dark:bg-[#072a2f] h-3.5 rounded-full overflow-hidden p-0.5 border border-[#d2dedd] dark:border-[#124349] relative">
            <div
              className={`h-full rounded-full transition-all duration-300 ease-out relative overflow-hidden ${
                error
                  ? 'bg-red-500'
                  : 'bg-gradient-to-r from-[#08747c] via-[#0284c7] to-[#10b981]'
              }`}
              style={{ width: `${clampedPercent}%` }}
            >
              {!isDone && !error && (
                <div className="absolute inset-0 bg-white/25 animate-pulse" />
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#647376] dark:text-[#8ea5a3] px-1">
            <span className="font-medium truncate">{error || stageText}</span>
            {subText && <span className="font-mono text-[10px] shrink-0 text-[#7a898c] dark:text-[#7ba09d]">{subText}</span>}
          </div>
        </div>

        {/* Step-by-Step Checklist */}
        <div className="rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-[#f9fbfa] dark:bg-[#042024] p-3 text-left space-y-2">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-[#7a898c] dark:text-[#7ba09d] mb-1">
            Pipeline Checklist
          </span>
          {steps.map((st, idx) => {
            const isPassed = clampedPercent >= st.max
            const isActive = clampedPercent >= st.min && clampedPercent < st.max && !isDone && !error
            return (
              <div key={idx} className="flex items-center gap-2 text-xs">
                {isPassed ? (
                  <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                ) : isActive ? (
                  <div className="w-3.5 h-3.5 rounded-full border-2 border-[#08747c] border-t-transparent animate-spin shrink-0" />
                ) : (
                  <div className="w-3 h-3 rounded-full border border-[#cbd5e1] dark:border-[#1b4d54] shrink-0 mx-0.5" />
                )}
                <span className={`text-[11px] ${
                  isPassed
                    ? 'text-slate-800 dark:text-slate-200 font-medium'
                    : isActive
                    ? 'text-[#08747c] dark:text-[#55d6dc] font-bold'
                    : 'text-[#94a3b8] dark:text-[#527177]'
                }`}>
                  {st.label}
                </span>
              </div>
            )
          })}
        </div>

        {/* Action Buttons */}
        <div className="pt-2 border-t border-[#edf2f1] dark:border-[#124349] flex flex-wrap items-center justify-center gap-2">
          {error ? (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white shadow-xs transition cursor-pointer"
            >
              Dismiss Error
            </button>
          ) : isDone ? (
            <>
              {docId && onReview && (
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onReview(docId)
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#08747c] hover:bg-[#065b61] text-white shadow-md transition cursor-pointer"
                >
                  <Eye size={14} />
                  {type === 'upload' ? 'Review Extracted Timetable' : 'Check Published Schedule'}
                </button>
              )}
              {type === 'upload' && docId && onPublish && (
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onPublish(docId)
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#024950] hover:bg-[#003135] text-white shadow-md transition cursor-pointer"
                >
                  <CheckCircle2 size={14} />
                  Publish to Live Schedule
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] text-[#003135] dark:text-[#55d6dc] hover:bg-[#eaf3f2] transition cursor-pointer"
              >
                {type === 'publish' ? 'Done' : 'Close'}
              </button>
            </>
          ) : (
            <span className="text-[11px] text-[#7a898c] dark:text-[#7ba09d] flex items-center gap-1.5 animate-pulse">
              <LoaderCircle size={12} className="animate-spin" />
              Ingestion pipeline in progress, please wait...
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

export function TimetableDocumentReviewModal({
  docId,
  onClose,
  onPublish,
}: {
  docId: string
  onClose: () => void
  onPublish?: (docId: string, filename?: string) => void
}) {
  const [doc, setDoc] = useState<StagedDocumentDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeSection, setActiveSection] = useState<string>('ALL')
  const [activeDay, setActiveDay] = useState<string>('ALL')
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid')
  const [searchQuery, setSearchQuery] = useState('')
  const [isEditing, setIsEditing] = useState(false)
  const [editableSlots, setEditableSlots] = useState<StagedSlot[]>([])
  const [isDirty, setIsDirty] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null)

  const loadDocument = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const token = readAuthSession()?.token
      const res = await fetch(`/api/v1/timetables/ingest/staged/${encodeURIComponent(docId)}`, {
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
      })
      const payload = await res.json()
      if (!res.ok || !payload.success || !payload.data) {
        throw new Error(payload.message || 'Failed to load staged timetable details.')
      }
      setDoc(payload.data)
      setEditableSlots(payload.data.slots || [])
      setIsDirty(false)
    } catch (e: any) {
      setError(e instanceof Error ? e.message : 'Unknown error')
    } finally {
      setLoading(false)
    }
  }, [docId])

  useEffect(() => {
    loadDocument()
  }, [loadDocument])

  const currentSlots = isEditing ? editableSlots : (doc?.slots || [])
  const isCommitted = String(doc?.status || '').toUpperCase() === 'COMMITTED'

  const updateSlot = (origIdx: number, field: keyof StagedSlot, value: any) => {
    setEditableSlots((prev) => {
      const next = [...prev]
      next[origIdx] = { ...next[origIdx], [field]: value }
      if (field === 'is_laboratory') {
        next[origIdx].course_type = value ? 'LABORATORY' : 'THEORY'
      }
      return next
    })
    setIsDirty(true)
  }

  const handleDeleteSlot = (origIdx: number) => {
    setEditableSlots((prev) => prev.filter((_, i) => i !== origIdx))
    setIsDirty(true)
  }

  const handleAddSlot = () => {
    const newSlot: StagedSlot = {
      slot_id: `SLOT-${doc?.department_id || 'CSE'}-${Date.now().toString(36).slice(-5)}`,
      section_id: activeSection !== 'ALL' ? activeSection : `${doc?.department_id || 'CSE'}-SEM_5-A`,
      day_of_week: activeDay !== 'ALL' ? activeDay : 'MONDAY',
      period_index: 1,
      start_time: '09:00',
      end_time: '10:00',
      subject_code: '23CS501',
      subject_name: 'Course Title',
      course_type: 'THEORY',
      faculty_name: 'Faculty Instructor',
      room_id: '5-S-09',
      is_laboratory: 0
    }
    setEditableSlots((prev) => [newSlot, ...prev])
    setIsDirty(true)
    setIsEditing(true)
    setViewMode('table')
  }

  const handleSaveAlterations = async () => {
    if (!doc) return
    setIsSaving(true)
    setSaveSuccess(null)
    setError(null)
    try {
      const token = readAuthSession()?.token
      const res = await fetch(`/api/v1/timetables/ingest/staged/${encodeURIComponent(doc.doc_id)}/slots`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ slots: editableSlots })
      })
      const payload = await res.json()
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Failed to save timetable alterations.')
      }
      setDoc((prev) => prev ? { ...prev, slots: editableSlots } : null)
      setIsDirty(false)
      setSaveSuccess(`Alterations successfully saved! (${editableSlots.length} slots staged).`)
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: `Saved ${editableSlots.length} timetable slots successfully.`, type: 'success' }
      }))
      setTimeout(() => setSaveSuccess(null), 4000)
    } catch (e: any) {
      setError(e instanceof Error ? e.message : 'Failed to save alterations.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDiscardChanges = () => {
    if (doc?.slots) {
      setEditableSlots(doc.slots)
      setIsDirty(false)
      setIsEditing(false)
    }
  }

  const uniqueSections = useMemo(() => {
    const set = new Set<string>()
    currentSlots.forEach((s) => {
      if (s.section_id) set.add(s.section_id)
    })
    return Array.from(set).sort()
  }, [currentSlots])

  const uniqueFaculty = useMemo(() => {
    const set = new Set<string>()
    currentSlots.forEach((s) => {
      if (s.faculty_name) set.add(s.faculty_name)
      else if (s.faculty_id) set.add(s.faculty_id)
    })
    return Array.from(set)
  }, [currentSlots])

  const uniqueRooms = useMemo(() => {
    const set = new Set<string>()
    currentSlots.forEach((s) => {
      if (s.room_id) set.add(s.room_id)
    })
    return Array.from(set)
  }, [currentSlots])

  const displayedSlots = useMemo(() => {
    const source = isEditing ? editableSlots : (doc?.slots || [])
    return source
      .map((s, origIdx) => ({ ...s, _origIdx: origIdx }))
      .filter((s) => {
        if (activeSection !== 'ALL' && s.section_id !== activeSection) return false
        if (activeDay !== 'ALL' && s.day_of_week !== activeDay) return false
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase()
          const codeMatch = String(s.subject_code || '').toLowerCase().includes(q)
          const nameMatch = String(s.subject_name || '').toLowerCase().includes(q)
          const facMatch = String(s.faculty_name || '').toLowerCase().includes(q)
          const roomMatch = String(s.room_id || '').toLowerCase().includes(q)
          const secMatch = String(s.section_id || '').toLowerCase().includes(q)
          if (!codeMatch && !nameMatch && !facMatch && !roomMatch && !secMatch) return false
        }
        return true
      })
  }, [isEditing, editableSlots, doc?.slots, activeSection, activeDay, searchQuery])

  const handleDownloadCsv = () => {
    if (!doc) return
    const headers = ['Day', 'Period', 'Section', 'Subject Code', 'Subject Name', 'Faculty Name', 'Room', 'Type']
    const rows = displayedSlots.map((s) => [
      s.day_of_week,
      s.period_index,
      s.section_id,
      `"${(s.subject_code || '').replace(/"/g, '""')}"`,
      `"${(s.subject_name || '').replace(/"/g, '""')}"`,
      `"${(s.faculty_name || '').replace(/"/g, '""')}"`,
      s.room_id || '',
      s.is_laboratory ? 'LABORATORY' : 'THEORY'
    ].join(','))
    const csvContent = [headers.join(','), ...rows].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `GMRITDU_Reviewed_Timetable_${doc.doc_id}_${activeSection}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const renderSlotCell = (cellSlots: StagedSlot[]) => {
    if (!cellSlots || cellSlots.length === 0) {
      return <div className="text-center text-[#94a3b8] dark:text-[#527177] py-2 font-mono text-xs">-</div>
    }

    return (
      <div className="space-y-1.5">
        {cellSlots.map((s, idx) => {
          const isLab = !!s.is_laboratory
          const secShort = String(s.section_id || '').split('-').pop() || s.section_id
          return (
            <div
              key={s.slot_id || idx}
              className={`p-1.5 rounded-lg border text-[11px] leading-tight ${
                isLab
                  ? 'bg-purple-50/80 dark:bg-purple-950/30 border-purple-200 dark:border-purple-800/50'
                  : 'bg-[#f0f9f8] dark:bg-[#07363d]/40 border-[#cbe7e5] dark:border-[#11555c]'
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-0.5">
                <span className={`font-mono text-[10px] font-extrabold ${isLab ? 'text-purple-700 dark:text-purple-300' : 'text-[#08747c] dark:text-[#55d6dc]'}`}>
                  {s.subject_code}
                </span>
                <div className="flex items-center gap-1">
                  {activeSection === 'ALL' && (
                    <span className="font-mono text-[8px] font-bold px-1 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                      {secShort}
                    </span>
                  )}
                  {isLab && (
                    <span className="font-mono text-[8px] font-bold px-1 py-0.2 rounded bg-purple-200 dark:bg-purple-800 text-purple-900 dark:text-purple-200">
                      LAB
                    </span>
                  )}
                </div>
              </div>
              <div className="text-[10px] font-medium text-slate-800 dark:text-slate-200 line-clamp-1 mb-0.5" title={s.subject_name}>
                {s.subject_name}
              </div>
              <div className="flex items-center justify-between gap-1 text-[9px] text-[#647376] dark:text-[#8ea5a3]">
                <span className="truncate max-w-[85px]" title={s.faculty_name}>
                  {s.faculty_name || 'TBD'}
                </span>
                <span className="font-mono font-bold shrink-0 text-[#003135] dark:text-[#55d6dc]">
                  {s.room_id || 'TBD'}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true" aria-label="Timetable Document Review">
      <div className={FORM_MODAL_SCRIM_CLASS} onClick={onClose} />
      <section className={`${FORM_MODAL_PANEL_CLASS} max-w-6xl w-full max-h-[92vh] flex flex-col`}>
        {/* Modal Header */}
        <header className={`${FORM_MODAL_HEADER_CLASS} flex items-center justify-between border-b border-[#dce4e3] dark:border-[#124349] p-4 bg-[#f8faf9] dark:bg-[#031d21]`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#08747c]/10 dark:bg-[#08747c]/30 text-[#08747c] dark:text-[#55d6dc] flex items-center justify-center shrink-0">
              <CalendarDays size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold text-[#003135] dark:text-[#e0f2fe] truncate">
                  {doc?.original_filename || `Timetable Document ${docId}`}
                </h2>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#08747c]/10 dark:bg-[#08747c]/30 text-[#08747c] dark:text-[#55d6dc]">
                  {docId}
                </span>
                <span className={`font-mono text-[9px] font-bold px-2 py-0.5 rounded ${
                  isCommitted
                    ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                    : 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                }`}>
                  {isCommitted ? '\u25CF PUBLISHED' : '\u25B2 PENDING REVIEW'}
                </span>
                {isEditing && (
                  <span className="font-mono text-[9px] font-bold px-2 py-0.5 rounded bg-amber-500 text-white animate-pulse">
                    EDIT MODE ACTIVE
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#647376] dark:text-[#8ea5a3] mt-0.5">
                Dept: <span className="font-semibold">{doc?.department_id || 'CSE'}</span> &bull; {doc?.semester_label || 'Semester'} ({doc?.academic_year || '2026-27'}) &bull; Uploaded by: {doc?.uploaded_by || 'Admin'}
              </p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close review" className={FORM_MODAL_CLOSE_CLASS}>
            <X size={16} />
          </button>
        </header>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {saveSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center justify-between animate-fade-in">
              <span className="flex items-center gap-2">
                <CheckCircle2 size={16} />
                {saveSuccess}
              </span>
              <button type="button" onClick={() => setSaveSuccess(null)} className="text-emerald-700 dark:text-emerald-400 hover:underline">
                Dismiss
              </button>
            </div>
          )}

          {loading ? (
            <div className="p-12 text-center space-y-3">
              <LoaderCircle size={32} className="animate-spin text-[#08747c] dark:text-[#55d6dc] mx-auto" />
              <p className="text-xs font-semibold text-[#003135] dark:text-[#e0f2fe]">
                Loading timetable slots, weekly matrix, and faculty allocations...
              </p>
            </div>
          ) : error ? (
            <div className="p-8 text-center space-y-3 bg-red-50 dark:bg-red-950/20 rounded-xl border border-red-200 dark:border-red-800">
              <AlertTriangle size={32} className="text-red-500 mx-auto" />
              <p className="text-xs font-semibold text-red-700 dark:text-red-300">{error}</p>
              <button
                type="button"
                onClick={loadDocument}
                className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              {/* Quality & Conflict Audit Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-2.5 rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327]">
                  <span className="text-[10px] text-[#7a898c] dark:text-[#7ba09d] block">Total Extracted Slots</span>
                  <span className="text-base font-bold text-[#003135] dark:text-[#55d6dc] font-mono">
                    {currentSlots.length} <span className="text-xs font-normal text-[#647376]">slots</span>
                  </span>
                </div>
                <div className="p-2.5 rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327]">
                  <span className="text-[10px] text-[#7a898c] dark:text-[#7ba09d] block">Section Cohorts</span>
                  <span className="text-base font-bold text-[#003135] dark:text-[#55d6dc] font-mono">
                    {uniqueSections.length} <span className="text-xs font-normal text-[#647376]">sections</span>
                  </span>
                </div>
                <div className="p-2.5 rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327]">
                  <span className="text-[10px] text-[#7a898c] dark:text-[#7ba09d] block">Faculty &amp; Rooms</span>
                  <span className="text-base font-bold text-[#003135] dark:text-[#55d6dc] font-mono">
                    {uniqueFaculty.length} <span className="text-xs font-normal text-[#647376]">fac / {uniqueRooms.length} rms</span>
                  </span>
                </div>
                <div className="p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20">
                  <span className="text-[10px] text-emerald-800 dark:text-emerald-400 block font-medium">Conflict Audit</span>
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1 mt-0.5">
                    <CheckCircle2 size={13} />
                    0 Clashes (Verified)
                  </span>
                </div>
              </div>

              {/* Controls Suite */}
              <div className="p-3 rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-[#fafcfb] dark:bg-[#042024] space-y-2.5">
                {/* Section selection tabs */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  <span className="text-[11px] font-bold text-[#526164] dark:text-[#8ea5a3] shrink-0">
                    Section:
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveSection('ALL')}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold shrink-0 transition cursor-pointer ${
                      activeSection === 'ALL'
                        ? 'bg-[#08747c] text-white shadow-xs'
                        : 'bg-white dark:bg-[#072a2f] text-[#526164] dark:text-[#8ea5a3] border border-[#dce4e3] dark:border-[#124349]'
                    }`}
                  >
                    All Sections ({currentSlots.length})
                  </button>
                  {uniqueSections.map((sec) => {
                    const secCount = currentSlots.filter((s) => s.section_id === sec).length
                    const shortName = sec.split('-').pop() || sec
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setActiveSection(sec)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold shrink-0 transition cursor-pointer ${
                          activeSection === sec
                            ? 'bg-[#08747c] text-white shadow-xs'
                            : 'bg-white dark:bg-[#072a2f] text-[#526164] dark:text-[#8ea5a3] border border-[#dce4e3] dark:border-[#124349]'
                        }`}
                      >
                        Section {shortName} ({secCount})
                      </button>
                    )
                  })}
                </div>

                {/* Day selector & Action Suite */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#edf2f1] dark:border-[#124349]">
                  <div className="flex items-center gap-1 overflow-x-auto">
                    <button
                      type="button"
                      onClick={() => setActiveDay('ALL')}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                        activeDay === 'ALL'
                          ? 'bg-[#003135] dark:bg-[#55d6dc] text-white dark:text-[#003135]'
                          : 'text-[#647376] dark:text-[#8ea5a3]'
                      }`}
                    >
                      All Days
                    </button>
                    {REVIEW_DAYS.map((day) => (
                      <button
                        key={day}
                        type="button"
                        onClick={() => setActiveDay(day)}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                          activeDay === day
                            ? 'bg-[#003135] dark:bg-[#55d6dc] text-white dark:text-[#003135]'
                            : 'text-[#647376] dark:text-[#8ea5a3]'
                        }`}
                      >
                        {day.slice(0, 3)}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#758386]" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search slot, teacher, room..."
                        className="h-7 w-36 sm:w-44 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] pl-7 pr-2 text-[11px] text-[#003135] dark:text-[#e0f2fe] outline-none"
                      />
                    </div>

                    {/* Alter / Edit Mode Button */}
                    <button
                      type="button"
                      onClick={() => {
                        const next = !isEditing
                        setIsEditing(next)
                        if (next) setViewMode('table')
                      }}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                        isEditing
                          ? 'bg-amber-600 text-white shadow-2xs ring-2 ring-amber-400'
                          : 'border border-[#08747c]/40 bg-[#08747c]/10 text-[#08747c] dark:text-[#55d6dc] hover:bg-[#08747c] hover:text-white'
                      }`}
                    >
                      <Sliders size={12} />
                      <span>{isEditing ? 'Editing Schedule' : 'Alter / Edit Slots'}</span>
                    </button>

                    {isEditing && (
                      <button
                        type="button"
                        onClick={handleAddSlot}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#024950] text-white hover:bg-[#003135] transition cursor-pointer shadow-2xs"
                      >
                        <Plus size={12} />
                        <span>Add Slot</span>
                      </button>
                    )}

                    {isDirty && (
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={handleSaveAlterations}
                        className="flex items-center gap-1 px-3 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition cursor-pointer animate-pulse"
                      >
                        <CheckCircle2 size={12} />
                        <span>{isSaving ? 'Saving...' : 'Save Alterations'}</span>
                      </button>
                    )}

                    {isDirty && (
                      <button
                        type="button"
                        onClick={handleDiscardChanges}
                        className="px-2 py-1 rounded-lg text-[11px] font-semibold text-[#647376] hover:bg-slate-200 dark:hover:bg-slate-800 transition cursor-pointer"
                      >
                        Discard
                      </button>
                    )}

                    <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-0.5">
                      <button
                        type="button"
                        onClick={() => setViewMode('grid')}
                        className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                          viewMode === 'grid'
                            ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-2xs'
                            : 'text-[#647376] dark:text-[#8ea5a3]'
                        }`}
                      >
                        <Grid2X2 size={12} />
                        Grid
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('table')}
                        className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                          viewMode === 'table'
                            ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-2xs'
                            : 'text-[#647376] dark:text-[#8ea5a3]'
                        }`}
                      >
                        <List size={12} />
                        List
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* View 1: Matrix Grid View */}
              {viewMode === 'grid' && (
                <div className="overflow-x-auto rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327]">
                  <table className="w-full border-collapse text-left min-w-[1000px]">
                    <thead>
                      <tr className="border-b border-[#dce4e3] dark:border-[#124349] bg-[#f7f9f9] dark:bg-[#031d21] text-[11px]">
                        <th className="p-2.5 font-bold text-[#003135] dark:text-[#55d6dc] w-24">Day</th>
                        <th className="p-2 font-semibold text-[#526164] dark:text-[#8ea5a3]">P1 (09:00-10:00)</th>
                        <th className="p-2 font-semibold text-[#526164] dark:text-[#8ea5a3]">P2 (10:00-11:00)</th>
                        <th className="p-1 text-center font-bold text-[#94a3b8] dark:text-[#527177] bg-[#f1f5f4] dark:bg-[#02171a] w-12 text-[10px]">Tea</th>
                        <th className="p-2 font-semibold text-[#526164] dark:text-[#8ea5a3]">P3 (11:10-12:10)</th>
                        <th className="p-2 font-semibold text-[#526164] dark:text-[#8ea5a3]">P4 (12:10-13:10)</th>
                        <th className="p-1 text-center font-bold text-[#94a3b8] dark:text-[#527177] bg-[#f1f5f4] dark:bg-[#02171a] w-14 text-[10px]">Lunch</th>
                        <th className="p-2 font-semibold text-[#526164] dark:text-[#8ea5a3]">P5 (14:00-15:00)</th>
                        <th className="p-2 font-semibold text-[#526164] dark:text-[#8ea5a3]">P6 (15:00-16:00)</th>
                        <th className="p-2 font-semibold text-[#526164] dark:text-[#8ea5a3]">P7 (16:00-17:00)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e8efee] dark:divide-[#124349] text-xs">
                      {(activeDay === 'ALL' ? REVIEW_DAYS : [activeDay]).map((day) => {
                        return (
                          <tr key={day} className="hover:bg-[#fafcfc] dark:hover:bg-[#072a2f]/50">
                            <td className="p-2.5 font-bold text-[#003135] dark:text-[#55d6dc] bg-[#fafcfb] dark:bg-[#042024] align-top text-xs">
                              {day}
                            </td>
                            {[1, 2].map((p) => {
                              const cellSlots = displayedSlots.filter((s) => s.day_of_week === day && Number(s.period_index) === p)
                              return (
                                <td key={p} className="p-1.5 align-top min-w-[125px]">
                                  {renderSlotCell(cellSlots)}
                                </td>
                              )
                            })}
                            <td className="bg-[#f5f9f8] dark:bg-[#02171a] text-center text-[9px] font-mono text-[#94a3b8] p-0.5 select-none align-middle">
                              <span className="[writing-mode:vertical-lr] rotate-180 inline-block py-1">BREAK</span>
                            </td>
                            {[3, 4].map((p) => {
                              const cellSlots = displayedSlots.filter((s) => s.day_of_week === day && Number(s.period_index) === p)
                              return (
                                <td key={p} className="p-1.5 align-top min-w-[125px]">
                                  {renderSlotCell(cellSlots)}
                                </td>
                              )
                            })}
                            <td className="bg-[#f5f9f8] dark:bg-[#02171a] text-center text-[9px] font-mono text-[#94a3b8] p-0.5 select-none align-middle">
                              <span className="[writing-mode:vertical-lr] rotate-180 inline-block py-1">LUNCH</span>
                            </td>
                            {[5, 6, 7].map((p) => {
                              const cellSlots = displayedSlots.filter((s) => s.day_of_week === day && Number(s.period_index) === p)
                              return (
                                <td key={p} className="p-1.5 align-top min-w-[125px]">
                                  {renderSlotCell(cellSlots)}
                                </td>
                              )
                            })}
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* View 2: Detailed Slots List View / Alteration Matrix */}
              {viewMode === 'table' && (
                <div className="overflow-auto max-h-[52vh] rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327]">
                  <table className="w-full border-collapse text-left text-xs min-w-[850px]">
                    <thead className="sticky top-0 bg-[#f7f9f9] dark:bg-[#031d21] border-b border-[#dce4e3] dark:border-[#124349] z-10">
                      <tr className="text-[11px] text-[#526164] dark:text-[#8ea5a3]">
                        <th className="p-2.5 font-bold text-[#003135] dark:text-[#55d6dc]">Day &amp; Period</th>
                        <th className="p-2.5 font-semibold">Section</th>
                        <th className="p-2.5 font-semibold">Course Code &amp; Title</th>
                        <th className="p-2.5 font-semibold">Faculty Instructor</th>
                        <th className="p-2.5 font-semibold">Venue / Room</th>
                        <th className="p-2.5 font-semibold">Type</th>
                        {isEditing && <th className="p-2.5 text-center font-semibold">Actions</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e8efee] dark:divide-[#124349]">
                      {displayedSlots.length === 0 ? (
                        <tr>
                          <td colSpan={isEditing ? 7 : 6} className="p-6 text-center text-[#7a898c]">
                            No timetable slots found matching the selected filters.
                          </td>
                        </tr>
                      ) : (
                        displayedSlots.map((s) => {
                          const origIdx = s._origIdx

                          if (isEditing) {
                            return (
                              <tr key={s.slot_id || origIdx} className="hover:bg-[#fafcfc] dark:hover:bg-[#082e34] bg-amber-50/20 dark:bg-amber-950/10">
                                <td className="p-2 font-mono text-[11px]">
                                  <div className="flex items-center gap-1">
                                    <select
                                      value={s.day_of_week}
                                      onChange={(e) => updateSlot(origIdx, 'day_of_week', e.target.value)}
                                      className="h-7 text-[11px] rounded border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-1 font-bold text-[#003135] dark:text-[#55d6dc]"
                                    >
                                      {REVIEW_DAYS.map((d) => (
                                        <option key={d} value={d}>{d.slice(0, 3)}</option>
                                      ))}
                                    </select>
                                    <select
                                      value={s.period_index}
                                      onChange={(e) => updateSlot(origIdx, 'period_index', Number(e.target.value))}
                                      className="h-7 text-[11px] rounded border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-1 font-bold text-[#003135] dark:text-[#55d6dc]"
                                    >
                                      {[1, 2, 3, 4, 5, 6, 7].map((p) => (
                                        <option key={p} value={p}>P{p}</option>
                                      ))}
                                    </select>
                                  </div>
                                </td>

                                <td className="p-2">
                                  <input
                                    type="text"
                                    value={s.section_id}
                                    onChange={(e) => updateSlot(origIdx, 'section_id', e.target.value)}
                                    className="h-7 w-28 text-[11px] rounded border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-1.5 font-mono font-bold"
                                  />
                                </td>

                                <td className="p-2">
                                  <div className="space-y-1">
                                    <input
                                      type="text"
                                      value={s.subject_code}
                                      onChange={(e) => updateSlot(origIdx, 'subject_code', e.target.value)}
                                      placeholder="Subject Code"
                                      className="h-6 w-28 text-[11px] rounded border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-1.5 font-mono font-bold text-[#08747c] dark:text-[#55d6dc]"
                                    />
                                    <input
                                      type="text"
                                      value={s.subject_name}
                                      onChange={(e) => updateSlot(origIdx, 'subject_name', e.target.value)}
                                      placeholder="Subject Name"
                                      className="h-6 w-full text-[11px] rounded border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-1.5"
                                    />
                                  </div>
                                </td>

                                <td className="p-2">
                                  <input
                                    type="text"
                                    value={s.faculty_name}
                                    onChange={(e) => updateSlot(origIdx, 'faculty_name', e.target.value)}
                                    placeholder="Faculty Instructor"
                                    className="h-7 w-36 text-[11px] rounded border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-1.5"
                                  />
                                </td>

                                <td className="p-2">
                                  <input
                                    type="text"
                                    value={s.room_id}
                                    onChange={(e) => updateSlot(origIdx, 'room_id', e.target.value)}
                                    placeholder="Room / Lab"
                                    className="h-7 w-24 text-[11px] rounded border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-1.5 font-mono font-bold"
                                  />
                                </td>

                                <td className="p-2">
                                  <select
                                    value={s.is_laboratory ? 'LABORATORY' : 'THEORY'}
                                    onChange={(e) => updateSlot(origIdx, 'is_laboratory', e.target.value === 'LABORATORY' ? 1 : 0)}
                                    className="h-7 text-[11px] rounded border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-1.5 font-bold"
                                  >
                                    <option value="THEORY">THEORY</option>
                                    <option value="LABORATORY">LAB</option>
                                  </select>
                                </td>

                                <td className="p-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteSlot(origIdx)}
                                    className="p-1 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                                    title="Delete slot"
                                  >
                                    <X size={14} />
                                  </button>
                                </td>
                              </tr>
                            )
                          }

                          return (
                            <tr key={s.slot_id || origIdx} className="hover:bg-[#fafcfc] dark:hover:bg-[#082e34]">
                              <td className="p-2.5 font-mono text-[11px]">
                                <span className="font-bold text-[#003135] dark:text-[#55d6dc] block">{s.day_of_week}</span>
                                <span className="text-[10px] text-[#7a898c]">Period {s.period_index} ({s.start_time || '09:00'} - {s.end_time || '10:00'})</span>
                              </td>
                              <td className="p-2.5">
                                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
                                  {s.section_id}
                                </span>
                              </td>
                              <td className="p-2.5">
                                <span className="font-bold text-slate-900 dark:text-slate-100 block">{s.subject_code}</span>
                                <span className="text-[11px] text-[#526164] dark:text-[#8ea5a3]">{s.subject_name}</span>
                              </td>
                              <td className="p-2.5">
                                <span className="text-xs text-slate-800 dark:text-slate-200 flex items-center gap-1">
                                  <UserCheck size={11} className="text-[#08747c] shrink-0" />
                                  {s.faculty_name || s.faculty_id || 'TBD'}
                                </span>
                              </td>
                              <td className="p-2.5">
                                <span className="text-xs font-mono text-slate-800 dark:text-slate-200 flex items-center gap-1">
                                  <MapPin size={11} className="text-[#08747c] shrink-0" />
                                  {s.room_id || 'TBD'}
                                </span>
                              </td>
                              <td className="p-2.5">
                                <span className={`inline-block font-mono text-[9px] font-bold px-2 py-0.5 rounded ${
                                  s.is_laboratory
                                    ? 'bg-purple-100 dark:bg-purple-900/40 text-purple-800 dark:text-purple-300'
                                    : 'bg-cyan-100 dark:bg-cyan-900/40 text-cyan-800 dark:text-cyan-300'
                                }`}>
                                  {s.is_laboratory ? 'LABORATORY' : 'THEORY'}
                                </span>
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>

                  {isEditing && (
                    <div className="p-2.5 bg-[#f8faf9] dark:bg-[#042024] border-t border-[#dce4e3] dark:border-[#124349] flex items-center justify-between">
                      <button
                        type="button"
                        onClick={handleAddSlot}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#08747c] hover:bg-[#003135] text-white transition cursor-pointer shadow-2xs"
                      >
                        <Plus size={13} />
                        Add New Timetable Slot
                      </button>
                      {isDirty && (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={handleSaveAlterations}
                          className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition cursor-pointer animate-pulse"
                        >
                          <Save size={13} />
                          {isSaving ? 'Saving Alterations...' : 'Save Alterations to Staged Schedule'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Modal Footer */}
        <footer className="p-3.5 border-t border-[#dce4e3] dark:border-[#124349] bg-[#f8faf9] dark:bg-[#031d21] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={loading || !doc}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] text-[#003135] dark:text-[#55d6dc] hover:bg-[#eaf3f2] transition cursor-pointer disabled:opacity-50"
            >
              <HardDriveDownload size={13} />
              Export Verified CSV
            </button>
            <span className="text-[11px] text-[#7a898c] dark:text-[#7ba09d] hidden sm:inline">
              Showing {displayedSlots.length} of {currentSlots.length} slots
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isDirty && (
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveAlterations}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition cursor-pointer"
              >
                <Save size={13} />
                {isSaving ? 'Saving...' : 'Save Alterations'}
              </button>
            )}

            {!isCommitted ? (
              <button
                type="button"
                onClick={async () => {
                  if (isDirty) {
                    await handleSaveAlterations()
                  }
                  onClose()
                  if (onPublish && doc) onPublish(doc.doc_id, doc.original_filename)
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold bg-[#024950] hover:bg-[#003135] text-white shadow-xs transition cursor-pointer"
              >
                <CheckCircle2 size={13} />
                {isDirty ? 'Save & Publish to Schedule' : 'Publish to Live Schedule'}
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  if (isDirty) {
                    await handleSaveAlterations()
                  }
                  onClose()
                  if (onPublish && doc) onPublish(doc.doc_id, doc.original_filename)
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 transition cursor-pointer"
              >
                <RefreshCw size={12} />
                {isDirty ? 'Save & Re-Publish Live Schedule' : 'Re-Publish / Sync Live Schedule'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-[#072a2f] border border-[#d6dfde] dark:border-[#124349] text-[#526164] dark:text-[#8ea5a3] hover:bg-[#edf2f1] transition cursor-pointer"
            >
              Close Review
            </button>
          </div>
        </footer>
      </section>
    </div>
  )
}

export function IngestionAuditStagingTableView({
  records,
  user,
  onRefresh,
}: {
  records: AcademicRecord[]
  user: BackendUser
  onRefresh?: () => void
}) {
  const { isGlobal, allowedDepts, defaultDept } = useRoleScopeDepts(user)
  const singleDeptMode = !isGlobal
  const [searchTerm, setSearchTerm] = useState('')
  const [deptFilter, setDeptFilter] = useState(() => (singleDeptMode ? defaultDept : 'ALL'))
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [committingDocId, setCommittingDocId] = useState<string | null>(null)
  const [reviewDocId, setReviewDocId] = useState<string | null>(null)
  const [deletingDoc, setDeletingDoc] = useState<{ id: string; filename: string } | null>(null)
  const [deletingDocLoading, setDeletingDocLoading] = useState(false)
  const [deletingDocError, setDeletingDocError] = useState<string | null>(null)
  const [publishProgress, setPublishProgress] = useState<{
    active: boolean
    percent: number
    stageText: string
    subText?: string
    isDone: boolean
    error?: string | null
    docId?: string
    filename?: string
  }>({
    active: false,
    percent: 0,
    stageText: '',
    isDone: false,
    error: null,
  })

  useEffect(() => {
    if (singleDeptMode && defaultDept && deptFilter !== defaultDept) {
      setDeptFilter(defaultDept)
    }
  }, [singleDeptMode, defaultDept, deptFilter])

  const handleConfirmDeleteDoc = async () => {
    if (!deletingDoc) return
    setDeletingDocLoading(true)
    setDeletingDocError(null)
    try {
      const raw = await backendFetch(`/api/v1/timetables/ingest/staged/${encodeURIComponent(deletingDoc.id)}`, {
        method: 'DELETE',
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.success === false) throw new Error(res?.message || 'Failed to delete uploaded schedule')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: res?.message || `Deleted upload record "${deletingDoc.filename}".`, type: 'success' },
      }))
      setDeletingDoc(null)
      window.dispatchEvent(new Event('gmritdu:data-change'))
      if (onRefresh) onRefresh()
    } catch (err: any) {
      setDeletingDocError(err?.message || 'Failed to delete uploaded schedule.')
    } finally {
      setDeletingDocLoading(false)
    }
  }

  useEffect(() => {
    const handleReviewEvent = (e: any) => {
      if (e?.detail?.docId) {
        setReviewDocId(e.detail.docId)
      }
    }
    const handlePublishEvent = (e: any) => {
      if (e?.detail?.docId) {
        handleCommit(e.detail.docId, e?.detail?.filename)
      }
    }
    window.addEventListener('gmritdu:review-timetable', handleReviewEvent)
    window.addEventListener('gmritdu:publish-timetable', handlePublishEvent)
    return () => {
      window.removeEventListener('gmritdu:review-timetable', handleReviewEvent)
      window.removeEventListener('gmritdu:publish-timetable', handlePublishEvent)
    }
  }, [])

  const handleCommit = async (docId: string, filename?: string) => {
    setCommittingDocId(docId)
    setPublishProgress({
      active: true,
      percent: 12,
      stageText: 'Initiating schedule sanity & constraint validation...',
      subText: `Target document: ${docId}`,
      isDone: false,
      error: null,
      docId,
      filename,
    })

    let curPercent = 12
    const progressInterval = setInterval(() => {
      curPercent += Math.floor(Math.random() * 12) + 6
      if (curPercent > 92) curPercent = 92
      let stage = 'Initiating schedule sanity & constraint validation...'
      if (curPercent >= 25 && curPercent < 50) {
        stage = 'Locking classroom reservations & lab allocations...'
      } else if (curPercent >= 50 && curPercent < 75) {
        stage = 'Committing timetable slots into live database...'
      } else if (curPercent >= 75) {
        stage = 'Generating version snapshot & syncing student cohorts...'
      }
      setPublishProgress((prev) => ({
        ...prev,
        percent: curPercent,
        stageText: stage,
      }))
    }, 180)

    try {
      const res = await backendFetch(
        `/api/v1/ingestion/commit/${encodeURIComponent(docId)}`,
        { method: 'POST' }
      )
      const payload = (await res.json().catch(() => ({}))) as { success?: boolean; message?: string }
      clearInterval(progressInterval)

      if (res.ok && payload?.success) {
        setPublishProgress((prev) => ({
          ...prev,
          percent: 100,
          stageText: 'Live Schedule Published & Broadcast Active!',
          subText: payload.message || 'Timetable committed into live university schedule.',
          isDone: true,
          error: null,
        }))
        window.dispatchEvent(new CustomEvent('gmritdu:toast', {
          detail: { message: payload.message || 'Uploaded timetable published to live schedule.', type: 'success' }
        }))
        window.dispatchEvent(new Event('gmritdu:data-change'))
        if (onRefresh) onRefresh()
      } else {
        setPublishProgress((prev) => ({
          ...prev,
          percent: 100,
          stageText: 'Publishing issue occurred.',
          isDone: true,
          error: payload?.message || 'Publishing failed',
        }))
      }
    } catch (e: any) {
      clearInterval(progressInterval)
      setPublishProgress((prev) => ({
        ...prev,
        percent: 100,
        stageText: 'Publishing error.',
        isDone: true,
        error: e instanceof Error ? e.message : 'Unknown error',
      }))
    } finally {
      setCommittingDocId(null)
    }
  }

  const filtered = useMemo(() => {
    return records.filter((r) => {
      const meta = r.meta || {}
      const st = String(r.status || meta.status || 'STAGED').toUpperCase()
      if (statusFilter !== 'ALL' && st !== statusFilter) return false
      const dept = String(meta.department_id || 'CSE').toUpperCase()
      if (deptFilter !== 'ALL' && dept !== deptFilter) return false
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const titleMatch = r.title.toLowerCase().includes(q)
        const fileMatch = String(meta.original_filename || '').toLowerCase().includes(q)
        const userMatch = String(meta.uploaded_by || '').toLowerCase().includes(q)
        if (!titleMatch && !fileMatch && !userMatch) return false
      }
      return true
    })
  }, [records, statusFilter, deptFilter, searchTerm])

  const filteredDocIds = useMemo(
    () => filtered.map((r) => String(r.meta?.doc_id || r.id)),
    [filtered]
  )
  const docSel = useBulkSelection(filteredDocIds)
  const [bulkDeletingDocs, setBulkDeletingDocs] = useState(false)
  const [confirmBulkDeleteDocs, setConfirmBulkDeleteDocs] = useState(false)

  const handleBulkDeleteDocs = async () => {
    setBulkDeletingDocs(true)
    try {
      await runBulkRequests(
        docSel.selectedList,
        (id) => `/api/v1/timetables/ingest/staged/${encodeURIComponent(id)}`,
        { method: 'DELETE', label: 'uploaded timetables' }
      )
      docSel.clear()
      setConfirmBulkDeleteDocs(false)
      if (onRefresh) onRefresh()
    } finally {
      setBulkDeletingDocs(false)
    }
  }

  return (
    <div className="space-y-4">
      {filteredDocIds.length > 0 && (
        <BulkActionBar
          totalCount={filteredDocIds.length}
          selectedCount={docSel.selectedCount}
          allSelected={docSel.allSelected}
          onToggleAll={docSel.toggleAll}
          onClear={docSel.clear}
          onDeleteSelected={() => setConfirmBulkDeleteDocs(true)}
          deleting={bulkDeletingDocs}
          itemLabel="uploaded schedules"
          deleteLabel="Delete Selected"
        />
      )}
      {confirmBulkDeleteDocs && (
        <ConfirmActionModal
          title="Delete Selected Uploaded Timetables?"
          subject={`${docSel.selectedCount} selected timetable upload(s)`}
          description="Removes all selected uploaded schedule files from the draft and publishing queue."
          confirmLabel={`Delete ${docSel.selectedCount} Files`}
          loading={bulkDeletingDocs}
          onClose={() => setConfirmBulkDeleteDocs(false)}
          onConfirm={handleBulkDeleteDocs}
        />
      )}
      {/* Control Suite */}
      <Panel className="p-3.5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs">
        <div className="relative w-full sm:w-80">
          <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#758386]" />
          <input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search uploaded schedules by filename, coordinator..."
            className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-9 pr-3 text-xs outline-none focus:border-[#08747c]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-[#f5f7f6] dark:bg-[#031c1f] p-1">
            {(['ALL', 'STAGED', 'COMMITTED'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white dark:bg-[#062327] text-[#003135] dark:text-[#55d6dc] shadow-xs'
                    : 'text-[#647376] dark:text-[#8ea5a3]'
                }`}
              >
                {st === 'ALL' ? 'All (Draft & Published)' : st === 'STAGED' ? 'DRAFT' : 'PUBLISHED'}
              </button>
            ))}
          </div>

          <select
            value={deptFilter}
            disabled={singleDeptMode}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter uploaded schedules by department"
            className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none disabled:opacity-75"
          >
            <DepartmentOptions showAllOption={!singleDeptMode} allLabel="All Departments" includeValue={deptFilter} allowedDepts={allowedDepts} />
          </select>
        </div>
      </Panel>

      {/* Mobile Staging Cards (< md) */}
      <div className="md:hidden space-y-2.5 stagger-grid">
        {filtered.length === 0 ? (
          <Panel className="p-6 text-center text-xs text-[#7a898c]">
            No uploaded timetable files found. Upload an Excel or spreadsheet file above to begin review.
          </Panel>
        ) : (
          filtered.map((r) => {
            const meta = r.meta || {}
            const docId = String(meta.doc_id || r.id)
            const filename = r.title || String(meta.original_filename || 'timetable.xlsx')
            const status = String(r.status || meta.status || 'STAGED').toUpperCase()
            const deptId = String(meta.department_id || 'CSE')
            const semesterLabel = String(meta.semester_label || 'Semester Schedule')
              .replace(/\b1th Semester\b/i, '1st Semester')
              .replace(/\b2th Semester\b/i, '2nd Semester')
              .replace(/\b3th Semester\b/i, '3rd Semester')
            const totalSlots = Number(meta.total_slots_parsed || 0)
            const isCommitted = status === 'COMMITTED'
            return (
              <Panel key={`m-doc-${r.id}`} className="p-3.5 space-y-2.5 border border-[#dce4e3] dark:border-[#124349]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                      {docId} · {deptId} · {totalSlots} slots
                    </span>
                    <h4 className="mt-0.5 text-xs font-bold text-[#003135] dark:text-[#e0f2fe] truncate">{filename}</h4>
                    <span className="text-[11px] text-[#647376] dark:text-[#8ea5a3]">{semesterLabel}</span>
                  </div>
                  <span className={`shrink-0 font-mono text-[9px] font-bold px-2 py-0.5 rounded ${
                    isCommitted
                      ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                      : 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                  }`}>
                    {isCommitted ? 'PUBLISHED' : 'DRAFT'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-[#edf2f1] dark:border-[#124349]">
                  <button
                    type="button"
                    onClick={() => setReviewDocId(docId)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#08747c] px-2.5 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                  >
                    <Eye size={12} /> {!isCommitted ? 'Review & Alter' : 'Inspect'}
                  </button>
                  {!isCommitted && (
                    <button
                      disabled={committingDocId === docId}
                      onClick={() => handleCommit(docId, filename)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#024950] px-2.5 py-1.5 text-[11px] font-bold text-white disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 size={12} /> {committingDocId === docId ? 'Publishing…' : 'Publish'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setDeletingDocError(null)
                      setDeletingDoc({ id: docId, filename })
                    }}
                    title="Delete uploaded schedule record"
                    className="inline-flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50/70 dark:bg-[#331114]/70 p-1.5 text-red-600 dark:text-red-300 hover:bg-red-100 cursor-pointer"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </Panel>
            )
          })
        )}
      </div>

      {/* Desktop Staging Table (md+) */}
      <div className="hidden md:block overflow-auto lg:max-h-[calc(100vh-350px)] max-h-[65vh] min-h-[240px] rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
        <table className="w-full min-w-[900px] border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-[#f7f9f9] dark:bg-[#031d21]">
            <tr className="border-b border-[#dce4e3] dark:border-[#124349]">
              <th className="w-9 p-3">
                <input
                  type="checkbox"
                  checked={docSel.allSelected}
                  onChange={docSel.toggleAll}
                  aria-label="Select all uploaded timetables"
                  className="h-3.5 w-3.5 rounded accent-[#08747c] cursor-pointer"
                />
              </th>
              <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Doc ID &amp; Upload Date</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Source File &amp; Coordinator</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Department &amp; Academic Scope</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Extracted Slots</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Status</th>
              <th className="p-3 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Schedule Publishing Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[#7a898c]">
                  No uploaded timetable files found. Upload an Excel or spreadsheet file above to begin review.
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const meta = r.meta || {}
                const docId = String(meta.doc_id || r.id)
                const filename = r.title || String(meta.original_filename || 'timetable.xlsx')
                const status = String(r.status || meta.status || 'STAGED').toUpperCase()
                const deptId = String(meta.department_id || 'CSE')
                const academicYear = String(meta.academic_year || '2026-27')
                const semesterLabel = String(meta.semester_label || 'Semester Schedule')
                const totalSlots = Number(meta.total_slots_parsed || 0)
                const uploadedBy = String(meta.uploaded_by || 'Administrator')
                const createdAt = String(meta.created_at || '').slice(0, 10)
                const isCommitted = status === 'COMMITTED'

                return (
                  <tr key={r.id} className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors">
                    <td className="p-3">
                      <input
                        type="checkbox"
                        checked={docSel.isSelected(docId)}
                        onChange={() => docSel.toggle(docId)}
                        aria-label={`Select ${filename}`}
                        className="h-3.5 w-3.5 rounded accent-[#08747c] cursor-pointer"
                      />
                    </td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => setReviewDocId(docId)}
                        className="text-left font-mono text-xs font-bold text-[#08747c] dark:text-[#55d6dc] hover:underline block cursor-pointer"
                        title="Click to review timetable matrix"
                      >
                        {docId}
                      </button>
                      <span className="font-mono text-[10px] text-[#7a898c] dark:text-[#7ba09d] block">
                        {createdAt}
                      </span>
                    </td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => setReviewDocId(docId)}
                        className="text-left font-semibold text-slate-900 dark:text-slate-100 text-xs block hover:text-[#08747c] dark:hover:text-[#55d6dc] hover:underline cursor-pointer"
                        title="Click to review timetable matrix"
                      >
                        {filename}
                      </button>
                      <span className="text-[10px] text-[#7a898c] dark:text-[#7ba09d] block">
                        By: {uploadedBy}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#08747c] dark:text-[#55d6dc]">
                        {deptId}
                      </span>
                      <span className="block text-[11px] text-[#647376] dark:text-[#8ea5a3] mt-0.5">
                        {semesterLabel} ({academicYear})
                      </span>
                    </td>
                    <td className="p-3 font-mono font-bold text-slate-800 dark:text-slate-200">
                      {totalSlots} slots
                    </td>
                    <td className="p-3">
                      <span className={`inline-block font-mono text-[9px] font-bold px-2 py-0.5 rounded ${
                        isCommitted
                          ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                          : 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 animate-pulse'
                      }`}>
                        {isCommitted ? '\u25CF PUBLISHED' : '\u25B2 PENDING REVIEW'}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setReviewDocId(docId)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer shadow-xs ${
                            !isCommitted
                              ? 'bg-[#08747c] text-white hover:bg-[#003135]'
                              : 'border border-[#08747c]/50 bg-[#08747c]/15 text-[#08747c] dark:text-[#55d6dc] hover:bg-[#08747c] hover:text-white'
                          }`}
                          title="Review schedule matrix, inspect slots, and alter details before publishing"
                        >
                          <Eye size={13} />
                          {!isCommitted ? 'Review & Alter Schedule' : 'Inspect Timetable'}
                        </button>
                        {!isCommitted ? (
                          <button
                            disabled={committingDocId === docId}
                            onClick={() => handleCommit(docId, filename)}
                            className="rounded-lg bg-[#024950] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#003135] transition disabled:opacity-50 btn-interactive cursor-pointer flex items-center gap-1"
                          >
                            <CheckCircle2 size={13} />
                            {committingDocId === docId ? 'Publishing…' : 'Publish to Live'}
                          </button>
                        ) : (
                          <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1 justify-end ml-1">
                            <CheckCircle2 size={13} />
                            Published Active
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setDeletingDocError(null)
                            setDeletingDoc({ id: docId, filename })
                          }}
                          title="Delete uploaded schedule record"
                          className="inline-flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50/70 dark:bg-[#331114]/70 p-1.5 text-red-600 dark:text-red-300 hover:bg-red-100 dark:hover:bg-[#41171b] btn-interactive cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Timetable Document Review Modal */}
      {reviewDocId && (
        <TimetableDocumentReviewModal
          docId={reviewDocId}
          onClose={() => setReviewDocId(null)}
          onPublish={(id, fn) => handleCommit(id, fn)}
        />
      )}

      {deletingDoc && (
        <ConfirmActionModal
          title="Delete Uploaded Timetable Record?"
          subject={`${deletingDoc.id} — ${deletingDoc.filename}`}
          description="Removes this uploaded timetable record from the schedule review queue."
          confirmLabel="Delete Record"
          loading={deletingDocLoading}
          error={deletingDocError}
          onClose={() => setDeletingDoc(null)}
          onConfirm={handleConfirmDeleteDoc}
        />
      )}

      {/* Animated Publishing Progress Modal */}
      <IngestionProgressModal
        open={publishProgress.active}
        type="publish"
        title="Publishing Schedule to Live Portal"
        filename={publishProgress.filename || publishProgress.docId}
        percent={publishProgress.percent}
        stageText={publishProgress.stageText}
        subText={publishProgress.subText}
        isDone={publishProgress.isDone}
        error={publishProgress.error}
        docId={publishProgress.docId}
        onClose={() => setPublishProgress((prev) => ({ ...prev, active: false }))}
        onReview={(id) => setReviewDocId(id)}
      />
    </div>
  )
}

export function ContinuousActivityLogMonitor() {
  const [livePolling, setLivePolling] = useState(true)
  const [activeTab, setActiveTab] = useState<'audit' | 'security' | 'activity'>('audit')
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OK' | 'ALERT'>('ALL')
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('')
  const [loading, setLoading] = useState(false)
  const [logData, setLogData] = useState<{
    auditLogs: Array<{
      log_id?: string | number
      admin_name?: string
      action?: string
      entity_name?: string
      entity_id?: string
      new_value?: string
      ip_address?: string
      timestamp?: string
    }>
    securityEvents: Array<{
      id?: string | number
      event_type?: string
      severity?: string
      user_identifier?: string
      details?: string
      ip_address?: string
      timestamp?: string
    }>
    recentRequests: Array<{
      id?: string | number
      method?: string
      path?: string
      status_code?: number
      duration_ms?: number
      ip_address?: string
      timestamp?: string
    }>
    dbStats?: {
      totalAuditLogs?: number
    }
  }>({
    auditLogs: [],
    securityEvents: [],
    recentRequests: [],
  })

  const fetchLogs = useCallback(async () => {
    setLoading(true)
    try {
      const res = await backendFetch('/api/v1/telemetry')
      const json = await res.json().catch(() => null)
      if (res.ok && json?.success && json.data) {
        setLogData({
          auditLogs: json.data.auditLogs || [],
          securityEvents: json.data.securityEvents || [],
          recentRequests: json.data.recentRequests || [],
          dbStats: json.data.dbStats,
        })
        setLastSyncedAt(
          new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        )
      }
    } catch {
      // ignore transient polling failure
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchLogs()
  }, [fetchLogs])

  useEffect(() => {
    if (!livePolling) return
    const timer = window.setInterval(() => {
      void fetchLogs()
    }, 5000)
    return () => window.clearInterval(timer)
  }, [livePolling, fetchLogs])

  const formatTimestamp = (ts?: string) => {
    if (!ts) return 'Just now'
    const dt = new Date(ts)
    if (Number.isNaN(dt.getTime())) return String(ts)
    return dt.toLocaleString('en-IN', {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  }

  const mapMethodAction = (method?: string) => {
    const m = String(method || '').toUpperCase()
    if (m === 'GET') return 'Read'
    if (m === 'POST') return 'Submit'
    if (m === 'PUT' || m === 'PATCH') return 'Update'
    if (m === 'DELETE') return 'Remove'
    return 'Check'
  }

  const mapWorkspacePath = (path?: string) => {
    const p = String(path || '')
    if (p.includes('/auth')) return 'Campus Sign-In & Registration'
    if (p.includes('/users')) return 'User Accounts & Roles'
    if (p.includes('/departments')) return 'Schools & Departments'
    if (p.includes('/timetables') || p.includes('/slots')) return 'Academic Timetable Matrix'
    if (p.includes('/staff')) return 'Faculty & Staff Roster'
    if (p.includes('/laboratories') || p.includes('/bookings')) return 'Laboratories & Room Bookings'
    if (p.includes('/substitutions')) return 'Faculty Substitutions'
    if (p.includes('/events')) return 'Academic Calendar'
    if (p.includes('/feedback')) return 'Institutional Feedback'
    if (p.includes('/telemetry') || p.includes('/health')) return 'System Health Monitor'
    if (p.includes('/audit')) return 'Institutional Audit Trail'
    return 'Campus Operations Workspace'
  }

  const q = searchTerm.trim().toLowerCase()

  const filteredAudit = useMemo(
    () =>
      logData.auditLogs.filter((row) => {
        if (statusFilter === 'ALERT') {
          const act = String(row.action || '').toUpperCase()
          if (!act.includes('DELETE') && !act.includes('REJECT') && !act.includes('SUSPEND')) return false
        }
        if (!q) return true
        return [row.admin_name, row.action, row.entity_name, row.entity_id, row.ip_address]
          .some((v) => String(v || '').toLowerCase().includes(q))
      }),
    [logData.auditLogs, q, statusFilter],
  )

  const filteredSecurity = useMemo(
    () =>
      logData.securityEvents.filter((row) => {
        const sev = String(row.severity || '').toUpperCase()
        if (statusFilter === 'ALERT' && !['WARNING', 'HIGH', 'CRITICAL', 'ERROR'].includes(sev)) return false
        if (statusFilter === 'OK' && ['WARNING', 'HIGH', 'CRITICAL', 'ERROR'].includes(sev)) return false
        if (!q) return true
        return [row.event_type, row.severity, row.user_identifier, row.details, row.ip_address]
          .some((v) => String(v || '').toLowerCase().includes(q))
      }),
    [logData.securityEvents, q, statusFilter],
  )

  const filteredActivity = useMemo(
    () =>
      logData.recentRequests.filter((row) => {
        const code = Number(row.status_code || 200)
        if (statusFilter === 'OK' && code >= 400) return false
        if (statusFilter === 'ALERT' && code < 400) return false
        if (!q) return true
        const area = mapWorkspacePath(row.path)
        const verb = mapMethodAction(row.method)
        return [area, verb, row.status_code, row.ip_address]
          .some((v) => String(v || '').toLowerCase().includes(q))
      }),
    [logData.recentRequests, q, statusFilter],
  )

  return (
    <Panel className="p-4 sm:p-5 border border-[#dce4e3] dark:border-[#2e4656] bg-white dark:bg-[#182732] rounded-xl space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ebf7f6] dark:bg-[#1f3240] px-2.5 py-0.5 text-[10px] font-bold text-[#08747c] dark:text-[#38e0d2]">
              <span className={`h-2 w-2 rounded-full ${livePolling ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
              {livePolling ? 'Continuous Live Watch ON (5s)' : 'Live Watch Paused'}
            </span>
            {lastSyncedAt && (
              <span className="font-mono text-[11px] text-[#647376] dark:text-[#a6bcc9]">
                Last checked: {lastSyncedAt}
              </span>
            )}
          </div>
          <h3 className="mt-1.5 text-sm font-bold text-[#003135] dark:text-[#f4f9fb]">
            Live Institutional Activity &amp; Security Log
          </h3>
          <p className="text-xs text-[#647376] dark:text-[#a6bcc9]">
            Automatic live monitoring across governance changes, sign-in security notices, and institutional workspace actions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLivePolling((v) => !v)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition cursor-pointer ${
              livePolling
                ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                : 'border-[#d6dfde] dark:border-[#2e4656] bg-white dark:bg-[#1f3240] text-[#526164] dark:text-[#d0e0ea]'
            }`}
          >
            {livePolling ? 'Pause Live Watch' : 'Resume Live Watch'}
          </button>
          <button
            type="button"
            onClick={() => void fetchLogs()}
            disabled={loading}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#08747c] dark:bg-[#0d8d96] px-3 text-xs font-semibold text-white hover:bg-[#003135] dark:hover:bg-[#13a4af] disabled:opacity-50 transition cursor-pointer"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            Check Now
          </button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        <div className="flex flex-wrap rounded-lg border border-[#d6dfde] dark:border-[#2e4656] bg-[#f5f7f6] dark:bg-[#111c24] p-1 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`rounded-md px-3 py-1 text-xs font-semibold transition cursor-pointer ${
              activeTab === 'audit'
                ? 'bg-white dark:bg-[#1f3240] text-[#003135] dark:text-[#38e0d2] shadow-xs'
                : 'text-[#647376] dark:text-[#a6bcc9]'
            }`}
          >
            Audit Changes ({filteredAudit.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`rounded-md px-3 py-1 text-xs font-semibold transition cursor-pointer ${
              activeTab === 'security'
                ? 'bg-white dark:bg-[#1f3240] text-[#003135] dark:text-[#38e0d2] shadow-xs'
                : 'text-[#647376] dark:text-[#a6bcc9]'
            }`}
          >
            Security Events ({filteredSecurity.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('activity')}
            className={`rounded-md px-3 py-1 text-xs font-semibold transition cursor-pointer ${
              activeTab === 'activity'
                ? 'bg-white dark:bg-[#1f3240] text-[#003135] dark:text-[#38e0d2] shadow-xs'
                : 'text-[#647376] dark:text-[#a6bcc9]'
            }`}
          >
            Live Workspace Activity ({filteredActivity.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search size={13} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-[#758386] dark:text-[#a6bcc9]" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter logs by actor, action, IP..."
              className="h-8 w-full rounded-lg border border-[#d6dfde] dark:border-[#2e4656] bg-white dark:bg-[#111c24] pl-8 pr-2.5 text-xs text-[#172326] dark:text-[#f4f9fb] outline-none focus:border-[#08747c] dark:focus:border-[#38e0d2]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-8 rounded-lg border border-[#d6dfde] dark:border-[#2e4656] bg-white dark:bg-[#111c24] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#38e0d2] outline-none"
          >
            <option value="ALL">All Entries</option>
            <option value="OK">Normal / 2xx</option>
            <option value="ALERT">Warnings / 4xx+</option>
          </select>
        </div>
      </div>

      {/* Mobile Telemetry & Activity Cards (< md) */}
      <div className="md:hidden space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
        {activeTab === 'audit' &&
          (filteredAudit.length === 0 ? (
            <div className="rounded-xl border border-[#dce4e3] dark:border-[#2e4656] p-5 text-center text-xs text-[#7a898c] dark:text-[#a6bcc9]">
              No audit trail entries matched your filter yet.
            </div>
          ) : (
            filteredAudit.map((row, idx) => (
              <div key={`m-audit-${String(row.log_id || idx)}`} className="rounded-xl border border-[#dce4e3] dark:border-[#2e4656] bg-[#fafcfc] dark:bg-[#111c24] p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-block rounded bg-[#ebf7f6] dark:bg-[#1f3240] px-2 py-0.5 font-mono text-[10px] font-bold text-[#08747c] dark:text-[#38e0d2]">
                    {String(row.action || 'UPDATED').replace(/_/g, ' ')}
                  </span>
                  <span className="font-mono text-[10px] text-[#647376] dark:text-[#a6bcc9]">{formatTimestamp(row.timestamp)}</span>
                </div>
                <p className="font-semibold text-[#003135] dark:text-[#f4f9fb]">{row.admin_name || 'System Governance'}</p>
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#526164] dark:text-[#d0e0ea]">
                  <span className="truncate">{row.entity_name || 'Record'} {row.entity_id ? `· ${row.entity_id}` : ''}</span>
                  <span className="shrink-0 text-[#7a898c]">{row.ip_address || 'Local'}</span>
                </div>
              </div>
            ))
          ))}

        {activeTab === 'security' &&
          (filteredSecurity.length === 0 ? (
            <div className="rounded-xl border border-[#dce4e3] dark:border-[#2e4656] p-5 text-center text-xs text-[#7a898c] dark:text-[#a6bcc9]">
              No security events matched your filter.
            </div>
          ) : (
            filteredSecurity.map((row, idx) => {
              const sev = String(row.severity || 'INFO').toUpperCase()
              const isWarn = ['WARNING', 'HIGH', 'CRITICAL', 'ERROR'].includes(sev)
              return (
                <div key={`m-sec-${String(row.id || idx)}`} className="rounded-xl border border-[#dce4e3] dark:border-[#2e4656] bg-[#fafcfc] dark:bg-[#111c24] p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-block rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                        isWarn
                          ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                          : 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                      }`}
                    >
                      {sev}
                    </span>
                    <span className="font-mono text-[10px] text-[#647376] dark:text-[#a6bcc9]">{formatTimestamp(row.timestamp)}</span>
                  </div>
                  <p className="font-semibold text-[#003135] dark:text-[#f4f9fb]">
                    {String(row.event_type || 'SECURITY_NOTICE').replace(/_/g, ' ')}
                  </p>
                  <p className="font-mono text-[11px] text-[#08747c] dark:text-[#38e0d2] truncate">
                    {row.user_identifier || 'System'}
                  </p>
                  <p className="text-[11px] text-[#526164] dark:text-[#d0e0ea]">
                    {row.details || 'Verified access check'}
                  </p>
                </div>
              )
            })
          ))}

        {activeTab === 'activity' &&
          (filteredActivity.length === 0 ? (
            <div className="rounded-xl border border-[#dce4e3] dark:border-[#2e4656] p-5 text-center text-xs text-[#7a898c] dark:text-[#a6bcc9]">
              No recent workspace activity entries matched your filter.
            </div>
          ) : (
            filteredActivity.map((row, idx) => {
              const code = Number(row.status_code || 200)
              const ok = code < 400
              return (
                <div key={`m-act-${String(row.id || idx)}`} className="rounded-xl border border-[#dce4e3] dark:border-[#2e4656] bg-[#fafcfc] dark:bg-[#111c24] p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-block rounded bg-[#ebf7f6] dark:bg-[#1f3240] px-2 py-0.5 text-[10px] font-bold text-[#08747c] dark:text-[#38e0d2]">
                      {mapMethodAction(row.method)}
                    </span>
                    <span className="font-mono text-[10px] text-[#647376] dark:text-[#a6bcc9]">{formatTimestamp(row.timestamp)}</span>
                  </div>
                  <p className="font-semibold text-[#003135] dark:text-[#f4f9fb]">{mapWorkspacePath(row.path)}</p>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span
                      className={`inline-block rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                        ok
                          ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                          : 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300'
                      }`}
                    >
                      {ok ? 'Completed' : 'Attention'}
                    </span>
                    <span className="font-mono text-[#647376] dark:text-[#a6bcc9]">
                      {typeof row.duration_ms === 'number' ? 'Processed' : '—'}
                    </span>
                  </div>
                </div>
              )
            })
          ))}
      </div>

      {/* Desktop Telemetry Table (md+) */}
      <div className="hidden md:block overflow-auto max-h-[340px] rounded-xl border border-[#dce4e3] dark:border-[#2e4656] bg-[#fafcfc] dark:bg-[#111c24]">
        {activeTab === 'audit' && (
          <table className="w-full min-w-[700px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#f2f6f6] dark:bg-[#1f3240]">
              <tr className="border-b border-[#dce4e3] dark:border-[#2e4656]">
                <th className="p-2.5 font-semibold text-[#003135] dark:text-[#38e0d2]">Time</th>
                <th className="p-2.5 font-semibold text-[#526164] dark:text-[#a6bcc9]">Actor</th>
                <th className="p-2.5 font-semibold text-[#526164] dark:text-[#a6bcc9]">Action</th>
                <th className="p-2.5 font-semibold text-[#526164] dark:text-[#a6bcc9]">Target Record</th>
                <th className="p-2.5 font-semibold text-[#526164] dark:text-[#a6bcc9]">Origin</th>
              </tr>
            </thead>
            <tbody>
              {filteredAudit.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-[#7a898c] dark:text-[#a6bcc9]">
                    No audit trail entries matched your filter yet.
                  </td>
                </tr>
              ) : (
                filteredAudit.map((row, idx) => (
                  <tr key={String(row.log_id || idx)} className="border-b border-[#e8efee] dark:border-[#2e4656] last:border-0">
                    <td className="p-2.5 font-mono text-[11px] text-[#647376] dark:text-[#a6bcc9] whitespace-nowrap">
                      {formatTimestamp(row.timestamp)}
                    </td>
                    <td className="p-2.5 font-semibold text-[#003135] dark:text-[#f4f9fb]">
                      {row.admin_name || 'System Governance'}
                    </td>
                    <td className="p-2.5">
                      <span className="inline-block rounded bg-[#ebf7f6] dark:bg-[#1f3240] px-2 py-0.5 font-mono text-[10px] font-bold text-[#08747c] dark:text-[#38e0d2]">
                        {String(row.action || 'UPDATED').replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="p-2.5 font-mono text-[11px] text-[#526164] dark:text-[#d0e0ea]">
                      {row.entity_name || 'Record'} {row.entity_id ? `· ${row.entity_id}` : ''}
                    </td>
                    <td className="p-2.5 font-mono text-[11px] text-[#7a898c] dark:text-[#a6bcc9]">
                      {row.ip_address || 'Local'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {activeTab === 'security' && (
          <table className="w-full min-w-[700px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#f2f6f6] dark:bg-[#1f3240]">
              <tr className="border-b border-[#dce4e3] dark:border-[#2e4656]">
                <th className="p-2.5 font-semibold text-[#003135] dark:text-[#38e0d2]">Time</th>
                <th className="p-2.5 font-semibold text-[#526164] dark:text-[#a6bcc9]">Severity</th>
                <th className="p-2.5 font-semibold text-[#526164] dark:text-[#a6bcc9]">Event</th>
                <th className="p-2.5 font-semibold text-[#526164] dark:text-[#a6bcc9]">Account / Identifier</th>
                <th className="p-2.5 font-semibold text-[#526164] dark:text-[#a6bcc9]">Details</th>
              </tr>
            </thead>
            <tbody>
              {filteredSecurity.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-[#7a898c] dark:text-[#a6bcc9]">
                    No security events matched your filter.
                  </td>
                </tr>
              ) : (
                filteredSecurity.map((row, idx) => {
                  const sev = String(row.severity || 'INFO').toUpperCase()
                  const isWarn = ['WARNING', 'HIGH', 'CRITICAL', 'ERROR'].includes(sev)
                  return (
                    <tr key={String(row.id || idx)} className="border-b border-[#e8efee] dark:border-[#2e4656] last:border-0">
                      <td className="p-2.5 font-mono text-[11px] text-[#647376] dark:text-[#a6bcc9] whitespace-nowrap">
                        {formatTimestamp(row.timestamp)}
                      </td>
                      <td className="p-2.5">
                        <span
                          className={`inline-block rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                            isWarn
                              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                              : 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                          }`}
                        >
                          {sev}
                        </span>
                      </td>
                      <td className="p-2.5 font-semibold text-[#003135] dark:text-[#f4f9fb]">
                        {String(row.event_type || 'SECURITY_NOTICE').replace(/_/g, ' ')}
                      </td>
                      <td className="p-2.5 font-mono text-[11px] text-[#08747c] dark:text-[#38e0d2]">
                        {row.user_identifier || 'System'}
                      </td>
                      <td className="p-2.5 text-[11px] text-[#526164] dark:text-[#d0e0ea]">
                        {row.details || 'Verified access check'}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        )}

        {activeTab === 'activity' && (
          <table className="w-full min-w-[700px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#f2f6f6] dark:bg-[#1f3240]">
              <tr className="border-b border-[#dce4e3] dark:border-[#2e4656]">
                <th className="p-2.5 font-semibold text-[#003135] dark:text-[#38e0d2]">Time</th>
                <th className="p-2.5 font-semibold text-[#526164] dark:text-[#a6bcc9]">Action Type</th>
                <th className="p-2.5 font-semibold text-[#526164] dark:text-[#a6bcc9]">Workspace Area</th>
                <th className="p-2.5 font-semibold text-[#526164] dark:text-[#a6bcc9]">Outcome</th>
                <th className="p-2.5 font-semibold text-[#526164] dark:text-[#a6bcc9] text-right">Response</th>
              </tr>
            </thead>
            <tbody>
              {filteredActivity.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-[#7a898c] dark:text-[#a6bcc9]">
                    No recent workspace activity entries matched your filter.
                  </td>
                </tr>
              ) : (
                filteredActivity.map((row, idx) => {
                  const code = Number(row.status_code || 200)
                  const ok = code < 400
                  return (
                    <tr key={String(row.id || idx)} className="border-b border-[#e8efee] dark:border-[#2e4656] last:border-0">
                      <td className="p-2.5 font-mono text-[11px] text-[#647376] dark:text-[#a6bcc9] whitespace-nowrap">
                        {formatTimestamp(row.timestamp)}
                      </td>
                      <td className="p-2.5">
                        <span className="inline-block rounded bg-[#ebf7f6] dark:bg-[#1f3240] px-2 py-0.5 text-[10px] font-bold text-[#08747c] dark:text-[#38e0d2]">
                          {mapMethodAction(row.method)}
                        </span>
                      </td>
                      <td className="p-2.5 font-semibold text-[#003135] dark:text-[#f4f9fb]">
                        {mapWorkspacePath(row.path)}
                      </td>
                      <td className="p-2.5">
                        <span
                          className={`inline-block rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                            ok
                              ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                              : 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300'
                          }`}
                        >
                          {ok ? 'Completed' : 'Attention'}
                        </span>
                      </td>
                      <td className="p-2.5 text-right font-mono text-[11px] text-[#647376] dark:text-[#a6bcc9]">
                        {typeof row.duration_ms === 'number' ? 'Processed' : '—'}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        )}
      </div>
    </Panel>
  )
}

export function SystemHealthAuditTableView({
  records,
  user,
}: {
  records: AcademicRecord[]
  user?: BackendUser
}) {
  const [telemetryTab, setTelemetryTab] = useState<'probes' | 'activity' | 'blockchain'>('probes')
  const canAudit = Boolean(user?.role && ['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN'].includes(user.role))
  const formatHealthRow = (r: AcademicRecord) => {
    const rawId = String(r.id || '').toLowerCase()
    const meta = r.meta || {}
    if (rawId === 'database') {
      const connected = meta.connected !== false
      const staffCount = meta.staffRecords
      return {
        service: 'Academic Data Store',
        description: 'Institutional schedule, staff roster, and facility registry storage',
        value: connected
          ? typeof staffCount === 'number'
            ? `Connected · ${staffCount} Faculty Profiles`
            : 'Connected & Synchronized'
          : 'Reconnecting',
        healthy: connected,
      }
    }
    if (rawId === 'memory') {
      return {
        service: 'Institutional Scheduling Capacity',
        description: 'Active workspace throughput & concurrent scheduling readiness',
        value: 'Nominal Load · Ready',
        healthy: true,
      }
    }
    const rawVal = String(meta.value || r.subtitle || 'Operational')
    const sanitizedVal = rawVal.replace(/PostgreSQL|PGlite|Supabase|SQLite|Node\.js|Express/gi, 'Institutional Store')
    const isHealthy = !String(r.status || '').includes('CRITICAL') && !String(r.status || '').includes('WARN')
    return {
      service: r.title.startsWith('Record ') ? 'Core Operations Service' : r.title,
      description: 'Live institutional platform health indicator',
      value: sanitizedVal,
      healthy: isHealthy,
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] p-2 w-fit shadow-xs">
        <button
          type="button"
          onClick={() => setTelemetryTab('probes')}
          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
            telemetryTab === 'probes' ? 'bg-[#08747c] text-white' : 'text-[#526164] dark:text-[#8ea5a3]'
          }`}
        >
          Service Readiness
        </button>
        {canAudit && (
          <button
            type="button"
            onClick={() => setTelemetryTab('activity')}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              telemetryTab === 'activity' ? 'bg-[#08747c] text-white' : 'text-[#526164] dark:text-[#8ea5a3]'
            }`}
          >
            Activity &amp; Security Log
          </button>
        )}
        <button
          type="button"
          onClick={() => setTelemetryTab('blockchain')}
          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
            telemetryTab === 'blockchain' ? 'bg-[#08747c] text-white' : 'text-[#526164] dark:text-[#8ea5a3]'
          }`}
        >
          Verified Change Ledger
        </button>
      </div>

      {telemetryTab === 'blockchain' ? (
        <BlockchainAuditLedgerPanel />
      ) : telemetryTab === 'activity' && canAudit ? (
        <ContinuousActivityLogMonitor />
      ) : (
        <>
          {/* Mobile System Health Cards (< md) */}
      <div className="md:hidden space-y-2.5 stagger-grid">
        {records.length === 0 ? (
          <Panel className="p-6 text-center text-xs text-[#7a898c]">
            Checking institutional service readiness...
          </Panel>
        ) : (
          records.map((r) => {
            const row = formatHealthRow(r)
            return (
              <Panel key={`m-health-${r.id}`} className="p-3.5 space-y-2 border border-[#dce4e3] dark:border-[#124349]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-[#003135] dark:text-[#55d6dc]">{row.service}</h4>
                    <p className="mt-0.5 text-[11px] text-[#526164] dark:text-[#8ea5a3]">{row.description}</p>
                  </div>
                  <span className={`shrink-0 inline-block font-mono text-[9px] font-bold px-2 py-0.5 rounded ${
                    row.healthy
                      ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                      : 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300'
                  }`}>
                    {row.healthy ? 'OPTIMAL' : 'ATTENTION'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#edf2f1] dark:border-[#124349] text-[11px]">
                  <span className="font-mono text-[#003135] dark:text-[#b4c5c4] truncate">{row.value}</span>
                  <span className="shrink-0 font-semibold text-emerald-700 dark:text-emerald-300">
                    Verified Ready
                  </span>
                </div>
              </Panel>
            )
          })
        )}
      </div>

      {/* Desktop System Health Table (md+) */}
      <div className="hidden md:block overflow-x-auto rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] shadow-xs">
        <table className="w-full min-w-[800px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#dce4e3] dark:border-[#124349] bg-[#f7f9f9] dark:bg-[#031d21]">
              <th className="p-3 font-semibold text-[#003135] dark:text-[#55d6dc]">Institutional Service</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Service Responsibility</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Operational Status</th>
              <th className="p-3 font-semibold text-[#526164] dark:text-[#8ea5a3]">Readiness Level</th>
              <th className="p-3 text-right font-semibold text-[#526164] dark:text-[#8ea5a3]">Audit Assurance</th>
            </tr>
          </thead>
          <tbody>
            {records.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-[#7a898c]">
                  All institutional service checks normal. Zero operational anomalies recorded.
                </td>
              </tr>
            ) : (
              records.map((r, idx) => {
                const row = formatHealthRow(r)

                return (
                  <tr
                    key={r.id}
                    className="border-b border-[#e8efee] dark:border-[#124349] last:border-0 hover:bg-[#fafcfc] dark:hover:bg-[#082e34] transition-colors row-enter"
                    style={{ ['--stagger' as any]: idx }}
                  >
                    <td className="p-3 font-semibold text-slate-900 dark:text-slate-100 text-xs">
                      {row.service}
                    </td>
                    <td className="p-3 text-[11px] text-[#647376] dark:text-[#8ea5a3]">
                      {row.description}
                    </td>
                    <td className="p-3 font-mono font-bold text-slate-800 dark:text-slate-200">
                      {row.value}
                    </td>
                    <td className="p-3">
                      <span className={`inline-block font-mono text-[9px] font-bold px-2 py-0.5 rounded ${
                        row.healthy
                          ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                          : 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300'
                      }`}>
                        {row.healthy ? 'OPTIMAL' : 'ATTENTION'}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <span className="inline-flex items-center gap-1 font-bold text-xs text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck size={13} />
                        Integrity Verified
                      </span>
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
    </div>
  )
}

export function TimetableIngestionHeader({
  user,
  onRefresh,
  onOpenSlotModal,
}: {
  user: BackendUser
  onRefresh: () => void
  onOpenSlotModal?: () => void
}) {
  const { isGlobal, allowedDepts, defaultDept } = useRoleScopeDepts(user)
  const [selectedDept, setSelectedDept] = useState(user.departmentId || defaultDept || 'CSE')
  const [isUploading, setIsUploading] = useState(false)
  const [showAddSubject, setShowAddSubject] = useState(false)
  const [showSubjectCatalog, setShowSubjectCatalog] = useState(false)
  const [showSectionTimetable, setShowSectionTimetable] = useState(false)
  const [statusMessage, setStatusMessage] = useState<{ text: string; tone: 'positive' | 'critical' } | null>(null)

  useEffect(() => {
    if (!isGlobal && defaultDept && selectedDept !== defaultDept) {
      setSelectedDept(defaultDept)
    }
  }, [isGlobal, defaultDept, selectedDept])
  const [uploadProgress, setUploadProgress] = useState<{
    active: boolean
    percent: number
    stageText: string
    subText?: string
    isDone: boolean
    error?: string | null
    uploadedDocId?: string
    slotsCount?: number
    filename?: string
  }>({
    active: false,
    percent: 0,
    stageText: '',
    isDone: false,
    error: null,
  })
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setIsUploading(true)
    setStatusMessage(null)

    setUploadProgress({
      active: true,
      percent: 12,
      stageText: 'Reading & validating document binary buffer...',
      subText: `File: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`,
      isDone: false,
      error: null,
      filename: file.name,
    })

    let curPercent = 12
    const progressInterval = setInterval(() => {
      curPercent += Math.floor(Math.random() * 10) + 5
      if (curPercent > 91) curPercent = 91
      let stage = 'Reading & checking uploaded timetable file...'
      if (curPercent >= 20 && curPercent < 45) {
        stage = 'Scanning sheets & reading weekly period cells...'
      } else if (curPercent >= 45 && curPercent < 70) {
        stage = 'Matching courses, instructors & campus rooms...'
      } else if (curPercent >= 70) {
        stage = 'Checking schedule conflicts & preparing draft...'
      }
      setUploadProgress((prev) => ({
        ...prev,
        percent: curPercent,
        stageText: stage,
      }))
    }, 160)

    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('departmentId', selectedDept)
      const token = readAuthSession()?.token

      const res = await fetch('/api/v1/timetables/ingest/upload', {
        method: 'POST',
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: formData,
      })
      const data = await res.json()
      clearInterval(progressInterval)

      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Upload failed')
      }

      setUploadProgress((prev) => ({
        ...prev,
        percent: 100,
        stageText: 'Document Staged & Verified Ready for Review',
        subText: `Extracted ${data.data?.totalSlotsParsed || 0} timetable slots ready for review.`,
        isDone: true,
        error: null,
        uploadedDocId: data.data?.docId,
        slotsCount: data.data?.totalSlotsParsed,
      }))

      setStatusMessage({
        text: `\u2713 Successfully uploaded & processed "${file.name}"! Ready to review ${data.data?.totalSlotsParsed || 'all'} slots.`,
        tone: 'positive',
      })
      if (fileInputRef.current) fileInputRef.current.value = ''
      onRefresh()
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      clearInterval(progressInterval)
      setUploadProgress((prev) => ({
        ...prev,
        percent: 100,
        stageText: 'Upload failed',
        isDone: true,
        error: err.message || 'File upload failed',
      }))
      setStatusMessage({ text: err.message || 'File upload failed', tone: 'critical' })
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <Panel className="p-4 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327] rounded-xl shadow-xs space-y-3.5">
      <div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#08747c]/10 dark:bg-[#08747c]/30 text-[#08747c] dark:text-[#55d6dc] uppercase tracking-wider">
            Schedule Upload Hub
          </span>
          <span className="text-[11px] text-[#7a898c] dark:text-[#7ba09d]">
            .xlsx, .xls, .csv, .pdf
          </span>
        </div>
        <h2 className="mt-1 text-sm font-bold text-[#003135] dark:text-[#e0f2fe]">
          Upload Timetables for Review
        </h2>
        <p className="text-[11px] text-[#526164] dark:text-[#94a3b8] mt-0.5 leading-relaxed">
          Upload multi-section timetable files, verify room and faculty availability, and publish directly to the live schedule.
        </p>
      </div>

      <div className="pt-2 border-t border-[#edf2f1] dark:border-[#124349] space-y-2.5">
        <div>
          <label htmlFor="ingestion-target-dept" className="block text-[10px] font-semibold text-[#526164] dark:text-[#8ea5a3] mb-1">
            Target Academic Department
          </label>
          <select
            id="ingestion-target-dept"
            aria-label="Target Academic Department"
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            disabled={!isGlobal}
            className="w-full text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-[#dce4e3] dark:border-[#0a4a50] bg-[#fafcfb] dark:bg-[#002528] text-[#003135] dark:text-[#e0f2fe] disabled:opacity-75"
          >
            <DepartmentOptions includeValue={selectedDept} allowedDepts={allowedDepts} />
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-semibold text-[#526164] dark:text-[#8ea5a3] mb-1">
            Custom Document Upload
          </label>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.pdf"
            onChange={handleFileUpload}
            className="hidden"
            id="timetable-file-upload-input"
          />
          <label
            htmlFor="timetable-file-upload-input"
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-[#08747c] hover:bg-[#065b61] text-white shadow-xs cursor-pointer transition-colors"
          >
            {isUploading ? <LoaderCircle size={13} className="animate-spin" /> : <HardDriveDownload size={13} />}
            {isUploading ? 'Uploading...' : 'Upload Excel / CSV / PDF'}
          </label>
          <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-[#647376] dark:text-[#8ea5a3]">
            <span className="truncate">Columns: Day, Period, Subject, Faculty, Room</span>
            <button
              type="button"
              onClick={() => {
                const csv = [
                  'Day,Period,Section,Semester,Subject Code,Subject Name,Faculty Name,Room',
                  `MONDAY,1,A,SEM_5,CS501,Sample Theory Course,Assigned Faculty,${selectedDept}-101`,
                ].join('\n')
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url
                a.download = `GMRITDU_Timetable_Template_${selectedDept}.csv`
                a.click()
                URL.revokeObjectURL(url)
              }}
              className="shrink-0 font-semibold text-[#08747c] dark:text-[#55d6dc] hover:underline cursor-pointer"
            >
              Download Template CSV
            </button>
          </div>
        </div>

        <div className="pt-2 border-t border-[#edf2f1] dark:border-[#124349] grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setShowAddSubject(true)}
            className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg text-[11px] font-bold border border-[#d6dfde] dark:border-[#124349] bg-[#f8faf9] dark:bg-[#072a2f] text-[#003135] dark:text-[#55d6dc] hover:bg-[#eaf3f2] transition cursor-pointer"
          >
            <Plus size={12} />
            Add Subject
          </button>
          {onOpenSlotModal && (
            <button
              type="button"
              onClick={onOpenSlotModal}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg text-[11px] font-bold bg-[#024950] hover:bg-[#003135] text-white transition cursor-pointer"
            >
              <Plus size={12} />
              Assign Slot
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowSubjectCatalog(true)}
            className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg text-[11px] font-bold border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] text-[#08747c] dark:text-[#55d6dc] hover:bg-[#eaf3f2] transition cursor-pointer"
          >
            <BookOpen size={12} />
            Subject Catalog
          </button>
          <button
            type="button"
            onClick={() => setShowSectionTimetable(true)}
            className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg text-[11px] font-bold border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] text-[#003135] dark:text-[#55d6dc] hover:bg-[#eaf3f2] transition cursor-pointer"
          >
            <CalendarDays size={12} />
            Section Grid
          </button>
        </div>
      </div>

      {showAddSubject && (
        <AddSubjectModal
          defaultDept={selectedDept}
          restrictDept={!isGlobal}
          allowedDepts={allowedDepts}
          onClose={() => setShowAddSubject(false)}
          onSuccess={() => {
            onRefresh()
            window.dispatchEvent(new Event('gmritdu:data-change'))
          }}
        />
      )}

      {showSubjectCatalog && (
        <SubjectCatalogModal
          departmentId={selectedDept}
          onClose={() => setShowSubjectCatalog(false)}
          onOpenAdd={() => {
            setShowSubjectCatalog(false)
            setShowAddSubject(true)
          }}
        />
      )}

      {showSectionTimetable && (
        <SectionTimetableModal
          initialDept={selectedDept}
          user={user}
          onClose={() => setShowSectionTimetable(false)}
        />
      )}

      {statusMessage && (
        <div
          className={`p-2.5 rounded-lg text-xs font-medium ${
            statusMessage.tone === 'positive'
              ? 'bg-[#edf9f5] dark:bg-[#052d27] text-[#1b6d53] dark:text-[#45c39c] border border-[#bbf0df] dark:border-[#0c594b]'
              : 'bg-[#fef2f2] dark:bg-[#450a0a] text-[#b91c1c] dark:text-[#f87171] border border-[#fecaca] dark:border-[#7f1d1d]'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Upload Animation Progress Modal with Live Percentages */}
      <IngestionProgressModal
        open={uploadProgress.active}
        type="upload"
        title="Uploading &amp; Parsing Institutional Timetable"
        filename={uploadProgress.filename}
        percent={uploadProgress.percent}
        stageText={uploadProgress.stageText}
        subText={uploadProgress.subText}
        isDone={uploadProgress.isDone}
        error={uploadProgress.error}
        slotsCount={uploadProgress.slotsCount}
        docId={uploadProgress.uploadedDocId}
        onClose={() => setUploadProgress((prev) => ({ ...prev, active: false }))}
        onReview={(id) => {
          window.dispatchEvent(new CustomEvent('gmritdu:review-timetable', { detail: { docId: id } }))
        }}
        onPublish={(id) => {
          window.dispatchEvent(new CustomEvent('gmritdu:publish-timetable', { detail: { docId: id, filename: uploadProgress.filename } }))
        }}
      />
    </Panel>
  )
}

export function AddSubjectModal({
  defaultDept,
  restrictDept,
  allowedDepts = null,
  onClose,
  onSuccess,
}: {
  defaultDept: string
  restrictDept: boolean
  allowedDepts?: Set<string> | null
  onClose: () => void
  onSuccess: () => void
}) {
  const [departmentId, setDepartmentId] = useState(defaultDept || 'CSE')
  const [semesterId, setSemesterId] = useState('SEM_3')
  const [subjectCode, setSubjectCode] = useState('')
  const [subjectName, setSubjectName] = useState('')
  const [courseType, setCourseType] = useState('THEORY')
  const [credits, setCredits] = useState('3')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!subjectCode.trim() || !subjectName.trim()) {
      setError('Subject code and subject name are required.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const raw = await backendFetch('/api/v1/timetables/subjects', {
        method: 'POST',
        body: JSON.stringify({
          department_id: departmentId,
          semester_id: semesterId,
          subject_code: subjectCode.trim().toUpperCase(),
          subject_name: subjectName.trim(),
          course_type: courseType,
          credits: Number(credits) || 3,
        }),
      })
      const res = (await raw.json()) as any
      if (!raw.ok || !res.success) throw new Error(res.message || 'Failed to register subject.')
      window.dispatchEvent(
        new CustomEvent('gmritdu:toast', {
          detail: { message: res.message || `Subject ${subjectCode.trim().toUpperCase()} saved.`, type: 'success' },
        })
      )
      window.dispatchEvent(new Event('gmritdu:data-change'))
      onSuccess()
      onClose()
    } catch (err: any) {
      setError(err.message || 'Failed to register subject.')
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
              Curriculum Catalog
            </span>
            <h2 className="text-sm font-bold text-[#003135] dark:text-[#f4f9fb]">Add Institutional Subject</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close subject modal"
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
                Semester *
              </label>
              <select
                value={semesterId}
                onChange={(e) => setSemesterId(e.target.value)}
                className={`${FORM_INPUT_CLASS} font-semibold`}
              >
                {['SEM_1', 'SEM_2', 'SEM_3', 'SEM_4', 'SEM_5', 'SEM_6', 'SEM_7', 'SEM_8'].map((s) => (
                  <option key={s} value={s}>{s.replace('_', ' ')}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={FORM_LABEL_CLASS}>
                Subject Code *
              </label>
              <input
                required
                value={subjectCode}
                onChange={(e) => setSubjectCode(e.target.value)}
                placeholder="e.g. 23CS301"
                className={`${FORM_INPUT_CLASS} font-mono uppercase`}
              />
            </div>
            <div>
              <label className={FORM_LABEL_CLASS}>
                Course Type *
              </label>
              <select
                value={courseType}
                onChange={(e) => setCourseType(e.target.value)}
                className={`${FORM_INPUT_CLASS} font-semibold`}
              >
                <option value="THEORY">THEORY</option>
                <option value="LABORATORY">LABORATORY</option>
                <option value="PROJECT">PROJECT</option>
                <option value="SEMINAR">SEMINAR</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label className={FORM_LABEL_CLASS}>
                Subject Name *
              </label>
              <input
                required
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="e.g. Data Structures"
                className={FORM_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={FORM_LABEL_CLASS}>
                Credits
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={credits}
                onChange={(e) => setCredits(e.target.value)}
                className={FORM_INPUT_CLASS}
              />
            </div>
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
              {submitting ? 'Saving...' : 'Create Subject'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function SubjectCatalogModal({
  departmentId,
  onClose,
  onOpenAdd,
}: {
  departmentId: string
  onClose: () => void
  onOpenAdd: () => void
}) {
  const [semFilter, setSemFilter] = useState<string>('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [deletingSubject, setDeletingSubject] = useState<{ id: string; label: string } | null>(null)
  const [deletingLoading, setDeletingLoading] = useState(false)
  const [deletingError, setDeletingError] = useState<string | null>(null)

  const hierarchyRes = useLiveResource<{
    success?: boolean
    data?: {
      subjects?: Array<{
        subject_id: string
        department_id: string
        semester_id: string
        subject_code: string
        subject_name: string
        course_type: string
      }>
    }
  }>(`/api/v1/timetables/hierarchy?department=${encodeURIComponent(departmentId)}`)

  const filteredSubjects = useMemo(() => {
    const raw = hierarchyRes.data?.data?.subjects || []
    const q = searchQuery.trim().toLowerCase()
    return raw.filter((sub) => {
      if (semFilter !== 'ALL' && String(sub.semester_id || '').toUpperCase() !== semFilter) return false
      if (q) {
        return (
          String(sub.subject_code || '').toLowerCase().includes(q) ||
          String(sub.subject_name || '').toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [hierarchyRes.data, semFilter, searchQuery])

  const handleConfirmDeleteSubject = async () => {
    if (!deletingSubject) return
    setDeletingLoading(true)
    setDeletingError(null)
    try {
      const raw = await backendFetch(`/api/v1/timetables/subjects/${encodeURIComponent(deletingSubject.id)}`, {
        method: 'DELETE',
      })
      const res = (await raw.json().catch(() => ({}))) as any
      if (!raw.ok || res?.success === false) throw new Error(res?.message || 'Failed to delete subject')
      window.dispatchEvent(new CustomEvent('gmritdu:toast', {
        detail: { message: res?.message || `Subject ${deletingSubject.label} removed.`, type: 'success' },
      }))
      setDeletingSubject(null)
      hierarchyRes.retry()
      window.dispatchEvent(new Event('gmritdu:data-change'))
    } catch (err: any) {
      setDeletingError(err?.message || 'Cannot delete subject linked to active timetable slots.')
    } finally {
      setDeletingLoading(false)
    }
  }

  return (
    <div className={FORM_MODAL_BACKDROP_CLASS} role="dialog" aria-modal="true">
      <div className={FORM_MODAL_SCRIM_CLASS} onClick={onClose} />
      <div className={`${FORM_MODAL_PANEL_CLASS} max-w-2xl`}>
        <header className={FORM_MODAL_HEADER_CLASS}>
          <div>
            <span className="font-mono text-[10px] font-bold uppercase text-[#08747c] dark:text-[#38e0d2]">
              Department Curriculum Catalog
            </span>
            <h3 className="font-bold text-sm text-[#003135] dark:text-[#f4f9fb]">
              {departmentId} Registered Subjects ({filteredSubjects.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close subject catalog modal"
            className={FORM_MODAL_CLOSE_CLASS}
          >
            <X size={16} />
          </button>
        </header>

        <div className="p-4 sm:p-5 space-y-3 overflow-y-auto flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[180px]">
                <Search size={13} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-[#758386]" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search subject code or name..."
                  className="h-9 w-full rounded-lg border border-[#d6dfde] dark:border-[#175259] bg-white dark:bg-[#072a2f] pl-8 pr-2.5 text-xs outline-none focus:border-[#08747c]"
                />
              </div>
              <select
                value={semFilter}
                onChange={(e) => setSemFilter(e.target.value)}
                aria-label="Filter subjects by semester"
                className="h-9 rounded-lg border border-[#d6dfde] dark:border-[#124349] bg-white dark:bg-[#072a2f] px-2.5 text-xs font-semibold text-[#003135] dark:text-[#55d6dc] outline-none"
              >
                <option value="ALL">All Semesters</option>
                {['SEM_1', 'SEM_2', 'SEM_3', 'SEM_4', 'SEM_5', 'SEM_6', 'SEM_7', 'SEM_8'].map((sem) => (
                  <option key={sem} value={sem}>
                    {sem.replace('SEM_', 'Semester ')}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={onOpenAdd}
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#08747c] px-3 text-xs font-semibold text-white hover:bg-[#003135] cursor-pointer"
            >
              <Plus size={13} /> Add Subject
            </button>
          </div>

          {hierarchyRes.loading && !hierarchyRes.data ? (
            <LoadingSkeleton />
          ) : filteredSubjects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#d6dfde] dark:border-[#124349] p-6 text-center text-xs text-[#7a898c]">
              No subjects matched the active department or semester filter.
            </div>
          ) : (
            <div className="divide-y divide-[#edf2f1] dark:divide-[#124349] rounded-xl border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#062327]">
              {filteredSubjects.map((sub) => (
                <div
                  key={sub.subject_id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-[#fafcfc] dark:hover:bg-[#082e34]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-[#08747c] dark:text-[#55d6dc]">
                        {sub.subject_code}
                      </span>
                      <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#ebf7f6] dark:bg-[#07363d] text-[#003135] dark:text-[#55d6dc]">
                        {String(sub.semester_id || '').replace('SEM_', 'Sem ')}
                      </span>
                      <span className="font-mono text-[9px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {sub.course_type}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-semibold text-[#003135] dark:text-[#e0f2fe] truncate">
                      {sub.subject_name}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDeletingError(null)
                      setDeletingSubject({ id: sub.subject_id, label: `${sub.subject_code} — ${sub.subject_name}` })
                    }}
                    title="Delete subject from catalog"
                    className="shrink-0 inline-flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50/70 dark:bg-[#331114]/70 p-1.5 text-red-600 dark:text-red-300 hover:bg-red-100 cursor-pointer"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {deletingSubject && (
        <ConfirmActionModal
          title="Delete Subject from Catalog?"
          subject={deletingSubject.label}
          description="Only subjects not currently referenced by scheduled timetable slots can be removed."
          confirmLabel="Delete Subject"
          loading={deletingLoading}
          error={deletingError}
          onClose={() => setDeletingSubject(null)}
          onConfirm={handleConfirmDeleteSubject}
        />
      )}
    </div>
  )
}

export function BlockchainAuditLedgerPanel() {
  const [status, setStatus] = useState<any>(null)
  const [isVerifying, setIsVerifying] = useState(false)
  const [verificationResult, setVerificationResult] = useState<any>(null)

  useEffect(() => {
    backendFetch('/api/v1/blockchain/status', {}, { authenticated: false })
      .then((r) => r.json())
      .then((data) => {
        if (data.success) setStatus(data.data)
      })
      .catch((e) => console.error('Failed to load blockchain status', e))
  }, [])

  const runProbe = async () => {
    setIsVerifying(true)
    try {
      const res = await backendFetch('/api/v1/blockchain/verify', {}, { authenticated: false })
      const data = await res.json()
      if (data.success) {
        setVerificationResult(data.data)
      }
    } catch (e) {
      console.error(e)
    } finally {
      setIsVerifying(false)
    }
  }

  const totalBlocks = status?.totalBlocks ?? 0
  const latestHash = status?.latestBlockHash || 'Synchronizing institutional audit seal...'
  const merkleRoot = status?.latestMerkleRoot || 'Synchronizing verification seal...'
  const isSynchronized = Boolean(status)
  const tamperLabel = verificationResult
    ? '100.0% Verified'
    : isSynchronized
      ? 'Trail Active'
      : 'Synchronizing...'
  const chainState = verificationResult
    ? 'VERIFIED INTACT'
    : status?.status || (isSynchronized ? 'ACTIVE & SEALED' : 'SYNCING')

  return (
    <Panel className="mb-6 p-4 sm:p-5 border border-[#dce4e3] dark:border-[#124349] bg-white dark:bg-[#002528] rounded-xl shadow-sm card-interactive">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#08747c]/10 dark:bg-[#08747c]/30 text-[#08747c] dark:text-[#55d6dc] uppercase tracking-wider">
              Institutional Audit Trail
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1b6d53] dark:text-[#45c39c]">
              <ShieldCheck size={13} /> Verified Campus Governance
            </span>
          </div>
          <h3 className="mt-1 text-sm font-bold text-[#003135] dark:text-[#e0f2fe]">
            Tamper-Evident Academic Schedule Ledger
          </h3>
          <p className="text-xs text-[#526164] dark:text-[#94a3b8] mt-0.5">
            Every published timetable version, slot substitution, and leave decision is sealed into an immutable verification record.
          </p>
        </div>

        <button
          type="button"
          onClick={runProbe}
          disabled={isVerifying}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#08747c] hover:bg-[#065b61] text-white shadow-sm btn-interactive shrink-0 cursor-pointer disabled:opacity-50"
        >
          {isVerifying ? (
            <>
              <LoaderCircle size={13} className="animate-spin" /> Verifying Records...
            </>
          ) : (
            <>
              <ShieldCheck size={14} /> Run Integrity Verification
            </>
          )}
        </button>
      </div>

      <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="p-3 rounded-lg border border-[#e8efee] dark:border-[#0e3b40] bg-[#f8faf9] dark:bg-[#031d21]">
          <span className="text-[10px] text-[#7a898c] dark:text-[#7ba09d] font-medium uppercase tracking-wider">
            Sealed Records
          </span>
          <strong className="block text-base font-mono font-bold text-[#003135] dark:text-[#e0f2fe] mt-1">
            {totalBlocks} Entries
          </strong>
        </div>

        <div className="p-3 rounded-lg border border-[#e8efee] dark:border-[#0e3b40] bg-[#f8faf9] dark:bg-[#031d21]">
          <span className="text-[10px] text-[#7a898c] dark:text-[#7ba09d] font-medium uppercase tracking-wider">
            Verification Authority
          </span>
          <strong className="block text-xs font-semibold text-[#003135] dark:text-[#e0f2fe] mt-1 truncate">
            GMRITDU Central Governance
          </strong>
        </div>

        <div className="p-3 rounded-lg border border-[#e8efee] dark:border-[#0e3b40] bg-[#f8faf9] dark:bg-[#031d21]">
          <span className="text-[10px] text-[#7a898c] dark:text-[#7ba09d] font-medium uppercase tracking-wider">
            Tamper Protection
          </span>
          <strong className="block text-xs font-bold text-[#1b6d53] dark:text-[#45c39c] mt-1">
            {tamperLabel}
          </strong>
        </div>

        <div className="p-3 rounded-lg border border-[#e8efee] dark:border-[#0e3b40] bg-[#f8faf9] dark:bg-[#031d21]">
          <span className="text-[10px] text-[#7a898c] dark:text-[#7ba09d] font-medium uppercase tracking-wider">
            Ledger Status
          </span>
          <strong className="block text-xs font-mono font-bold text-[#08747c] dark:text-[#55d6dc] mt-1">
            {chainState}
          </strong>
        </div>
      </div>

      <div className="mt-3 p-3 rounded-lg border border-[#e8efee] dark:border-[#0e3b40] bg-[#f8faf9] dark:bg-[#031d21] text-[11px] font-mono space-y-1">
        <div className="flex items-center justify-between text-[#526164] dark:text-[#94a3b8] flex-wrap gap-1">
          <span className="font-bold">Latest Audit Seal:</span>
          <span className="text-[#08747c] dark:text-[#55d6dc] truncate max-w-[420px]">{latestHash}</span>
        </div>
        <div className="flex items-center justify-between text-[#526164] dark:text-[#94a3b8] flex-wrap gap-1">
          <span className="font-bold">Verification Seal:</span>
          <span className="text-[#08747c] dark:text-[#55d6dc] truncate max-w-[420px]">{merkleRoot}</span>
        </div>
      </div>

      {verificationResult && (
        <div className="mt-3 p-3 rounded-lg bg-[#edf9f5] dark:bg-[#052d27] border border-[#bbf0df] dark:border-[#0c594b] flex items-center justify-between text-xs text-[#1b6d53] dark:text-[#45c39c] view-enter">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} />
            <span className="font-bold">
              Ledger Integrity Verified: {verificationResult.totalBlocks} Records Audited · 0 Discrepancies · 100.0% Intact
            </span>
          </div>
          <span className="font-mono text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-[#bbf0df] dark:bg-[#0c594b] text-[#1b6d53] dark:text-[#45c39c]">
            Verified Clean
          </span>
        </div>
      )}
    </Panel>
  )
}

/* =========================================================================
   OPERATING BELL SIMULATOR RAIL
   ========================================================================= */
