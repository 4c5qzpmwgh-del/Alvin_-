// 03 目標：儲蓄目標、連續紀錄、成就徽章
import { getData, save, upsertGoal, deleteGoal } from '../store.js';
import { streakInfo, goalInfo, BADGES } from '../insights.js';
import { toast } from '../messages.js';
import { $, money, esc, today, ICON, setNum, changed } from '../ui.js';

const plain = n => String(Math.round(n));

function streakMessage(cur, best) {
  if (cur === 0) return '今天已經破功了。明天重新開始，從第 1 天算起。';
  if (cur >= best && best >= 3) return '這是你的最佳紀錄，每多一天都是新高。';
  if (cur >= 30) return '一個月沒有亂花錢，你已經不是普通人了。';
  if (cur >= 7) return '一週以上的自律，保持下去。';
  if (cur >= 3) return '好的開始。再撐幾天就能解鎖「七日自律」。';
  return '每一天沒有不必要消費，就多一天紀錄。';
}

function renderStreak() {
  const s = streakInfo(getData());
  setNum($('g-streak'), s.current, n => `${plain(n)} 天`);
  setNum($('g-best'), s.best, n => `${plain(n)} 天`);
  $('g-streak-big').textContent = s.current;
  $('g-streak-msg').textContent = streakMessage(s.current, s.best);
  $('g-streak-days').innerHTML = s.days.map(d =>
    `<span class="sd ${d.state}" title="${d.date}${d.state === 'bad' ? '：有超標' : d.state === 'ok' ? '：守住' : ''}"></span>`).join('');
}

function renderGoals() {
  const goals = getData().goals;
  let totalSaved = 0;
  $('goal-list').innerHTML = goals.map(g => {
    const i = goalInfo(g);
    totalSaved += i.saved;
    const deadline = g.deadline
      ? (i.done ? '已達成' : i.daysLeft === 0 ? '今天到期' : `剩 ${i.daysLeft} 天 · 每天需存 ${money(Math.ceil(i.dailyNeeded))}`)
      : (i.done ? '已達成' : '未設期限');
    return `<div class="goal ${i.done ? 'done' : ''}" data-id="${esc(g.id)}">
      <div class="goal-top">
        <div><b>${esc(g.name)}</b><span class="muted mono small">${esc(deadline)}</span></div>
        <div class="ops">
          <button class="icon-btn" data-act="edit" aria-label="編輯">${ICON.edit}</button>
          <button class="icon-btn del" data-act="del" aria-label="刪除">${ICON.del}</button>
        </div>
      </div>
      <div class="goal-bar"><div style="width:${(i.pct * 100).toFixed(1)}%"></div></div>
      <div class="goal-nums mono"><span>${money(i.saved)} / ${money(g.target)}</span><span>${Math.floor(i.pct * 100)}%</span></div>
      ${i.done ? '' : `<form class="goal-add" data-act="contribute">
        <input type="number" min="1" step="1" placeholder="金額" aria-label="存入金額" required />
        <button class="btn tiny primary" value="in">存入</button>
        <button class="btn tiny" value="out">取出</button>
      </form>`}
    </div>`;
  }).join('');
  $('goal-empty').hidden = goals.length > 0;
  setNum($('g-saved'), totalSaved);
}

function renderBadges() {
  const got = getData().badges;
  const n = BADGES.filter(b => got[b.id]).length;
  setNum($('g-badges'), n, v => `${plain(v)} / ${BADGES.length}`);
  $('badge-count').textContent = `已解鎖 ${n} / ${BADGES.length}`;
  $('badge-list').innerHTML = BADGES.map(b => {
    const at = got[b.id];
    return `<div class="badge ${at ? 'on' : ''}">
      <span class="glyph">${esc(b.glyph)}</span>
      <div><b>${esc(b.name)}</b><span>${esc(b.desc)}</span>
      <small class="mono">${at ? `解鎖於 ${at.slice(0, 10).replaceAll('-', '.')}` : '未解鎖'}</small></div>
    </div>`;
  }).join('');
}

function resetGoalForm() {
  $('goal-form').reset();
  $('goal-id').value = '';
  $('goal-submit').textContent = '新增目標';
  $('goal-cancel').hidden = true;
}

export function renderGoalsPage() {
  renderStreak();
  renderGoals();
  renderBadges();
}

export function initGoals() {
  $('goal-form').addEventListener('submit', e => {
    e.preventDefault();
    const id = $('goal-id').value;
    const old = id ? getData().goals.find(g => g.id === id) : null;
    upsertGoal({
      ...(old || { log: [] }),
      id: id || undefined,
      name: $('goal-name').value.trim(),
      target: Number($('goal-target').value),
      deadline: $('goal-deadline').value || '',
    });
    toast('praise', 'GOAL', old ? `已更新目標：${$('goal-name').value.trim()}` : `新目標：${$('goal-name').value.trim()}`,
      old ? '' : '目標設好了。之後每筆超標消費，都會告訴你目標被延後幾天。', { ms: 5000 });
    resetGoalForm();
    changed();
  });
  $('goal-cancel').addEventListener('click', resetGoalForm);

  $('goal-list').addEventListener('submit', e => {
    e.preventDefault();
    const form = e.target.closest('.goal-add');
    const id = form.closest('.goal').dataset.id;
    const g = getData().goals.find(x => x.id === id);
    const amount = Number(form.querySelector('input').value);
    if (!g || !(amount > 0)) return;
    const dir = e.submitter?.value === 'out' ? -1 : 1;
    const before = goalInfo(g);
    if (dir < 0 && amount > before.saved) { toast('roast', 'GOAL', '取出的金額比已存的還多', '', { ms: 3500 }); return; }
    g.log = [...(g.log || []), { date: today(), amount: dir * amount }];
    const after = goalInfo(g);
    if (after.done && !g.doneAt) g.doneAt = new Date().toISOString();
    save();
    if (after.done) toast('praise', 'GOAL · 達成', `「${g.name}」達成了！`, `存滿 ${money(g.target)}，說到做到。`, { ms: 7000 });
    else if (dir > 0) toast('praise', 'GOAL', `「${g.name}」又近了一步`, `存入 ${money(amount)}，進度 ${Math.floor(after.pct * 100)}%。`, { ms: 4000 });
    else toast('roast', 'GOAL', `從「${g.name}」取出 ${money(amount)}`, `進度退回 ${Math.floor(after.pct * 100)}%。確定這筆錢比目標重要？`, { ms: 5000 });
    changed();
  });

  $('goal-list').addEventListener('click', e => {
    const btn = e.target.closest('[data-act]');
    if (!btn || btn.tagName === 'FORM') return;
    const id = btn.closest('.goal').dataset.id;
    const g = getData().goals.find(x => x.id === id);
    if (!g) return;
    if (btn.dataset.act === 'del') {
      if (!confirm(`刪除目標「${g.name}」？`)) return;
      deleteGoal(id); changed(); return;
    }
    if (btn.dataset.act === 'edit') {
      $('goal-id').value = g.id;
      $('goal-name').value = g.name;
      $('goal-target').value = g.target;
      $('goal-deadline').value = g.deadline || '';
      $('goal-submit').textContent = '儲存變更';
      $('goal-cancel').hidden = false;
      $('goal-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
}
