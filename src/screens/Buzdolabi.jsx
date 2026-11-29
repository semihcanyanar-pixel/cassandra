import { useState, useRef } from 'preact/hooks';
import { IconPlus, IconTrash } from '../icons.jsx';
import { EmptyArt } from '../components/EmptyArt.jsx';
import { Seg } from '../components/Seg.jsx';
import { today } from '../lib/dates.js';
import { sortFridge, fridgeState, ageText, leftText, urgentCount, placeOf, FRIDGE_PLACES } from '../lib/fridge.js';
import { deleteFridge } from '../data.js';

// Buzdolabı: what was opened / cooked and for how many more days it can be eaten. The most urgent items come first.
export const fridgeStart = { place: 'buzdolabi' }; // remembered while coming back from the form

export function Buzdolabi({ house, hid, nav }) {
  const t = today();
  const [place, setPlaceState] = useState(fridgeStart.place);
  const setPlace = (v) => { fridgeStart.place = v; setPlaceState(v); };
  const items = sortFridge(house.fridge.filter((i) => placeOf(i) === place), t);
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
      <Seg items={FRIDGE_PLACES.map((p) => ({ ...p, badge: urgentCount(house.fridge.filter((i) => placeOf(i) === p.value), t) || null }))} value={place} onChange={setPlace} label="Yer" />
      <button class="btn wide" onClick={() => nav.go({ n: 'fridge', place })}><IconPlus />{place === 'kozmetik' ? 'Açılan ürün ekle' : 'Açılan ürün ya da yemek ekle'}</button>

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
                <button class="fr-main grow" onClick={() => nav.go({ n: 'fridge', id: i.id })} aria-label={`${i.name}, düzenle`}>
                  <span class="title-sm">{i.name}</span>
                  <span class="sub">{ageText(i, t)}{i.kind === 'yemek' ? ' · yemek' : ''}</span>
                </button>
                {left && <span class={`fr-pill ${st}`}>{left}</span>}
                <button class="iconbtn plain" aria-label={`${i.name} bitti, kaldır`} onClick={() => { if (confirm(`“${i.name}” bitti, listeden kaldırılsın mı?`)) deleteFridge(hid, i.id); }}><IconTrash /></button>
              </div>
            );
          })}
        </div>
      )}
      <div class="sub" style="padding:0 4px;line-height:1.45">Süreler senin girdiğin tahminlerdir. Kokusu ya da görünüşü şüpheliyse tarihine bakmadan tüketme.</div>
    </div>
  );
}
