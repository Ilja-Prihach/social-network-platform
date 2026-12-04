import sharp from 'sharp';
import type { Matrix3x3, OutputInfo, Sharp } from 'sharp';
import { PublicHttpError } from '../../shared/public-http-error';

type Operation = readonly [
  kind: 'brightness' | 'contrast' | 'saturate' | 'sepia' | 'grayscale' | 'hue',
  value: number,
];
// Match the existing editor presets. CSS filter functions operate in sRGB, in this order.
const presets: Record<string, readonly Operation[]> = {
  normal: [],
  clarendon: [
    ['contrast', 1.12],
    ['saturate', 1.2],
  ],
  lark: [
    ['brightness', 1.06],
    ['saturate', 0.88],
  ],
  gingham: [
    ['sepia', 0.14],
    ['contrast', 0.95],
  ],
  moon: [
    ['grayscale', 1],
    ['contrast', 1.08],
  ],
  valencia: [
    ['sepia', 0.22],
    ['saturate', 1.08],
    ['brightness', 1.02],
  ],
  juno: [
    ['hue', -8],
    ['saturate', 1.32],
  ],
  reyes: [
    ['sepia', 0.12],
    ['brightness', 1.08],
    ['contrast', 0.92],
  ],
  ludwig: [
    ['contrast', 1.08],
    ['brightness', 1.03],
  ],
};
const ratios: Record<string, number | null> = {
  original: null,
  '1:1': 1,
  '4:5': 4 / 5,
  '16:9': 16 / 9,
};

export interface ImageRender {
  aspectRatio: string;
  zoom: number;
  filterId: string;
}

export function validateImageRender(input: Record<string, unknown>): ImageRender {
  if (
    Object.keys(input).some(
      (key) => !['uploadId', 'aspectRatio', 'zoom', 'filterId'].includes(key),
    ) ||
    typeof input.aspectRatio !== 'string' ||
    !Object.hasOwn(ratios, input.aspectRatio) ||
    typeof input.filterId !== 'string' ||
    !Object.hasOwn(presets, input.filterId) ||
    typeof input.zoom !== 'number' ||
    !Number.isFinite(input.zoom) ||
    input.zoom < 1 ||
    input.zoom > 2.2
  )
    throw new PublicHttpError(400, 'INVALID_IMAGE_RENDER', 'Check the photo settings');
  return { aspectRatio: input.aspectRatio, zoom: input.zoom, filterId: input.filterId };
}

function matrix(kind: Operation[0], amount: number): Matrix3x3 {
  if (kind === 'hue') {
    const c = Math.cos((amount * Math.PI) / 180),
      s = Math.sin((amount * Math.PI) / 180);
    return [
      [0.213 + 0.787 * c - 0.213 * s, 0.715 - 0.715 * c - 0.715 * s, 0.072 - 0.072 * c + 0.928 * s],
      [0.213 - 0.213 * c + 0.143 * s, 0.715 + 0.285 * c + 0.14 * s, 0.072 - 0.072 * c - 0.283 * s],
      [0.213 - 0.213 * c - 0.787 * s, 0.715 - 0.715 * c + 0.715 * s, 0.072 + 0.928 * c + 0.072 * s],
    ];
  }
  const weights = kind === 'grayscale' ? [0.2126, 0.7152, 0.0722] : [0.213, 0.715, 0.072];
  const sepia = [
    [0.393, 0.769, 0.189],
    [0.349, 0.686, 0.168],
    [0.272, 0.534, 0.131],
  ];
  const blend = kind === 'saturate' ? 1 - amount : amount;
  return [0, 1, 2].map((row) =>
    [0, 1, 2].map(
      (column) =>
        (row === column ? 1 - blend : 0) +
        blend * (kind === 'sepia' ? sepia[row][column] : weights[column]),
    ),
  ) as Matrix3x3;
}

export async function renderPostImage(
  image: Sharp,
  source: { width: number; height: number },
  format: 'jpeg' | 'png' | 'webp',
  outputPath: string,
  render: ImageRender,
): Promise<OutputInfo> {
  const deadline = Date.now() + 10000;
  const limited = (pipeline: Sharp) => {
    const remaining = deadline - Date.now();
    if (remaining <= 0)
      throw new PublicHttpError(400, 'INVALID_IMAGE_RENDER', 'Photo processing timed out');
    return pipeline.timeout({ seconds: Math.max(1, Math.ceil(remaining / 1000)) });
  };
  const ratio = ratios[render.aspectRatio] ?? source.width / source.height;
  const cropWidth = Math.min(source.width, source.height * ratio) / render.zoom;
  const width = Math.min(source.width, Math.max(1, Math.round(cropWidth)));
  const height = Math.min(source.height, Math.max(1, Math.round(cropWidth / ratio)));
  const crop = await limited(
    image
      .autoOrient()
      .extract({
        left: Math.floor((source.width - width) / 2),
        top: Math.floor((source.height - height) / 2),
        width,
        height,
      })
      .toColourspace('srgb')
      .ensureAlpha(),
  )
    .raw({ depth: 'uchar' })
    .toBuffer({ resolveWithObject: true });
  let pipeline = sharp(crop.data, {
    raw: { width: crop.info.width, height: crop.info.height, channels: 4 },
  });
  const operations = presets[render.filterId];
  for (const [kind, value] of operations) {
    pipeline =
      kind === 'brightness'
        ? pipeline.linear(value, 0)
        : kind === 'contrast'
          ? pipeline.linear(value, 127.5 * (1 - value))
          : pipeline.recomb(matrix(kind, value));
    // Materialize each CSS operation as 8-bit pixels so out-of-range values are clipped between steps.
    const { data, info } = await limited(pipeline)
      .raw({ depth: 'uchar' })
      .toBuffer({ resolveWithObject: true });
    pipeline = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
  }
  const output =
    format === 'jpeg'
      ? pipeline.jpeg({ quality: 95 })
      : format === 'webp'
        ? pipeline.webp({ quality: 95 })
        : pipeline.png();
  return limited(output).toFile(outputPath);
}
