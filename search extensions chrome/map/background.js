chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "map",
    title: "2map",
    contexts: ["selection"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  // 1. Guard check: only run if our specific menu item was clicked
  if (info.menuItemId === "map" && info.selectionText) {
    const query = encodeURIComponent(info.selectionText);
    
    const url1 = `https://www.google.com/maps/search/${query}`;

    // 2. Open the new window with both tabs
    chrome.windows.create({
      url: [url1]
    });
  }
});