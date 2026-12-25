(() => {
  'use strict';

  const KEY = 'pocket_life';
  const DEFAULT = {
    version: 2,
    identity: 'private',
    identities: {
      private: { name: '私人小号', handle: '@private', bio: '私人日常' },
      fan: { name: '站姐大号', handle: '@fan', bio: '摄影记录 / 公开活动' }
    },
    monitor: {
      location: '未知',
      activity: '暂无可靠记录',
      mood: '未知',
      energy: '未知',
      pressure: '未知',
      phone: '未知',
      next: '暂无安排',
      confidence: '未知',
      updatedAt: null
    },
    events: [],
    memories: [],
    messages: [],
    apiProfiles: { chat: [], memory: [], image: [] }
  };

  const clone = value => JSON.parse(JSON.stringify(value));
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[c]);

  function context() {
    try { return window.SillyTavern?.getContext?.() || null; } catch (error) { console.warn('[Pocket Life] 无法获取 SillyTavern 上下文', error); return null; }
  }

  function state() {
    const ctx = context();
    if (!ctx?.chatMetadata) return null;
    if (!ctx.chatMetadata[KEY]) ctx.chatMetadata[KEY] = clone(DEFAULT);
    const s = ctx.chatMetadata[KEY];
    for (const [k,v] of Object.entries(DEFAULT)) {
      if (s[k] === undefined) s[k] = clone(v);
    }
    return s;
  }

  async function save() {
    const ctx = context();
    if (!ctx?.chatMetadata || !ctx?.saveMetadata) {
      window.toastr?.warning?.('当前酒馆上下文暂不可保存，请先打开一个聊天。');
      return false;
    }
    ctx.chatMetadata[KEY] = state();
    await ctx.saveMetadata();
    window.toastr?.success?.('Pocket Life 已保存到当前聊天');
    return true;
  }

  let root;
  let activeTab = 'home';

  function ensureRoot() {
    root = document.getElementById('pocket-life-root');
    // Use the browser top layer so custom themes and stacking contexts cannot cover the phone.
    if (root && root.tagName !== 'DIALOG') {
      root.remove();
      root = null;
    }
    if (!root) {
      root = document.createElement('dialog');
      root.id = 'pocket-life-root';
      root.setAttribute('aria-label', 'Pocket Life 手机窗口');
      document.body.append(root);
    }

    if (!root.querySelector('.pl-phone')) {
      const phone = document.createElement('section');
      phone.className = 'pl-phone';
      phone.setAttribute('aria-label', 'Pocket Life 手机');
      phone.hidden = true;
      phone.innerHTML = `
        <header class="pl-status"><span>◉ Pocket Life</span><span class="pl-clock"></span><button data-action="close" aria-label="关闭">×</button></header>
        <div class="pl-screen"></div>
        <nav class="pl-nav">
          <button data-tab="home">桌面</button><button data-tab="chat">消息</button>
          <button data-tab="monitor">状态</button><button data-tab="memory">记忆</button><button data-tab="settings">设置</button>
        </nav>`;
      root.append(phone);
    }

    if (root.dataset.plBound !== 'true') {
      root.addEventListener('click', onClick);
      root.addEventListener('submit', onSubmit);
      root.dataset.plBound = 'true';
    }

    updateClock();
    if (!root.dataset.plClockStarted) {
      window.setInterval(updateClock, 30000);
      root.dataset.plClockStarted = 'true';
    }
  }

  function openPhone() {
    try {
      // Reacquire/rebuild the UI in case the chat page replaced its DOM.
      if (!root || !root.isConnected || !root.querySelector('.pl-phone')) ensureRoot();
      const phone = root?.querySelector('.pl-phone');
      if (!phone) throw new Error('手机窗口节点没有创建成功');
      phone.hidden = false;
      phone.removeAttribute('hidden');
      phone.style.setProperty('display', 'flex', 'important');
      render();
      if (typeof root.showModal === 'function' && !root.open) root.showModal();
      else if (!root.open) root.setAttribute('open', '');
      console.info('[Pocket Life] 手机界面已打开');
    } catch (error) {
      console.error('[Pocket Life] 打开手机界面失败', error);
      window.toastr?.error?.('Pocket Life 打开失败：' + (error?.message || error));
    }
  }


  function updateClock() {
    const el = root?.querySelector('.pl-clock');
    if (el) el.textContent = new Date().toLocaleString([], {month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
  }

  function render() {
    const s = state();
    const screen = root.querySelector('.pl-screen');
    if (!s) {
      screen.innerHTML = '<div class="pl-empty">请先打开一个酒馆聊天，再使用 Pocket Life。</div>';
      return;
    }
    const identity = s.identities[s.identity] || s.identities.private;
    const tabs = {
      home: `<div class="pl-wallpaper"><div class="pl-greeting">Good day.</div><div class="pl-date">${esc(new Date().toLocaleDateString())}</div></div>
        <div class="pl-profile"><b>${esc(identity.name)}</b><span>${esc(identity.handle)} · ${esc(identity.bio)}</span>
        <button data-action="switch">切换身份</button></div>
        <div class="pl-app-grid">
          <button data-tab="chat">✉<small>消息</small></button><button data-tab="monitor">◉<small>状态监测</small></button>
          <button data-tab="memory">▤<small>记忆</small></button><button data-tab="settings">⚙<small>设置</small></button>
        </div><p class="pl-hint">当前数据绑定在这个酒馆聊天中。切换聊天会载入各自的数据。</p>`,
      chat: `<h2>消息记录</h2><p class="pl-muted">V0.3 基础版：可手动记录剧情消息；尚未自动同步真实聊天或自动代发消息。</p>
        <form data-form="message"><input name="text" maxlength="2000" placeholder="记录一条消息…" required><button>添加</button></form>
        <div class="pl-list">${(s.messages||[]).slice().reverse().map(m=>`<article><small>${esc(m.identity)} · ${esc(m.time)}</small><p>${esc(m.text)}</p></article>`).join('') || '<p class="pl-muted">暂无记录</p>'}</div>`,
      monitor: `<h2>周昭明 · 状态面板</h2><p class="pl-muted">剧情内记录，不是真实定位。没有依据的信息请保留为未知。</p>
        <form data-form="monitor" class="pl-form">
        ${field('location','当前地点',s.monitor.location)}${field('activity','正在做什么',s.monitor.activity)}
        ${field('mood','情绪',s.monitor.mood)}${field('energy','精力',s.monitor.energy)}
        ${field('pressure','压力',s.monitor.pressure)}${field('phone','手机状态',s.monitor.phone)}
        ${field('next','下一安排',s.monitor.next)}
        <label>信息可信度<select name="confidence">${['未知','已知','推测'].map(v=>`<option ${s.monitor.confidence===v?'selected':''}>${v}</option>`).join('')}</select></label>
        <button type="submit">保存状态</button></form>
        <p class="pl-muted">最后更新：${esc(s.monitor.updatedAt || '尚未更新')}</p>`,
      memory: `<h2>记忆仓库</h2><p class="pl-muted">这里只保存你确认的记录。当前版本不会自动读取或总结聊天。</p>
        <form data-form="memory"><textarea name="text" maxlength="3000" placeholder="添加一条重要记忆…" required></textarea><button>保存记忆</button></form>
        <div class="pl-list">${(s.memories||[]).slice().reverse().map((m,i)=>`<article><p>${esc(m.text)}</p><small>${esc(m.time)}</small><button data-action="delete-memory" data-index="${s.memories.length-1-i}">删除</button></article>`).join('') || '<p class="pl-muted">暂无记忆</p>'}</div>`,
      settings: `<h2>设置与备份</h2><p class="pl-muted">聊天 / 记忆 / 生图 API 独立配置界面将在后续版本接入。本版不保存 API 密钥。</p>
        <button data-action="export">导出当前聊天数据</button><label class="pl-file">导入 JSON 备份<input type="file" accept="application/json,.json" data-action="import"></label>
        <p class="pl-muted">版本 0.3.0 · 手机竖屏优先</p>`
    };
    screen.innerHTML = tabs[activeTab] || tabs.home;
    root.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab===activeTab));
  }

  function field(name,label,value) {
    return `<label>${label}<input name="${name}" value="${esc(value)}" maxlength="300"></label>`;
  }

  async function onClick(event) {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.tab) { activeTab = button.dataset.tab; render(); return; }
    const action = button.dataset.action;
    const s = state();
    if (action === 'open') { openPhone(); return; }
    if (action === 'close') {
      root.querySelector('.pl-phone').hidden = true;
      if (root.open && typeof root.close === 'function') root.close();
      else root.removeAttribute('open');
      return;
    }
    if (action === 'switch' && s) {
      s.identity = s.identity === 'private' ? 'fan' : 'private';
      await save(); render();
    }
    if (action === 'delete-memory' && s) {
      s.memories.splice(Number(button.dataset.index),1);
      await save(); render();
    }
    if (action === 'export' && s) {
      const blob = new Blob([JSON.stringify(s,null,2)],{type:'application/json'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href=url; a.download='pocket-life-backup.json'; a.click();
      URL.revokeObjectURL(url);
    }
  }

  async function onSubmit(event) {
    const form = event.target.closest('form[data-form]');
    if (!form) return;
    event.preventDefault();
    const s = state();
    if (!s) return;
    const data = new FormData(form);
    const time = new Date().toLocaleString();
    if (form.dataset.form === 'message') {
      s.messages.push({identity:s.identity==='fan'?'站姐大号':'私人小号',text:String(data.get('text')||''),time});
    } else if (form.dataset.form === 'memory') {
      s.memories.push({text:String(data.get('text')||''),time});
    } else if (form.dataset.form === 'monitor') {
      for (const key of ['location','activity','mood','energy','pressure','phone','next','confidence']) {
        s.monitor[key] = String(data.get(key) || '');
      }
      s.monitor.updatedAt = time;
      s.events.push({type:'状态更新',time,detail:s.monitor.activity});
    }
    await save();
    render();
  }

  function importBackup(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed !== 'object' || !parsed.identities || !parsed.monitor) throw new Error('格式不正确');
        const ctx = context();
        if (!ctx?.chatMetadata) throw new Error('请先打开聊天');
        ctx.chatMetadata[KEY] = {...clone(DEFAULT),...parsed};
        await ctx.saveMetadata();
        render();
        window.toastr?.success?.('备份已导入');
      } catch (e) { window.toastr?.error?.('导入失败：'+e.message); }
    };
    reader.readAsText(file);
  }

  function bindImport() {
    root.addEventListener('change', e => {
      if (e.target.matches('input[data-action="import"]') && e.target.files?.[0]) importBackup(e.target.files[0]);
    });
  }

  function mountInputButton() {
    const host = document.getElementById('leftSendForm');
    if (!host) return false;
    if (document.getElementById('pocket-life-input-button')) return true;

    const button = document.createElement('button');
    button.id = 'pocket-life-input-button';
    button.type = 'button';
    button.className = 'menu_button interactable pl-input-button';
    button.title = '打开 Pocket Life';
    button.setAttribute('aria-label', '打开 Pocket Life');
    button.innerHTML = '<i class="fa-solid fa-mobile-screen-button" aria-hidden="true"></i>';
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      window.toastr?.info?.('Pocket Life：点击事件已触发，正在打开手机界面。');
      console.info('[Pocket Life] 输入栏按钮点击事件已触发');
      openPhone();
    });
    host.append(button);
    return true;
  }

  function watchForInputBar() {
    if (mountInputButton()) return;
    const observer = new MutationObserver(() => {
      if (mountInputButton()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function init() {
    ensureRoot();
    bindImport();
    watchForInputBar();
    const ctx = context();
    if (ctx?.eventSource && ctx?.event_types?.CHAT_CHANGED) {
      ctx.eventSource.on(ctx.event_types.CHAT_CHANGED, () => {
        activeTab = 'home';
        root.querySelector('.pl-phone').hidden = true;
        if (root.open && typeof root.close === 'function') root.close();
        else root.removeAttribute('open');
        render();
      });
    }
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
})();
