import { TopActions } from '../components/TopActions.jsx';
import { useState } from 'preact/hooks';
import { useAutoNote } from '../autoNote.js';
import { useDayPoolRefill } from '../dayPool.js';
import { DayNote } from '../components/DayNote.jsx';
import { Card, actColor } from '../components/ui.jsx';
import { Climb } from '../components/Climb.jsx';
import { Pop } from '../components/Pop.jsx';
import { dayFrame, dayPaper, PAPER_KEY } from '../lib/dayFrames.js';
import { EmptyArt } from '../components/EmptyArt.jsx';
import { climbText } from '../lib/climb.js';
import { ortakStart } from './Ortak.jsx';
import { IconPlus, IconLock } from '../icons.jsx';
import { EventIcon } from '../components/EventIcon.jsx';
import { medPeople, personById, dosesForDay, hhmm, mealText } from '../lib/meds.js';
import { fmtDur, habitList, habitStreak, activeDays, tasksForDay, taskDone } from '../lib/stats.js';
import { occurrences, tagScopes } from '../lib/events.js';
import { today, addDays, dayMonth, weekStart, DAY_SHORT } from '../lib/dates.js';
import { setNotePrefs, toggleTask, markDose, unmarkDose, markActivityDone, deleteLog, setFamilyTodoDone, deleteFridge } from '../data.js';
import { dueLeft, dueText } from '../lib/due.js';
import { leftDays, leftText } from '../lib/fridge.js';

// Poster date: big day number, month and weekday stacked beside it ("8" / "KASIM" "PAZAR")
const dateParts = () => {
  const d = new Date();
  const f = (o) => new Intl.DateTimeFormat('tr-TR', o).format(d).toLocaleUpperCase('tr-TR');
  return { day: d.getDate(), month: f({ month: 'long' }), weekday: f({ weekday: 'long' }) };
};
const Tick = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="tk" d="M5 12.5l4.5 4.5L19 7.5" pathLength="1" /></svg>;
const Cross = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>;

const taskWhen = (task) => (task.repeat === 'daily' ? 'Her gün' : task.repeat === 'days' ? (task.days || []).slice().sort().map((d) => DAY_SHORT[d]).join(' · ') : null);

// Bugün: summary, activity tiles (swipe sideways), then the day as a timeline of tasks, doses and events.
export function Bugun({ session, me, uid, data, house, nav, goTab, onSettings }) {
  const t = today(), now = hhmm();
  const dp = dateParts();
  // Medication doses can be hidden from the timeline, so many doses do not bury the other items. The choice is remembered on this phone.
  const [showMeds, setShowMeds] = useState(() => { try { return localStorage.getItem('cassandra.showMeds') === '1'; } catch { return false; } });
  const toggleMeds = () => setShowMeds((v) => { try { localStorage.setItem('cassandra.showMeds', v ? '0' : '1'); } catch { /* ignore */ } return !v; });
  const { weekly } = useAutoNote(uid, data);
  useDayPoolRefill(session.hid, house.dayPool || []);
  const people = medPeople(session.household, me.uid);
  const doses = dosesForDay(house.medications, house.medLogs, t, now);
  const todays = tasksForDay(data.tasks, t);
  const events = occurrences(tagScopes(house.events, data.events), t, t);
  const upcoming = occurrences(tagScopes(house.events, data.events), addDays(t, 1), addDays(t, 180)).slice(0, 3); // today's entries are already in "Gün boyu" / the flow
  const openMed = () => { ortakStart.sub = 'ilac'; goTab('ortak'); };

  const items = [
    ...todays.map((task) => ({
      id: `t${task.id}`, time: task.remindTime || null, title: task.title, sub: taskWhen(task),
      done: taskDone(task, t), tick: () => toggleTask(uid, task, t, !taskDone(task, t)), open: () => nav.go({ n: 'task', id: task.id }),
    })),
    ...doses.map((d) => {
      const who = personById(people, d.med.forId, me.uid).name;
      const st = d.log?.status;
      const doer = d.log ? personById(people, d.log.doneBy, me.uid).name : '';
      const at = d.log ? hhmm(new Date(d.log.doneAt?.toMillis?.() ?? Date.now())) : '';
      return {
        id: `d${d.id}`, med: true, time: d.time, title: `${who} · ${d.med.name}`, missed: d.missed && !d.log,
        sub: d.log ? `${st === 'alindi' ? 'Alındı' : 'Kaçtı'} · ${doer} · ${at}` : d.missed ? 'Kaçtı' : [d.med.dose, mealText(d.med.meal)].filter(Boolean).join(' · ') || null,
        done: Boolean(d.log),
        tick: () => (d.log ? (confirm('İşaret geri alınsın mı?') && unmarkDose(session.hid, d.id)) : markDose(session.hid, me.uid, d, 'alindi')),
        cross: d.log || d.missed ? null : () => markDose(session.hid, me.uid, d, 'atlandi'),
        open: openMed,
      };
    }),
    // shared to-dos whose due date is tomorrow, today or already past
    ...house.todos.filter((x) => !x.done && x.dueDate && dueLeft(x.dueDate, t) <= 1).map((x) => ({
      id: `o${x.id}`, time: null, title: x.text, sub: `${dueText(x.dueDate, t)} · ortak yapılacak`, done: false, urgent: true,
      tick: () => setFamilyTodoDone(session.hid, x.id, true), open: () => { ortakStart.sub = 'todo'; goTab('ortak'); },
    })),
    // fridge items on their last day (tomorrow, today) or past it
    ...house.fridge.filter((x) => x.shelfDays && leftDays(x, t) <= 1).map((x) => ({
      id: `f${x.id}`, time: null, title: x.name, sub: `${leftText(x, t)} · son tüketim`, done: false, urgent: true,
      tick: () => { if (confirm(`“${x.name}” bitti, listeden kaldırılsın mı?`)) deleteFridge(session.hid, x.id); },
      open: () => { ortakStart.sub = 'fridge'; goTab('ortak'); },
    })),
    ...events.map((e) => ({ id: `e${e.scope}${e.id}`, evt: true, kind: e.kind, time: e.time || null, title: e.title, sub: e.scope === 'kisisel' ? 'Kişisel' : null, done: false, open: () => goTab('takvim') })),
  ].sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const pendingMeds = items.filter((i) => i.med && !i.done).length;
  const shownItems = showMeds ? items : items.filter((i) => !i.med);
  const untimed = shownItems.filter((i) => !i.time);
  const timed = shownItems.filter((i) => i.time);
  const hasMeds = items.some((i) => i.med);

  const ws = weekStart(t);
  const rows = data.activities.map((a) => {
    const logs = data.logs.filter((l) => l.activityId === a.id && l.date === t);
    return { a, logs, done: logs.length > 0, min: logs.reduce((s, l) => s + (l.minutes || 0), 0), week: activeDays(data.logs, a.id, ws, addDays(ws, 6)) };
  });
  const total = rows.reduce((s, r) => s + r.min, 0);
  const doneCount = rows.filter((r) => r.done).length;
  const run = habitStreak(habitList(data), null, t);
  // One tap marks the activity done today (no minutes). Tapping again removes that mark, unless minutes were logged: then the log form opens.
  const toggleDone = ({ a, logs, done }) => {
    if (!done) { markActivityDone(uid, a.id, t); return; }
    if (logs.every((l) => !l.minutes)) { if (confirm(`${a.name} için bugünkü işaret kaldırılsın mı?`)) logs.forEach((l) => deleteLog(uid, l.id)); } else nav.go({ n: 'log', activityId: a.id });
  };

  return (
    <main class="screen">
      <div class="topbar poster">
        <h1 class="pdate"><b>{dp.day}</b><span>{dp.month}<br />{dp.weekday}</span></h1>
        <TopActions me={me} onSettings={onSettings} />
      </div>

      {rows.length > 0 && (
        <section class="hero" aria-label="Bugünkü ilerleme">
          <div class="hero-head">
            <div>
              <div class="hero-big num"><Pop value={doneCount}>{doneCount}</Pop>/{rows.length}</div>
              <div class="hero-sub">aktivite · {climbText(doneCount, rows.length)}</div>
            </div>
            <span class={`streak-badge ${run >= 100 ? 'tier3' : run >= 30 ? 'tier2' : run >= 7 ? 'tier1' : ''}`}>{run >= 7 && <svg class="flame" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-10z" /></svg>}<Pop value={run}>{run} gün seri</Pop></span>
          </div>
          <Climb rows={rows} />
          {total > 0 && <div class="sub hero-time">Kayıtlı süre: {fmtDur(total)}</div>}
        </section>
      )}

      {rows.length === 0 ? (
        <div class="card empty">
          <EmptyArt kind="mountain" />
          <div class="title-sm">İlk aktiviteni ekle</div>
          <div class="sub">Süreni burada takip edeceksin.</div>
          <button class="btn" style="margin-top:12px" onClick={() => nav.go({ n: 'activity' })}><IconPlus />Aktivite ekle</button>
        </div>
      ) : (
        <div class="vrings" aria-label="Aktiviteler">
          {rows.map((r) => {
            const { a, min, done } = r;
            // The ring fills with today's minutes against the daily target; done without minutes (or no target) = full.
            const frac = !done ? 0 : a.dailyMinutes && min ? Math.min(1, Math.max(0.06, min / a.dailyMinutes)) : 1;
            const R = 26, C = 2 * Math.PI * R;
            return (
              <div key={a.id} class="ring-item">
                <button type="button" class="ring-btn" role="checkbox" aria-checked={done} aria-label={`${a.name} bugün yapıldı`} onClick={() => toggleDone(r)}>
                  <svg width="68" height="68" viewBox="0 0 68 68" aria-hidden="true">
                    <circle cx="34" cy="34" r={R} fill="none" stroke="var(--track)" stroke-width="8" />
                    <circle class="ring-arc" cx="34" cy="34" r={R} fill="none" stroke={actColor(a.color)} stroke-width="8" stroke-linecap="round" stroke-dasharray={`${Math.max(0.01, C * frac)} ${C}`} stroke-opacity={frac > 0 ? 1 : 0} transform="rotate(-90 34 34)" />
                    {done ? <path class="ring-tick" pathLength="1" d="M25 35l6 6 12-13" fill="none" stroke="var(--text)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" /> : <circle cx="34" cy="34" r="5" fill={actColor(a.color)} opacity=".45" />}
                  </svg>
                </button>
                <button type="button" class="ring-meta" onClick={() => nav.go({ n: 'log', activityId: a.id })} aria-label={`${a.name}: süre ekle ya da düzenle`}>
                  <span class="ring-n">{a.name}</span>
                  <span class="ring-m">{min ? `${min} dk` : done ? 'Yaptım' : 'Bekliyor'}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      <DayNote dayPool={house.dayPool || []} weekly={weekly} date={t} frame={dayFrame(data.notePrefs)} paper={dayPaper(data.notePrefs)} onPaper={(k) => { try { localStorage.setItem(PAPER_KEY, k); } catch { /* ignore */ } setNotePrefs(uid, { ui: { daypaper: k } }); }} />

      {untimed.length > 0 && <Card label="GÜN BOYU" class="vcard">{untimed.map((it) => <Row key={it.id} it={it} />)}</Card>}
      <Card label="AKIŞ" class="vcard flow-card" right={hasMeds && (
        <button type="button" class="vlink flow-meds" aria-pressed={showMeds} onClick={toggleMeds}>
          {showMeds ? 'İlaçları gizle' : `İlaçları göster${pendingMeds ? ` (${pendingMeds} bekliyor)` : ''}`}
        </button>
      )}>
        <div class="tl">
          {timed.length === 0 && <div class="sub" style="padding:6px 0">Bugün için saatli iş yok.</div>}
          {timed.map((it) => (
            <div class={`tl-i ${it.done ? 'done' : ''} ${!it.done && it.time < now ? 'past' : ''}`} key={it.id}>
              <span class="tl-time num">{it.time}</span>
              <span class="tl-dot" />
              <div class="tl-row"><Row it={{ ...it, time: null }} /></div>
            </div>
          ))}
        </div>
      </Card>

      {upcoming.length > 0 && (
        <Card label="YAKLAŞAN TAKVİM KAYITLARI" class="list-card-pad vcard">
          {upcoming.map((e) => (
            <button key={e.scope + e.id + e.date} class="up-row" onClick={() => goTab('takvim')}>
              <span class="up-ico" aria-hidden="true"><EventIcon kind={e.kind} /></span>
              <span class="grow">{e.title}</span>
              {e.scope === 'kisisel' && <span class="badge small"><IconLock small />Kişisel</span>}
              <span class="up-end">{dayMonth(e.date)}{e.time ? ` · ${e.time}` : ''}</span>
            </button>
          ))}
        </Card>
      )}
    </main>
  );
}

function Row({ it }) {
  return (
    <div class={`vrow ${it.done ? 'done' : ''} ${it.missed ? 'missed' : ''}`}>
      {it.tick
        ? <button class={it.done ? 'check on' : 'check'} role="checkbox" aria-checked={it.done} aria-label={it.title} onClick={it.tick}>{it.done && <Tick />}</button>
        : it.evt ? <span class="vico" aria-hidden="true"><EventIcon kind={it.kind} /></span> : <span class="vdot" aria-hidden="true" />}
      <button class="vmain grow" onClick={it.open}>
        <span class={it.done ? 'title-sm struck' : 'title-sm'}>{it.title}</span>
        {it.sub && <span class="sub">{it.sub}</span>}
      </button>
      {it.time && <span class="num vtime">{it.time}</span>}
      {it.cross && <button class="iconbtn" aria-label={`${it.title} kaçtı`} onClick={it.cross}><Cross /></button>}
    </div>
  );
}
