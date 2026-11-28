/* ==========================================================================
   Fun with Flags — game logic
   Depends on js/flags-db.js (window.FLAGS_DB, window.CONTINENTS)
   ========================================================================== */
(() => {
  "use strict";

  const DB = window.FLAGS_DB;
  const $ = (sel) => document.querySelector(sel);

  // ---------- Helpers ----------
  const flagUrl = (code, width = 640) => `https://flagcdn.com/w${width}/${code}.png`;
  const flagSrcset = (code) =>
    `${flagUrl(code, 320)} 320w, ${flagUrl(code, 640)} 640w, ${flagUrl(code, 1280)} 1280w`;

  /** Emoji flag built from regional indicator symbols — offline fallback. */
  const flagEmoji = (code) =>
    String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)));

  const shuffle = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  /** Lowercase, strip accents/punctuation and a leading "the" for lenient matching. */
  const normalize = (s) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/&/g, "and")
      .replace(/\bst\.?\s/g, "saint ")
      .replace(/[^a-z0-9]/g, " ")
      .replace(/^\s*the\s+/, "")
      .replace(/\s+/g, "");

  const levenshtein = (a, b) => {
    const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = dp[0];
      dp[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const tmp = dp[j];
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return dp[b.length];
  };

  /** Returns "exact", "close" (small typo) or null. */
  const matchAnswer = (input, country) => {
    const guess = normalize(input);
    if (!guess) return null;
    const targets = [country.name, ...(country.aliases || [])].map(normalize);
    if (targets.includes(guess)) return "exact";
    // A correctly spelled *other* country is never a "typo" of this one.
    const isOtherCountry = DB.some(
      (c) => c.code !== country.code && [c.name, ...(c.aliases || [])].some((n) => normalize(n) === guess)
    );
    if (isOtherCountry) return null;
    const tolerance = (t) => (t.length >= 10 ? 2 : t.length >= 6 ? 1 : 0);
    if (targets.some((t) => levenshtein(guess, t) <= tolerance(t))) return "close";
    return null;
  };

  /** Fills a container with an <img> (or emoji fallback if the image can't load). */
  const createThumb = (country, { lazy = true } = {}) => {
    const wrap = document.createElement("div");
    wrap.className = "thumb";
    const img = document.createElement("img");
    img.src = flagUrl(country.code, 320);
    img.alt = ""; // decorative: the caption names the country
    img.width = 160;
    img.height = 107;
    img.decoding = "async";
    if (lazy) img.loading = "lazy";
    img.addEventListener("error", () => {
      wrap.textContent = flagEmoji(country.code);
    }, { once: true });
    wrap.append(img);
    return wrap;
  };

  const createFlagCard = (country, extra = "") => {
    const li = document.createElement("li");
    const fig = document.createElement("figure");
    const cap = document.createElement("figcaption");
    cap.textContent = country.name;
    const small = document.createElement("small");
    small.textContent = extra || `${country.capital} · ${country.continent}`;
    cap.append(small);
    fig.append(createThumb(country), cap);
    li.append(fig);
    return li;
  };

  // ---------- Elements ----------
  const views = {
    setup: $("#view-setup"),
    game: $("#view-game"),
    results: $("#view-results"),
    gallery: $("#view-gallery"),
  };
  const headings = {
    setup: $("#main-heading"),
    game: $("#question-heading"),
    results: $("#results-heading"),
    gallery: $("#gallery-heading"),
  };
  const navButtons = document.querySelectorAll(".nav-btn");

  const setupForm = $("#setup-form");
  const optionsField = $("#options-field");
  const smartField = $("#smart-field");
  const suggestField = $("#suggest-field");

  const flagImg = $("#flag-img");
  const flagEmojiEl = $("#flag-emoji");
  const choicesEl = $("#choices");
  const typeForm = $("#type-form");
  const answerInput = $("#answer-input");
  const countryList = $("#country-list");
  const hintBox = $("#hint-box");
  const feedback = $("#feedback");
  const hintBtn = $("#hint-btn");
  const skipBtn = $("#skip-btn");
  const nextBtn = $("#next-btn");
  const quitBtn = $("#quit-btn");

  // ---------- State ----------
  const state = {
    settings: null,
    queue: [],
    index: 0,
    score: 0,
    streak: 0,
    bestStreak: 0,
    answered: false,
    inProgress: false,
    missed: [],
  };

  // ---------- Navigation ----------
  const showView = (name, { focus = true } = {}) => {
    for (const [key, el] of Object.entries(views)) el.hidden = key !== name;
    const navTarget = name === "gallery" ? "gallery" : "setup";
    navButtons.forEach((btn) => {
      if (btn.dataset.view === navTarget) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
    if (focus) headings[name].focus({ preventScroll: false });
  };

  navButtons.forEach((btn) =>
    btn.addEventListener("click", () => {
      const target = btn.dataset.view;
      if (target === "setup" && state.inProgress) {
        showView("game", { focus: false }); // resume the current game
        const focusTarget = !nextBtn.hidden ? nextBtn
          : state.settings.mode === "choice" ? choicesEl.querySelector("button") : answerInput;
        focusTarget?.focus();
        return;
      }
      if (target === "gallery") renderGallery();
      showView(target);
    })
  );

  // ---------- Setup ----------
  const syncSetupFields = () => {
    const mode = setupForm.elements.mode.value;
    optionsField.hidden = mode !== "choice";
    smartField.hidden = mode !== "choice";
    suggestField.hidden = mode !== "type";
    const region = setupForm.elements.region.value;
    const count = region === "all" ? DB.length : DB.filter((c) => c.continent === region).length;
    $("#db-count").textContent = `${count} flags available in this region (database: ${DB.length} countries).`;
  };
  setupForm.addEventListener("change", syncSetupFields);
  syncSetupFields();

  // Datalist with every country name (used optionally in typing mode)
  countryList.append(
    ...[...DB]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => {
        const o = document.createElement("option");
        o.value = c.name;
        return o;
      })
  );

  setupForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = setupForm.elements;
    startGame({
      mode: f.mode.value,
      options: Number(f.options.value),
      smart: f.smart.checked,
      suggest: f.suggest.checked,
      region: f.region.value,
      rounds: f.rounds.value,
    });
  });

  // ---------- Game ----------
  const startGame = (settings) => {
    state.settings = settings;
    const pool = settings.region === "all" ? DB : DB.filter((c) => c.continent === settings.region);
    const rounds = settings.rounds === "all" ? pool.length : Math.min(Number(settings.rounds), pool.length);
    Object.assign(state, {
      queue: shuffle(pool).slice(0, rounds),
      index: 0,
      score: 0,
      streak: 0,
      bestStreak: 0,
      inProgress: true,
      missed: [],
    });

    const typing = settings.mode === "type";
    choicesEl.hidden = typing;
    typeForm.hidden = !typing;
    hintBtn.hidden = !typing;
    if (typing && settings.suggest) answerInput.setAttribute("list", "country-list");
    else answerInput.removeAttribute("list");

    $("#q-total").textContent = state.queue.length;
    $("#progress").max = state.queue.length;
    showView("game", { focus: false });
    renderQuestion();
  };

  const pickDistractors = (answer) => {
    const { options, smart, region } = state.settings;
    const needed = options - 1;
    const notAnswer = (c) => c.code !== answer.code;
    const pool = region === "all" ? DB : DB.filter((c) => c.continent === region);

    let candidates = smart ? DB.filter((c) => c.continent === answer.continent && notAnswer(c)) : pool.filter(notAnswer);
    let picks = shuffle(candidates).slice(0, needed);

    if (picks.length < needed) {
      const used = new Set(picks.map((c) => c.code).concat(answer.code));
      picks = picks.concat(shuffle(DB.filter((c) => !used.has(c.code))).slice(0, needed - picks.length));
    }
    return picks;
  };

  const setFlag = (country) => {
    flagImg.hidden = false;
    flagEmojiEl.hidden = true;
    flagImg.alt = "Mystery flag";
    flagImg.srcset = flagSrcset(country.code);
    flagImg.sizes = "(max-width: 520px) 90vw, 480px";
    flagImg.src = flagUrl(country.code);
    flagEmojiEl.textContent = flagEmoji(country.code);
  };

  flagImg.addEventListener("error", () => {
    flagImg.hidden = true;
    flagEmojiEl.hidden = false;
  });

  const preloadNext = () => {
    const next = state.queue[state.index + 1];
    if (next) {
      const img = new Image();
      img.srcset = flagSrcset(next.code);
      img.sizes = "(max-width: 520px) 90vw, 480px";
      img.src = flagUrl(next.code);
    }
  };

  const updateScoreboard = () => {
    $("#q-number").textContent = Math.min(state.index + 1, state.queue.length);
    $("#score").textContent = state.score;
    $("#streak").textContent = state.streak;
    $("#progress").value = state.index;
  };

  const renderQuestion = () => {
    const country = state.queue[state.index];
    state.answered = false;
    feedback.textContent = "";
    feedback.className = "feedback";
    nextBtn.hidden = true;
    skipBtn.hidden = false;
    hintBox.hidden = true;
    hintBtn.disabled = false;
    updateScoreboard();
    setFlag(country);
    preloadNext();

    if (state.settings.mode === "choice") {
      const options = shuffle([country, ...pickDistractors(country)]);
      choicesEl.replaceChildren(
        ...options.map((opt, i) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "choice-btn";
          btn.dataset.code = opt.code;
          const key = document.createElement("span");
          key.className = "key";
          key.setAttribute("aria-hidden", "true");
          key.textContent = i + 1;
          const label = document.createElement("span");
          label.textContent = opt.name;
          btn.append(key, label);
          btn.addEventListener("click", () => answerChoice(btn));
          return btn;
        })
      );
      choicesEl.querySelector("button").focus({ preventScroll: true });
    } else {
      answerInput.value = "";
      answerInput.readOnly = false;
      answerInput.removeAttribute("aria-invalid");
      typeForm.querySelector('button[type="submit"]').disabled = false;
      answerInput.focus({ preventScroll: true });
    }
  };

  const finishQuestion = (correct, message) => {
    const country = state.queue[state.index];
    state.answered = true;
    if (correct) {
      state.score++;
      state.streak++;
      state.bestStreak = Math.max(state.bestStreak, state.streak);
    } else {
      state.streak = 0;
      state.missed.push(country);
    }
    flagImg.alt = `Flag of ${country.name}`;
    feedback.textContent = message;
    feedback.className = `feedback ${correct ? "ok" : "bad"}`;
    state.index++;
    updateScoreboard();
    skipBtn.hidden = true;
    hintBtn.disabled = true;
    nextBtn.hidden = false;
    nextBtn.textContent = state.index >= state.queue.length ? "See results →" : "Next flag →";
    nextBtn.focus({ preventScroll: true });
  };

  const answerChoice = (btn) => {
    if (state.answered) return;
    const country = state.queue[state.index];
    const correct = btn.dataset.code === country.code;
    choicesEl.querySelectorAll(".choice-btn").forEach((b) => {
      b.setAttribute("aria-disabled", "true");
      if (b.dataset.code === country.code) b.classList.add("correct");
    });
    if (!correct) btn.classList.add("wrong");
    finishQuestion(
      correct,
      correct ? `Correct! That's ${country.name}. 🎉` : `Not quite — that was ${country.name}.`
    );
  };

  typeForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (state.answered) return;
    const value = answerInput.value.trim();
    if (!value) {
      answerInput.setAttribute("aria-invalid", "true");
      feedback.className = "feedback bad";
      feedback.textContent = "Type a country name first (or press Skip).";
      answerInput.focus();
      return;
    }
    const country = state.queue[state.index];
    const result = matchAnswer(value, country);
    answerInput.readOnly = true;
    answerInput.removeAttribute("aria-invalid");
    typeForm.querySelector('button[type="submit"]').disabled = true;
    if (result === "exact") {
      finishQuestion(true, `Correct! That's ${country.name}. 🎉`);
    } else if (result === "close") {
      finishQuestion(true, `Close enough! It's spelled “${country.name}”. 🎉`);
    } else {
      typeForm.classList.remove("shake");
      void typeForm.offsetWidth; // restart the animation
      typeForm.classList.add("shake");
      finishQuestion(false, `Not quite — that was ${country.name}.`);
    }
  });

  answerInput.addEventListener("input", () => {
    if (answerInput.hasAttribute("aria-invalid")) {
      answerInput.removeAttribute("aria-invalid");
      feedback.textContent = "";
    }
  });

  hintBtn.addEventListener("click", () => {
    if (state.answered) return;
    const c = state.queue[state.index];
    hintBox.textContent = `Hint: it's in ${c.continent}, the capital is ${c.capital}, and the name starts with “${c.name[0]}”.`;
    hintBox.hidden = false;
    hintBtn.disabled = true;
    answerInput.focus();
  });

  skipBtn.addEventListener("click", () => {
    if (state.answered) return;
    const country = state.queue[state.index];
    if (state.settings.mode === "choice") {
      choicesEl.querySelectorAll(".choice-btn").forEach((b) => {
        b.setAttribute("aria-disabled", "true");
        if (b.dataset.code === country.code) b.classList.add("correct");
      });
    } else {
      answerInput.readOnly = true;
      typeForm.querySelector('button[type="submit"]').disabled = true;
    }
    finishQuestion(false, `Skipped — that was ${country.name}.`);
  });

  nextBtn.addEventListener("click", () => {
    if (state.index >= state.queue.length) showResults();
    else renderQuestion();
  });

  quitBtn.addEventListener("click", () => {
    // Count only answered flags when quitting early
    state.queue = state.queue.slice(0, state.index);
    if (state.queue.length === 0) { state.inProgress = false; showView("setup"); }
    else showResults();
  });

  // Keyboard shortcuts: 1–8 choose an option, Enter/N goes to the next flag
  document.addEventListener("keydown", (e) => {
    if (views.game.hidden || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
      if (!(state.answered && e.key === "Enter")) return;
    }
    if (!state.answered && state.settings.mode === "choice" && /^[1-8]$/.test(e.key)) {
      const btn = choicesEl.querySelectorAll(".choice-btn")[Number(e.key) - 1];
      if (btn) { e.preventDefault(); btn.click(); }
    } else if (state.answered && (e.key === "Enter" || (e.key || "").toLowerCase() === "n")) {
      if (document.activeElement === nextBtn && e.key === "Enter") return; // native click handles it
      e.preventDefault();
      nextBtn.click();
    }
  });

  // ---------- Results ----------
  const bestKey = (s) => `fwf-best:${s.mode}:${s.mode === "choice" ? s.options : "typed"}:${s.region}:${s.rounds}`;

  const showResults = () => {
    state.inProgress = false;
    const total = state.queue.length;
    const pct = total ? Math.round((state.score / total) * 100) : 0;

    $("#final-score").textContent = state.score;
    $("#final-total").textContent = total;
    $("#final-accuracy").textContent = `${pct}%`;
    $("#final-streak").textContent = state.bestStreak;

    let best = null;
    try {
      const key = bestKey(state.settings);
      best = Number(localStorage.getItem(key)) || 0;
      if (pct > best) {
        localStorage.setItem(key, String(pct));
        $("#final-best").textContent = `${pct}% (new!)`;
      } else {
        $("#final-best").textContent = `${best}%`;
      }
    } catch {
      $("#final-best").textContent = "—";
    }

    const message =
      pct === 100 ? "Perfect score! You're a true vexillologist. 🏆"
      : pct >= 80 ? "Excellent! You really know your flags. 🌟"
      : pct >= 50 ? "Nice work — keep practising! 👍"
      : "Every expert started somewhere. Try the gallery and play again! 📚";
    $("#final-message").textContent = message;

    const missedList = $("#missed-list");
    missedList.replaceChildren(...state.missed.map((c) => createFlagCard(c)));
    $("#missed-wrap").hidden = state.missed.length === 0;

    showView("results");
  };

  $("#again-btn").addEventListener("click", () => startGame(state.settings));
  $("#settings-btn").addEventListener("click", () => showView("setup"));

  // ---------- Gallery ----------
  const gallerySearch = $("#gallery-search");
  const galleryRegion = $("#gallery-region");
  const galleryGrid = $("#gallery-grid");
  const sortedDB = [...DB].sort((a, b) => a.name.localeCompare(b.name));
  const cards = new Map(); // build cards once, then just show/hide

  const renderGallery = () => {
    if (cards.size === 0) {
      for (const c of sortedDB) cards.set(c.code, createFlagCard(c));
      galleryGrid.replaceChildren(...cards.values());
    }
    const q = normalize(gallerySearch.value);
    const region = galleryRegion.value;
    let shown = 0;
    for (const c of sortedDB) {
      const haystack = normalize([c.name, c.capital, ...(c.aliases || [])].join(" "));
      const visible = (region === "all" || c.continent === region) && (!q || haystack.includes(q));
      cards.get(c.code).hidden = !visible;
      if (visible) shown++;
    }
    $("#gallery-count").textContent = `Showing ${shown} of ${DB.length} flags.`;
  };

  gallerySearch.addEventListener("input", renderGallery);
  galleryRegion.addEventListener("change", renderGallery);
})();
