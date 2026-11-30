import { CircleAlert, CircleCheck, CircleX } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { errorMessage, type Schema } from './api/client';

export const reasonLabels: Record<Schema['DecisionReasonCode'], string> = {
  gate_violation: '결정에 반영되는 검사에서 위반을 확인했어요.',
  gate_unresolved: '확인되지 않은 검사 결과가 있어요.',
  gate_not_measured: '측정하지 못한 검사가 있어요.',
  gate_execution_failed: '실행을 마치지 못한 검사가 있어요.',
  no_gate_passed: '판정 기준을 통과한 검사가 없어 사람이 확인해야 해요.',
  all_gates_passed: '적용되는 판정 기준을 모두 통과했어요.',
};

export const sourceLabels = {
  news: '뉴스', blog: '블로그', community: '커뮤니티', product: '제품 소개', other: '기타',
};

export function formatDate(value: string) {
  return new Date(value).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
}

export function ButtonLink({ href, children, primary }: { href: string; children: ReactNode; primary?: boolean }) {
  return <a href={href} className={`su-btn${primary ? ' su-btn--primary' : ''}`}>{children}</a>;
}

export function PageHeading({ title, context, children }: { title: string; context?: string; children?: ReactNode }) {
  return <header className="page-heading">
    {context && <div className="su-eyebrow">{context}</div>}
    <h1 className="su-h1">{title}</h1>
    {children && <p className="su-sub">{children}</p>}
  </header>;
}

export function Verdict({ decision, large }: { decision: Schema['Decision']; large?: boolean }) {
  const labels = { PASS: '통과', REVIEW: '확인 필요', REVISE: '수정 필요' };
  const Icon = { PASS: CircleCheck, REVIEW: CircleAlert, REVISE: CircleX }[decision];
  return <span className={`su-verdict${large ? ' su-verdict--lg' : ''}`} data-verdict={decision}>
    <Icon size={large ? 18 : 16} aria-hidden="true" /> {decision} · {labels[decision]}
  </span>;
}

export function ErrorNotice({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return <div className="su-notice su-notice--fail notice-stack" role="alert">
    <CircleAlert size={17} aria-hidden="true" />
    <div>{children}</div>
    {onRetry && <button type="button" className="su-btn" onClick={onRetry}>다시 확인</button>}
  </div>;
}

export function Loading({ children = '불러오는 중…' }: { children?: ReactNode }) {
  return <div className="loading" role="status"><span className="su-spinner" aria-hidden="true" />{children}</div>;
}

type RemoteState<T> = { data?: T; error?: string; loading: boolean };

export function useRemote<T>(load: (signal: AbortSignal) => Promise<T>, retainData = false) {
  const [state, setState] = useState<RemoteState<T>>({ loading: true });
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ data: retainData ? current.data : undefined, loading: true }));
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ data, loading: false });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setState((current) => ({ data: retainData ? current.data : undefined, error: errorMessage(error), loading: false }));
        }
      },
    );
    return () => controller.abort();
  }, [load, retainData, revision]);

  return { ...state, reload };
}
