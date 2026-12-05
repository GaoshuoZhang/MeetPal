function dateIndex(d) {
  const label = String(d.date || '');
  const cn = label.match(/(\d+)月(\d+)日/);
  const iso = label.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!cn && !iso) return `<span class="date-index">${escape(label || '日期待确认')}</span>`;
  const month = Number(cn ? cn[1] : iso[2]);
  const day = Number(cn ? cn[2] : iso[3]);
  const week = label.match(/周[一二三四五六日天]/)?.[0] || (iso ? ['周日','周一','周二','周三','周四','周五','周六'][new Date(`${iso[0]}T12:00:00Z`).getUTCDay()] : '');
  const today = label.includes('今日') || (month === 12 && day === 5 && (!iso || iso[1] === '2026'));
  return `<span class="date-index"><span>${month}月</span><b class="date-number">${day}</b><span>${week}</span>${today ? '<span class="date-today">今天</span>' : ''}</span>`;
}

function indexedCard(d) {
  const team = d.type === 'team';
  const joined = store.identity === 'zhang' && store.members[d.id];
  const registered = store.identity === 'zhang' && store.registered[d.id];
  const count = d.n + (registered ? 1 : 0);
  const available = registered ? '已报名' : count >= d.capacity ? '名额已满' : `还可报名${d.capacity - count}人`;
  const type = team ? '小队 · 长期计划' : d.destination ? '单次活动 · 出游' : '单次活动';
  return `<button class="invitation date-invitation" data-action="open" data-id="${escape(d.id)}" aria-label="查看${escape(d.title)}">${dateIndex(d)}<div class="date-card-body"><div class="date-card-heading"><span class="date-kind">${type}${joined ? ' · 已加入' : ''}</span><img src="${ASSETS[d.art || d.id] || ASSETS.walk}" alt="活动示意"></div><h2 class="card-title">${escape(d.title)}</h2><p class="indexed-time">${escape(d.time)}${d.destination ? '<small>出发</small>' : ''}</p><p class="where">${escape(d.place)}</p>${d.destination ? `<p class="indexed-meta">或 ${escape(d.arrival)} 在${escape(d.destination)}会合</p>` : ''}<p class="indexed-meta">${team ? `${escape(d.period)}<br>按计划直接参加` : `${escape(d.host || '张阿姨')}发起 · ${available}`}</p><div class="card-foot">${store.location === 'normal' && d.distance ? `<span class="distance">距${d.destination ? '出发' : '集合'}点 ${escape(d.distance)}</span>` : ''}<span class="look">查看${team ? '计划' : '详情'} <span aria-hidden="true">›</span></span></div></div></button>`;
}
