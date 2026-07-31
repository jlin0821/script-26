chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "wikipedia",
    title: "wikipedia",
    contexts: ["selection"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  // 1. Guard check: only run if our specific menu item was clicked
  if (info.menuItemId === "wikipedia" && info.selectionText) {
    const query = encodeURIComponent(info.selectionText);
    
    const url1 = `http://en.wikipedia.org/w/index.php?search=${query}`;

    // 2. Open the new window with both tabs
    chrome.windows.create({
      url: [url1]
    });
  }
});