export const defaultExcludedDomains = ["kakao.com", "daum.net", "hanmail.net", "nate.com"];

export function parseDomains(value: string) {
  const domains = [...new Set(value.toLowerCase().split(/[\s,;]+/).filter(Boolean)
    .map(item => item.replace(/^@/, "")))];
  const invalid = domains.find(domain => domain.length > 253 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain));
  if (invalid !== undefined) throw new Error("도메인 형식을 확인해 주세요. " + invalid);
  return domains;
}

export function domainExcluded(email: string, domains: readonly string[]) {
  return domains.includes(email.slice(email.lastIndexOf("@") + 1).trim().toLowerCase());
}
