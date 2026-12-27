import type {ReactNode} from 'react';
import {Truck} from 'lucide-react';
import {
  getShipmentFinancialTone,
  getShipmentOperationalTone,
  isOutForDelivery,
  isReturnedToMerchant,
  type StatusTone,
} from '@/lib/status/statusTones';

interface StatusBadgeProps {
  readonly tone?: StatusTone;
  readonly children: ReactNode;
  readonly icon?: ReactNode;
  readonly emphasized?: boolean;
  readonly title?: string;
  readonly className?: string;
}

/** Shared semantic status badge: one visual language for every workflow state. */
export function StatusBadge({
  tone = 'neutral',
  children,
  icon,
  emphasized = false,
  title,
  className = '',
}: StatusBadgeProps) {
  return (
    <span
      data-tone={tone}
      title={title}
      className={`status-badge${emphasized ? ' status-badge-emphasized' : ''} ${className}`.trim()}
    >
      {icon}
      <span>{children}</span>
    </span>
  );
}

interface ShipmentStatusBadgeProps {
  readonly status: string;
  readonly label: string;
  readonly className?: string;
}

/** Operational shipment status with the approved semantic palette. */
export function ShipmentStatusBadge({status, label, className = ''}: ShipmentStatusBadgeProps) {
  const tone = isReturnedToMerchant(status) ? 'neutral' : getShipmentOperationalTone(status);
  const outForDelivery = isOutForDelivery(status);
  return (
    <StatusBadge
      tone={tone}
      emphasized={outForDelivery}
      className={`${isReturnedToMerchant(status) ? 'status-badge-dark-neutral ' : ''}${className}`.trim()}
      icon={outForDelivery ? <Truck className="h-3.5 w-3.5" aria-hidden="true" /> : undefined}
    >
      {label}
    </StatusBadge>
  );
}

interface FinancialStatusBadgeProps {
  readonly status: string;
  readonly label: string;
  readonly className?: string;
}

/** Financial shipment status with the approved semantic palette. */
export function FinancialStatusBadge({status, label, className = ''}: FinancialStatusBadgeProps) {
  return (
    <StatusBadge tone={getShipmentFinancialTone(status)} className={className}>
      {label}
    </StatusBadge>
  );
}
