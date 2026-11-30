import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, errorMessage, type Schema } from '../api/client';
import { ButtonLink, ErrorNotice, Loading, PageHeading } from '../shared';

const stageIndex: Record<Schema['JobStatusValue'], number> = { queued: 1, collecting: 1, judging: 2, done: 3, failed: 1 };
const steps = ['입력', '대본 수집', '판정', '결과'];
const statusLabels = { queued: '대기 중', collecting: '대본 수집 중', judging: '검사 실행 중', done: '판정 완료', failed: '작업 실패' };
const nextActions: Record<Schema['JobFailureCode'], string> = {
  shortus_quota_exhausted: '내일 다시 시도하거나 대본 ID 또는 JSON으로 판정해 주세요.',
  shortus_generation_failed: '대본 ID가 있으면 쇼더스에서 대본을 확인한 뒤 ID로 이어서 판정해 주세요.',
  shortus_timeout: '쇼더스에서 대본 생성 상태를 확인한 뒤 대본 ID로 이어서 판정해 주세요.',
  shortus_busy: '쇼더스의 기존 생성 작업이 끝난 뒤 다시 시도해 주세요.',
  shortus_not_found: '쇼더스에서 대본 ID를 확인하거나 대본 JSON을 입력해 주세요.',
  shortus_auth_failed: '설정에서 쇼더스 API 키를 확인해 주세요.',
  llm_unavailable: '설정에서 공급자 상태를 확인한 뒤 다시 시도해 주세요.',
  interrupted: '서버가 실행 중인지 확인한 뒤 새 판정을 시작해 주세요.',
  internal_error: '서버 상태를 확인한 뒤 새 판정을 시작해 주세요.',
};

export function JobProgress({ jobId }: { jobId: string }) {
  const [job, setJob] = useState<Schema['JobStatus']>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let ticker: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const next = await api.job(jobId, controller.signal);
        if (controller.signal.aborted) return;
        setJob(next);
        if (next.status === 'done') {
          window.location.replace(`#/jobs/${jobId}/result`);
          return;
        }
        if (next.status !== 'failed') ticker = setTimeout(poll, 2000);
      } catch (problem) {
        if (!controller.signal.aborted) setError(errorMessage(problem));
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(ticker); };
  }, [jobId, retry]);

  const status = job?.status ?? 'queued';
  const current = stageIndex[status === 'failed' ? job?.failure_detail?.stage ?? status : status];

  return <>
    <PageHeading title="판정 진행 상태" context="새 판정">판정이 끝나면 결과가 자동으로 표시돼요.</PageHeading>
    {error && <ErrorNotice onRetry={() => { setError(''); setRetry((value) => value + 1); }}>{error}</ErrorNotice>}
    {job?.status === 'failed' && <ErrorNotice>
      <strong>{job.failure_detail?.message ?? '판정 작업이 실패했습니다.'}</strong>
      {job.failure_code && <><div className="failure-code">{job.failure_code}</div><p>{nextActions[job.failure_code]}</p></>}
    </ErrorNotice>}
    <section className="su-card progress-card">
      <ol className="su-stepper">
        {steps.map((label, index) => <li className="su-step" key={label}
          data-state={index < current ? 'done' : index > current ? 'upcoming' : status === 'failed' ? 'failed' : 'current'}
          aria-current={index === current ? 'step' : undefined}>
          <span className="su-step-label"><span className="su-step-dot">{index < current ? <Check size={14} aria-hidden="true" /> : index + 1}</span>{label}</span>
          {index < steps.length - 1 && <span className="su-step-line" />}
        </li>)}
      </ol>
      <div role="status" className="progress-state">
        {!job && !error ? <Loading>작업을 확인하는 중…</Loading> :
          <span className="su-status" data-tone={status === 'failed' ? 'fail' : error ? 'warn' : 'busy'}>
            {error ? '상태 확인 중단' : statusLabels[status]}
          </span>}
      </div>
      <p className="su-hint job-id">작업 ID {jobId}</p>
      {job?.shortus_script_id && <p className="su-hint job-id">쇼더스 대본 ID {job.shortus_script_id}</p>}
      {status === 'failed' && <div className="row-actions">
        <ButtonLink href="#/new">새 판정</ButtonLink>
        {job?.failure_code === 'shortus_auth_failed' && <ButtonLink href="#/settings">연동 설정</ButtonLink>}
        {job?.shortus_script_id && <ButtonLink primary href={`#/new?scriptId=${encodeURIComponent(job.shortus_script_id)}`}>대본 ID로 이어서 판정</ButtonLink>}
      </div>}
    </section>
  </>;
}
