/*
 * Copyright 2026 Thomas Steiner
 * SPDX-License-Identifier: Apache-2.0
 */

export const SECTIONS = [
  { id: 'features', name: 'Feature films', query: 'collection:feature_films' },
  { id: 'silent', name: 'Silent era', query: 'collection:silent_films' },
  { id: 'scifi', name: 'Sci-fi and horror', query: 'collection:SciFi_Horror' },
  {
    id: 'cartoons',
    name: 'Cartoons',
    query: 'collection:animationandcartoons',
  },
  { id: 'tv', name: 'Classic TV', query: 'collection:classic_tv' },
  {
    id: 'docs',
    name: 'Documentary',
    query: 'collection:(prelinger OR cinemocracy)',
  },
  { id: 'nasa', name: 'NASA', query: 'collection:nasa' },
];

export const GENRES = [
  'Action',
  'Adventure',
  'Comedy',
  'Crime',
  'Drama',
  'Fantasy',
  'Film noir',
  'Horror',
  'Musical',
  'Mystery',
  'Romance',
  'Sci-fi',
  'Thriller',
  'War',
  'Western',
];

const GENRE_TERMS = {
  'Sci-fi': '"sci-fi" OR "science fiction" OR scifi',
  'Film noir': '"film noir" OR noir',
};

export const LANGUAGES = {
  English: 'eng OR English OR en',
  French: 'fre OR fra OR French OR fr',
  German: 'ger OR deu OR German OR de',
  Italian: 'ita OR Italian OR it',
  Japanese: 'jpn OR Japanese OR ja',
  Russian: 'rus OR Russian OR ru',
  Spanish: 'spa OR Spanish OR es',
};

export const DECADES = [
  1890, 1900, 1910, 1920, 1930, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010,
  2020,
];

export const SORTS = {
  popular: { name: 'Most watched', value: 'downloads desc' },
  week: { name: 'Trending this week', value: 'week desc' },
  rated: { name: 'Best rated', value: 'avg_rating desc' },
  newest: { name: 'Newest films', value: 'year desc' },
  oldest: { name: 'Oldest films', value: 'year asc' },
  added: { name: 'Recently added', value: 'publicdate desc' },
  title: { name: 'Title', value: 'titleSorter asc' },
};

export const PAGE_SIZE = 36;

const API = 'https://archive.org';

// Public domain items are listed up to this year, Creative Commons items from
// any year.
const LAST_PUBLIC_DOMAIN_YEAR = 1977;

const LICENSED = `((licenseurl:*publicdomain* AND year:[1880 TO ${LAST_PUBLIC_DOMAIN_YEAR}]) OR licenseurl:*creativecommons.org\\/licenses\\/by*)`;

const cache = new Map();

const list = (value) => (value === undefined ? [] : [value].flat());

/** Turns free text into quoted terms, so no Lucene syntax gets through. */
export function searchTerms(text) {
  return (text.match(/[\p{L}\p{N}]+/gu) ?? [])
    .map((word) => `"${word}"`)
    .join(' AND ');
}

export function buildQuery({ section, q, genre, language, decade } = {}) {
  const chosen = SECTIONS.find(({ id }) => id === section);
  const scopes = (chosen ? [chosen] : SECTIONS).map(({ id, query }) =>
    id === 'nasa' ? `(${query})` : `(${query} AND ${LICENSED})`,
  );
  const parts = ['mediatype:movies', `(${scopes.join(' OR ')})`];
  const terms = searchTerms(q ?? '');
  if (terms) {
    parts.push(
      `(title:(${terms}) OR creator:(${terms}) OR subject:(${terms}))`,
    );
  }
  if (GENRES.includes(genre)) {
    parts.push(`subject:(${GENRE_TERMS[genre] ?? genre})`);
  }
  if (Object.hasOwn(LANGUAGES, language ?? '')) {
    parts.push(`language:(${LANGUAGES[language]})`);
  }
  if (DECADES.includes(Number(decade))) {
    parts.push(`year:[${Number(decade)} TO ${Number(decade) + 9}]`);
  }
  return parts.join(' AND ');
}

export function isInCatalog(metadata) {
  if (list(metadata.collection).includes('nasa')) {
    return true;
  }
  const license = String(list(metadata.licenseurl)[0] ?? '');
  if (/creativecommons\.org\/licenses\/by/.test(license)) {
    return true;
  }
  const year = Number.parseInt(metadata.year ?? metadata.date, 10);
  return /publicdomain/.test(license) && year <= LAST_PUBLIC_DOMAIN_YEAR;
}

async function getJSON(url, signal) {
  if (cache.has(url)) {
    return cache.get(url);
  }
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`The Internet Archive answered with ${response.status}.`);
  }
  const data = await response.json();
  cache.set(url, data);
  return data;
}

export async function search(
  filters,
  { page = 1, rows = PAGE_SIZE, signal } = {},
) {
  const sort = SORTS[filters.sort] ?? SORTS.popular;
  const params = new URLSearchParams({
    q: buildQuery(filters),
    rows,
    page,
    output: 'json',
  });
  for (const field of ['identifier', 'title', 'year', 'creator']) {
    params.append('fl[]', field);
  }
  params.append('sort[]', sort.value);
  const { response } = await getJSON(
    `${API}/advancedsearch.php?${params}`,
    signal,
  );
  if (!response) {
    throw new Error('The Internet Archive could not run this search.');
  }
  return {
    total: response.numFound,
    films: response.docs.map((doc) => ({
      id: doc.identifier,
      title: String(list(doc.title)[0] ?? doc.identifier),
      year: doc.year ? String(list(doc.year)[0]) : '',
      creator: list(doc.creator).join(', '),
    })),
  };
}

const encodePath = (name) => name.split('/').map(encodeURIComponent).join('/');

export const thumbnail = (id) =>
  `${API}/services/img/${encodeURIComponent(id)}`;

export const pageURL = (id) => `${API}/details/${encodeURIComponent(id)}`;

export const fileURL = (id, name) =>
  `${API}/download/${encodeURIComponent(id)}/${encodePath(name)}`;

// Plain `/download/` responses lack `Access-Control-Allow-Origin`. The `/cors/`
// route serves the same files with it, which `fetch()` needs for subtitles.
const corsURL = (id, name) =>
  `${API}/cors/${encodeURIComponent(id)}/${encodePath(name)}`;

const stem = (name) => name.replace(/\.[^./]+$/, '');

/**
 * Groups the video files of an item. Each group is one film or episode, and its
 * variants are the encodings the archive derived from the same original.
 */
export function groupVideos(files) {
  const groups = new Map();
  for (const file of files) {
    if (!/\.(mp4|m4v|webm)$/i.test(file.name) || file.private === 'true') {
      continue;
    }
    const key =
      file.source === 'derivative' ? list(file.original)[0] : file.name;
    const variants = groups.get(key ?? file.name) ?? [];
    variants.push({
      name: file.name,
      height: Number(file.height) || 0,
      size: Number(file.size) || 0,
      derived: file.source === 'derivative',
      title: file.title,
    });
    groups.set(key ?? file.name, variants);
  }
  const collator = new Intl.Collator('en', { numeric: true });
  return [...groups]
    .map(([key, variants]) => ({
      key,
      title:
        variants.find(({ title }) => title)?.title ??
        stem(key).split('/').pop().replace(/[_.]+/g, ' '),
      // Derived files use a codec every browser plays, so they win ties.
      variants: variants.sort(
        (a, b) =>
          b.height - a.height || b.derived - a.derived || b.size - a.size,
      ),
    }))
    .sort((a, b) => collator.compare(a.key, b.key));
}

export function subtitlesFor(files, group, groupCount) {
  const prefix = stem(group.key);
  return files
    .filter(
      ({ name }) =>
        /\.(srt|vtt)$/i.test(name) &&
        (groupCount === 1 || name.startsWith(`${prefix}.`)),
    )
    .map(({ name }) => {
      const suffix = stem(name).split('.').pop();
      let label = 'Subtitles';
      if (/\.asr$/i.test(stem(name))) {
        label = 'Automatic captions';
      } else if (/^[a-z]{2,3}$/i.test(suffix) && suffix !== stem(name)) {
        label = suffix.toUpperCase();
      }
      return { name, label };
    });
}

export async function getFilm(id, signal) {
  const data = await getJSON(
    `${API}/metadata/${encodeURIComponent(id)}`,
    signal,
  );
  if (!data.metadata || data.metadata.mediatype !== 'movies') {
    throw new Error('This film is not available.');
  }
  if (!isInCatalog(data.metadata)) {
    throw new Error('This film is not part of the catalog.');
  }
  const { metadata } = data;
  const files = data.files ?? [];
  const text = (field) => list(metadata[field]).join(', ');
  const description = new DOMParser()
    .parseFromString(
      list(metadata.description)
        .join('\n')
        .replace(/<(br|\/p|\/div)\b[^>]*>/gi, '\n'),
      'text/html',
    )
    .body.textContent.replace(/\n\s*\n\s*/g, '\n\n')
    .trim();
  const videos = groupVideos(files);
  return {
    id,
    title: String(list(metadata.title)[0] ?? id),
    year: (text('year') || text('date')).slice(0, 4),
    creator: text('creator'),
    director: text('director'),
    language: text('language'),
    runtime: text('runtime'),
    license: String(list(metadata.licenseurl)[0] ?? ''),
    subjects: list(metadata.subject)
      .flatMap((subject) => String(subject).split(/[;,]/))
      .map((subject) => subject.trim())
      .filter(Boolean)
      .slice(0, 10),
    description,
    videos: videos.map((video) => ({
      ...video,
      subtitles: subtitlesFor(files, video, videos.length),
    })),
    torrent: files.find(({ name }) => name === `${id}_archive.torrent`)?.name,
  };
}

/** Converts SubRip to WebVTT and pads fractions such as `00:01:01,95`. */
export function toVTT(text) {
  const body = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (body.startsWith('WEBVTT')) {
    return body;
  }
  return `WEBVTT\n\n${body.replace(
    /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/g,
    (_, h, m, s, fraction) =>
      `${h.padStart(2, '0')}:${m}:${s}.${fraction.padEnd(3, '0')}`,
  )}`;
}

export async function loadSubtitles(id, name, signal) {
  const response = await fetch(corsURL(id, name), {
    signal,
    credentials: 'omit',
  });
  if (!response.ok) {
    throw new Error('The subtitles could not be loaded.');
  }
  return new Blob([toVTT(await response.text())], { type: 'text/vtt' });
}
