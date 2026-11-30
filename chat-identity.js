window.chatIdentity = (() => {
  "use strict";
  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function twitchColor(node, color) {
    if (!/^#[\da-f]{6}$/i.test(color)) {
      node.style.removeProperty("color");
      node.classList.remove("pale-ink");
      return;
    }
    node.style.color = color;
    // Give pale Twitch colors a backing while keeping the viewer's chosen ink.
    const [r, g, b] = color.slice(1).match(/../g).map(pair => {
      const s = parseInt(pair, 16) / 255;
      return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
    });
    node.classList.toggle("pale-ink", .2126 * r + .7152 * g + .0722 * b > .18);
  }

  function avatar(name, url) {
    const node = element("span", "avatar", Array.from(name.trim())[0]);
    if (typeof url === "string" && /^https:\/\//i.test(url)) {
      const img = new Image();
      img.alt = "";
      img.onload = () => node.append(img);
      img.src = url;
    }
    return node;
  }

  function badge(item, imageUrl) {
    const node = element("span", "badge");
    const rarity = window.wardrobeCatalog?.rarities.find(r => r.id === item.rarity)?.name;
    node.title = rarity ? item.name + " · " + rarity : item.name;
    node.setAttribute("aria-label", node.title);
    node.setAttribute("role", "img");
    node.dataset.rarity = item.rarity;
    const icon = element("span", "icon", /чул|носк|гольф/i.test(item.name) ? "🧦" : "🩲");
    node.append(icon);
    if (typeof imageUrl === "string" && imageUrl) {
      const img = new Image();
      img.alt = "";
      img.onload = () => icon.replaceWith(img);
      img.src = imageUrl;
    }
    return node;
  }

  function subscriberMark() {
    const mark = element("span", "subscriber-mark");
    mark.setAttribute("role", "img");
    return mark;
  }

  function badgeList(raw) {
    if (Array.isArray(raw)) return raw;
    if (typeof raw === "string") {
      try {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) return list;
      } catch { /* Older events may omit structured badge data. */ }
    }
    return [];
  }
  function showTwitch(header, icons, data) {
    const badges = badgeList(data.twitchBadges);
    const names = new Set();
    icons.replaceChildren();
    for (const b of badges) {
      if (!b) continue;
      const name = b.name || b.Name || b.setId || b.SetId || "";
      const url = b.imageUrl || b.ImageUrl || b.image_url || b.imageUrl2x;
      names.add(String(name).toLowerCase());
      if (!/^https:\/\//i.test(url)) continue;
      const img = new Image();
      img.alt = img.title = b.title || name;
      img.onerror = () => img.remove();
      img.src = url;
      icons.append(img);
    }
    const rank = Number(data.role);
    const subscribed = String(data.subscribed).toLowerCase() === "true" ||
      names.has("subscriber") || names.has("founder");
    let role = "viewer";
    if (rank === 4 || names.has("broadcaster") || (data.userId && data.userId === data.channelId)) role = "broadcaster";
    else if (rank === 3 || names.has("moderator")) role = "moderator";
    else if (rank === 2 || names.has("vip")) role = "vip";
    else if (subscribed) role = "subscriber";
    header.dataset.role = role;
    const member = subscribed || role === "broadcaster";
    const row = header.closest(".row");
    row.classList.toggle("channel-member", member);
    const mark = row.querySelector(".subscriber-mark");
    mark.title = role === "broadcaster" ? "Владелец канала Twitch" : "Подписчик Twitch";
    mark.setAttribute("aria-label", mark.title);
    return member;
  }

  return { twitchColor, avatar, badge, showTwitch, subscriberMark };
})();
