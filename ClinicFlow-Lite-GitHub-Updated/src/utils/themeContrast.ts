const hexToRgb = (hex: string): [number, number, number] => {
  const cleaned = hex.replace('#', '').trim();
  if (cleaned.length === 3) {
    return [
      parseInt(cleaned[0] + cleaned[0], 16) || 0,
      parseInt(cleaned[1] + cleaned[1], 16) || 0,
      parseInt(cleaned[2] + cleaned[2], 16) || 0,
    ];
  }
  const num = parseInt(cleaned.slice(0, 6), 16);
  if (Number.isNaN(num)) return [255, 255, 255];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
};

const channelLuminance = (c: number): number => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};

export const getRelativeLuminance = (hex: string): number => {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
};

export const getContrastRatio = (hexA: string, hexB: string): number => {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
};

export const getContrastFeedback = (
  bgHex: string,
  fgHex: string = '#ffffff',
  lang: 'EN' | 'FR' = 'EN'
): { ratio: number; passesAA: boolean; label: string } => {
  const ratio = Number(getContrastRatio(bgHex, fgHex).toFixed(2));
  if (ratio >= 4.5) {
    return {
      ratio,
      passesAA: true,
      label: lang === 'FR' ? `Conforme WCAG AA (${ratio}:1)` : `WCAG AA Pass (${ratio}:1)`,
    };
  }
  if (ratio >= 3.0) {
    return {
      ratio,
      passesAA: false,
      label:
        lang === 'FR'
          ? `Grand texte seulement (${ratio}:1 — assombrir pour AA)`
          : `Large Text Only (${ratio}:1 — darken for AA)`,
    };
  }
  return {
    ratio,
    passesAA: false,
    label:
      lang === 'FR'
        ? `Faible contraste (${ratio}:1 — difficile à lire)`
        : `Low Contrast (${ratio}:1 — hard to read)`,
  };
};
