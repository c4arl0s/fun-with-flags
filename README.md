# Fun with Flags 🏳️

A browser game to guess which country a flag belongs to. Plain HTML, CSS and JavaScript, with no build step or dependencies.

## How to play

Open `index.html` in any modern browser (double-click works), or serve the folder:

```sh
python3 -m http.server 8000   # then visit http://localhost:8000
```

## Features

- **Flag database**: [`js/flags-db.js`](js/flags-db.js) lists 197 countries with ISO code, name, capital, continent and accepted alternative names.
- **You choose the answer mode**:
  - **Multiple choice** with 2, 3, 4, 6 or 8 options. The optional *Tricky options* setting takes the wrong answers from the same continent.
  - **Type the answer** with no options shown. Accents, case, small typos and aliases ("USA", "Holland", "Côte d'Ivoire") are accepted. Name suggestions and a hint button (continent, capital, first letter) are optional.
- **Region filter** (whole world or one continent) and game length (10, 20, 50 or all flags).
- Score, streak, a progress bar, and a results screen that lists the flags you missed. Your best score is saved in `localStorage`.
- **Flag gallery** for studying, with search by country or capital.
- Keyboard shortcuts (`1`–`8` to answer, `Enter` for the next flag), light/dark mode, and support for reduced motion.

## Project structure

```
index.html        Page markup (setup, game, results, gallery views)
css/styles.css    Styles (light/dark tokens, responsive layout)
js/flags-db.js    The flag database
js/game.js        Game logic
```

Flag images are loaded from [flagcdn.com](https://flagcdn.com). If they can't load (for example, when you're offline), emoji flags are shown instead.

To add a country, append an entry to `FLAGS_DB` in `js/flags-db.js`:

```js
{ code: "pr", name: "Puerto Rico", capital: "San Juan", continent: "Americas", aliases: ["PR"] },
```
