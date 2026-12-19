import { Capacitor, registerPlugin } from '@capacitor/core';

export interface IosFolderFileEntry {
  name: string;
  size: number;
  lastModified: number;
}

export interface IosNativePlugin {
  saveBase64File(options: {
    base64Data: string;
    fileName: string;
    mimeType?: string;
  }): Promise<{ ok: boolean; cancelled?: boolean; error?: string }>;

  getConnectedFolderInfo(): Promise<{
    connected: boolean;
    folderName?: string;
  }>;

  pickFolder(): Promise<{
    ok: boolean;
    folderName?: string;
    cancelled?: boolean;
    error?: string;
  }>;

  disconnectFolder(): Promise<{ ok: boolean }>;

  listProjectFiles(): Promise<{
    ok: boolean;
    files: IosFolderFileEntry[];
    error?: string;
  }>;

  getFileInfo(options: { fileName: string }): Promise<{
    ok: boolean;
    exists: boolean;
    lastModified?: number;
    size?: number;
    error?: string;
  }>;

  readProjectFile(options: { fileName: string }): Promise<{
    ok: boolean;
    base64?: string;
    lastModified?: number;
    error?: string;
  }>;

  writeProjectFile(options: {
    fileName: string;
    base64Content: string;
  }): Promise<{
    ok: boolean;
    fileName?: string;
    lastModified?: number;
    error?: string;
  }>;
}

const InstallasjonsplanNative = registerPlugin<IosNativePlugin>(
  'InstallasjonsplanNative'
);

export function isCapacitorNativeApp(): boolean {
  try {
    return typeof window !== 'undefined' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isIosNativeApp(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      Capacitor.isNativePlatform() &&
      Capacitor.getPlatform() === 'ios'
    );
  } catch {
    return false;
  }
}

export function getIosNativePlugin(): IosNativePlugin | null {
  if (!isIosNativeApp()) return null;
  return InstallasjonsplanNative;
}
