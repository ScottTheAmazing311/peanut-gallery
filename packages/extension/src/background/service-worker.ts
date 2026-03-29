chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });

chrome.runtime.onInstalled.addListener(() => {
  console.log('[PeanutGallery] Extension installed');
});

// Relay messages from sidepanel/popup to the active tab's content script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'RELAY_TO_TAB') {
    (async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab?.id) {
          const response = await chrome.tabs.sendMessage(tab.id, message.payload);
          sendResponse(response);
        } else {
          sendResponse(null);
        }
      } catch (err) {
        sendResponse(null);
      }
    })();
    return true; // keep channel open for async response
  }
  return false;
});
