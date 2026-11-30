import { KeyRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api/client';
import { ErrorNotice, PageHeading, useRemote } from '../shared';
import { LlmProviderSettings } from './llm-provider-settings';
import { HealthPanel } from './new-job';

export function Settings({ initialProvider }: { initialProvider: string | null }) {
  const health = useRemote(api.health, true);
  const [preferredProvider, setPreferredProvider] = useState(initialProvider);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ success: boolean; message: string }>();
  const pendingProviders = health.data?.llm.filter(({ state, profile, methods }) =>
    profile === 'app' && methods.length > 0 && state !== 'connected' && state !== 'not_installed',
  ) ?? [];
  const needsShortusKey = health.data?.shortus.key_valid !== true;
  const primaryProvider = pendingProviders.find(({ state }) => state === 'connecting')
    ?? pendingProviders.find(({ provider }) => provider === preferredProvider)
    ?? (needsShortusKey ? undefined :
      pendingProviders.find(({ provider }) => provider === health.data?.default_provider) ?? pendingProviders[0]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const key = String(new FormData(form).get('shortus-key') ?? '').trim();
    form.reset();
    setNotice(undefined);
    if (!key) {
      setNotice({ success: false, message: '쇼더스 API 키를 입력해 주세요.' });
      return;
    }
    setSaving(true);
    try {
      await api.saveKey(key);
      setNotice({ success: true, message: '쇼더스 API 키를 저장했습니다.' });
      health.reload();
    } catch (problem) {
      setNotice({ success: false, message: errorMessage(problem) });
    } finally {
      setSaving(false);
    }
  }

  return <>
    <PageHeading title="설정" context="서비스 연동">쇼더스 API 키를 설정하고 판정에 쓸 LLM 공급자를 연결해 주세요.</PageHeading>
    <div className="workspace-grid">
      <div className="form-stack">
        <form className="su-card form-card" onSubmit={submit}>
          <h2 className="su-section-title"><KeyRound size={17} aria-hidden="true" /> 쇼더스 API 키</h2>
          <label className="field"><span className="su-label">새 쇼더스 API 키</span>
            <input type="password" className="su-input" autoComplete="off" name="shortus-key" required
              aria-describedby="key-help" placeholder="API 키를 입력해 주세요" disabled={saving} />
          </label>
          <p className="su-hint" id="key-help">키는 서버가 실행되는 동안 적용돼요. 서버를 재시작하면 환경 변수의 키를 사용해요.</p>
          {notice && (notice.success ? <div className="su-notice su-notice--success" role="status">{notice.message}</div> :
            <ErrorNotice>{notice.message}</ErrorNotice>)}
          <div className="form-actions"><button type="submit"
            className={`su-btn${needsShortusKey && !primaryProvider ? ' su-btn--primary' : ''}`} disabled={saving}>
            {saving ? '검증 중…' : '키 저장'}
          </button></div>
        </form>
        {health.data && <section className="form-stack" aria-labelledby="llm-settings-title">
          <h2 className="su-section-title" id="llm-settings-title">LLM 공급자 연결</h2>
          {health.data.llm.map((provider) => <LlmProviderSettings key={provider.provider} provider={provider}
            highlighted={initialProvider === provider.provider} primary={primaryProvider?.provider === provider.provider}
            onStart={() => setPreferredProvider(provider.provider)} refreshHealth={health.reload} />)}
          {!health.data.llm.length && <p className="su-hint">등록된 LLM 공급자가 없어요.</p>}
        </section>}
      </div>
      <HealthPanel health={health} showSettingsLink={false} />
    </div>
  </>;
}
