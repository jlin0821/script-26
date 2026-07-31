// 1. Setup the Context Menu on Install
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "3VoiceLongWords",
    title: "3VoiceLongWords",
    contexts: ["selection"]
  });
});

// 2. Listener for Keyboard Shortcuts
chrome.commands.onCommand.addListener((command) => {
  if (command === "run-long-words") {
    // Alt+W: Process and speak
    handleExecution(); 
  } else if (command === "open-editor") {
    // Alt+G: Just open the window
    openEditorWindow();
  }
});

// 3. Listener for Right-Click Menu
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "3VoiceLongWords") {
    handleExecution(tab);
  }
});

// Helper: Logic Execution
async function handleExecution(targetTab) {
  let tab = targetTab;
  if (!tab) {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tab = activeTab;
  }

  if (tab?.id) {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: runKeywordLogic
    });

    const resultText = results[0].result;
    if (resultText) {
      // Saves the plain string so the Editor (Alt+G) can see it
      chrome.storage.local.set({ lastResult: resultText });
      console.log("Processed and Saved:", resultText);
    }
  }
}

// Helper: Window Opener
function openEditorWindow() {
  chrome.windows.create({
    url: 'editor.html',
    type: 'popup',
    width: 500,
    height: 400
  });
}

// 4. The Processing Logic (Runs in the webpage)
function runKeywordLogic() {
  const synth = window.speechSynthesis;
  let selectedText = window.getSelection().toString().trim();
  const ignoreWords = ['navigation', 'comments', 'comment', 'contentaccessibility', 'accessibility', 'feedback', 'shopping', 'content', 'locallocal', 'newsletter', 'advertise', 'archive', 'subscribe', 'subscriptions', 'filters', 'results' , 'personalized' , 'without' , 'personalization' , 'address' , 'helphow' , 'workssend' , 'feedbackprivacyterms', 'transcript', 'stories' , 'powered' , 'newspack', 'assignments' , 'instagram' , 'youtube' , 'linkedin' , 'mastodon' , 'managing' , 'columnist', 'copyright', 'newsletters' , 'membership' , 'communications' , 'privacy'];

  if (selectedText) {
    const cleanText = selectedText.replace(/[\d:]+\s*minutes?,?\s*|\d+\s*seconds?/gi, '')
     .replace(/[\s\r\n\d\u2000-\u206F\u2E00-\u2E7F\\'!"#&()*+,\-./:;<=>[\]^_{|}~%60]+/g,' ');
    const wordFreq = {};
    
    // New Regex to catch 3 or more repeated characters
    const excessiveRegex = /(.)\1{2,}/i;

    const words = cleanText.toLowerCase().split(/\s+/).filter(word => {
      return word.length > 6 && 
             !word.startsWith('@') && 
             !ignoreWords.includes(word) &&
             !excessiveRegex.test(word); // Filters out "whaaaaaat"
    });
    
    words.forEach(word => { if (word) wordFreq[word] = (wordFreq[word] || 0) + 1; });
    const filteredWords = Object.keys(wordFreq).filter(word => wordFreq[word] >= 1 && wordFreq[word] <= 3);
    const resultText = filteredWords.join(' ');

    if (filteredWords.length > 0) {
      const utterance = new SpeechSynthesisUtterance(resultText);
      utterance.rate = 10;
      synth.speak(utterance);
    }
    return resultText;
  }
  return null;
}