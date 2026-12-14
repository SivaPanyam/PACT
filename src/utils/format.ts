import {CommitmentStatus, type RiskCategory} from '../types/pact';

export function formatCurrency(amount: number | null | undefined, currency = 'INR'): string {
  if (amount === null || amount === undefined) return 'Non-financial';
  if (currency === 'INR') {
    return `₹${amount.toLocaleString('en-IN')}`;
  }
  return `${currency} ${amount.toLocaleString('en-US')}`;
}

export function formatStatusLabel(status: CommitmentStatus | string): string {
  switch (status) {
    case CommitmentStatus.CAPTURED:
      return 'Captured';
    case CommitmentStatus.NEEDS_REVIEW:
      return 'Needs review';
    case CommitmentStatus.ACTIVE:
      return 'Active';
    case CommitmentStatus.AT_RISK:
      return 'At risk';
    case CommitmentStatus.OVERDUE:
      return 'Overdue';
    case CommitmentStatus.PARTIALLY_FULFILLED:
      return 'Partially fulfilled';
    case CommitmentStatus.VERIFICATION_PENDING:
      return 'Verification pending';
    case CommitmentStatus.RESOLVED:
      return 'Resolved';
    case CommitmentStatus.DISPUTED:
      return 'Disputed';
    case CommitmentStatus.CANCELLED:
      return 'Cancelled';
    case CommitmentStatus.ARCHIVED:
      return 'Archived';
    default:
      return String(status);
  }
}

export function statusTextColor(status: CommitmentStatus | string): string {
  switch (status) {
    case CommitmentStatus.OVERDUE:
    case CommitmentStatus.DISPUTED:
      return 'text-[#DC2626] dark:text-red-400';
    case CommitmentStatus.AT_RISK:
    case CommitmentStatus.VERIFICATION_PENDING:
    case CommitmentStatus.PARTIALLY_FULFILLED:
      return 'text-[#D97706] dark:text-amber-400';
    case CommitmentStatus.RESOLVED:
      return 'text-[#15803D] dark:text-emerald-400';
    default:
      return 'text-[#123D32] dark:text-[#79D8AE]';
  }
}

export function riskTextColor(category: RiskCategory | string): string {
  switch (category) {
    case 'Critical':
      return 'text-[#DC2626] dark:text-red-400';
    case 'High':
      return 'text-[#D97706] dark:text-amber-400';
    case 'Moderate':
      return 'text-amber-700 dark:text-amber-300';
    default:
      return 'text-[#15803D] dark:text-emerald-400';
  }
}

export function formatCategoryLabel(category: string): string {
  return category
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return 'No fixed date';
  try {
    const dt = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(dt);
  } catch {
    return iso;
  }
}

/**
 * Generates a realistic high-resolution PNG sample refund receipt on an HTML Canvas
 * for instant Camera/Screenshot testing and Scene 2 of the live 3-minute Gemini Demo.
 */
export function generateSampleReceiptPngDataUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 920;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Paper receipt background
  ctx.fillStyle = '#FAFAF8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle header stripe
  ctx.fillStyle = '#123D32';
  ctx.fillRect(0, 0, canvas.width, 108);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('METROTECH RETAIL INDIA PVT. LTD.', 48, 56);
  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#79D8AE';
  ctx.fillText('RETURN ACKNOWLEDGEMENT & REFUND SLIP', 48, 86);

  ctx.fillStyle = '#172B24';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('Order ID: MT-2026-77419', 48, 168);
  ctx.fillText('Return Received Date: 14 Dec 2026', 48, 202);
  ctx.fillText('Store / Channel: MetroTech Online Store', 48, 236);

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(48, 266);
  ctx.lineTo(712, 266);
  ctx.stroke();

  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('Returned Item Summary', 48, 312);
  ctx.font = '20px sans-serif';
  ctx.fillText('Noise-Cancelling Headphones (Model NC-400)', 48, 354);
  ctx.fillText('Condition Checked: Sealed Return Accepted', 48, 388);

  ctx.fillStyle = '#E4F7EE';
  ctx.fillRect(48, 430, 664, 118);
  ctx.fillStyle = '#123D32';
  ctx.font = 'bold 28px monospace';
  ctx.fillText('APPROVED REFUND AMOUNT: INR 3,499', 72, 482);
  ctx.font = '20px sans-serif';
  ctx.fillText('Original Payment Mode: UPI (Customer Bank Account)', 72, 522);

  ctx.fillStyle = '#172B24';
  ctx.font = 'bold 21px sans-serif';
  ctx.fillText('Refund Commitment Terms:', 48, 608);
  ctx.font = '19px sans-serif';
  ctx.fillText('1. Your returned item has been verified at our Bengaluru hub.', 48, 646);
  ctx.fillText('2. MetroTech Online Store will credit INR 3,499 within', 48, 682);
  ctx.fillText('   5 business days from 14 Dec 2026 to your original UPI.', 48, 714);
  ctx.fillText('3. Quote Ticket #RF-89210 if credit is not received by deadline.', 48, 750);

  ctx.strokeStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.moveTo(48, 800);
  ctx.lineTo(712, 800);
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = '16px monospace';
  ctx.fillText('Authorized Return Desk · Customer Care: support@metrotech.example', 48, 845);

  return canvas.toDataURL('image/png');
}
