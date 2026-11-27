chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "openLinkCustom",
    title: "qOpen via google Chrome",
    contexts: ["link"]
  });
});

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === "openLinkCustom" && info.linkUrl) {
    chrome.runtime.sendNativeMessage(
      'com.my_app.open_chrome', 
      { url: info.linkUrl }
    );
  }
});