import AsyncStorage from "@react-native-async-storage/async-storage";

// ─── Weight log ─────────────────────────────────────────────────────────────
// Every weigh-in is kept: [{ id, ts, date: "YYYY-MM-DD", kg }], oldest first.
// (It used to keep one per day, so a second update the same day replaced the
// first — the history and graph looked like they never changed.)
// Kept on the phone. Corrupt data is treated as empty, never thrown.

const KEY = "weightLog_v1";
const MAX_ENTRIES = 1000;
export const MIN_KG = 25;
export const MAX_KG = 250;

const dateOf = (ts) => {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const clean = (list) =>
  (Array.isArray(list) ? list : [])
    .map((e) => {
      if (!e || !Number.isFinite(e.kg) || e.kg < MIN_KG || e.kg > MAX_KG) return null;
      // Old entries had only a date: place them at noon that day.
      let ts = Number(e.ts);
      if (!Number.isFinite(ts) || ts <= 0) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) return null;
        ts = new Date(`${e.date}T12:00:00`).getTime();
      }
      return { id: String(e.id || ts), ts, date: dateOf(ts), kg: Math.round(e.kg * 10) / 10 };
    })
    .filter(Boolean)
    .sort((a, b) => a.ts - b.ts);

const listeners = new Set();
export const onWeightLogChange = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

async function save(list) {
  const out = clean(list).slice(-MAX_ENTRIES);
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(out));
  } catch {}
  listeners.forEach((fn) => {
    try {
      fn(out);
    } catch {}
  });
  return out;
}

/** All entries, oldest first. Seeds from the profile weight if empty. */
export async function getWeightLog(seedKg) {
  let list = [];
  try {
    list = clean(JSON.parse((await AsyncStorage.getItem(KEY)) || "[]"));
  } catch {
    list = [];
  }
  const seed = Number(seedKg);
  if (!list.length && Number.isFinite(seed) && seed >= MIN_KG && seed <= MAX_KG) {
    const ts = Date.now();
    list = [{ id: String(ts), ts, date: dateOf(ts), kg: Math.round(seed * 10) / 10 }];
    AsyncStorage.setItem(KEY, JSON.stringify(list)).catch(() => {});
  }
  return list;
}

/** Adds a weigh-in now. Returns the new log (oldest first). */
export async function logWeight(kg) {
  const v = Math.round(Number(kg) * 10) / 10;
  if (!Number.isFinite(v) || v < MIN_KG || v > MAX_KG) return getWeightLog();
  const list = await getWeightLog();
  const ts = Math.max(Date.now(), (list[list.length - 1]?.ts || 0) + 1); // keep order unique
  return save([...list, { id: String(ts), ts, kg: v }]);
}

/** Removes one weigh-in by id. Returns the new log (oldest first). */
export async function deleteWeightEntry(id) {
  const list = await getWeightLog();
  return save(list.filter((e) => e.id !== String(id)));
}
