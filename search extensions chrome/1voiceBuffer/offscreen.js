chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'get-clipboard') {
    const input = document.createElement('textarea');
    document.body.appendChild(input);
    input.focus();
    document.execCommand('paste');
    const val = input.value;
    input.remove();
    sendResponse(val);
  }
  return true;
});