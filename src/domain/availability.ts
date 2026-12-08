// Vagas disponíveis (R05): lotação menos ocupadas (pendentes + confirmados); cancelado não vende.

export type AvailabilityInput = { status: 'draft' | 'published' | 'cancelled'; capacity: number; occupied: number };

export function availableSeats(e: AvailabilityInput): number {
  if (e.status === 'cancelled') return 0;
  return Math.max(0, e.capacity - e.occupied);
}
