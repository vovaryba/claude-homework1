const API = "https://pokeapi.co/api/v2";
const LIMIT = 20;
const TIMEOUT_MS = 10000;

const loader = document.getElementById("loader");
const errorBox = document.getElementById("error");
const grid = document.getElementById("grid");
const statusBox = document.getElementById("status");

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

init();
