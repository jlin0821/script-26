chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "image",
    title: "`image",
    contexts: ["selection"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  // 1. Guard check: only run if our specific menu item was clicked
  if (info.menuItemId === "image" && info.selectionText) {
    const query = encodeURIComponent(info.selectionText);
    
    const url1 = `https://www.google.com/search?q=${query}&udm=2`;

    // 2. Open the new window with both tabs
    chrome.windows.create({
      url: [url1]
    });
  }
});