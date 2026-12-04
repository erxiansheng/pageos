import { useState } from 'react';
import { apiConfigIssue } from '@/api/ai.api';
import { useSystemStore } from '@/store/system.store';
import { AssistantSelect } from './AssistantSelect';
import './ai-chat.css';

const providers = [
  { value: 'openai', label: 'OpenAI' },
  { value: 'cloudflare', label: 'Cloudflare AI' },
  { value: 'gemini', label: 'Google Gemini' },
  { value: 'custom', label: '自定义 (OpenAI 兼容)' },
] as const;

export function AIConfig({ onBack }: { onBack?: () => void }) {
  const { settings, setSettings, addNotification } = useSystemStore();
  const [form, setForm] = useState({ ...settings });
  const [issue, setIssue] = useState('');
  const save = () => {
    const invalid = apiConfigIssue(form);
    if (invalid) { setIssue(invalid); return; }
    const { aiProvider, aiApiKey, aiModel, aiAccountId, aiBaseUrl } = form;
    setSettings({ aiMode: 'api', aiProvider, aiApiKey: aiApiKey.trim(), aiModel: aiModel.trim(), aiAccountId: aiAccountId.trim(), aiBaseUrl: aiBaseUrl.trim() });
    addNotification({ title: 'AI 设置已保存到本机', type: 'success' });
    setIssue('');
    onBack?.();
  };

  return (
    <form className="assistant-config" onSubmit={event => { event.preventDefault(); save(); }}>
      <h3>API 模型设置</h3>
      <p>浏览器直接连接所选模型服务，无需登录大聪明OS。云端 API 需要联网，本机 API 可断网使用。密钥只保存在当前浏览器的设置中。</p>

      <div className="assistant-config-fields">
        <div>
          <span>AI 提供商</span>
          <AssistantSelect label="AI 提供商" value={form.aiProvider} options={providers}
            onSelect={aiProvider => {
              setIssue('');
              setForm(f => f.aiProvider === aiProvider ? f : { ...f, aiProvider, aiApiKey: '' });
            }} />
        </div>
        <label>{form.aiProvider === 'custom' ? 'API Key（按服务要求填写）' : 'API Key'}<input type="password" required={form.aiProvider !== 'custom'} value={form.aiApiKey}
          onChange={e => setForm(f => ({ ...f, aiApiKey: e.target.value }))} autoComplete="off" /></label>
        <label>模型名称<input type="text" required value={form.aiModel}
          onChange={e => setForm(f => ({ ...f, aiModel: e.target.value }))} placeholder="gpt-4o-mini" /></label>
        {form.aiProvider === 'cloudflare' && <label>Cloudflare Account ID<input type="text" required value={form.aiAccountId}
          onChange={e => setForm(f => ({ ...f, aiAccountId: e.target.value }))} /></label>}
        {form.aiProvider === 'custom' && <label>Base URL<input type="url" required value={form.aiBaseUrl}
          onChange={e => setForm(f => ({ ...f, aiBaseUrl: e.target.value }))} placeholder="http://localhost:11434/v1" /></label>}
      </div>

      {form.aiProvider === 'custom' && <p>本机服务需已启动并允许当前网页跨域访问。例如 Ollama 可填写 http://localhost:11434/v1。</p>}
      {issue && <p role="alert">{issue}</p>}
      <div className="assistant-action-buttons">
        <button className="btn-accent" type="submit">保存并使用 API 模型</button>
        {onBack && <button type="button" onClick={onBack}>取消</button>}
      </div>
    </form>
  );
}
