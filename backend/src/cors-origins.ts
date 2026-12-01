const defaultOrigins = [
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://localhost',
  'capacitor://localhost',
]

export function getCorsOrigins(): string[] {
  return (process.env.CORS_ORIGINS ?? defaultOrigins.join(','))
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
}
