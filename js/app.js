/*
 * Copyright 2026 Thomas Steiner
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DECADES,
  GENRES,
  LANGUAGES,
  PAGE_SIZE,
  SECTIONS,
  SORTS,
  fileURL,
  getFilm,
  pageURL,
  search,
  thumbnail,
} from './source.js';
import { h } from './dom.js';
import { createPlayer } from './player.js';
import { isSaved, saved, toggleSaved, watching } from './store.js';

// One film per day on the big screen.
const FEATURED = [
  ['his_girl_friday', 'His Girl Friday', '1940'],
  ['ThePhantomoftheOpera', 'The Phantom of the Opera', '1925'],
  ['house_on_haunted_hill_ipod', 'House on Haunted Hill', '1959'],
  ['Sintel', 'Sintel', '2010'],
  ['20000LeaguesUndertheSea', '20,000 Leagues Under the Sea', '1916'],
  ['superman_1941', 'Superman', '1941'],
  ['ElephantsDream', 'Elephants Dream', '2006'],
];

const main = document.querySelector('#main');
const searchForm = document.querySelector('#search');
let controller = new AbortController();

const filmLink = (id) => `#/film/${encodeURIComponent(id)}`;

const browseLink = (filters) => {
  const params = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value),
  );
  return `#/browse?${params}`;
};

const card = ({ id, title, year, percent }) =>
  h(
    'a',
    { className: 'card', href: filmLink(id) },
    h('img', {
      src: thumbnail(id),
      alt: '',
      loading: 'lazy',
      width: 180,
      height: 135,
    }),
    percent &&
      h('progress', { value: percent, max: 100, ariaLabel: 'Watched' }),
    h('strong', {}, title),
    h('span', {}, year),
  );

const message = (text, retry) =>
  h(
    'div',
    { className: 'message' },
    h('p', {}, text),
    retry && h('button', { type: 'button', onclick: retry }, 'Try again'),
  );

const describeError = (error) =>
  error instanceof TypeError
    ? 'The Internet Archive could not be reached. Check your connection.'
    : error.message;

function shelf(title, href, films) {
  const row = h('div', { className: 'row' }, films.map(card));
  return h(
    'section',
    { className: 'shelf' },
    h('h2', {}, href ? h('a', { href }, title) : title),
    row,
  );
}

function home(signal) {
  const day = Math.floor(Date.now() / 86_400_000);
  const [id, title, year] = FEATURED[day % FEATURED.length];
  main.append(
    h(
      'section',
      { className: 'stage' },
      h(
        'a',
        { className: 'screen', href: filmLink(id) },
        h('img', { src: thumbnail(id), alt: '' }),
      ),
      h(
        'div',
        { className: 'billing' },
        h('p', {}, 'Showing today'),
        h('h1', {}, title),
        h('p', {}, year),
        h('a', { className: 'button', href: filmLink(id) }, 'Watch the film'),
      ),
      h('div', { className: 'seats', ariaHidden: 'true' }),
    ),
  );
  const started = watching();
  if (started.length) {
    main.append(shelf('Continue watching', '', started));
  }
  for (const section of SECTIONS) {
    const element = shelf(
      section.name,
      browseLink({ section: section.id }),
      [],
    );
    const row = element.querySelector('.row');
    const fill = async () => {
      row.replaceChildren(h('p', { className: 'loading' }, 'Loading films'));
      try {
        const { films } = await search(
          { section: section.id },
          { rows: 16, signal },
        );
        row.replaceChildren(...films.map(card));
      } catch (error) {
        if (!signal.aborted) {
          row.replaceChildren(message(describeError(error), fill));
        }
      }
    };
    main.append(element);
    fill();
  }
}

function browse(signal, params) {
  const filters = Object.fromEntries(params);
  const select = (name, label, options) => {
    const element = h(
      'select',
      { id: `filter-${name}`, name },
      options.map(([value, text]) => h('option', { value }, text)),
    );
    element.value = filters[name] ?? options[0][0];
    if (element.selectedIndex < 0) {
      element.selectedIndex = 0;
    }
    return h('label', { htmlFor: element.id }, label, element);
  };
  const same = (value) => [value, value];
  const form = h(
    'form',
    {
      className: 'filters',
      onchange: () => {
        const next = Object.fromEntries(new FormData(form));
        location.hash = browseLink({ ...next, q: filters.q });
      },
      onsubmit: (event) => event.preventDefault(),
    },
    select('section', 'Section', [
      ['', 'Everything'],
      ...SECTIONS.map(({ id, name }) => [id, name]),
    ]),
    select('genre', 'Genre', [['', 'Any'], ...GENRES.map(same)]),
    select('decade', 'Decade', [
      ['', 'Any'],
      ...DECADES.map((decade) => [String(decade), `${decade}s`]),
    ]),
    select('language', 'Language', [
      ['', 'Any'],
      ...Object.keys(LANGUAGES).map(same),
    ]),
    select(
      'sort',
      'Sort by',
      Object.entries(SORTS).map(([id, { name }]) => [id, name]),
    ),
  );
  const count = h('p', { className: 'count', role: 'status' });
  const grid = h('div', { className: 'grid' });
  const more = h('button', { type: 'button', hidden: true }, 'Show more films');
  const problem = h('div');
  let page = 1;

  const load = async () => {
    more.disabled = true;
    problem.replaceChildren();
    if (page === 1) {
      count.textContent = 'Searching';
    }
    try {
      const { total, films } = await search(filters, { page, signal });
      count.textContent = total
        ? `${total.toLocaleString('en-US')} ${total === 1 ? 'film' : 'films'}`
        : 'No films match. Try removing a filter.';
      grid.append(...films.map(card));
      more.hidden = page * PAGE_SIZE >= total;
      page += 1;
    } catch (error) {
      if (signal.aborted) {
        return;
      }
      count.textContent = '';
      more.hidden = true;
      problem.replaceChildren(message(describeError(error), load));
    }
    more.disabled = false;
  };
  more.addEventListener('click', load);

  main.append(
    h(
      'section',
      { className: 'page' },
      h('h1', {}, filters.q ? `Results for “${filters.q}”` : 'Browse'),
      form,
      count,
      grid,
      problem,
      more,
    ),
  );
  load();
}

async function film(signal, id) {
  const page = h(
    'article',
    { className: 'page film' },
    h('p', { className: 'loading' }, 'Loading the film'),
  );
  main.append(page);
  let data;
  try {
    data = await getFilm(id, signal);
  } catch (error) {
    if (!signal.aborted) {
      page.replaceChildren(message(describeError(error), route));
    }
    return;
  }
  if (signal.aborted) {
    return;
  }
  document.title = `${data.title} | Matinee`;

  const saveLabel = () =>
    isSaved(id) ? 'Remove from my list' : 'Add to my list';
  const save = h(
    'button',
    {
      type: 'button',
      onclick: () => {
        toggleSaved(data);
        save.textContent = saveLabel();
      },
    },
    saveLabel(),
  );
  const license = /^https?:\/\/creativecommons\.org\//.test(data.license)
    ? h(
        'a',
        { href: data.license },
        data.license.includes('publicdomain')
          ? 'Public domain'
          : 'Creative Commons',
      )
    : '';
  const facts = [
    ['Year', data.year],
    ['Director', data.director],
    ['Creator', data.creator],
    ['Language', data.language],
    ['Runtime', data.runtime],
    ['License', license],
  ].filter(([, value]) => value);

  page.replaceChildren(
    data.videos.length
      ? createPlayer(data, signal)
      : message(
          'The archive has no version of this film that browsers can play.',
        ),
    h('h1', {}, data.title),
    h(
      'div',
      { className: 'actions' },
      save,
      h('a', { href: pageURL(id) }, 'Archive page'),
      data.torrent &&
        h('a', { href: fileURL(id, data.torrent) }, 'Torrent file'),
    ),
    h(
      'div',
      { className: 'about' },
      h(
        'p',
        { className: 'description' },
        data.description || 'No description.',
      ),
      h(
        'dl',
        {},
        facts
          .map(([name, value]) => [h('dt', {}, name), h('dd', {}, value)])
          .flat(),
      ),
    ),
    data.subjects.length
      ? h(
          'p',
          { className: 'tags' },
          data.subjects.map((subject) =>
            h('a', { href: browseLink({ q: subject }) }, subject),
          ),
        )
      : '',
  );
}

function savedList() {
  const films = saved();
  main.append(
    h(
      'section',
      { className: 'page' },
      h('h1', {}, 'My list'),
      films.length
        ? h('div', { className: 'grid' }, films.map(card))
        : message('Films you add from their page appear here.'),
    ),
  );
}

function route(event) {
  controller.abort();
  controller = new AbortController();
  const { signal } = controller;
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
  const [view, id] = path.split('/');
  const params = new URLSearchParams(query);
  searchForm.q.value = view === 'browse' ? (params.get('q') ?? '') : '';
  main.replaceChildren();
  document.title = 'Matinee';
  if (view === 'film' && id) {
    film(signal, decodeURIComponent(id));
  } else if (view === 'browse') {
    browse(signal, params);
  } else if (view === 'saved') {
    savedList();
  } else {
    home(signal);
  }
  if (event?.type === 'hashchange') {
    scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
}

document.querySelector('.skip').addEventListener('click', (event) => {
  event.preventDefault();
  main.focus();
});

searchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  location.hash = browseLink({ q: searchForm.q.value.trim() });
});

addEventListener('hashchange', route);
route();
