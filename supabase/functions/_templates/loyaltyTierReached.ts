export const getSubject = ({ tierName }: { tierName: string }) =>
  `You've unlocked a new reward — ${tierName}`;

const hexToRgba = (hex: string, alpha: number): string => {
  const normalized = hex.replace('#', '');
  const expanded =
    normalized.length === 3
      ? normalized
          .split('')
          .map((c) => c + c)
          .join('')
      : normalized;
  const r = parseInt(expanded.slice(0, 2), 16);
  const g = parseInt(expanded.slice(2, 4), 16);
  const b = parseInt(expanded.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
};

export const loyaltyTierReached = (params: {
  shopName: string;
  customerName: string;
  tierName: string;
  rewardDescription: string;
  currentPoints: number;
  colorPrimary: string;
  colorOnPrimary: string;
  bookingUrl: string;
}): string => {
  const {
    shopName,
    customerName,
    tierName,
    rewardDescription,
    currentPoints,
    colorPrimary,
    colorOnPrimary,
    bookingUrl,
  } = params;
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#0f0f0f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0f0f0f;padding:40px 16px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
        <tr><td align="center" style="padding-bottom:32px;">
          <span style="font-size:24px;font-weight:700;letter-spacing:0.15em;color:#ffffff;text-transform:uppercase;">Jottem</span>
        </td></tr>
        <tr><td style="background:#1a1a1a;border-radius:12px;padding:40px;border:1px solid #2a2a2a;">
          <p style="margin:0 0 8px;font-size:13px;color:#888;text-transform:uppercase;letter-spacing:0.1em;">New reward unlocked</p>
          <h1 style="margin:0 0 32px;font-size:22px;color:#ffffff;font-weight:600;">You've unlocked a new reward at ${shopName}!</h1>
          <p style="margin:0 0 24px;font-size:15px;color:#ffffff;line-height:1.6;">Hi ${customerName},</p>
          <table width="100%" cellpadding="0" cellspacing="0" style="background:${hexToRgba(colorPrimary, 0.1)};border:1px solid ${colorPrimary};border-radius:8px;margin-bottom:24px;">
            <tr><td style="padding:20px 24px;">
              <span style="font-size:18px;font-weight:700;color:#ffffff;display:block;margin-bottom:6px;">${tierName}</span>
              <span style="font-size:14px;color:#888;line-height:1.5;">${rewardDescription}</span>
            </td></tr>
          </table>
          <p style="margin:0 0 32px;font-size:14px;color:#888;line-height:1.6;">Your current balance: <span style="color:#ffffff;font-weight:600;">${currentPoints} points</span></p>
          <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
            <a href="${bookingUrl}" style="display:inline-block;background:${colorPrimary};color:${colorOnPrimary};font-size:14px;font-weight:600;text-decoration:none;padding:14px 32px;border-radius:8px;letter-spacing:0.02em;">Book now</a>
          </td></tr></table>
        </td></tr>
        <tr><td align="center" style="padding-top:24px;">
          <p style="margin:0;font-size:12px;color:#444;line-height:1.6;">You're receiving this because you're enrolled in ${shopName}'s loyalty programme.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
};
