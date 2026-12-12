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
        name: pokemon.name,
        image:
          pokemon.sprites.other?.["official-artwork"]?.front_default ??
          pokemon.sprites.front_default,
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
  for (const { name, image } of list) {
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
    title.textContent = label;

    card.append(title);
    fragment.append(card);
  }
  grid.append(fragment);
  return Promise.all(imagesReady);
}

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
