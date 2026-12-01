import { CircleAlert, CircleCheck, CircleMinus, CircleX, FileText, MessageSquareText } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, type Schema } from '../api/client';
import { ButtonLink, ErrorNotice, formatDate, Loading, PageHeading, reasonLabels, sourceLabels, useRemote, Verdict } from '../shared';

type Detail = Schema['EvaluationDetail'];
type CheckResult = Schema['CheckResult'];
type Evidence = Schema['Evidence'];

const statuses = {
  pass: { label: '통과', tone: 'success', icon: CircleCheck },
  violation: { label: '위반', tone: 'fail', icon: CircleX },
  unresolved: { label: '미확정', tone: 'warn', icon: CircleAlert },
  not_measured: { label: '미측정', tone: 'warn', icon: CircleAlert },
  execution_failed: { label: '실행 실패', tone: 'warn', icon: CircleAlert },
  not_applicable: { label: '해당 없음', tone: 'neutral', icon: CircleMinus },
} satisfies Record<Schema['CheckStatus'], { label: string; tone: string; icon: typeof CircleAlert }>;

const callStatuses = {
  ok: '성공', timeout: '시간 초과', parse_error: '응답 파싱 실패', schema_error: '응답 형식 오류', process_error: '프로세스 오류',
} satisfies Record<Schema['LlmCallSummary']['call_status'], string>;

const validationMessages: Record<Schema['ValidationScopeCode'], string> = {
  model_not_validated: '검증한 모델과 다른 모델로 판정했습니다. LLM 항목의 검증 수치는 적용되지 않습니다.',
  source_title_missing: '제목 없는 원문은 검증 범위 밖입니다. 제목을 쓰는 항목의 검증 수치는 적용되지 않습니다.',
};

const knownRoles = ['hook', 'point', 'quote', 'stat', 'cta'];

function highlightKind(check?: CheckResult) {
  if (check?.status === 'violation') return 'violation';
  if (check?.status === 'pass') return check.usage === 'measurement' ? 'measurement' : 'grounded';
  return 'unresolved';
}

function rangesFor(text: string, evidence: Evidence[]) {
  const ranges = evidence.flatMap(({ quote }) => {
    if (!quote) return [];
    const index = text.indexOf(quote);
    return index < 0 ? [] : [{ start: index, end: index + quote.length }];
  }).sort((left, right) => left.start - right.start);

  const merged: typeof ranges = [];
  for (const range of ranges) {
    const last = merged.at(-1);
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else merged.push(range);
  }
  return merged;
}

function MarkedText({ text, evidence, kind }: { text: string; evidence: Evidence[]; kind: ReturnType<typeof highlightKind> }) {
  let position = 0;
  const fragments = rangesFor(text, evidence).flatMap(({ start, end }) => {
    const before = text.slice(position, start);
    position = end;
    return [before, <mark key={start} className="su-mark" data-kind={kind} data-open="true">{text.slice(start, end)}</mark>];
  });
  return <>{fragments}{text.slice(position)}</>;
}

function Comparison({ detail, selected }: { detail: Detail; selected?: CheckResult }) {
  const sourceEvidence = selected?.evidence.filter((item) => item.kind === 'source') ?? [];
  const kind = highlightKind(selected);
  return <section className="su-card comparison" aria-labelledby="comparison-title">
    <div className="card-top"><h2 className="su-section-title" id="comparison-title">원문과 대본</h2>
      <div className="legend" aria-label="근거 강조 범례">
        <span><i data-kind="violation" />위반</span><span><i data-kind="unresolved" />미확정</span><span><i data-kind="grounded" />일치</span>
        {kind === 'measurement' && <span><i data-kind="measurement" />측정 근거</span>}
      </div>
    </div>
    <div className="comparison-grid">
      <section className="su-box compare-box" aria-labelledby="source-title">
        <h3 id="source-title"><FileText size={16} aria-hidden="true" /> 원문</h3>
        {detail.source ? <>
          <p className="compare-title">{detail.source.title ?? '제목 없음'}</p>
          <div className="prose source-prose" tabIndex={0} aria-label="원문 본문" id="source-prose">
            <MarkedText text={detail.source.body} evidence={sourceEvidence} kind={kind} />
          </div>
          {sourceEvidence.length > 0 && !rangesFor(detail.source.body, sourceEvidence).length &&
            <p className="su-inline-note">선택한 인용을 원문에서 찾을 수 없어요.</p>}
        </> : <div className="compare-empty">원문 없음<br /><span>원문 대조 검사는 미측정으로 표시돼요.</span></div>}
      </section>
      <section className="su-box compare-box" aria-labelledby="script-title">
        <h3 id="script-title"><MessageSquareText size={16} aria-hidden="true" /> 대본</h3>
        <div className="script-sections">
          {detail.script.sections.map((section) => {
            const evidence = selected?.evidence.filter((item) => item.kind === 'script' && item.section === section.index) ?? [];
            const roleKnown = knownRoles.includes(section.role);
            return <article className="script-section" data-highlight={evidence.length ? kind : undefined}
              id={`section-${section.index}`} key={section.index}>
              <div className="section-meta">
                <strong className="section-number">T{section.index}</strong>
                <span className={`su-role ${roleKnown ? `su-role--${section.role}` : 'unknown-role'}`}>{section.role || '역할 없음'}</span>
                {!roleKnown && <span className="su-hint">등록된 역할이 아니에요</span>}
              </div>
              <div className="prose"><MarkedText text={section.text} evidence={evidence} kind={kind} /></div>
            </article>;
          })}
          {!detail.script.sections.length && <div className="compare-empty">표시할 대본 섹션이 없어요.</div>}
        </div>
      </section>
    </div>
  </section>;
}

function evidenceTarget(detail: Detail, evidence: Evidence) {
  const section = detail.script.sections.find((item) => item.index === evidence.section);
  if (evidence.kind === 'script') {
    return section ? { id: `section-${section.index}`, missing: false } : { missing: true };
  }
  return detail.source && evidence.quote && detail.source.body.includes(evidence.quote)
    ? { id: 'source-prose', missing: false } : { missing: true };
}

type SelectEvidence = (check: CheckResult, target?: string | null) => void;

function EvidenceList({ check, detail, selected, select, inSummary = false }: {
  check: CheckResult; detail: Detail; selected?: CheckResult; select: SelectEvidence; inSummary?: boolean;
}) {
  if (!check.evidence.length) return null;
  return <ul className="evidence-list">
    {check.evidence.map((item, index) => {
      const target = evidenceTarget(detail, item);
      const targetLabel = item.kind === 'source' ? '원문' : item.section ? `T${item.section}` : '대본';
      const accessibleLabel = inSummary ? `요약에서 ${targetLabel} 인용 보기` : `${targetLabel} 근거`;
      return <li key={index}>
        <button className="evidence-button" type="button" onClick={() => select(check, target.id ?? null)}
          aria-label={`${accessibleLabel}${item.quote ? ` ${item.quote}` : ''}`}>
          <span className="su-badge su-badge--outline">{targetLabel}</span>
          {item.quote && <span className="evidence-quote">{item.quote}</span>}
        </button>
        {selected?.check_id === check.check_id && target.missing && !inSummary && <p className="su-inline-note">
          {item.kind === 'source' ? '인용을 원문에서 찾을 수 없어요.' : '근거가 가리키는 대본 섹션을 찾을 수 없어요.'}
        </p>}
      </li>;
    })}
  </ul>;
}

function CheckGroup({ title, label, checks, detail, selected, select }: {
  title: string; label: string; checks: CheckResult[]; detail: Detail; selected?: CheckResult;
  select: SelectEvidence;
}) {
  if (!checks.length) return null;

  return <section className="su-card checks-card">
    <div className="card-top"><h2 className="su-section-title">{title}</h2><span className="su-hint">{label}</span></div>
    {checks.map((check) => {
      const { label: status, tone, icon: Icon } = statuses[check.status];
      const badgeTone = check.usage === 'diagnostic' && check.status === 'violation' ? 'fail-soft' : tone;
      const expanded = selected?.check_id === check.check_id;
      const hasEvidence = check.evidence.length > 0;
      const valueOnly = check.usage === 'measurement' && check.status === 'pass';
      const head = <>
        {!valueOnly && <Icon className="check-icon" data-tone={badgeTone} size={18} aria-hidden="true" />}
        <strong className="check-heading">{check.check_name}</strong>
        {!valueOnly && <span className="su-badge" data-tone={badgeTone}>{status}</span>}
      </>;

      return <article className="check-row" key={check.check_id} data-selected={expanded} data-value-only={valueOnly}
        id={`check-${check.check_id}`}>
        {hasEvidence ? <button type="button" className="check-header" aria-expanded={expanded}
          onClick={() => select(check)}>{head}</button> : <div className="check-header">{head}</div>}
        {check.summary && <p className="check-summary">{check.summary}</p>}
        <EvidenceList check={check} detail={detail} selected={selected} select={select} />
      </article>;
    })}
  </section>;
}

function Summary({ detail, gates, selected, select }: {
  detail: Detail; gates: CheckResult[]; selected?: CheckResult; select: SelectEvidence;
}) {
  const passed = gates.filter((check) => check.status === 'pass').length;
  const applicable = gates.filter((check) => check.status !== 'not_applicable');
  const decidingChecks = gates.filter((check) => detail.gate_check_ids.includes(check.check_id));

  return <aside className="su-card summary-panel" aria-labelledby="decision-title">
    <div className="card-top"><h2 className="su-section-title" id="decision-title">판정</h2>
      {applicable.length > 0 && <span className="su-hint su-num">자동 판정 {passed}/{applicable.length} 통과</span>}
    </div>
    {applicable.length > 0 && <div className="su-meter" aria-hidden="true">{applicable.map((check) =>
      <span key={check.check_id} data-tone={check.status === 'pass' ? 'ok' : check.status === 'violation' ? 'fail' : 'warn'} />)}</div>}
    <Verdict decision={detail.decision} large />
    {decidingChecks.length > 0 ? <div className="deciding-checks">
      <h3>판정에 반영된 이유</h3>
      <ul className="decision-reasons">{decidingChecks.map((check) => <li key={check.check_id}>
        <a href={`#check-${check.check_id}`} onClick={(event) => {
          event.preventDefault();
          document.getElementById(`check-${check.check_id}`)?.scrollIntoView({ block: 'center' });
        }}>{check.check_name}</a>
        <p>{check.summary || statuses[check.status].label}</p>
        <EvidenceList check={check} detail={detail} selected={selected} select={select} inSummary />
      </li>)}</ul>
    </div> : detail.checks.length === 0 ? <p>현재 정책에 설정된 검사가 없어 사람이 확인해야 해요.</p> :
      <ul className="reason-list">
        {detail.reason_codes.map((code) => <li key={code}>{reasonLabels[code]}</li>)}
      </ul>}
    <div className="result-meta">
      <p>정책 {detail.versions.policy_label}</p>
      <p>{detail.llm.provider} · {detail.llm.model}</p>
      <p>{formatDate(detail.created_at)}</p>
    </div>
  </aside>;
}

function LlmCalls({ calls }: { calls: Detail['llm_calls'] }) {
  const callTypes = [...new Set(calls.map((call) => call.call_type))];
  return <section className="su-card">
    <h2 className="su-section-title">LLM 호출</h2>
    {calls.length ? <div className="table-scroll" tabIndex={0} aria-label="LLM 호출 표">
      <table className="su-table su-num">
        <thead><tr><th scope="col">호출</th><th scope="col">회차</th><th scope="col">시도</th><th scope="col">상태</th><th scope="col">소요 시간</th><th scope="col">입력 토큰</th><th scope="col">출력 토큰</th></tr></thead>
        <tbody>{calls.map((call, index) => <tr key={index}>
          <td>{callTypes.indexOf(call.call_type) + 1}</td><td>{call.repetition}</td><td>{call.attempt}</td><td>{callStatuses[call.call_status]}</td>
          <td>{call.latency_ms.toLocaleString('ko-KR')}ms</td><td>{call.usage?.input_tokens?.toLocaleString('ko-KR') ?? '—'}</td>
          <td>{call.usage?.output_tokens?.toLocaleString('ko-KR') ?? '—'}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="su-hint">이 판정에서 기록된 LLM 호출이 없어요.</p>}
  </section>;
}

function Result({ detail }: { detail: Detail }) {
  const [selection, setSelection] = useState<{ check: CheckResult; target?: string }>();
  const gates = detail.checks.filter((check) => check.usage === 'gate');
  const diagnostics = detail.checks.filter((check) => check.usage === 'diagnostic');
  const measurements = detail.checks.filter((check) => check.usage === 'measurement');
  const itemReasons = detail.checks.filter((check) => check.reason_code !== null);

  useEffect(() => {
    if (!selection?.target) return;
    const pane = document.getElementById(selection.target);
    const anchor = pane?.querySelector('mark') ?? pane;
    anchor?.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, [selection]);

  function select(check: CheckResult, target?: string | null) {
    if (target === undefined && selection?.check.check_id === check.check_id) {
      setSelection(undefined);
      return;
    }
    const first = check.evidence.map((item) => evidenceTarget(detail, item)).find((item) => item.id);
    setSelection({ check, target: target === undefined ? first?.id : target ?? undefined });
  }

  return <>
    <div className="result-header">
      <PageHeading title="판정 상세" context="판정 결과">
        {detail.source?.title ?? (detail.source ? '제목 없음' : '원문 없음')}{detail.source?.source_type && ` · ${sourceLabels[detail.source.source_type]}`}
      </PageHeading>
      <ButtonLink href="#/evaluations">판정 목록</ButtonLink>
    </div>
    {detail.is_demo && <section className="su-notice su-notice--warn demo-banner" aria-label="예시 데이터">
      <div><strong>예시 데이터</strong>
        <p>미리 저장한 판정 결과입니다. 이 PC에서 실행한 판정이 아닙니다.</p>
        <dl>
          <div><dt>판정 시각</dt><dd>{formatDate(detail.created_at)}</dd></div>
          <div><dt>판정기 버전</dt><dd>{detail.versions.judge_version}</dd></div>
          <div><dt>LLM 모델</dt><dd>{detail.llm.model}</dd></div>
        </dl>
      </div>
    </section>}
    {!!detail.validation_scope?.length && <section className="su-notice su-notice--warn validation-notice" aria-label="검증 범위">
      <div>
        <strong>검증 범위</strong>
        <ul>{detail.validation_scope.map((code) => <li key={code}>{validationMessages[code]}</li>)}</ul>
      </div>
    </section>}
    <div className="workspace-grid result-grid">
      <Summary detail={detail} gates={gates} selected={selection?.check} select={select} />
      <div className="form-stack">
        <Comparison detail={detail} selected={selection?.check} />
        <CheckGroup title="자동 판정" label="결정에 반영돼요" checks={gates} detail={detail} selected={selection?.check}
          select={select} />
        <CheckGroup title="참고 지적" label="개선에 참고할 수 있어요" checks={diagnostics} detail={detail} selected={selection?.check}
          select={select} />
        <CheckGroup title="값 표시" label="대본에서 계산한 값이에요" checks={measurements} detail={detail} selected={selection?.check}
          select={select} />
        {!detail.checks.length && <section className="su-card"><h2 className="su-section-title">검사 결과</h2>
          <p className="su-hint">현재 정책에서 실행한 검사가 없어요.</p></section>}
        <LlmCalls calls={detail.llm_calls} />
        <details className="su-card version-details"><summary>판정 진단 정보</summary>
          <dl className="result-versions">
            <dt>이유 코드</dt><dd><code>{detail.reason_codes.join(', ') || '—'}</code></dd>
            {!!detail.checks.length && <><dt>검사 ID</dt><dd><code>{detail.checks.map((check) => check.check_id).join(', ')}</code></dd></>}
            {!!itemReasons.length && <><dt>검사별 이유 코드</dt><dd><ul className="reason-list">{itemReasons.map((check) =>
              <li key={check.check_id}>{check.check_name} <code>{check.reason_code}</code></li>)}</ul></dd></>}
            {!!detail.llm_calls.length && <><dt>LLM 호출 ID</dt><dd><code>{[...new Set(detail.llm_calls.map((call) => call.call_type))].join(', ')}</code></dd></>}
            <dt>정책 버전</dt><dd>{detail.versions.policy_version_id}</dd>
            <dt>프롬프트 버전</dt><dd>{detail.versions.prompt_version}</dd>
            <dt>판정기 버전</dt><dd>{detail.versions.judge_version}</dd>
            <dt>판정 ID</dt><dd>{detail.evaluation_id}</dd>
            {detail.script.shortus_script_id && <><dt>쇼더스 대본 ID</dt><dd>{detail.script.shortus_script_id}</dd></>}
          </dl>
        </details>
      </div>
    </div>
  </>;
}

export function EvaluationDetail({ jobId }: { jobId: string }) {
  const result = useRemote(useCallback((signal) => api.result(jobId, signal), [jobId]));
  if (result.data) return <Result detail={result.data} />;

  return <>
    <PageHeading title="판정 상세" context="판정 결과" />
    {result.loading && <Loading>판정 결과를 불러오는 중…</Loading>}
    {result.error && <ErrorNotice onRetry={result.reload}>{result.error}</ErrorNotice>}
  </>;
}
