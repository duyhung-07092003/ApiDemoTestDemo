// API numeric fields accept decimal and scientific notation, without grouping separators.
export function isApiNumber(value: string) {
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) && Number.isFinite(Number(value));
}
