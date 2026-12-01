import { ClipboardCheck, FileCode2, FileText, Link2, RefreshCw, Server } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage, type Schema } from '../api/client';
import { ErrorNotice, formatDate, Loading, PageHeading, sourceLabels, useRemote } from '../shared';

const inputModes = [
  { mode: 'source_text', label: '원문 입력', description: '쇼더스에서 대본을 생성해 판정해요.', icon: FileText },
  { mode: 'shortus_script_id', label: '쇼더스 대본 ID', description: '쇼더스에 저장된 대본을 불러와요.', icon: Link2 },
  { mode: 'script_json', label: '대본 JSON', description: '준비된 대본 JSON을 바로 판정해요.', icon: FileCode2 },
] as const;

type Health = Schema['IntegrationHealth'];
export type ProviderHealth = Health['llm'][number];
export const providerStates: Record<ProviderHealth['state'], string> = {
  not_installed: '설치 필요',
  disconnected: '미연결',
  connecting: '연결 중',
  connected: '연결됨',
  failed: '연결 실패',
};
type Draft = {
  mode: Schema['InputType'];
  provider: string;
  title: string;
  source: string;
  sourceType: NonNullable<Schema['SourceType']>;
  scriptId: string;
  raw: string;
};

const draftKey = 'shortus-judge.new-job.v1';
const emptyDraft: Draft = { mode: 'source_text', provider: '', title: '', source: '', sourceType: 'other', scriptId: '', raw: '' };

function loadDraft(initialScriptId: string): Draft {
  let draft = emptyDraft;
  try {
    const saved = window.sessionStorage.getItem(draftKey);
    if (saved) {
      const stored: Partial<Draft> = JSON.parse(saved);
      if (inputModes.some(({ mode }) => mode === stored.mode) && Object.hasOwn(sourceLabels, stored.sourceType ?? '')
        && [stored.provider, stored.title, stored.source, stored.scriptId, stored.raw].every((value) => typeof value === 'string')) {
        draft = stored as Draft;
      }
    }
  } catch {
    // The form still works when session storage is unavailable.
  }
  return initialScriptId ? { ...draft, mode: 'shortus_script_id', scriptId: initialScriptId } : draft;
}

function storeDraft(draft: Draft) {
  try {
    window.sessionStorage.setItem(draftKey, JSON.stringify(draft));
  } catch {
    // The in-memory form remains usable if the tab cannot save a draft.
  }
}

function clearSubmittedDraft(draft: Draft) {
  try {
    if (window.sessionStorage.getItem(draftKey) === JSON.stringify(draft)) {
      window.sessionStorage.removeItem(draftKey);
    }
  } catch {
    // A storage failure must not interrupt a successfully submitted job.
  }
}

function shortusState(shortus: Health['shortus']) {
  if (!shortus.key_configured) return '키 미설정';
  if (shortus.key_valid === false) return '키 인증 실패';
  if (shortus.key_valid === null || shortus.error_code) return '연동 확인 필요';
  return '연결됨';
}

function blockingReason(health: Health, mode: Schema['InputType'], providerId: string):
  { message: string; settings?: 'shortus' | 'llm' } | null {
  const { shortus, llm, llm_required } = health;
  if (mode !== 'script_json') {
    if (!shortus.key_configured) return { message: '설정에서 쇼더스 API 키를 등록해 주세요.', settings: 'shortus' };
    if (shortus.key_valid === false) return { message: '쇼더스 API 키를 확인해 주세요.', settings: 'shortus' };
    if (shortus.key_valid === null || shortus.error_code) return { message: '쇼더스 연동 상태를 다시 확인해 주세요.' };
  }
  if (mode === 'source_text') {
    if (shortus.daily_generation_remaining === 0) return { message: '쇼더스 하루 생성 한도를 다 썼습니다. 대본 ID나 JSON으로 판정해 주세요.' };
    if (shortus.daily_generation_remaining === null) return { message: '남은 생성 횟수를 확인할 수 없습니다. 연동 상태를 다시 확인해 주세요.' };
  }
  if (!llm_required) return null;
  const provider = llm.find((item) => item.provider === providerId);
  if (!provider) return { message: '사용할 LLM 공급자를 확인해 주세요.', settings: 'llm' };
  if (provider.state !== 'connected') {
    return { message: `${provider.provider} 연결을 완료하거나 연결된 공급자를 선택해 주세요.`, settings: 'llm' };
  }
  return null;
}

function parseScript(raw: string): Schema['ScriptInput'] {
  let script: Schema['ScriptInput'];
  try {
    script = JSON.parse(raw);
  } catch {
    throw new Error('대본 JSON 형식을 확인해 주세요.');
  }
  if (!script || !Array.isArray(script.sections) || script.sections.some(
    (entry) => !entry || typeof entry.role !== 'string' || typeof entry.text !== 'string',
  )) {
    throw new Error('대본 JSON에 sections 배열을 넣고 각 섹션의 role과 text를 문자열로 입력해 주세요.');
  }
  return script;
}

export function HealthPanel({ health, showSettingsLink = true }: {
  health: ReturnType<typeof useRemote<Health>>; showSettingsLink?: boolean;
}) {
  const data = health.data;
  const shortus = data?.shortus;
  const missingResources = data?.resources?.filter((resource) => !resource.installed) ?? [];
  return <aside className="su-card health-panel" aria-labelledby="health-title">
    <div className="card-top">
      <h2 id="health-title" className="su-section-title"><Server size={17} aria-hidden="true" /> 연동 상태</h2>
      <button className="su-btn su-btn--icon" type="button" aria-label="연동 상태 새로고침" disabled={health.loading} onClick={health.reload}>
        <RefreshCw size={15} aria-hidden="true" />
      </button>
    </div>
    {health.loading && <Loading>연동 상태 확인 중…</Loading>}
    {health.error && <ErrorNotice onRetry={health.reload}>{health.error}</ErrorNotice>}
    {data && shortus && <>
      <div className="health-row">
        <span>쇼더스</span>
        <span className="su-status" data-tone={shortusState(shortus) === '연결됨' ? 'ok' : 'warn'}>{shortusState(shortus)}</span>
      </div>
      <dl className="health-metrics su-num">
        <div><dt>오늘 남은 생성 횟수</dt><dd>{shortus.daily_generation_remaining ?? '—'} / {shortus.daily_generation_limit ?? '—'}</dd></div>
        <div><dt>크레딧 잔액</dt><dd>{shortus.credits ?? '—'}</dd></div>
      </dl>
      <div className="health-divider" />
      {data.llm.map((item) => <div className="health-row" key={item.provider}>
        <div><strong>{item.provider}</strong><div className="subtle">{item.default_model}{item.version ? ` · ${item.version}` : ''}</div></div>
        <span className="su-status" data-tone={item.state === 'connected' ? 'ok' : item.state === 'connecting' ? 'busy' : 'warn'}>
          {providerStates[item.state]}
        </span>
      </div>)}
      {!data.llm.length && <p className="su-hint">등록된 LLM 공급자가 없습니다.</p>}
      {missingResources.map((resource) => <div className="su-notice su-notice--warn resource-notice" key={resource.id}>
        <strong>{resource.id === 'kiwi' ? '형태소 자원 미설치' : `${resource.id} 자원 미설치`}</strong>
        {resource.setup_command && <code>{resource.setup_command}</code>}
      </div>)}
      <p className="su-hint">확인 시각 {formatDate(data.checked_at)}</p>
    </>}
    {showSettingsLink && <a className="su-link" href="#/settings">연동 설정</a>}
  </aside>;
}

export function NewJob({ initialScriptId }: { initialScriptId: string }) {
  const [draft, setDraft] = useState(() => loadDraft(initialScriptId));
  const { mode, provider, title, source, sourceType, scriptId, raw } = draft;
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const health = useRemote(api.health);
  const selectedProvider = health.data?.llm.some((item) => item.provider === provider)
    ? provider : health.data?.default_provider ?? '';
  const lockedModel = health.data?.model_locked
    ? health.data.llm.find((item) => item.provider === selectedProvider)?.default_model : undefined;
  const blocker = health.data ? blockingReason(health.data, mode, selectedProvider) : null;
  const integrationBlocked = Boolean(blocker?.settings);
  const demos = useRemote(useCallback((signal) => integrationBlocked
    ? api.evaluations({ demo: 'only', page_size: 1 }, signal)
    : Promise.resolve(undefined), [integrationBlocked]));
  const sourceVisible = mode !== 'shortus_script_id';
  const sourceLength = Array.from(source).length;

  useEffect(() => {
    storeDraft(draft);
  }, [draft]);

  function updateDraft(patch: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !health.data || blocker) return;
    setError('');
    const sourceInput = source.trim() ? { title: title.trim() || null, body: source } : null;
    if ((mode === 'source_text' || (sourceVisible && source !== '')) && (!sourceInput || sourceLength < 20 || sourceLength > 20_000)) {
      setError('원문을 20~20,000자로 입력해 주세요.');
      return;
    }

    const base = { llm_provider: selectedProvider || undefined, source_type: sourceVisible ? sourceType : undefined };
    let request: Schema['JobCreateRequest'];
    if (mode === 'source_text' && sourceInput) {
      request = { ...base, input_type: mode, source: sourceInput };
    } else if (mode === 'shortus_script_id') {
      if (!scriptId.trim()) {
        setError('쇼더스 대본 ID를 입력해 주세요.');
        return;
      }
      request = { ...base, input_type: mode, shortus_script_id: scriptId.trim() };
    } else if (mode === 'script_json') {
      try {
        request = { ...base, input_type: mode, script: parseScript(raw), source: sourceInput };
      } catch (invalid) {
        setError((invalid as Error).message);
        return;
      }
    } else {
      return;
    }

    setSubmitting(true);
    try {
      const job = await api.create(request);
      clearSubmittedDraft(draft);
      window.location.hash = `/jobs/${job.job_id}`;
    } catch (problem) {
      setError(errorMessage(problem));
      health.reload();
    } finally {
      setSubmitting(false);
    }
  }

  return <>
    <PageHeading title="새 판정" context="대본 품질 판정">원문이나 대본을 입력하고 판정을 시작해 주세요.</PageHeading>
    <div className="workspace-grid">
      <form className="form-stack" onSubmit={submit}>
        <section className="su-card form-card" aria-labelledby="input-title">
          <h2 className="su-section-title" id="input-title">판정할 자료</h2>
          <fieldset className="input-modes" aria-label="입력 방식" disabled={submitting}>
            {inputModes.map(({ mode: value, label, description, icon: Icon }) => <label className="mode-card" key={value}>
              <input type="radio" name="input-type" value={value} checked={mode === value} aria-label={label}
                onChange={() => { updateDraft({ mode: value }); setError(''); }} />
              <Icon size={19} aria-hidden="true" /><strong>{label}</strong><span>{description}</span>
            </label>)}
          </fieldset>
          {mode === 'shortus_script_id' && <label className="field">
            <span className="su-label">쇼더스 대본 ID</span>
            <input className="su-input" value={scriptId} required onChange={(event) => updateDraft({ scriptId: event.target.value })} />
          </label>}
          {mode === 'script_json' && <label className="field">
            <span className="su-label">대본 JSON</span>
            <textarea className="su-textarea json-input" value={raw} required spellCheck={false}
              placeholder={'{ "sections": [{ "role": "hook", "text": "…" }] }'}
              onChange={(event) => updateDraft({ raw: event.target.value })} />
          </label>}
          {sourceVisible && <>
            <div className="field-grid">
              <label className="field">
                <span className="su-label">원문 제목 <span className="optional">선택</span></span>
                <input className="su-input" aria-label="원문 제목" maxLength={500} value={title}
                  onChange={(event) => updateDraft({ title: event.target.value })} placeholder="제목을 입력해 주세요" />
              </label>
              <label className="field">
                <span className="su-label">원문 유형</span>
                <select className="su-input" value={sourceType}
                  onChange={(event) => updateDraft({ sourceType: event.target.value as Draft['sourceType'] })}>
                  {Object.entries(sourceLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
              </label>
            </div>
            <div className="field">
              <label className="su-label" htmlFor="source-body">원문 {mode === 'script_json' && <span className="optional">선택</span>}</label>
              <textarea id="source-body" className="su-textarea source-input" aria-label="원문" value={source}
                required={mode === 'source_text'} aria-describedby="source-help" aria-invalid={sourceLength > 20_000}
                placeholder="쇼츠 대본의 바탕이 되는 글을 붙여 넣어 주세요"
                onChange={(event) => updateDraft({ source: event.target.value })} />
              <div className="field-help" id="source-help">
                <p className="su-hint">{mode === 'script_json' ? '원문이 없으면 원문 대조 검사는 미측정으로 표시돼요.' : '원문은 20~20,000자로 입력해 주세요.'}</p>
                <span className="su-hint su-num">{sourceLength.toLocaleString('ko-KR')} / 20,000자</span>
              </div>
            </div>
          </>}
        </section>
        <section className="su-card form-card" aria-labelledby="provider-title">
          <h2 id="provider-title" className="su-section-title">판정 설정</h2>
          <label className="field">
            <span className="su-label">LLM 공급자</span>
            <select className="su-input provider-select" value={selectedProvider} disabled={!health.data?.llm.length}
              onChange={(event) => { updateDraft({ provider: event.target.value }); setError(''); }}>
              {!health.data?.llm.length && <option value="">공급자 확인 중</option>}
              {health.data?.llm.map((item) => <option value={item.provider} key={item.provider}>
                {item.provider}{item.provider === health.data?.default_provider ? ' · 기본' : ''}
              </option>)}
            </select>
          </label>
          {lockedModel && <p className="su-hint">정책 고정 모델 <strong>{lockedModel}</strong></p>}
          {health.data && !health.data.llm_required && <p className="su-hint">현재 정책에서 LLM을 호출하는 검사가 없어요.</p>}
        </section>
        {error && <ErrorNotice>{error}</ErrorNotice>}
        <div className="form-actions">
          {blocker && <div className="blocker-links">
            <p className="su-inline-note" role="status">{blocker.message}</p>
            {blocker.settings === 'llm' && <a className="su-link" href={`#/settings?provider=${encodeURIComponent(selectedProvider)}`}>LLM 연결 설정</a>}
            {blocker.settings === 'shortus' && <a className="su-link" href="#/settings">쇼더스 키 설정</a>}
            {integrationBlocked && !!demos.data?.total && <a className="su-link" href="#/evaluations?demo=only">예시 판정 보기</a>}
          </div>}
          {health.error && <p className="su-inline-note">연동 상태를 확인한 뒤 시작해 주세요.</p>}
          <button type="submit" className="su-btn su-btn--primary su-btn--lg" disabled={submitting || !health.data || !!blocker}>
            {submitting ? <span className="su-spinner" aria-hidden="true" /> : <ClipboardCheck size={16} aria-hidden="true" />}
            {submitting ? '판정 요청 중…' : '판정 시작'}
          </button>
        </div>
      </form>
      <HealthPanel health={health} />
    </div>
  </>;
}
