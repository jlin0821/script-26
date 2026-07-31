chrome.commands.onCommand.addListener((command) => {
  const currentId = chrome.windows.WINDOW_ID_CURRENT;

  if (command === "toggle-max") {
    chrome.windows.get(currentId, (win) => {
      let newState;
      if (win.state === "fullscreen") {
        newState = "normal";
      } else {
        newState = (win.state === "maximized") ? "normal" : "maximized";
      }
      chrome.windows.update(currentId, { state: newState });
    });
  } else if (command === "minimize-window") {
    chrome.windows.update(currentId, { state: "minimized" });
  } else if (command === "toggle-full-screen") {
    chrome.windows.get(currentId, (win) => {
      let newState = (win.state === "fullscreen") ? "normal" : "fullscreen";
      chrome.windows.update(currentId, { state: newState });
    });
  } else if (command === "toggle-dark-mode") {
    // Get the currently active tab to inject the bookmarklet logic
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs[0]) return;

      chrome.scripting.executeScript({
        target: { tabId: tabs[0].id },
        func: () => {
          var D = document,
              head = D.getElementsByTagName('head')[0],
              id = 'bookmarklet-dark-overlay-styles',
              existingStyle = D.getElementById(id),
              styles = 'html,body{background-color:black!important;}*{background-color:rgba(0,0,0,0.03)!important;color:#e0e0e0!important;}:link,:link *{color:#3399ff!important;}:visited,:visited *{color:Magenta!important;}';
          
          if (existingStyle) {
            head.removeChild(existingStyle);
          } else {
            var s = D.createElement('style');
            s.id = id;
            s.type = 'text/css';
            s.appendChild(D.createTextNode(styles));
            head.appendChild(s);
          }
        }
      });
    });
  }
});