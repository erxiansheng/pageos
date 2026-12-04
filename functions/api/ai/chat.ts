import type { EventContext } from '@cloudflare/workers-types';
import { requireAuth, jsonResponse } from '../_middleware';

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

interface AIChatRequest {
  messages: { role: string; content: string }[];
  provider?: string;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  accountId?: string;
}

export const onRequestPost: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const kv = auth.kv;

  let body: AIChatRequest;
  try { body = await request.json(); } catch { return jsonResponse({ ok: false, error: 'Invalid JSON' }, { status: 400 }); }

  if (!body.messages?.length) {
    return jsonResponse({ ok: false, error: 'No messages' }, { status: 400 });
  }

  // Load settings from KV for fallback config
  const settingsData = await kv.get('settings:system');
  const stored = settingsData ? JSON.parse(settingsData) : {};

  const provider = body.provider || stored.aiProvider || 'openai';
  const apiKey = body.apiKey || stored.aiApiKey || '';
  const model = body.model || stored.aiModel || 'gpt-4o-mini';
  const baseUrl = body.baseUrl || stored.aiBaseUrl || '';
  const accountId = body.accountId || stored.aiAccountId || '';

  if (!apiKey) {
    return jsonResponse({ ok: false, error: 'No API key configured. Configure in Settings > AI.' }, { status: 400 });
  }

  let upstreamUrl: string;
  let headers: Record<string, string>;
  let requestBody: unknown;

  if (provider === 'cloudflare') {
    if (!accountId) return jsonResponse({ ok: false, error: 'Cloudflare Account ID required' }, { status: 400 });
    upstreamUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`;
    headers = {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    };
    requestBody = {
      messages: body.messages,
      stream: true,
    };
  } else if (provider === 'gemini') {
    upstreamUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?key=${apiKey}&alt=sse`;
    headers = { 'Content-Type': 'application/json' };
    // Convert to Gemini format
    const geminiParts = body.messages
      .filter(m => m.role !== 'system')
      .map(m => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.content }],
      }));
    const system = body.messages.filter(message => message.role === 'system');
    requestBody = {
      contents: geminiParts,
      ...(system.length ? { systemInstruction: { parts: system.map(message => ({ text: message.content })) } } : {}),
    };
  } else {
    // OpenAI compatible (openai or custom)
    upstreamUrl = baseUrl ? `${baseUrl.replace(/\/+$/, '')}/chat/completions` : 'https://api.openai.com/v1/chat/completions';
    headers = {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    };
    requestBody = {
      model,
      messages: body.messages,
      stream: true,
    };
  }

  // Proxy the upstream SSE stream back to the client
  const upstream = await fetch(upstreamUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(requestBody),
  });

  if (!upstream.ok) {
    const errText = await upstream.text();
    return jsonResponse({ ok: false, error: `Upstream error ${upstream.status}: ${errText}` }, { status: 502 });
  }

  // Stream the response through
  return new Response(upstream.body, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no',
    },
  });
};
