chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "1voiceBuffer",
    title: "1voiceBuffer (Queue)",
    contexts: ["selection"]
  });
});

chrome.commands.onCommand.addListener((command) => {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs[0]?.id) return;

    if (command === "run-voice-buffer") {
      chrome.scripting.executeScript({
        target: { tabId: tabs[0].id },
        func: speakLogicQueue
      });
    } 
    else if (command === "restart-voice") {
      chrome.scripting.executeScript({
        target: { tabId: tabs[0].id },
        func: speakLogicRestart
      });
    }
    else if (command === "stop-all") {
      chrome.scripting.executeScript({
        target: { tabId: tabs[0].id },
        func: () => { window.speechSynthesis.cancel(); }
      });
    }
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "1voiceBuffer") {
    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: speakLogicQueue
    });
  }
});

// --- SHARED INJECTABLE FUNCTIONS ---

function speakLogicQueue() {
  const synth = window.speechSynthesis;
  const text = window.getSelection().toString().trim().replace(/[\s\r\n\u2000-\u206F\u2E00-\u2E7F\\'!"#&()*+,\-./:;<=>[\]^_{|}~`]+/g,' ').trim();
  if (text) {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 10;
    synth.speak(u); // Just adds to the end of the line
  }
}

function speakLogicRestart() {
  const synth = window.speechSynthesis;
  const text = window.getSelection().toString().trim().replace(/[\s\r\n\u2000-\u206F\u2E00-\u2E7F\\'!"#&()*+,\-./:;<=>[\]^_{|}~`]+/g,' ').trim();
  synth.cancel(); // Clears everything first
  if (text) {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 10;
    synth.speak(u); // Starts fresh
  }
}