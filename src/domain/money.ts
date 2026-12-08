// Dinheiro em centavos inteiros. Entrada em reais (100 | 100,00 | 100.00 | 100,5); saída "R$ 1.234,56"
// formatada à mão (sem Intl, que usa espaço não separável).

const REAIS_RE = /^\d{1,7}([.,]\d{1,2})?$/;

/** Reais digitados → centavos; null se vazio, inválido, zero ou negativo. */
export function parseReais(input: string): number | null {
  const s = input.trim();
  if (!REAIS_RE.test(s)) return null;
  const [int = '0', frac = ''] = s.split(/[.,]/);
  const cents = Number(int) * 100 + Number(frac.padEnd(2, '0'));
  return cents > 0 ? cents : null;
}

/** Centavos → "R$ 350,00" (espaço comum U+0020, milhar com ponto). */
export function formatCents(cents: number): string {
  const neg = cents < 0;
  const abs = Math.abs(Math.trunc(cents));
  const int = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const frac = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}R$ ${int},${frac}`;
}
