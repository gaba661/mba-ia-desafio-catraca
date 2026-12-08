// Validação pura do corpo da compra da API de parceiros (e do cartão da vitrine). Sem zod: regra exata.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CARD_RE = /^[0-9]{16}$/;

export type PurchaseBody = { ok: true; buyerEmail: string; cardNumber: string } | { ok: false };

/** Cartão: string com exatamente 16 dígitos (sem espaços; número JSON não vale). */
export function isValidCardNumber(value: unknown): value is string {
  return typeof value === 'string' && CARD_RE.test(value);
}

export function isValidBuyerEmail(value: unknown): value is string {
  return typeof value === 'string' && EMAIL_RE.test(value.trim());
}

/** Corpo precisa ser objeto com buyerEmail e cardNumber válidos; campos extras ignorados. */
export function parsePurchaseBody(body: unknown): PurchaseBody {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false };
  const { buyerEmail, cardNumber } = body as Record<string, unknown>;
  if (!isValidBuyerEmail(buyerEmail) || !isValidCardNumber(cardNumber)) return { ok: false };
  return { ok: true, buyerEmail: buyerEmail.trim(), cardNumber };
}
