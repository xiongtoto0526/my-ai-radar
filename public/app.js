const UNKNOWN_SOURCE = '未知来源';
const PAGE_SIZE = 20;

const elements = {
  empty: document.querySelector('#empty-state'),
  error: document.querySelector('#error-state'),
  feed: document.querySelector('#feed'),
  filters: document.querySelector('#source-filters'),
  lastUpdated: document.querySelector('#last-updated'),
  loadMore: document.querySelector('#load-more-button'),
  loading: document.querySelector('#loading-state'),
  retry: document.querySelector('#retry-button'),
  timeline: document.querySelector('#timeline')
};

const state = {
  activeSource: '',
  items: [],
  nextBefore: null,
  sources: new Set(),
  status: 'loading'
};

function safeTimestamp(value) {
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function formatPublishedAt(value) {
  const timestamp = safeTimestamp(value);
  if (!timestamp) {
    return '发布时间未知';
  }

  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'medium',
    timeZone: 'Asia/Shanghai'
  }).format(timestamp);
}

function formatGroupDate(value) {
  const timestamp = safeTimestamp(`${value}T00:00:00+08:00`);
  if (!timestamp) {
    return '日期未知';
  }

  return new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'Asia/Shanghai'
  }).format(timestamp);
}

function itemIdentity(item) {
  return [item.name, item.createdAt, item.sourceUrl].join('|');
}

function visibleItems() {
  const filtered = state.activeSource === ''
    ? state.items
    : state.items.filter((item) => (item.sourceName || UNKNOWN_SOURCE) === state.activeSource);

  return [...filtered].sort((left, right) => safeTimestamp(right.createdAt) - safeTimestamp(left.createdAt));
}

function createTextElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  element.textContent = text;
  return element;
}

function renderCard(item) {
  const article = document.createElement('article');
  article.className = 'radar-card';

  const meta = document.createElement('div');
  meta.className = 'card-meta';
  meta.append(
    createTextElement('span', 'source-badge', item.sourceName || UNKNOWN_SOURCE),
    createTextElement('time', '', formatPublishedAt(item.publishedAt))
  );

  article.append(meta, createTextElement('h3', '', item.name || '未命名动态'));

  if (item.summary) {
    article.append(createTextElement('p', 'summary', item.summary));
    if (item.highlight) {
      article.append(createTextElement('p', 'highlight', `值得关注：${item.highlight}`));
    }
  } else {
    article.append(createTextElement('p', 'legacy-note', '无摘要（旧数据）'));
  }

  if (item.sourceUrl) {
    const link = createTextElement('a', 'source-link', '查看原文 ↗');
    link.href = item.sourceUrl;
    link.target = '_blank';
    link.rel = 'noreferrer';
    article.append(link);
  }

  return article;
}

function renderTimeline() {
  elements.timeline.replaceChildren();
  const items = visibleItems();
  const groups = new Map();

  for (const item of items) {
    const groupDate = item.groupDate || 'unknown';
    if (!groups.has(groupDate)) {
      groups.set(groupDate, []);
    }
    groups.get(groupDate).push(item);
  }

  for (const [groupDate, groupItems] of groups) {
    const section = document.createElement('section');
    section.className = 'day-group';
    section.append(createTextElement('h2', 'day-heading', formatGroupDate(groupDate)));

    const itemList = document.createElement('div');
    itemList.className = 'day-items';
    for (const item of groupItems) {
      itemList.append(renderCard(item));
    }
    section.append(itemList);
    elements.timeline.append(section);
  }

  elements.empty.hidden = state.status !== 'ready' || items.length > 0;
}

function renderFilters() {
  elements.filters.replaceChildren();
  const availableSources = [...state.sources].sort((left, right) => left.localeCompare(right, 'zh-CN'));
  const options = ['', ...availableSources];

  for (const source of options) {
    const button = createTextElement('button', 'filter-chip', source || '全部来源');
    button.type = 'button';
    button.dataset.source = source;
    button.setAttribute('aria-pressed', String(state.activeSource === source));
    button.addEventListener('click', () => {
      state.activeSource = source;
      renderFilters();
      renderTimeline();
    });
    elements.filters.append(button);
  }
}

function renderStatus() {
  const isLoading = state.status === 'loading';
  const isLoadingMore = state.status === 'loading-more';
  elements.feed.setAttribute('aria-busy', String(isLoading || isLoadingMore));
  elements.loading.hidden = !isLoading;
  elements.error.hidden = state.status !== 'error';
  elements.loadMore.disabled = isLoadingMore;
  elements.loadMore.textContent = isLoadingMore ? '正在加载…' : '加载更多动态';
  elements.loadMore.hidden = !state.nextBefore || state.status === 'error';
}

function mergeItems(incomingItems) {
  const known = new Set(state.items.map(itemIdentity));
  for (const item of incomingItems) {
    if (!known.has(itemIdentity(item))) {
      state.items.push(item);
      known.add(itemIdentity(item));
    }
    state.sources.add(item.sourceName || UNKNOWN_SOURCE);
  }
}

async function loadHistory({ reset = false } = {}) {
  if (reset) {
    state.items = [];
    state.nextBefore = null;
    state.sources.clear();
    state.status = 'loading';
  } else {
    state.status = 'loading-more';
  }
  renderStatus();

  const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (!reset && state.nextBefore) {
    query.set('before', state.nextBefore);
  }

  try {
    const response = await fetch(`/api/public/history?${query}`);
    if (!response.ok) {
      throw new Error(`Request failed with status ${response.status}`);
    }

    const payload = await response.json();
    mergeItems(Array.isArray(payload.items) ? payload.items : []);
    for (const source of Array.isArray(payload.sources) ? payload.sources : []) {
      state.sources.add(source);
    }
    state.nextBefore = payload.nextBefore || null;
    state.status = 'ready';

    if (payload.updatedAt) {
      elements.lastUpdated.textContent = `最近同步：${formatPublishedAt(payload.updatedAt)}`;
    } else {
      elements.lastUpdated.textContent = '等待第一条雷达动态';
    }
  } catch {
    state.status = 'error';
  }

  renderStatus();
  renderFilters();
  renderTimeline();
}

elements.loadMore.addEventListener('click', () => loadHistory());
elements.retry.addEventListener('click', () => loadHistory({ reset: true }));

loadHistory({ reset: true });
