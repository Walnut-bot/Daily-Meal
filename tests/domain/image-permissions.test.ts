import { describe, expect, it, vi } from 'vitest';

import {
  pickMultipleImagesFromLibrary,
  takePhotoWithCamera,
  takeScanPhotoWithCamera,
} from '@/lib/images/image-preparation';

const mockRequestCameraPermissions = vi.fn();
const mockRequestMediaLibraryPermissions = vi.fn();
const mockLaunchCamera = vi.fn();
const mockLaunchLibrary = vi.fn();

vi.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: () => mockRequestCameraPermissions(),
  requestMediaLibraryPermissionsAsync: () => mockRequestMediaLibraryPermissions(),
  launchCameraAsync: (opts: unknown) => mockLaunchCamera(opts),
  launchImageLibraryAsync: (opts: unknown) => mockLaunchLibrary(opts),
}));

vi.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: vi.fn() },
}));

describe('permissions caméra et galerie (Phase 13 - IA)', () => {
  it('refuse proprement la prise de photo de scan si la permission caméra est refusée', async () => {
    mockRequestCameraPermissions.mockResolvedValueOnce({ granted: false });
    await expect(takeScanPhotoWithCamera()).rejects.toThrow(/Permission caméra refusée/);
    expect(mockLaunchCamera).not.toHaveBeenCalled();
  });

  it('refuse proprement la photo de recette si la permission caméra est refusée', async () => {
    mockRequestCameraPermissions.mockResolvedValueOnce({ granted: false });
    await expect(takePhotoWithCamera()).rejects.toThrow(/Permission refusée/);
    expect(mockLaunchCamera).not.toHaveBeenCalled();
  });

  it('refuse proprement la sélection galerie si la permission est refusée', async () => {
    mockRequestMediaLibraryPermissions.mockResolvedValueOnce({ granted: false });
    await expect(pickMultipleImagesFromLibrary(3)).rejects.toThrow(/Permission refusée/);
    expect(mockLaunchLibrary).not.toHaveBeenCalled();
  });

  it('retourne null sans erreur lorsque l’utilisateur annule la caméra', async () => {
    mockRequestCameraPermissions.mockResolvedValueOnce({ granted: true });
    mockLaunchCamera.mockResolvedValueOnce({ canceled: true, assets: [] });
    await expect(takeScanPhotoWithCamera()).resolves.toBeNull();
  });
});
