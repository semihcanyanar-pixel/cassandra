import { useState, useRef } from 'preact/hooks';
import { IconPlus, IconTrash } from '../icons.jsx';
import { EmptyArt } from '../components/EmptyArt.jsx';
import { Seg } from '../components/Seg.jsx';
import { today } from '../lib/dates.js';

import { sortFridge, fridgeState, ageText, leftText, urgentCount, placeOf, FRIDGE_PLACES } from '../lib/fridge.js';
import { deleteFridge, saveFridge } from '../data.js';

// Buzdolabı: what was opened / cooked and for how many more days it can be eaten. The most urgent items come first.
export const fridgeStart = { place: 'buzdolabi' }; // remembered while coming back from the form

export function Buzdolabi({ house, hid, nav }) {
  const t = today();
  const [place, setPlaceState] = useState(fridgeStart.place);
  const setPlace = (v) => { fridgeStart.place = v; setPlaceState(v); };
  const items = sortFridge(house.fridge.filter((i) => placeOf(i) === place), t);
  // Select mode: tick several items and move them to another tab in one go.
  const [picking, setPicking] = useState(false);
  const [sel, setSel] = useState(() => new Set());
  const stopPicking = () => { setPicking(false); setSel(new Set()); };
  const toggleSel = (id) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const moveSel = (to) => {
    sel.forEach((id) => saveFridge(hid, null, id, to === 'kozmetik' ? { place: to, kind: 'urun' } : { place: to }));
    setPlace(to); stopPicking();
  };
  // Swipe sideways to move between the three tabs (a mostly horizontal drag of 60px or more).
  const start = useRef(null);
  const onStart = (e) => { const p = e.touches[0]; start.current = [p.clientX, p.clientY]; };
  const onEnd = (e) => {
    if (!start.current) return;
    const p = e.changedTouches[0], dx = p.clientX - start.current[0], dy = p.clientY - start.current[1];
    start.current = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const i = FRIDGE_PLACES.findIndex((x) => x.value === place);
    const next = FRIDGE_PLACES[i + (dx < 0 ? 1 : -1)];
    if (next) setPlace(next.value);
  };
  return (
    <div class="fr-pager" onTouchStart={onStart} onTouchEnd={onEnd}>
      <Seg items={FRIDGE_PLACES.map((p) => ({ ...p, badge: urgentCount(house.fridge.filter((i) => placeOf(i) === p.value), t) || null }))} value={place} onChange={(v) => { setPlace(v); stopPicking(); }} label="Yer" />
      {picking ? (
        <div class="card" style="display:flex;flex-direction:column;gap:10px">
          <div class="title-sm">{sel.size ? `${sel.size} ürün seçildi` : 'Taşınacak ürünleri işaretle'}</div>
          <div class="chips">
            {FRIDGE_PLACES.filter((p) => p.value !== place).map((p) => (
              <button key={p.value} type="button" class="chip on" disabled={!sel.size} onClick={() => moveSel(p.value)}>{p.label}’a taşı</button>
            ))}
          </div>
          <div class="chips">
            <button type="button" class="chip" onClick={() => setSel(new Set(items.map((i) => i.id)))}>Tümünü seç</button>
            <button type="button" class="chip" onClick={stopPicking}>Vazgeç</button>
          </div>
        </div>
      ) : (
        <div class="fr-addrow">
          <button class="btn grow" onClick={() => nav.go({ n: 'fridge', place })}><IconPlus />{place === 'kozmetik' ? 'Açılan ürün ekle' : 'Açılan ürün ya da yemek ekle'}</button>
          {items.length > 1 && (
            <button type="button" class="btn fr-pick" aria-label="Seç ve taşı" title="Seç ve taşı" onClick={() => setPicking(true)}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4" width="5" height="5" rx="1.2" /><rect x="3.5" y="15" width="5" height="5" rx="1.2" /><path d="M12 6.5h8.5M12 17.5h8.5M4.8 6.6l1 1 1.6-1.9" /></svg>
            </button>)}
        </div>
      )}

      {items.length === 0 ? (
        <div class="card empty">
          <EmptyArt kind="fridge" />
          <div class="title-sm">Liste boş</div>
          <div class="sub">Açtığın süt, yoğurt gibi ürünleri ya da yaptığın yemekleri tarihiyle ekle. Kaç gün kaldığını buradan görürsün.</div>
        </div>
      ) : (
        <div class="card list-card">
          {items.map((i) => {
            const st = fridgeState(i, t);
            const left = leftText(i, t);
            return (
              <div class="list-row fr-row" key={i.id}>
                {picking && <span class={sel.has(i.id) ? 'fr-box on' : 'fr-box'} aria-hidden="true">{sel.has(i.id) && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}</span>}
                <button class="fr-main grow" onClick={() => (picking ? toggleSel(i.id) : nav.go({ n: 'fridge', id: i.id }))} aria-label={picking ? `${i.name}, seç` : `${i.name}, düzenle`} aria-pressed={picking ? sel.has(i.id) : undefined}>
                  <span class="title-sm">{i.name}</span>
                  <span class="sub">{ageText(i, t)}{i.kind === 'yemek' ? ' · yemek' : ''}</span>
                </button>
                {left && <span class={`fr-pill ${st}`}>{left}</span>}
                {!picking && <button class="iconbtn plain" aria-label={`${i.name} bitti, kaldır`} onClick={() => { if (confirm(`“${i.name}” bitti, listeden kaldırılsın mı?`)) deleteFridge(hid, i.id); }}><IconTrash /></button>}
              </div>
            );
          })}
        </div>
      )}
      <div class="sub" style="padding:0 4px;line-height:1.45">Süreler senin girdiğin tahminlerdir. Kokusu ya da görünüşü şüpheliyse tarihine bakmadan tüketme.</div>
    </div>
  );
}
