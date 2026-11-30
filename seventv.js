window.sevenTV = (() => {
  "use strict";
  const cache = new Map();
  const query = `query ChatStyle($id: String!) {
    users { userByConnection(platform: TWITCH, platformId: $id) {
      personalEmoteSet { id }
      style {
        activeBadge { name images { url } }
        activePaint { data {
          layers { opacity ty {
            ... on PaintLayerTypeSingleColor { color { hex } }
            ... on PaintLayerTypeImage { images { url } }
            ... on PaintLayerTypeLinearGradient { angle repeating stops { at color { hex } } }
            ... on PaintLayerTypeRadialGradient { shape repeating stops { at color { hex } } }
          } }
          shadows { offsetX offsetY blur color { hex } }
        } }
      }
    } }
  }`;

  async function json(url, options) {
    const response = await fetch(url, { ...options, credentials: "omit", signal: AbortSignal.timeout(6500) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error("7TV HTTP " + response.status);
    return response.json();
  }

  function cached(key, load) {
    const previous = cache.get(key);
    if (previous && previous.until > Date.now()) return previous.result;
    const entry = { until: Date.now() + 300000 };
    entry.result = load().catch(error => {
      entry.until = Date.now() + 30000;
      console.debug("7TV", error.message);
      return null;
    });
    if (!previous && cache.size >= 512) cache.delete(cache.keys().next().value);
    cache.set(key, entry);
    return entry.result;
  }

  function profile(id) {
    if (!/^\d+$/.test(id)) return Promise.resolve(null);
    return cached("user/" + id, async () => {
      const result = await json("https://7tv.io/v4/gql", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, variables: { id: String(id) } })
      });
      if (result?.errors && !result.data?.users) throw new Error(result.errors[0].message);
      return result?.data?.users?.userByConnection;
    });
  }

  function cdn(raw) {
    try {
      const url = new URL(raw, "https://cdn.7tv.app");
      return raw && url.origin === "https://cdn.7tv.app" ? url.href : null;
    } catch { return null; }
  }

  function image(images = []) {
    const urls = images.map(i => cdn(i.url)).filter(Boolean);
    return urls.find(url => url.endsWith("/2x.webp")) || urls.find(url => url.endsWith("/1x.webp")) || urls[0];
  }

  function emoteSet(path, personal = false) {
    return cached(path, async () => {
      const result = await json("https://7tv.io/v3/" + path);
      const entries = result?.emote_set?.emotes || result?.emotes || [];
      const map = new Map();
      for (const entry of entries) {
        const data = entry.data;
        if (personal && !data?.state?.includes("PERSONAL")) continue;
        const host = data?.host;
        const file = host?.files?.find(f => f.name === "2x.webp") || host?.files?.find(f => f.name === "1x.webp");
        const url = file && cdn(host.url + "/" + file.name);
        if (url) map.set(entry.name, { url, overlay: !!((entry.flags & 1) || (data.flags & 256)) });
      }
      return map;
    });
  }

  function color(value) {
    const hex = value?.hex?.replace(/^#/, "");
    return /^(?:[\da-f]{6}|[\da-f]{8})$/i.test(hex) ? "#" + hex : "currentColor";
  }

  function layerFill(ty) {
    if (ty.color) return "linear-gradient(" + color(ty.color) + "," + color(ty.color) + ")";
    if (ty.images) {
      const url = image(ty.images);
      return url ? 'url("' + url + '")' : "";
    }
    if (!ty.stops?.length) return "";
    const args = ty.stops.map(stop => color(stop.color) + " " + (100 * stop.at) + "%");
    const fn = ty.shape ? "radial-gradient" : "linear-gradient";
    args.unshift(ty.shape ? ty.shape.toLowerCase() : ty.angle + "deg");
    return (ty.repeating ? "repeating-" : "") + fn + "(" + args.join(",") + ")";
  }

  async function applyPaint(node, paint) {
    if (!paint?.layers?.length) return;
    const fills = await Promise.all(paint.layers.map(async layer => {
      const fill = layerFill(layer.ty);
      if (!fill || layer.opacity <= 0) return null;
      if (layer.ty.images) {
        const url = image(layer.ty.images);
        const ready = await cached("paint/" + url, () => new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(true);
          img.onerror = () => reject(new Error("Paint image unavailable"));
          img.src = url;
        }));
        if (!ready) return null;
      }
      return layer.opacity < 1
        ? `-webkit-cross-fade(linear-gradient(transparent, transparent), ${fill}, ${layer.opacity})` : fill;
    }));
    const background = fills.reverse().filter(Boolean).join(", ");
    if (!background || !node.isConnected) return;
    node.style.backgroundImage = background;
    if (!node.style.backgroundImage) return;
    node.classList.add("painted");
    node.style.filter = paint.shadows.map(s =>
      "drop-shadow(" + s.offsetX + "px " + s.offsetY + "px " + Math.max(0, s.blur) + "px " + color(s.color) + ")"
    ).join(" ");
  }

  async function decorateIdentity(userId, name, extra) {
    const person = await profile(userId);
    if (!name.isConnected) return;
    const badge = person?.style?.activeBadge;
    const url = badge && image(badge.images);
    if (url) {
      const img = new Image();
      img.alt = img.title = badge.name;
      img.onload = () => extra.append(img);
      img.src = url;
    }
    applyPaint(name, person?.style?.activePaint?.data).catch(error => console.debug("7TV paint", error.message));
    return person;
  }

  async function decorate({ userId, channelId }, name, extra) {
    const global = emoteSet("emote-sets/global");
    const channel = /^\d+$/.test(channelId) ? emoteSet("users/twitch/" + channelId) : null;
    const person = await decorateIdentity(userId, name, extra);
    const id = person?.personalEmoteSet?.id;
    const personal = id && emoteSet("emote-sets/" + encodeURIComponent(id), true);
    return Promise.all([personal, channel, global]);
  }

  async function paintName(node, userId) {
    const user = await profile(userId);
    if (node.isConnected) await applyPaint(node, user?.style?.activePaint?.data);
  }
  return { decorate, decorateIdentity, paintName };
})();
