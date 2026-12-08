import { describe, expect, test } from 'vitest';
import { API_ERROR, CHECKIN, DASHBOARD, SOLD_OUT, TEXT, TICKET_STATUS_LABEL } from '../../src/domain/messages.js';

describe('messages: literais do brief', () => {
  test('vitrine', () => {
    expect(SOLD_OUT).toBe('Ingressos esgotados');
  });

  test('check-in na ordem de R10', () => {
    expect(Object.values(CHECKIN)).toEqual([
      'Ingresso inválido para este evento',
      'Evento cancelado',
      'Ingresso não confirmado',
      'Ingresso já utilizado',
      'Entrada liberada',
    ]);
  });

  test('painel (R12)', () => {
    expect(Object.values(DASHBOARD)).toEqual([
      'Confirmados', 'Pendentes', 'Check-ins', 'Vagas disponíveis', 'Receita', 'Estornados',
    ]);
  });

  test('rótulos de status', () => {
    expect(TICKET_STATUS_LABEL).toEqual({
      pending: 'pendente',
      confirmed: 'confirmado',
      declined: 'recusado',
      cancelled: 'cancelado',
      refunded: 'estornado',
    });
  });

  test('erros da API', () => {
    expect(Object.values(API_ERROR)).toEqual([
      'unauthorized', 'invalid_request', 'event_not_available', 'sold_out', 'ticket_not_found',
    ]);
  });

  test('textos do PRD e da arquitetura', () => {
    expect(TEXT.invalidLogin).toBe('E-mail ou senha inválidos');
    expect(TEXT.organizerOnly).toBe('Acesso restrito a organizadores');
    expect(TEXT.eventNotFound).toBe('Evento não encontrado');
    expect(TEXT.capacityBelowOccupied).toBe('Lotação não pode ficar menor que as vagas ocupadas');
    expect(TEXT.invalidCard).toBe('Cartão inválido');
  });
});
