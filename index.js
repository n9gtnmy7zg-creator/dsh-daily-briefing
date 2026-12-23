/**
 * Daily life: a small, zero-config daily briefing for DeepSeek Harness.
 *
 * The plugin gives the model a few focused tools (weather, RSS news, diary,
 * status) and, when the built-in schedule service is present, keeps one
 * daily or weekly "new session" task pointing at them. No API keys, no QQ
 * dependency, no hard-coded paths or people.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import z from '@deepseek-ai/schemastery';
import { defineTool } from '@deepseek-ai/dsh-tools';

export const name = 'daily-life';
export const inject = ['tools'];

const DEFAULT_FEEDS = [
  'https://36kr.com/feed',
  'https://sspai.com/feed',
  'https://www.zaobao.com.sg/rss/realtime/china',
  'https://feeds.bbci.co.uk/news/world/rss.xml',
];

const TASK_TITLE = '每日天气新闻日记';
const TASK_MARKER = '[每日天气新闻日记]';
const SETTINGS_PATH = '/dsh-daily-briefing/api';
const ALL_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];
const WEEKDAY_LABELS = { 1: '周一', 2: '周二', 3: '周三', 4: '周四', 5: '周五', 6: '周六', 7: '周日' };
const WEEKDAY_CHARS = { 1: '一', 2: '二', 3: '三', 4: '四', 5: '五', 6: '六', 7: '日' };

const DIARY_LENGTHS = {
  short: { label: '短（50–100 字）', words: '50–100 字' },
  medium: { label: '中（100–200 字）', words: '100–200 字' },
  long: { label: '长（200–400 字）', words: '200–400 字' },
};

const DIARY_STYLES = {
  gentle: { label: '温柔日常', hint: '温和、像日常随笔' },
  literary: { label: '文艺细腻', hint: '细腻、有一点画面感' },
  plain: { label: '朴素直白', hint: '简单记录，不修饰' },
  humorous: { label: '轻松幽默', hint: '带一点轻松的玩笑' },
};

export const Config = z.object({
  city: z.string().default('上海').description('天气查询的城市名，例如 上海、北京、Hangzhou'),
  time: z.string().default('07:30').description('执行时间，24 小时制 HH:mm，例如 07:30'),
  timezone: z.string().default('').description('IANA 时区（如 Asia/Shanghai）；留空则使用系统时区'),
  scheduleDays: z.array(z.number()).default(ALL_WEEKDAYS).description('每周哪几天执行（1=周一 … 7=周日）；七天全选就是每天'),
  weatherEnabled: z.boolean().default(true).description('每日简报是否包含天气'),
  weatherDays: z.number().step(1).min(1).max(7).default(3).description('天气预报查询天数（1–7，含今天）'),
  newsEnabled: z.boolean().default(true).description('每日简报是否包含新闻'),
  newsCount: z.number().step(1).min(1).max(12).default(5).description('每次简报挑选的新闻条数（1–12）'),
  newsTopic: z.string().default('').description('默认新闻话题/关键词；留空则不限话题'),
  feeds: z.array(z.string()).default(DEFAULT_FEEDS).description('RSS/Atom 新闻源地址列表，失败或不可用的源会被跳过'),
  writeDiary: z.boolean().default(true).description('是否在每日简报里写一篇当天日记'),
  diaryLength: z.string().default('medium').description('日记长度：short / medium / long'),
  diaryStyle: z.string().default('gentle').description('日记风格：gentle / literary / plain / humorous'),
  diaryDir: z.string().default('').description('日记保存目录；留空使用 DSH 数据目录下的 daily-life/diary'),
  workspaceDir: z.string().default('').description('每日新会话所在的工作区目录；留空优先使用 DSH 已注册的第一个工作区'),
  autoSchedule: z.boolean().default(true).description('自动创建并维护定时任务（需要 DSH 的 schedule 服务）'),
});

const WMO_CODES = {
  0: '晴', 1: '大致晴朗', 2: '局部多云', 3: '阴',
  45: '雾', 48: '雾凇',
  51: '小毛毛雨', 53: '毛毛雨', 55: '强毛毛雨', 56: '冻毛毛雨', 57: '强冻毛毛雨',
  61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '强冻雨',
  71: '小雪', 73: '中雪', 75: '大雪', 77: '雪粒',
  80: '小阵雨', 81: '阵雨', 82: '强阵雨', 85: '小阵雪', 86: '强阵雪',
  95: '雷阵雨', 96: '雷阵雨伴冰雹', 99: '强雷阵雨伴冰雹',
};

function weatherName(code) {
  const n = Number(code);
  return WMO_CODES[n] ?? `天气代码 ${code ?? '未知'}`;
}

function clampInt(value, min, max, fallback) {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function isValidTimeZone(value) {
  if (!value) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function resolveTimeZone(value) {
  const wanted = String(value ?? '').trim();
  if (isValidTimeZone(wanted)) return wanted;
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return isValidTimeZone(local) ? local : 'UTC';
}

function normalizeTime(value) {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(value ?? '').trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function normalizeWeekdays(value) {
  const list = Array.isArray(value) ? value : String(value ?? '').split(/[,，\s]+/);
  const days = [...new Set(list.map((item) => Math.trunc(Number(item))).filter((day) => day >= 1 && day <= 7))]
    .sort((a, b) => a - b);
  return days.length ? days : ALL_WEEKDAYS.slice();
}

function defaultDiaryDir() {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh');
  return join(home, 'daily-life', 'diary');
}

function normalizeConfig(config) {
  const raw = config ?? {};
  const feeds = Array.isArray(raw.feeds)
    ? raw.feeds.map((item) => String(item).trim()).filter(Boolean)
    : [];
  const diaryLength = Object.prototype.hasOwnProperty.call(DIARY_LENGTHS, raw.diaryLength) ? raw.diaryLength : 'medium';
  const diaryStyle = Object.prototype.hasOwnProperty.call(DIARY_STYLES, raw.diaryStyle) ? raw.diaryStyle : 'gentle';
  return {
    city: String(raw.city ?? '').trim() || '上海',
    time: normalizeTime(raw.time) || '07:30',
    timezone: resolveTimeZone(raw.timezone),
    scheduleDays: normalizeWeekdays(raw.scheduleDays),
    weatherEnabled: raw.weatherEnabled !== false,
    weatherDays: clampInt(raw.weatherDays, 1, 7, 3),
    newsEnabled: raw.newsEnabled !== false,
    newsCount: clampInt(raw.newsCount, 1, 12, 5),
    newsTopic: String(raw.newsTopic ?? '').trim().slice(0, 60),
    feeds: feeds.length ? feeds : DEFAULT_FEEDS.slice(),
    writeDiary: raw.writeDiary !== false,
    diaryLength,
    diaryStyle,
    diaryDir: String(raw.diaryDir ?? '').trim() || defaultDiaryDir(),
    workspaceDir: String(raw.workspaceDir ?? '').trim(),
    autoSchedule: raw.autoSchedule !== false,
  };
}

function scheduleLabel(config) {
  const days = config.scheduleDays.length === 7 || config.scheduleDays.length === 0
    ? '每天'
    : `每周${config.scheduleDays.map((day) => WEEKDAY_CHARS[day] ?? day).join('、')}`;
  return `${days} ${config.time}`;
}

function timingFor(config) {
  const time = `${config.time}:00`;
  if (config.scheduleDays.length === 7) {
    return { kind: 'daily', daily: { time, time_zone: config.timezone } };
  }
  return { kind: 'weekly', weekly: { time, time_zone: config.timezone, weekdays: config.scheduleDays } };
}

function todayInZone(timeZone) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function shortDate(ms, timeZone) {
  if (!ms) return '';
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone,
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(5, 16).replace('T', ' ');
  }
}

function textOutput(_args, value) {
  return [{ type: 'text', text: String(value) }];
}

function toolTimeout(signal, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('请求超时')), ms);
  const signals = [controller.signal];
  if (signal && typeof signal.addEventListener === 'function') signals.push(signal);
  const combined = typeof AbortSignal.any === 'function'
    ? AbortSignal.any(signals)
    : controller.signal;
  return {
    signal: combined,
    done() {
      clearTimeout(timer);
      controller.abort();
    },
  };
}

async function fetchResponse(url, signal) {
  const response = await fetch(url, {
    signal,
    headers: {
      'user-agent': 'dsh-daily-briefing/0.2',
      accept: '*/*',
    },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

async function fetchJson(url, signal) {
  const response = await fetchResponse(url, signal);
  return response.json();
}

async function fetchText(url, signal) {
  const response = await fetchResponse(url, signal);
  return response.text();
}

function errorText(error) {
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError') return '请求超时';
  const message = error?.message ?? error;
  const cause = error?.cause?.message ? `（${error.cause.message}）` : '';
  return `${message}${cause}`;
}

function decodeEntities(input) {
  return String(input ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)); } catch { return ''; }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try { return String.fromCodePoint(Number(dec)); } catch { return ''; }
    })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function plainText(input) {
  const decoded = decodeEntities(input);
  return decodeEntities(decoded.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function truncate(input, max) {
  const text = String(input ?? '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function tagText(block, names) {
  for (const tag of names) {
    const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'));
    if (match) return match[1];
  }
  return '';
}

function feedTitle(xml, feedUrl) {
  const head = xml.split(/<(?:item|entry)[\s>]/i)[0];
  const title = plainText(tagText(head, ['title']));
  if (title) return truncate(title, 40);
  try {
    return new URL(feedUrl).hostname.replace(/^www\./, '');
  } catch {
    return feedUrl;
  }
}

function parseFeed(xml, feedUrl) {
  const source = feedTitle(xml, feedUrl);
  const items = [];
  const itemPattern = /<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
  let match;
  while ((match = itemPattern.exec(xml)) !== null) {
    const block = match[2];
    const title = plainText(tagText(block, ['title']));
    if (!title) continue;
    let link = plainText(tagText(block, ['link']));
    if (!/^https?:\/\//i.test(link)) {
      const attr = block.match(/<link[^>]*\bhref=["']([^"']+)["']/i);
      if (attr) link = decodeEntities(attr[1]).trim();
    }
    const rawSummary = tagText(block, ['description', 'summary', 'content', 'content:encoded']);
    const summary = truncate(plainText(rawSummary), 220);
    const rawDate = plainText(tagText(block, ['pubDate', 'published', 'updated', 'dc:date']));
    const parsed = Date.parse(rawDate);
    items.push({
      title,
      link,
      summary,
      publishedAt: Number.isFinite(parsed) ? parsed : 0,
      rawDate,
      source,
    });
  }
  return items;
}

async function queryWeather(city, timeZone, days, signal) {
  const forecastDays = clampInt(days, 1, 7, 3);
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=zh&format=json`;
  const geo = await fetchJson(geoUrl, signal);
  const place = Array.isArray(geo?.results) ? geo.results[0] : null;
  if (!place) {
    return `没有找到城市「${city}」。可以换一个更大的城市名（例如 上海、北京、Tokyo）再试，或修改插件配置里的 city。`;
  }
  const forecastUrl = 'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${encodeURIComponent(place.latitude)}`
    + `&longitude=${encodeURIComponent(place.longitude)}`
    + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
    + `&timezone=auto&forecast_days=${forecastDays}`;
  const forecast = await fetchJson(forecastUrl, signal);
  const current = forecast?.current ?? {};
  const daily = forecast?.daily ?? {};
  const placeName = [place.name, place.admin1, place.country].filter(Boolean).join('，');
  const lines = [`天气 · ${placeName}（查询城市：${city}）`];
  if (current.temperature_2m !== undefined) {
    const parts = [
      weatherName(current.weather_code),
      `${current.temperature_2m}°C`,
      current.apparent_temperature !== undefined ? `体感 ${current.apparent_temperature}°C` : '',
      current.relative_humidity_2m !== undefined ? `湿度 ${current.relative_humidity_2m}%` : '',
      current.wind_speed_10m !== undefined ? `风速 ${current.wind_speed_10m} km/h` : '',
    ].filter(Boolean);
    lines.push(`现在：${parts.join('，')}`);
  }
  const dates = Array.isArray(daily.time) ? daily.time : [];
  for (let i = 0; i < Math.min(forecastDays, dates.length); i += 1) {
    const label = i === 0 ? '今天' : i === 1 ? '明天' : i === 2 ? '后天' : `第 ${i + 1} 天`;
    const parts = [
      weatherName(daily.weather_code?.[i]),
      `${daily.temperature_2m_min?.[i]}~${daily.temperature_2m_max?.[i]}°C`,
      daily.precipitation_probability_max?.[i] !== undefined
        ? `降水概率 ${daily.precipitation_probability_max[i]}%`
        : '',
    ].filter(Boolean);
    lines.push(`${label}（${dates[i]}）：${parts.join('，')}`);
  }
  lines.push(`时区：${forecast?.timezone ?? timeZone}`);
  lines.push('数据来源：Open-Meteo（免密钥）');
  return lines.join('\n');
}

async function queryNews(config, count, keyword, signal) {
  const settled = await Promise.allSettled(config.feeds.map(async (feedUrl) => {
    const xml = await fetchText(feedUrl, signal);
    return parseFeed(xml, feedUrl);
  }));
  const feedErrors = [];
  const all = [];
  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      all.push(...result.value);
    } else {
      feedErrors.push(`${config.feeds[index]}：${errorText(result.reason)}`);
    }
  });
  if (all.length === 0) {
    return `暂时没能获取新闻。${feedErrors.length ? `\n源错误：\n- ${feedErrors.join('\n- ')}` : ''}`;
  }
  const seen = new Set();
  const unique = [];
  for (const item of all) {
    const key = item.title.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  const query = String(keyword ?? '').trim().toLowerCase();
  const filtered = query
    ? unique.filter((item) => `${item.title} ${item.summary}`.toLowerCase().includes(query))
    : unique;
  if (filtered.length === 0) {
    return `没有找到和「${keyword}」相关的新闻，可以换个关键词，或调用时不带关键词看看今天有什么。`;
  }
  filtered.sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0));
  const chosen = filtered.slice(0, count);
  const lines = [`今日新闻 ${chosen.length} 条（来自 RSS/Atom，按发布时间排序）`];
  chosen.forEach((item, index) => {
    lines.push(`${index + 1}. ${item.title} — ${item.source}${item.publishedAt ? ` · ${shortDate(item.publishedAt, config.timezone)}` : ''}`);
    if (item.summary) lines.push(`   ${item.summary}`);
    if (item.link) lines.push(`   ${item.link}`);
  });
  if (feedErrors.length) lines.push(`（有 ${feedErrors.length} 个新闻源这次没取到，已跳过）`);
  return lines.join('\n');
}

function buildTaskPrompt(config) {
  const lines = [
    `${TASK_MARKER} ${scheduleLabel(config)} 的生活简报时间到了。请完成下面这些事，最后用自然、简短的话汇报给用户，不要提到工具名或配置项：`,
  ];
  let step = 1;
  if (config.weatherEnabled) {
    lines.push(`${step}. 查看天气：调用 daily_life_weather（默认城市是 ${config.city}，返回未来 ${config.weatherDays} 天（含今天）的预报）。`);
    step += 1;
  }
  if (config.newsEnabled) {
    const topic = config.newsTopic ? `；优先看看和「${config.newsTopic}」相关的新闻` : '';
    lines.push(`${step}. 挑几条新闻：调用 daily_life_news，返回 ${config.newsCount} 条左右${topic}。`);
    step += 1;
  }
  if (config.writeDiary) {
    const length = DIARY_LENGTHS[config.diaryLength];
    const style = DIARY_STYLES[config.diaryStyle];
    lines.push(`${step}. 写一篇当天日记：调用 daily_life_write_diary，用第一人称写 ${length.words}，风格${style.label}（${style.hint}），写天气、读到的新闻带来的想法和给今天的小提醒，不要编造没有发生过的经历。`);
    step += 1;
  } else {
    lines.push(`${step}. 这次不写日记，跳过写日记。`);
    step += 1;
  }
  const parts = [];
  if (config.weatherEnabled) parts.push('天气');
  if (config.newsEnabled) parts.push('新闻');
  lines.push(`${step}. 汇报时说出日期${parts.length ? `、${parts.join('、')}` : ''}；天气说 1–2 句，新闻挑 2–3 条值得看的；如果某项失败，如实说明并继续其他项。`);
  if (!config.weatherEnabled && !config.newsEnabled && !config.writeDiary) {
    lines.push('这次没有开启任何简报内容，只简单和用户打个招呼即可。');
  }
  return lines.join('\n');
}

function createTools(ctx, config) {
  const state = { scheduleStatus: '正在检查定时任务…', scheduleError: '' };

  const register = (definition) => {
    ctx.tools.register(defineTool(definition));
  };

  register({
    name: 'daily_life_weather',
    description: `查看每天的天气：实况、体感温度、湿度、风速，以及未来 ${config.weatherDays} 天（含今天）的天气预报。使用插件配置的城市，也可以临时指定城市。数据来自 Open-Meteo，不需要 API Key。`,
    parameters: {
      city: { type: 'string', description: '可选：临时查询另一个城市；不传则使用插件配置的城市' },
    },
    output: { schema: { type: 'string' }, render: textOutput },
    timeoutMs: 30000,
    async execute(args, exec) {
      const city = String(args.city ?? '').trim() || config.city;
      if (!city) return '没有配置城市。请让用户在插件配置里填写 city。';
      const timeout = toolTimeout(exec?.signal, 25000);
      try {
        return await queryWeather(city, config.timezone, config.weatherDays, timeout.signal);
      } catch (error) {
        return `查询天气失败：${errorText(error)}。可以稍后再试，或检查网络和城市名。`;
      } finally {
        timeout.done();
      }
    },
  });

  register({
    name: 'daily_life_news',
    description: `从插件配置的公开 RSS/Atom 源挑选今天的新闻，返回标题、来源、时间、摘要和链接。可以指定条数，也可以按关键词筛选；不传关键词时${config.newsTopic ? `优先使用配置的话题「${config.newsTopic}」` : '不限定话题'}。单个新闻源失败会被跳过，不会影响其他源。`,
    parameters: {
      count: { type: 'integer', description: '可选：返回几条，默认使用插件配置的新闻条数' },
      keyword: { type: 'string', description: '可选：只保留标题或摘要包含该关键词的新闻' },
    },
    output: { schema: { type: 'string' }, render: textOutput },
    timeoutMs: 40000,
    async execute(args, exec) {
      const requested = Number.isFinite(Number(args.count))
        ? Math.min(15, Math.max(1, Math.trunc(Number(args.count))))
        : config.newsCount;
      const keyword = args.keyword ?? config.newsTopic;
      const timeout = toolTimeout(exec?.signal, 35000);
      try {
        return await queryNews(config, requested, keyword, timeout.signal);
      } catch (error) {
        return `获取新闻失败：${errorText(error)}。可以稍后再试。`;
      } finally {
        timeout.done();
      }
    },
  });

  register({
    name: 'daily_life_write_diary',
    description: `把当天的一小段日记写入插件日记目录，文件名是当天日期（YYYY-MM-DD.md）；同一天再次调用会覆盖当天文件。建议写 ${DIARY_LENGTHS[config.diaryLength].words}，风格：${DIARY_STYLES[config.diaryStyle].label}。写日记前先用天气和新闻工具积累素材，内容要真实、不要编造具体经历。`,
    parameters: {
      text: { type: 'string', required: true, description: `日记正文，建议 ${DIARY_LENGTHS[config.diaryLength].words}；同一天再次调用会覆盖原内容` },
      date: { type: 'string', description: '可选：YYYY-MM-DD，默认使用配置时区的今天' },
    },
    output: { schema: { type: 'string' }, render: textOutput },
    timeoutMs: 15000,
    async execute(args, exec) {
      if (!config.writeDiary) {
        return '写日记功能在插件配置里关闭了（writeDiary=false），这次不写。';
      }
      const text = String(args.text ?? '').trim();
      if (!text) return '日记正文不能为空。';
      if (text.length > 8000) return '日记太长了（上限 8000 字），请精简到 100–200 字左右。';
      const date = String(args.date ?? '').trim() || todayInZone(config.timezone);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return '日期格式不对，需要 YYYY-MM-DD，例如 2026-12-20。';
      }
      const parsedDate = new Date(`${date}T00:00:00Z`);
      if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
        return '日期不存在，请使用 YYYY-MM-DD 格式的真实日期，例如 2026-12-20。';
      }
      try {
        await mkdir(config.diaryDir, { recursive: true });
        const file = join(config.diaryDir, `${date}.md`);
        await writeFile(file, `${text}\n`, 'utf8');
        return `日记已写入：${file}\n日期：${date}（约 ${text.length} 字）`;
      } catch (error) {
        return `写日记失败：${errorText(error)}`;
      }
    },
  });

  register({
    name: 'daily_life_status',
    description: '查看每日天气新闻日记插件的当前设置、日记保存位置，以及定时任务是否已经创建或更新。用户问「设置好了吗」「定时任务有没有」时使用。',
    parameters: {},
    output: { schema: { type: 'string' }, render: textOutput },
    timeoutMs: 10000,
    async execute() {
      const lines = [
        '每日天气新闻日记 · 当前设置',
        `城市：${config.city}`,
        `执行时间：${scheduleLabel(config)}（${config.timezone}）`,
        `天气：${config.weatherEnabled ? `开启，未来 ${config.weatherDays} 天` : '关闭'}`,
        `新闻：${config.newsEnabled ? `开启，${config.newsCount} 条${config.newsTopic ? `，话题「${config.newsTopic}」` : ''}` : '关闭'}`,
        `新闻源：${config.feeds.length} 个`,
        `写日记：${config.writeDiary ? `开启，${DIARY_LENGTHS[config.diaryLength].label}，${DIARY_STYLES[config.diaryStyle].label}` : '关闭'}`,
        `日记目录：${config.diaryDir}`,
        `今天日期：${todayInZone(config.timezone)}`,
        `定时任务：${state.scheduleStatus}`,
      ];
      if (state.scheduleError) lines.push(`定时任务提示：${state.scheduleError}`);
      if (config.autoSchedule) {
        lines.push('提示：如需停止自动任务，可以在插件配置把 autoSchedule 设为 false；手动删除后重启插件会重新创建。');
      }
      return lines.join('\n');
    },
  });

  return state;
}

function formatScheduleError(error) {
  const message = String(error?.message ?? error);
  if (/sessionController|new session|not available/i.test(message)) {
    return `当前 DSH 环境没有可用的会话创建服务，无法自动创建定时任务（工具仍可手动使用）：${message}`;
  }
  return message;
}

async function syncSchedule(schedule, config, state, logger, targetCreate) {
  try {
    if (!config.autoSchedule) {
      const list = await schedule.list({ limit: 200 });
      const mine = (list.items ?? []).filter((task) => typeof task.prompt === 'string' && task.prompt.includes(TASK_MARKER));
      for (const task of mine) await schedule.edit({ id: task.id, action: 'delete' });
      state.scheduleStatus = '已关闭自动创建（autoSchedule=false）';
      state.scheduleError = '';
      return;
    }
    const list = await schedule.list({ limit: 200 });
    const mine = (list.items ?? []).filter((task) => typeof task.prompt === 'string' && task.prompt.includes(TASK_MARKER));
    const prompt = buildTaskPrompt(config);
    const timing = timingFor(config);
    const create = {};
    if (typeof targetCreate?.cwd === 'string' && targetCreate.cwd) create.cwd = targetCreate.cwd;
    if (typeof targetCreate?.agentPreset === 'string' && targetCreate.agentPreset) create.agentPreset = targetCreate.agentPreset;
    const target = { kind: 'new', create };
    if (mine.length > 0) {
      const keep = mine.find((task) => task.status === 'active') ?? mine[0];
      for (const extra of mine) {
        if (extra.id !== keep.id) await schedule.edit({ id: extra.id, action: 'delete' });
      }
      const request = {
        id: keep.id,
        action: 'update',
        patch: { title: TASK_TITLE, prompt, timing, target },
      };
      if (typeof keep.updatedAt === 'string' || keep.updatedAt === null) {
        request.expectedUpdatedAt = keep.updatedAt;
      }
      const result = await schedule.edit(request);
      if (result?.code === 'schedule_conflict') {
        const retry = await schedule.edit({ id: keep.id, action: 'update', patch: { title: TASK_TITLE, prompt, timing, target } });
        if (retry?.code) throw new Error(`更新定时任务失败：${retry.code}`);
      } else if (result?.code) {
        throw new Error(`更新定时任务失败：${result.code}`);
      }
      state.scheduleStatus = `已更新（${keep.id}，${scheduleLabel(config)}）`;
    } else {
      const result = await schedule.create({
        title: TASK_TITLE,
        prompt,
        timing,
        target,
      });
      state.scheduleStatus = `已创建（${result.id}，${scheduleLabel(config)}）`;
    }
    state.scheduleError = '';
  } catch (error) {
    state.scheduleStatus = '未能自动创建/更新定时任务';
    state.scheduleError = formatScheduleError(error);
    logger?.warn?.(`[daily-life] ${state.scheduleError}`);
  }
}

function resolveTargetCreate(sctx, config) {
  const targetCreate = {};
  if (config.workspaceDir) {
    targetCreate.cwd = config.workspaceDir;
    return targetCreate;
  }
  try {
    const workspaces = sctx.get?.('workspaceRegistry')?.list?.() ?? [];
    const workspace = workspaces.find((item) => typeof item?.path === 'string' && item.path);
    if (workspace) {
      targetCreate.cwd = workspace.path;
      return targetCreate;
    }
  } catch {
    // workspaceRegistry is optional; fall through to the host default.
  }
  const defaultCwd = sctx.get?.('workingDirectory')?.defaultDirectory;
  if (typeof defaultCwd === 'string' && defaultCwd) targetCreate.cwd = defaultCwd;
  return targetCreate;
}

function editableConfig(config, raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    city: config.city,
    time: config.time,
    timezone: typeof source.timezone === 'string' ? source.timezone.trim() : '',
    scheduleDays: config.scheduleDays.slice(),
    weatherEnabled: config.weatherEnabled,
    weatherDays: config.weatherDays,
    newsEnabled: config.newsEnabled,
    newsCount: config.newsCount,
    newsTopic: config.newsTopic,
    feeds: Array.isArray(source.feeds)
      ? source.feeds.map((item) => String(item).trim()).filter(Boolean)
      : config.feeds.slice(),
    writeDiary: config.writeDiary,
    diaryLength: config.diaryLength,
    diaryStyle: config.diaryStyle,
    diaryDir: typeof source.diaryDir === 'string' ? source.diaryDir.trim() : '',
    workspaceDir: typeof source.workspaceDir === 'string' ? source.workspaceDir.trim() : '',
    autoSchedule: config.autoSchedule,
  };
}

function validateConfigInput(input, baseConfig) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: '请求内容必须是配置对象' };
  }
  const out = {};
  const has = (key) => Object.prototype.hasOwnProperty.call(input, key);

  if (has('time')) {
    const time = normalizeTime(input.time);
    if (!time) return { error: '执行时间格式应为 HH:mm，例如 07:30' };
    out.time = time;
  }
  if (has('timezone')) {
    const timezone = String(input.timezone ?? '').trim();
    if (timezone && !isValidTimeZone(timezone)) {
      return { error: `时区无效：${timezone}。请填写 IANA 时区（如 Asia/Shanghai），或留空跟随系统。` };
    }
    out.timezone = timezone;
  }
  if (has('scheduleDays')) {
    if (!Array.isArray(input.scheduleDays) || input.scheduleDays.length === 0) {
      return { error: '至少选择一个执行日' };
    }
    const days = input.scheduleDays.map((item) => Math.trunc(Number(item)));
    if (days.some((day) => !(day >= 1 && day <= 7))) {
      return { error: '执行日只能是 1–7（1=周一 … 7=周日）' };
    }
    out.scheduleDays = [...new Set(days)].sort((a, b) => a - b);
  }
  for (const key of ['weatherEnabled', 'newsEnabled', 'writeDiary', 'autoSchedule']) {
    if (has(key)) {
      if (typeof input[key] !== 'boolean') return { error: `${key} 必须是 true 或 false` };
      out[key] = input[key];
    }
  }
  if (has('weatherDays')) {
    const n = Number(input.weatherDays);
    if (!Number.isInteger(n) || n < 1 || n > 7) return { error: '天气预报天数必须是 1–7 的整数' };
    out.weatherDays = n;
  }
  if (has('newsCount')) {
    const n = Number(input.newsCount);
    if (!Number.isInteger(n) || n < 1 || n > 12) return { error: '新闻条数必须是 1–12 的整数' };
    out.newsCount = n;
  }
  if (has('city')) {
    const city = String(input.city ?? '').trim();
    const weatherOn = has('weatherEnabled') ? input.weatherEnabled : baseConfig.weatherEnabled;
    if (!city && weatherOn) return { error: '开启天气时城市不能为空' };
    out.city = city;
  }
  if (has('newsTopic')) {
    const topic = String(input.newsTopic ?? '').trim();
    if (topic.length > 60) return { error: '默认话题最多 60 个字符' };
    out.newsTopic = topic;
  }
  if (has('diaryLength')) {
    if (!Object.prototype.hasOwnProperty.call(DIARY_LENGTHS, input.diaryLength)) {
      return { error: '日记长度无效' };
    }
    out.diaryLength = input.diaryLength;
  }
  if (has('diaryStyle')) {
    if (!Object.prototype.hasOwnProperty.call(DIARY_STYLES, input.diaryStyle)) {
      return { error: '日记风格无效' };
    }
    out.diaryStyle = input.diaryStyle;
  }
  if (has('diaryDir')) {
    const dir = String(input.diaryDir ?? '').trim();
    if (dir.length > 1000) return { error: '日记目录过长' };
    out.diaryDir = dir;
  }
  if (has('workspaceDir')) {
    const dir = String(input.workspaceDir ?? '').trim();
    if (dir.length > 1000) return { error: '工作区目录过长' };
    out.workspaceDir = dir;
  }
  if (has('feeds')) {
    if (!Array.isArray(input.feeds)) return { error: '新闻源必须是地址列表' };
    const feeds = input.feeds.map((item) => String(item ?? '').trim()).filter(Boolean);
    for (const feed of feeds) {
      let url;
      try {
        url = new URL(feed);
      } catch {
        return { error: `新闻源地址无效：${feed}` };
      }
      if (!/^https?:$/.test(url.protocol)) return { error: `新闻源只支持 http/https：${feed}` };
    }
    out.feeds = feeds;
  }
  return { value: out };
}

function writeJsonResponse(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function requestIsTrusted(req) {
  const origin = req.headers?.origin;
  if (!origin) return true;
  const host = req.headers?.host;
  try {
    const url = new URL(String(origin));
    return Boolean(host) && url.host === String(host);
  } catch {
    return false;
  }
}

async function readJsonBody(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 64 * 1024) throw new Error('请求内容过大');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  return text ? JSON.parse(text) : {};
}

function registerSettingsRoutes(ctx, config, state, rawConfig) {
  if (typeof ctx.inject !== 'function') return;
  // Use the composition's DSH connection admission (Host/Origin fence plus
  // browser/API credential) before any settings read or write.
  ctx.inject(['webServer', 'connection'], (sctx) => {
    sctx.effect(() => {
      const webServer = sctx.webServer ?? sctx.get?.('webServer');
      const connection = sctx.connection ?? sctx.get?.('connection');
      if (!webServer || typeof webServer.register !== 'function' || typeof connection?.requestRejection !== 'function') return undefined;
      const disposers = [];
      const register = (path, handler) => {
        const dispose = webServer.register({
          kind: 'exact',
          path,
          handler: async (req, res) => {
            try {
              const rejection = connection.requestRejection(req);
              if (rejection !== undefined) {
                res.statusCode = rejection;
                res.setHeader('content-type', 'text/plain; charset=utf-8');
                res.end(rejection === 401 ? 'unauthorized' : 'forbidden');
                return;
              }
              await handler(req, res);
            } catch (error) {
              try { writeJsonResponse(res, 500, { ok: false, error: String(error?.message ?? error) }); } catch { /* response already sent */ }
            }
          },
        });
        if (typeof dispose === 'function') disposers.push(dispose);
      };

      register(`${SETTINGS_PATH}/state`, async (req, res) => {
        if (req.method !== 'GET') return writeJsonResponse(res, 405, { ok: false, error: 'method_not_allowed' });
        if (!requestIsTrusted(req)) return writeJsonResponse(res, 403, { ok: false, error: '不受信任的访问来源' });
        writeJsonResponse(res, 200, {
          ok: true,
          config: editableConfig(config, rawConfig),
          effective: {
            timezone: config.timezone,
            diaryDir: config.diaryDir,
            workspaceDir: config.workspaceDir,
          },
          schedule: { status: state.scheduleStatus, error: state.scheduleError },
          today: todayInZone(config.timezone),
          timingLabel: scheduleLabel(config),
          options: {
            weekdays: ALL_WEEKDAYS.map((value) => ({ value, label: WEEKDAY_LABELS[value] })),
            diaryLengths: Object.entries(DIARY_LENGTHS).map(([value, item]) => ({ value, label: item.label })),
            diaryStyles: Object.entries(DIARY_STYLES).map(([value, item]) => ({ value, label: item.label, hint: item.hint })),
          },
        });
      });

      register(`${SETTINGS_PATH}/config`, async (req, res) => {
        if (req.method !== 'POST') return writeJsonResponse(res, 405, { ok: false, error: 'method_not_allowed' });
        if (!requestIsTrusted(req)) return writeJsonResponse(res, 403, { ok: false, error: '不受信任的访问来源' });
        const body = await readJsonBody(req);
        const checked = validateConfigInput(body, config);
        if (checked.error) return writeJsonResponse(res, 400, { ok: false, error: checked.error });
        const rawBase = rawConfig && typeof rawConfig === 'object' && !Array.isArray(rawConfig) ? rawConfig : {};
        const mergedRaw = { ...rawBase, ...checked.value };
        const next = normalizeConfig(mergedRaw);
        const editor = typeof ctx.get === 'function' ? ctx.get('configEditor') : undefined;
        let entry = ctx.fiber?.entry;
        if (!entry && typeof editor?.entries === 'function') {
          try {
            entry = editor.entries().find((item) => item.options?.name === 'dsh-daily-briefing' && item.options?.id === 'daily-life');
          } catch { /* fall through */ }
        }
        if (!editor || typeof editor.edit !== 'function' || !entry) {
          return writeJsonResponse(res, 503, { ok: false, error: '当前 DSH 没有提供配置写入服务，无法从设置页保存。请直接修改插件配置。' });
        }
        const stored = editableConfig(next, mergedRaw);
        await editor.edit(entry, () => ({ ...stored }));
        writeJsonResponse(res, 200, { ok: true, config: stored, message: '已保存，正在按新设置更新定时任务。' });
      });

      return () => {
        for (const dispose of disposers) {
          try { dispose(); } catch { /* already disposed */ }
        }
      };
    });
  });
}

export function apply(ctx, rawConfig) {
  const raw = rawConfig && typeof rawConfig === 'object' && !Array.isArray(rawConfig) ? rawConfig : {};
  const config = normalizeConfig(raw);
  const state = createTools(ctx, config);

  const hasSchedule = typeof ctx.get === 'function' && Boolean(ctx.get('schedule'));
  if (!hasSchedule) {
    state.scheduleStatus = '未检测到 schedule 服务（自动定时不可用；工具仍可手动使用）';
  } else if (config.autoSchedule && !ctx.get('sessionController')) {
    state.scheduleStatus = '等待会话创建服务（sessionController）就绪，就绪后会自动创建定时任务…';
  }

  // Creating a `new` task needs the Host's sessionController, which may
  // register slightly after the schedule service during startup. Wait for
  // both services instead of failing once and leaving the task uncreated.
  // Do not gate on the current detection: either service may appear later.
  const services = config.autoSchedule ? ['schedule', 'sessionController'] : ['schedule'];
  if (typeof ctx.inject === 'function') {
    ctx.inject(services, (sctx) => {
      sctx.effect(() => {
        const schedule = sctx.schedule ?? sctx.get?.('schedule');
        if (!schedule) return undefined;
        let disposed = false;
        const run = () => {
          if (disposed) return;
          const targetCreate = resolveTargetCreate(sctx, config);
          syncSchedule(schedule, config, state, ctx.logger, targetCreate).catch((error) => {
            state.scheduleStatus = '未能自动创建/更新定时任务';
            state.scheduleError = formatScheduleError(error);
            ctx.logger?.warn?.(`[daily-life] ${state.scheduleError}`);
          });
        };
        run();
        return () => { disposed = true; };
      });
    });
  }

  registerSettingsRoutes(ctx, config, state, raw);

  ctx.logger?.info?.(`[daily-life] 已加载：${config.city} · ${scheduleLabel(config)} · ${config.feeds.length} 个新闻源`);
}
