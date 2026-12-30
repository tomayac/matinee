# Matinee

A static web app for browsing and watching films. The current content source is the [Internet Archive](https://archive.org/details/movies), and the app is built so that more sources can join it. It has no build step, server, account, or dependencies.

Matinee is based on the idea of the Kodi plugin [Balandro](https://github.com/repobal/base), brought to the web.

## Features

- Seven sections: feature films, silent era, sci-fi and horror, cartoons, classic TV, documentary, and NASA
- Search, plus filters for genre, decade, and language
- Quality and episode selection, with a fallback to the next encoding when one fails
- Subtitles, converted from SubRip to WebVTT in the browser
- A personal list and resume positions, stored in `localStorage`

## Development

```bash
npm start # Serves the app on http://localhost:8080
npm test
```

## Data flow

| Need      | Endpoint                           | CORS                                   |
| --------- | ---------------------------------- | -------------------------------------- |
| Catalog   | `archive.org/advancedsearch.php`   | Header present                         |
| Film page | `archive.org/metadata/{id}`        | Header present                         |
| Video     | `archive.org/download/{id}/{file}` | Not needed for `<video>`               |
| Subtitles | `archive.org/cors/{id}/{file}`     | Header present, absent on `/download/` |
| Posters   | `archive.org/services/img/{id}`    | Not needed for `<img>`                 |

Video arrives as progressive MP4 or WebM over HTTPS with range requests.

## Catalog

The catalog features Creative Commons films, public domain films up to 1977, and NASA footage.

## Adding a source

The app imports everything it needs from `js/source.js`, which currently re-exports `js/sources/archive-org.js`. To add a source:

1. Create a module in `js/sources/` with the same exports: the filter options, `search()`, `getFilm()`, `loadSubtitles()`, and the URL helpers `thumbnail()`, `fileURL()`, and `pageURL()`.
2. Combine it with the existing source in `js/source.js`.
3. Add its hosts to the Content Security Policy in `index.html`.

## Deployment

Publish the repository root with GitHub Pages: Settings, Pages, Deploy from a branch, `main`, `/ (root)`.

## License

Apache 2.0. The League Gothic font is under the [SIL Open Font License](fonts/OFL.txt).
