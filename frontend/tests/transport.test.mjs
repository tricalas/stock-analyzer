import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

function moduleUrl(path, replacements = {}) {
  let source = fs.readFileSync(new URL(path, import.meta.url), 'utf8');
  for (const [before, after] of Object.entries(replacements)) source = source.replaceAll(before, after);
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return 'data:text/javascript;base64,' + Buffer.from(outputText).toString('base64');
}
const httpUrl = moduleUrl('../src/lib/http.ts');
const { apiFetch, loginPath, loginDestination } = await import(httpUrl);
const { waitForTask } = await import(moduleUrl('../src/lib/tasks.ts', { "'./http'": JSON.stringify(httpUrl) }));

function browser(token = 'test-token') {
  const values = new Map(token ? [['auth_token', token]] : []);
  let redirected = null;
  globalThis.localStorage = { getItem: key => values.get(key) || null, removeItem: key => values.delete(key) };
  globalThis.window = { location: { assign: path => { redirected = path; } } };
  return { values, redirected: () => redirected };
}

test('authenticated fetch includes token and preserves headers', async () => {
  browser();
  globalThis.fetch = async (input, init) => {
    assert.equal(init.headers.get('Authorization'), 'Bearer test-token');
    assert.equal(init.headers.get('Content-Type'), 'application/json');
    return new Response('{}');
  };
  await apiFetch('https://example.test/api/signals/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
});

test('expired authentication clears the session and redirects', async () => {
  const state = browser();
  globalThis.fetch = async () => new Response('{}', { status: 401 });
  await apiFetch('https://example.test/api/stocks');
  assert.equal(state.values.has('auth_token'), false);
  assert.equal(state.redirected(), '/login');
});

test('the retired dashboard leads to the stock list after sign-in', async () => {
  const state = browser();
  globalThis.window.location.pathname = '/stocks/dashboard';
  globalThis.fetch = async () => new Response('{}', { status: 401 });
  await apiFetch('https://example.test/api/auth/me');
  assert.equal(state.redirected(), '/login');
  assert.equal(loginDestination('stock-dashboard'), '/stocks');
});

test('investment menu has shared trading and matching US and Korean stock, weekly, MA90 and golden cross links', async () => {
  const { interests } = await import(moduleUrl('../src/components/space-dashboard/interests.ts', {
    '"lucide-react"': JSON.stringify(import.meta.resolve('lucide-react')),
  }));
  const investment = interests.find(item => item.href === '/stocks');
  assert.deepEqual(investment.groups.map(group => group.links.map(link => link.href)), [
    ['/auto-trading', '/buy-watchlist'],
    ['/stocks', '/recommendations', '/ma90', '/golden-cross'],
    ['/stocks/kr', '/recommendations/kr', '/ma90/kr', '/golden-cross/kr'],
  ]);
});

test('menu and detail destinations survive Google sign-in', () => {
  for (const path of ['/auto-trading', '/buy-watchlist', '/stocks/kr', '/recommendations/kr', '/signals/kr', '/signals/kr/42', '/stocks', '/recommendations', '/signals', '/backtest', '/ma90', '/ma90/kr', '/ma200', '/golden-cross', '/golden-cross/kr']) {
    const next = new URL(loginPath(path), 'https://example.test').searchParams.get('next');
    assert.equal(loginDestination(next), path);
  }
  assert.equal(loginDestination('//example.test'), '/stocks');
});

test('task completion is based on server status', async () => {
  browser();
  globalThis.fetch = async () => Response.json({ status: 'completed', failed_count: 0, success_count: 5 });
  assert.equal((await waitForTask('task', new AbortController().signal)).success_count, 5);
});

test('partial and failed tasks never report success', async () => {
  browser();
  for (const task of [{ status: 'completed', failed_count: 2 }, { status: 'failed', error_message: 'source unavailable' }]) {
    globalThis.fetch = async () => Response.json(task);
    await assert.rejects(waitForTask('task', new AbortController().signal));
  }
});

test('aborted polling stops immediately', async () => {
  browser();
  globalThis.fetch = async () => Response.json({ status: 'running' });
  const controller = new AbortController(); controller.abort();
  await assert.rejects(waitForTask('task', controller.signal), { name: 'AbortError' });
});

test('watchlist keeps only the outstanding paper pick scheduled across markets', async () => {
  const { bySignal, watchRows } = await import(moduleUrl('../src/lib/buyWatchlist.ts'));
  const item = (id, age, gap, market = 'US') => ({
    id, market, exchange: 'KOSDAQ', breakout: market === 'US' ? '2026-12-23' : '2026-12-24',
    pattern: { sessions_since_breakout: age, breakout_distance: gap }, ma90_distance: 1,
  });
  const us = { buy: item(1, 0, 3), watch: [item(2, 1, 3), item(3, 0, 5.1), item(4, 0, 5)],
    target: '2026-12-24', last_open: '2026-12-23', trends: { NASDAQ: { blocked: false } } };
  const kr = { watch: [item(5, 0, 2, 'KR')], trends: { KOSDAQ: { blocked: true } } };
  const rows = [...watchRows(kr), ...watchRows(us)].sort(bySignal);
  assert.deepEqual(rows.map(r => r.item.id), [1, 5, 3, 4, 2]);
  assert.deepEqual(rows.map(r => r.status), ['모의매수 예정', '지수 하락', '이격 5% 초과', '다른 종목 선정', '지난 신호']);
  assert.deepEqual(rows.filter(r => r.scheduled).map(r => r.item.id), [1]);
  assert.equal(watchRows({ ...us, last_open: us.target })[0].status, '시가 확인 중');
  assert.equal(watchRows({ ...us, buy: null })[2].status, '매수 보류');
  assert.deepEqual(watchRows(), []);
});

test('watch charts mark the original closing low and all three MA90 events in order', async () => {
  const { reclaimMilestones } = await import(moduleUrl('../src/lib/buyWatchlist.ts'));
  const events = reclaimMilestones({
    breakout: '2026-12-23',
    pattern: {
      low_date: '2025-11-05', first_breakout_date: '2026-06-09', lost_date: '2026-06-10',
      base_low_date: '2026-11-16', sessions_since_breakout: 1,
    },
  });
  assert.deepEqual(events.map(m => [m.label, m.date]), [
    ['전저점', '2025-11-05'], ['최초 돌파', '2026-06-09'], ['이탈', '2026-06-10'], ['재돌파', '2026-12-23'],
  ]);
  assert.equal(new Set(events.map(m => m.color)).size, 4);
});
