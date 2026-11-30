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
  async *chatStream(messages: ChatMessage[], settings: SystemSettings): AsyncGenerator<string> {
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
    });

    if (!res.ok || !res.body) {
      const err = await res.text().catch(() => 'Unknown error');
      throw new Error(err);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const data = line.slice(6).trim();
          if (data === '[DONE]') return;
          try {
            const json = JSON.parse(data);
            const delta = json.choices?.[0]?.delta?.content ?? '';
            if (delta) yield delta;
          } catch {
            // skip malformed SSE lines
          }
        }
      }
    }
  },
};
