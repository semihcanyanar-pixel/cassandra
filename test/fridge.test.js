import { describe, it, expect } from 'vitest';
import { ageDays, leftDays, fridgeState, ageText, leftText, sortFridge, urgentCount } from '../src/lib/fridge.js';
import { buildBackup, restoreOps, parseBackup } from '../src/lib/backup.js';

const T = '2026-11-05';
const it1 = (o) => ({ id: 'x', name: 'Süt', kind: 'urun', openedOn: '2026-11-03', shelfDays: 4, ...o });

describe('buzdolabı', () => {
  it('geçen gün ve kalan gün hesaplanır', () => {
    expect(ageDays(it1(), T)).toBe(2);
    expect(leftDays(it1(), T)).toBe(2);
    expect(leftDays(it1({ shelfDays: null }), T)).toBeNull();
    expect(ageDays(it1({ openedOn: '2026-11-09' }), T)).toBe(0); // a future date never gives a negative age
  });
  it('durum: kalan süreye göre', () => {
    expect(fridgeState(it1({ openedOn: '2026-11-05' }), T)).toBe('ok');
    expect(fridgeState(it1({ openedOn: '2026-11-02' }), T)).toBe('soon'); // 1 day left
    expect(fridgeState(it1({ openedOn: '2026-11-01' }), T)).toBe('soon'); // last day
    expect(fridgeState(it1({ openedOn: '2026-10-31' }), T)).toBe('late');
    expect(fridgeState(it1({ shelfDays: null }), T)).toBe('plain');
  });
  it('metinler: ürün açıldı, yemek yapıldı; kalan süre', () => {
    expect(ageText(it1({ openedOn: T }), T)).toBe('Bugün açıldı');
    expect(ageText(it1({ openedOn: '2026-11-04', kind: 'yemek' }), T)).toBe('Dün yapıldı');
    expect(ageText(it1(), T)).toBe('2 gün önce açıldı');
    expect(leftText(it1(), T)).toBe('2 gün kaldı');
    expect(leftText(it1({ openedOn: '2026-11-02' }), T)).toBe('Yarın son gün');
    expect(leftText(it1({ openedOn: '2026-11-01' }), T)).toBe('Bugün son gün');
    expect(leftText(it1({ openedOn: '2026-10-30' }), T)).toBe('2 gün geçti');
    expect(leftText(it1({ shelfDays: null }), T)).toBeNull();
  });
  it('en acil olan başa, süresizler sona; acil sayısı', () => {
    const list = [it1({ id: 'a', shelfDays: null, openedOn: '2026-10-20' }), it1({ id: 'b' }), it1({ id: 'c', openedOn: '2026-10-30' }), it1({ id: 'd', openedOn: '2026-11-02' })];
    expect(sortFridge(list, T).map((x) => x.id)).toEqual(['c', 'd', 'b', 'a']);
    expect(urgentCount(list, T)).toBe(2);
  });
  it('yedeğe girer ve geri yüklenince fridgeItems koleksiyonuna yazılır', () => {
    const session = { me: { uid: 'u1', name: 'S' }, hid: 'h1' };
    const text = JSON.stringify(buildBackup({ session, data: {}, house: { fridge: [{ id: 'f1', name: 'Süt', kind: 'urun', openedOn: T, shelfDays: 3 }] } }));
    const { backup } = parseBackup(text, 'u1');
    expect(restoreOps(backup, { uid: 'u1', hid: 'h1', includeHousehold: true }).map((o) => o.path.join('/'))).toEqual(['households/h1/fridgeItems/f1']);
  });
});

import { fridgeItems, localMs } from '../src/lib/push.js';
describe('buzdolabı bildirimi', () => {
  it('son gün sabah 09:00; süresiz, geçmiş ve çok ileri tarihli olanlar yok', () => {
    const items = [
      { id: 'a', name: 'Süt', kind: 'urun', openedOn: '2026-11-03', shelfDays: 3 },     // last day 6 Nov
      { id: 'b', name: 'Çorba', kind: 'yemek', openedOn: '2026-11-05', shelfDays: 3 },  // last day 8 Nov
      { id: 'c', name: 'Reçel', kind: 'urun', openedOn: '2026-10-01', shelfDays: null },
      { id: 'd', name: 'Eski', kind: 'urun', openedOn: '2026-10-20', shelfDays: 3 },     // already past
      { id: 'e', name: 'Uzak', kind: 'urun', openedOn: '2026-11-05', shelfDays: 60 },
    ];
    const out = fridgeItems(items, T);
    expect(out.map((o) => o.id)).toEqual(['f-a-2026-11-06', 'f-b-2026-11-08']);
    expect(out[0]).toMatchObject({ t: localMs('2026-11-06', '09:00'), title: 'Süt · bugün son gün', body: 'Son tüketim günü' });
    expect(out[1].body).toBe('Yemeğin son tüketim günü');
    expect(fridgeItems(undefined, T)).toEqual([]);
  });
});

import { dueText, dueState, sortTodos } from '../src/lib/due.js';
import { todoItems } from '../src/lib/push.js';
describe('ortak yapılacak son tarihi', () => {
  it('metin ve durum', () => {
    expect(dueText('2026-11-06', T)).toBe('Yarın son gün');
    expect(dueText('2026-11-05', T)).toBe('Bugün son gün');
    expect(dueText('2026-11-09', T)).toBe('4 gün kaldı');
    expect(dueText('2026-11-03', T)).toBe('2 gün geçti');
    expect(['late', 'soon', 'soon', 'ok']).toEqual([dueState('2026-11-04', T), dueState('2026-11-05', T), dueState('2026-11-06', T), dueState('2026-11-08', T)]);
  });
  it('tarihliler önce, tarihe göre; tarihsizlerin sırası korunur', () => {
    const list = [{ id: 'a' }, { id: 'b', dueDate: '2026-11-09' }, { id: 'c' }, { id: 'd', dueDate: '2026-11-06' }];
    expect(sortTodos(list).map((x) => x.id)).toEqual(['d', 'b', 'a', 'c']);
  });
  it('bildirim: bir gün önce 09:00; saat geçmişse ve son gün yarınsa bugün 19:00; yapılan ve tarihsizler yok', () => {
    const early = localMs(T, '07:00'), late = localMs(T, '15:00');
    const todos = [
      { id: 'a', text: 'Fatura', dueDate: '2026-11-08' },
      { id: 'b', text: 'Aşı', dueDate: '2026-11-06' },
      { id: 'c', text: 'Bitti', dueDate: '2026-11-08', done: true },
      { id: 'd', text: 'Tarihsiz' },
      { id: 'e', text: 'Geçmiş', dueDate: '2026-11-01' },
    ];
    const a = todoItems(todos, T, early);
    expect(a.map((x) => x.id)).toEqual(['o-a-2026-11-08', 'o-b-2026-11-06']);
    expect(a[0].t).toBe(localMs('2026-11-07', '09:00'));
    expect(a[1].t).toBe(localMs(T, '09:00'));
    expect(a[0]).toMatchObject({ title: 'Fatura', body: 'Yarın son gün · ortak yapılacak' });
    expect(todoItems(todos, T, late).find((x) => x.id === 'o-b-2026-11-06').t).toBe(localMs(T, '19:00'));
  });
});

describe('son tüketim yerleri', () => {
  it('yeri olmayan eski kayıtlar buzdolabı sayılır', async () => {
    const { placeOf } = await import('../src/lib/fridge.js');
    expect(placeOf({})).toBe('buzdolabi');
    expect(placeOf({ place: 'kozmetik' })).toBe('kozmetik');
    expect(placeOf({ place: 'x' })).toBe('buzdolabi');
  });
});
