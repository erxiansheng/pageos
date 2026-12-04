import type { SystemSettings } from '@/store/system.store';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export const aiApi = {
  /**
   * Streaming chat - returns an async generator of text chunks.
   * The server proxies to the configured AI provider.
   */
  async *chatStream(messages: ChatMessage[], settings: SystemSettings, signal?: AbortSignal): AsyncGenerator<string> {
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages,
        stream: true,
        provider: settings.aiProvider,
        apiKey: settings.aiApiKey,
        model: settings.aiModel,
        baseUrl: settings.aiBaseUrl,
        accountId: settings.aiAccountId,
      }),
      credentials: 'include',
      signal,
    });

    if (!res.ok || !res.body) {
      const err = await res.text().catch(() => 'Unknown error');
      throw new Error(err);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        if (done && buffer) lines.push(buffer);
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') return;
          try {
            const json = JSON.parse(data);
            const text = json.choices?.[0]?.delta?.content ?? json.response ??
              json.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? '').join('');
            if (typeof text === 'string' && text) yield text;
          } catch { /* skip malformed SSE lines */ }
        }
        if (done) break;
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  },
};
