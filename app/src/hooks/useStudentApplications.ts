import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
// 집계 자체는 순수 함수라 lib 에 둔다. 여기서 다시 내보내는 건 부르는 쪽이
// '원서 관련은 이 파일' 로 알고 쓰고 있어서다.
export { tallyApplications, ADMITTED_STATUS, REJECTED_STATUS, WAITLIST_STATUS } from '@/lib/applicationTally'
export type { AppTally } from '@/lib/applicationTally'

// 원서 지원상태 · 지원유형 옵션 (드롭다운)
//
// Deferred — 얼리에서 합·불이 안 나고 정시로 넘어간 것. 합격도 불합격도 아니고
// 대기(WL)와도 다르다(WL 은 결과가 난 뒤 자리를 기다리는 것). 결과 나온 원서로
// 안 센다 — 섞으면 합격률 분모가 부풀어 실제보다 낮게 나온다.
//
// UC — 캘리포니아 주립대 공동지원. 마감·전형이 따로 돌아 ED/EA 중 어디에도 안 들어간다.
export const APPLICATION_STATUSES = ['준비중', '제출완료', '합격', '불합격', '대기(WL)', 'Deferred', '지원안함'] as const
export const APPLICATION_TYPES = ['ED', 'ED2', 'EA', 'REA', 'RD', 'Rolling', 'UC'] as const

export interface StudentApplication {
  id: string
  studentId: string
  university?: string
  status?: string
  appType?: string
  deadline?: string
  /**
   * 이 학교 에세이를 맡은 사람.
   *
   * 한 학생의 원서를 여러 에디터가 나눠 맡는 일이 흔하다 — 종전에는 적을 데가
   * 없어 대학명 칸에 'Rutgers w/t Evelyn' 처럼 섞여 들어갔고, 그러면 학교별
   * 통계가 안 나오고 누구에게 얼마를 줘야 하는지도 안 보였다.
   * 비어 있으면 학생정보의 에세이에디터가 맡은 것으로 본다.
   */
  essayEditor?: string
  /**
   * 이 학교에 쓴 지망 전공 1·2·3.
   *
   * 학교마다 다르게 쓴다 — 같은 학생이 A 대학엔 CS, B 대학엔 Applied Math 로 넣는다.
   * 학생정보에 한 벌만 적어 두면 어느 학교에 뭘 썼는지 되짚을 수 없어 학교별로 둔다.
   */
  major1?: string
  major2?: string
  major3?: string
  sortOrder: number
}

function mapApp(r: Record<string, unknown>): StudentApplication {
  return {
    id: r.id as string,
    studentId: r.student_id as string,
    university: (r.university as string) || undefined,
    status: (r.status as string) || undefined,
    appType: (r.app_type as string) || undefined,
    deadline: (r.deadline as string) || undefined,
    essayEditor: (r.essay_editor as string) || undefined,
    major1: (r.major1 as string) || undefined,
    major2: (r.major2 as string) || undefined,
    major3: (r.major3 as string) || undefined,
    sortOrder: (r.sort_order as number) ?? 0,
  }
}

export function useStudentApplications(studentId?: string) {
  return useQuery({
    queryKey: ['student_applications', studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('student_applications')
        .select('*')
        .eq('student_id', studentId as string)
        .order('sort_order', { ascending: true })
      if (error) throw error
      return (data || []).map(r => mapApp(r as Record<string, unknown>))
    },
  })
}

/**
 * 모든 학생의 원서를 한 번에.
 *
 * 목록에서 학생마다 따로 불러오면 쉰 번 넘게 왕복한다. 목록은 '몇 개 썼고 몇 개
 * 붙었나' 만 필요하므로 한 번 받아 학생별로 나눈다.
 */
export function useAllStudentApplications(enabled = true) {
  return useQuery({
    queryKey: ['student_applications', 'all'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('student_applications')
        .select('*')
        .order('sort_order', { ascending: true })
      if (error) throw error
      const rows = (data || []).map(r => mapApp(r as Record<string, unknown>))
      const byStudent = new Map<string, StudentApplication[]>()
      for (const a of rows) {
        const list = byStudent.get(a.studentId)
        if (list) list.push(a)
        else byStudent.set(a.studentId, [a])
      }
      return byStudent
    },
  })
}

export function useUpsertStudentApplication() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: Partial<StudentApplication> & { studentId: string; id?: string }) => {
      const row: Record<string, unknown> = {
        student_id: a.studentId,
        university: a.university ?? null,
        status: a.status ?? null,
        app_type: a.appType ?? null,
        deadline: a.deadline || null,
        essay_editor: a.essayEditor || null,
        major1: a.major1 || null,
        major2: a.major2 || null,
        major3: a.major3 || null,
        sort_order: a.sortOrder ?? 0,
        updated_at: new Date().toISOString(),
      }
      if (a.id) {
        const { error } = await supabase.from('student_applications').update(row).eq('id', a.id)
        if (error) throw error
      } else {
        const { data, error } = await supabase.from('student_applications').insert(row).select('id').single()
        if (error) throw error
        return (data as { id: string }).id
      }
    },
    // 'all'(목록 요약)까지 함께 되살린다 — 학생별 키만 지우면 목록 숫자가 그대로 남는다
    onSuccess: () => qc.invalidateQueries({ queryKey: ['student_applications'] }),
  })
}

export function useDeleteStudentApplication() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id }: { id: string; studentId: string }) => {
      const { error } = await supabase.from('student_applications').delete().eq('id', id)
      if (error) throw error
    },
    // 'all'(목록 요약)까지 함께 되살린다 — 학생별 키만 지우면 목록 숫자가 그대로 남는다
    onSuccess: () => qc.invalidateQueries({ queryKey: ['student_applications'] }),
  })
}
