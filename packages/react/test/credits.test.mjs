import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeClient, loadReact, mockJs, setupDom, tick } from './helpers.mjs';

const state = { loads: [], returns: [], client: fakeClient() };
mockJs(state);
setupDom();
const { h, act, render, lib } = await loadReact();

const record = (externalId, balance) => ({ externalId, currency: 'USD', balance, exists: true, updatedAt: '2026-12-09T10:00:00.000Z' });

function Probe({ id, load, enabled, log }) {
  const value = lib.useCredits(id, { load, enabled });
  log.push(value);
  return h('span', null, value.loading ? 'loading' : value.error ? `error:${value.error.code}` : `${value.balance} ${value.currency}`);
}

test('useCredits loads the balance for the external id', async () => {
  const calls = [];
  const load = async (id) => {
    calls.push(id);
    return record(id, 25);
  };
  const log = [];
  const view = await render(h(Probe, { id: 'user_1', load, log }));
  await act(async () => tick(5));
  assert.deepEqual(calls, ['user_1']);
  assert.equal(view.container.textContent, '25 USD');
  assert.equal(log[0].loading, true);
  assert.equal(log.at(-1).credits.externalId, 'user_1');
  await view.unmount();
});

test('useCredits never shows the previous user balance when externalId changes', async () => {
  const load = async (id) => record(id, id === 'a' ? 10 : 99);
  const log = [];
  const view = await render(h(Probe, { id: 'a', load, log }));
  await act(async () => tick(5));
  assert.equal(view.container.textContent, '10 USD');
  log.length = 0;
  await view.rerender(h(Probe, { id: 'b', load, log }));
  assert.equal(log[0].credits, null, 'first render for the new id has no balance');
  assert.equal(log[0].loading, true);
  await act(async () => tick(5));
  assert.equal(view.container.textContent, '99 USD');
  await view.unmount();
});

test('useCredits: refresh reloads; errors are exposed; enabled=false and a missing id skip loading', async () => {
  let n = 0;
  const load = async (id) => record(id, ++n * 5);
  const log = [];
  const view = await render(h(Probe, { id: 'u', load, log }));
  await act(async () => tick(5));
  assert.equal(view.container.textContent, '5 USD');
  await act(async () => log.at(-1).refresh());
  assert.equal(view.container.textContent, '10 USD');
  await view.unmount();

  const failing = async () => {
    throw Object.assign(new Error('boom'), { code: 'network_error' });
  };
  const view2 = await render(h(Probe, { id: 'u', load: failing, log: [] }));
  await act(async () => tick(5));
  assert.equal(view2.container.textContent, 'error:network_error');
  await view2.unmount();

  let called = 0;
  const spy = async () => {
    called++;
    return record('x', 1);
  };
  const off = await render(h(Probe, { id: 'u', load: spy, enabled: false, log: [] }));
  const none = await render(h(Probe, { id: null, load: spy, log: [] }));
  await act(async () => tick(5));
  assert.equal(called, 0);
  assert.equal(off.container.textContent, '0 null');
  await off.unmount();
  await none.unmount();
});

test('useCredits ignores a stale response after the id changed', async () => {
  const resolvers = {};
  const load = (id) => new Promise((resolve) => (resolvers[id] = resolve));
  const view = await render(h(Probe, { id: 'a', load, log: [] }));
  await view.rerender(h(Probe, { id: 'b', load, log: [] }));
  await act(async () => resolvers.b(record('b', 2)));
  await act(async () => resolvers.a(record('a', 1)));
  assert.equal(view.container.textContent, '2 USD');
  await view.unmount();
});
