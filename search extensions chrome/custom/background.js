// 1. THIS MUST BE AT THE TOP LEVEL (NOT INSIDE ANYTHING ELSE)
chrome.action.onClicked.addListener(() => {
  chrome.runtime.openOptionsPage();
});

// 2. Setup the context menu on install
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "custom",
    title: "get",
    contexts: ["selection"]
  });
});

// 3. Handle the right-click menu clicks
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "custom" && info.selectionText) {
    const query = encodeURIComponent(info.selectionText);
    const data = await chrome.storage.sync.get({ customUrls: [] });

    const normalUrls = [];
    const incognitoUrls = [];

    data.customUrls.forEach(site => {
      const urlTemplate = typeof site === 'string' ? site : site.url;
      const isIncognito = typeof site === 'string' ? false : site.incognito;

      if (urlTemplate) {
        const formattedUrl = urlTemplate.replace("%s", query);
        if (isIncognito) {
          incognitoUrls.push(formattedUrl);
        } else {
          normalUrls.push(formattedUrl);
        }
      }
    });

    if (normalUrls.length > 0) {
      chrome.windows.create({ url: normalUrls, incognito: false });
    }

    if (incognitoUrls.length > 0) {
      chrome.windows.create({ url: incognitoUrls, incognito: true });
    }
  }
});
