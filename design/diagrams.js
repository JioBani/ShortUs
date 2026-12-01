// architecture.md 의 mermaid 블록을 React 로 그리기 위한 데이터. 원본은 md 이고, 라벨이 다르면 build.py 가 실패한다.
// 형식은 diagrams_check.py 첫 설명 참고. `window.DIAGRAMS =` 뒤는 엄격한 JSON 이어야 한다. 고친 뒤 `python build.py`.
window.DIAGRAMS = {
  "s2": {
    "width": 1000, "minScale": 0.6, "height": 306, "iconSize": 64,
    "caption": "C4 Level 1 · System Context",
    "clusters": [
      {"id": "SYS", "label": "판정 서비스", "x": 330, "y": 60, "w": 230, "h": 190, "members": ["J"]}
    ],
    "nodes": [
      {"id": "CS", "label": "중간 서버<br/>(API 호출)", "icon": "server", "x": 30, "y": 0, "w": 130},
      {"id": "EV", "label": "평가자<br/>(브라우저)", "icon": "person", "x": 30, "y": 200, "w": 130},
      {"id": "J", "label": "판정 서버 + DB", "icon": "server", "x": 375, "y": 110, "w": 140, "jump": {"section": "s3"}},
      {"id": "SH", "label": "쇼더스 외부 API", "icon": "api-cloud", "x": 825, "y": 0, "w": 160},
      {"id": "LP", "label": "LLM 공급자<br/>(Anthropic / OpenAI)", "icons": ["anthropic", "openai"], "x": 815, "y": 200, "w": 180}
    ],
    "edges": [
      {"from": "CS", "to": "J", "label": "판정 요청, 상태·결과 조회", "toShift": -14, "mid": 290, "labelAt": [228, 32, 115], "breaks": ["상태"]},
      {"from": "EV", "to": "J", "label": "대시보드에서 확인", "toShift": 14, "mid": 290, "labelAt": [228, 232, 120]},
      {"from": "J", "to": "SH", "label": "대본 생성 요청 · 완료 조회", "fromShift": -14, "mid": 600, "labelAt": [722, 32, 215]},
      {"from": "J", "to": "LP", "label": "CLI 경유 호출 (평가자 로그인)", "fromShift": 14, "mid": 600, "labelAt": [712, 232, 215]}
    ]
  },
  "s3": {
    "width": 1000, "minScale": 0.6, "height": 565, "iconSize": 56,
    "caption": "C4 Level 2 · Container",
    "clusters": [
      {"id": "PC", "label": "평가자 PC (WSL2)", "x": 10, "y": 10, "w": 765, "h": 545, "members": ["BR", "SV", "CLI", "FS", "DK"]},
      {"id": "CLI", "label": "LLM CLI (자식 프로세스)", "tone": "white", "x": 565, "y": 130, "w": 185, "h": 265, "members": ["CC", "CX"], "jump": {"section": "s3", "row": "LLM CLI"}},
      {"id": "DK", "label": "Docker", "tone": "white", "x": 265, "y": 390, "w": 190, "h": 135, "members": ["DB"]},
      {"id": "NET", "label": "외부", "x": 830, "y": 10, "w": 165, "h": 385, "members": ["SH", "AN", "OA"]}
    ],
    "nodes": [
      {"id": "BR", "label": "대시보드<br/>React SPA", "icon": "react", "x": 40, "y": 225, "w": 120, "jump": {"section": "s3", "row": "대시보드"}},
      {"id": "SV", "label": "판정 서버<br/>NestJS", "icon": "nestjs", "x": 300, "y": 225, "w": 120, "jump": {"section": "s3", "row": "판정 서버"}},
      {"id": "CC", "label": "Claude Code", "icon": "claude", "x": 598, "y": 163, "w": 120},
      {"id": "CX", "label": "Codex", "icon": "openai", "x": 598, "y": 293, "w": 120},
      {"id": "FS", "label": "저장소 파일<br/>정책 · 프롬프트", "icon": "files", "x": 30, "y": 45, "w": 140, "jump": {"section": "s3", "row": "저장소 파일"}},
      {"id": "DB", "label": "PostgreSQL", "icon": "postgresql", "x": 300, "y": 420, "w": 120, "jump": {"section": "s3", "row": "PostgreSQL"}},
      {"id": "SH", "label": "쇼더스 API", "icon": "api-cloud", "x": 853, "y": 45, "w": 120},
      {"id": "AN", "label": "Anthropic", "icon": "anthropic", "x": 853, "y": 163, "w": 120},
      {"id": "OA", "label": "OpenAI", "icon": "openai", "x": 853, "y": 293, "w": 120}
    ],
    "edges": [
      {"from": "BR", "to": "SV", "label": "REST/JSON", "labelAt": [228, 253]},
      {"from": "SV", "to": "DB", "label": "TypeORM", "fromSide": "bottom", "toSide": "top", "labelAt": [360, 362]},
      {"from": "SV", "to": "SH", "label": "HTTPS + API 키", "fromSide": "top", "toSide": "left", "fromShift": 20, "labelAt": [610, 73]},
      {"from": "SV", "to": "CC", "label": "stdin/stdout JSON", "mid": 535, "labelAt": [481, 253, 130]},
      {"from": "SV", "to": "CX", "label": "stdin/stdout JSON", "mid": 535, "hideLabel": true},
      {"from": "CC", "to": "AN"},
      {"from": "CX", "to": "OA"},
      {"from": "SV", "to": "FS", "label": "정책·프롬프트 읽기", "fromSide": "top", "toSide": "right", "fromShift": -20, "labelAt": [243, 73]}
    ]
  },
  "s4": {
    "section": "s4",
    "width": 1000,
    "height": 615,
    "minScale": 0.6,
    "iconSize": 48,
    "flow": true,
    "caption": "C4 Dynamic · 대표 시나리오 데이터 흐름",
    "legend": [{"text": "상자 = 처리 · 화살표 글자 = 데이터 · 원통 = 저장소", "plain": true}],
    "clusters": [
      {"id": "P1", "label": "1 수집", "x": 170, "y": 0, "w": 830, "h": 130, "members": ["A1", "A2"], "chip": "collecting", "jump": {"section": "s4", "row": "1 수집"}},
      {"id": "P2", "label": "2 평가", "x": 60, "y": 190, "w": 590, "h": 425, "members": ["LC", "LK", "CK", "C5"], "chip": "judging", "jump": {"section": "s4", "row": "2 평가"}},
      {"id": "P3", "label": "3 저장·조회", "x": 760, "y": 190, "w": 240, "h": 425, "members": ["D1", "DB", "D2"], "chip": "done", "jump": {"section": "s4", "row": "3 저장·조회"}}
    ],
    "nodes": [
      {"id": "EV", "label": "중간 서버", "icon": "server", "x": 0, "y": 46, "w": 90},
      {"id": "A1", "label": "대본 수집<br/>쇼더스 생성 또는 조회", "x": 210, "y": 42, "w": 170, "h": 56},
      {"id": "A2", "label": "공통 형식 변환<br/>sections → 역할 · 문장", "x": 780, "y": 42, "w": 200, "h": 56},
      {"id": "LC", "label": "LLM 호출<br/>선언한 입력만", "x": 210, "y": 227, "w": 170, "h": 56},
      {"id": "LK", "label": "LLM 검사", "x": 210, "y": 337, "w": 170, "h": 46},
      {"id": "CK", "label": "코드 검사", "x": 210, "y": 487, "w": 170, "h": 46},
      {"id": "C5", "label": "결정", "x": 505, "y": 337, "w": 115, "h": 46},
      {"id": "D1", "label": "저장", "x": 805, "y": 337, "w": 150, "h": 46},
      {"id": "DB", "label": "PostgreSQL", "kind": "cylinder", "x": 825, "y": 428, "w": 110, "h": 64},
      {"id": "D2", "label": "조회<br/>결과 API", "x": 805, "y": 540, "w": 150, "h": 52}
    ],
    "edges": [
      {"from": "EV", "to": "A1", "label": "원문 또는 대본 ID", "labelAt": [125, 70, 80], "breaks": ["대본"]},
      {"from": "A1", "to": "A2", "label": "쇼더스 대본 JSON + 원문", "labelAt": [580, 70, 200]},
      {"from": "A2", "to": "LC", "label": "원문 · 대본", "points": [[880, 98], [880, 160], [30, 160], [30, 255], [210, 255]], "labelAt": [120, 255, 110]},
      {"from": "A2", "to": "CK", "label": "원문 · 대본", "points": [[880, 98], [880, 160], [30, 160], [30, 510], [210, 510]], "labelAt": [120, 510, 110]},
      {"from": "LC", "to": "LK", "label": "호출 출력", "fromSide": "bottom", "toSide": "top"},
      {"from": "LK", "to": "C5", "label": "항목 결과", "labelAt": [425, 360]},
      {"from": "CK", "to": "C5", "label": "항목 결과", "points": [[380, 510], [470, 510], [470, 360], [505, 360]], "labelAt": [425, 510]},
      {"from": "C5", "to": "D1", "label": "결정 + 항목 결과", "labelAt": [705, 360, 110]},
      {"from": "D1", "to": "DB", "label": "판정 기록", "fromSide": "bottom", "toSide": "top"},
      {"from": "DB", "to": "D2", "label": "판정 기록", "fromSide": "bottom", "toSide": "top"}
    ]
  },
  "s7": {
    "type": "erd",
    "width": 1028,
    "height": 1278,
    "cardWidth": 390,
    "minScale": 0.9,
    "caption": "데이터 모델 · ERD",
    "tables": [
      {"id": "source_document", "ko": "원문", "x": 54, "y": 0, "columns": [
        ["id", "uuid", "식별자", "PK"],
        ["shortus_text_source_id", "varchar(64)", "쇼더스 원문 ID", ""],
        ["title", "varchar(500)", "원문 제목", ""],
        ["body", "text", "원문 본문", ""],
        ["source_type", "varchar(20)", "원문 유형", ""],
        ["created_at", "timestamptz", "생성 시각", ""]
      ]},
      {"id": "script_snapshot", "ko": "대본", "x": 584, "y": 0, "columns": [
        ["id", "uuid", "식별자", "PK"],
        ["raw_response", "jsonb", "응답·입력 원본", ""],
        ["sections", "jsonb", "섹션별 역할·문장", ""],
        ["generation_params", "jsonb", "생성 옵션", ""],
        ["created_at", "timestamptz", "생성 시각", ""]
      ]},
      {"id": "evaluation_job", "ko": "판정 작업", "x": 54, "y": 306, "columns": [
        ["id", "uuid", "작업 ID", "PK"],
        ["input_type", "enum input_type", "입력 종류", ""],
        ["status", "enum job_status", "진행 단계", ""],
        ["failure_code", "varchar(40)", "실패 이유 코드", ""],
        ["failure_detail", "jsonb", "실패 상세", ""],
        ["source_document_id", "uuid", "입력 원문", "FK"],
        ["script_snapshot_id", "uuid", "수집 후 채움", "FK"],
        ["shortus_script_id", "varchar(64)", "쇼더스 대본 ID", ""],
        ["llm_provider", "varchar(20)", "LLM 공급자", ""],
        ["llm_model", "varchar(64)", "LLM 모델", ""],
        ["is_demo", "boolean", "예시 데이터 여부", ""],
        ["created_at", "timestamptz", "생성 시각", ""]
      ]},
      {"id": "llm_call", "ko": "LLM 호출 기록", "x": 584, "y": 306, "columns": [
        ["id", "uuid", "식별자", "PK"],
        ["job_id", "uuid", "판정 작업", "FK"],
        ["call_type", "varchar(64)", "호출 id", ""],
        ["repetition", "smallint", "다수결 회차", ""],
        ["attempt", "smallint", "재시도 순번", ""],
        ["prompt", "text", "보낸 프롬프트", ""],
        ["raw_output", "text", "CLI 원본 출력", ""],
        ["parsed", "jsonb", "검증 통과 결과", ""],
        ["call_status", "enum llm_call_status", "호출 결과", ""],
        ["latency_ms", "integer", "소요 시간(ms)", ""],
        ["usage", "jsonb", "토큰·비용", ""],
        ["created_at", "timestamptz", "생성 시각", ""]
      ]},
      {"id": "evaluation", "ko": "판정 결과", "x": 54, "y": 744, "columns": [
        ["id", "uuid", "식별자", "PK"],
        ["job_id", "uuid", "작업당 1건", "FK"],
        ["decision", "enum decision", "판정 결정", ""],
        ["reason_codes", "text[]", "결정 이유 코드", ""],
        ["policy_version_id", "char(64)", "적용 정책", "FK"],
        ["prompt_version", "char(12)", "프롬프트 해시", ""],
        ["judge_version", "varchar(40)", "앱 버전·커밋", ""],
        ["validation_scope", "text[]", "검증 조건과 다른 점", ""],
        ["created_at", "timestamptz", "생성 시각", ""]
      ]},
      {"id": "check_result", "ko": "항목 결과", "x": 584, "y": 744, "columns": [
        ["id", "uuid", "식별자", "PK"],
        ["evaluation_id", "uuid", "소속 판정", "FK"],
        ["check_id", "varchar(64)", "검사 항목 ID", ""],
        ["check_name", "varchar(100)", "항목 이름(판정 당시)", ""],
        ["usage", "enum check_usage", "쓰임 구분", ""],
        ["status", "enum check_status", "항목 상태", ""],
        ["provenance", "enum provenance", "값의 출처", ""],
        ["reason_code", "varchar(40)", "항목 이유 코드", ""],
        ["summary", "text", "화면 요약", ""],
        ["evidence", "jsonb", "근거 목록", ""],
        ["value", "jsonb", "항목별 값", ""]
      ]},
      {"id": "policy_version", "ko": "정책 파일 스냅샷", "x": 54, "y": 1122, "columns": [
        ["id", "char(64)", "파일 내용 해시", "PK"],
        ["label", "varchar(40)", "버전 이름", ""],
        ["content", "jsonb", "정책 전체", ""],
        ["created_at", "timestamptz", "처음 쓰인 시각", ""]
      ]}
    ],
    "relations": [
      {"from": "source_document", "to": "evaluation_job", "fromCard": "zeroOne", "toCard": "zeroOne", "label": "입력 원문", "fk": "source_document_id", "labelAt": [182, 258, "left"], "fromSide": "bottom", "toSide": "top", "fromX": 170, "toX": 170, "midY": 258},
      {"from": "script_snapshot", "to": "evaluation_job", "fromCard": "zeroOne", "toCard": "zeroOne", "label": "판정 대상", "fk": "script_snapshot_id", "labelAt": [499, 258, "center"], "fromSide": "bottom", "toSide": "top", "fromX": 654, "toX": 344, "midY": 258},
      {"from": "evaluation_job", "to": "evaluation", "fromCard": "one", "toCard": "zeroOne", "label": "완료 시 1건", "fk": "job_id", "labelAt": [32, 700, "left"], "fromSide": "left", "toSide": "left", "lane": 22},
      {"from": "evaluation_job", "to": "llm_call", "fromCard": "one", "toCard": "zeroMany", "label": "호출 기록", "fk": "job_id", "labelAt": [514, 342, "center"], "fromSide": "right", "toSide": "left", "lane": 514},
      {"from": "evaluation", "to": "check_result", "fromCard": "one", "toCard": "zeroMany", "label": "항목 결과", "fk": "evaluation_id", "labelAt": [514, 780, "center"], "fromSide": "right", "toSide": "left", "lane": 514},
      {"from": "policy_version", "to": "evaluation", "fromCard": "one", "toCard": "zeroMany", "label": "적용 정책", "fk": "policy_version_id", "labelAt": [32, 1080, "left"], "fromSide": "left", "toSide": "left", "lane": 22}
    ]
  }
};
