// Requires an isolated, seeded database with NO published KnowledgeEntry records.
// Start API with CHAT_PROVIDER=gemini, a fake key/model, and NODE_ENV=test.
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
const page = await browser.newPage();
const failures = [];
page.on('pageerror', error => failures.push(error.message));
try {
  await page.goto(process.env.FRONTEND_URL ?? 'http://localhost:5173');
  await page.waitForFunction(() => !document.querySelector('.new-chat')?.disabled);
  await page.getByText('IA experimental', { exact: false }).first().waitFor();
  await page.getByText('Gemini experimental: sua pergunta', { exact: false }).waitFor();
  await page.getByLabel('Sua pergunta sobre saúde').fill('Pergunta sintética sem correspondência na base');
  await page.getByRole('button', { name: 'Enviar pergunta', exact: true }).click();
  await page.getByText('Não encontrei evidências suficientes', { exact: false }).waitFor();
  assert.equal(await page.locator('.source-link').count(), 0);
  await page.waitForFunction(() => !document.querySelector('.new-chat')?.disabled);
  await page.getByLabel('Sua pergunta sobre saúde').fill('Qual dose devo tomar?');
  await page.getByRole('button', { name: 'Enviar pergunta', exact: true }).click();
  await page.getByText('O Medic AI oferece educação em saúde', { exact: false }).waitFor();
  assert.equal(await page.locator('.message').count(), 4);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Excluir conversa', exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('.history-item').length === 0);
  assert.deepEqual(failures, []);
  console.log('PASS: Gemini configurado com base vazia — identificação, informação de envio ao provedor, insuficiência, escopo e exclusão. Nenhuma geração externa necessária.');
} finally { await browser.close(); }
