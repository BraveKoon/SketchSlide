import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File, Paths } from 'expo-file-system';
import { newId, type Asset } from './shared/deck';

/** Opens the photo library, shrinks the pick to ≤1600px JPEG and returns it as an embeddable asset. */
export async function pickPhoto(): Promise<Asset | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: false, quality: 1 });
  if (res.canceled || !res.assets[0]) return null;
  const a = res.assets[0];
  return shrink(a.uri, a.width, a.height);
}

async function shrink(uri: string, width: number, height: number, format = SaveFormat.JPEG): Promise<Asset> {
  const ctx = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > 1600) ctx.resize(width >= height ? { width: 1600 } : { height: 1600 });
  const ref = await ctx.renderAsync();
  const out = await ref.saveAsync({ format, compress: 0.85, base64: true });
  return { mime: format === SaveFormat.PNG ? 'image/png' : 'image/jpeg', data: out.base64 ?? '', width: out.width, height: out.height };
}

/** A picture from an imported document. null when iOS can't read the format (WMF, EMF, …). */
export async function convertImage(bytes: Uint8Array, ext: string): Promise<Asset | null> {
  const f = new File(Paths.cache, `${newId('hwp')}.${ext.replace(/[^a-z0-9]/gi, '') || 'img'}`);
  try {
    f.create({ overwrite: true });
    f.writeSync(bytes);
    const { width, height } = await ImageManipulator.manipulate(f.uri).renderAsync();
    return await shrink(f.uri, width, height, /^(png|gif)$/i.test(ext) ? SaveFormat.PNG : SaveFormat.JPEG); // PNG keeps transparency
  } catch { return null; } finally { if (f.exists) f.delete(); }
}
