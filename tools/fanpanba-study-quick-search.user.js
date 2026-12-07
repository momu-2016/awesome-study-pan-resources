// ==UserScript==
// @name         翻盘吧 · 公开学习资料划词快搜
// @name:en      FanPanBa - Study Resource Quick Search
// @namespace    https://fanpanba.com/
// @version      1.0.0
// @description  在任意网页划词后通过右键菜单或快捷键 Alt+Shift+F 快速前往翻盘吧检索公开考研、公考、编程、AI学习、电子书等学习资料；零追踪、零广告、不采集页面内容。
// @description:en Highlight any study keyword on any webpage and press Alt+Shift+F (or use the Tampermonkey menu) to search public study materials on fanpanba.com. Zero tracking.
// @author       FanPanBa
// @homepageURL  https://fanpanba.com/
// @supportURL   https://fanpanba.com/about
// @match        *://*/*
// @grant        GM_registerMenuCommand
// @grant        GM_openInTab
// @license      MIT
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  const SITE_ORIGIN = 'https://fanpanba.com';
  const MAX_QUERY_LENGTH = 80;

  function normalizeTerm(raw) {
    if (typeof raw !== 'string') return '';
    return raw.trim().replace(/\s+/g, ' ').slice(0, MAX_QUERY_LENGTH);
  }

  function buildSearchUrl(term) {
    const clean = normalizeTerm(term);
    if (!clean) {
      return `${SITE_ORIGIN}/topics`;
    }
    return `${SITE_ORIGIN}/s/${encodeURIComponent(clean)}`;
  }

  function openSearchForText(rawText) {
    const clean = normalizeTerm(rawText);
    const targetUrl = clean
      ? buildSearchUrl(clean)
      : (() => {
          const input = window.prompt('输入要检索的公开学习资料关键词（如：考研数学、Python、电子书）：', '');
          if (input === null) return '';
          const trimmed = normalizeTerm(input);
          return trimmed ? buildSearchUrl(trimmed) : `${SITE_ORIGIN}/`;
        })();

    if (!targetUrl) return;
    if (typeof GM_openInTab === 'function') {
      GM_openInTab(targetUrl, { active: true, insert: true });
    } else {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  }

  function getSelectedText() {
    const sel = window.getSelection ? window.getSelection() : null;
    return sel ? String(sel.toString() || '') : '';
  }

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('用翻盘吧检索选中学习资料', () => {
      openSearchForText(getSelectedText());
    });
    GM_registerMenuCommand('浏览翻盘吧常青学习专题', () => {
      const url = `${SITE_ORIGIN}/topics`;
      if (typeof GM_openInTab === 'function') {
        GM_openInTab(url, { active: true, insert: true });
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    });
  }

  window.addEventListener('keydown', (event) => {
    if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return;
    if (String(event.code || '').toUpperCase() !== 'KEYF') return;
    const tag = event.target && event.target.tagName ? event.target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (event.target && event.target.isContentEditable)) {
      return;
    }
    event.preventDefault();
    openSearchForText(getSelectedText());
  });
})();
