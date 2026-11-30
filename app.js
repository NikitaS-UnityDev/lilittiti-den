"use strict";
const byId = id => document.getElementById(id);
const {items, rarities} = window.wardrobeCatalog;
const rarityNames = new Map(rarities.map(r => [r.id, r.name]));
const numbers = new Intl.NumberFormat("ru");
let client, user, profile, request = 0;
let profileBusy = false, refreshAfter = 0, refreshTimer;
const refreshCooldownMs = 10000;
const defaults = () => ({badge:null, avatar:"default", bubble:"default"});
let draft = defaults(), loaded = false, saving = false;
let previewIdentity = {}, previewToken = null, previewReadAt = 0, previewVersion = 0;
function twitchAccount() {
  const identity = user?.identities?.find(i => i.provider === "twitch");
  const meta = identity?.identity_data || user?.user_metadata || {};
  return {id:meta.sub || meta.provider_id || identity?.id, name:meta.preferred_username || meta.nickname ||
    meta.name || meta.full_name || "Зритель", avatar:meta.picture || meta.avatar_url};
}
function updatePreview() {
  const frame = byId("preview").contentDocument?.defaultView;
  if (!frame?.renderChatPreview) return;
  const account = twitchAccount();
  frame.renderChatPreview({...account, ...previewIdentity, name:previewIdentity.name || account.name,
    avatar:previewIdentity.avatar || account.avatar, channelId:window.wardrobeConfig.channelId},
    draft, items.find(i => i.id === draft.badge));
}
async function loadPreviewIdentity() {
  const account = twitchAccount();
  if (!user || !account.id || Date.now() - previewReadAt < 10000) return;
  const version = ++previewVersion;
  previewReadAt = Date.now();
  try {
    const state = await window.twitchPreview.read(account.id, previewToken);
    if (version !== previewVersion) return;
    previewIdentity = state;
    byId("channelBadges").hidden = !!state.canRead;
    let notice = "";
    if (state.canRead && !state.inChannel) notice = "Канальные бейджи временно недоступны. Попробуй обновить профиль.";
    else if (state.twitchBadges.some(b => !b.imageUrl)) notice = "Часть значков Twitch пока не загрузилась.";
    byId("previewStatus").textContent = notice;
    updatePreview();
  } catch {
    if (version !== previewVersion) return;
    byId("previewStatus").textContent = "Не удалось обновить оформление Twitch.";
    byId("channelBadges").hidden = !!previewIdentity.canRead;
  }
}
byId("preview").addEventListener("load",updatePreview);
const status = message => { byId("status").textContent = message; };

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function render() {
  const twitch = user?.identities?.find(identity => identity.provider === "twitch")?.identity_data;
  const metadata = twitch || user?.user_metadata;
  const login = metadata?.name || metadata?.preferred_username || metadata?.full_name || metadata?.nickname;
  byId("identity").hidden = !user;
  byId("identity").textContent = user ? (login ? "Вход через Twitch · " + login : "Вход через Twitch") : "";
  byId("auth").textContent = user ? "Выйти" : "Войти через Twitch";
  byId("refresh").hidden = !user;
  byId("save").disabled = !user || !loaded || saving;
  byId("badgeActions").hidden = !user;
  byId("avatarFrame").value = draft.avatar;
  byId("messageFrame").value = draft.bubble;
  updatePreview();
  byId("souls").textContent = profile?.souls != null ? numbers.format(BigInt(profile.souls)) : "—";
  const inventory = profile?.inventory || {};
  const collected = items.filter(i => inventory[i.id] > 0).length;
  byId("progress").textContent = profile ? collected + " / " + items.length : "—";
  const cards = document.createDocumentFragment();
  const ordered = user && !profile ? [] : [...items].sort((a, b) => Number(inventory[b.id] > 0) - Number(inventory[a.id] > 0));
  for (const item of ordered) {
    if (byId("rarity").value && item.rarity !== byId("rarity").value) continue;
    const copies = inventory[item.id] || 0;
    const card = element("li", "card", "");
    card.dataset.rarity = item.rarity;
    card.append(element("span", "rarity", rarityNames.get(item.rarity)));
    if (!copies) {
      card.classList.add("locked");
      const lock = element("span", "lock", "🔒");
      lock.setAttribute("aria-hidden", "true");
      card.append(lock, element("h2", "", user ? "Не разблокировано" : "Скрытый предмет"));
      cards.append(card);
      continue;
    }
    if (item.image) {
      const img = document.createElement("img");
      img.src = item.image;
      img.alt = "";
      img.loading = "lazy";
      card.append(img);
    }
    card.append(element("h2", "", item.name));
    card.append(element("span", "meta", "#" + item.id + " · В коллекции ×" + copies));
    const wear = element("button", "", item.id === draft.badge ? "Выбрано" : "Примерить");
    wear.setAttribute("aria-pressed", String(item.id === draft.badge));
    wear.onclick = () => choose("badge",item.id);
    card.append(wear);
    cards.append(card);
  }
  byId("items").replaceChildren(cards);
}

async function loadProfile() {
  if (!user || profileBusy || Date.now() < refreshAfter) return;
  const current = ++request;
  profileBusy = true;
  byId("refresh").disabled = true;
  status("Загружаем гардероб…");
  try {
    const { data, error } = await client.rpc("my_wardrobe");
    if (current !== request) return;
    if (error) throw error;
    profile = data || { souls: null, inventory: {} };
    status(data ? "Данные бота от " + new Date(data.updated_at).toLocaleString("ru") :
      "Бот ещё не передал данные этого аккаунта. После первой награды в чате подожди 10 секунд и обнови профиль.");
  } catch {
    if (current === request) status("Не удалось загрузить профиль. Попробуй обновить его ещё раз.");
  } finally {
    if (current === request) {
      profileBusy = false;
      refreshAfter = Date.now() + refreshCooldownMs;
      refreshTimer = setTimeout(() => { byId("refresh").disabled = false; }, refreshCooldownMs);
      render();
    }
  }
}

for (const r of rarities) byId("rarity").add(new Option(r.name, r.id));
byId("rarity").onchange = render;
function choose(key,value) {
  draft[key] = value;
  byId("saved").textContent = user ? "Есть несохранённые изменения" : "Войди через Twitch для сохранения.";
  render();
}
for (const tab of document.querySelectorAll("[data-panel]")) tab.onclick = () => {
  for (const other of document.querySelectorAll("[data-panel]")) {
    byId(other.dataset.panel).hidden = other !== tab;
    other.setAttribute("aria-pressed",String(other === tab));
  }
  byId("filter").hidden = tab.dataset.panel !== "wardrobe";
};
byId("chatBadge").onclick = () => choose("badge",null);
byId("clearBadge").onclick = () => choose("badge","");
byId("avatarFrame").onchange = event => choose("avatar",event.target.value);
byId("messageFrame").onchange = event => choose("bubble",event.target.value);
byId("save").onclick = async () => {
  const owner = user;
  const selection = {...draft};
  saving = true; render();
  try {
    const {error} = await client.rpc("save_chat_appearance",selection);
    if (error) throw error;
    if (owner === user && JSON.stringify(draft) === JSON.stringify(selection)) byId("saved").textContent = "Оформление сохранено";
  } catch {
    if (owner === user) byId("saved").textContent = "Не удалось сохранить оформление. Проверь доступность предмета и попробуй ещё раз.";
  } finally { if (owner === user) { saving = false; render(); } }
};
async function loadAppearance(owner) {
  const id = owner.identities?.find(i=>i.provider==="twitch")?.identity_data?.sub || owner.user_metadata?.sub;
  try {
    if (!id) throw new Error("Missing Twitch identity");
    const value = await window.chatAppearance.read(id);
    if (user !== owner) return;
    draft = {...defaults(),...value};
    loaded = true;
    byId("saved").textContent = "";
    render();
  } catch {
    if (user === owner) byId("saved").textContent = "Оформление недоступно. Обнови профиль после подключения базы.";
  }
}
byId("refresh").onclick = () => { loadProfile(); loadPreviewIdentity(); if (user && !loaded) loadAppearance(user); };
render();

const {url, publishableKey} = window.wardrobeConfig;
if (!url || !publishableKey) {
  status("Открыт каталог. Вход и личная коллекция появятся после подключения Supabase.");
  byId("auth").disabled = true;
} else {
  client = window.supabase.createClient(url, publishableKey, {auth: {flowType: "pkce"}});
  client.auth.onAuthStateChange((event, session) => {
    const nextUser = session?.user || null;
    if (user !== undefined && nextUser?.id === user?.id) {
      if (session?.provider_token && previewToken !== session.provider_token) {
        previewToken = session.provider_token; previewReadAt = 0;
        loadPreviewIdentity();
      }
      return;
    }
    ++previewVersion;
    previewToken = session?.provider_token || null; previewReadAt = 0; previewIdentity = {};
    byId("channelBadges").hidden = true;
    byId("previewStatus").textContent = "";
    ++request;
    clearTimeout(refreshTimer);
    profileBusy = false; refreshAfter = 0;
    user = nextUser;
    profile = null;
    draft = defaults(); loaded = false; saving = false;
    byId("saved").textContent = "";
    render();
    if (user) { setTimeout(loadProfile, 0); loadAppearance(user); loadPreviewIdentity(); }
    else status("Войди через Twitch, чтобы увидеть свой баланс и выпавшие предметы.");
  });
  function signIn() {
    return client.auth.signInWithOAuth({provider:"twitch", options:{
      scopes:"chat:read", redirectTo:new URL("./", location.href).href
    }});
  }
  byId("channelBadges").onclick = async () => {
    try {
      const {error} = await signIn();
      if (error) throw error;
    } catch { byId("previewStatus").textContent = "Не удалось открыть Twitch."; }
  };
  byId("auth").onclick = async () => {
    byId("auth").disabled = true;
    try {
      const result = user ? await client.auth.signOut({scope: "local"}) :
        await signIn();
      if (result.error) throw result.error;
    } catch {
      status("Не удалось выполнить запрос к Twitch. Проверь подключение и попробуй снова.");
    } finally {
      byId("auth").disabled = false;
    }
  };
}
