import { useEffect } from 'preact/hooks';
import { callWorker, workerConfigured, WORKER_URL } from './worker.js';
import { tagScopes } from './lib/events.js';
import { medPeople } from './lib/meds.js';
import { eventItems, medItems, taskItems, fridgeItems, todoItems, nudgeItems, weekItems, buildSchedule } from './lib/push.js';
import { today } from './lib/dates.js';

const FLAG = 'cassandra.push';
const b64ToBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));

export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const isStandalone = () => window.navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
export const pushEnabledHere = () => {
  try { return pushSupported() && Notification.permission === 'granted' && localStorage.getItem(FLAG) === '1'; } catch { return false; }
};

export async function enablePush() {
  const perm = await Notification.requestPermission(); // must run from a tap
  if (perm !== 'granted') throw new Error('permission-denied');
  const reg = await navigator.serviceWorker.ready;
  const { key } = await (await fetch(`${WORKER_URL}/push/key`)).json();
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
  await callWorker('/push/subscribe', { subscription: sub.toJSON() });
  try { localStorage.setItem(FLAG, '1'); } catch { /* private mode */ }
}

export async function disablePush() {
  try { localStorage.removeItem(FLAG); } catch { /* ignore */ }
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub) { await callWorker('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
}

export const sendTestPush = () => callWorker('/push/test', {});

// Resolve users/{uid}.medReminderFor ('self' | 'partner' | dependent id) to person ids.
export function reminderIds(profile, household, meUid) {
  const people = medPeople(household, meUid);
  const partner = people.find((p) => p.kind === 'member' && p.id !== meUid)?.id;
  const ids = new Set();
  for (const v of profile?.medReminderFor || ['self', 'aslan']) ids.add(v === 'self' ? meUid : v === 'partner' ? partner : v);
  return ids;
}

export function buildPushPayload({ session, data, house }, nowMs = Date.now(), t = today()) {
  const { me, household, profile } = session;
  const people = medPeople(household, me.uid);
  const items = [
    ...eventItems(tagScopes(house.events, data.events), t),
    ...medItems(house.medications, house.medLogs, people, reminderIds(profile, household, me.uid), t),
    ...taskItems(data.tasks || [], t),
    ...fridgeItems(house.fridge, t),
    ...todoItems(house.todos, t, nowMs),
    ...(profile?.nudgeOn === false ? [] : nudgeItems(data.tasks || [], house.todos, house.fridge, t, nowMs)),
    ...weekItems(tagScopes(house.events, data.events), house.todos, house.fridge, t, nowMs),
  ];
  return buildSchedule(items, nowMs);
}

// Keeps the Worker's reminder schedule in step with the data (debounced). Only on devices where notifications were enabled.
export function usePushSchedule({ session, data, house }) {
  const sig = JSON.stringify([house.events, data.events, house.medications, house.medLogs, data.tasks, house.fridge, house.todos, session.profile?.medReminderFor, session.profile?.nudgeOn]);
  useEffect(() => {
    if (!workerConfigured || !pushEnabledHere()) return undefined;
    const id = setTimeout(() => {
      callWorker('/push/schedule', { items: buildPushPayload({ session, data, house }) }).catch((e) => console.warn('push schedule', e.message));
    }, 3000);
    return () => clearTimeout(id);
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
}

// Tells the household partner about new shared items ("Şeyma alışverişe 2 ürün ekledi").
// Adds made within a few seconds are merged into one notification.
const pending = { ev: [], todo: [] };
let notifyTimer;
const NOTIFY = {
  ev: { title: 'Alışveriş listesi', word: 'ürün', where: 'listeye' },
  todo: { title: 'Ortak yapılacaklar', word: 'yapılacak', where: 'listeye' },
};
export function notifyPartnerAdded(kind, name, text) {
  if (!workerConfigured || !NOTIFY[kind]) return;
  pending[kind].push({ name, text });
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(flushPartnerNotices, 12000);
}
export function flushPartnerNotices() {
  for (const kind of Object.keys(pending)) {
    const list = pending[kind].splice(0);
    if (!list.length) continue;
    const who = list[0].name || 'Eşin';
    const texts = list.map((x) => x.text);
    const body = list.length === 1 ? `${who} ekledi: ${texts[0]}` : `${who} ${list.length} ${NOTIFY[kind].word} ekledi: ${texts.slice(0, 3).join(', ')}${list.length > 3 ? '…' : ''}`;
    callWorker('/push/notify', { title: NOTIFY[kind].title, body, go: kind }).catch((e) => console.warn('push notify', e.message));
  }
}
// Leaving the app inside the wait window: send what is queued right away.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushPartnerNotices(); });
