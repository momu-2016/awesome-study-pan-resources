#!/usr/bin/env node
/**
 * Daily automated growth sync for `momu-2016/awesome-study-pan-resources`:
 * 1. Pulls `https://fanpanba.com/feed.xml` (top 12 verified study collections & hot searches)
 * 2. Updates `<!-- DAILY-FEED:START --> ... <!-- DAILY-FEED:END -->` inside `README.md`
 * 3. Pings Google WebSub Hub & IndexNow (`api.indexnow.org`) with core + latest URLs
 * 4. Optional Bluesky / Mastodon crosspost when respective official API secrets exist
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
  `${PUBLIC_ORIGIN}/en`,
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

async function pingIndexNow(urls) {
  const uniqueUrls = Array.from(new Set(urls)).slice(0, 100);
  if (uniqueUrls.length === 0) return;
  try {
    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: PUBLIC_HOST,
        key: INDEXNOW_KEY,
        keyLocation: `${PUBLIC_ORIGIN}/${INDEXNOW_KEY}.txt`,
        urlList: uniqueUrls,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    console.log(`[sync] IndexNow ping (${uniqueUrls.length} URLs): HTTP ${res.status}`);
  } catch (err) {
    console.warn(`[sync] IndexNow ping skipped: ${err.message}`);
  }
}

async function maybeCrosspost(items, today) {
  if (items.length === 0) return;
  const top = items[0];
  const postText = `今日学习资料索引更新（${today}）：「${top.title}」等 ${items.length} 条精选学习方向，支持多网盘聚合与单盘筛选 👉 ${top.link}`;

  const bskyHandle = (process.env.BLUESKY_HANDLE || '').trim();
  const bskyPass = (process.env.BLUESKY_APP_PASSWORD || '').trim();
  if (bskyHandle && bskyPass) {
    try {
      const authRes = await fetch('https://bsky.social/xrpc/com.atproto.server.createSession', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: bskyHandle, password: bskyPass }),
        signal: AbortSignal.timeout(10_000),
      });
      if (authRes.ok) {
        const session = await authRes.json();
        const postRes = await fetch('https://bsky.social/xrpc/com.atproto.repo.createRecord', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.accessJwt}`,
          },
          body: JSON.stringify({
            repo: session.did,
            collection: 'app.bsky.feed.post',
            record: {
              $type: 'app.bsky.feed.post',
              text: postText,
              createdAt: new Date().toISOString(),
            },
          }),
          signal: AbortSignal.timeout(10_000),
        });
        console.log(`[sync] Bluesky crosspost: HTTP ${postRes.status}`);
      }
    } catch (err) {
      console.warn(`[sync] Bluesky crosspost skipped: ${err.message}`);
    }
  }

  const mastoBase = (process.env.MASTODON_INSTANCE || '').trim().replace(/\/+$/, '');
  const mastoToken = (process.env.MASTODON_TOKEN || '').trim();
  if (mastoBase && mastoToken) {
    try {
      const mRes = await fetch(`${mastoBase}/api/v1/statuses`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mastoToken}`,
        },
        body: JSON.stringify({ status: postText, visibility: 'public' }),
        signal: AbortSignal.timeout(10_000),
      });
      console.log(`[sync] Mastodon crosspost: HTTP ${mRes.status}`);
    } catch (err) {
      console.warn(`[sync] Mastodon crosspost skipped: ${err.message}`);
    }
  }
}

async function main() {
  const feedRes = await fetch(FEED_URL, {
    headers: { 'User-Agent': 'FanPanBa-AwesomeSync/1.0 (+https://github.com/momu-2016/awesome-study-pan-resources)' },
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

  await Promise.all([
    pingWebSub(),
    pingIndexNow([...CORE_URLS, ...items.map((i) => i.link)]),
    maybeCrosspost(items, today),
  ]);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
