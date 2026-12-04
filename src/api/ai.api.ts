import type { SystemSettings } from '@/store/system.store';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

function isLoopback(url: URL) {
  return url.hostname === 'localhost' || url.hostname === '[::1]' || /^127\.(?:\d{1,3}\.){2}\d{1,3}$/.test(url.hostname);
}

function customEndpoint(base: string) {
  let url;
  try { url = new URL(base); }
  catch { throw new Error('请输入完整的 API 基础地址，例如 http://localhost:11434/v1。'); }
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopback(url))) ||
    url.username || url.password || url.hash || url.search) {
    throw new Error('API 基础地址须使用 HTTPS 或本机 HTTP，地址中请勿包含账号、密码、查询参数或片段。');
  }
  const path = url.pathname.replace(/\/+$/, '');
  url.pathname = path.endsWith('/chat/completions') ? path : path + '/chat/completions';
  return url;
}

export function apiConfigIssue(settings: SystemSettings) {
  if (!settings.aiModel.trim()) return '请输入模型名称。';
  if (settings.aiProvider !== 'custom' && !settings.aiApiKey.trim()) return '请输入该服务的 API 密钥。';
  if (settings.aiProvider === 'cloudflare' && !settings.aiAccountId.trim()) return '请输入 Cloudflare Account ID。';
  if (settings.aiProvider === 'custom') {
    try { customEndpoint(settings.aiBaseUrl.trim()); }
    catch (error) { return (error as Error).message; }
  }
}

function createRequest(messages: ChatMessage[], settings: SystemSettings) {
  const issue = apiConfigIssue(settings);
  if (issue) throw new Error(issue);
  const model = settings.aiModel.trim();
  const key = settings.aiApiKey.trim();
  const headers = new Headers({ 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' });
  if (settings.aiProvider === 'gemini') {
    headers.set('x-goog-api-key', key);
    const endpoint = new URL(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model.replace(/^models\//, ''))}:streamGenerateContent?alt=sse`);
    const contents = messages.filter(message => message.role !== 'system').map(message => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }],
    }));
    const parts = messages.filter(message => message.role === 'system').map(message => ({ text: message.content }));
    return { endpoint, headers, body: { contents, ...(parts.length ? { systemInstruction: { parts } } : {}) } };
  }

  if (key) headers.set('Authorization', 'Bearer ' + key);
  if (settings.aiProvider === 'cloudflare') {
    const account = encodeURIComponent(settings.aiAccountId.trim());
    const name = model.split('/').map(segment => encodeURIComponent(segment).replace(/^%40/i, '@')).join('/');
    return {
      endpoint: new URL(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${name}`),
      headers, body: { messages, stream: true },
    };
  }

  const endpoint = settings.aiProvider === 'custom' ? customEndpoint(settings.aiBaseUrl.trim()) :
    new URL('https://api.openai.com/v1/chat/completions');
  return { endpoint, headers, body: { model, messages, stream: true } };
}

type Reply = {
  error?: unknown;
  success?: boolean;
  choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
  response?: string;
  result?: { response?: string };
  candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
};

function readReply(reply: Reply) {
  if (reply.error || reply.success === false) throw new Error('模型 API 拒绝了请求，请检查模型和服务配置。');
  const text = reply.choices?.[0]?.delta?.content ?? reply.choices?.[0]?.message?.content ??
    reply.response ?? reply.result?.response ??
    reply.candidates?.[0]?.content?.parts?.filter(part => !part.thought).map(part => part.text ?? '').join('');
  return typeof text === 'string' ? text : '';
}

function responseError(status: number) {
  if (status === 401 || status === 403) return `模型 API 拒绝访问（HTTP ${status}），请检查 API 密钥和模型权限。`;
  if (status === 404) return '模型 API 返回 HTTP 404，请检查基础地址和模型名称。';
  if (status === 429) return '模型 API 返回 HTTP 429，请检查服务额度或稍后重试。';
  return `模型 API 请求失败（HTTP ${status}）。`;
}

export const aiApi = {
  async *chatStream(messages: ChatMessage[], settings: SystemSettings, signal?: AbortSignal): AsyncGenerator<string> {
    const { endpoint, headers, body } = createRequest(messages, settings);
    let res;
    try {
      res = await fetch(endpoint, {
        method: 'POST', headers, body: JSON.stringify(body),
        mode: 'cors', credentials: 'omit', redirect: 'error', cache: 'no-store', signal,
      });
    } catch (error) {
      signal?.throwIfAborted();
      if (!(error instanceof TypeError)) throw error;
      throw new Error(isLoopback(endpoint) ?
        '浏览器无法连接本机模型。请确认模型服务已启动，已允许本站跨域访问，并检查浏览器的本地网络权限。' :
        '浏览器无法连接模型 API。请检查网络、API 地址和服务端的跨域（CORS）配置。');
    }

    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new Error(responseError(res.status));
    }

    if (res.headers.get('Content-Type')?.toLowerCase().includes('application/json')) {
      const text = readReply(await res.json());
      if (text) yield text;
      return;
    }

    if (!res.body) throw new Error('模型 API 没有返回响应内容。');
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let event: string[] = [];
    try {
      while (true) {
        const { done, value } = await reader.read();
        buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        if (done) lines.push(buffer, '');
        for (const raw of lines) {
          const line = raw.replace(/\r$/, '');
          if (line.startsWith('data:')) event.push(line.slice(5).trimStart());
          if (line || !event.length) continue;
          const data = event.join('\n');
          event = [];
          if (data.trim() === '[DONE]') return;
          let reply: Reply;
          try { reply = JSON.parse(data); }
          catch { continue; }
          if (!reply || typeof reply !== 'object') continue;
          const text = readReply(reply);
          if (text) yield text;
        }
        if (done) break;
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  },
};
