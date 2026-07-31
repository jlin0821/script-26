chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "forumboard",
    title: "forumboard",
    contexts: ["selection"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  // 1. Guard check: only run if our specific menu item was clicked
  if (info.menuItemId === "forumboard" && info.selectionText) {
    const query = encodeURIComponent(info.selectionText);
    
    const url1 = `https://boardreader.com/s/${query}`;

    // 2. Open the new window with both tabs
    chrome.windows.create({
      url: [url1]
    });
  }
});