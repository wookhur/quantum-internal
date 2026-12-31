import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { supabase } from '@/lib/supabase'
import type { ServiceMeeting, ServiceReportStatus, ServiceFollowup } from '@/types'

export interface DashboardMeeting extends ServiceMeeting {
  studentName: string
  studentSchool?: string
  studentGrade?: string
  studentConsultant?: string
}

export interface DashboardFollowup extends ServiceFollowup {
  studentName: string
  studentConsultant?: string
}

/** Lightweight fetch of every service meeting's date + status + student, for metrics. */
export function useServiceMeetingCounts() {
  return useQuery({
    queryKey: ['service_meeting_counts'],
    queryFn: async () => {
      const PAGE = 1000
      let from = 0
      const rows: { studentId: string | null; meetingDate: string | null; status: string }[] = []
      while (true) {
        const { data, error } = await supabase
          .from('service_meetings')
          .select('student_id, meeting_date, status')
          .range(from, from + PAGE - 1)
        if (error) throw error
        const batch = (data || []) as Record<string, unknown>[]
        rows.push(...batch.map(r => ({
          studentId: (r.student_id as string) || null,
          meetingDate: (r.meeting_date as string) || null,
          status: (r.status as string) || 'held',
        })))
        if (batch.length < PAGE) break
        from += PAGE
      }
      return rows
    },
  })
}

export function useAllServiceMeetings(startDate: string, endDate: string) {
  return useQuery({
    queryKey: ['dashboard_meetings', startDate, endDate],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('service_meetings')
        .select('*, service_students!inner(name, school, grade, assigned_consultant)')
        .gte('meeting_date', startDate)
        .lte('meeting_date', endDate)
        .order('meeting_date', { ascending: true })
      if (error) throw error
      return (data || []).map((row: Record<string, unknown>) => {
        const s = row.service_students as Record<string, unknown>
        return {
          id: row.id as string,
          studentId: row.student_id as string,
          meetingDate: (row.meeting_date as string) || undefined,
          meetingType: (row.meeting_type as string) || undefined,
          consultantId: (row.consultant_id as string) || undefined,
          summary: (row.summary as string) || undefined,
          prepUrl: (row.prep_url as string) || undefined,
          reportStatus: row.report_status as ServiceReportStatus,
          reportUrl: (row.report_url as string) || undefined,
          reportDate: (row.report_date as string) || undefined,
          status: (row.status as ServiceMeeting['status']) || 'held',
          cancellationReason: (row.cancellation_reason as string) || undefined,
          cancelledBy: (row.cancelled_by as ServiceMeeting['cancelledBy']) || undefined,
          rescheduledTo: (row.rescheduled_to as string) || undefined,
          createdBy: (row.created_by as string) || undefined,
          createdAt: row.created_at as string,
          updatedAt: row.updated_at as string,
          studentName: (s?.name as string) || '',
          studentSchool: (s?.school as string) || undefined,
          studentGrade: (s?.grade as string) || undefined,
          studentConsultant: (s?.assigned_consultant as string) || undefined,
        } as DashboardMeeting
      })
    },
  })
}

export function useAllServiceFollowupsDue(startDate: string, endDate: string) {
  return useQuery({
    queryKey: ['dashboard_followups', startDate, endDate],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('service_followups')
        .select('*, service_students!inner(name, assigned_consultant)')
        .gte('due_date', startDate)
        .lte('due_date', endDate)
        .eq('done', false)
        .order('due_date', { ascending: true })
      if (error) throw error
      return (data || []).map((row: Record<string, unknown>) => {
        const s = row.service_students as Record<string, unknown>
        return {
          id: row.id as string,
          studentId: row.student_id as string,
          diaryId: (row.diary_id as string) || undefined,
          text: row.text as string,
          done: row.done as boolean,
          doneAt: (row.done_at as string) || undefined,
          dueDate: (row.due_date as string) || undefined,
          createdBy: (row.created_by as string) || undefined,
          createdAt: row.created_at as string,
          updatedAt: row.updated_at as string,
          studentName: (s?.name as string) || '',
          studentConsultant: (s?.assigned_consultant as string) || undefined,
        } as DashboardFollowup
      })
    },
  })
}

/** 미완료(done=false) follow-up 전체 — 대시보드에서 완료될 때까지 계속 표시. */
export function useOpenServiceFollowups() {
  return useQuery({
    queryKey: ['dashboard_open_followups'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('service_followups')
        .select('*, service_students!inner(name, assigned_consultant)')
        .eq('done', false)
        .order('due_date', { ascending: true, nullsFirst: false })
      if (error) throw error
      return (data || []).map((row: Record<string, unknown>) => {
        const s = row.service_students as Record<string, unknown>
        return {
          id: row.id as string,
          studentId: row.student_id as string,
          diaryId: (row.diary_id as string) || undefined,
          text: row.text as string,
          done: row.done as boolean,
          doneAt: (row.done_at as string) || undefined,
          dueDate: (row.due_date as string) || undefined,
          createdBy: (row.created_by as string) || undefined,
          createdAt: row.created_at as string,
          updatedAt: row.updated_at as string,
          studentName: (s?.name as string) || '',
          studentConsultant: (s?.assigned_consultant as string) || undefined,
        } as DashboardFollowup
      })
    },
  })
}

/** All follow-ups (done or not) due within the range — for QC completion rates. */
export function useAllServiceFollowupsInRange(startDate: string, endDate: string) {
  return useQuery({
    queryKey: ['dashboard_followups_all', startDate, endDate],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('service_followups')
        .select('*, service_students!inner(name, assigned_consultant)')
        .gte('due_date', startDate)
        .lte('due_date', endDate)
        .order('due_date', { ascending: true })
      if (error) throw error
      return (data || []).map((row: Record<string, unknown>) => {
        const s = row.service_students as Record<string, unknown>
        return {
          id: row.id as string,
          studentId: row.student_id as string,
          diaryId: (row.diary_id as string) || undefined,
          text: row.text as string,
          done: row.done as boolean,
          doneAt: (row.done_at as string) || undefined,
          dueDate: (row.due_date as string) || undefined,
          createdBy: (row.created_by as string) || undefined,
          createdAt: row.created_at as string,
          updatedAt: row.updated_at as string,
          studentName: (s?.name as string) || '',
          studentConsultant: (s?.assigned_consultant as string) || undefined,
        } as DashboardFollowup
      })
    },
  })
}

export interface DashboardDiary {
  id: string
  studentId: string
  entryDate?: string
  studentName: string
  studentConsultant?: string
  meetingSummary?: string
  criticalIssue?: string
  followUpCommitments?: string
}

/** Diary entries within a date range, with student + consultant — for the QC report. */
export function useAllServiceDiaryInRange(startDate: string, endDate: string) {
  return useQuery({
    queryKey: ['dashboard_diary', startDate, endDate],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('service_diary')
        .select('id, student_id, entry_date, meeting_summary, critical_issue, follow_up_commitments, service_students!inner(name, assigned_consultant)')
        .gte('entry_date', startDate)
        .lte('entry_date', endDate)
        .order('entry_date', { ascending: false })
      if (error) throw error
      return (data || []).map((row: Record<string, unknown>) => {
        const s = row.service_students as Record<string, unknown>
        return {
          id: row.id as string,
          studentId: row.student_id as string,
          entryDate: (row.entry_date as string) || undefined,
          studentName: (s?.name as string) || '',
          studentConsultant: (s?.assigned_consultant as string) || undefined,
          meetingSummary: (row.meeting_summary as string) || undefined,
          criticalIssue: (row.critical_issue as string) || undefined,
          followUpCommitments: (row.follow_up_commitments as string) || undefined,
        } as DashboardDiary
      })
    },
  })
}

export interface BirthdayPerson {
  name: string
  mmdd: string   // 'MM-DD'
}

/** Employee birthdays (from employee_info), as MM-DD for recurring display. */
export function useEmployeeBirthdays() {
  return useQuery({
    queryKey: ['dashboard_employee_birthdays'],
    queryFn: async () => {
      const [info, profiles] = await Promise.all([
        supabase.from('employee_info').select('profile_id, birth_date').not('birth_date', 'is', null),
        supabase.from('profiles').select('id, name'),
      ])
      if (info.error || profiles.error) return []
      const nameById = new Map<string, string>()
      ;(profiles.data || []).forEach((p: Record<string, unknown>) => nameById.set(p.id as string, p.name as string))
      const out: BirthdayPerson[] = []
      ;(info.data || []).forEach((r: Record<string, unknown>) => {
        const bd = r.birth_date as string | null
        const name = nameById.get(r.profile_id as string)
        if (!bd || bd.length < 10 || !name) return
        out.push({ name, mmdd: bd.slice(5, 10) })
      })
      return out
    },
  })
}

export interface MissingReportMeeting {
  date?: string
  type?: string
}

export interface StudentStatusFlags {
  missingReports: Set<string>
  pendingFollowups: Set<string>
  /** Per student, the meetings (last 30d) whose summary report is not submitted. */
  missingReportDetails: Map<string, MissingReportMeeting[]>
}

export function useStudentStatusFlags() {
  const thirtyDaysAgo = useMemo(() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    return d.toISOString().slice(0, 10)
  }, [])
  // 미팅리포트 모래시계 리마인드: 미팅 후 24시간(=다음날)까지는 유예, 그 뒤 리포트 미제출이면 표시.
  const oneDayAgo = useMemo(() => {
    const d = new Date()
    d.setDate(d.getDate() - 1)
    return d.toISOString().slice(0, 10)
  }, [])
  // follow-up 경고는 미팅리포트(리포트일=entry_date, 없으면 생성일) 기준 7일 경과 후부터 표시.
  // 미팅 직후 바로 완료할 수 없는 현실을 고려한 리마인드 유예 기간.
  const sevenDaysAgo = useMemo(() => {
    const d = new Date()
    d.setDate(d.getDate() - 7)
    return d.toISOString().slice(0, 10)
  }, [])

  const { data: missingReportRows = [] } = useQuery({
    queryKey: ['student_status_missing_reports', thirtyDaysAgo, oneDayAgo],
    refetchInterval: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('service_meetings')
        .select('student_id, meeting_date, meeting_type')
        .neq('report_status', 'submitted')
        .is('report_url', null)
        // 노쇼는 학생 사정이라 미팅 일지를 요구하지 않는다 (status 는 NOT NULL 이라 neq 로 안전)
        .neq('status', 'no_show')
        // 유형으로 거르지 않는다 — 모든 미팅은 리포트를 올려야 한다. 종전에는
        // Regular 만 봐서 1st~5th·Special·Complain 미팅은 리포트를 안 올려도
        // 아무 표시가 없었다. 노쇼 제외와 최근 30일 조건은 그대로다.
        .lte('meeting_date', oneDayAgo)     // 미팅 후 24시간(다음날)부터 리마인드
        .gte('meeting_date', thirtyDaysAgo)
      if (error) return []
      return (data || []) as Record<string, unknown>[]
    },
  })

  const { data: pendingFollowupIds = [] } = useQuery({
    queryKey: ['student_status_pending_followups', sevenDaysAgo],
    refetchInterval: 5 * 60 * 1000,
    queryFn: async () => {
      // Only follow-up commitments count toward the warning — assignments are
      // student tasks (no completion toggle) and must not keep the flag red.
      // 리포트일(연결된 service_diaries.entry_date, 없으면 followup 생성일)이
      // 7일 이상 지난 미완료 항목만 경고 대상. (미팅 직후 유예)
      const { data, error } = await supabase
        .from('service_followups')
        .select('student_id, created_at, service_diaries(entry_date)')
        .eq('done', false)
        .or('category.is.null,category.eq.followup')
      if (error) return []
      return (data || [])
        .filter((r: Record<string, unknown>) => {
          const diary = r.service_diaries as { entry_date?: string } | null
          const refDate = diary?.entry_date || (r.created_at ? String(r.created_at).slice(0, 10) : '')
          return refDate !== '' && refDate <= sevenDaysAgo
        })
        .map((r: Record<string, unknown>) => r.student_id as string)
    },
  })

  return useMemo<StudentStatusFlags>(() => {
    const missingReports = new Set<string>()
    const missingReportDetails = new Map<string, MissingReportMeeting[]>()
    for (const r of missingReportRows) {
      const sid = r.student_id as string
      if (!sid) continue
      missingReports.add(sid)
      const arr = missingReportDetails.get(sid) || []
      arr.push({ date: (r.meeting_date as string) || undefined, type: (r.meeting_type as string) || undefined })
      missingReportDetails.set(sid, arr)
    }
    return {
      missingReports,
      pendingFollowups: new Set(pendingFollowupIds),
      missingReportDetails,
    }
  }, [missingReportRows, pendingFollowupIds])
}
