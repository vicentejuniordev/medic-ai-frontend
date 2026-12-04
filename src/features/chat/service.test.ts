import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, createApi, mergeMessages, retryable, safeUrl, type Message } from './service.ts';

test('sessão, JSON, credentials, paginação e DELETE sem corpo seguem o contrato', async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const api = createApi('/api/v1', async (url, init) => {
    calls.push({ url: String(url), init: init! });
    return init?.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ items: [], nextCursor: null });
  });
  await api.session(); await api.createConversation(); await api.messages('id', 'a/b='); await api.remove('id'); await api.remove();
  assert.equal(calls[0].init.credentials, 'include');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers, undefined);
  assert.equal(calls[1].init.body, '{}');
  assert.deepEqual(calls[1].init.headers, { 'Content-Type': 'application/json' });
  assert.equal(calls[2].url, '/api/v1/conversations/id/messages?limit=20&cursor=a%2Fb%3D');
  for (const call of calls.slice(3)) { assert.equal(call.init.method, 'DELETE'); assert.equal(call.init.headers, undefined); assert.equal(call.init.body, undefined); }
});

test('resposta perdida pode ser repetida com o mesmo texto e identificador', async () => {
  const bodies: string[] = [];
  const api = createApi('/api/v1', async (_url, init) => {
    bodies.push(String(init?.body));
    if (bodies.length === 1) throw new TypeError('network failure');
    return Response.json({ userMessage: { id: 'user' }, assistantMessage: { id: 'assistant' } });
  });
  await assert.rejects(api.send('conversation', 'Pergunta', 'stable-id'), error => error instanceof ApiError && retryable(error));
  await api.send('conversation', 'Pergunta', 'stable-id');
  assert.equal(bodies[0], bodies[1]);
});

test('códigos e Retry-After preservados, erros permanentes não permitem retry automático', async () => {
  for (const [status, code, canRetry] of [[400, 'INVALID_REQUEST', false], [403, 'ORIGIN_NOT_ALLOWED', false], [401, 'INVALID_SESSION', false], [404, 'NOT_FOUND', false], [409, 'MESSAGE_CONFLICT', false], [409, 'MESSAGE_IN_PROGRESS', true], [409, 'CONVERSATION_BUSY', true], [409, 'ATTEMPT_REPLACED', true], [429, 'RATE_LIMITED', true], [503, 'CHAT_UNAVAILABLE', true]] as const) {
    const api = createApi('', async () => Response.json({ error: { code, message: 'Falha de teste' } }, { status, headers: { 'Retry-After': '2' } }));
    await assert.rejects(api.send('id', 'text', 'uuid'), error => error instanceof ApiError && error.status === status && error.code === code && error.retryAfter === 2 && retryable(error) === canRetry);
  }
});

test('timeout cancela fetch e permite repetir a mesma tentativa', async () => {
  const api = createApi('', async (_url, init) => new Promise((_resolve, reject) => {
    init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason), { once: true });
  }), 10);
  // Keep the event loop alive because AbortSignal.timeout uses an unref'ed timer.
  const keepAlive = setTimeout(() => {}, 1000);
  try { await assert.rejects(api.send('id', 'text', 'uuid'), error => error instanceof ApiError && error.code === 'NETWORK_ERROR'); }
  finally { clearTimeout(keepAlive); }
});

test('resposta JSON inválida é tratada como falha de protocolo', async () => {
  const api = createApi('', async () => new Response('<html>proxy</html>'));
  await assert.rejects(api.conversations(), error => error instanceof ApiError && error.code === 'INVALID_RESPONSE');
});

test('busca remota codifica filtro e cursor sem perder acentos', async () => {
  let requested = '';
  const api = createApi('', async url => { requested = String(url); return Response.json({ items: [], nextCursor: null }); });
  await api.resources(' vacinação & hábitos ', 'next=');
  const url = new URL(requested, 'http://localhost');
  assert.equal(url.searchParams.get('q'), 'vacinação & hábitos');
  assert.equal(url.searchParams.get('cursor'), 'next=');
});

test('reconciliação troca IDs otimistas pelo par remoto, preserva fontes e não duplica replay', () => {
  const user: Message = { id: 'local-user', clientMessageId: 'stable', role: 'user', status: 'completed', content: 'Pergunta', createdAt: '2026-12-04T12:00:00.000Z', sources: [] };
  const assistant: Message = { ...user, id: 'local-assistant', role: 'assistant', status: 'pending', content: '', createdAt: '2026-12-04T12:00:00.001Z' };
  const pair: Message[] = [{ ...user, id: 'remote-user' }, { ...assistant, id: 'remote-assistant', status: 'completed', content: 'Resposta', sources: [{ title: 'Fonte A', url: 'https://example.org/a' }, { title: 'Fonte B', url: 'https://example.org/b' }] }];
  const merged = mergeMessages([user, assistant], pair);
  assert.deepEqual(merged.map(m => m.id), ['remote-user', 'remote-assistant']);
  assert.equal(merged[1].sources.length, 2);
  assert.deepEqual(mergeMessages(merged, pair), merged);
});

test('links só aceitam HTTP e HTTPS', () => {
  assert.equal(safeUrl('https://example.org'), true);
  for (const url of ['javascript:alert(1)', 'data:text/html,test', 'file:///tmp/test', '/relative']) assert.equal(safeUrl(url), false);
});


test('capacidade informa o modo sem expor configuração sensível', async () => {
  let requested = '';
  const api = createApi('/api/v1', async url => { requested = String(url); return Response.json({ chatMode: 'grounded-experimental' }); });
  assert.deepEqual(await api.capabilities(), { chatMode: 'grounded-experimental' });
  assert.equal(requested, '/api/v1/capabilities');
});
