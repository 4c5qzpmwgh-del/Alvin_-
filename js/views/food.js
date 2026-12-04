// 04 飲食：今天吃什麼（隨機抽選／食材搭配／一鍵排菜單）、TDEE 與每日營養規劃、已攝取與差額
import { getData, save, uid, deleteTransaction } from '../store.js';
import { MEALS, INGREDIENTS } from '../food-data.js';
import { METHODS, buildRecipe, pickSeason, vegVerb, proteinVerb } from '../recipes.js';
import { askAboutMeal, renderChat, initChat } from './chat.js';
import { toast, reactToExpense } from '../messages.js';
import { streakInfo } from '../insights.js';
import { $, money, esc, today, changed, setNum } from '../ui.js';

export const CATS = {
  healthy: { name: '健康', en: 'Healthy', desc: '高蛋白、多蔬菜、少油少鈉' },
  indulge: { name: '放縱', en: 'Indulge', desc: '今天不算熱量' },
  party: { name: '聚會', en: 'Party', desc: '揪團吃，每人價' },
  budget: { name: '省錢', en: 'Budget', desc: '吃飽又不傷荷包' },
};
const SLOTS = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐', snack: '點心' };
const SLOT_SHARE = { breakfast: 0.25, lunch: 0.35, dinner: 0.30, snack: 0.10 };
const ACTIVITY = [
  [1.2, '久坐（幾乎不運動）'],
  [1.375, '輕度（每週運動 1–3 天）'],
  [1.55, '中度（每週運動 3–5 天）'],
  [1.725, '高度（每週運動 6–7 天）'],
  [1.9, '非常高（勞力工作／一天兩練）'],
];
const GOALS = {
  cut: { name: '減脂', kcal: 0.8, pLbm: 2.4, pKg: 1.8 },
  keep: { name: '維持', kcal: 1, pLbm: 1.9, pKg: 1.4 },
  bulk: { name: '增肌', kcal: 1.1, pLbm: 2.2, pKg: 1.7 },
};
const NUTRIENTS = [
  ['kcal', '熱量', 'kcal'],
  ['p', '蛋白質', 'g'],
  ['c', '碳水', 'g'],
  ['f', '脂肪', 'g'],
  ['fiber', '膳食纖維', 'g'],
  ['sodium', '鈉', 'mg'],
];
const FALLBACK_TARGET = { kcal: 2000, p: 75, c: 270, f: 62, fiber: 28, sodium: 2300 };

const state = {
  cat: 'healthy',
  slot: 'auto',
  date: today(),
  pick: null,      // 目前抽到的餐點
  plan: null,      // 一鍵排好的菜單
  recent: [],      // 最近抽過的，避免連續重複
  browseCat: 'all',
  browseSlot: 'all',
  query: '',
  method: 'stove', // 食材搭配的烹煮方式
};

/* =========================================================
   計算
   ========================================================= */
const food = () => getData().food;

export function bodyStats(pf = food().profile) {
  const h = Number(pf.height), w = Number(pf.weight), age = Number(pf.age) || 30;
  if (!(h > 0 && w > 0)) return null;
  const bf = Number(pf.bodyFat) > 0 && Number(pf.bodyFat) < 70 ? Number(pf.bodyFat) : null;
  const muscle = Number(pf.muscle) > 0 ? Number(pf.muscle) : null;
  const lbm = bf != null ? w * (1 - bf / 100) : null;
  // 有體脂率 → Katch-McArdle（用去脂體重，肌肉多的人比較準）；沒有 → Mifflin-St Jeor
  const bmr = lbm != null ? 370 + 21.6 * lbm : 10 * w + 6.25 * h - 5 * age + (pf.sex === 'female' ? -161 : 5);
  const tdee = bmr * (Number(pf.activity) || 1.375);
  const goal = GOALS[pf.goal] || GOALS.keep;
  const kcal = Math.max(Math.round(goal.kcal * tdee), Math.round(bmr)); // 不建議吃低於基礎代謝
  const p = Math.round(lbm != null ? lbm * goal.pLbm : w * goal.pKg);
  const f = Math.round((kcal * (pf.goal === 'cut' ? 0.25 : 0.28)) / 9);
  const c = Math.max(0, Math.round((kcal - p * 4 - f * 9) / 4));
  const bmi = w / (h / 100) ** 2;
  const smm = muscle ? (muscle / w) * 100 : null;
  return {
    bmi, bf, lbm, muscle, smm, bmr, tdee, goal,
    formula: lbm != null ? 'Katch-McArdle' : 'Mifflin-St Jeor',
    target: { kcal, p, c, f, fiber: Math.round((kcal / 1000) * 14), sodium: 2300 },
  };
}

export const targets = () => bodyStats()?.target || FALLBACK_TARGET;

export function dayLog(date = state.date) { return food().log[date] || []; }

export function dayTotals(entries) {
  const t = { kcal: 0, p: 0, c: 0, f: 0, fiber: 0, sodium: 0, price: 0 };
  entries.forEach(e => Object.keys(t).forEach(k => { t[k] += Number(e[k]) || 0; }));
  return t;
}

function remaining(date = state.date) {
  const t = targets(), have = dayTotals(dayLog(date));
  const r = {};
  NUTRIENTS.forEach(([k]) => { r[k] = t[k] - have[k]; });
  return r;
}

function autoSlot() {
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  if (h < 10.5) return 'breakfast';
  if (h < 14) return 'lunch';
  if (h < 17) return 'snack';
  return 'dinner';
}
const currentSlot = () => (state.slot === 'auto' ? autoSlot() : state.slot);

/** 一餐的建議熱量：時段比例 × 目標，但不超過今天剩下的 */
function slotTarget(slot) {
  const t = targets(), rem = remaining();
  const share = t.kcal * SLOT_SHARE[slot];
  return rem.kcal > 0 ? Math.max(150, Math.min(share * 1.2, Math.max(share * 0.6, rem.kcal))) : 150;
}

/** 跟目標的差距分數（越小越好）：熱量最重要，其次蛋白質；鈉、脂肪超過才扣分 */
function gapScore(sum, goal) {
  const rel = (k, w) => (goal[k] > 0 ? w * Math.abs(sum[k] - goal[k]) / goal[k] : 0);
  const over = (k, w) => (sum[k] > goal[k] && goal[k] > 0 ? w * (sum[k] - goal[k]) / goal[k] : 0);
  return rel('kcal', 3) + rel('p', 2) + rel('c', 1) + rel('fiber', 0.8) + over('f', 1.2) + over('sodium', 1);
}

const weightedPick = (items, weightFn) => {
  const ws = items.map(weightFn);
  let r = Math.random() * ws.reduce((s, w) => s + w, 0);
  for (let i = 0; i < items.length; i++) { r -= ws[i]; if (r <= 0) return items[i]; }
  return items[items.length - 1];
};

function mealPool(cat, slot, budget) {
  let pool = MEALS.filter(m => (cat === 'all' || m.cats.includes(cat)) && (!budget || m.price <= budget));
  const bySlot = pool.filter(m => m.slots.includes(slot));
  return bySlot.length ? bySlot : pool;
}

/** 隨機抽一道：健康類會偏向符合這餐營養需求的選項 */
function pickMeal(cat, slot, budget) {
  let pool = mealPool(cat, slot, budget);
  if (!pool.length) return null;
  const goalKcal = slotTarget(slot);
  // 正餐不要抽到茶葉蛋這種太小份的單品
  const filling = slot === 'snack' ? pool : pool.filter(m => m.kcal >= goalKcal * 0.4);
  if (filling.length) pool = filling;
  const fresh = pool.filter(m => !state.recent.includes(m.id));
  const cands = fresh.length ? fresh : pool;
  const pick = weightedPick(cands, m => {
    if (cat !== 'healthy') return 1;
    const fit = Math.exp(-Math.abs(m.kcal - goalKcal) / goalKcal * 2);
    const protein = Math.min(2, (m.p * 4) / Math.max(m.kcal, 1) / 0.2); // 蛋白質熱量佔比 20% 以上加分
    return 0.15 + fit * protein;
  });
  state.recent = [pick.id, ...state.recent].slice(0, 6);
  return { ...pick, slot };
}

/** 食材搭配：1 主食 + 1 蛋白質 + 2 蔬菜（+ 早餐乳品／點心水果），份量自動調整到這餐的目標 */
function buildCombo(slot, { cheap = false, kcal = 0 } = {}) {
  const t = targets();
  const goal = { kcal: kcal || slotTarget(slot) };
  goal.p = (t.p * goal.kcal) / t.kcal;
  const by = g => INGREDIENTS.filter(i => i.group === g);
  const choose = (g, n = 1) => {
    const list = [...by(g)];
    const out = [];
    while (out.length < n && list.length) {
      const it = weightedPick(list, i => (cheap ? 1 / Math.max(i.price, 5) : 1));
      out.push(it);
      list.splice(list.indexOf(it), 1);
    }
    return out;
  };
  if (slot === 'snack') {
    const parts = [{ ...choose('dairy')[0], qty: 1 }, { ...choose('fruit')[0], qty: 1 }];
    if (goal.kcal > 300) parts.push({ ...choose('fat')[0], qty: 1 });
    return comboResult(parts, slot);
  }

  const carb = choose('carb')[0];
  const protein = choose('protein')[0];
  const vegs = choose('veg', 2);
  const extras = [];
  if (slot === 'breakfast') extras.push(choose(Math.random() < 0.5 ? 'dairy' : 'fruit')[0]);
  else if (Math.random() < 0.35) extras.push(choose('fruit')[0]);

  // 找最接近目標熱量與蛋白質的份量組合
  let best = null;
  for (const cq of [0.5, 0.75, 1, 1.25, 1.5, 2]) {
    for (const pq of [0.5, 1, 1.5, 2]) {
      const parts = [{ ...carb, qty: cq }, { ...protein, qty: pq }, ...vegs.map(v => ({ ...v, qty: 1 })), ...extras.map(x => ({ ...x, qty: 1 }))];
      const sum = sumParts(parts);
      const score = Math.abs(sum.kcal - goal.kcal) / goal.kcal * 2 + Math.abs(sum.p - goal.p) / goal.p;
      if (!best || score < best.score) best = { parts, score, sum };
    }
  }
  // 熱量還不夠就加一份好油
  if (best.sum.kcal < goal.kcal * 0.85) best.parts.push({ ...choose('fat')[0], qty: 1 });
  return comboResult(best.parts, slot);
}


/** 依烹煮方式命名，例如「氣炸雞胸肉＋地瓜＋氣炸四季豆、甜椒」 */
function comboName(parts, method) {
  const protein = parts.find(p => p.group === 'protein');
  const carb = parts.find(p => p.group === 'carb');
  const vegs = parts.filter(p => p.group === 'veg');
  if (!protein) return parts.map(p => p.name).join('＋') + '（點心組合）';
  const pName = protein.name === '雞蛋' && method === 'steam' ? '蒸蛋' : `${proteinVerb(protein.name, method)}${protein.name}`;
  return `${pName}＋${carb.name}＋${vegVerb(vegs.map(v => v.name), method)}${vegs.map(v => v.name).join('、')}`;
}

/** 換烹煮方式：同樣的食材，重新產生名稱與食譜 */
function applyMethod(m, method) {
  m.method = method;
  m.name = comboName(m.parts, method);
  m.recipe = buildRecipe(m.parts, method, m.season);
  return m;
}

function sumParts(parts) {
  const s = { price: 0, kcal: 0, p: 0, c: 0, f: 0, fiber: 0, sodium: 0 };
  parts.forEach(it => Object.keys(s).forEach(k => { s[k] += (it[k] || 0) * it.qty; }));
  return s;
}

function comboResult(parts, slot) {
  const s = sumParts(parts);
  const fmtQty = q => (q === 1 ? '' : ` ×${q}`);
  return applyMethod({
    id: `combo-${uid()}`,
    parts,
    season: pickSeason(),
    combo: true,
    slot,
    cats: ['healthy'],
    slots: [slot],
    price: Math.round(s.price),
    kcal: Math.round(s.kcal), p: Math.round(s.p), c: Math.round(s.c), f: Math.round(s.f),
    fiber: Math.round(s.fiber), sodium: Math.round(s.sodium),
    desc: parts.map(it => `${it.name}（${it.unit}${fmtQty(it.qty)}）`).join('、'),
  }, state.method);
}

/** 某個類別在某時段可以選的餐點；該時段完全沒有這類餐點時，才從健康／省錢補上 */
function slotPool(cat, slot, budget) {
  const ok = m => !budget || m.price <= budget;
  let pool = MEALS.filter(m => m.slots.includes(slot) && m.cats.includes(cat) && ok(m));
  if (!pool.length) pool = MEALS.filter(m => m.slots.includes(slot) && (m.cats.includes('healthy') || m.cats.includes('budget')) && ok(m));
  return pool.length ? pool : MEALS.filter(m => m.slots.includes(slot));
}

/** 一鍵排菜單：依上方選的類別（健康／放縱／聚會／省錢／食材搭配），排滿今天還沒吃的時段 */
function planDay(cat, budget) {
  const eaten = new Set(dayLog().map(e => e.slot));
  const slots = Object.keys(SLOTS).filter(s => !eaten.has(s));
  if (!slots.length) return null;
  const rem = remaining();
  const goal = {};
  NUTRIENTS.forEach(([k]) => { goal[k] = Math.max(0, rem[k]); });
  if (goal.kcal < 150) return { cat, slots: [], meals: [], full: true };

  // 剩下的熱量按時段比例分配
  const shareSum = slots.reduce((sum, sl) => sum + SLOT_SHARE[sl], 0);
  const slotKcal = Object.fromEntries(slots.map(sl => [sl, Math.max(150, goal.kcal * SLOT_SHARE[sl] / shareSum)]));

  if (cat === 'combo') {
    const cheap = budget > 0 && budget < 120;
    return { cat, slots, slotKcal, meals: slots.map(sl => buildCombo(sl, { cheap, kcal: slotKcal[sl] })) };
  }

  const pools = Object.fromEntries(slots.map(sl => [sl, slotPool(cat, sl, budget)]));
  let best = null;
  for (let n = 0; n < 400; n++) {
    // 點心可以省略
    const meals = slots.map(sl => (sl === 'snack' && Math.random() < 0.4 ? null : { ...pools[sl][Math.floor(Math.random() * pools[sl].length)], slot: sl })).filter(Boolean);
    // 同一道不要一天出現兩次
    const dup = new Set(meals.map(m => m.id)).size < meals.length;
    const score = gapScore(dayTotals(meals), goal) + (cat === 'healthy' ? 0 : Math.random() * 0.6) + (dup ? 100 : 0);
    if (!best || score < best.score) best = { meals, score };
  }
  return { cat, slots, slotKcal, meals: best.meals, goal };
}

/** 菜單中換掉其中一道 */
function rerollPlanItem(i) {
  const p = state.plan;
  const old = p.meals[i];
  const budget = Number($('food-budget').value) || 0;
  if (p.cat === 'combo') {
    p.meals[i] = buildCombo(old.slot, { cheap: budget > 0 && budget < 120, kcal: p.slotKcal?.[old.slot] || old.kcal });
    return;
  }
  const used = new Set(p.meals.map(m => m.id));
  const pool = slotPool(p.cat, old.slot, budget).filter(m => !used.has(m.id));
  if (!pool.length) return;
  // 偏向熱量接近原本那道的選項，整天的營養才不會差太多
  const next = weightedPick(pool, m => Math.exp(-Math.abs(m.kcal - old.kcal) / Math.max(old.kcal, 150) * 2) + 0.05);
  p.meals[i] = { ...next, slot: old.slot };
}

/** 補足差額：找出加進去後最接近今日目標的 3 個選項 */
function gapSuggestions() {
  const rem = remaining();
  if (rem.kcal < 120) return [];
  const goal = {};
  NUTRIENTS.forEach(([k]) => { goal[k] = Math.max(0, rem[k]); });
  return MEALS
    .filter(m => m.kcal > 0 && m.kcal <= rem.kcal * 1.15)
    .map(m => ({ m, s: gapScore(m, goal) - (m.cats.includes('healthy') ? 0.6 : 0) + (m.cats.includes('indulge') ? 0.4 : 0) }))
    .sort((a, b) => a.s - b.s)
    .slice(0, 3)
    .map(x => x.m);
}

/* =========================================================
   記錄
   ========================================================= */
function addEntries(meals, { bulk = false } = {}) {
  const f = food();
  const list = f.log[state.date] || (f.log[state.date] = []);
  const before = dayTotals(list).kcal;
  const prevStreak = streakInfo(getData()).current;
  const txs = [];
  meals.forEach(m => {
    const entry = {
      id: uid(), name: m.name, slot: m.slot || currentSlot(), price: m.price,
      kcal: m.kcal, p: m.p, c: m.c, f: m.f, fiber: m.fiber, sodium: m.sodium,
      cats: m.cats, combo: !!m.combo,
    };
    if (f.autoExpense && m.price > 0) {
      const tx = { id: uid(), type: 'expense', amount: m.price, category: '餐飲', date: state.date, note: `${SLOTS[entry.slot]}：${m.name}` };
      entry.txId = tx.id;
      txs.push(tx);
    }
    list.push(entry);
  });
  // 只保留最近 180 天的飲食紀錄
  const cutoff = new Date(Date.now() - 180 * 864e5).toISOString().slice(0, 10);
  Object.keys(f.log).forEach(d => { if (d < cutoff) delete f.log[d]; });

  if (txs.length) txs.forEach(tx => getData().transactions.push(tx));
  save();
  if (txs.length === 1 && !bulk) reactToExpense(txs[0], { prevStreak });
  else if (txs.length) toast('info', 'LEDGER', `已記錄 ${txs.length} 筆餐飲支出`, `共 ${money(txs.reduce((s, t) => s + t.amount, 0))} 元`, { ms: 3500 });

  // 熱量提醒
  const t = targets(), after = dayTotals(list).kcal;
  if (getData().settings.roast) {
    if (after > t.kcal * 1.1 && before <= t.kcal * 1.1) {
      toast('roast', 'FOOD · 熱量超標', `今天已經吃了 ${money(after)} kcal`, `比目標多 ${money(after - t.kcal)} kcal。明天的你會感謝現在停下來的你。`, { ms: 6000, key: 'food' });
    } else if (after >= t.kcal * 0.9 && after <= t.kcal * 1.1 && (before < t.kcal * 0.9)) {
      const p = dayTotals(list).p;
      toast('praise', 'FOOD · 達標', '今天的熱量剛剛好', p >= t.p * 0.9 ? '蛋白質也吃夠了，完美的一天。' : `蛋白質還差 ${Math.round(t.p - p)}g，睡前來杯豆漿？`, { ms: 5000, key: 'food' });
    }
  }
  changed();
}

/** 把一筆飲食紀錄記成餐飲支出 */
function bookEntry(id) {
  const entry = dayLog().find(x => x.id === id);
  if (!entry || entry.txId) return;
  if (!(entry.price > 0)) { toast('info', 'FOOD', '先填上實際金額再記帳', '', { ms: 2500 }); return; }
  const prevStreak = streakInfo(getData()).current;
  const tx = { id: uid(), type: 'expense', amount: entry.price, category: '餐飲', date: state.date, note: `${SLOTS[entry.slot]}：${entry.name}` };
  entry.txId = tx.id;
  getData().transactions.push(tx);
  save();
  reactToExpense(tx, { prevStreak });
  changed();
}

function removeEntry(id) {
  const list = food().log[state.date] || [];
  const e = list.find(x => x.id === id);
  if (!e) return;
  food().log[state.date] = list.filter(x => x.id !== id);
  if (!food().log[state.date].length) delete food().log[state.date];
  if (e.txId && getData().transactions.some(t => t.id === e.txId)) {
    deleteTransaction(e.txId); // 內含 save
    toast('info', 'FOOD', `已移除「${e.name}」`, '對應的餐飲支出也一併刪除了。', { ms: 3500 });
  } else save();
  changed();
}

/* =========================================================
   畫面
   ========================================================= */
const tagHtml = m => m.cats.map(c => `<span class="ftag ${c}">${CATS[c].name}</span>`).join('');
const macroLine = m => `<span>${money(m.kcal)} kcal</span><span>蛋白 ${Math.round(m.p)}g</span><span>碳水 ${Math.round(m.c)}g</span><span>脂肪 ${Math.round(m.f)}g</span>`;

function renderProfile() {
  const pf = food().profile;
  const set = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v ?? ''; };
  set('fp-sex', pf.sex || 'male');
  set('fp-age', pf.age || '');
  set('fp-height', pf.height || '');
  set('fp-weight', pf.weight || '');
  set('fp-bf', pf.bodyFat || '');
  set('fp-muscle', pf.muscle || '');
  set('fp-activity', String(pf.activity || 1.375));
  set('fp-goal', pf.goal || 'keep');
  $('fp-auto').checked = !!food().autoExpense;

  const s = bodyStats();
  const box = $('fp-result');
  if (!s) {
    box.innerHTML = '<p class="empty">輸入身高、體重（最好加上體脂與骨骼肌）就能算出你的 TDEE 和每日營養需求。<br>目前先用一般成人 2000 kcal 計算。</p>';
    return;
  }
  const bmiLv = s.bmi < 18.5 ? ['過輕', 'warn'] : s.bmi < 24 ? ['正常', 'pos'] : s.bmi < 27 ? ['過重', 'warn'] : ['肥胖', 'neg'];
  const female = pf.sex === 'female';
  const bfLv = s.bf == null ? null : s.bf < (female ? 18 : 10) ? ['偏低', 'warn'] : s.bf <= (female ? 28 : 20) ? ['標準', 'pos'] : s.bf <= (female ? 33 : 25) ? ['偏高', 'warn'] : ['過高', 'neg'];
  const smmLv = s.smm == null ? null : s.smm < (female ? 30 : 38) ? ['偏低', 'warn'] : s.smm < (female ? 35 : 44) ? ['標準', 'pos'] : ['優秀', 'pos'];
  const t = s.target;
  const pct = (g, k) => Math.round((g * k / t.kcal) * 100);
  let advice = '';
  if (smmLv?.[0] === '偏低' && pf.goal !== 'bulk') advice = '骨骼肌率偏低：建議搭配重量訓練，蛋白質吃足，減脂速度放慢一點。';
  else if (bfLv && (bfLv[0] === '過高' || bfLv[0] === '偏高') && pf.goal !== 'cut') advice = '體脂偏高：可以把目標改成「減脂」，熱量會自動下修 20%。';
  else if (bfLv?.[0] === '偏低' && pf.goal === 'cut') advice = '體脂已經很低了，繼續減脂要小心，建議改成「維持」。';

  box.innerHTML = `
    <div class="body-grid">
      <div><span>BMI</span><b>${s.bmi.toFixed(1)}</b><em class="${bmiLv[1]}">${bmiLv[0]}</em></div>
      <div><span>體脂率</span><b>${s.bf != null ? `${s.bf}%` : '—'}</b><em class="${bfLv?.[1] || ''}">${bfLv?.[0] || '未填'}</em></div>
      <div><span>骨骼肌率</span><b>${s.smm != null ? `${s.smm.toFixed(1)}%` : '—'}</b><em class="${smmLv?.[1] || ''}">${smmLv?.[0] || '未填'}</em></div>
      <div><span>去脂體重</span><b>${s.lbm != null ? `${s.lbm.toFixed(1)}` : '—'}</b><em>kg</em></div>
      <div><span>基礎代謝 BMR</span><b>${money(s.bmr)}</b><em>${s.formula}</em></div>
      <div><span>TDEE</span><b>${money(s.tdee)}</b><em>每日總消耗</em></div>
    </div>
    <div class="target-line">
      <div><span>每日目標（${s.goal.name}）</span><b>${money(t.kcal)}</b><em>kcal</em></div>
      <div class="macro-bar" aria-hidden="true">
        <i style="flex:${t.p * 4}" class="mp"></i><i style="flex:${t.c * 4}" class="mc"></i><i style="flex:${t.f * 9}" class="mf"></i>
      </div>
      <div class="macro-legend mono">
        <span><i class="mp"></i>蛋白質 ${t.p}g · ${pct(t.p, 4)}%</span>
        <span><i class="mc"></i>碳水 ${t.c}g · ${pct(t.c, 4)}%</span>
        <span><i class="mf"></i>脂肪 ${t.f}g · ${pct(t.f, 9)}%</span>
        <span>纖維 ≥ ${t.fiber}g</span><span>鈉 ≤ ${t.sodium}mg</span>
      </div>
      <div class="slot-split mono">${Object.entries(SLOT_SHARE).map(([k, v]) => `<span>${SLOTS[k]} ${money(t.kcal * v)}</span>`).join('')}</div>
    </div>
    ${advice ? `<p class="note advice">${advice}</p>` : ''}`;
}

function renderPicker() {
  document.querySelectorAll('#food-cats button').forEach(b => b.classList.toggle('on', b.dataset.cat === state.cat));
  document.querySelectorAll('#food-slot .chip').forEach(b => b.classList.toggle('on', b.dataset.slot === state.slot));
  $('food-slot-hint').textContent = state.slot === 'auto' ? `現在是${SLOTS[autoSlot()]}時間` : '';
  $('food-method').hidden = state.cat !== 'combo';
  document.querySelectorAll('#food-method .chip').forEach(b => b.classList.toggle('on', b.dataset.method === state.method));
  const m = state.pick;
  const card = $('food-result');
  if (!m) {
    card.innerHTML = '<p class="empty">選一個類別，讓命運幫你決定。</p>';
    return;
  }
  const goalKcal = slotTarget(m.slot);
  const diff = m.kcal - goalKcal;
  card.innerHTML = `
    <div class="fr-top mono"><span>${SLOTS[m.slot]} · 建議 ${money(goalKcal)} kcal</span><span>${m.combo ? '食材搭配' : tagHtml(m)}</span></div>
    <div class="fr-name" id="fr-name">${esc(m.name)}</div>
    <p class="fr-desc">${esc(m.desc)}</p>
    <div class="fr-nums">
      <div><span>價格（可改）</span>${priceInput('id="fr-price"', m.price)}</div>
      <div><span>熱量</span><b>${money(m.kcal)}</b><em class="${Math.abs(diff) <= goalKcal * 0.15 ? 'pos' : diff > 0 ? 'neg' : 'warn'}">${diff > 0 ? '+' : '−'}${money(Math.abs(diff))}</em></div>
      <div><span>蛋白質</span><b>${Math.round(m.p)}g</b></div>
      <div><span>碳水</span><b>${Math.round(m.c)}g</b></div>
      <div><span>脂肪</span><b>${Math.round(m.f)}g</b></div>
      <div><span>纖維</span><b>${Math.round(m.fiber)}g</b></div>
      <div><span>鈉</span><b>${money(m.sodium)}</b></div>
    </div>
    ${m.recipe ? recipeHtml(m.recipe) : ''}
    <div class="actions">
      <button type="button" class="btn primary" id="fr-add">就吃這個</button>
      <button type="button" class="btn" id="fr-again">再抽一次</button>
      <button type="button" class="btn ghost" id="fr-ask">問 AI 怎麼做更好</button>
    </div>`;
}

function recipeHtml(r) {
  return `
    <div class="recipe">
      <div class="recipe-head"><b>食譜 · ${METHODS[r.method].name}</b><span class="mono muted">${esc(r.season)}風味 · 約 ${r.minutes} 分鐘</span></div>
      ${r.notes.length ? `<p class="recipe-note">${r.notes.map(esc).join('<br>')}</p>` : ''}
      <ol class="recipe-steps">${r.steps.map(s => `<li><span class="mono tag">${esc(s.tag)}</span><p>${esc(s.text)}</p>${s.min ? `<span class="mono min">${s.min} 分</span>` : '<span></span>'}</li>`).join('')}</ol>
      <p class="recipe-tip">${esc(r.tip)}</p>
    </div>`;
}

/** 把食譜轉成文字（給 AI 參考） */
export function recipeText(m) {
  if (!m) return '';
  let t = `${m.name}\n食材：${m.desc}\n營養：${m.kcal} kcal、蛋白質 ${m.p}g、碳水 ${m.c}g、脂肪 ${m.f}g、鈉 ${m.sodium}mg、約 ${m.price} 元`;
  if (m.recipe) t += `\n烹煮方式：${METHODS[m.recipe.method].name}\n` + m.recipe.steps.map((s, i) => `${i + 1}. ${s.text}`).join('\n');
  return t;
}
export const currentPick = () => state.pick;

const priceInput = (attrs, v) => `<label class="price-edit mono">$<input type="number" min="0" step="1" inputmode="numeric" ${attrs} value="${Math.round(v)}" aria-label="實際價格" /></label>`;

function renderPlan() {
  const box = $('food-plan');
  const p = state.plan;
  if (!p) { box.innerHTML = ''; return; }
  if (p.full || !p.meals.length) {
    box.innerHTML = '<p class="note">今天的時段都吃過了，或熱量已經差不多了。</p>';
    return;
  }
  const sum = dayTotals(p.meals);
  const catName = p.cat === 'combo' ? `食材搭配（${METHODS[state.method].name}）` : CATS[p.cat].name;
  box.innerHTML = `
    <h3 class="sub">${catName}菜單 · 今天剩下的時段 · ${money(sum.kcal)} kcal · <span id="plan-total">$${money(sum.price)}</span></h3>
    <p class="note">價格是常見售價，可以直接改成實際付的金額再加入。</p>
    <ul class="plan-list editable">${p.meals.map((m, i) => `
      <li><span class="slot mono">${SLOTS[m.slot]}</span>
        <div><b>${esc(m.name)}</b>${m.combo ? `<div class="mono muted">${esc(m.desc)}</div>` : ''}</div>
        <span class="mono muted">${money(m.kcal)} kcal · 蛋白 ${m.p}g</span>
        ${priceInput(`data-plan-price="${i}"`, m.price)}
        <button type="button" class="btn tiny" data-reroll="${i}">換一道</button></li>`).join('')}
    </ul>
    <div class="actions"><button type="button" class="btn primary" id="plan-add">全部加入今日</button><button type="button" class="btn" id="plan-again">重新排</button><button type="button" class="btn ghost" id="plan-close">收起</button></div>`;
}

function renderIntake() {
  const list = dayLog();
  const have = dayTotals(list);
  const t = targets();
  const isToday = state.date === today();
  if (document.activeElement !== $('food-date')) $('food-date').value = state.date;

  setNum($('fm-target'), t.kcal);
  setNum($('fm-eaten'), have.kcal);
  setNum($('fm-left'), t.kcal - have.kcal, undefined, t.kcal - have.kcal < 0 ? 'neg' : 'pos');
  setNum($('fm-cost'), have.price);
  $('fm-bar').style.width = `${Math.min(100, (have.kcal / t.kcal) * 100)}%`;
  $('fm-bar').className = `meter-fill${have.kcal > t.kcal * 1.1 ? ' over' : have.kcal > t.kcal * 0.9 ? '' : ' warn'}`;

  $('food-nutrients').innerHTML = NUTRIENTS.map(([k, label, unit]) => {
    const v = have[k], goal = t[k], ratio = goal ? v / goal : 0;
    const limitType = k === 'sodium'; // 鈉是上限，越少越好
    const diff = goal - v;
    let cls = '', text;
    if (limitType) { cls = diff < 0 ? 'neg' : 'pos'; text = diff < 0 ? `超過 ${money(-diff)}` : `尚可 ${money(diff)}`; }
    else if (Math.abs(diff) <= goal * 0.1) { cls = 'pos'; text = '剛好'; }
    else if (diff > 0) { cls = 'warn'; text = `還差 ${money(diff)}`; }
    else { cls = k === 'fiber' || k === 'p' ? 'pos' : 'neg'; text = `超過 ${money(-diff)}`; }
    return `<div class="nut">
      <div class="nut-k"><span>${label}</span><span class="mono"><b>${money(v)}</b> / ${money(goal)} ${unit}</span></div>
      <div class="nut-bar"><i class="${cls}" style="width:${Math.min(100, ratio * 100)}%"></i>${ratio > 1 ? `<i class="overflow" style="width:${Math.min(100, (ratio - 1) * 100)}%"></i>` : ''}</div>
      <div class="nut-d mono ${cls}">${text}</div>
    </div>`;
  }).join('');

  $('food-log').innerHTML = list.length ? Object.keys(SLOTS).map(slot => {
    const items = list.filter(e => e.slot === slot);
    if (!items.length) return '';
    const sub = dayTotals(items);
    return `<li class="tx-day"><span>${SLOTS[slot]}</span><span>${money(sub.kcal)} kcal</span></li>` + items.map(e => `
      <li class="food-entry">
        <div><b>${esc(e.name)}</b><div class="mono muted">${macroLine(e)}${e.txId ? '<span class="pos">已記帳</span>' : ''}</div></div>
        <div class="entry-price">${priceInput(`data-entry-price="${e.id}"`, e.price)}${e.txId ? '' : `<button type="button" class="btn tiny ghost" data-book="${e.id}" title="記一筆餐飲支出">記帳</button>`}</div>
        <button type="button" class="icon-btn del" data-del="${e.id}" aria-label="移除 ${esc(e.name)}"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>
      </li>`).join('');
  }).join('') : `<li class="empty">${isToday ? '今天還沒有記錄。抽一餐，或從下方菜單直接加入。' : '這天沒有飲食紀錄。'}</li>`;

  const sug = isToday ? gapSuggestions() : [];
  $('food-gap').innerHTML = sug.length
    ? `<h3 class="sub">補足差額 · 還差 ${money(t.kcal - have.kcal)} kcal、蛋白質 ${Math.max(0, Math.round(t.p - have.p))}g</h3>
       <ul class="plan-list">${sug.map(m => `<li><span class="slot mono">${m.slots.map(s => SLOTS[s]).join('/')}</span><b>${esc(m.name)}</b><span class="mono muted">${money(m.kcal)} kcal · 蛋白 ${m.p}g</span><button type="button" class="btn tiny" data-add="${m.id}">加入</button></li>`).join('')}</ul>`
    : have.kcal >= t.kcal * 0.9 && list.length ? '<p class="note">今天的熱量已經差不多了，剩下的就喝水吧。</p>' : '';
}

function renderBrowse() {
  const q = state.query.trim().toLowerCase();
  const items = MEALS.filter(m =>
    (state.browseCat === 'all' || m.cats.includes(state.browseCat)) &&
    (state.browseSlot === 'all' || m.slots.includes(state.browseSlot)) &&
    (!q || m.name.toLowerCase().includes(q) || m.desc.toLowerCase().includes(q)));
  document.querySelectorAll('#browse-cat .f').forEach(b => b.classList.toggle('active', b.dataset.cat === state.browseCat));
  $('browse-count').textContent = `${items.length} / ${MEALS.length} 道`;
  $('browse-list').innerHTML = items.length ? items.map(m => `
    <li class="menu-row">
      <div><b>${esc(m.name)}</b> ${tagHtml(m)}<div class="mono muted">${esc(m.desc)}</div></div>
      <div class="mono macros">${macroLine(m)}</div>
      <span class="mono price">$${money(m.price)}</span>
      <button type="button" class="btn tiny" data-add="${m.id}">加入</button>
    </li>`).join('') : '<li class="empty">找不到符合的餐點</li>';
}

export function renderFood() {
  renderProfile();
  renderChat();
  renderPicker();
  renderPlan();
  renderIntake();
  renderBrowse();
}

/* =========================================================
   互動
   ========================================================= */
function spin() {
  const slot = currentSlot();
  const budget = Number($('food-budget').value) || 0;
  const next = state.cat === 'combo'
    ? buildCombo(slot, { cheap: budget > 0 && budget < 120 })
    : pickMeal(state.cat, slot, budget);
  if (!next) {
    toast('info', 'FOOD', '這個預算找不到餐點', '把預算上限調高一點試試。', { ms: 3500 });
    return;
  }
  // 拉霸動畫：快速閃過幾個候選再停下
  const card = $('food-result');
  const pool = state.cat === 'combo' ? INGREDIENTS : mealPool(state.cat, slot, budget);
  state.pick = next;
  renderPicker();
  const nameEl = $('fr-name');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  card.classList.add('spinning');
  let n = 0;
  const timer = setInterval(() => {
    nameEl.textContent = pool[Math.floor(Math.random() * pool.length)].name;
    if (++n >= 12) {
      clearInterval(timer);
      nameEl.textContent = next.name;
      card.classList.remove('spinning');
      card.classList.remove('landed'); void card.offsetWidth; card.classList.add('landed');
    }
  }, 55 + n * 4);
}

export function initFood() {
  initChat();
  // 身體數據
  $('fp-activity').innerHTML = ACTIVITY.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  $('food-profile').addEventListener('submit', e => {
    e.preventDefault();
    const num = id => (Number($(id).value) > 0 ? Number($(id).value) : '');
    food().profile = {
      sex: $('fp-sex').value, age: num('fp-age'), height: num('fp-height'), weight: num('fp-weight'),
      bodyFat: num('fp-bf'), muscle: num('fp-muscle'), activity: Number($('fp-activity').value), goal: $('fp-goal').value,
    };
    save();
    changed();
    const s = bodyStats();
    if (s) toast('info', 'TDEE', `每日目標 ${money(s.target.kcal)} kcal`, `TDEE ${money(s.tdee)} · 蛋白質 ${s.target.p}g · 碳水 ${s.target.c}g · 脂肪 ${s.target.f}g`, { ms: 5000 });
  });
  $('fp-auto').addEventListener('change', e => { food().autoExpense = e.target.checked; save(); });

  // 抽選
  $('food-cats').addEventListener('click', e => {
    const b = e.target.closest('button[data-cat]');
    if (!b) return;
    state.cat = b.dataset.cat;
    state.plan = null;
    spin();
    renderPlan();
  });
  $('food-slot').addEventListener('click', e => {
    const b = e.target.closest('[data-slot]');
    if (!b) return;
    state.slot = b.dataset.slot;
    renderPicker();
  });
  $('food-method').addEventListener('click', e => {
    const b = e.target.closest('[data-method]');
    if (!b) return;
    state.method = b.dataset.method;
    // 已經抽到食材搭配 → 同樣的食材換成新的烹煮方式；否則直接抽一份
    if (state.pick?.parts) { applyMethod(state.pick, state.method); renderPicker(); }
    else if (state.cat === 'combo') spin();
    else renderPicker();
  });
  $('food-result').addEventListener('click', e => {
    if (e.target.id === 'fr-ask' && state.pick) askAboutMeal(state.pick);
    if (e.target.id === 'fr-again') spin();
    if (e.target.id === 'fr-add' && state.pick) {
      state.pick.price = Math.max(0, Math.round(Number($('fr-price')?.value) || 0));
      if (state.date !== today()) state.date = today();
      addEntries([state.pick]);
      toast('praise', 'FOOD', `${SLOTS[state.pick.slot]}決定吃「${state.pick.name}」`, '', { ms: 3000, low: true });
      state.pick = null;
      renderPicker();
    }
  });

  // 一鍵排菜單
  $('food-plan-btn').addEventListener('click', () => {
    state.date = today();
    state.plan = planDay(state.cat, Number($('food-budget').value) || 0);
    if (!state.plan) toast('info', 'FOOD', '今天四個時段都記錄過了', '', { ms: 3000 });
    renderPlan();
  });
  $('food-plan').addEventListener('input', e => {
    const i = e.target.dataset.planPrice;
    if (i == null || !state.plan) return;
    state.plan.meals[i].price = Math.max(0, Number(e.target.value) || 0);
    $('plan-total').textContent = `$${money(dayTotals(state.plan.meals).price)}`;
  });
  $('food-plan').addEventListener('click', e => {
    const r = e.target.closest('[data-reroll]');
    if (r && state.plan) { rerollPlanItem(Number(r.dataset.reroll)); renderPlan(); return; }
    if (e.target.id === 'plan-again') $('food-plan-btn').click();
    if (e.target.id === 'plan-close') { state.plan = null; renderPlan(); }
    if (e.target.id === 'plan-add' && state.plan) {
      const meals = state.plan.meals;
      state.plan = null;
      addEntries(meals, { bulk: true });
    }
  });

  // 今日紀錄
  $('food-date').addEventListener('change', e => { state.date = e.target.value || today(); renderIntake(); });
  // 修改實際價格：已記帳的會同步更新那筆支出
  $('food-log').addEventListener('change', e => {
    const id = e.target.dataset.entryPrice;
    if (!id) return;
    const entry = dayLog().find(x => x.id === id);
    if (!entry) return;
    entry.price = Math.max(0, Math.round(Number(e.target.value) || 0));
    const tx = entry.txId && getData().transactions.find(t => t.id === entry.txId);
    if (tx) {
      if (entry.price > 0) tx.amount = entry.price;
      else { getData().transactions = getData().transactions.filter(t => t.id !== tx.id); delete entry.txId; }
    }
    save();
    changed();
    toast('info', 'FOOD', `「${entry.name}」改為 $${money(entry.price)}`, tx ? '記帳金額也一併更新了。' : '', { ms: 2500, low: true });
  });
  $('food-log').addEventListener('click', e => {
    const bk = e.target.closest('[data-book]');
    if (bk) { bookEntry(bk.dataset.book); return; }
    const b = e.target.closest('[data-del]');
    if (b) removeEntry(b.dataset.del);
  });
  const addById = e => {
    const b = e.target.closest('[data-add]');
    if (!b) return;
    const m = MEALS.find(x => x.id === b.dataset.add);
    if (!m) return;
    const slot = m.slots.includes(currentSlot()) ? currentSlot() : m.slots[0];
    addEntries([{ ...m, slot }]);
    toast('info', 'FOOD', `已加入${SLOTS[slot]}：${m.name}`, `${money(m.kcal)} kcal`, { ms: 2500, low: true });
  };
  $('food-gap').addEventListener('click', addById);
  $('browse-list').addEventListener('click', addById);

  // 菜單資料庫
  $('browse-cat').addEventListener('click', e => {
    const b = e.target.closest('[data-cat]');
    if (b) { state.browseCat = b.dataset.cat; renderBrowse(); }
  });
  $('browse-slot').addEventListener('change', e => { state.browseSlot = e.target.value; renderBrowse(); });
  $('browse-q').addEventListener('input', e => { state.query = e.target.value; renderBrowse(); });

  // 類別按鈕上的數量
  document.querySelectorAll('#food-cats button[data-cat]').forEach(b => {
    const n = b.dataset.cat === 'combo' ? '∞' : MEALS.filter(m => m.cats.includes(b.dataset.cat)).length;
    b.querySelector('small').textContent = b.dataset.cat === 'combo' ? `${INGREDIENTS.length} 種食材` : `${n} 道`;
  });
}
