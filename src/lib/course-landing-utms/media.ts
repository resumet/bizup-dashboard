const organicVideos = new Map([
  ["OO8PAj", "유튜브-오늘의사장님"],
  ["xwFZU2", "유튜브-퇴근후부업"],
]);

function isOrganic(source: string) {
  return /^(오가닉|organic|비즈업클래스)$/iu.test(source?.trim());
}

export function organicMedium(source: string, medium: string) {
  return isOrganic(source)
    ? organicVideos.get(medium.trim()) ?? medium : medium;
}

export function organicYoutubeName(source: string, medium: string) {
  if (!isOrganic(source)) return "";
  return /^유튜브\s*[-–—]\s*(.+)$/u.exec(organicMedium(source, medium).trim())?.[1].trim() ?? "";
}

export function mediaCode(url: string) {
  return URL.canParse(url) ? new URL(url).searchParams.get("media") ?? "" : "";
}
