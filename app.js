"use strict";
const byId = id => document.getElementById(id);
const {items, rarities} = window.wardrobeCatalog;
const rarityNames = new Map(rarities.map(r => [r.id, r.name]));
const numbers = new Intl.NumberFormat("ru");
let client, user, profile, onlyOwned = false, request = 0;
const status = message => { byId("status").textContent = message; };

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function render() {
  byId("auth").textContent = user ? "Выйти" : "Войти через Twitch";
  byId("refresh").hidden = !user;
  byId("owned").disabled = !profile;
  if (!profile) onlyOwned = false;
  byId("owned").setAttribute("aria-pressed", String(onlyOwned));
  byId("all").setAttribute("aria-pressed", String(!onlyOwned));
  byId("souls").textContent = profile ? numbers.format(BigInt(profile.souls)) : "—";
  const inventory = profile?.inventory || {};
  const collected = items.filter(i => inventory[i.id] > 0).length;
  byId("progress").textContent = profile ? collected + " / " + items.length : "—";
  const cards = document.createDocumentFragment();
  for (const item of items) {
    if (byId("rarity").value && item.rarity !== byId("rarity").value) continue;
    const copies = inventory[item.id] || 0;
    if (onlyOwned && !copies) continue;
    const card = element("li", "card", "");
    card.dataset.rarity = item.rarity;
    card.append(element("span", "rarity", rarityNames.get(item.rarity)));
    if (item.image) {
      const img = document.createElement("img");
      img.src = item.image;
      img.alt = "";
      img.loading = "lazy";
      card.append(img);
    }
    card.append(element("h2", "", item.name));
    const detail = profile ? (copies ? " · В коллекции ×" + copies : " · Ещё не выпал") : "";
    card.append(element("span", "meta", "#" + item.id + detail));
    cards.append(card);
  }
  byId("empty").hidden = cards.childElementCount > 0;
  byId("empty").textContent = collected ? "Предметов этой редкости пока нет." : "Коллекция пока пуста. Предметы выпадают по команде !гача.";
  byId("items").replaceChildren(cards);
}

async function loadProfile() {
  const current = ++request;
  if (!user) return;
  byId("refresh").disabled = true;
  status("Загружаем гардероб…");
  try {
    const { data, error } = await client.rpc("my_wardrobe");
    if (current !== request) return;
    if (error) throw error;
    profile = data;
    status(data ? "Данные бота от " + new Date(data.updated_at).toLocaleString("ru") :
      "Бот ещё не передал данные этого аккаунта. После !отметка или !гача обнови профиль через минуту.");
  } catch {
    if (current === request) status("Не удалось загрузить профиль. Попробуй обновить его ещё раз.");
  } finally {
    if (current === request) {
      byId("refresh").disabled = false;
      render();
    }
  }
}

for (const r of rarities) byId("rarity").add(new Option(r.name, r.id));
byId("rarity").onchange = render;
byId("all").onclick = () => { onlyOwned = false; render(); };
byId("owned").onclick = () => { onlyOwned = true; render(); };
byId("refresh").onclick = loadProfile;
render();

const {url, publishableKey} = window.wardrobeConfig;
if (!url || !publishableKey) {
  status("Открыт каталог. Вход и личная коллекция появятся после подключения Supabase.");
  byId("auth").disabled = true;
} else {
  client = window.supabase.createClient(url, publishableKey, {auth: {flowType: "pkce"}});
  client.auth.onAuthStateChange((event, session) => {
    const nextUser = session?.user || null;
    if (event !== "INITIAL_SESSION" && nextUser?.id === user?.id) return;
    ++request;
    user = nextUser;
    profile = null;
    render();
    if (user) setTimeout(loadProfile, 0);
    else status("Войди через Twitch, чтобы увидеть свой баланс и выпавшие предметы.");
  });
  byId("auth").onclick = async () => {
    byId("auth").disabled = true;
    try {
      const result = user ? await client.auth.signOut({scope: "local"}) :
        await client.auth.signInWithOAuth({provider: "twitch", options: {
          redirectTo: new URL("./", location.href).href
        }});
      if (result.error) throw result.error;
    } catch {
      status("Не удалось выполнить запрос к Twitch. Проверь подключение и попробуй снова.");
    } finally {
      byId("auth").disabled = false;
    }
  };
}
