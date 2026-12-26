const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kozguDesktop', {
  isDesktop: true,
  getDesktopInfo: () => ipcRenderer.invoke('kozgu:get-desktop-info'),
  openFolder: (target) => ipcRenderer.invoke('kozgu:open-folder', target),
});
