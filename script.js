const API = "https://pokeapi.co/api/v2";
const LIMIT = 20;
const TIMEOUT_MS = 10000;

const loader = document.getElementById("loader");
const errorBox = document.getElementById("error");
const grid = document.getElementById("grid");
const statusBox = document.getElementById("status");
const searchInput = document.getElementById("search");
const emptyBox = document.getElementById("empty");

const THEME_KEY = "theme";
const themeToggle = document.getElementById("theme-toggle");

function applyTheme(theme) {
  const dark = theme === "dark";
  if (dark) {
    document.documentElement.dataset.theme = "dark";
  } else {
    delete document.documentElement.dataset.theme;
  }
  themeToggle.querySelector("span").textContent = dark ? "☀" : "☾";
  // The label stays "Dark theme"; aria-pressed alone tells whether it is on.
  themeToggle.setAttribute("aria-pressed", String(dark));
}

themeToggle.addEventListener("click", () => {
  const next =
    document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch (err) {
    // Storage is unavailable: the theme still switches, but is not saved.
  }
});

// Sync the button with the theme the inline script in <head> applied.
applyTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");

async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) {
    throw new Error(`Request failed: ${res.status} ${url}`);
  }
  return res.json();
}

async function loadPokemon() {
  const { results } = await fetchJson(`${API}/pokemon?limit=${LIMIT}`);
  const settled = await Promise.allSettled(
    results.map((item) => fetchJson(item.url))
  );

  const list = [];
  const errors = [];
  for (const result of settled) {
    if (result.status === "fulfilled") {
      const pokemon = result.value;
      list.push({
        id: pokemon.id,
        name: pokemon.name,
        image:
          pokemon.sprites.other?.["official-artwork"]?.front_default ??
          pokemon.sprites.front_default,
        types: pokemon.types,
        height: pokemon.height,
        weight: pokemon.weight,
        baseExperience: pokemon.base_experience,
        abilities: pokemon.abilities,
        stats: pokemon.stats,
      });
    } else {
      errors.push(result.reason);
    }
  }
  return { list, errors };
}

function formatName(name) {
  return name.replace(/-/g, " ");
}

// Lowercase, treat hyphens and whitespace runs as one space, trim the ends.
function normalizeName(text) {
  return text.toLowerCase().replace(/[-\s]+/g, " ").trim();
}

function filterCards(query) {
  const q = normalizeName(query);
  let visible = 0;
  for (const card of grid.querySelectorAll(".card")) {
    card.hidden = !card.dataset.name.includes(q);
    if (!card.hidden) {
      visible += 1;
    }
  }
  if (visible === 0) {
    emptyBox.textContent = `No Pokémon match "${query.trim()}".`;
    emptyBox.hidden = false;
  } else {
    emptyBox.hidden = true;
  }
  // The announced text has no query in it, so it changes only when the count changes.
  announce(visible === 0 ? "No Pokémon found." : `${visible} Pokémon found.`);
}

// Screen readers re-announce a live region on every write, so write only on change.
function announce(text) {
  if (statusBox.textContent !== text) {
    statusBox.textContent = text;
  }
}

function createPlaceholder() {
  const placeholder = document.createElement("div");
  placeholder.className = "card-placeholder";
  placeholder.textContent = "No image";
  return placeholder;
}

// Resolves when the image has loaded or failed, so one bad image never blocks the page.
function createImage(src, alt) {
  const img = document.createElement("img");
  img.alt = alt;
  const ready = new Promise((resolve) => {
    img.addEventListener("load", () => resolve(img), { once: true });
    img.addEventListener(
      "error",
      () => {
        img.replaceWith(createPlaceholder());
        resolve(null);
      },
      { once: true }
    );
  });
  img.src = src;
  return { img, ready };
}

function renderCards(list) {
  const fragment = document.createDocumentFragment();
  const imagesReady = [];
  for (const pokemon of list) {
    const { name, image } = pokemon;
    const label = formatName(name);
    const card = document.createElement("article");
    card.className = "card";
    card.dataset.name = normalizeName(name);

    if (image) {
      const { img, ready } = createImage(image, label);
      card.append(img);
      imagesReady.push(ready);
    } else {
      card.append(createPlaceholder());
    }

    const title = document.createElement("h2");
    // The button is stretched over the whole card, so a click anywhere opens the details.
    const button = document.createElement("button");
    button.type = "button";
    button.className = "card-button";
    button.textContent = label;
    button.addEventListener("click", () => openDetails(pokemon));
    title.append(button);

    card.append(title);
    fragment.append(card);
  }
  grid.append(fragment);
  return Promise.all(imagesReady);
}

const details = document.getElementById("details");
const detailsContent = document.getElementById("details-content");
const detailsClose = document.getElementById("details-close");
const STAT_MAX = 255;

function isPresent(value) {
  return value !== null && value !== undefined && value !== "";
}

// Adds a row only when it has a value, so the dialog never shows empty fields.
function addRow(dl, label, value) {
  if (!isPresent(value)) {
    return;
  }
  const dt = document.createElement("dt");
  dt.textContent = label;
  const dd = document.createElement("dd");
  if (value instanceof Node) {
    dd.append(value);
  } else {
    dd.textContent = value;
  }
  dl.append(dt, dd);
}

function formatId(id) {
  return `#${String(id).padStart(3, "0")}`;
}

// API units: height in decimetres, weight in hectograms.
function formatMeasure(value, unit) {
  return Number.isFinite(value) ? `${value / 10} ${unit}` : null;
}

function createTypes(types) {
  const names = (types ?? []).map((t) => t.type?.name).filter(isPresent);
  if (names.length === 0) {
    return null;
  }
  const list = document.createElement("ul");
  list.className = "details-types";
  for (const name of names) {
    const item = document.createElement("li");
    item.textContent = formatName(name);
    list.append(item);
  }
  return list;
}

function createAbilities(abilities) {
  const items = (abilities ?? []).filter((a) => isPresent(a.ability?.name));
  if (items.length === 0) {
    return null;
  }
  const list = document.createElement("ul");
  list.className = "details-abilities";
  for (const { ability, is_hidden: hidden } of items) {
    const item = document.createElement("li");
    const name = document.createElement("span");
    name.className = "details-ability";
    name.textContent = formatName(ability.name);
    item.append(name);
    if (hidden) {
      item.append(" (hidden)");
    }
    list.append(item);
  }
  return list;
}

function createStats(stats) {
  const items = (stats ?? []).filter(
    (s) => isPresent(s.stat?.name) && Number.isFinite(s.base_stat)
  );
  if (items.length === 0) {
    return null;
  }
  const section = document.createElement("section");
  section.className = "details-stats";
  const heading = document.createElement("h3");
  heading.textContent = "Stats";
  const dl = document.createElement("dl");
  for (const { stat, base_stat: value } of items) {
    const bar = document.createElement("span");
    bar.className = "stat-bar";
    const fill = document.createElement("span");
    fill.className = "stat-fill";
    fill.style.width = `${Math.min(value / STAT_MAX, 1) * 100}%`;
    bar.append(fill);
    const wrap = document.createElement("span");
    wrap.className = "stat-value";
    const number = document.createElement("span");
    number.textContent = value;
    wrap.append(number, bar);
    addRow(dl, formatName(stat.name), wrap);
  }
  section.append(heading, dl);
  return section;
}

function openDetails(pokemon) {
  const label = formatName(pokemon.name);

  const title = document.createElement("h2");
  title.id = "details-title";
  title.className = "details-title";
  title.textContent = label;
  if (Number.isFinite(pokemon.id)) {
    const id = document.createElement("span");
    id.className = "details-id";
    id.textContent = formatId(pokemon.id);
    title.append(" ", id);
  }

  const media = document.createElement("div");
  media.className = "details-media";
  if (pokemon.image) {
    media.append(createImage(pokemon.image, label).img);
  } else {
    media.append(createPlaceholder());
  }

  const info = document.createElement("dl");
  info.className = "details-info";
  addRow(info, "Types", createTypes(pokemon.types));
  addRow(info, "Height", formatMeasure(pokemon.height, "m"));
  addRow(info, "Weight", formatMeasure(pokemon.weight, "kg"));
  addRow(info, "Base experience", pokemon.baseExperience);
  addRow(info, "Abilities", createAbilities(pokemon.abilities));

  const parts = [title, media];
  if (info.children.length > 0) {
    parts.push(info);
  }
  const stats = createStats(pokemon.stats);
  if (stats) {
    parts.push(stats);
  }
  detailsContent.replaceChildren(...parts);
  lockScroll();
  details.showModal();
  detailsContent.parentElement.scrollTop = 0;
}

// A class, not body:has(), so the lock also works in browsers without :has().
function lockScroll() {
  const root = document.documentElement;
  root.classList.toggle("has-scrollbar", window.innerWidth > root.clientWidth);
  root.classList.add("scroll-locked");
}

// "close" fires for every way of closing: the button, Esc and the backdrop.
details.addEventListener("close", () => {
  document.documentElement.classList.remove("scroll-locked", "has-scrollbar");
});

detailsClose.addEventListener("click", () => details.close());

// The dialog has no padding, so a click on it (not on its body) is a click on the backdrop.
// Both the press and the release must be there: a drag between the body and the
// backdrop (either way) also ends with a click on the dialog, and must not close it.
let pressedOnBackdrop = false;
details.addEventListener("pointerdown", (event) => {
  pressedOnBackdrop = event.target === details;
});
details.addEventListener("pointerup", (event) => {
  if (event.target !== details) {
    pressedOnBackdrop = false;
  }
});
details.addEventListener("click", (event) => {
  if (pressedOnBackdrop && event.target === details) {
    details.close();
  }
  pressedOnBackdrop = false;
});

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
}

async function init() {
  grid.hidden = true;
  grid.setAttribute("aria-busy", "true");
  try {
    const { list, errors } = await loadPokemon();
    if (errors.length > 0) {
      console.error(...errors);
    }
    if (list.length === 0) {
      throw new Error("No Pokémon loaded");
    }
    await renderCards(list);
    searchInput.disabled = false;
    filterCards(searchInput.value);
    if (errors.length > 0) {
      showError(`Could not load ${errors.length} of ${LIMIT} Pokémon.`);
    }
    statusBox.textContent = `Loaded ${list.length} Pokémon.`;
  } catch (err) {
    showError("Could not load Pokémon. Please try again later.");
    statusBox.textContent = "Loading failed.";
    console.error(err);
  } finally {
    loader.hidden = true;
    grid.hidden = false;
    grid.setAttribute("aria-busy", "false");
  }
}

searchInput.addEventListener("input", () => filterCards(searchInput.value));

init();
