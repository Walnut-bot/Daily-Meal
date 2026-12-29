import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { MAX_SCAN_IMAGE_BYTES, type PreparedScanImage } from '@/domain/entities/stock-scan';

export interface PreparedImagePayload {
  uri: string;
  width: number;
  height: number;
  mimeType: 'image/jpeg';
}

export function estimateBase64ByteSize(base64: string): number {
  const cleaned = base64.replace(/\s+/g, '');
  if (!cleaned) return 0;
  let padding = 0;
  if (cleaned.endsWith('==')) padding = 2;
  else if (cleaned.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((cleaned.length * 3) / 4) - padding);
}

/**
 * Redimensionne (largeur max 1200 px) et compresse en JPEG (qualité 0.78)
 * une photo locale avant envoi vers Supabase Storage.
 */
export async function prepareImageForUpload(
  localUri: string,
  maxWidth = 1200,
  compressQuality = 0.78,
): Promise<PreparedImagePayload> {
  const context = ImageManipulator.manipulate(localUri);
  try {
    context.resize({ width: maxWidth });
    const imageRef = await context.renderAsync();
    try {
      const result = await imageRef.saveAsync({
        compress: compressQuality,
        format: SaveFormat.JPEG,
      });
      return {
        uri: result.uri,
        width: result.width,
        height: result.height,
        mimeType: 'image/jpeg',
      };
    } finally {
      imageRef.release();
    }
  } finally {
    context.release();
  }
}

/**
 * Prépare une photo pour l'analyse IA (redimensionnement <= 1024 px, compression JPEG
 * progressive si nécessaire pour rester strictement sous 2 Mo, encodage base64 sans
 * conserver d'image sur le serveur).
 */
export async function prepareImageForAiScan(localUri: string): Promise<PreparedScanImage> {
  const attempts: readonly { width: number; quality: number }[] = [
    { width: 1024, quality: 0.72 },
    { width: 800, quality: 0.6 },
  ];

  for (const attempt of attempts) {
    const context = ImageManipulator.manipulate(localUri, { maxWidth: attempt.width });
    try {
      context.resize({ width: attempt.width });
      const imageRef = await context.renderAsync();
      try {
        const result = await imageRef.saveAsync({
          compress: attempt.quality,
          format: SaveFormat.JPEG,
          base64: true,
        });

        if (!result.base64) {
          throw new Error("Impossible d'encoder la photo sélectionnée.");
        }

        const estimatedBytes = estimateBase64ByteSize(result.base64);
        if (estimatedBytes <= MAX_SCAN_IMAGE_BYTES) {
          return {
            localId: `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            uri: result.uri,
            width: result.width,
            height: result.height,
            mimeType: 'image/jpeg',
            base64: result.base64,
            estimatedBytes,
          };
        }
      } finally {
        imageRef.release();
      }
    } finally {
      context.release();
    }
  }

  throw new Error(
    'Cette photo reste trop volumineuse (> 2 Mo) même après compression. Choisissez une image plus légère.',
  );
}

export async function readLocalUriAsArrayBuffer(uri: string): Promise<ArrayBuffer> {
  const response = await fetch(uri);
  if (!response.ok) {
    throw new Error('Impossible de lire le fichier image sélectionné.');
  }
  return response.arrayBuffer();
}

export async function pickImageFromLibrary(): Promise<string | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error(
      "Permission refusée : autorisez l'accès à vos photos dans les réglages de l'appareil.",
    );
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [4, 3],
    quality: 0.9,
    exif: false,
  });

  if (result.canceled || !result.assets[0]?.uri) {
    return null;
  }

  return result.assets[0].uri;
}

export async function pickMultipleImagesFromLibrary(maxSelection: number): Promise<string[]> {
  if (maxSelection <= 0) return [];

  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error(
      "Permission refusée : autorisez l'accès à vos photos dans les réglages de l'appareil.",
    );
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: maxSelection,
    allowsEditing: false,
    quality: 0.85,
    exif: false,
  });

  if (result.canceled || !result.assets) {
    return [];
  }

  return result.assets
    .map((asset) => asset.uri)
    .filter((uri): uri is string => typeof uri === 'string' && uri.length > 0)
    .slice(0, maxSelection);
}

export async function takePhotoWithCamera(): Promise<string | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    throw new Error(
      "Permission refusée : autorisez l'accès à l'appareil photo dans les réglages de l'appareil.",
    );
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [4, 3],
    quality: 0.9,
    exif: false,
  });

  if (result.canceled || !result.assets[0]?.uri) {
    return null;
  }

  return result.assets[0].uri;
}

/**
 * Capture une photo complète sans recadrage forcé (idéal pour un frigo,
 * une étagère de placard ou un stock posé au sol).
 */
export async function takeScanPhotoWithCamera(): Promise<string | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    throw new Error(
      "Permission caméra refusée : autorisez l'accès à l'appareil photo dans les réglages ou sélectionnez une photo depuis votre galerie.",
    );
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.85,
    exif: false,
  });

  if (result.canceled || !result.assets[0]?.uri) {
    return null;
  }

  return result.assets[0].uri;
}
