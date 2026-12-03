const bytes = new TextEncoder()

function field(tag: string, value: string) {
  const length = bytes.encode(value).length
  if (length > 99) throw new Error('invalid_pix')
  return tag + String(length).padStart(2, '0') + value
}

export function merchantText(value: string, max: number) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
    .replace(/[^A-Z0-9 .'-]/g, '').trim().slice(0, max)
}

export function validPixKey(key: string, type: string) {
  if (!key || key.length > 77) return false
  const formats: Record<string, RegExp> = {
    random: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    phone: /^\+55[1-9][0-9]{9,10}$/,
    email: /^[\w.+-]+@[a-z\d.-]+\.[a-z]{2,}$/i,
    cpf: /^\d{11}$/,
    cnpj: /^\d{14}$/,
  }
  if (!formats[type]?.test(key)) return false
  if (!['cpf', 'cnpj'].includes(type)) return true
  const digits = [...key].map(Number)
  if (digits.every(digit => digit === digits[0])) return false
  const base = type === 'cpf' ? [10, 9, 8, 7, 6, 5, 4, 3, 2] : [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const second = [type === 'cpf' ? 11 : 6, ...base]
  const check = (weights: number[]) => {
    const remainder = weights.reduce((sum, weight, i) => sum + weight * digits[i], 0) % 11
    return digits[weights.length] === (remainder < 2 ? 0 : 11 - remainder)
  }
  return check(base) && check(second)
}

export function buildPix(details: {key: string; name: string; city: string}, cents: number, reference: string) {
  if (!Number.isSafeInteger(cents) || cents <= 0 || !/^[A-Za-z0-9]{1,25}$/.test(reference)) throw new Error('invalid_pix')
  const amount = String(Math.floor(cents / 100)) + '.' + String(cents % 100).padStart(2, '0')
  const payload = '000201' + field('26', field('00', 'br.gov.bcb.pix') + field('01', details.key))
    + '520400005303986' + field('54', amount) + '5802BR'
    + field('59', merchantText(details.name, 25)) + field('60', merchantText(details.city, 15))
    + field('62', field('05', reference)) + '6304'
  let crc = 0xffff
  for (const value of bytes.encode(payload)) {
    crc ^= value << 8
    for (let bit = 0; bit < 8; bit++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff
  }
  return payload + crc.toString(16).toUpperCase().padStart(4, '0')
}
