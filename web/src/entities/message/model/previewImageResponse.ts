export async function readPreviewImage(response: Response): Promise<Blob> {
  if (!response.ok) {
    let data: unknown = null;
    try { data = await response.json(); } catch { /* preserve status for non-JSON failures */ }
    throw {status:response.status,data};
  }
  const blob = await response.blob();
  if (blob.type !== 'image/webp' || blob.size > 2*1024*1024) throw new Error('Invalid preview image');
  return blob;
}
