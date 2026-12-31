// Захват экрана и окон для демонстрации в чатах. Список источников отдаётся окну, живой поток снимает Chromium.
import { BrowserWindow, desktopCapturer, ipcMain, session, type DesktopCapturerSource } from 'electron';

let armed = '';

function kindOf(id: string): 'screen' | 'window' {
  return id.startsWith('screen:') ? 'screen' : 'window';
}

async function sources(thumb: { width: number; height: number }): Promise<DesktopCapturerSource[]> {
  return desktopCapturer.getSources({
    types: ['window', 'screen'],
    thumbnailSize: thumb,
    fetchWindowIcons: true,
  });
}

export function registerScreenShareIpc(): void {
  // Chromium сам снимает выбранный экран: без покадрового getSources и ручной перекладки пикселей.
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const list = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 1, height: 1 },
      });
      const hit = list.find((item) => item.id === armed) || list.find((item) => item.id.startsWith('screen:')) || list[0];
      if (!hit) {
        callback({});
        return;
      }
      callback({ video: { id: hit.id, name: hit.name } });
    } catch {
      callback({});
    }
  });

  ipcMain.handle('screen:list', async () => {
    const list = await sources({ width: 320, height: 180 });
    return list.map((item) => ({
      id: item.id,
      name: item.name,
      kind: kindOf(item.id),
      thumb: item.thumbnail.isEmpty() ? '' : item.thumbnail.toDataURL(),
      icon: item.appIcon && !item.appIcon.isEmpty() ? item.appIcon.toDataURL() : '',
    }));
  });

  ipcMain.handle('screen:self', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    return win && !win.isDestroyed() ? win.getMediaSourceId() : '';
  });

  ipcMain.handle('screen:arm', (_event, id: unknown) => {
    armed = String(id || '');
    return { ok: Boolean(armed) };
  });

  ipcMain.handle('screen:start', () => {
    if (!armed) throw new Error('Источник демонстрации не выбран');
    return { ok: true };
  });

  ipcMain.handle('screen:tune', () => ({ ok: true }));

  ipcMain.handle('screen:stop', () => ({ ok: true }));

  ipcMain.handle('screen:frame', () => null);
}
