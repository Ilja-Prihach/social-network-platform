export function validRecoveryPassword(value: string): boolean {
  return (
    !/[\uD800-\uDFFF]/u.test(value) &&
    new TextEncoder().encode(value).length <= 1024 &&
    Array.from(value).length >= 8 &&
    /\p{L}/u.test(value) &&
    /\p{Nd}/u.test(value)
  );
}
