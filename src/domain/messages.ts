// Textos exatos do brief (docs/prd.md, seção 1) e da arquitetura. Não reescreva: os contratos comparam
// os literais. Toda tela, mensagem e código de erro vem daqui.

/** Vitrine (R07). */
export const SOLD_OUT = 'Ingressos esgotados';

/** Check-in, na ordem de R10. */
export const CHECKIN = {
  invalid: 'Ingresso inválido para este evento',
  eventCancelled: 'Evento cancelado',
  notConfirmed: 'Ingresso não confirmado',
  alreadyUsed: 'Ingresso já utilizado',
  allowed: 'Entrada liberada',
} as const;

/** Rótulos do painel (R12). */
export const DASHBOARD = {
  confirmed: 'Confirmados',
  pending: 'Pendentes',
  checkIns: 'Check-ins',
  availableSeats: 'Vagas disponíveis',
  revenue: 'Receita',
  refunded: 'Estornados',
} as const;

export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';

/** Rótulo do status na interface (minúsculas exatas do brief). */
export const TICKET_STATUS_LABEL: Readonly<Record<TicketStatus, string>> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

/** Códigos de erro da API de parceiros. */
export const API_ERROR = {
  unauthorized: 'unauthorized',
  invalidRequest: 'invalid_request',
  eventNotAvailable: 'event_not_available',
  soldOut: 'sold_out',
  ticketNotFound: 'ticket_not_found',
} as const;

/** Textos do PRD e da arquitetura usados pelas features. */
export const TEXT = {
  invalidLogin: 'E-mail ou senha inválidos',
  organizerOnly: 'Acesso restrito a organizadores',
  eventNotFound: 'Evento não encontrado',
  capacityBelowOccupied: 'Lotação não pode ficar menor que as vagas ocupadas',
  invalidCard: 'Cartão inválido',
} as const;
