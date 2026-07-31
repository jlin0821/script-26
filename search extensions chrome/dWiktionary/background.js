const SEARCH_CONFIG = [
  { name: "Wiktionary", url: "https://en.m.wiktionary.org/w/index.php?search=" },
  { name: "Etymology",  url: "https://www.google.com/search?q=", suffix: "+etymology+respond+in+English&udm=50" },
//  { name: "Forvo",      url: "https://forvo.com/word/" } 
]; 

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "dWiktionary",
    title: "dWiktionary",
    contexts: ["selection"]
  });
});

// Added 'tab' as the second argument here
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "dWiktionary" && info.selectionText) {
    const query = encodeURIComponent(info.selectionText);
    
    const urls = SEARCH_CONFIG.map(site => `${site.url}${query}${site.suffix || ""}`);

    // Check if the source tab is incognito, default to false if undefined
    const isIncognito = tab ? tab.incognito : false;

    chrome.windows.create({ 
      url: urls,
      incognito: isIncognito // This enforces the matching incognito state
    });
  }
});