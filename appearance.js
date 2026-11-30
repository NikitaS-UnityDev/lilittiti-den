window.chatAppearance = {
  apply(row, style, roleSkin) {
    row.dataset.avatarFrame = style?.avatar || "default";
    row.dataset.variant = ["white","blush","pink"].includes(style?.bubble) && !row.classList.contains("system")
      ? style.bubble : roleSkin;
  },
  async read(viewer) {
    const {url,publishableKey} = window.wardrobeConfig;
    const response = await fetch(url + "/rest/v1/rpc/chat_appearance", {
      method: "POST", headers: {apikey:publishableKey,"Content-Type":"application/json"},
      body: JSON.stringify({viewer}), signal: AbortSignal.timeout(6000)
    });
    if (!response.ok) throw new Error("Chat appearance: " + response.status);
    return response.json();
  }
};
