// Message types for communication between content script, service worker, popup, and sidepanel

export type MessageType =
  | 'GET_VIDEO_STATE'
  | 'VIDEO_STATE_UPDATE'
  | 'START_RECORDING'
  | 'STOP_RECORDING'
  | 'ADD_TEXT_EVENT';

export interface Message {
  type: MessageType;
  payload?: unknown;
}

export function sendMessage(message: Message): Promise<unknown> {
  return chrome.runtime.sendMessage(message);
}

export function sendTabMessage(tabId: number, message: Message): Promise<unknown> {
  return chrome.tabs.sendMessage(tabId, message);
}
