export const blendModes: [string, string, string][] = [
  ["source-over", "正常", "normal"],
  ["multiply", "正片叠底", "multiply"],
  ["screen", "滤色", "screen"],
  ["overlay", "叠加", "overlay"],
  ["darken", "变暗", "darken"],
  ["lighten", "变亮", "lighten"],
  ["color-dodge", "颜色减淡", "color dodge"],
  ["color-burn", "颜色加深", "color burn"],
  ["hard-light", "强光", "hard light"],
  ["soft-light", "柔光", "soft light"],
  ["difference", "差值", "difference"],
  ["exclusion", "排除", "exclusion"],
  ["hue", "色相", "hue"],
  ["saturation", "饱和度", "saturation"],
  ["color", "颜色", "color"],
  ["luminosity", "明度", "luminosity"],
];
export function toPSDBlend(mode: string) {
  return blendModes.find((row) => row[0] === mode)?.[2] || "normal";
}
export function fromPSDBlend(mode: string) {
  return blendModes.find((row) => row[2] === mode)?.[0] || "source-over";
}
export function imageDimensions(width: number, height: number) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width * height > 16e6
  )
    throw new Error("画布尺寸应为正整数且不超过1600万像素");
  return { width, height };
}
