// Run only against a local API with an isolated test database.
import assert from 'node:assert/strict';
import { exerciseFixtures } from './browser-fixtures.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
const context = await browser.newContext();
const page = await context.newPage();
const failures = [];
page.on('pageerror', error => failures.push(error.message));
const base = process.env.FRONTEND_URL ?? 'http://localhost:5173';
const button = name => page.getByRole('button', { name, exact: true });
async function send(content) {
  await page.getByLabel('Sua pergunta sobre saúde').fill(content);
  await button('Enviar pergunta').click();
}
async function waitReady() { await page.waitForFunction(() => !document.querySelector('.new-chat')?.disabled); }
try {
  await page.goto(base);
  await waitReady();
  await page.waitForFunction(() => document.querySelectorAll('.topic-card').length === 4);
  const cookies = await context.cookies();
  assert.equal(cookies.find(c => c.name === 'medic_session')?.httpOnly, true);
  // No implicit import, even when legacy content exists.
  await page.evaluate(() => localStorage.setItem('medic-ai:conversations:v1', JSON.stringify([{ id: 'legacy', title: 'Histórico antigo', messages: [] }])));
  await send('Como explorar os temas?');
  await page.waitForFunction(() => document.querySelector('.message.assistant p')?.textContent?.includes('resposta demonstrativa'));
  assert.equal(await page.locator('.message').count(), 2);
  assert.equal(await page.locator('.history-item').count(), 1);
  await page.reload(); await waitReady();
  assert.equal(await page.locator('.history-item').count(), 1);
  await page.locator('.history-item').first().click();
  await page.waitForFunction(() => document.querySelectorAll('.message').length === 2);
  // Lose the response AFTER the real API completed the send.
  const sends = [];
  let loseResponse = true;
  await page.route('**/api/v1/conversations/*/messages', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    sends.push(route.request().postDataJSON());
    if (loseResponse) { loseResponse = false; await route.fetch(); return route.abort('failed'); }
    return route.continue();
  });
  await send('Pergunta com resposta perdida');
  await page.getByRole('button', { name: /^Repetir envio/ }).waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Repetir envio' && !b.disabled));
  await button('Repetir envio').click();
  await page.waitForFunction(() => document.querySelectorAll('.message.assistant p').length === 2 && [...document.querySelectorAll('.message.assistant p')].every(p => p.textContent.includes('resposta demonstrativa')));
  assert.equal(sends.length, 2); assert.deepEqual(sends[0], sends[1]);
  assert.equal(await page.locator('.message').count(), 4);
  await page.unrouteAll({ behavior: 'wait' });
  await page.reload(); await waitReady(); await page.locator('.history-item').first().click();
  await page.waitForFunction(() => document.querySelectorAll('.message').length === 4);
  // Cookie loss gets a new session without resending an inaccessible question.
  await context.clearCookies();
  await send('Sessão expirada');
  await page.getByRole('alert').filter({ hasText: 'Sua sessão expirou' }).waitFor();
  await waitReady();
  assert.equal(await page.locator('.history-item').count(), 0);
  assert.equal(await page.locator('.message').count(), 0);
  await button('Biblioteca de saúde').click();
  await page.getByRole('status').filter({ hasText: 'Ainda não há materiais' }).waitFor();
  await page.getByLabel('Buscar conteúdo').fill('vacinação');
  await page.getByRole('status').filter({ hasText: 'Nenhum conteúdo encontrado' }).waitFor();
  await button('Assistente').click();
  await send('Conversa a excluir');
  await page.waitForFunction(() => document.querySelector('.message.assistant p')?.textContent?.includes('resposta demonstrativa'));
  page.once('dialog', dialog => dialog.accept());
  await button('Excluir conversa').click();
  await page.waitForFunction(() => document.querySelectorAll('.history-item').length === 0);
  await send('Histórico a excluir');
  await page.waitForFunction(() => document.querySelector('.message.assistant p')?.textContent?.includes('resposta demonstrativa'));
  await button('Sobre o Medic AI').click();
  page.once('dialog', dialog => dialog.accept());
  await button('Excluir histórico do servidor').click();
  await page.waitForFunction(() => document.querySelectorAll('.history-item').length === 0);
  await page.reload(); await waitReady();
  assert.equal(await page.locator('.history-item').count(), 0);
  assert.ok(await page.evaluate(() => localStorage.getItem('medic-ai:conversations:v1')));
  assert.deepEqual(failures, []);
  console.log('PASS: API real — cookie, temas, envio, resposta perdida/retry idêntico, reload, 401, biblioteca vazia/busca, exclusões e legado preservado.');
  await exerciseFixtures(browser, base);
} finally { await browser.close(); }
