// --- 1. Create the Context Menu on Install ---
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "4VoiceMoreFreqentWords", // This ID must match the listener below
    title: "4VoiceMoreFreqentWords",
    contexts: ["selection"]
  });
});

// --- 2. Handle Context Menu Clicks ---
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "4VoiceMoreFreqentWords") {
    executeAnalysis(tab.id);
  }
});

// --- 3. Handle Keyboard Shortcut ---
chrome.commands.onCommand.addListener((command) => {
  if (command === "run-MoreFreqentWords") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) executeAnalysis(tabs[0].id);
    });
  }
});

function executeAnalysis(tabId) {
  chrome.scripting.executeScript({
    target: { tabId: tabId },
    func: speakFrequentWords
  });
}

function speakFrequentWords() {
  const synth = window.speechSynthesis;
  let selectedText = window.getSelection().toString().trim();
  
  // Clean text
  selectedText = selectedText.replace(/[\s\r\n\d\u2000-\u206F\u2E00-\u2E7F\\'!"#&()*+,\-./:;<=>[\]^_{|}~%60]+/g, ' ');

  if (selectedText) {
    const wordFreq = {};
    const words = selectedText.toLowerCase().split(/\s+/).filter(word => word.length > 4);
    
    words.forEach(word => {
      wordFreq[word] = (wordFreq[word] || 0) + 1;
    });

    const filteredWords = Object.keys(wordFreq).filter(word => wordFreq[word] >= 4 && wordFreq[word] <= 6);

    if (filteredWords.length > 0) {
      // LOGGING AND STORAGE
      const resultText = filteredWords.join(' ');
      console.log(resultText); 
      window.lastSpeechResults = filteredWords;

      // SPEECH (Rate 10)
      const utterance = new SpeechSynthesisUtterance(resultText);
      utterance.rate = 10; 
      synth.speak(utterance);
    } else {
      console.log("No words found with frequency between 4-6.");
    }
  }
}