const outputBox = document.getElementById("output");
const msg = document.getElementById("msg");

// 1. Load the text from storage
chrome.storage.local.get("lastResult", (data) => {
  if (data.lastResult) {
    outputBox.value = data.lastResult;
  }
});

