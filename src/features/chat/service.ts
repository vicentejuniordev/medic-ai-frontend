export type Source = { title: string; url: string };
export type Message = { id: string; clientMessageId: string; role: 'user' | 'assistant'; status: 'pending' | 'completed' | 'failed'; content: string; createdAt: string; sources: Source[] };
export type Conversation = { id: string; title: string; createdAt: string; updatedAt: string };
export type Page<T> = { items: T[]; nextCursor: string | null };
export type Topic = { id: string; title: string; description: string; question: string; icon: string; color: string };
export type Resource = { id: string; title: string; description: string; url: string; topicId: string; topic: { id: string; title: string } };
export type MessagePair = { userMessage: Message; assistantMessage: Message };
export class ApiError extends Error {
  status: number;
  code: string;
  retryAfter: number;
  constructor(status: number, code: string, message: string, retryAfter = 0) {
    super(message); this.status = status; this.code = code; this.retryAfter = retryAfter;
  }
}
export const safeUrl = (url: string) => { try { return ['https:', 'http:'].includes(new URL(url).protocol); } catch { return false; } };
// A same-origin reverse proxy also keeps cookie and Origin behavior consistent in production.
export function createApi(baseUrl = '/api/v1', fetcher: typeof fetch = (...args) => fetch(...args), timeoutMs = 40000) {
  async function request<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
    let response: Response;
    try {
      const timeout = AbortSignal.timeout(timeoutMs);
      response = await fetcher(`${baseUrl}${path}`, { method, credentials: 'include',
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body), signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ApiError(0, 'NETWORK_ERROR', 'Não foi possível conectar ao servidor. Verifique a conexão e tente novamente.');
    }
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      const seconds = Number(response.headers.get('Retry-After'));
      throw new ApiError(response.status, data?.error?.code ?? 'HTTP_ERROR', data?.error?.message ?? 'Não foi possível concluir a solicitação.', Number.isFinite(seconds) ? Math.max(0, seconds) : 0);
    }
    if (response.status === 204) return undefined as T;
    try { return await response.json() as T; }
    catch { throw new ApiError(0, 'INVALID_RESPONSE', 'O servidor enviou uma resposta inválida. Tente novamente.'); }
  }
  const pageQuery = (cursor: string | null) => cursor ? `?limit=20&cursor=${encodeURIComponent(cursor)}` : '?limit=20';
  return {
    capabilities: () => request<{ chatMode: 'demonstration' | 'grounded-experimental' }>('/capabilities'),
    session: (signal?: AbortSignal) => request<{ expiresAt: string }>('/sessions', 'POST', undefined, signal),
    conversations: (cursor: string | null = null) => request<Page<Conversation>>(`/conversations${pageQuery(cursor)}`),
    createConversation: () => request<Conversation>('/conversations', 'POST', {}),
    messages: (id: string, cursor: string | null = null) => request<Page<Message>>(`/conversations/${encodeURIComponent(id)}/messages${pageQuery(cursor)}`),
    send: (id: string, content: string, clientMessageId: string) => request<MessagePair>(`/conversations/${encodeURIComponent(id)}/messages`, 'POST', { content, clientMessageId }),
    remove: (id?: string) => request<void>(id ? `/conversations/${encodeURIComponent(id)}` : '/conversations', 'DELETE'),
    topics: (signal?: AbortSignal) => request<Page<Topic>>('/topics', 'GET', undefined, signal),
    resources: (q: string, cursor: string | null = null, signal?: AbortSignal) => {
      const params = new URLSearchParams({ q: q.trim(), limit: '20' });
      if (cursor) params.set('cursor', cursor);
      return request<Page<Resource>>(`/resources?${params}`, 'GET', undefined, signal);
    },
  };
}
export const api = createApi();
export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Não foi possível concluir a solicitação.';
export const retryable = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status === 429 || error.status >= 500 || ['MESSAGE_IN_PROGRESS', 'CONVERSATION_BUSY', 'ATTEMPT_REPLACED'].includes(error.code));
export function mergeMessages(current: Message[], incoming: Message[]): Message[] {
  const byId = new Map(current.map(message => [message.id, message]));
  for (const message of incoming) {
    for (const [id, old] of byId) if (old.clientMessageId === message.clientMessageId && old.role === message.role) byId.delete(id);
    byId.set(message.id, message);
  }
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}
