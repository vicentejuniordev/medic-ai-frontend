// Synthetic UI fixtures; these are not editorially approved health materials.
import assert from 'node:assert/strict';
export async function exerciseFixtures(browser, base) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));
  const at = '2026-12-04T12:00:00.000Z';
  const first = { id: 'conversation-1', title: 'Conversa de teste', createdAt: at, updatedAt: at };
  const second = { ...first, id: 'conversation-2', title: 'Segunda conversa' };
  const user = { id: 'user-1', clientMessageId: 'attempt-1', role: 'user', status: 'completed', content: 'Pergunta de teste', createdAt: at, sources: [] };
  const assistant = { ...user, id: 'assistant-1', role: 'assistant', status: 'failed', content: '', createdAt: '2026-12-04T12:00:00.001Z' };
  const sources = [{ title: 'Fonte de teste A', url: 'https://example.org/a' }, { title: 'Fonte de teste B', url: 'https://example.org/b' }];
  const resource = { id: 'r1', title: 'Material sintético A', description: 'Descrição de teste', topicId: 'test', topic: { id: 'test', title: 'Tema sintético' }, url: 'https://example.org/a' };
  let deleted = false, deleteFails = true;
  const sends = [];
  const resources = [];
  await page.route('**/api/v1/**', async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname;
    const reply = (json, status = 200, headers) => route.fulfill({ status, json, headers });
    if (path.endsWith('/capabilities')) return reply({ chatMode: 'grounded-experimental' });
    if (path.endsWith('/sessions')) return reply({ expiresAt: '2027-01-03T12:00:00.000Z' }, 201);
    if (path.endsWith('/topics')) return reply({ items: [{ id: 'test', title: 'Tema sintético', description: 'Teste', question: 'Teste?', icon: 'unknown', color: 'blue' }], nextCursor: null });
    if (path.endsWith('/resources')) {
      resources.push(url.searchParams.get('q'));
      const q = url.searchParams.get('q');
      return reply({ items: q ? [] : [url.searchParams.has('cursor') ? { ...resource, id: 'r2', title: 'Material sintético B' } : resource], nextCursor: q || url.searchParams.has('cursor') ? null : 'resource-next' });
    }
    if (path.endsWith('/messages')) {
      if (request.method() === 'POST') {
        sends.push(request.postDataJSON());
        if (sends.length === 1) return reply({ error: { code: 'RATE_LIMITED', message: 'Aguarde para repetir.' } }, 429, { 'Retry-After': '1' });
        return reply({ userMessage: user, assistantMessage: { ...assistant, status: 'completed', content: 'Resposta sintética', sources } });
      }
      if (path.includes('conversation-2')) return reply({ items: [user, { ...assistant, status: 'pending' }], nextCursor: null });
      return reply({ items: url.searchParams.has('cursor') ? [assistant] : [user], nextCursor: url.searchParams.has('cursor') ? null : 'message-next' });
    }
    if (request.method() === 'DELETE') {
      if (deleteFails) { deleteFails = false; return reply({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Exclusão indisponível.' } }, 503); }
      deleted = true; return route.fulfill({ status: 204 });
    }
    if (path.endsWith('/conversations')) return reply({ items: deleted ? [] : [url.searchParams.has('cursor') ? second : first], nextCursor: deleted || url.searchParams.has('cursor') ? null : 'conversation-next' });
    throw new Error(`Unexpected fixture route ${request.method()} ${path}`);
  });
  const button = name => page.getByRole('button', { name, exact: true });
  async function openMenu() { await button('Abrir navegação').click(); }
  try {
    await page.goto(base);
    await page.waitForFunction(() => !document.querySelector('.new-chat')?.disabled);
    await page.getByText('IA experimental', { exact: false }).first().waitFor({ state: 'attached' });
    await openMenu();
    await button('Carregar mais conversas').click();
    await page.waitForFunction(() => document.querySelectorAll('.history-item').length === 2);
    await button('Conversa de teste').click();
    await button('Carregar próximas mensagens').waitFor();
    await button('Carregar próximas mensagens').click();
    await button('Verificar ou repetir resposta').click();
    await page.getByRole('alert').filter({ hasText: 'Aguarde para repetir' }).waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Repetir envio' && !b.disabled));
    await button('Repetir envio').click();
    await page.getByRole('link', { name: 'Fonte de teste B' }).waitFor();
    assert.equal(await page.locator('.source-link').count(), 2);
    assert.equal(await page.locator('.message').count(), 2);
    assert.deepEqual(sends[0], sends[1]); assert.equal(sends[0].clientMessageId, user.clientMessageId);
    // Failed deletion keeps the visible conversation and allows another attempt.
    page.once('dialog', dialog => dialog.accept()); await button('Excluir conversa').click();
    await page.getByRole('alert').filter({ hasText: 'Exclusão indisponível' }).waitFor();
    assert.equal(await page.locator('.message').count(), 2);
    await openMenu(); await button('Segunda conversa').click();
    await page.getByText('Resposta pendente.', { exact: true }).waitFor();
    await button('Verificar ou repetir resposta').click();
    await page.getByRole('link', { name: 'Fonte de teste A' }).waitFor();
    await openMenu(); await button('Biblioteca de saúde').click();
    await page.getByRole('heading', { name: 'Material sintético A' }).waitFor();
    await button('Carregar mais materiais').click();
    await page.getByRole('heading', { name: 'Material sintético B' }).waitFor();
    await page.getByLabel('Buscar conteúdo').fill('Busca sintética');
    await page.getByRole('status').filter({ hasText: 'Nenhum conteúdo encontrado' }).waitFor();
    assert.ok(resources.includes('Busca sintética'));
    assert.equal(await page.locator('.resource-card').count(), 0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false, 'mobile viewport has no horizontal overflow');
    assert.deepEqual(failures, []);
    console.log('PASS: fixtures mobile — paginação, fontes múltiplas, 429/Retry-After, retomada failed/pending, exclusão com falha, busca e layout sem overflow.');
  } finally { await context.close(); }
}
