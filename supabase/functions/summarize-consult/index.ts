// Supabase Edge Function: summarize-consult
//
// 계약 후 상담 전사본을 Point / Concerns / Solutions / Follow-up 으로 정리한다.
// 응답: { point, concerns, solutions, followUp }
//
// 화면(usePostContractConsults.useSummarizeConsult)은 이 함수를 부르고 있었는데
// 함수가 없었다. 그래서 '전사본 올려 자동 요약' 은 늘 non-2xx 로 떨어졌다.
//
// 오류는 반드시 '왜 안 됐는지'를 본문에 담아 돌려준다. supabase-js 는 non-2xx 일 때
// 본문을 숨기고 'Edge Function returned a non-2xx status code' 만 보여 주므로,
// 사람이 고칠 수 있는 사유(키 없음·크레딧 부족·전사본 비었음)는 200 으로 내려
// 화면이 그대로 읽게 한다.

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY')

/** 전사본이 길면 뒤쪽(최근 대화)을 남긴다 — 결론과 약속은 뒤에 있다. */
const MAX_CHARS = 120_000

const SYSTEM_PROMPT = `당신은 미국/영국 대학 입시 컨설팅 회사의 '계약 후 학부모 상담' 기록을 정리하는 전문가입니다.
주어진 상담 전사본(또는 메모)을 읽고 아래 4개 항목으로 정리하여 JSON으로 반환하세요.

필드(정확히 이 key로):
- point: (Point) 이번 상담의 핵심 — 무엇을 이야기하려고 만났고 무엇이 정해졌는지. 3~6문장.
- concerns: (Concerns) 학부모·학생이 드러낸 걱정, 불만, 리스크. 말한 그대로의 결에 가깝게 적되 간결하게. 항목이 여럿이면 줄바꿈(\\n)으로 구분.
- solutions: (Solutions) 그 걱정에 대해 제시한 답·대안·설명. 항목이 여럿이면 줄바꿈(\\n)으로 구분.
- followUp: (Follow-up) 우리 쪽이 하기로 약속한 것과 기한. 누가·무엇을·언제까지가 드러나게. 항목이 여럿이면 줄바꿈(\\n)으로 구분.

규칙:
1. 반드시 유효한 JSON만 반환하세요. 다른 텍스트·설명·코드블록 표시를 붙이지 마세요.
2. 전사본에 없는 내용을 지어내지 마세요. 해당 내용이 없으면 빈 문자열("")로 두세요.
3. 특히 followUp 은 실제로 약속한 것만 적으세요. 추측으로 할 일을 만들지 마세요.
4. 원문 언어(한국어/영어)를 유지하되 간결하게 정리하세요.
5. 화자 이름이 있으면 누가 한 말인지 구분해서 읽되, 결과에는 이름을 남발하지 마세요.`

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const EMPTY = { point: '', concerns: '', solutions: '', followUp: '' }

/** Claude 가 보낸 오류를 운영자가 읽고 고칠 수 있는 한국어로. */
function readableApiError(status: number, body: string): string {
  let type = ''
  let message = ''
  try {
    const e = JSON.parse(body)
    type = e?.error?.type || ''
    message = e?.error?.message || ''
  } catch {
    message = body.slice(0, 300)
  }
  if (status === 401 || type === 'authentication_error') {
    return 'Claude API 키가 잘못되었습니다. Supabase 대시보드 → Edge Functions → Secrets 의 ANTHROPIC_API_KEY 를 확인해 주세요.'
  }
  if (status === 400 && /credit balance is too low/i.test(message)) {
    return 'Claude API 크레딧이 없습니다. console.anthropic.com 에서 크레딧을 충전하면 바로 됩니다.'
  }
  if (status === 429 || type === 'rate_limit_error') {
    return 'Claude API 호출이 잠시 몰렸습니다. 1~2분 뒤에 다시 눌러 주세요.'
  }
  if (status >= 500) {
    return `Claude API 쪽 오류입니다 (${status}). 잠시 뒤 다시 시도해 주세요.`
  }
  return `Claude API 오류 (${status}): ${message || body.slice(0, 200)}`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  // 사람이 고칠 수 있는 사유는 200 으로 내린다 — non-2xx 면 화면에 사유가 안 보인다
  const fail = (error: string) => json({ ...EMPTY, error })

  try {
    if (!ANTHROPIC_API_KEY) {
      return fail('ANTHROPIC_API_KEY 가 설정되어 있지 않습니다. Supabase 대시보드 → Edge Functions → Secrets 에 넣어 주세요.')
    }

    let body: { text?: string; studentName?: string; parentName?: string }
    try {
      body = await req.json()
    } catch {
      return fail('요청 본문을 읽지 못했습니다.')
    }

    const text = (body.text || '').trim()
    if (!text) return fail('전사본이 비어 있습니다. 파일에서 글자를 못 읽었을 수 있습니다 — 본문을 직접 붙여넣어 보세요.')
    if (text.length < 40) return fail('전사본이 너무 짧아 요약할 내용이 없습니다.')

    const who = [
      body.studentName ? `학생: ${body.studentName}` : '',
      body.parentName ? `학부모: ${body.parentName}` : '',
    ].filter(Boolean).join(' / ')

    const prompt = [
      who ? `${who}\n` : '',
      '다음은 계약 후 학부모 상담의 전사본입니다. 4개 항목으로 정리해 주세요.\n\n',
      text.slice(-MAX_CHARS),
    ].join('')

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-5',
        max_tokens: 4096,
        thinking: { type: 'disabled' },
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      }),
    })

    if (!response.ok) {
      return fail(readableApiError(response.status, await response.text()))
    }

    const result = await response.json()
    const content = result.content?.[0]?.text || '{}'
    let jsonStr = content.trim()
    if (jsonStr.startsWith('```')) jsonStr = jsonStr.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')

    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(jsonStr)
    } catch {
      // JSON 이 아니면 통째로 Point 에 넣는다 — 사람이 보고 고치는 편이 빈 화면보다 낫다
      return json({ ...EMPTY, point: String(content).slice(0, 2000) })
    }

    const out = { ...EMPTY }
    for (const k of Object.keys(EMPTY) as (keyof typeof EMPTY)[]) {
      const v = parsed[k]
      out[k] = typeof v === 'string' ? v : (v == null ? '' : String(v))
    }
    return json(out)
  } catch (error) {
    return fail((error as Error)?.message || '알 수 없는 오류가 발생했습니다.')
  }
})
