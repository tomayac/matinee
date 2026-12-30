/*
 * Copyright 2026 Thomas Steiner
 * SPDX-License-Identifier: Apache-2.0
 */

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? {};
  } catch {
    return {};
  }
};

const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing or a full disk: the app works without persistence.
  }
};

const SAVED = 'matinee:saved';
const PROGRESS = 'matinee:progress';
const newestFirst = (entries) =>
  Object.values(entries).sort((a, b) => b.at - a.at);

const summary = ({ id, title, year }) => ({ id, title, year, at: Date.now() });

export const saved = () => newestFirst(read(SAVED));
export const isSaved = (id) => Object.hasOwn(read(SAVED), id);

export function toggleSaved(film) {
  const entries = read(SAVED);
  if (Object.hasOwn(entries, film.id)) {
    delete entries[film.id];
  } else {
    entries[film.id] = summary(film);
  }
  write(SAVED, entries);
  return Object.hasOwn(entries, film.id);
}

export const watching = () => newestFirst(read(PROGRESS));
export const progressOf = (id) => read(PROGRESS)[id];

export function clearProgress(id) {
  const entries = read(PROGRESS);
  delete entries[id];
  write(PROGRESS, entries);
}

export function saveProgress(film, video, time, duration) {
  const entries = read(PROGRESS);
  entries[film.id] = {
    ...summary(film),
    video,
    time: Math.floor(time),
    percent: Math.round((time / duration) * 100),
  };
  write(PROGRESS, entries);
}
