// Bridge for the browser's own frame (tab strip, toolbar) and pop-over panels.
import { ipcRenderer, contextBridge } from 'electron';
import { injectBrowserAction } from 'electron-chrome-extensions/browser-action';

if (location.protocol === 'vortax:') {
  contextBridge.exposeInMainWorld('vx', {
    call: (cmd, arg) => ipcRenderer.invoke('ui', cmd, arg),
    on: (fn) => { ipcRenderer.on('ui-event', (_e, name, data) => fn(name, data)); },
  });
  if (location.hostname === 'shell' && !new URLSearchParams(location.search).has('private')) injectBrowserAction();
}
