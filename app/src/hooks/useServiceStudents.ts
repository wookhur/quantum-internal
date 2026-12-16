import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { translatableFields, sourceHash, mergeTranslation, type DiaryFields } from '@/lib/diaryTranslation'
import { edgeFunctionErrorMessage } from '@/lib/edgeFunctionError'
import { COMPLETED_MEETING_STATUSES, isNoShowStatus } from '@/lib/meetingProgress'
import type {
  ServiceStudent,
  ServiceMeeting,
  ServiceReportStatus,
  ServiceDiaryEntry,
  MeetingStatus,
  MeetingCancelledBy,
} from '@/types'
import { createNotificationsForUsers } from './useUserNotifications'
import { canonicalConsultantName } from '@/lib/consultants'

// ─── Mappers ───
function mapStudent(row: Record<string, unknown>): ServiceStudent {
  return {
    id: row.id as string,
    name: row.name as string,
    koreanName: (row.korean_name as string) || undefined,
    email: (row.email as string) || undefined,
    parentEmail: (row.parent_email as string) || undefined,
    nationality: (row.nationality as string) || undefined,
    parentName: (row.parent_name as string) || undefined,
    parentPhone: (row.parent_phone as string) || undefined,
    contact: (row.contact as string) || undefined,
    region: (row.region as string) || undefined,
    grade: (row.grade as string) || undefined,
    school: (row.school as string) || undefined,
    assignedConsultant: (row.assigned_consultant as string) || undefined,
    // 옛 표기(예: 'Somee Park') → 통일 표기('Soomee Park')로 정규화 → 표시·수정 드롭다운·필터 일치
    essayEditor: canonicalConsultantName((row.essay_editor as string) || '') || undefined,
    partners: (row.partners as string) || undefined,
    leadId: (row.lead_id as string) || undefined,
    majors: (row.majors as string) || undefined,
    majorTrack: (row.major_track as string) || undefined,
    majorDetail: (row.major_detail as string) || undefined,
    contractType: (row.contract_type as string) || undefined,
    consultantHistory: (row.consultant_history as ServiceStudent['consultantHistory']) || undefined,
    essayEditorHistory: (row.essay_editor_history as ServiceStudent['essayEditorHistory']) || undefined,
    applicationCount: (row.application_count as number) || undefined,
    additionalServices: (row.additional_services as string) || undefined,
    contractDetails: (row.contract_details as ServiceStudent['contractDetails']) || undefined,
    communicationPlatform: (row.communication_platform as string) || undefined,
    preferredLanguage: (row.preferred_language as string) || undefined,
    birthDate: (row.birth_date as string) || undefined,
    startDate: (row.start_date as string) || undefined,
    endDate: (row.end_date as string) || undefined,
    status: (row.status as string) || undefined,
    scholarship: !!row.scholarship,
    serviceType: (row.service_type as string) === 'application' ? 'application' : 'consulting',
    paused: !!row.paused,
    pauseReason: (row.pause_reason as string) || undefined,
    pauseReturnDate: (row.pause_return_date as string) || undefined,
    contractLocked: !!row.contract_locked,
    essayLocked: !!row.essay_locked,
    contractPdfUrl: (row.contract_pdf_url as string) || undefined,
    notes: (row.notes as string) || undefined,
    acceptedUni: (row.accepted_uni as string) || undefined,
    address: (row.address as string) || undefined,
    regularMeetingSchedule: (row.regular_meeting_schedule as string) || undefined,
    createdBy: (row.created_by as string) || undefined,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  }
}

function mapMeeting(row: Record<string, unknown>): ServiceMeeting {
  return {
    id: row.id as string,
    studentId: row.student_id as string,
    meetingDate: (row.meeting_date as string) || undefined,
    meetingType: (row.meeting_type as string) || undefined,
    meetingMode: (row.meeting_mode as string) || undefined,
    consultantId: (row.consultant_id as string) || undefined,
    summary: (row.summary as string) || undefined,
    prepUrl: (row.prep_url as string) || undefined,
    reportStatus: row.report_status as ServiceReportStatus,
    reportUrl: (row.report_url as string) || undefined,
    reportDate: (row.report_date as string) || undefined,
    reportTranslation: (row.report_translation as ServiceMeeting['reportTranslation']) || undefined,
    nextMeetingDate: (row.next_meeting_date as string) || undefined,
    status: (row.status as MeetingStatus) || 'held',
    cancellationReason: (row.cancellation_reason as string) || undefined,
    cancelledBy: (row.cancelled_by as MeetingCancelledBy) || undefined,
    rescheduledTo: (row.rescheduled_to as string) || undefined,
    createdBy: (row.created_by as string) || undefined,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  }
}

function mapDiary(row: Record<string, unknown>): ServiceDiaryEntry {
  return {
    id: row.id as string,
    studentId: row.student_id as string,
    entryDate: (row.entry_date as string) || undefined,
    prepUrl: (row.prep_url as string) || undefined,
    summaryUrl: (row.summary_url as string) || undefined,
    agendaItems: (row.agenda_items as string) || undefined,
    meetingSummary: (row.meeting_summary as string) || undefined,
    extracurricularNotes: (row.extracurricular_notes as string) || undefined,
    identityNarrativeNotes: (row.identity_narrative_notes as string) || undefined,
    questionsConcerns: (row.questions_concerns as string) || undefined,
    nextMeetingAgenda: (row.next_meeting_agenda as string) || undefined,
    nextMeetingDate: (row.next_meeting_date as string) || undefined,
    followUpCommitments: (row.follow_up_commitments as string) || undefined,
    assignments: (row.assignments as string) || undefined,
    criticalDates: (row.critical_dates as string) || undefined,
    criticalIssue: (row.critical_issue as string) || undefined,
    translations: (row.translations as ServiceDiaryEntry['translations']) || undefined,
    authorId: (row.author_id as string) || undefined,
    createdBy: (row.created_by as string) || undefined,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  }
}

// ─── Students ───
export function useServiceStudents() {
  return useQuery({
    queryKey: ['service_students'],
    queryFn: async () => {
      // Supabase는 요청당 최대 1000행을 반환하므로, 학생이 1000명을 넘으면
      // 잘려서 일부 학생이 드롭다운 등에서 누락(이름 대신 UUID 노출)된다. 페이지네이션으로 전체 조회.
      const PAGE = 1000
      let from = 0
      const rows: Record<string, unknown>[] = []
      for (;;) {
        const { data, error } = await supabase
          .from('service_students')
          .select('*')
          .order('name', { ascending: true })
          .range(from, from + PAGE - 1)
        if (error) throw error
        const batch = (data || []) as Record<string, unknown>[]
        rows.push(...batch)
        if (batch.length < PAGE) break
        from += PAGE
      }
      return rows.map(mapStudent)
    },
  })
}

export function useCreateServiceStudent() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (s: {
      name: string
      koreanName?: string
      email?: string
      parentEmail?: string
      nationality?: string
      parentName?: string
      parentPhone?: string
      contact?: string
      region?: string
      grade?: string
      school?: string
      assignedConsultant?: string
      essayEditor?: string
      partners?: string
      majors?: string
      majorTrack?: string
      majorDetail?: string
      contractType?: string
      applicationCount?: number
      additionalServices?: string
      communicationPlatform?: string
      preferredLanguage?: string
      birthDate?: string
      startDate?: string
      endDate?: string
      status?: string
      scholarship?: boolean
      serviceType?: 'consulting' | 'application'
      notes?: string
      acceptedUni?: string
      address?: string
      regularMeetingSchedule?: string
      createdBy?: string
    }) => {
      const { data, error } = await supabase.from('service_students').insert({
        name: s.name,
        korean_name: s.koreanName,
        email: s.email,
        parent_email: s.parentEmail,
        nationality: s.nationality,
        parent_name: s.parentName,
        parent_phone: s.parentPhone,
        contact: s.contact,
        region: s.region,
        grade: s.grade,
        school: s.school,
        assigned_consultant: s.assignedConsultant || null,
        essay_editor: s.essayEditor,
        partners: s.partners,
        majors: s.majors,
        major_track: s.majorTrack || null,
        major_detail: s.majorDetail || null,
        contract_type: s.contractType,
        application_count: s.applicationCount || null,
        additional_services: s.additionalServices || null,
        communication_platform: s.communicationPlatform,
        preferred_language: s.preferredLanguage,
        birth_date: s.birthDate || null,
        start_date: s.startDate || null,
        end_date: s.endDate || null,
        status: s.status || 'active',
        // 장학생일 때만 보낸다(기본값 false는 DB가 채움). 마이그레이션 전 배포에서도
        // 일반 학생 등록은 계속 되도록 하기 위함.
        ...(s.scholarship ? { scholarship: true } : {}),
        service_type: s.serviceType || 'consulting',
        notes: s.notes,
        accepted_uni: s.acceptedUni,
        address: s.address,
        regular_meeting_schedule: s.regularMeetingSchedule,
        created_by: s.createdBy || null,
      }).select().single()
      if (error) throw error
      return mapStudent(data as Record<string, unknown>)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['service_students'] }),
  })
}

export function useUpdateServiceStudent() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: {
      id: string
      name?: string
      koreanName?: string
      email?: string
      parentEmail?: string
      nationality?: string
      parentName?: string
      parentPhone?: string
      contact?: string
      region?: string
      grade?: string
      school?: string
      assignedConsultant?: string | null
      essayEditor?: string
      partners?: string
      /** 리드 연결. 계약을 쓰면서 「이 리드가 맞다」 고 짚었을 때 적어 둔다 —
       *  이게 있어야 나중에 어느 리드에서 온 학생인지 되짚을 수 있다. */
      leadId?: string | null
      majors?: string
      majorTrack?: string
      majorDetail?: string
      contractType?: string
      consultantHistory?: ServiceStudent['consultantHistory']
      essayEditorHistory?: ServiceStudent['essayEditorHistory']
      applicationCount?: number
      additionalServices?: string
      contractDetails?: ServiceStudent['contractDetails']
      communicationPlatform?: string
      preferredLanguage?: string
      birthDate?: string | null
      startDate?: string | null
      endDate?: string | null
      status?: string
      scholarship?: boolean
      serviceType?: 'consulting' | 'application'
      paused?: boolean
      pauseReason?: string
      pauseReturnDate?: string
      contractLocked?: boolean
      essayLocked?: boolean
      contractPdfUrl?: string | null
      notes?: string
      acceptedUni?: string
      address?: string
      regularMeetingSchedule?: string
    }) => {
      const { id, ...rest } = payload
      const update: Record<string, unknown> = {}
      if (rest.name !== undefined) update.name = rest.name
      if (rest.koreanName !== undefined) update.korean_name = rest.koreanName
      if (rest.email !== undefined) update.email = rest.email
      if (rest.parentEmail !== undefined) update.parent_email = rest.parentEmail
      if (rest.nationality !== undefined) update.nationality = rest.nationality
      if (rest.parentName !== undefined) update.parent_name = rest.parentName
      if (rest.parentPhone !== undefined) update.parent_phone = rest.parentPhone
      if (rest.contact !== undefined) update.contact = rest.contact
      if (rest.region !== undefined) update.region = rest.region
      if (rest.grade !== undefined) update.grade = rest.grade
      if (rest.school !== undefined) update.school = rest.school
      if (rest.assignedConsultant !== undefined) update.assigned_consultant = rest.assignedConsultant || null
      if (rest.essayEditor !== undefined) update.essay_editor = rest.essayEditor
      if (rest.partners !== undefined) update.partners = rest.partners
      if (rest.leadId !== undefined) update.lead_id = rest.leadId || null
      if (rest.majors !== undefined) update.majors = rest.majors
      if (rest.majorTrack !== undefined) update.major_track = rest.majorTrack || null
      if (rest.majorDetail !== undefined) update.major_detail = rest.majorDetail || null
      if (rest.contractType !== undefined) update.contract_type = rest.contractType || null
      if (rest.consultantHistory !== undefined) update.consultant_history = rest.consultantHistory
      if (rest.essayEditorHistory !== undefined) update.essay_editor_history = rest.essayEditorHistory
      if (rest.applicationCount !== undefined) update.application_count = rest.applicationCount || null
      if (rest.additionalServices !== undefined) update.additional_services = rest.additionalServices || null
      if (rest.contractDetails !== undefined) update.contract_details = rest.contractDetails || null
      if (rest.communicationPlatform !== undefined) update.communication_platform = rest.communicationPlatform
      if (rest.preferredLanguage !== undefined) update.preferred_language = rest.preferredLanguage
      if (rest.birthDate !== undefined) update.birth_date = rest.birthDate || null
      if (rest.startDate !== undefined) update.start_date = rest.startDate
      if (rest.endDate !== undefined) update.end_date = rest.endDate
      if (rest.status !== undefined) update.status = rest.status
      if (rest.scholarship !== undefined) update.scholarship = rest.scholarship
      if (rest.serviceType !== undefined) update.service_type = rest.serviceType
      if (rest.paused !== undefined) update.paused = rest.paused
      if (rest.pauseReason !== undefined) update.pause_reason = rest.pauseReason || null
      if (rest.pauseReturnDate !== undefined) update.pause_return_date = rest.pauseReturnDate || null
      if (rest.contractLocked !== undefined) update.contract_locked = rest.contractLocked
      if (rest.essayLocked !== undefined) update.essay_locked = rest.essayLocked
      if (rest.contractPdfUrl !== undefined) update.contract_pdf_url = rest.contractPdfUrl
      if (rest.notes !== undefined) update.notes = rest.notes
      if (rest.acceptedUni !== undefined) update.accepted_uni = rest.acceptedUni
      if (rest.address !== undefined) update.address = rest.address
      if (rest.regularMeetingSchedule !== undefined) update.regular_meeting_schedule = rest.regularMeetingSchedule
      const { error } = await supabase.from('service_students').update(update).eq('id', id)
      if (error) throw error

      // If consultant was assigned, notify them
      if (rest.assignedConsultant) {
        // Look up the consultant's profile by name to get their user ID
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, name')
          .eq('name', rest.assignedConsultant)
          .limit(1)
        if (profiles && profiles.length > 0) {
          // Get student name for the notification
          const { data: student } = await supabase
            .from('service_students')
            .select('name')
            .eq('id', id)
            .single()
          const studentName = (student?.name as string) || '학생'
          createNotificationsForUsers([profiles[0].id as string], {
            type: 'consultant_assigned',
            title: '고객 배정 알림',
            message: `${studentName} 학생이 배정되었습니다.`,
            link: `/service/student-360?student=${id}`,
            metadata: { studentId: id, studentName, consultantName: rest.assignedConsultant },
          })
        }
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['service_students'] })
      qc.invalidateQueries({ queryKey: ['user-notifications'] })
    },
  })
}

export function useDeleteServiceStudent() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('service_students').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['service_students'] })
      qc.invalidateQueries({ queryKey: ['service_meetings'] })
      qc.invalidateQueries({ queryKey: ['service_diary'] })
    },
  })
}

// ─── Meetings ───
export function useServiceMeetings(studentId?: string) {
  return useQuery({
    queryKey: ['service_meetings', studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('service_meetings')
        .select('*')
        .eq('student_id', studentId as string)
        .order('meeting_date', { ascending: false, nullsFirst: false })
      if (error) throw error
      return (data || []).map(mapMeeting)
    },
  })
}

/**
 * 학생 목록 카드용: 진행분 미팅을 학생별로 집계한 Map.
 * 노쇼는 학생 사정으로 불발된 것이라 진행한 것으로 세되(COMPLETED_MEETING_STATUSES),
 * 화면에서 빨간색으로 구분할 수 있게 noShow 표시를 함께 담는다.
 * 1000행 제한을 넘기기 위해 페이지네이션으로 전량 로드한다.
 */
export function useHeldMeetingsByStudent() {
  return useQuery({
    queryKey: ['service_meetings_held_all'],
    queryFn: async () => {
      const map = new Map<string, { date: string; noShow: boolean }[]>()
      const pageSize = 1000
      for (let from = 0; ; from += pageSize) {
        const { data, error } = await supabase
          .from('service_meetings')
          .select('student_id, meeting_date, created_at, status')
          .in('status', [...COMPLETED_MEETING_STATUSES])
          .order('created_at', { ascending: true })
          .range(from, from + pageSize - 1)
        if (error) throw error
        const rows = data || []
        for (const r of rows) {
          const sid = r.student_id as string
          if (!sid) continue
          const arr = map.get(sid) || []
          arr.push({
            date: (r.meeting_date as string) || (r.created_at as string),
            noShow: isNoShowStatus(r.status as string),
          })
          map.set(sid, arr)
        }
        if (rows.length < pageSize) break
      }
      return map
    },
  })
}

export function useCreateServiceMeeting() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (m: {
      studentId: string
      meetingDate?: string
      meetingType?: string
      meetingMode?: string
      consultantId?: string
      summary?: string
      prepUrl?: string
      reportStatus?: ServiceReportStatus
      reportUrl?: string
      reportDate?: string
      nextMeetingDate?: string
      status?: MeetingStatus
      cancellationReason?: string | null
      cancelledBy?: MeetingCancelledBy | null
      rescheduledTo?: string | null
      createdBy?: string
    }) => {
      const insertRow: Record<string, unknown> = {
        student_id: m.studentId,
        meeting_date: m.meetingDate || null,
        meeting_type: m.meetingType,
        meeting_mode: m.meetingMode || null,
        consultant_id: m.consultantId || null,
        summary: m.summary,
        prep_url: m.prepUrl,
        report_status: m.reportStatus || 'none',
        report_url: m.reportUrl,
        report_date: m.reportDate || null,
        status: m.status || 'held',
        cancellation_reason: m.cancellationReason || null,
        cancelled_by: m.cancelledBy || null,
        rescheduled_to: m.rescheduledTo || null,
        created_by: m.createdBy || null,
      }
      // 값 있을 때만 참조 (next_meeting_date 마이그레이션 전 저장이 깨지지 않게)
      if (m.nextMeetingDate) insertRow.next_meeting_date = m.nextMeetingDate
      const { data, error } = await supabase.from('service_meetings').insert(insertRow).select().single()
      if (error) throw error
      return mapMeeting(data as Record<string, unknown>)
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['service_meetings', v.studentId] })
      qc.invalidateQueries({ queryKey: ['dashboard_meetings'] })
      qc.invalidateQueries({ queryKey: ['student_status_missing_reports'] })
    },
  })
}

export function useUpdateServiceMeeting() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: {
      id: string
      studentId: string
      meetingDate?: string | null
      meetingType?: string
      meetingMode?: string
      consultantId?: string | null
      summary?: string
      prepUrl?: string
      reportStatus?: ServiceReportStatus
      reportUrl?: string
      reportDate?: string | null
      nextMeetingDate?: string | null
      status?: MeetingStatus
      cancellationReason?: string | null
      cancelledBy?: MeetingCancelledBy | null
      rescheduledTo?: string | null
    }) => {
      const { id, studentId: _s, ...rest } = payload
      const update: Record<string, unknown> = {}
      if (rest.meetingDate !== undefined) update.meeting_date = rest.meetingDate
      if (rest.meetingType !== undefined) update.meeting_type = rest.meetingType
      if (rest.meetingMode !== undefined) update.meeting_mode = rest.meetingMode || null
      if (rest.consultantId !== undefined) update.consultant_id = rest.consultantId
      if (rest.summary !== undefined) update.summary = rest.summary
      if (rest.prepUrl !== undefined) update.prep_url = rest.prepUrl
      if (rest.reportStatus !== undefined) update.report_status = rest.reportStatus
      if (rest.reportUrl !== undefined) update.report_url = rest.reportUrl
      if (rest.reportDate !== undefined) update.report_date = rest.reportDate
      if (rest.nextMeetingDate !== undefined) update.next_meeting_date = rest.nextMeetingDate || null
      if (rest.status !== undefined) update.status = rest.status
      if (rest.cancellationReason !== undefined) update.cancellation_reason = rest.cancellationReason
      if (rest.cancelledBy !== undefined) update.cancelled_by = rest.cancelledBy
      if (rest.rescheduledTo !== undefined) update.rescheduled_to = rest.rescheduledTo
      const { error } = await supabase.from('service_meetings').update(update).eq('id', id)
      if (error) throw error
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['service_meetings', v.studentId] })
      qc.invalidateQueries({ queryKey: ['dashboard_meetings'] })
      qc.invalidateQueries({ queryKey: ['student_status_missing_reports'] })
    },
  })
}

export function useDeleteServiceMeeting() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id }: { id: string; studentId: string }) => {
      const { error } = await supabase.from('service_meetings').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['service_meetings', v.studentId] })
      qc.invalidateQueries({ queryKey: ['dashboard_meetings'] })
      qc.invalidateQueries({ queryKey: ['student_status_missing_reports'] })
    },
  })
}

// ─── Diary ───
export function useServiceDiary(studentId?: string) {
  return useQuery({
    queryKey: ['service_diary', studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('service_diary')
        .select('*')
        .eq('student_id', studentId as string)
        .order('entry_date', { ascending: false, nullsFirst: false })
      if (error) throw error
      return (data || []).map(mapDiary)
    },
  })
}

export function useCreateServiceDiary() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (d: {
      studentId: string
      entryDate?: string
      prepUrl?: string
      summaryUrl?: string
      agendaItems?: string
      meetingSummary?: string
      extracurricularNotes?: string
      identityNarrativeNotes?: string
      questionsConcerns?: string
      nextMeetingAgenda?: string
      nextMeetingDate?: string
      followUpCommitments?: string
      assignments?: string
      criticalDates?: string
      criticalIssue?: string
      authorId?: string
      createdBy?: string
    }) => {
      const { data, error } = await supabase.from('service_diary').insert({
        student_id: d.studentId,
        entry_date: d.entryDate || null,
        prep_url: d.prepUrl,
        summary_url: d.summaryUrl,
        agenda_items: d.agendaItems,
        meeting_summary: d.meetingSummary,
        extracurricular_notes: d.extracurricularNotes,
        identity_narrative_notes: d.identityNarrativeNotes,
        questions_concerns: d.questionsConcerns,
        next_meeting_agenda: d.nextMeetingAgenda,
        next_meeting_date: d.nextMeetingDate || null,
        follow_up_commitments: d.followUpCommitments,
        assignments: d.assignments,
        critical_dates: d.criticalDates,
        critical_issue: d.criticalIssue,
        author_id: d.authorId || null,
        created_by: d.createdBy || null,
      }).select().single()
      if (error) throw error
      return mapDiary(data as Record<string, unknown>)
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['service_diary', v.studentId] }),
  })
}

export function useUpdateServiceDiary() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: {
      id: string
      studentId: string
      entryDate?: string | null
      prepUrl?: string
      summaryUrl?: string
      agendaItems?: string
      meetingSummary?: string
      extracurricularNotes?: string
      identityNarrativeNotes?: string
      questionsConcerns?: string
      nextMeetingAgenda?: string
      nextMeetingDate?: string
      followUpCommitments?: string
      assignments?: string
      criticalDates?: string
      criticalIssue?: string
    }) => {
      const { id, studentId: _s, ...rest } = payload
      const update: Record<string, unknown> = {}
      if (rest.entryDate !== undefined) update.entry_date = rest.entryDate
      if (rest.prepUrl !== undefined) update.prep_url = rest.prepUrl
      if (rest.summaryUrl !== undefined) update.summary_url = rest.summaryUrl
      if (rest.agendaItems !== undefined) update.agenda_items = rest.agendaItems
      if (rest.meetingSummary !== undefined) update.meeting_summary = rest.meetingSummary
      if (rest.extracurricularNotes !== undefined) update.extracurricular_notes = rest.extracurricularNotes
      if (rest.identityNarrativeNotes !== undefined) update.identity_narrative_notes = rest.identityNarrativeNotes
      if (rest.questionsConcerns !== undefined) update.questions_concerns = rest.questionsConcerns
      if (rest.nextMeetingAgenda !== undefined) update.next_meeting_agenda = rest.nextMeetingAgenda
      if (rest.nextMeetingDate !== undefined) update.next_meeting_date = rest.nextMeetingDate || null
      if (rest.followUpCommitments !== undefined) update.follow_up_commitments = rest.followUpCommitments
      if (rest.assignments !== undefined) update.assignments = rest.assignments
      if (rest.criticalDates !== undefined) update.critical_dates = rest.criticalDates
      if (rest.criticalIssue !== undefined) update.critical_issue = rest.criticalIssue
      const { error } = await supabase.from('service_diary').update(update).eq('id', id)
      if (error) throw error
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['service_diary', v.studentId] }),
  })
}

export function useDeleteServiceDiary() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id }: { id: string; studentId: string }) => {
      const { error } = await supabase.from('service_diary').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['service_diary', v.studentId] }),
  })
}

/**
 * 미팅일지 한 건을 영어로 번역해 저장한다.
 *
 * 원문 칸은 건드리지 않는다 — 번역은 translations(jsonb) 에만 들어간다.
 * 한 번 번역해 두면 다음 사람은 기다리지도, 다시 비용을 치르지도 않는다.
 */
export function useTranslateDiary() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ entry }: { entry: ServiceDiaryEntry; studentId: string }) => {
      const fields = translatableFields(entry as unknown as Record<string, unknown>)
      if (Object.keys(fields).length === 0) throw new Error('translate.err.noContent')

      const { data, error } = await supabase.functions.invoke('translate-diary', {
        body: { fields, target: 'en' },
      })
      // invoke 는 2xx 가 아니면 본문을 버린다 — 함수가 보낸 진짜 이유를 꺼내 쓴다.
      if (error) throw new Error(await edgeFunctionErrorMessage(error, 'translate.failed'))
      if (!data?.ok) throw new Error(data?.code ? `translate.err.${data.code}` : (data?.error || 'translate.failed'))

      const translations = mergeTranslation(
        entry.translations, 'en',
        data.translation as DiaryFields,
        sourceHash(fields),
        data.model as string | undefined,
      )

      // RLS 로 막히면 0행이 조용히 돌아온다 — select 로 실제로 써졌는지 확인한다.
      const { data: saved, error: saveErr } = await supabase
        .from('service_diary')
        .update({ translations })
        .eq('id', entry.id)
        .select('id')
      if (saveErr) throw saveErr
      if (!saved || saved.length === 0) {
        throw new Error('translate.err.saveDenied')
      }
      return translations
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['service_diary', v.studentId] }),
  })
}

/**
 * 올린 미팅리포트(구글 닥스·드라이브 PDF) 원문을 통째로 영어로 옮겨 저장한다.
 *
 * 원문 링크는 그대로 둔다 — 번역문만 report_translation 에 담는다.
 * 리포트 링크가 바뀌면 그 번역은 뒤처진 것으로 보고 다시 번역한다.
 */
export function useTranslateMeetingReport() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ meeting }: { meeting: ServiceMeeting; studentId: string }) => {
      if (!meeting.reportUrl) throw new Error('translate.err.noReportUrl')

      const { data, error } = await supabase.functions.invoke('translate-diary', {
        body: { url: meeting.reportUrl },
      })
      // invoke 는 2xx 가 아니면 본문을 버린다 — 함수가 보낸 진짜 이유를 꺼내 쓴다.
      if (error) throw new Error(await edgeFunctionErrorMessage(error, 'translate.failed'))
      if (!data?.ok) throw new Error(data?.code ? `translate.err.${data.code}` : (data?.error || 'translate.failed'))

      const translatedText = String(data.translatedText || '')
      const next: NonNullable<ServiceMeeting['reportTranslation']> = {
        ...(meeting.reportTranslation || {}),
        en: {
          text: translatedText,
          sourceUrl: meeting.reportUrl,
          translatedAt: new Date().toISOString(),
          model: data.model as string | undefined,
          truncated: !!data.truncated,
        },
      }

      // RLS 로 막히면 0행이 조용히 돌아온다 — 실제로 써졌는지 확인한다.
      const { data: saved, error: saveErr } = await supabase
        .from('service_meetings')
        .update({ report_translation: next })
        .eq('id', meeting.id)
        .select('id')
      if (saveErr) throw saveErr
      if (!saved || saved.length === 0) {
        throw new Error('translate.err.saveDenied')
      }
      return next.en
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['service_meetings', v.studentId] }),
  })
}
