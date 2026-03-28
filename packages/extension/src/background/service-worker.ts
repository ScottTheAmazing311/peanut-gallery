chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });

chrome.runtime.onInstalled.addListener(() => {
  console.log('[PeanutGallery] Extension installed');
});
