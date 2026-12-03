// src/aiService.js
// src/aiService.js 상단 부분 수정
const GEMINI_API_KEY = import.meta.env.VITE_GEMINI_API_KEY;
const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';
  
async function callGemini(promptText) {
  if (!GEMINI_API_KEY) {
    throw new Error(
      'VITE_GEMINI_API_KEY가 설정되지 않았습니다. 프로젝트 루트의 .env 파일을 확인해 주세요.'
    );
  }

  const response = await fetch(`${GEMINI_ENDPOINT}?key=${GEMINI_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptText }] }],
      generationConfig: {
        temperature: 0.75,
        maxOutputTokens: 1024,
      },
    }),
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `AI 서버 응답 오류 (${response.status})`);
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('AI로부터 응답 텍스트를 받지 못했습니다.');
  }
  return text.trim();
}

// 1. [서비스 A] AI 레포트 카드 생성 및 피드백 수정
export async function generateReportWithAI({
  child,
  title,
  fact,
  tone,
  learnedRules,
  previousDraft = '',
  feedback = '',
}) {
  const toneGuide =
    tone === 'warm'
      ? '학부모님께 전달하는 따뜻하고 정중하며 신뢰감 있는 알림장/가정통신문 어조 (~했습니다, ~하는 모습을 보였습니다)'
      : tone === 'objective'
      ? '어린이집/유치원 생활기록부 및 관찰일지 평가용 객관적이고 전문적인 서술 어조 (누리과정 발달 영역 연계)'
      : '바쁜 학부모가 스마트폰으로 한눈에 읽기 좋은 3~4문장 내외의 핵심 요약 어조';

  const rulesText =
    learnedRules.length > 0
      ? learnedRules.map((r, i) => `${i + 1}. [${r.category}] ${r.text}`).join('\n')
      : '별도 규칙 없음';

  const notesText =
    child.notes && child.notes.length > 0
      ? child.notes
          .slice(0, 3)
          .map((n) => `- (${n.date}) ${n.text}`)
          .join('\n')
      : '최근 특이 메모 없음';

  const prompt = `당신은 대한민국 유치원·어린이집 보육 교사를 돕는 전문 AI 에디터입니다.
아래 원아 정보와 우리 원 작성 규칙을 정확히 반영하여 학부모/평가용 레포트 카드를 작성해 주세요.

[대상 원아 정보]
- 이름: ${child.name} (${child.age})
- 평소 성격 및 놀이 강점 키워드: ${child.tags.join(', ')}
- 누적 관찰 메모:
${notesText}

[오늘의 활동 및 관찰 팩트]
- 활동명: ${title}
- 핵심 행동: ${fact}

[문체 스타일]
- ${toneGuide}

[우리 원 양식 학습 규칙 (반드시 준수)]
${rulesText}

${
  feedback && previousDraft
    ? `[기존 초안]\n${previousDraft}\n\n[선생님의 즉시 수정 피드백]\n"${feedback}"\n위 기존 초안을 바탕으로 선생님의 피드백 지시사항을 충실히 반영하여 전체 문장을 자연스럽게 다시 작성해 주세요.`
    : '위 정보를 바탕으로 자연스럽고 완성도 높은 레포트 카드 본문만 출력해 주세요. 불필요한 인사말이나 마크다운 기호(** 등)는 쓰지 마세요.'
}`;

  return await callGemini(prompt);
}

// 2. [서비스 B] AI 포트폴리오 성장 스토리 카드 문구 생성 및 피드백 수정
export async function generatePortfolioWithAI({
  child,
  title,
  fact,
  learnedRules,
  previousDraft = '',
  feedback = '',
}) {
  const rulesText =
    learnedRules.length > 0
      ? learnedRules.map((r) => `- ${r.text}`).join('\n')
      : '따뜻하고 긍정적인 성장 중심 서술';

  const prompt = `당신은 유치원·어린이집 아이의 성장 앨범(포트폴리오 카드뉴스)에 들어갈 감성적이고 교육적인 캡션을 작성하는 전문가입니다.
사진 옆에 배치될 3~5문장 분량의 세련된 성장 스토리 문구를 작성해 주세요.

[원아 정보]
- 이름: ${child.name} (${child.age})
- 강점 태그: ${child.tags.join(', ')}

[포트폴리오 주제 및 활동 팩트]
- 제목: ${title}
- 활동 스토리: ${fact}

[우리 원 가이드라인]
${rulesText}

${
  feedback && previousDraft
    ? `[기존 문구]\n${previousDraft}\n\n[선생님 피드백]\n"${feedback}"\n기존 문구를 바탕으로 선생님의 피드백을 자연스럽게 반영해 재작성해 주세요.`
    : '카드뉴스 디자인에 바로 들어갈 깔끔한 본문 텍스트만 출력해 주세요. 마크다운(** 등)이나 제목 반복은 제외하세요.'
}`;

  return await callGemini(prompt);
}

// 3. 우리 원 양식 문서 텍스트 AI 요약 규칙 추출기
export async function extractRulesFromTextWithAI(fileName, rawText) {
  const prompt = `다음은 유치원/어린이집에서 기존에 작성한 레포트 카드 또는 관찰일지 문서('${fileName}')의 내용입니다.
이 문서의 문체, 어미, 문단 구성, 강조하는 발달 영역, 금지할 표현 등을 분석하여 AI가 앞으로 레포트를 쓸 때 지켜야 할 핵심 규칙 3가지를 추출해 주세요.

[문서 내용]
${rawText.slice(0, 4000)}

반드시 아래 JSON 배열 형식으로만 응답해 주세요 (다른 설명이나 코드블록 마크다운 없이 순수 JSON만 출력):
[
  {"category": "문체 및 어조", "text": "추출한 규칙 내용 1"},
  {"category": "내용 구성", "text": "추출한 규칙 내용 2"},
  {"category": "표현 강조", "text": "추출한 규칙 내용 3"}
]`;

  const result = await callGemini(prompt);
  const cleaned = result.replace(/```json|```/g, '').trim();
  return JSON.parse(cleaned);
}