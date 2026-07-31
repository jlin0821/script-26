chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "youtube",
    title: "youtube",
    contexts: ["selection"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  // 1. Guard check: only run if our specific menu item was clicked
  if (info.menuItemId === "youtube" && info.selectionText) {
    const query = encodeURIComponent(info.selectionText);
    
    const url1 = `http://www.youtube.com/results?search_query=${query}`;

    // 2. Open the new window with both tabs
    chrome.windows.create({
      url: [url1]
    });
  }
});