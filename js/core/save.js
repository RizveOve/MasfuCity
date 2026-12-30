const KEY = 'masfu-city-save-v1';

const defaults = () => ({
  coins: 100,
  done: {},          // mission id -> times completed
  best: {},          // mission id -> best score
  paint: {},         // vehicle type -> colour hex
  art: 'lotus',      // equipped rickshaw art
  owned: { 'art:lotus': true },
  upgrades: {},      // "type:stat" -> level
  garage: 0,         // restoration stage 0..5
  hour: 9,
  pos: null,         // {x,z,h}
  settings: { sound: true, music: true, weather: 'auto', quality: 'auto' },
});

export const save = defaults();

export function loadSave() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw) {
      const d = defaults();
      Object.assign(save, d, raw, { settings: { ...d.settings, ...raw.settings } });
    }
  } catch { /* private mode or corrupted data: start fresh */ }
  return save;
}

export function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage full or blocked */ }
}

export function resetSave() {
  Object.assign(save, defaults());
  persist();
}
