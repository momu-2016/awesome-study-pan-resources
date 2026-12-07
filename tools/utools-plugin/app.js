'use strict';

const SITE_ORIGIN = 'https://fanpanba.com';

const EVERGREEN_TOPICS = [
  { slug: 'kaoyan', name: '考研备考', desc: '英语/政治/数学/408真题' },
  { slug: 'gongkao', name: '公考编考', desc: '国考/省考/行测/申论' },
  { slug: 'certs', name: '职业考证', desc: '教资/法考/注会/软考/雅思' },
  { slug: 'k12', name: '中小学高考', desc: '电子课本/高考/中考真题' },
  { slug: 'programming', name: '编程开发', desc: 'Python/Java/前端/算法' },
  { slug: 'ai-learning', name: 'AI 与大模型', desc: '提示词/智能体/机器学习' },
  { slug: 'ebooks', name: '电子书单', desc: '社科/历史/经管/文学' },
  { slug: 'tools', name: '效率工具', desc: 'PPT/Excel/办公模板' },
];

let selectedPan = 'all';

function openPublicUrl(url) {
  if (window.fanpanbaBridge && typeof window.fanpanbaBridge.openExternal === 'function') {
    window.fanpanbaBridge.openExternal(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

function buildSearchUrl(rawTerm, pan) {
  const clean = String(rawTerm || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!clean) {
    return pan && pan !== 'all' ? `${SITE_ORIGIN}/?pan=${encodeURIComponent(pan)}` : `${SITE_ORIGIN}/`;
  }
  const baseUrl = `${SITE_ORIGIN}/s/${encodeURIComponent(clean)}`;
  if (pan && pan !== 'all') {
    return `${baseUrl}?pan=${encodeURIComponent(pan)}`;
  }
  return baseUrl;
}

function submitQuery(rawTerm) {
  const targetUrl = buildSearchUrl(rawTerm, selectedPan);
  openPublicUrl(targetUrl);
}

function renderTopics() {
  const grid = document.getElementById('topics-grid');
  if (!grid) return;
  grid.innerHTML = '';
  for (const topic of EVERGREEN_TOPICS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'topic-card';
    btn.addEventListener('click', () => {
      openPublicUrl(`${SITE_ORIGIN}/topic/${encodeURIComponent(topic.slug)}`);
    });

    const titleSpan = document.createElement('span');
    titleSpan.className = 'topic-name';
    titleSpan.textContent = topic.name;

    const descSpan = document.createElement('span');
    descSpan.className = 'topic-desc';
    descSpan.textContent = topic.desc;

    btn.appendChild(titleSpan);
    btn.appendChild(descSpan);
    grid.appendChild(btn);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  renderTopics();

  const input = document.getElementById('search-input');
  const form = document.getElementById('search-form');
  if (form && input) {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submitQuery(input.value);
    });
  }

  for (const chip of document.querySelectorAll('.pan-chip')) {
    chip.addEventListener('click', () => {
      for (const item of document.querySelectorAll('.pan-chip')) {
        item.classList.remove('is-active');
      }
      chip.classList.add('is-active');
      selectedPan = chip.getAttribute('data-pan') || 'all';
    });
  }

  document.getElementById('open-home-btn')?.addEventListener('click', () => openPublicUrl(`${SITE_ORIGIN}/`));
  document.getElementById('open-topics-btn')?.addEventListener('click', () => openPublicUrl(`${SITE_ORIGIN}/topics`));
  document.getElementById('open-about-btn')?.addEventListener('click', () => openPublicUrl(`${SITE_ORIGIN}/about`));
  document.getElementById('open-takedown-btn')?.addEventListener('click', () => openPublicUrl(`${SITE_ORIGIN}/takedown`));

  if (window.utools && typeof window.utools.onPluginEnter === 'function') {
    window.utools.onPluginEnter(({ code, type, payload }) => {
      if (code === 'fanpanba_quick_lookup' && type === 'over' && typeof payload === 'string' && payload.trim()) {
        submitQuery(payload);
        return;
      }
      if (typeof window.utools.setSubInput === 'function') {
        window.utools.setSubInput(
          ({ text }) => {
            if (input) input.value = text;
          },
          '输入学习关键词，按回车前往翻盘吧检索',
          true,
        );
      }
      if (input) input.focus();
    });

    window.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && document.activeElement !== input && input && input.value.trim()) {
        event.preventDefault();
        submitQuery(input.value);
      }
    });
  }
});
