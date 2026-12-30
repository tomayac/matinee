/*
 * Copyright 2026 Thomas Steiner
 * SPDX-License-Identifier: Apache-2.0
 */

import { fileURL, loadSubtitles } from './source.js';
import { clearProgress, progressOf, saveProgress } from './store.js';
import { h } from './dom.js';

const megabytes = (bytes) =>
  bytes > 1e9
    ? `${(bytes / 1e9).toFixed(1)} GB`
    : `${Math.round(bytes / 1e6)} MB`;

const variantLabel = ({ name, height, size }) =>
  [
    height ? `${height}p` : 'Video',
    name.split('.').pop().toUpperCase(),
    size ? megabytes(size) : '',
  ]
    .filter(Boolean)
    .join(', ');

const picker = (id, label, options, onchange) =>
  h(
    'label',
    { htmlFor: id },
    label,
    h(
      'select',
      { id, onchange },
      options.map((text, value) => h('option', { value }, text)),
    ),
  );

/** Builds the player for a film. Aborting `signal` stops and unloads it. */
export function createPlayer(film, signal) {
  const video = h('video', {
    controls: true,
    playsInline: true,
    preload: 'metadata',
  });
  const status = h('p', { className: 'status', role: 'status' });
  const controls = h('div', { className: 'controls' });
  const root = h('div', { className: 'player' }, video, status, controls);

  const progress = progressOf(film.id);
  let current = Math.max(
    0,
    film.videos.findIndex(({ key }) => key === progress?.video),
  );
  let variant = 0;
  let lastSave = 0;
  let trackURLs = [];
  let failed = new Set();

  const dropTracks = () => {
    video.replaceChildren();
    trackURLs.forEach((url) => URL.revokeObjectURL(url));
    trackURLs = [];
  };

  const loadTracks = async ({ key, subtitles }) => {
    dropTracks();
    const results = await Promise.allSettled(
      subtitles.map(({ name }) => loadSubtitles(film.id, name, signal)),
    );
    if (signal.aborted || film.videos[current].key !== key) {
      return;
    }
    results.forEach(({ value }, index) => {
      if (!value) {
        return;
      }
      const url = URL.createObjectURL(value);
      trackURLs.push(url);
      video.append(
        h('track', {
          kind: 'subtitles',
          label: subtitles[index].label,
          src: url,
        }),
      );
    });
  };

  const load = (startAt = 0, play = false) => {
    status.textContent = '';
    video.src = fileURL(film.id, film.videos[current].variants[variant].name);
    if (startAt) {
      video.addEventListener(
        'loadedmetadata',
        () => {
          video.currentTime = startAt;
        },
        { once: true, signal },
      );
    }
    if (play) {
      video.play().catch(() => {});
    }
  };

  const renderControls = () => {
    const { variants } = film.videos[current];
    const pickers = [];
    if (film.videos.length > 1) {
      const select = picker(
        'episode',
        'Part',
        film.videos.map(({ title }) => title),
        ({ target }) => openVideo(Number(target.value), 0, true),
      );
      select.querySelector('select').value = current;
      pickers.push(select);
    }
    if (variants.length > 1) {
      const select = picker(
        'quality',
        'Quality',
        variants.map(variantLabel),
        ({ target }) => {
          const { currentTime, paused } = video;
          variant = Number(target.value);
          failed = new Set();
          load(currentTime, !paused);
        },
      );
      select.querySelector('select').value = variant;
      pickers.push(select);
    }
    controls.replaceChildren(...pickers);
  };

  const openVideo = (index, startAt, play) => {
    current = index;
    variant = 0;
    failed = new Set();
    renderControls();
    load(startAt, play);
    loadTracks(film.videos[current]);
  };

  const store = () => {
    const { currentTime, duration } = video;
    if (!Number.isFinite(duration) || currentTime < 10) {
      return;
    }
    if (currentTime > duration * 0.97) {
      clearProgress(film.id);
    } else {
      saveProgress(film, film.videos[current].key, currentTime, duration);
    }
  };

  const listen = (type, listener) =>
    video.addEventListener(type, listener, { signal });

  listen('timeupdate', () => {
    if (Date.now() - lastSave > 5000 && !video.paused) {
      lastSave = Date.now();
      store();
    }
  });
  listen('pause', store);
  listen('ended', () => {
    if (current + 1 < film.videos.length) {
      openVideo(current + 1, 0, true);
    }
  });
  listen('error', () => {
    failed.add(variant);
    const next = film.videos[current].variants.findIndex(
      (_, index) => !failed.has(index),
    );
    if (next === -1) {
      status.textContent =
        'This browser could not play the film. The archive page linked below has other formats.';
      return;
    }
    const { currentTime } = video;
    variant = next;
    renderControls();
    load(currentTime);
  });

  signal.addEventListener('abort', () => {
    video.pause();
    dropTracks();
    video.removeAttribute('src');
    video.load();
  });

  openVideo(current, progress?.time ?? 0, false);
  return root;
}
