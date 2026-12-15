export function roman(value: number) {
  if (value < 1 || value > 3999) return String(value)
  let result = ''
  for (const [amount, letters] of [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ] as const) {
    while (value >= amount) {
      result += letters
      value -= amount
    }
  }
  return result
}
