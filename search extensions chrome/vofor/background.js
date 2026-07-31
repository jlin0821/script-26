// 1. Just add or remove lines here to change your tabs!
const EXTENSION_CONFIG = [
  { name: "Google Translate", url: "https://translate.google.com/?sl=auto&tl=en&text=" },
  { name: "Forvo",      url: "https://forvo.com/word/" }
];

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "v",
    title: "v",
    contexts: ["selection"]
  });
});

// 2. Added ', tab' here just in case you ever need it later
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "v" && info.selectionText) {
    const query = encodeURIComponent(info.selectionText);
    
    // 3. This dynamically creates the array of URLs for the window
    const urls = EXTENSION_CONFIG.map(site => `${site.url}${query}${site.suffix || ""}`);

    chrome.windows.create({ 
      url: urls 
    });
  }
});
