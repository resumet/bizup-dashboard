// These two channels share one appearance fee when booked for the same course.
const CHOWOL = "UCS3DMEqxRo-WbPfXYcO7nCA";
const DUBU = "UCMbM5we2iAcmMak0Ytw4lOg";

type ChannelIdentity = { id: string | null; name: string };

export function pairedChannelIdByName(name: string) {
  const normalized = name.normalize("NFKC").replace(/\s/gu, "");
  if (["초월스토리", "초월스토리-돈버는사장님들", "초월"].includes(normalized)) return CHOWOL;
  if (["두시간부업만일로와", "두부"].includes(normalized)) return DUBU;
  return null;
}

export const pairedAppearanceLabel = "초월스토리(두부)";

export function appearanceChannelLabel(name: string, id?: string) {
  const channelId = id && /^UC[\w-]{22}$/u.test(id) ? id : pairedChannelIdByName(name);
  return channelId === CHOWOL ? pairedAppearanceLabel : name;
}

export function applyPairedAppearanceFees<T extends { appearanceFee: number | null }>(
  channels: T[], identity: (channel: T) => ChannelIdentity,
): T[] {
  const companyChannels = channels.map(channel => {
    const { id, name } = identity(channel);
    return id && /^UC[\w-]{22}$/u.test(id) ? id : pairedChannelIdByName(name);
  });
  if (!companyChannels.includes(CHOWOL)) return channels;
  return channels.map((channel, index) => companyChannels[index] === DUBU
    ? { ...channel, appearanceFee: 0 } : channel);
}

export function appearanceFeeWithVat(supplyAmount: number) {
  return supplyAmount + Math.round(supplyAmount * 0.1);
}
