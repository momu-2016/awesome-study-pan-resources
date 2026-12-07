#!/usr/bin/env node
/**
 * Daily automated domestic & Bing growth sync for `momu-2016/awesome-study-pan-resources`:
 * 1. Pulls `https://fanpanba.com/feed.xml` (top 12 verified study collections & hot searches)
 * 2. Updates `<!-- DAILY-FEED:START --> ... <!-- DAILY-FEED:END -->` inside `README.md`
 * 3. Pings IndexNow (`api.indexnow.org` & `www.bing.com/indexnow` for Bing CN) + WebSub
 * 4. Optional Baidu Push (`BAIDU_PUSH_URL` secret) when configured
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const README_PATH = resolve(REPO_ROOT, 'README.md');

const FEED_URL = 'https://fanpanba.com/feed.xml';
const PUBLIC_HOST = 'fanpanba.com';
const PUBLIC_ORIGIN = 'https://fanpanba.com';
const INDEXNOW_KEY = '45d3330ba95c7155818de3802710140e';
const START_MARKER = '<!-- DAILY-FEED:START -->';
const END_MARKER = '<!-- DAILY-FEED:END -->';

const CORE_URLS = [
  `${PUBLIC_ORIGIN}/`,
  `${PUBLIC_ORIGIN}/topics`,
  `${PUBLIC_ORIGIN}/about`,
  `${PUBLIC_ORIGIN}/topic/kaoyan`,
  `${PUBLIC_ORIGIN}/topic/gongkao`,
  `${PUBLIC_ORIGIN}/topic/certs`,
  `${PUBLIC_ORIGIN}/topic/k12`,
  `${PUBLIC_ORIGIN}/topic/programming`,
  `${PUBLIC_ORIGIN}/topic/ai-learning`,
  `${PUBLIC_ORIGIN}/topic/ebooks`,
  `${PUBLIC_ORIGIN}/topic/tools`,
];

function decodeXmlEntities(raw) {
  return String(raw || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function escapeMarkdownCell(raw) {
  return String(raw || '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
    .trim();
}

function parseRssItems(xml, limit = 12) {
  const items = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = itemRe.exec(xml)) !== null) {
    const block = m[1] || '';
    const title = decodeXmlEntities((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '');
    const link = decodeXmlEntities((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '');
    const pubDate = decodeXmlEntities((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || '');
    if (title && link && link.startsWith('https://')) {
      const d = new Date(Date.parse(pubDate) || Date.now());
      const cstDate = new Date(d.getTime() + 8 * 3600_000).toISOString().slice(0, 10);
      items.push({ title, link, date: cstDate });
      if (items.length >= limit) break;
    }
  }
  return items;
}

function getBeijingDateString() {
  return new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
}

async function pingWebSub() {
  try {
    const body = new URLSearchParams({
      'hub.mode': 'publish',
      'hub.url': FEED_URL,
    });
    const res = await fetch('https://pubsubhubbub.appspot.com/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    console.log(`[sync] WebSub ping: HTTP ${res.status}`);
  } catch (err) {
    console.warn(`[sync] WebSub ping skipped: ${err.message}`);
  }
}

async function pingIndexNowEndpoint(endpoint, label, urls) {
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: PUBLIC_HOST,
        key: INDEXNOW_KEY,
        keyLocation: `${PUBLIC_ORIGIN}/${INDEXNOW_KEY}.txt`,
        urlList: urls,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    console.log(`[sync] IndexNow ${label} (${urls.length} URLs): HTTP ${res.status}`);
  } catch (err) {
    console.warn(`[sync] IndexNow ${label} skipped: ${err.message}`);
  }
}

async function pingBaiduIfConfigured(urls) {
  const pushUrl = (process.env.BAIDU_PUSH_URL || '').trim();
  if (!pushUrl) return;
  const payload = Array.from(new Set(urls)).slice(0, 10).join('\n');
  if (!payload) return;
  try {
    const res = await fetch(pushUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: payload,
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text();
    console.log(`[sync] Baidu Push: HTTP ${res.status} ${text.slice(0, 160)}`);
  } catch (err) {
    console.warn(`[sync] Baidu Push skipped: ${err.message}`);
  }
}

async function main() {
  const feedRes = await fetch(FEED_URL, {
    headers: { 'User-Agent': 'FanPanBa-AwesomeSync/2.0 (+https://github.com/momu-2016/awesome-study-pan-resources)' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!feedRes.ok) {
    throw new Error(`Failed to fetch ${FEED_URL}: HTTP ${feedRes.status}`);
  }
  const xml = await feedRes.text();
  const items = parseRssItems(xml, 12);
  if (items.length === 0) {
    throw new Error('Parsed 0 RSS items from feed.xml');
  }

  const today = getBeijingDateString();
  const rows = items.map(
    (item) => `| ${item.date} | [${escapeMarkdownCell(item.title)}](${item.link}) |`,
  );
  const block = [
    START_MARKER,
    `> 最近自动同步日期：**${today}（UTC+8）** · 数据源：[\`fanpanba.com/feed.xml\`](${FEED_URL})`,
    '',
    '| 更新日期 | 近期验活合集与高频学习词入口 |',
    '| :--- | :--- |',
    ...rows,
    END_MARKER,
  ].join('\n');

  const currentReadme = readFileSync(README_PATH, 'utf8');
  const startIdx = currentReadme.indexOf(START_MARKER);
  const endIdx = currentReadme.indexOf(END_MARKER);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error('Missing DAILY-FEED markers in README.md');
  }
  const nextReadme =
    currentReadme.slice(0, startIdx) +
    block +
    currentReadme.slice(endIdx + END_MARKER.length);

  if (nextReadme !== currentReadme) {
    writeFileSync(README_PATH, nextReadme, 'utf8');
    console.log(`[sync] Updated README.md with ${items.length} feed items (${today}).`);
  } else {
    console.log('[sync] README.md already up to date.');
  }

  const uniqueUrls = Array.from(new Set([...CORE_URLS, ...items.map((i) => i.link)])).slice(0, 100);
  await Promise.all([
    pingWebSub(),
    pingIndexNowEndpoint('https://api.indexnow.org/indexnow', 'api.indexnow.org', uniqueUrls),
    pingIndexNowEndpoint('https://www.bing.com/indexnow', 'bing.com/indexnow', uniqueUrls),
    pingBaiduIfConfigured(items.map((i) => i.link)),
  ]);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
