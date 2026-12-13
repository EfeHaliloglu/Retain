/**
 * Tahta fotoğrafı (Faz 5.6, README §5.9): kameradan ya da galeriden alınır, uzun kenarı en çok
 * 2000 piksele indirilip JPEG 0,8 ile kaydedilir ve uygulamanın belge klasörüne taşınır (önbellek
 * silinebilir; fotoğraf yüklenene kadar orada durmalı).
 */
import { File, Directory, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { uuid7 } from '@/lib/uuid7';

export const MAX_PHOTOS = 10;
export const LONG_EDGE = 2000;
export const JPEG_QUALITY = 0.8;

export type RawPhoto = { uri: string; width: number; height: number };

export class PhotoError extends Error {
  constructor(readonly code: 'camera_denied' | 'save_failed') {
    super(code);
    this.name = 'PhotoError';
  }
}

/** Uzun kenarı `LONG_EDGE`'i aşıyorsa yeni boyut; aşmıyorsa `null` (büyütülmez). */
export function fitLongEdge(
  width: number,
  height: number,
  max = LONG_EDGE,
): { width: number } | { height: number } | null {
  if (width <= 0 || height <= 0 || Math.max(width, height) <= max) return null;
  return width >= height ? { width: max } : { height: max };
}

export async function takePhoto(): Promise<RawPhoto | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new PhotoError('camera_denied');
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1, exif: false });
  if (res.canceled) return null;
  const a = res.assets[0];
  return a ? { uri: a.uri, width: a.width, height: a.height } : null;
}

/** Android'in fotoğraf seçicisi: izin gerekmez. */
export async function pickPhotos(limit: number): Promise<RawPhoto[]> {
  if (limit <= 0) return [];
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    quality: 1,
    exif: false,
  });
  if (res.canceled) return [];
  return res.assets.slice(0, limit).map((a) => ({ uri: a.uri, width: a.width, height: a.height }));
}

function photosDir(): Directory {
  const dir = new Directory(Paths.document, 'photos');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** Küçültür, sıkıştırır, kalıcı klasöre taşır. Dönen: yeni dosyanın `file://` adresi. */
export async function preparePhoto(raw: RawPhoto): Promise<string> {
  try {
    const ctx = ImageManipulator.manipulate(raw.uri);
    const size = fitLongEdge(raw.width, raw.height);
    if (size) ctx.resize(size);
    const img = await ctx.renderAsync();
    const out = await img.saveAsync({ compress: JPEG_QUALITY, format: SaveFormat.JPEG });
    const dest = new File(photosDir(), `${uuid7()}.jpg`);
    await new File(out.uri).move(dest);
    return dest.uri;
  } catch (e) {
    if (e instanceof PhotoError) throw e;
    throw new PhotoError('save_failed');
  }
}

/** Gönderilmeden vazgeçilen fotoğrafı siler. */
export function discardPhoto(uri: string): void {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // silinemese de zararı yok: belge klasöründe sahipsiz bir dosya kalır
  }
}
