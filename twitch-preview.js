window.twitchPreview = (() => {
  "use strict";
  const {channelLogin, channelId} = window.wardrobeConfig;
  const catalogs = new Map();
  async function json(url, headers) {
    const response = await fetch(url, {headers, credentials:"omit", redirect:"error", signal:AbortSignal.timeout(6500)});
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  }

  function catalog(url, headers) {
    const cached = catalogs.get(url);
    if (!cached || cached.until < Date.now()) {
      const result = json(url, headers).then(body => body.data || body).catch(() => {
        catalogs.delete(url);
        return [];
      });
      catalogs.set(url, {result, until:Date.now() + 3600000});
    }
    return catalogs.get(url).result;
  }

  async function images(badges, headers) {
    if (!badges.length) return [];
    const helix = "https://api.twitch.tv/helix/chat/badges";
    const [global, channel] = await Promise.all([
      headers ? catalog(helix + "/global", headers) : catalog("https://api.ivr.fi/v2/twitch/badges/global"),
      headers ? catalog(helix + "?broadcaster_id=" + channelId, headers) : []
    ]);
    return badges.map(({set, version, title}) => {
      const find = list => list.find(b => b.set_id === set)?.versions.find(v => v.id === version);
      const item = find(channel) || find(global);
      return {name:set, title:item?.title || title || set, imageUrl:item?.image_url_2x};
    });
  }

  // USERSTATE is sent on JOIN. Close immediately after reading our own channel metadata.
  function channelState(token, login) {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket("wss://irc-ws.chat.twitch.tv:443");
      const timeout = setTimeout(() => finish(null), 8000);
      function finish(state) {
        clearTimeout(timeout);
        socket.onclose = socket.onerror = socket.onmessage = socket.onopen = null;
        socket.close();
        if (state) resolve(state);
        else reject(new Error("Channel badges unavailable"));
      }
      socket.onclose = socket.onerror = () => finish(null);
      socket.onopen = () => {
        socket.send("CAP REQ :twitch.tv/tags twitch.tv/commands\r\n");
        socket.send("PASS oauth:" + token + "\r\n");
        socket.send("NICK " + login + "\r\n");
      };
      socket.onmessage = event => {
        for (const line of event.data.split("\r\n")) {
          if (line.startsWith("PING ")) socket.send("PONG " + line.slice(5) + "\r\n");
          if (/^:\S+ 001 /.test(line)) socket.send("JOIN #" + channelLogin + "\r\n");
          const match = /^@([^ ]+) :\S+ USERSTATE #(\w+)$/i.exec(line);
          if (!match || match[2].toLowerCase() !== channelLogin) continue;
          const tags = Object.fromEntries(match[1].split(";").map(tag => tag.split("=")));
          const badges = (tags.badges || "").split(",").filter(Boolean).map(entry => {
            const [set, version] = entry.split("/");
            return {set, version};
          });
          finish({name:tags["display-name"], color:tags.color, subscribed:tags.subscriber === "1",
            role:tags.mod === "1" ? 3 : 0, badges});
          return;
        }
      };
    });
  }

  async function read(id, token) {
    if (!/^\d+$/.test(id)) throw new Error("Missing Twitch ID");
    let canRead = false;
    if (token) {
      const auth = await json("https://id.twitch.tv/oauth2/validate", {Authorization:"OAuth " + token}).catch(() => null);
      canRead = auth?.user_id === id && auth.scopes?.includes("chat:read") && /^[a-z0-9_]+$/.test(auth.login);
      if (canRead) {
        const state = await channelState(token, auth.login).catch(() => null);
        if (state) {
          const headers = {Authorization:"Bearer " + token, "Client-Id":auth.client_id};
          return {...state, twitchBadges:await images(state.badges, headers), canRead, inChannel:true};
        }
      }
    }
    const [viewer] = await json("https://api.ivr.fi/v2/twitch/user?id=" + id);
    if (viewer?.id !== id) throw new Error("Twitch profile unavailable");
    const badges = (viewer.badges || []).map(b => ({set:b.setID, version:b.version, title:b.title}));
    return {name:viewer.displayName, color:viewer.chatColor, avatar:viewer.logo,
      twitchBadges:await images(badges), canRead, inChannel:false};
  }
  return {read};
})();
