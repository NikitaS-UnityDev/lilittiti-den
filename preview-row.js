(() => {
  "use strict";
  const row = document.querySelector(".row");
  const header = row.querySelector(".header");
  const author = row.querySelector(".author");
  const equipment = row.querySelector(".equipment");
  row.querySelector(".message").append(window.chatIdentity.subscriberMark());
  let previousAccount, previousBadges, previousItem, roleSkin = "white";

  window.renderChatPreview = (viewer, draft, item) => {
    const account = JSON.stringify([viewer.id, viewer.name, viewer.avatar]);
    if (account !== previousAccount) {
      previousAccount = account;
      const name = document.createElement("strong");
      name.className = "name";
      name.textContent = viewer.name;
      author.replaceChildren(window.chatIdentity.avatar(viewer.name, viewer.avatar), name, equipment);
      const extra = document.createElement("span");
      extra.className = "icons seven";
      header.querySelector(".seven").replaceWith(extra);
      if (viewer.id) window.sevenTV.decorateIdentity(viewer.id, name, extra).catch(() => {});
    }
    window.chatIdentity.twitchColor(author.querySelector(".name"), viewer.color);
    const badges = JSON.stringify([viewer.id, viewer.channelId, viewer.twitchBadges, viewer.role, viewer.subscribed]);
    if (badges !== previousBadges) {
      previousBadges = badges;
      const eligible = window.chatIdentity.showTwitch(header, header.querySelector(".twitch"), {
        ...viewer, userId:viewer.id
      });
      roleSkin = eligible ? "blush" : "white";
    }
    if (item?.id !== previousItem) {
      previousItem = item?.id;
      equipment.replaceChildren();
      if (item) equipment.append(window.chatIdentity.badge(item, item.image));
    }
    window.chatAppearance.apply(row, draft, roleSkin);
  };
})();
