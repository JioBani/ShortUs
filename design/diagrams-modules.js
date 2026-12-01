// modules.md 의 flowchart 를 React 로 그리기 위한 데이터. 원본은 md 이고, 라벨이 다르면 build.py 가 실패한다.
// 형식은 diagrams_check.py 첫 설명 참고. `window.DIAGRAMS =` 뒤는 엄격한 JSON 이어야 한다. 고친 뒤 `python build.py modules.md`.
// §2 sequenceDiagram 은 mermaid 로 그리므로 여기에 없다.
window.DIAGRAMS = {
  "s1": {
    "width": 1040, "minScale": 0.6, "height": 880, "iconSize": 48,
    "caption": "C4 Level 3 · 판정 서버 Component",
    "legend": [{"text": "상자 = 처리 계층 · 원통 = 저장소 · 화살표 = 호출 방향 · 화살표 글자 = 넘기는 데이터", "plain": true}],
    "clusters": [
      {"id": "SRV", "label": "판정 서버 (NestJS)", "x": 20, "y": 100, "w": 970, "h": 620, "members": ["CTL", "JOB", "SHS", "JDG", "LLS", "RJ", "RE", "RP", "RL"]}
    ],
    "nodes": [
      {"id": "DASH", "label": "중간 서버 · 대시보드", "icon": "browser", "x": 400, "y": 0, "w": 200},
      {"id": "CTL", "label": "Controller<br/>jobs · evaluations · health · settings", "x": 360, "y": 140, "w": 280, "h": 60},
      {"id": "JOB", "label": "JobService<br/>작업 생성 · 실행 · 조회", "x": 380, "y": 250, "w": 240, "h": 60},
      {"id": "SHS", "label": "ShortusService<br/>대본 생성 · 조회 · 쿼터 · 키", "x": 40, "y": 380, "w": 205, "h": 60},
      {"id": "JDG", "label": "JudgeService<br/>검사 실행 · 결정", "x": 640, "y": 380, "w": 180, "h": 60},
      {"id": "LLS", "label": "LlmService<br/>공급자 선택 · 실행 제한", "x": 785, "y": 495, "w": 190, "h": 60},
      {"id": "RJ", "label": "JobRepository<br/>evaluation_job<br/>source_document<br/>script_snapshot", "x": 255, "y": 610, "w": 170, "h": 90},
      {"id": "RE", "label": "EvaluationRepository<br/>evaluation<br/>check_result", "x": 440, "y": 610, "w": 170, "h": 90},
      {"id": "RP", "label": "PolicyVersionRepository<br/>policy_version", "x": 618, "y": 610, "w": 172, "h": 90},
      {"id": "RL", "label": "LlmCallRepository<br/>llm_call", "x": 798, "y": 610, "w": 138, "h": 90},
      {"id": "SH", "label": "쇼더스 API", "icon": "api-cloud", "x": 62, "y": 800, "w": 160},
      {"id": "DB", "label": "PostgreSQL", "kind": "cylinder", "x": 290, "y": 800, "w": 560, "h": 72},
      {"id": "CLI", "label": "Claude Code · Codex CLI", "icons": ["claude", "openai"], "x": 865, "y": 800, "w": 160}
    ],
    "edges": [
      {"from": "DASH", "to": "CTL", "label": "HTTP 요청", "points": [[500, 75], [500, 140]], "labelAt": [500, 116]},
      {"from": "CTL", "to": "JOB", "label": "요청 DTO", "points": [[500, 200], [500, 250]], "labelAt": [500, 224]},
      {"from": "JOB", "to": "SHS", "label": "원문 · 대본 ID", "points": [[380, 280], [142, 280], [142, 380]], "labelAt": [260, 280]},
      {"from": "JOB", "to": "JDG", "label": "JudgeInput", "points": [[620, 280], [730, 280], [730, 380]], "labelAt": [730, 330]},
      {"from": "JOB", "to": "RJ", "label": "작업 · 원문 · 대본", "points": [[400, 310], [400, 610]], "labelAt": [390, 470]},
      {"from": "JOB", "to": "RE", "label": "판정 · 항목 결과", "points": [[525, 310], [525, 610]], "labelAt": [525, 530]},
      {"from": "JDG", "to": "LLS", "label": "프롬프트 + 스키마", "points": [[820, 410], [880, 410], [880, 495]], "labelAt": [885, 456]},
      {"from": "JDG", "to": "RP", "label": "정책", "points": [[697, 440], [697, 610]], "labelAt": [697, 530]},
      {"from": "LLS", "to": "RL", "label": "호출 기록", "points": [[845, 555], [845, 610]], "labelAt": [845, 582]},
      {"from": "RJ", "to": "DB", "label": "SQL", "points": [[340, 700], [340, 806]], "labelAt": [340, 758]},
      {"from": "RE", "to": "DB", "label": "SQL", "points": [[525, 700], [525, 803]], "labelAt": [525, 758]},
      {"from": "RP", "to": "DB", "label": "SQL", "points": [[697, 700], [697, 803]], "labelAt": [697, 758]},
      {"from": "RL", "to": "DB", "label": "SQL", "points": [[825, 700], [825, 808]], "labelAt": [825, 758]},
      {"from": "SHS", "to": "SH", "label": "HTTPS", "points": [[142, 440], [142, 797]], "labelAt": [142, 600]},
      {"from": "LLS", "to": "CLI", "label": "stdin/stdout", "points": [[955, 555], [955, 797]], "labelAt": [955, 758]}
    ]
  },
  "s1-1": {
    "width": 1000, "minScale": 0.6, "height": 490, "iconSize": 48,
    "caption": "JudgeService 내부",
    "legend": [{"text": "상자 = 처리 · 화살표 글자 = 넘기는 데이터", "plain": true}],
    "clusters": [
      {"id": "JDG", "label": "JudgeService", "x": 140, "y": 60, "w": 850, "h": 310, "members": ["SEL", "RUN", "CTX", "DEC"]}
    ],
    "nodes": [
      {"id": "POL", "label": "정책 파일", "icon": "file", "x": 0, "y": 124, "w": 90},
      {"id": "IN", "label": "JudgeInput", "icon": "file", "x": 0, "y": 294, "w": 90},
      {"id": "SEL", "label": "켜진 검사 선택", "x": 250, "y": 120, "w": 160, "h": 56},
      {"id": "RUN", "label": "검사 실행<br/>Check.run", "x": 520, "y": 120, "w": 180, "h": 56},
      {"id": "CTX", "label": "CheckContext<br/>LLM 호출 · 결과 공유", "x": 510, "y": 290, "w": 200, "h": 56},
      {"id": "DEC", "label": "decide", "x": 810, "y": 120, "w": 150, "h": 56},
      {"id": "LLS", "label": "LlmService", "x": 530, "y": 430, "w": 160, "h": 56}
    ],
    "edges": [
      {"from": "POL", "to": "SEL", "label": "켜진 검사 id", "points": [[80, 148], [250, 148]], "labelAt": [188, 148]},
      {"from": "SEL", "to": "RUN", "label": "Check 목록", "points": [[410, 148], [520, 148]], "labelAt": [462, 148]},
      {"from": "IN", "to": "CTX", "label": "원문 · 대본", "points": [[80, 318], [510, 318]], "labelAt": [330, 318]},
      {"from": "RUN", "to": "CTX", "label": "필요한 호출", "points": [[560, 176], [560, 290]], "labelAt": [550, 212]},
      {"from": "CTX", "to": "RUN", "label": "원문 · 대본 · 호출 출력", "points": [[660, 290], [660, 176]], "labelAt": [672, 252]},
      {"from": "CTX", "to": "LLS", "label": "프롬프트 + 스키마", "points": [[610, 346], [610, 430]], "labelAt": [610, 396]},
      {"from": "RUN", "to": "DEC", "label": "검사 결과", "points": [[700, 148], [810, 148]], "labelAt": [752, 148]}
    ]
  },
  "s3": {
    "width": 1000, "minScale": 0.6, "height": 524, "iconSize": 56,
    "caption": "C4 Level 3 · 대시보드 Component",
    "legend": [{"text": "상자 = 화면·모듈 · 화살표 글자 = 넘기는 데이터", "plain": true}],
    "clusters": [
      {"id": "WEB", "label": "대시보드 (React)", "x": 0, "y": 0, "w": 780, "h": 524, "members": ["NEW", "PRG", "DET", "LST", "SET", "CLI"]}
    ],
    "nodes": [
      {"id": "NEW", "label": "새 판정<br/>입력 3종 · 사전 상태 배지", "x": 40, "y": 42, "w": 260, "h": 56},
      {"id": "PRG", "label": "진행 상태<br/>단계 표시줄", "x": 40, "y": 142, "w": 260, "h": 56},
      {"id": "DET", "label": "판정 상세<br/>결정 · 항목 표 · 근거 하이라이트", "x": 40, "y": 242, "w": 260, "h": 56},
      {"id": "LST", "label": "판정 목록", "x": 40, "y": 342, "w": 260, "h": 56},
      {"id": "SET", "label": "설정<br/>쇼더스 키 · LLM 공급자", "x": 40, "y": 442, "w": 260, "h": 56},
      {"id": "CLI", "label": "API 클라이언트<br/>openapi.yaml에서 생성", "x": 560, "y": 42, "w": 180, "h": 456},
      {"id": "SRV", "label": "판정 서버 API", "icon": "server", "x": 860, "y": 242, "w": 130}
    ],
    "edges": [
      {"from": "NEW", "to": "CLI", "label": "작업 입력", "points": [[300, 70], [560, 70]], "labelAt": [430, 70]},
      {"from": "NEW", "to": "PRG", "label": "job_id", "points": [[170, 98], [170, 142]], "labelAt": [170, 119]},
      {"from": "PRG", "to": "DET", "label": "완료된 job_id", "points": [[170, 198], [170, 242]], "labelAt": [170, 219]},
      {"from": "LST", "to": "DET", "label": "선택한 job_id", "points": [[170, 342], [170, 298]], "labelAt": [170, 319]},
      {"from": "PRG", "to": "CLI", "label": "상태 폴링", "points": [[300, 170], [560, 170]], "labelAt": [430, 170]},
      {"from": "DET", "to": "CLI", "label": "결과 요청", "points": [[300, 270], [560, 270]], "labelAt": [430, 270]},
      {"from": "LST", "to": "CLI", "label": "목록 조건", "points": [[300, 370], [560, 370]], "labelAt": [430, 370]},
      {"from": "SET", "to": "CLI", "label": "키 · 공급자", "points": [[300, 470], [560, 470]], "labelAt": [430, 470]},
      {"from": "CLI", "to": "SRV", "label": "REST/JSON", "points": [[740, 270], [885, 270]], "labelAt": [820, 270]}
    ]
  }
};
