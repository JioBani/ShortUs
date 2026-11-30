import { useEffect, useRef, useState } from 'react';
import { api, llmErrorMessage, type Schema } from '../api/client';
import { ErrorNotice, formatDate, Loading } from '../shared';
import { providerStates, type ProviderHealth } from './new-job';

type Session = Schema['ConnectSession'];

const loginFailures = {
  device_code_disabled: 'ChatGPT 보안 설정에서 기기 코드 로그인을 켠 뒤 다시 연결해 주세요.',
  expired: '연결 시간이 만료됐습니다. 다시 연결을 시작해 주세요.',
  rejected: '승인이 거부됐습니다. 계정을 확인한 뒤 다시 시도해 주세요.',
  login_not_saved: '로그인이 저장되지 않았습니다. 다시 연결해 주세요.',
  process_error: 'CLI 연결 중 오류가 발생했습니다. 설치 상태와 버전을 확인해 주세요.',
  browser_unavailable: '로그인 창을 열 수 없습니다. WSL에서 Windows 프로그램 실행(interop)이 켜져 있는지 확인해 주세요.',
} satisfies Record<NonNullable<Session['error_code']>, string>;

const testFailures = {
  llm_auth_failed: '인증에 실패했습니다. 연결한 계정의 로그인 상태를 확인해 주세요.',
  timeout: '시간 안에 응답하지 않았습니다. 잠시 후 다시 시도해 주세요.',
  process_error: 'CLI 실행이 실패했습니다. 설치 상태와 버전을 확인해 주세요.',
} satisfies Record<NonNullable<Schema['LlmTestResult']['error_code']>, string>;

function isActive(session: Session | null) {
  return session?.state === 'starting' || session?.state === 'waiting' || session?.state === 'verifying';
}

function safeDeviceUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function Command({ command }: { command: string }) {
  const [message, setMessage] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setMessage('명령을 복사했습니다.');
    } catch {
      setMessage('명령을 선택하여 복사해 주세요.');
    }
  }
  return <div className="command-line">
    <code>{command}</code>
    <button type="button" className="su-btn su-btn--compact" onClick={copy}>명령 복사</button>
    {message && <p className="su-hint" role="status">{message}</p>}
  </div>;
}

function ConnectionChallenge({ session, primary }: { session: Session; primary: boolean }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const remaining = Math.max(0, Math.ceil((Date.parse(session.expires_at) - now) / 1000));
  const countdown = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;
  const url = safeDeviceUrl(session.verification_url);

  if (!remaining) return <p className="su-hint" role="status">연결 시간이 만료됐는지 확인하는 중이에요.</p>;

  return <>
    <p className="su-hint su-num">남은 시간 {countdown}</p>
    {session.method === 'device_code' && session.user_code && url && <>
      <p>인증 페이지를 열고 아래 코드를 입력해 주세요.</p>
      <div className="device-actions">
        <code className="device-code">{session.user_code}</code>
        <a className={`su-btn${primary ? ' su-btn--primary' : ''}`} href={url} target="_blank" rel="noopener noreferrer">인증 페이지 열기</a>
      </div>
    </>}
    {session.method === 'browser' && <p>브라우저에 로그인 창이 열렸습니다. 열린 창에서 로그인을 마쳐 주세요.</p>}
  </>;
}

export function LlmProviderSettings({ provider, refreshHealth, highlighted, primary, onStart }: {
  provider: ProviderHealth;
  refreshHealth: () => void;
  highlighted: boolean;
  primary: boolean;
  onStart: () => void;
}) {
  const id = provider.provider;
  const isSystem = provider.profile === 'system';
  const canManage = !isSystem && provider.state !== 'not_installed';
  const subscription = canManage && (provider.methods.includes('device_code') || provider.methods.includes('browser'));
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState('');
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [pollError, setPollError] = useState('');
  const [notice, setNotice] = useState('');
  const sawActive = useRef(false);
  const card = useRef<HTMLElement>(null);

  useEffect(() => {
    if (highlighted) card.current?.scrollIntoView({ block: 'start' });
  }, [highlighted]);

  useEffect(() => {
    if (!subscription || busy || provider.state === 'connected') return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const next = await api.getLlmConnect(id, controller.signal);
        if (controller.signal.aborted) return;
        setSession(next);
        if (isActive(next)) {
          sawActive.current = true;
          timer = setTimeout(poll, 3000);
        } else if (sawActive.current || provider.state === 'connecting') {
          sawActive.current = false;
          refreshHealth();
        }
      } catch (problem) {
        if (!controller.signal.aborted) setPollError(llmErrorMessage(problem));
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [busy, id, provider.state, refreshHealth, revision, subscription]);

  async function act(label: string, operation: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    setNotice('');
    setError('');
    setPollError('');
    try {
      await operation();
    } catch (problem) {
      setError(llmErrorMessage(problem));
    } finally {
      setBusy('');
    }
  }

  async function start() {
    onStart();
    setSession(null);
    const next = await api.startLlmConnect(id);
    setSession(next);
    sawActive.current = isActive(next);
    if (next.state === 'connected') refreshHealth();
  }

  async function cancel() {
    await api.cancelLlmConnect(id);
    sawActive.current = false;
    setSession(null);
    setNotice('진행 중인 인증을 취소했습니다.');
    refreshHealth();
  }

  async function test() {
    const result = await api.testLlm(id);
    if (result.ok) {
      setNotice(`동작을 확인했습니다. ${result.model} · ${result.latency_ms.toLocaleString('ko-KR')}ms`);
      refreshHealth();
    } else {
      setError(result.error_code ? testFailures[result.error_code] : '동작 확인에 실패했습니다.');
    }
  }

  const active = subscription && provider.state !== 'connected' && isActive(session);
  const state = active ? 'connecting' : provider.state;
  const pendingConnection = active || state === 'connecting';
  const unavailable = provider.state === 'not_installed';
  const connected = state === 'connected';
  const failure = session?.state === 'expired' ? 'expired' :
    session?.state === 'failed' ? session.error_code ?? 'process_error' : null;
  const failureMessage = failure === 'expired' && session?.method === 'browser'
    ? '연결 시간이 만료됐습니다. 창이 열리지 않았다면 기본 브라우저를 확인한 뒤 다시 연결해 주세요.'
    : failure && loginFailures[failure];

  return <section className="su-card provider-card" ref={card} aria-label={`${id} 연결 설정`}>
    <div className="card-top">
      <h3 className="su-section-title">{id}</h3>
      <span className="su-status" data-tone={connected ? 'ok' : pendingConnection ? 'busy' : state === 'failed' ? 'fail' : 'warn'}>
        {providerStates[state]}
      </span>
    </div>
    {provider.version && <p className="su-hint">CLI 버전 {provider.version}</p>}
    {isSystem && <p className="su-hint">이 PC의 기존 로그인 사용 중</p>}
    {unavailable && !isSystem && provider.setup_command && <>
      <p>WSL 터미널에서 CLI를 설치한 뒤 상태를 다시 확인해 주세요.</p>
      <Command command={provider.setup_command} />
      <button type="button" className="su-btn provider-action" onClick={refreshHealth}>설치 상태 다시 확인</button>
    </>}
    {pendingConnection && <>
      {active && session?.state === 'waiting' ? <ConnectionChallenge session={session} primary={primary} /> :
        <Loading>{session?.state === 'verifying' ? '로그인이 저장됐는지 확인 중…' : '연결 상태 확인 중…'}</Loading>}
      {subscription && <button type="button" className="su-btn provider-action" disabled={!!busy}
        onClick={() => void act('연결 취소 중…', cancel)}>연결 취소</button>}
    </>}
    {failureMessage && !connected && !pendingConnection && <ErrorNotice>{failureMessage}</ErrorNotice>}
    {pollError && !connected && <ErrorNotice onRetry={() => {
      setPollError('');
      setRevision((value) => value + 1);
    }}>{pollError}</ErrorNotice>}
    {connected && <>
      <p>구독 로그인 · {provider.verified_at ? '동작 확인됨' : '설정됨'}</p>
      {provider.verified_at && <p className="su-hint">확인 시각 {formatDate(provider.verified_at)}</p>}
      <div className="provider-actions">
        <button type="button" className="su-btn" disabled={!!busy} aria-describedby={`${id}-test-help`}
          onClick={() => void act('동작 확인 중…', test)}>동작 확인</button>
        {subscription && <button type="button" className="su-btn su-btn--danger" disabled={!!busy}
          onClick={() => void act('연결 해제 중…', async () => {
            await api.disconnectLlm(id);
            setSession(null);
            setNotice('이 앱에서만 연결을 끊었습니다. 계정의 로그인 기록은 각 서비스의 계정 설정에서 끊을 수 있습니다.');
            refreshHealth();
          })}>연결 해제</button>}
      </div>
      <p className="su-hint" id={`${id}-test-help`}>짧은 호출을 한 번 실행하며 구독 사용 한도를 쓸 수 있어요.</p>
    </>}
    {!connected && !pendingConnection && subscription && <button type="button"
      className={`su-btn provider-action${primary ? ' su-btn--primary' : ''}`}
      disabled={!!busy} onClick={() => void act('연결 시작 중…', start)}>구독 로그인 연결</button>}
    {busy && <Loading>{busy}</Loading>}
    {error && <ErrorNotice>{error}</ErrorNotice>}
    {notice && <div className="su-notice su-notice--success" role="status">{notice}</div>}
  </section>;
}
