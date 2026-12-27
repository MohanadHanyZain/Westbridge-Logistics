/**
 * Semantic status tones for shipment operational and financial states.
 * Colours are declared once in src/index.css on the .status-badge classes.
 */
export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const OPERATIONAL_TONES: Record<string, StatusTone> = {
  // Neutral
  draft: 'neutral',
  closed: 'neutral',
  archived: 'neutral',
  returned: 'neutral',
  returned_to_merchant: 'neutral',
  // Info
  created: 'info',
  pending_confirmation: 'info',
  confirmed: 'info',
  awaiting_pickup: 'info',
  pickup_scheduled: 'info',
  picked_up: 'info',
  received_at_origin_branch: 'info',
  in_warehouse: 'info',
  sorting: 'info',
  in_transit_branch: 'info',
  in_transit_between_branches: 'info',
  at_distribution_branch: 'info',
  assigned_to_courier: 'info',
  out_for_delivery: 'info',
  // Success
  delivered: 'success',
  // Warning
  postponed: 'warning',
  rescheduled: 'warning',
  retry_scheduled: 'warning',
  on_hold_exception: 'warning',
  partially_delivered: 'warning',
  partially_handed_over: 'warning',
  return_initiated: 'warning',
  return_to_sender: 'warning',
  return_in_transit: 'warning',
  out_for_return: 'warning',
  return_in_warehouse: 'warning',
  return_received: 'warning',
  // Danger
  delivery_failed: 'danger',
  damaged: 'danger',
  lost: 'danger',
  cancelled: 'danger',
};

const FINANCIAL_TONES: Record<string, StatusTone> = {
  not_applicable: 'neutral',
  draft: 'neutral',
  closed: 'neutral',
  pending_collection: 'warning',
  collected_by_courier: 'warning',
  in_custody_handover: 'warning',
  refund_pending: 'warning',
  collected_at_company: 'info',
  eligible_for_settlement: 'info',
  included_in_settlement: 'info',
  settled: 'success',
  refunded: 'success',
  on_hold_dispute: 'danger',
};

function normalize(status: string): string {
  return status.trim().toLowerCase();
}

export function getShipmentOperationalTone(status: string): StatusTone {
  return OPERATIONAL_TONES[normalize(status)] ?? 'neutral';
}

export function isOutForDelivery(status: string): boolean {
  return normalize(status) === 'out_for_delivery';
}

export function isReturnedToMerchant(status: string): boolean {
  const key = normalize(status);
  return key === 'returned' || key === 'returned_to_merchant';
}

export function getShipmentFinancialTone(status: string): StatusTone {
  return FINANCIAL_TONES[normalize(status)] ?? 'neutral';
}
