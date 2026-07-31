chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "2voiceStop",
    title: "2voiceStop",
    contexts: ["selection"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "2voiceStop") {
    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: greekSpeechLogic
    });
  }
});

// This function is injected into the webpage
function greekSpeechLogic() {
  const synth = window.speechSynthesis;

  // Toggle Logic: If it's already talking, stop it and exit
  if (synth.speaking) {
    synth.cancel();
    return;
  }

  let selectedText = window.getSelection().toString().trim();
  
  const greekToLatinMap = {
    'Α': 'A', 'α': 'a', 'Β': 'B', 'β': 'b', 'Γ': 'G', 'γ': 'g', 'Δ': 'D', 'δ': 'd',
    'Ε': 'E', 'ε': 'e', 'Ζ': 'Z', 'ζ': 'z', 'Η': 'E', 'η': 'e', 'Θ': 'Th', 'θ': 'th',
    'Ι': 'I', 'ι': 'i', 'Κ': 'K', 'κ': 'k', 'Λ': 'L', 'λ': 'l', 'Μ': 'M', 'μ': 'm',
    'Ν': 'N', 'ν': 'n', 'Ξ': 'X', 'ξ': 'x', 'Ο': 'O', 'ο': 'o', 'Π': 'P', 'π': 'p',
    'Ρ': 'R', 'ρ': 'r', 'Σ': 'S', 'σ': 's', 'ς': 's', 'Τ': 'T', 'τ': 't', 'Υ': 'Y',
    'υ': 'y', 'Φ': 'Ph', 'φ': 'ph', 'Χ': 'Ch', 'χ': 'ch', 'Ψ': 'Ps', 'ψ': 'ps', 'Ω': 'O', 'ω': 'o'
  };

  // Clean symbols and numbers
  selectedText = selectedText.replace(/[\d\s\r\n\u2000-\u206F\u2E00-\u2E7F\\'!"#&()*+,\-./:;<=>[\]^_{|}~%60]+/g, ' ');

  // Replace Greek characters with Latin equivalents
  for (const greek in greekToLatinMap) {
    selectedText = selectedText.replace(new RegExp(greek, 'g'), greekToLatinMap[greek]);
  }

  if (selectedText.trim()) {
    const utterance = new SpeechSynthesisUtterance(selectedText);
    utterance.rate = 10; // Extreme speed
    synth.speak(utterance);
  }
}