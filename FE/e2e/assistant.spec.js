import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';

test(`${process.env.D1_LIVE_GEMINI === '1' ? 'Gemini live' : 'labeled fake'} E2E: sources, demo badge, missing source and unavailable capability`, async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Trợ lý', exact: true }).click();
  await page.getByLabel('Câu hỏi', { exact: true }).fill('Wi-Fi ở đâu?');
  const answerResponse = page.waitForResponse(response => response.url().endsWith('/api/assistant/chat') && response.status() === 200);
  await page.getByRole('button', { name: 'Gửi', exact: true }).click();
  const answer = (await (await answerResponse).json()).data;
  expect(answer.status).toBe('answered');
  expect(answer.corpusMode).toBe('demo_synthetic');
  expect(answer.citations.some(c => c.sectionId === 'FAQ-WIFI')).toBe(true);
  if (process.env.D1_LIVE_GEMINI === '1') writeFileSync('../ai-service/.local/assistant-evaluation/browser-live.json', JSON.stringify(answer, null, 2));
  await expect(page.getByRole('note')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Nguồn' })).toHaveCount(0);
  await expect(page.getByRole('log')).toContainText('Wi-Fi');
  await page.getByRole('banner').getByRole('link', { name: 'Đặt phòng', exact: true }).click({ trial: true });
  await page.screenshot({ path: 'test-results/assistant-desktop.png' });
  await page.getByLabel('Câu hỏi', { exact: true }).fill(process.env.D1_LIVE_GEMINI === '1' ? 'Khách sạn có hồ bơi không?' : 'astronaut rocket');
  await page.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(page.getByRole('log')).toContainText('Chưa có đủ nguồn');
  await page.getByLabel('Câu hỏi', { exact: true }).fill('booking của tôi');
  await page.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(page.getByRole('log')).toContainText(/đăng nhập|Chức năng này chưa được hỗ trợ/i);
  await page.setViewportSize({ width: 390, height: 844 });
  const panel = page.getByRole('region', { name: 'Hội thoại trợ lý' });
  const box = await panel.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y).toBeGreaterThanOrEqual(0); expect(box.y + box.height).toBeLessThanOrEqual(844);
  await page.screenshot({ path: 'test-results/assistant-mobile.png' });
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Trợ lý', exact: true })).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.locator('.search-rooms').click({ trial: true });
});

test('real Spring boundary rejects bad JWT and extra identity, resets conversation', async ({ request }) => {
  const headers = { Origin: 'http://127.0.0.1:3000' };
  const body = { conversationId: null, clientMessageId: crypto.randomUUID(), message: 'wifi' };
  const badJwt = await request.post('/api/assistant/chat', { headers: { ...headers, Authorization: 'Bearer not-a-jwt' }, data: body });
  expect(badJwt.status()).toBe(401);
  const identity = await request.post('/api/assistant/chat', { headers, data: { ...body, username: 'victim' } });
  expect(identity.status()).toBe(422);
  const initial = await request.post('/api/assistant/chat', { headers, data: body });
  expect(initial.status()).toBe(200);
  const first = (await initial.json()).data;
  const reset = await request.delete('/api/assistant/session', { headers });
  expect(reset.status()).toBe(204);
  const stale = await request.post('/api/assistant/chat', { headers, data: { ...body, conversationId: first.conversationId, clientMessageId: crypto.randomUUID() } });
  expect(stale.status()).toBe(404);
});

test.describe('synthetic member binding', () => {
  test('member A can ask FAQ; member B cannot reuse A conversation', async ({ request }) => {
    const origin = { Origin: 'http://127.0.0.1:3000' };
    async function member() {
      const username = `d1-test-${crypto.randomUUID().slice(0, 8)}`;
      const password = 'd1-synthetic-test-only';
      const registration = await request.post('/api/auth/register', {
        data: { username, password, fullName: 'D1 Synthetic Test' }
      });
      expect(registration.status()).toBe(201);
      const login = await request.post('/api/auth/login', { data: { username, password } });
      expect(login.status()).toBe(200);
      return (await login.json()).data.accessToken;
    }
    const a = await member(), b = await member();
    const body = { conversationId: null, clientMessageId: crypto.randomUUID(), message: 'wifi' };
    const first = await request.post('/api/assistant/chat', { headers: { ...origin, Authorization: `Bearer ${a}` }, data: body });
    expect(first.status()).toBe(200);
    const conversation = (await first.json()).data.conversationId;
    const stolen = await request.post('/api/assistant/chat', {
      headers: { ...origin, Authorization: `Bearer ${b}` },
      data: { ...body, conversationId: conversation, clientMessageId: crypto.randomUUID() }
    });
    expect(stolen.status()).toBe(404);
  });
});
