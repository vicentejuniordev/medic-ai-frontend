import { useEffect, useRef, useState } from 'react';
import { api, ApiError, errorMessage, mergeMessages, retryable, type Conversation, type Message } from './service';
type Attempt = { conversationId: string; content: string; clientMessageId: string };
export function useChat() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(true);
  const [chatMode, setChatMode] = useState<'demonstration' | 'grounded-experimental'>('demonstration');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [conversationCursor, setConversationCursor] = useState<string | null>(null);
  const [messageCursor, setMessageCursor] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [retryAt, setRetryAt] = useState(0);
  const lock = useRef(false);
  const active = useRef<string | null>(null);
  const mounted = useRef(false);
  function reset() { setExpiresAt(''); setConversations([]); setMessages([]); setActiveId(null); active.current = null; setAttempt(null); setConversationCursor(null); setMessageCursor(null); setReady(false); }
  async function initialize() {
    const capabilities = await api.capabilities();
    const session = await api.session();
    const page = await api.conversations();
    if (!mounted.current) return;
    reset(); setChatMode(capabilities.chatMode); setExpiresAt(session.expiresAt); setConversations(page.items); setConversationCursor(page.nextCursor); setReady(true);
  }
  async function handleError(cause: unknown) {
    if (!mounted.current) return;
    setError(errorMessage(cause));
    if (cause instanceof ApiError && cause.status === 401) {
      reset();
      try { await initialize(); setError('Sua sessão expirou. Uma nova sessão foi criada; o histórico anterior não está mais acessível.'); }
      catch (error) { setError(errorMessage(error)); }
    }
  }
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await action(); } catch (error) { await handleError(error); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }
  useEffect(() => {
    mounted.current = true;
    void run(initialize);
    return () => { mounted.current = false; };
  }, []);
  async function select(id: string | null) {
    if (!ready) return;
    await run(async () => {
      if (id === null) { active.current = null; setActiveId(null); setMessages([]); setMessageCursor(null); setAttempt(null); return; }
      const page = await api.messages(id);
      active.current = id; setActiveId(id); setMessages(page.items); setMessageCursor(page.nextCursor); setAttempt(null);
    });
  }
  async function deliver(pending: Attempt) {
    const optimistic: Message[] = [
      { id: `local-user-${pending.clientMessageId}`, clientMessageId: pending.clientMessageId, role: 'user', status: 'completed', content: pending.content, createdAt: new Date().toISOString(), sources: [] },
      { id: `local-assistant-${pending.clientMessageId}`, clientMessageId: pending.clientMessageId, role: 'assistant', status: 'pending', content: '', createdAt: new Date(Date.now() + 1).toISOString(), sources: [] },
    ];
    setAttempt(null);
    setMessages(current => current.some(m => m.clientMessageId === pending.clientMessageId) ? current.map(m => m.clientMessageId === pending.clientMessageId && m.role === 'assistant' ? { ...m, status: 'pending' } : m) : mergeMessages(current, optimistic));
    try {
      const pair = await api.send(pending.conversationId, pending.content, pending.clientMessageId);
      setMessages(current => mergeMessages(current, [pair.userMessage, pair.assistantMessage]));
      // A successful send stays successful even if refreshing the sidebar fails.
      const at = new Date().toISOString();
      setConversations(current => current.map(c => c.id === pending.conversationId ? { ...c, title: c.title === 'Nova conversa' ? Array.from(pending.content).slice(0, 55).join('') : c.title, updatedAt: at } : c).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    } catch (cause) {
      setMessages(current => current.map(m => m.clientMessageId === pending.clientMessageId && m.role === 'assistant' ? { ...m, status: 'failed' } : m));
      if (retryable(cause)) { setAttempt(pending); setRetryAt(Date.now() + (cause instanceof ApiError ? Math.max(1, cause.retryAfter) : 1) * 1000); }
      throw cause;
    }
  }
  async function send(question: string) {
    if (!ready || attempt || messageCursor || lock.current || !question.trim() || question.trim().length > 2000) return false;
    let accepted = false;
    await run(async () => {
      let id = active.current;
      if (!id) {
        const conversation = await api.createConversation(); id = conversation.id;
        active.current = id; setActiveId(id); setConversations(current => [conversation, ...current]); setMessages([]); setMessageCursor(null);
      }
      accepted = true;
      await deliver({ conversationId: id, content: question.trim(), clientMessageId: crypto.randomUUID() });
    });
    return accepted;
  }
  async function retry(message?: Message) {
    if (!ready || Date.now() < retryAt) return;
    const pending = attempt ?? (message && active.current ? { conversationId: active.current, content: messages.find(m => m.clientMessageId === message.clientMessageId && m.role === 'user')?.content ?? '', clientMessageId: message.clientMessageId } : null);
    if (!pending?.content) return;
    await run(() => deliver(pending));
  }
  async function remove(id?: string) {
    if (!ready) return;
    await run(async () => {
      await api.remove(id);
      setConversations(current => id ? current.filter(c => c.id !== id) : []);
      if (!id) setConversationCursor(null);
      if (!id || active.current === id) { active.current = null; setActiveId(null); setMessages([]); setMessageCursor(null); setAttempt(null); }
    });
  }
  return { conversations, activeId, messages, busy, ready, chatMode, error, expiresAt, attempt, retryAt,
    select, send, retry, remove, reconnect: () => run(initialize),
    conversationCursor, messageCursor,
    moreConversations: () => run(async () => {
      if (!conversationCursor) return;
      const page = await api.conversations(conversationCursor);
      setConversations(current => [...new Map([...current, ...page.items].map(c => [c.id, c])).values()]); setConversationCursor(page.nextCursor);
    }),
    moreMessages: () => run(async () => {
      if (!active.current || !messageCursor) return;
      const page = await api.messages(active.current, messageCursor);
      setMessages(current => mergeMessages(current, page.items)); setMessageCursor(page.nextCursor);
    }),
  };
}
