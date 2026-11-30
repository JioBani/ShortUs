import { History } from 'lucide-react';
import { useCallback, useState } from 'react';
import { api, type DemoFilter, type Schema } from '../api/client';
import { ButtonLink, ErrorNotice, formatDate, Loading, PageHeading, sourceLabels, useRemote, Verdict } from '../shared';

function boundary(date: string, endOfDay = false) {
  if (!date) return undefined;
  const start = new Date(`${date}T00:00:00`);
  if (endOfDay) start.setDate(start.getDate() + 1);
  return start.toISOString();
}

export function Evaluations({ demoOnly }: { demoOnly: boolean }) {
  const [demo, setDemo] = useState<DemoFilter>(demoOnly ? 'only' : 'include');
  const [decision, setDecision] = useState<Schema['Decision'] | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const invalidPeriod = Boolean(from && to && from > to);
  const result = useRemote(useCallback((signal) => invalidPeriod
    ? Promise.resolve(undefined)
    : api.evaluations({ demo, decision: decision || undefined, from: boundary(from), to: boundary(to, true), page }, signal),
  [demo, decision, from, to, page, invalidPeriod]));

  const data = result.data;
  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return <>
    <PageHeading title="판정 목록" context="판정 이력">저장된 판정을 찾아 결과와 근거를 확인할 수 있어요.</PageHeading>
    <section className="su-card form-card" aria-label="판정 목록">
      <div className="filters">
        <label><span className="su-label">데이터 유형</span>
          <select className="su-input" value={demo} onChange={(event) => { setDemo(event.target.value as DemoFilter); setPage(1); }}>
            <option value="include">전체</option><option value="only">예시</option><option value="exclude">내 판정</option>
          </select>
        </label>
        <label><span className="su-label">결정</span>
          <select className="su-input" value={decision} onChange={(event) => { setDecision(event.target.value as typeof decision); setPage(1); }}>
            <option value="">전체</option><option value="PASS">PASS · 통과</option>
            <option value="REVIEW">REVIEW · 확인 필요</option><option value="REVISE">REVISE · 수정 필요</option>
          </select>
        </label>
        <label><span className="su-label">시작일</span><input className="su-input" type="date" value={from}
          onChange={(event) => { setFrom(event.target.value); setPage(1); }} /></label>
        <label><span className="su-label">종료일</span><input className="su-input" type="date" value={to}
          onChange={(event) => { setTo(event.target.value); setPage(1); }} /></label>
      </div>
      {invalidPeriod ? <ErrorNotice>종료일은 시작일 이후로 설정해 주세요.</ErrorNotice> : <>
        {result.loading && <Loading>판정 목록을 불러오는 중…</Loading>}
        {result.error && <ErrorNotice onRetry={result.reload}>{result.error}</ErrorNotice>}
        {data && (data.items.length ? <>
          <div className="table-scroll" tabIndex={0} aria-label="판정 목록 표">
            <table className="su-table evaluation-table">
              <thead><tr><th scope="col">제목</th><th scope="col">결정</th><th scope="col">원문 유형</th><th scope="col">정책</th><th scope="col">판정 시각</th></tr></thead>
              <tbody>{data.items.map((item) => <tr key={item.evaluation_id}>
                <td><a href={`#/jobs/${item.job_id}/result`}>{item.source_title ?? '제목 없음'}</a>
                  {item.is_demo && <span className="su-badge su-badge--outline demo-badge">예시 데이터</span>}
                  {item.shortus_script_id && <p className="su-hint list-id">{item.shortus_script_id}</p>}</td>
                <td><Verdict decision={item.decision} /></td>
                <td>{item.source_type ? sourceLabels[item.source_type] : '—'}</td>
                <td>{item.policy_label}</td><td><time dateTime={item.created_at}>{formatDate(item.created_at)}</time></td>
              </tr>)}</tbody>
            </table>
          </div>
          <nav className="pagination" aria-label="판정 목록 페이지">
            <span className="su-hint">총 {data.total.toLocaleString('ko-KR')}건</span>
            <div className="row-actions">
              <button type="button" className="su-btn" disabled={page === 1} onClick={() => setPage(page - 1)}>이전</button>
              <span className="su-num">{data.page} / {lastPage}</span>
              <button type="button" className="su-btn" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>다음</button>
            </div>
          </nav>
        </> : <div className="su-empty"><History size={26} aria-hidden="true" />
          <p>{decision || from || to ? '조건에 맞는 판정이 없어요.' :
            demo === 'only' ? '아직 저장된 예시 데이터가 없어요.' : '아직 저장된 판정이 없어요.'}</p>
          {page > 1 ? <button type="button" className="su-btn" onClick={() => setPage(1)}>첫 페이지</button> :
            <ButtonLink href="#/new" primary>새 판정</ButtonLink>}
        </div>)}
      </>}
    </section>
  </>;
}
